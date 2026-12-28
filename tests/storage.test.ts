import 'fake-indexeddb/auto'
import { beforeAll, expect, it, vi } from 'vitest'
import { seed } from './helpers'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
const { db, goalFor } = await import('../src/lib/db')
const lib = await import('../src/lib/library')
const { makeBackup, restoreBackup } = await import('../src/lib/backup')
const small = { ...seed, foods: seed.foods.filter((f) => f[1] === 2) }
const cola = () => db.foods.where('name').equals('Soft drink, cola').first()

beforeAll(async () => { await lib.installSeed(small); await lib.reloadLibrary() }, 60000)

it('keeps favorites, ids and chosen names through a seed upgrade', async () => {
  const f = (await cola())!
  await lib.toggleFavorite(f)
  const milk = (await db.foods.where('name').equals('Milk, whole').first())!
  await lib.rememberName('milk', milk.id)
  const n = await db.foods.count()
  await lib.installSeed({ ...small, version: small.version + 1 })
  expect(await db.foods.count()).toBe(n)
  expect(await cola()).toMatchObject({ id: f.id, isFavorite: 1 })
  expect((await db.foodAliases.get('milk'))!.foodId).toBe(milk.id)
}, 60000)

it('uses the goal that was in force on the day', async () => {
  const g = { protein: 1, carbs: 1, fat: 1 }
  await db.dailyGoals.bulkPut([{ effectiveEpochDay: 100, kcal: 2000, ...g }, { effectiveEpochDay: 200, kcal: 1800, ...g }])
  expect(await goalFor(99)).toBeUndefined()
  expect((await goalFor(150))!.kcal).toBe(2000)
  expect((await goalFor(200))!.kcal).toBe(1800)
})

it('moves a backup to another phone, where food ids differ, without doubling it', async () => {
  const mine = await lib.saveFood({ name: 'Grandma stew', source: 'custom', group: 'o', kcal: 90, protein: 6, carbs: 7, fat: 4, fiber: 0, sugar: 0, sodium: 0, portions: [], servingG: 300, isFavorite: 0, lastUsedAt: 0 })
  await lib.rememberName('stew', mine.id)
  await db.logEntries.add({ dateEpochDay: 20000, mealType: 'dinner', foodId: mine.id, name: mine.name, text: 'stew', grams: 300, amountLabel: '1 serving', loggedAt: 5, kcal: 270, protein: 18, carbs: 21, fat: 12 } as never)
  const file = JSON.parse(JSON.stringify(await makeBackup()))
  await db.logEntries.clear()
  await db.foods.delete(mine.id)
  await db.foodAliases.delete('stew')
  await lib.saveFood({ ...mine, id: undefined, name: 'Something else' }) // shift the ids
  expect(await restoreBackup(file)).toEqual({ entries: 1, foods: 1 })
  expect(await restoreBackup(file)).toEqual({ entries: 0, foods: 0 })
  const e = (await db.logEntries.toArray())[0]
  expect((await db.foods.get(e.foodId))!.name).toBe('Grandma stew')
  expect(lib.getLibrary().index.resolve('stew').food!.name).toBe('Grandma stew')
  await expect(restoreBackup({ hello: 1 })).rejects.toThrow(/not a Tracko backup/)
}, 60000)

it('restores the log from the safety copy when the database comes back empty, and never blanks the copy first', async () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
  await db.logEntries.clear()
  const f = (await cola())!
  const { epochDay } = await import('../src/lib/dates')
  await db.logEntries.add({ dateEpochDay: epochDay(), mealType: 'lunch', foodId: f.id, name: f.name, text: 'coke', grams: 372, amountLabel: '1 can', loggedAt: 9, kcal: 156, protein: 0, carbs: 38, fat: 0 } as never)
  const first = await import('../src/lib/safety')
  expect(await first.startSafetyCopy()).toBe(0)
  await vi.waitFor(() => expect(store.get('tracko.safety')).toContain('"text":"coke"'))
  const copy = store.get('tracko.safety')!
  await db.logEntries.clear() // the database is lost; the app starts again
  store.set('tracko.safety', copy)
  vi.resetModules()
  const { db: db2 } = await import('../src/lib/db')
  const again = await import('../src/lib/safety')
  store.set('tracko.safety', copy)
  expect(await again.startSafetyCopy()).toBe(1)
  expect(await db2.logEntries.count()).toBe(1)
}, 60000)
