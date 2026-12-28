import { macrosFor, resolveAmount, type Amount } from '../lib/amount'
import { MASS_G, parseMeal, type ParsedItem } from '../lib/parse'
import type { Confidence, FoodIndex } from '../lib/match'
import type { Food, Macros } from '../lib/types'

export interface DraftRow {
  key: string
  item: ParsedItem
  food: Food | null
  confidence: Confidence
  amount: Amount | null
  macros: Macros | null
}
/** Amounts changed by hand, keyed by the exact words they belong to. */
export type Overrides = Record<string, { grams: number; label: string }>

export function readDraft(text: string, index: FoodIndex, rawByDefault: boolean, over: Overrides): DraftRow[] {
  const count = new Map<string, number>()
  const items = parseMeal(text, { isOneFood: (p) => index.isOneFood(p), isFood: (p) => !!index.resolve(p).food })
  return items.map((item) => {
    const n = (count.get(item.text) ?? 0) + 1
    count.set(item.text, n)
    const key = `${item.text}#${n}`
    const weighed = (item.size?.unit ?? item.unit ?? '') in MASS_G
    const { food, confidence } = index.resolve(item.phrase, { rawByDefault, weighed, loose: true })
    if (!food) return { key, item, food, confidence, amount: null, macros: null }
    const amount = over[key] ? { ...over[key], guess: null } : resolveAmount(food, item)
    return { key, item, food, confidence, amount, macros: macrosFor(food, amount.grams) }
  })
}
