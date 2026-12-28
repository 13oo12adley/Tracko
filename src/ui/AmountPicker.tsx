import { useState } from 'react'
import { fmt, macrosFor, servingOf, servingWords } from '../lib/amount'
import type { Food, Macros } from '../lib/types'
import { int, MacroLine } from './bits'

const OZ = 28.3495
interface Value { grams: number; label: string }

/** Set an amount in grams, ounces or any serving the food has on file. */
export function AmountPicker({ food, start, onSave, saveLabel }: { food: Macros & Partial<Pick<Food, 'portions' | 'servingG' | 'name' | 'group'>>; start: Value; onSave: (v: Value) => void; saveLabel: string }) {
  const serving = food.servingG && food.name ? servingOf(food as Food) : food.servingG
  const units: [string, number][] = [['g', 1], ['oz', OZ], ...(food.portions ?? [])]
  if (serving && !units.some(([, g]) => g === serving)) units.push(['typical serving', serving])
  // Open in the unit it was written in: "1 × package" shows as 1 package, not 89 g
  const asWritten = start.label.match(/^([\d.]+) (?:× (.+)|(servings?))$/)
  const at = asWritten ? units.findIndex(([l, g], i) => i > 1 && (asWritten[2] ? l.replace(/, nfs$/, '') === asWritten[2] : g === serving)) : -1
  // "1 cup", or a typical serving of something measured in cups, opens in cups rather than grams
  const spoken = start.label.match(/ (cup|tablespoon|teaspoon)s?$/)?.[1] ?? (start.label === '1 serving' && food.name ? servingWords(food as Food)?.match(/ (cup|tablespoon)s?$/)?.[1] : undefined)
  const scoop = spoken ? units.findIndex(([l], i) => i > 1 && l.startsWith(spoken)) : -1
  const inOz = / oz$/.test(start.label) && !/fl oz$/.test(start.label)
  const [unit, setUnit] = useState(scoop > 0 ? scoop : at > 0 ? at : inOz ? 1 : 0)
  const [text, setText] = useState(scoop > 0 ? fmt(start.grams / units[scoop][1]) : at > 0 ? asWritten![1] : fmt(inOz ? start.grams / OZ : start.grams))
  const n = Number(text.replace(',', '.'))
  const ok = Number.isFinite(n) && n > 0
  const grams = ok ? n * units[unit][1] : 0
  const m = macrosFor(food, grams)
  const swap = (i: number) => { setUnit(i); setText(i < 2 ? fmt((grams || start.grams) / units[i][1]) : '1') }
  const label = unit < 2 ? `${fmt(n)} ${units[unit][0]}` : `${fmt(n)} × ${units[unit][0]}`
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ grams, label }) }}>
      <div className="flex gap-2">
        <input className="field !w-28 tabular-nums" inputMode="decimal" aria-label="Amount" value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} />
        <select className="field" aria-label="Unit" value={unit} onChange={(e) => swap(+e.target.value)}>
          {units.map(([l, g], i) => <option key={l + i} value={i}>{i < 2 ? l : `${l} (${fmt(g)} g)`}</option>)}
        </select>
      </div>
      <p className="mt-3 flex items-baseline justify-between"><span className="font-display text-2xl font-bold tabular-nums">{int(m.kcal)} kcal</span><MacroLine m={m} /></p>
      <button className="btn btn-main mt-3 w-full" disabled={!ok}>{saveLabel}</button>
    </form>
  )
}
