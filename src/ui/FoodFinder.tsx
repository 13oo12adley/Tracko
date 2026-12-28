import { useMemo, useState } from 'react'
import { rememberName, saveFood, useLibrary } from '../lib/library'
import { lookup, searchOff, type LookupResult, type NewFood } from '../lib/lookup'
import { getSettings } from '../lib/settings'
import type { Food } from '../lib/types'
import { FoodRow } from './bits'
import { FoodForm } from './FoodForm'

const EMPTY: NewFood = { name: '', source: 'custom', group: 'o', kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0, portions: [], servingG: 100, isFavorite: 0, lastUsedAt: 0 }

/** Search on the phone, then online, or type a label in. The choice is remembered for this wording. */
export function FoodFinder({ phrase, unit, current, onPick }: { phrase: string; unit: string; current?: number; onPick: (f: Food) => void }) {
  const { index } = useLibrary()
  const [q, setQ] = useState(phrase)
  const [online, setOnline] = useState<'idle' | 'busy' | LookupResult | { failed: string }>('idle')
  const [form, setForm] = useState<NewFood | null>(null)
  const local = useMemo(() => index.search(q, { limit: 8, prefix: true }).filter((h) => h.coverage > 0.5), [index, q])

  const choose = async (f: Food) => { if (phrase) await rememberName(phrase, f.id); onPick(f) }
  const goOnline = async (which: 'both' | 'off') => {
    setOnline('busy')
    try {
      setOnline(which === 'both' ? await lookup(q, getSettings().fdcKey) : { foods: await searchOff(q), from: 'off' })
    } catch {
      setOnline({ failed: navigator.onLine ? 'The food databases could not be reached. Try again in a minute, or enter the label yourself.' : 'You are offline. Enter the label yourself, or try again when you have a connection.' })
    }
  }
  if (form) {
    return (
      <>
        <button className="mb-3 min-h-11 font-semibold text-soft" onClick={() => setForm(null)}>‹ Back to results</button>
        <FoodForm start={form} unit={unit} onSave={async (f) => choose(await saveFood(f))} />
      </>
    )
  }
  return (
    <div>
      <input type="search" enterKeyHint="search" className="field" aria-label="Search foods" value={q} onChange={(e) => { setQ(e.target.value); setOnline('idle') }} />
      {online === 'idle' && <div className="mt-1">{local.map((h) => <FoodRow key={h.food.id} food={h.food} selected={h.food.id === current} onClick={() => choose(h.food)} />)}</div>}
      {online === 'idle' && !local.length && <p className="mt-3 text-soft">Nothing on this phone matches. Look it up online once and it stays here.</p>}
      {online === 'busy' && <p role="status" className="mt-3 text-soft">Searching…</p>}
      {typeof online === 'object' && 'failed' in online && <p role="alert" className="mt-3">{online.failed}</p>}
      {typeof online === 'object' && 'foods' in online && (
        <div className="mt-3">
          {online.note && <p className="mb-1 text-soft">{online.note}</p>}
          <p className="text-sm text-soft">{online.foods.length ? `From ${online.from === 'usda' ? 'USDA' : 'Open Food Facts'}, per 100 g` : 'Nothing found online. Try fewer words, or enter the label yourself.'}</p>
          {online.foods.map((f, i) => <FoodRow key={i} food={f} onClick={() => setForm(f)} />)}
        </div>
      )}
      <div className="mt-4 grid gap-2">
        {typeof online === 'object' && 'foods' in online && online.from === 'usda'
          ? <button className="btn" onClick={() => goOnline('off')}>Search Open Food Facts too</button>
          : <button className="btn btn-main" disabled={online === 'busy' || !q.trim()} onClick={() => goOnline('both')}>Look up online</button>}
        <button className="btn" onClick={() => setForm({ ...EMPTY, name: q.trim() })}>Enter the label yourself</button>
      </div>
    </div>
  )
}
