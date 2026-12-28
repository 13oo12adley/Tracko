import { liveQuery } from 'dexie'
import { restoreBackup, type Backup } from './backup'
import { epochDay } from './dates'
import { db } from './db'
import type { Food } from './types'

/**
 * A second copy of the log in localStorage, a different storage system from IndexedDB.
 * It covers the database being lost or damaged. It cannot cover the whole site's data being
 * cleared, which is what the Back up button is for.
 */
const KEY = 'tracko.safety'

async function snapshot(days: number): Promise<Backup> {
  const [entries, goals, aliases, own] = await Promise.all([
    db.logEntries.where('dateEpochDay').aboveOrEqual(epochDay() - days).toArray(),
    db.dailyGoals.toArray(),
    db.foodAliases.filter((a) => a.origin === 'user').toArray(),
    db.foods.where('source').anyOf('custom', 'branded', 'off').toArray(),
  ])
  const have = new Set(own.map((f) => f.id))
  const ids = [...new Set([...entries, ...aliases].map((x) => x.foodId))].filter((id) => !have.has(id))
  const rest = (await db.foods.bulkGet(ids)).filter((f): f is Food => !!f)
  return { app: 'tracko', format: 1, exportedAt: new Date().toISOString(), entries, goals, aliases, foods: [...own, ...rest] }
}

function write(b: Backup) {
  for (const days of [400, 60, 14]) {
    try {
      const from = epochDay() - days
      localStorage.setItem(KEY, JSON.stringify({ ...b, entries: b.entries.filter((e) => e.dateEpochDay >= from) }))
      return
    } catch { /* over the size limit: keep fewer days */ }
  }
}

let started = false
/** Restore first if the log is empty but the copy is not. Only then start keeping the copy up to date. */
export async function startSafetyCopy(): Promise<number> {
  if (started) return 0
  started = true
  let restored = 0
  try {
    const copy = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Backup | null
    if (copy?.entries?.length && (await db.logEntries.count()) === 0) restored = (await restoreBackup(copy)).entries
  } catch (e) {
    started = false
    throw e // never overwrite a copy that could not be restored
  }
  liveQuery(() => snapshot(400)).subscribe({ next: write, error: () => {} })
  return restored
}
