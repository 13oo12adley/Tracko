import { Component, useEffect, useState, type ReactNode } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { startLibrary, useLibrary } from './lib/library'
import { useSettings } from './lib/settings'
import { FoodsPage } from './ui/FoodsPage'
import { LogPage } from './ui/LogPage'
import { SettingsPage } from './ui/SettingsPage'

function StorageDown() {
  return (
    <div role="alert" className="page">
      <h1 className="font-display text-2xl font-bold">Your log could not be opened</h1>
      <p className="mt-3">Tracko has not deleted anything. The phone’s browser lost its connection to the saved data, which reopening usually fixes.</p>
      <p className="mt-3">Try again. If that does not work, close Tracko completely and open it again. Do not remove the app or clear browser data, because that would erase the log.</p>
      <button className="btn btn-main mt-4 w-full" onClick={() => location.reload()}>Try again</button>
    </div>
  )
}
/** A failed read must never look like an empty log. */
export class Guard extends Component<{ children: ReactNode }, { down: boolean }> {
  state = { down: false }
  static getDerivedStateFromError() { return { down: true } }
  render() { return this.state.down ? <StorageDown /> : this.props.children }
}

const isPhone = /iPhone|iPad|iPod|Android/.test(navigator.userAgent)
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent)
const installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
/** Links opened inside another app use a throwaway browser whose data can disappear. */
const inOtherApp = isApple ? !/Safari\//.test(navigator.userAgent) : /; wv\)/.test(navigator.userAgent)

const TABS = [['log', 'Log'], ['foods', 'Foods'], ['settings', 'Settings']] as const

export function App() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('log')
  const { status, error, dbDown, restored } = useLibrary()
  const { theme } = useSettings()
  const { needRefresh: [stale], updateServiceWorker } = useRegisterSW()
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#211a2b' : '#f3eff6')
  }, [theme])
  if (dbDown) return <StorageDown />
  return (
    <>
      <main className="page">
        {stale && (
          <p className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-lift px-3 py-2">
            A new version is ready.
            <button className="btn btn-main shrink-0" onClick={() => updateServiceWorker(true)}>Update</button>
          </p>
        )}
        {isPhone && !installed && (
          <p className="mb-3 rounded-lg bg-lift px-3 py-2">
            {inOtherApp ? `You are inside another app’s browser, where your log may not be kept. Open this page in ${isApple ? 'Safari' : 'Chrome'} instead.`
              : `This is a browser tab. Add Tracko to your Home Screen before you log${isApple ? ', because the Home Screen app keeps its own log and starts empty' : ''}. Settings shows how.`}
          </p>
        )}
        {!!restored && <p role="status" className="mb-3 rounded-lg bg-lift px-3 py-2">Your log was missing, so Tracko restored {restored} {restored === 1 ? 'entry' : 'entries'} from its safety copy.</p>}
        {status === 'installing' && <p role="status" className="mb-3 rounded-lg bg-lift px-3 py-2">Setting up the food list. This happens once.</p>}
        {status === 'error' && (
          <div role="alert" className="mb-3 rounded-lg bg-lift px-3 py-2">
            <p>The food list could not be set up. {error}</p>
            <button className="btn btn-main mt-2" onClick={() => startLibrary()}>Try again</button>
          </div>
        )}
        <div hidden={tab !== 'log'}><LogPage /></div>
        {tab === 'foods' && <FoodsPage />}
        {tab === 'settings' && <SettingsPage />}
      </main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 border-t border-rule bg-skin pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-[34rem]">
          {TABS.map(([id, name]) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); scrollTo(0, 0) }}
              className={`-mt-px flex-1 border-t-2 py-3.5 font-semibold ${tab === id ? 'border-ink' : 'border-transparent text-soft'}`}>{name}</button>
          ))}
        </div>
      </nav>
    </>
  )
}
