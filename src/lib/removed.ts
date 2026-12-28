import { db } from './db'
import type { LogEntry } from './types'

/** Entries taken out by Undo or Delete are kept for two weeks, so a stray tap can always be reversed. */
const KEY = 'tracko.removed'
const KEEP_MS = 14 * 864e5
export interface Removed { at: number; entry: LogEntry }

export function listRemoved(): Removed[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Removed[]).filter((r) => r.at > Date.now() - KEEP_MS) } catch { return [] }
}
const save = (list: Removed[]) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 100))) } catch { /* no room to keep it */ } }

export async function removeEntries(ids: number[]) {
  const entries = (await db.logEntries.bulkGet(ids)).filter((e): e is LogEntry => !!e)
  const at = Date.now()
  save([...entries.map((entry) => ({ at, entry })), ...listRemoved()])
  await db.logEntries.bulkDelete(ids)
}
export async function putBack(r: Removed) {
  const { id: _id, ...entry } = r.entry
  await db.logEntries.add(entry as LogEntry)
  save(listRemoved().filter((x) => x.at !== r.at || x.entry.id !== r.entry.id))
}
