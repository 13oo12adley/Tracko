import { useEffect, useMemo, useRef, useState } from 'react'
import { rememberName, saveFood, useLibrary } from '../lib/library'
import { lookup, whyFailed, type LookupResult, type NewFood } from '../lib/lookup'
import { getSettings } from '../lib/settings'
import type { Food } from '../lib/types'
import { FoodRow, ShortList } from './bits'
import { FoodForm } from './FoodForm'

const EMPTY: NewFood = { name: '', source: 'custom', group: 'o', kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0, portions: [], servingG: 100, isFavorite: 0, lastUsedAt: 0 }
type Online = 'idle' | 'busy' | LookupResult | { failed: string }

/** One search box: foods on the phone as you type, foods online when you press Search. One tap picks. */
export function FoodFinder({ phrase, unit, current, onPick }: { phrase: string; unit: string; current?: number; onPick: (f: Food) => void }) {
  const { index } = useLibrary()
  const [q, setQ] = useState(phrase)
  const [online, setOnline] = useState<Online>('idle')
  const [label, setLabel] = useState(false)
  const local = useMemo(() => index.suggest(q, 10), [index, q])
  const box = useRef<HTMLInputElement>(null)
  const turn = useRef(0)

  async function search() {
    const query = q.trim()
    if (!query) { box.current?.focus(); return }
    box.current?.blur() // put the keyboard away so the results can be seen
    const mine = ++turn.current
    setOnline('busy')
    try {
      const r = await lookup(query, getSettings().fdcKey)
      if (mine === turn.current) setOnline(r)
    } catch (e) {
      if (mine === turn.current) setOnline({ failed: whyFailed(e) })
    }
  }
  // Nothing here matches what was typed, so go straight to looking online.
  useEffect(() => { if (phrase && !local.length) void search() }, []) // eslint-disable-line

  const pick = async (f: Food | NewFood) => {
    const food = 'id' in f ? f : await saveFood(f)
    if (phrase) await rememberName(phrase, food.id)
    onPick(food)
  }

  if (label) {
    return (
      <>
        <button className="mb-2 min-h-11 font-semibold text-soft" onClick={() => setLabel(false)}>‹ Back to search</button>
        <FoodForm start={{ ...EMPTY, name: q.trim() }} unit={unit} onSave={pick} />
      </>
    )
  }
  const found = typeof online === 'object' && 'foods' in online ? online : null
  return (
    <div>
      <form className="sticky -top-4 z-10 -mx-4 bg-flesh px-4 pb-3 pt-1" onSubmit={(e) => { e.preventDefault(); void search() }}>
        <label htmlFor="find" className="text-sm text-soft">Search for a food</label>
        <div className="mt-1 flex gap-2">
          <input id="find" ref={box} type="search" enterKeyHint="search" className="entry min-w-0 flex-1 rounded-lg px-3 py-2" autoComplete="off" value={q}
            onChange={(e) => { setQ(e.target.value); turn.current++; setOnline('idle') }} />
          <button className="btn btn-main shrink-0" disabled={online === 'busy'}>Search</button>
        </div>
      </form>

      {online !== 'idle' && (
        <section aria-label="Online results" className="mb-5">
          <h3 className="border-b border-rule pb-1 font-display font-bold">Online</h3>
          {online === 'busy' && <p role="status" className="py-3 text-soft">Searching…</p>}
          {typeof online === 'object' && 'failed' in online && <p role="alert" className="py-3">{online.failed}</p>}
          {found?.note && <p className="pt-2 text-sm text-soft">{found.note}</p>}
          {found && !found.foods.length && <p className="py-3 text-soft">Nothing found online. Try fewer words, such as just the brand.</p>}
          {found && <ShortList key={turn.current} items={found.foods} first={4}>{(f, i) => <FoodRow key={i} food={{ ...f, id: 0 }} onClick={() => pick(f)} />}</ShortList>}
        </section>
      )}
      {local.length > 0 && (
        <section aria-label="On this phone">
          <h3 className="border-b border-rule pb-1 font-display font-bold">On this phone</h3>
          <ShortList key={`${q}|${online === 'idle'}`} items={local} first={online === 'idle' ? 4 : 2}>{(f) => <FoodRow key={f.id} food={f} selected={f.id === current} onClick={() => pick(f)} />}</ShortList>
        </section>
      )}
      {online === 'idle' && <p className="mt-4 text-soft">{local.length ? 'Not listed? ' : ''}Press Search to look online, including brands.</p>}
      <button className="btn mt-4 w-full" onClick={() => setLabel(true)}>Type it in from the label</button>
      <p className="mt-3 text-sm text-soft">Numbers are for the serving shown. You set how much you had next.</p>
    </div>
  )
}
