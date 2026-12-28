import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { startLibrary, useLibrary } from './lib/library'
import { useSettings } from './lib/settings'
import { FoodsPage } from './ui/FoodsPage'
import { LogPage } from './ui/LogPage'
import { SettingsPage } from './ui/SettingsPage'

const TABS = [['log', 'Log'], ['foods', 'Foods'], ['settings', 'Settings']] as const

export function App() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('log')
  const { status, error } = useLibrary()
  const { theme } = useSettings()
  const { needRefresh: [stale], updateServiceWorker } = useRegisterSW()
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#211a2b' : '#f3eff6')
  }, [theme])
  return (
    <>
      <main className="page">
        {stale && (
          <p className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-lift px-3 py-2">
            A new version is ready.
            <button className="btn btn-main shrink-0" onClick={() => updateServiceWorker(true)}>Update</button>
          </p>
        )}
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
