import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { db } from './db'
import { readSafetyCopy, writeSafetyCopy } from './safety'
import type { LogEntry } from './types'

/**
 * The log, as the app sees it: what the database holds plus a journal of changes not confirmed there yet.
 *
 * IndexedDB can stop answering without any error, for example when another copy of the app holds a lock.
 * So every change goes to the journal in localStorage first, which is instant and survives a restart,
 * and leaves it only after the database has committed. Ids are made here, so repeating a write is harmless.
 */
const KEY = 'tracko.journal'
const ANSWER_MS = 2500
const FLUSH_MS = 5000
const RETRY_MS = 15000

type Journal = Record<string, LogEntry | null> // null means deleted
interface Book { entries: LogEntry[] | null; stuck: boolean }

let base: LogEntry[] | null = null
let fromDb = false
let journal: Journal = {}
let flushSlow = false
let book: Book = { entries: null, stuck: false }
const subs = new Set<() => void>()

let lastId = 0
/** Unique across phones and restarts, and still a safe integer. */
export const newId = () => (lastId = Math.max(lastId + 1, Date.now() * 1000 + Math.floor(Math.random() * 1000)))

const readJournal = (): Journal => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return journal } }
const saveJournal = () => { try { localStorage.setItem(KEY, JSON.stringify(journal)) } catch { /* full: it stays in memory and still goes to the database */ } }

function apply(list: LogEntry[], j: Journal): LogEntry[] {
  const m = new Map(list.map((e) => [e.id, e]))
  for (const [id, e] of Object.entries(j)) e ? m.set(+id, e) : m.delete(+id)
  return [...m.values()].sort((a, b) => a.loggedAt - b.loggedAt)
}
function publish() {
  const known = base ?? (Object.keys(journal).length ? [] : null)
  book = { entries: known && apply(known, journal), stuck: (base !== null && !fromDb) || flushSlow }
  if (fromDb && book.entries) writeSafetyCopy(book.entries)
  subs.forEach((f) => f())
}

export const getBook = () => book
export const useBook = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), getBook)

const within = <T,>(p: PromiseLike<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), ms))])

/** Everything logged, for a backup. Falls back to the safety copy if the database does not answer. */
export async function allEntries(): Promise<LogEntry[]> {
  const list = await within(db.logEntries.toArray(), ANSWER_MS).catch(() => base ?? readSafetyCopy()?.entries ?? [])
  return apply(list, { ...readJournal(), ...journal })
}

let flushing = false
async function flush() {
  if (flushing) return
  const todo = Object.entries(journal)
  if (!todo.length) { if (flushSlow) { flushSlow = false; publish() } return }
  flushing = true
  try {
    await within(db.transaction('rw', db.logEntries, async () => {
      await db.logEntries.bulkPut(todo.flatMap(([, e]) => e ?? []))
      await db.logEntries.bulkDelete(todo.filter(([, e]) => !e).map(([id]) => +id))
    }), FLUSH_MS)
    // Bring the shown list up to date before forgetting the journal, so nothing blinks out.
    if (base) base = apply(base, Object.fromEntries(todo))
    const now = { ...readJournal(), ...journal }
    for (const [id, e] of todo) if (JSON.stringify(now[id]) === JSON.stringify(e)) delete now[id]
    journal = now
    saveJournal()
    flushSlow = false
    publish()
  } catch {
    flushSlow = true
    publish()
    setTimeout(flush, RETRY_MS)
  } finally { flushing = false }
  if (!flushSlow && Object.keys(journal).length) void flush()
}

function change(j: Journal) {
  journal = { ...readJournal(), ...journal, ...j }
  saveJournal()
  publish()
  void flush()
}
export function addEntries(list: Omit<LogEntry, 'id'>[]): number[] {
  const made = list.map((e) => ({ ...e, id: newId() }))
  change(Object.fromEntries(made.map((e) => [e.id, e])))
  return made.map((e) => e.id)
}
export function updateEntry(id: number, patch: Partial<LogEntry>) {
  const e = book.entries?.find((x) => x.id === id)
  if (e) change({ [id]: { ...e, ...patch, id } })
}
export const dropEntries = (ids: number[]) => change(Object.fromEntries(ids.map((id) => [id, null])))

let started = false
export function startLogbook() {
  if (started) return
  started = true
  journal = readJournal()
  publish()
  const watch = () => liveQuery(() => db.logEntries.toArray()).subscribe({
    next: (list) => { base = list; fromDb = true; publish() },
    error: () => setTimeout(watch, RETRY_MS),
  })
  watch()
  setTimeout(() => {
    if (fromDb) return
    base = readSafetyCopy()?.entries ?? []
    publish()
  }, ANSWER_MS)
  // Another open copy of the app changed the journal.
  addEventListener('storage', (e) => { if (e.key === KEY) { journal = readJournal(); publish() } })
  void flush()
}
