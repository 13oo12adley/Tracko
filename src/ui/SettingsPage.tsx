import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type ReactNode } from 'react'
import { makeBackup, restoreBackup } from '../lib/backup'
import { db, goalFor } from '../lib/db'
import { listRemoved, putBack } from '../lib/removed'
import { setSettings, useSettings } from '../lib/settings'
import { dayTitle, epochDay } from '../lib/dates'
import { int, MACROS, niceName } from './bits'

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-7"><h2 className="border-b border-rule pb-1 font-display text-lg font-bold">{title}</h2><div className="mt-3 grid gap-3">{children}</div></section>
)

function Choice<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex gap-2">
      {options.map(([v, l]) => <button key={v} role="radio" aria-checked={v === value} className={`btn flex-1 ${v === value ? 'btn-main' : ''}`} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  )
}

function Goals() {
  const today = epochDay()
  const goal = useLiveQuery(async () => (await goalFor(today)) ?? null, [today])
  const [v, setV] = useState<Record<string, string> | null>(null)
  const [saved, setSaved] = useState(false)
  const show = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => v?.[k] ?? (goal?.[k] ? String(goal[k]) : '')
  const n = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => Number(show(k).replace(',', '.')) || 0
  const fromMacros = MACROS.reduce((a, x) => a + n(x.key) * x.per, 0)
  return (
    <form className="grid gap-3" onSubmit={async (e) => {
      e.preventDefault()
      await db.dailyGoals.put({ effectiveEpochDay: today, kcal: n('kcal'), protein: n('protein'), carbs: n('carbs'), fat: n('fat') })
      setV(null); setSaved(true)
    }}>
      <div className="grid grid-cols-4 gap-2">
        {[{ key: 'kcal' as const, name: 'kcal', text: '' }, ...MACROS].map((x) => (
          <label key={x.key} className={`grid gap-1 text-sm font-semibold ${x.text}`}>{x.name}{x.key !== 'kcal' && ' (g)'}
            <input className="field !px-2 font-normal tabular-nums text-ink" inputMode="numeric" value={show(x.key)} onChange={(e) => { setSaved(false); setV({ ...v, [x.key]: e.target.value }) }} />
          </label>
        ))}
      </div>
      {fromMacros > 0 && Math.abs(fromMacros - n('kcal')) > 50 && (
        <p className="text-sm text-soft">Those grams add up to {int(fromMacros)} kcal. <button type="button" className="font-semibold text-ink underline underline-offset-2" onClick={() => { setSaved(false); setV({ ...v, kcal: String(Math.round(fromMacros)) }) }}>Use that</button></p>
      )}
      <button className="btn btn-main" disabled={!n('kcal') || !v}>{saved ? 'Goal saved' : 'Save goal'}</button>
      <p className="text-sm text-soft">Applies from today on. Earlier days keep the goal they had.</p>
    </form>
  )
}

export function SettingsPage() {
  const s = useSettings()
  const [kept, setKept] = useState<boolean | null>(null)
  const [note, setNote] = useState('')
  const [removed, setRemoved] = useState(listRemoved)
  const [key, setKey] = useState(s.fdcKey)
  useEffect(() => { navigator.storage?.persisted?.().then(setKept).catch(() => {}) }, [])
  const count = useLiveQuery(() => db.logEntries.count())
  const installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent)

  async function backup() {
    const name = `tracko-backup-${new Date().toISOString().slice(0, 10)}.json`
    const file = new File([JSON.stringify(await makeBackup())], name, { type: 'application/json' })
    if (iphone && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    setNote(`Saved ${name}.`)
  }
  async function restore(file?: File) {
    if (!file) return
    try {
      const r = await restoreBackup(JSON.parse(await file.text()))
      setNote(`Added ${r.entries} log ${r.entries === 1 ? 'entry' : 'entries'} and ${r.foods} ${r.foods === 1 ? 'food' : 'foods'}.`)
    } catch (e) { setNote(e instanceof SyntaxError ? 'That file is not a Tracko backup.' : e instanceof Error ? e.message : 'The backup could not be read.') }
  }
  return (
    <>
      <h1 className="font-display text-2xl font-bold">Settings</h1>
      {!installed && (
        <Section title="Put it on your Home Screen">
          <p>{iphone ? 'In Safari, tap Share, then Add to Home Screen. Do this before you start logging, because the Home Screen app keeps its own separate data.' : 'In Chrome, open the menu and choose Add to Home screen or Install app.'}</p>
        </Section>
      )}
      <Section title="Daily goal"><Goals /></Section>
      <Section title="When I weigh meat, rice or pasta">
        <Choice name="Weighed" value={s.weighed} options={[['cooked', 'It is cooked'], ['raw', 'It is raw']]} onChange={(weighed) => setSettings({ weighed })} />
        <p className="text-sm text-soft">Used when you do not say. Typing “raw” or “cooked” always wins. Raw applies to common staples.</p>
      </Section>
      <Section title="Online lookup">
        <p>Branded foods are looked up once, only when you ask, and then kept on this phone. It works without a key for about 30 searches an hour. A free key from <a className="font-semibold underline underline-offset-2" href="https://fdc.nal.usda.gov/api-key-signup" target="_blank" rel="noreferrer">USDA</a> raises that to 1,000.</p>
        <label className="grid gap-1">USDA key (optional)
          <input className="field" autoComplete="off" autoCapitalize="off" spellCheck={false} value={key} onChange={(e) => { setKey(e.target.value); setSettings({ fdcKey: e.target.value.trim() }) }} />
        </label>
      </Section>
      <Section title="Your data">
        <p>{int(count ?? 0)} log {count === 1 ? 'entry' : 'entries'}, stored only on this phone. {kept === true ? 'The browser has agreed not to clear it.' : kept === false ? 'The browser may clear it if space runs low, so keep backups.' : ''}</p>
        <div className="flex gap-2">
          <button className="btn btn-main flex-1" onClick={backup}>Back up</button>
          <label className="btn flex flex-1 cursor-pointer items-center justify-center focus-within:outline-2">Restore
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { restore(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        </div>
        {note && <p role="status">{note}</p>}
      </Section>
      {removed.length > 0 && (
        <Section title="Recently removed">
          <p className="text-sm text-soft">Entries you undid or deleted, kept for two weeks.</p>
          <ul>{removed.map((r) => (
            <li key={`${r.at}-${r.entry.id}`} className="flex items-center justify-between gap-3 border-b border-rule py-2 last:border-0">
              <span className="min-w-0 leading-snug">{niceName(r.entry.name)}<span className="block text-sm text-soft">{dayTitle(r.entry.dateEpochDay)}, {r.entry.amountLabel}, {int(r.entry.kcal)} kcal</span></span>
              <button className="btn shrink-0" onClick={async () => { await putBack(r); setRemoved(listRemoved()) }}>Put back</button>
            </li>
          ))}</ul>
        </Section>
      )}
      <Section title="Appearance">
        <Choice name="Appearance" value={s.theme} options={[['dark', 'Dark'], ['light', 'Light']]} onChange={(theme) => setSettings({ theme })} />
      </Section>
      <p className="mt-8 text-sm text-soft">Food data: USDA FoodData Central (public domain) and Open Food Facts (Open Database License). Values are averages, not medical advice.</p>
    </>
  )
}
