import { restoreBackup, type Backup } from './backup'
import { epochDay } from './dates'
import { db } from './db'
import type { Food, LogEntry } from './types'

/**
 * A second copy of the log in localStorage, a different storage system from IndexedDB.
 * It covers the database being lost, damaged or stuck. It cannot cover the whole site's data being
 * cleared, which is what the Back up button is for.
 */
const KEY = 'tracko.safety'
let mayWrite = false
let latest: LogEntry[] | null = null
let timer: ReturnType<typeof setTimeout> | undefined

export function readSafetyCopy(): Backup | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}
export function writeSafetyCopy(entries: LogEntry[]) {
  latest = entries
  if (!mayWrite) return // not until an existing copy has had its chance to be restored
  clearTimeout(timer)
  timer = setTimeout(() => void save(entries), 150)
}
async function save(entries: LogEntry[]) {
  try {
    const [goals, aliases, own] = await Promise.all([
      db.dailyGoals.toArray(),
      db.foodAliases.filter((a) => a.origin === 'user').toArray(),
      db.foods.where('source').anyOf('custom', 'branded', 'off').toArray(),
    ])
    const have = new Set(own.map((f) => f.id))
    const ids = [...new Set([...entries, ...aliases].map((x) => x.foodId))].filter((id) => !have.has(id))
    const rest = (await db.foods.bulkGet(ids)).filter((f): f is Food => !!f)
    const b: Backup = { app: 'tracko', format: 1, exportedAt: new Date().toISOString(), entries, goals, aliases, foods: [...own, ...rest] }
    for (const days of [400, 60, 14]) {
      try {
        const from = epochDay() - days
        localStorage.setItem(KEY, JSON.stringify({ ...b, entries: entries.filter((e) => e.dateEpochDay >= from) }))
        return
      } catch { /* over the size limit: keep fewer days */ }
    }
  } catch { /* the database is not answering: the copy on file stays as it is */ }
}

/** Restore if the log is empty but the copy is not. Only then start keeping the copy up to date. */
export async function startSafetyCopy(): Promise<number> {
  if (mayWrite) return 0
  const copy = readSafetyCopy()
  let restored = 0
  if (copy?.entries?.length && (await db.logEntries.count()) === 0) restored = (await restoreBackup(copy)).entries
  mayWrite = true
  if (latest && !restored) writeSafetyCopy(latest)
  return restored
}
