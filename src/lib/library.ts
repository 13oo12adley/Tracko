import { useSyncExternalStore } from 'react'
import { db } from './db'
import { startSafetyCopy } from './safety'
import { FoodIndex } from './match'
import { seedAliases, seedFood, type SeedFile } from './seed'
import { aliasKey } from './text'
import type { Food, FoodAlias } from './types'

declare const __SEED_VERSION__: number

/** All foods in memory for instant matching. Dexie stays the source of truth. */
interface Library { status: 'loading' | 'installing' | 'ready' | 'error'; index: FoodIndex; error?: string; dbDown?: boolean; restored?: number }
let lib: Library = { status: 'loading', index: new FoodIndex([], []) }
const subs = new Set<() => void>()
const publish = (next: Partial<Library>) => { lib = { ...lib, ...next }; subs.forEach((f) => f()) }
export const getLibrary = () => lib
export const useLibrary = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), getLibrary)

/** Load or upgrade the built-in foods. Favorites, custom foods and your own name choices survive an upgrade. */
export async function installSeed(seed: SeedFile) {
  await db.transaction('rw', db.foods, db.foodAliases, db.meta, async () => {
    if ((await db.meta.get('seedVersion'))?.value === seed.version) return
    const old = new Map<number, Food>()
    await db.foods.where('source').anyOf('foundation', 'sr', 'fndds', 'label').each((f) => { if (f.fdcId) old.set(f.fdcId, f) })
    const rows = seed.foods.map((r) => {
      const f = seedFood(r), was = old.get(f.fdcId!)
      return was ? { ...f, id: was.id, isFavorite: was.isFavorite, lastUsedAt: was.lastUsedAt } : f
    })
    const keys = (await db.foods.bulkPut(rows as Food[], { allKeys: true })) as number[]
    const ids = new Map(rows.map((r, i) => [r.fdcId!, keys[i]]))
    const mine = new Set(await db.foodAliases.filter((a) => a.origin === 'user').primaryKeys())
    await db.foodAliases.filter((a) => a.origin === 'seed').delete()
    await db.foodAliases.bulkPut(seedAliases(seed, (x) => ids.get(x)).filter((a) => !mine.has(a.alias)))
    await db.meta.put({ key: 'seedVersion', value: seed.version })
  })
}

let starting: Promise<void> | null = null
export function startLibrary() {
  return (starting ??= (async () => {
    // Opening can fail, or on iPhone hang, when the browser's storage process dies. The data is still there.
    try {
      await Promise.race([db.open(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 8000))])
    } catch (e) {
      starting = null
      publish({ status: 'error', dbDown: true, error: e instanceof Error ? e.message : String(e) })
      return
    }
    try {
      const have = (await db.meta.get('seedVersion'))?.value
      if (have !== __SEED_VERSION__) {
        // On an upgrade the list already here keeps working, and stays if the upgrade fails.
        if (have !== undefined) { await reloadLibrary(); void upgrade(); await startSafety(); return }
        publish({ status: 'installing', dbDown: false })
        const res = await fetch(`${import.meta.env.BASE_URL}seed_foods.json?v=${__SEED_VERSION__}`)
        if (!res.ok) throw new Error(`The food list did not download (${res.status}).`)
        await installSeed(await res.json())
      }
      await reloadLibrary()
      await startSafety()
    } catch (e) {
      starting = null
      publish({ status: 'error', error: e instanceof Error ? e.message : String(e) })
    }
  })())
}
async function startSafety() {
  const restored = await startSafetyCopy()
  if (restored) publish({ restored })
}
async function upgrade() {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}seed_foods.json?v=${__SEED_VERSION__}`)
    if (!res.ok) return
    await installSeed(await res.json())
    await reloadLibrary()
  } catch { /* tried again at the next start */ }
}
export async function reloadLibrary() {
  const [foods, aliases] = await Promise.all([db.foods.toArray(), db.foodAliases.toArray()])
  publish({ status: 'ready', dbDown: false, index: new FoodIndex(foods, aliases) })
}

const touched = (foods: Food[]) => { foods.forEach((f) => lib.index.put(f)); publish({}) }

export async function saveFood(food: Omit<Food, 'id'> & { id?: number }): Promise<Food> {
  const id = (await db.foods.put(food as Food)) as number
  const saved = { ...food, id }
  touched([saved])
  return saved
}
/** Remember that this wording means this food, from now on. */
export async function rememberName(phrase: string, foodId: number) {
  const alias: FoodAlias = { alias: aliasKey(phrase), foodId, origin: 'user' }
  if (!alias.alias) return
  await db.foodAliases.put(alias)
  lib.index.setAlias(alias)
  publish({})
}
export async function toggleFavorite(f: Food) {
  await saveFood({ ...f, isFavorite: f.isFavorite ? 0 : 1 })
}
export async function markUsed(ids: number[], at = Date.now()) {
  const foods = [...new Set(ids)].flatMap((id) => lib.index.get(id) ?? []).map((f) => ({ ...f, lastUsedAt: at }))
  await db.foods.bulkPut(foods)
  touched(foods)
}
/** Remove a food you added. Reinstalling the seed brings back any built-in name it had replaced. */
export async function deleteFood(id: number) {
  await db.transaction('rw', db.foods, db.foodAliases, db.meta, async () => {
    await db.foods.delete(id)
    await db.foodAliases.where('foodId').equals(id).delete()
    await db.meta.delete('seedVersion')
  })
  starting = null
  await startLibrary()
}
