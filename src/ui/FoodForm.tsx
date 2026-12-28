import { useState } from 'react'
import type { NewFood } from '../lib/lookup'
import type { Food } from '../lib/types'
import { MACROS } from './bits'

const r1 = (n: number) => String(Math.round(n * 10) / 10)

/** Confirm or enter a food the way a label shows it: numbers for one serving of a known weight. */
export function FoodForm({ start, unit, onSave }: { start: NewFood | Food; unit: string; onSave: (f: NewFood | Food) => void }) {
  const known = start.portions.find(([l]) => l.toLowerCase().includes(unit))
  const g0 = known?.[1] || start.servingG || 100
  const [name, setName] = useState(start.name)
  const [weight, setWeight] = useState(r1(g0))
  const at = (per100: number, g: number) => r1((per100 * g) / 100)
  const [v, setV] = useState({ kcal: at(start.kcal, g0), protein: at(start.protein, g0), carbs: at(start.carbs, g0), fat: at(start.fat, g0) })
  const blank = !start.kcal && !start.protein && !start.carbs && !start.fat
  const num = (s: string) => Number(s.replace(',', '.'))
  const w = num(weight)
  const ok = name.trim() && w > 0 && Object.values(v).every((x) => num(x) >= 0) && (num(v.kcal) > 0 || !blank)
  /** Picking another weight for a food we have data on rescales the numbers. */
  const reweigh = (s: string) => {
    setWeight(s)
    const g = num(s)
    if (!blank && g > 0) setV({ kcal: at(start.kcal, g), protein: at(start.protein, g), carbs: at(start.carbs, g), fat: at(start.fat, g) })
  }
  const save = () => {
    const per100 = (s: string) => (num(s) * 100) / w
    const portions = [[unit, w] as [string, number], ...start.portions.filter(([l]) => l !== unit)]
    onSave({ ...start, name: name.trim(), kcal: per100(v.kcal), protein: per100(v.protein), carbs: per100(v.carbs), fat: per100(v.fat), servingG: w, portions })
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) save() }} className="grid gap-3">
      <label className="grid gap-1">Food name<input className="field" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="grid gap-1">
        Weight of 1 {unit}, in grams
        <input className="field tabular-nums" inputMode="decimal" value={weight} onChange={(e) => reweigh(e.target.value)} />
      </label>
      {start.portions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {start.portions.slice(0, 4).map(([l, g]) => (
            <button type="button" key={l} className="btn !min-h-10 !px-3 text-sm" onClick={() => reweigh(r1(g))}>Same as 1 {l} ({r1(g)} g)</button>
          ))}
        </div>
      )}
      <fieldset className="grid grid-cols-4 gap-2">
        <legend className="mb-1">In that {unit}</legend>
        {[{ key: 'kcal' as const, name: 'kcal', text: '' }, ...MACROS].map((x) => (
          <label key={x.key} className={`grid gap-1 text-sm font-semibold ${x.text}`}>{x.name}
            <input className="field !px-2 font-normal tabular-nums text-ink" inputMode="decimal" value={v[x.key]} onChange={(e) => setV({ ...v, [x.key]: e.target.value })} onFocus={(e) => e.target.select()} />
          </label>
        ))}
      </fieldset>
      <button className="btn btn-main" disabled={!ok}>Save food</button>
    </form>
  )
}
