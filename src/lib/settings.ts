import { useSyncExternalStore } from 'react'

export interface Settings {
  /** Which form a plain "12 oz chicken" means. */
  weighed: 'cooked' | 'raw'
  theme: 'dark' | 'light'
  fdcKey: string
}
const KEY = 'tracko.settings'
const DEFAULTS: Settings = { weighed: 'cooked', theme: 'dark', fdcKey: '' }
const read = (): Settings => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULTS }
}
let current = read()
const subs = new Set<() => void>()
export const getSettings = () => current
export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(current)) } catch { /* storage full or blocked: keep it for this session */ }
  subs.forEach((f) => f())
}
export const useSettings = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), getSettings)
