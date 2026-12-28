import { db } from './db'
import { allEntries, newId } from './logbook'
import { reloadLibrary } from './library'
import type { DailyGoal, Food, FoodAlias, LogEntry } from './types'

export interface Backup {
  app: 'tracko'
  format: 1
  exportedAt: string
  foods: Food[]
  aliases: FoodAlias[]
  entries: LogEntry[]
  goals: DailyGoal[]
}
const isSeed = (f: Food) => f.source === 'foundation' || f.source === 'sr' || f.source === 'fndds' || f.source === 'label'

export async function makeBackup(): Promise<Backup> {
  const [entries, goals, aliases, allFoods] = await Promise.all([
    allEntries(), db.dailyGoals.toArray(), db.foodAliases.filter((a) => a.origin === 'user').toArray(), db.foods.toArray(),
  ])
  const needed = new Set([...entries.map((e) => e.foodId), ...aliases.map((a) => a.foodId)])
  return {
    app: 'tracko', format: 1, exportedAt: new Date().toISOString(), entries, goals, aliases,
    foods: allFoods.filter((f) => !isSeed(f) || f.isFavorite || needed.has(f.id)),
  }
}

/** Merge a backup in. Running it twice adds nothing the second time. Food ids differ between phones, so they are remapped. */
export async function restoreBackup(raw: unknown): Promise<{ entries: number; foods: number }> {
  const b = raw as Backup
  if (b?.app !== 'tracko' || b.format !== 1 || ![b.entries, b.foods, b.aliases, b.goals].every(Array.isArray)) throw new Error('That file is not a Tracko backup.')
  const result = await db.transaction('rw', db.foods, db.foodAliases, db.logEntries, db.dailyGoals, async () => {
    const existing = await db.foods.toArray()
    const key = (f: Food) => (f.fdcId ? `fdc:${f.fdcId}` : `${f.source}:${f.name.toLowerCase()}:${Math.round(f.kcal)}`)
    const have = new Map(existing.map((f) => [key(f), f]))
    const idMap = new Map<number, number>()
    let foods = 0
    for (const f of b.foods) {
      const mine = have.get(key(f))
      if (mine) {
        idMap.set(f.id, mine.id)
        await db.foods.update(mine.id, { isFavorite: mine.isFavorite || f.isFavorite, lastUsedAt: Math.max(mine.lastUsedAt, f.lastUsedAt) })
      } else {
        const { id, ...rest } = f
        idMap.set(id, (await db.foods.add(rest as Food)) as number)
        foods++
      }
    }
    const mark = (e: LogEntry) => `${e.dateEpochDay}|${e.loggedAt}|${e.name}|${e.grams}`
    const now = await db.logEntries.toArray()
    const seen = new Set(now.map(mark))
    const ids = new Set(now.map((e) => e.id))
    // Old entries had small numbers that repeat between phones; those get a new id.
    const made = (id: number) => id > 1e12
    const add = b.entries.filter((e) => !seen.has(mark(e)) && !(made(e.id) && ids.has(e.id))).map((e) => ({ ...e, id: made(e.id) ? e.id : newId(), foodId: idMap.get(e.foodId) ?? 0 }))
    await db.logEntries.bulkPut(add)
    await db.dailyGoals.bulkPut(b.goals)
    await db.foodAliases.bulkPut(b.aliases.flatMap((a) => (idMap.has(a.foodId) ? [{ ...a, foodId: idMap.get(a.foodId)! }] : [])))
    return { entries: add.length, foods }
  })
  await reloadLibrary()
  return result
}
