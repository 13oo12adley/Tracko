import { useSyncExternalStore } from 'react'

/** Chrome's own install prompt, held until the person taps our button. Safari has no equivalent. */
interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
type State = 'manual' | 'ready' | 'installing' | 'done'

const ua = navigator.userAgent
export const isApple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
export const isPhone = isApple || /Android/.test(ua)
/** Links opened inside another app use that app's browser, which cannot install and may not keep data. */
export const inOtherApp = isApple ? !/Safari\//.test(ua) : /; wv\)/.test(ua)
export const isInstalled = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

let held: InstallEvent | null = null
let state: State = 'manual'
const subs = new Set<() => void>()
const set = (s: State) => { state = s; subs.forEach((f) => f()) }

// Runs as soon as this module loads, because the event can fire before the page is drawn.
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); held = e as InstallEvent; if (state !== 'done') set('ready') })
addEventListener('appinstalled', () => { held = null; set('done') })

export const useInstall = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state)
export async function install() {
  if (!held) return
  const e = held
  held = null // the browser allows each prompt to be used once
  set('installing')
  try {
    await e.prompt()
    // On "accepted" the appinstalled event finishes the job. After a no, Chrome may offer again later.
    if ((await e.userChoice).outcome === 'dismissed') set('manual')
  } catch { set('manual') }
}
