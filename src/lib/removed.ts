import { addEntries, dropEntries, getBook } from './logbook'
import type { LogEntry } from './types'

/** Entries taken out by Undo or Delete are kept for two weeks, so a stray tap can always be reversed. */
const KEY = 'tracko.removed'
const KEEP_MS = 14 * 864e5
export interface Removed { at: number; entry: LogEntry }

export function listRemoved(): Removed[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Removed[]).filter((r) => r.at > Date.now() - KEEP_MS) } catch { return [] }
}
const save = (list: Removed[]) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 100))) } catch { /* no room to keep it */ } }

export function removeEntries(ids: number[]) {
  const entries = (getBook().entries ?? []).filter((e) => ids.includes(e.id))
  const at = Date.now()
  save([...entries.map((entry) => ({ at, entry })), ...listRemoved()])
  dropEntries(ids)
}
export function putBack(r: Removed) {
  const { id: _id, ...entry } = r.entry
  addEntries([entry])
  save(listRemoved().filter((x) => x.at !== r.at || x.entry.id !== r.entry.id))
}
