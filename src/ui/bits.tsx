import { useState, type ReactNode } from 'react'
import { fmt, macrosFor, servingOf, servingWords } from '../lib/amount'
import type { Food, Macros } from '../lib/types'

export const MACROS = [
  { key: 'protein', name: 'Protein', per: 4, bg: 'bg-beet', text: 'text-beet' },
  { key: 'carbs', name: 'Carbs', per: 4, bg: 'bg-corn', text: 'text-corn' },
  { key: 'fat', name: 'Fat', per: 9, bg: 'bg-avocado', text: 'text-avocado' },
] as const
export const int = (n: number) => Math.round(n).toLocaleString()

export function MacroLine({ m, className = '' }: { m: Macros; className?: string }) {
  return (
    <span className={`flex gap-3 text-sm tabular-nums ${className}`}>
      {MACROS.map((x) => (
        <span key={x.key}><span className={`${x.text} font-semibold`}>{int(m[x.key])}</span><span className="text-soft"> {x.name.toLowerCase()}</span></span>
      ))}
    </span>
  )
}
export const SOURCE: Record<Food['source'], string> = {
  foundation: 'USDA', sr: 'USDA', fndds: 'USDA', branded: 'USDA branded', off: 'Open Food Facts', label: 'Published figures', custom: 'Yours',
}
/** USDA's catalog shorthand, put into words. Display only. */
export const niceName = (n: string) =>
  n.replace(/,? NFS\b/g, '').replace(/,? NS as to [^,]+/g, '').replace(/, from raw$/, '').replace(/^Candies, (MARS SNACKFOOD US, |HERSHEY, )?/, '')

/** A food with the numbers for one serving, and what that serving is. */
export function FoodRow({ food, onClick, selected }: { food: Food; onClick: () => void; selected?: boolean }) {
  const g = servingOf(food), words = servingWords(food), m = macrosFor(food, g)
  return (
    <button onClick={onClick} aria-pressed={selected} className={`block w-full border-b border-rule py-2.5 text-left last:border-0 ${selected ? 'font-semibold' : ''}`}>
      <span className="flex justify-between gap-3 leading-snug">
        <span>{niceName(food.name)}{selected && <span className="font-normal text-soft"> (in use)</span>}</span>
        <span className="shrink-0 tabular-nums">{int(m.kcal)} kcal</span>
      </span>
      <span className="block text-sm font-normal">{words ? `${words}, ${fmt(g)} g` : '100 g (no serving size given)'}</span>
      <MacroLine m={m} className="font-normal" />
    </button>
  )
}

/** The first few, and the rest only when asked for. */
export function ShortList<T>({ items, first, children }: { items: T[]; first: number; children: (item: T, i: number) => ReactNode }) {
  const [all, setAll] = useState(false)
  // One leftover is not worth a button
  const shown = all || items.length <= first + 1 ? items : items.slice(0, first)
  return (
    <>
      {shown.map(children)}
      {shown.length < items.length && <button className="min-h-11 w-full py-2 text-left font-semibold underline underline-offset-4" onClick={() => setAll(true)}>Show {items.length - shown.length} more</button>}
    </>
  )
}
