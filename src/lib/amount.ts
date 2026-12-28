import { MASS_G, VOLUME_ML, type Quantity } from './parse'
import { tokenize } from './text'
import type { Food, Macros } from './types'

export interface Amount {
  grams: number
  /** What the user will read, e.g. "0.5 can (12 fl oz)" */
  label: string
  /** Set when we had to guess, so the UI can say so. */
  guess: string | null
}

const UNIT_WORDS: Record<string, string[]> = {
  slice: ['slice', 'piece', 'strip'], strip: ['strip', 'slice'], piece: ['piece', 'slice', 'item', 'each'],
  package: ['package', 'packet', 'pack', 'bag', 'pouch'], bag: ['bag', 'package'], box: ['box', 'package'], container: ['container', 'carton'],
  fillet: ['fillet', 'filet'], bar: ['bar'], stalk: ['stalk', 'rib'], square: ['square', 'piece'], glass: ['glass'], patty: ['patty'], half: ['half'], roll: ['roll'],
}
/** Portions that hold many pieces, or are just a measure. Anything else on file is one piece of the food. */
const NOT_A_PIECE = /^(cup|tablespoon|teaspoon|fl oz|quart|pint|gallon|serving|single serving|nlea|package|bag|box|container|carton|can\b|bottle|jar|sleeve|bowl|unit|order|large pot|small pot|kids|value|recipe|loaf|pie\b|cake\b|pizza|\d)|\b(bag|package|order|serving|drink)\b/
const FALLBACK_ML: Record<string, number> = { glass: 240, mug: 240, can: 355, bottle: 500, shot: 44, splash: 15, bowl: 350 }
const FALLBACK_G: Record<string, number> = { handful: 30, splash: 15, drizzle: 7, dollop: 15, pat: 5, pinch: 0.4, dash: 0.6, clove: 3 }
const SIZES = new Set(['small', 'medium', 'large', 'regular', 'miniature', 'mini', 'extra'])
const COUNTABLE = new Set(['medium', 'regular', 'each', 'item', 'piece', 'fruit', 'slice', 'whole', 'nut', 'unit', 'bar', 'sandwich', 'link', 'patty', 'fry', 'chip', 'roll', 'berry', 'any', 'large', 'small'])

export const fmt = (n: number) => String(n >= 100 ? Math.round(n) : +n.toFixed(n < 10 ? 2 : 1))

function pickPortion(food: Food, words: string[], phrase: Set<string>, sizeWord: string | null, needWord: boolean) {
  let best: { p: [string, number]; s: number } | null = null
  for (const p of food.portions) {
    const main = tokenize(p[0].split(/[(,]/)[0])
    const rest = tokenize(p[0])
    const named = words.some((w) => main.includes(w))
    if (needWord && !named) continue
    if (!needWord && !named && !COUNTABLE.has(main[0])) continue
    let s = named ? 3 : /^(slice|piece|any)$/.test(main[0]) ? 1.5 : 1.8
    // "baby carrot" beats "regular carrot" when both words were typed
    s += 0.5 * Math.max(0, main.filter((t) => phrase.has(t)).length - 1)
    for (const t of rest) {
      if (words.includes(t)) continue
      if (t === 'breakfast' && !phrase.has(t)) { s -= 2; continue }
      if ((t === 'thin' || t === 'cocktail') && !phrase.has(t)) { s -= 1.5; continue }
      if (SIZES.has(t)) s += sizeWord && t === sizeWord.split(' ')[0] ? 1 : t === 'medium' || t === 'regular' ? 0.3 : t === 'extra' || t === 'miniature' || t === 'mini' ? -0.4 : -0.05
      else s += phrase.has(t) ? 0.5 : main.includes(t) ? -0.5 : -0.12
    }
    if (!best || s > best.s) best = { p, s }
  }
  return best?.p ?? null
}

/** Grams per ml, from the food's own cup, spoon or fluid ounce portion when it has one. */
function density(food: Food, unit: string, phrase: Set<string>): number | null {
  const order = [unit, 'cup', 'tablespoon', 'fl oz', 'teaspoon']
  for (const u of order) {
    const key = u.split(' ')[0]
    const options = food.portions.filter(([l]) => (u === 'fl oz' ? l.startsWith('fl oz') : tokenize(l)[0] === key))
    if (!options.length) continue
    const p = pickPortion({ ...food, portions: options }, [key], phrase, null, true) ?? options[0]
    // "cup (8 fl oz)" and "cup" are both one cup
    return p[1] / VOLUME_ML[u]
  }
  return null
}
export const isDrink = (f: Food) => f.group === 'b' || f.portions.some(([l]) => l.startsWith('fl oz'))

/** USDA gives some drinks a "serving" of one fluid ounce. Nobody means that by "a beer". */
export function servingOf(food: Food): number {
  const oz = food.portions.find(([l]) => l.startsWith('fl oz'))?.[1]
  if (food.group !== 'b' || !oz || food.servingG > oz * 1.1 || food.kcal > 190 || /concentrate|cream|lemon juice|lime juice/i.test(food.name)) return food.servingG
  if (/beer|malt|carbonated|soft drink|energy/i.test(food.name)) return oz * 12
  const usual = food.portions.find(([l, g]) => !l.startsWith('fl oz') && g >= 100 && g <= 400)
  if (usual) return usual[1]
  return oz * (/wine/i.test(food.name) ? 5 : 8)
}

const FRACTIONS: [number, string][] = [[0.25, '1/4'], [1 / 3, '1/3'], [0.5, '1/2'], [2 / 3, '2/3'], [0.75, '3/4'], [1, '1'], [1.25, '1 1/4'], [1.5, '1 1/2'], [2, '2']]

/** One serving in words a person can picture: "3/4 cup", "2 slices", "1 can (12 fl oz)". Null when nothing says how big it is. */
export function servingWords(food: Food): string | null {
  const g = servingOf(food)
  const names = food.portions.filter(([l, w]) => w > 0 && !/^\d/.test(l)).map(([l, w]) => [l.replace(/, nfs$/, ''), w] as const)
  const same = names.find(([, w]) => Math.abs(w / g - 1) < 0.02)
  if (same && !same[0].startsWith('fl oz')) return `1 ${same[0]}`
  for (const [l, w] of names) {
    if (!/^(cup|tablespoon)\b/.test(l)) continue
    const f = FRACTIONS.find(([n]) => Math.abs(g / w / n - 1) < 0.05)
    if (f) return `${f[1]} ${l.startsWith('cup') ? 'cup' : 'tablespoon'}${f[0] > 1 ? 's' : ''}`
  }
  for (const [l, w] of names) {
    const n = Math.round(g / w)
    if (/^[a-z]+$/.test(l) && !/^(teaspoon|package|serving)$/.test(l) && n >= 2 && n <= 30 && Math.abs(g / w / n - 1) < 0.05) return `${n} ${SIZES.has(l) ? l : plural(l, n)}`
  }
  const oz = names.find(([l]) => l.startsWith('fl oz'))
  return oz ? `${fmt(Math.round(g / oz[1]))} fl oz` : g === 100 ? null : '1 serving'
}

export function resolveAmount(food: Food, q: Quantity & { phrase: string }): Amount {
  const phrase = new Set(tokenize(q.phrase))
  const n = q.qty ?? 1
  const measured = (qty: number, unit: string, times = 1): Amount => {
    const lead = times === 1 ? '' : `${fmt(times)} × `
    let u = unit
    if (u === 'oz' && isDrink(food)) u = 'fl oz'
    if (u in MASS_G) return { grams: times * qty * MASS_G[u], label: `${lead}${fmt(qty)} ${u}`, guess: null }
    const d = density(food, u, phrase)
    return {
      grams: times * qty * VOLUME_ML[u] * (d ?? 1),
      label: `${lead}${fmt(qty)} ${plural(u, qty)}`,
      guess: d === null && !isDrink(food) ? 'Weight estimated from volume' : null,
    }
  }
  if (q.size) return measured(q.size.qty, q.size.unit, n)
  if (q.unit && (q.unit in MASS_G || q.unit in VOLUME_ML)) return measured(n, q.unit)

  const serving = (why: string): Amount => ({
    grams: n * servingOf(food),
    label: `${fmt(n)} ${plural('serving', n)}`,
    guess: why,
  })
  const portion = (p: [string, number]): Amount => ({ grams: n * p[1], label: `${fmt(n)} × ${p[0].replace(/, nfs$/, '')}`, guess: null })

  if (q.unit && q.unit !== 'serving') {
    const p = pickPortion(food, UNIT_WORDS[q.unit] ?? [q.unit], phrase, q.sizeWord, true)
    if (p) return portion(p)
    if (q.unit in FALLBACK_G) return { grams: n * FALLBACK_G[q.unit], label: `${fmt(n)} ${plural(q.unit, n)}`, guess: `Typical ${q.unit}` }
    if (q.unit in FALLBACK_ML && (isDrink(food) || q.unit === 'bowl')) {
      const d = density(food, 'cup', phrase) ?? 1
      return { grams: n * FALLBACK_ML[q.unit] * d, label: `${fmt(n)} ${plural(q.unit, n)}`, guess: `Typical ${q.unit}, ${FALLBACK_ML[q.unit]} ml` }
    }
    return serving(`No ${q.unit} size on file, used a typical serving`)
  }
  if (q.unit === 'serving') return { ...serving(''), guess: null }
  if (q.qty === null && q.sizeWord) {
    const sized = food.portions.filter(([l]) => tokenize(l).includes(q.sizeWord!.split(' ')[0]))
    const p = pickPortion({ ...food, portions: sized }, [...phrase], phrase, q.sizeWord, false)
    if (p) return portion(p)
  }
  if (q.qty === null) return serving('No amount given, used a typical serving')
  if (isDrink(food) && !q.sizeWord) {
    // "3 cokes" means cans, not cups at a drive-through
    const can = food.portions.find(([l]) => /^can( or bottle)?\b/.test(l))
    return can ? portion(can) : { ...serving(''), guess: null }
  }
  // "1 burger" should find the portion called "hamburger"
  const p = pickPortion(food, [...phrase, ...tokenize(food.name.split(',')[0])], phrase, q.sizeWord, false)
  if (p) return portion(p)
  // USDA may call one piece something we did not look for, like "drummette" for a wing.
  const piece = food.portions.find(([l]) => !NOT_A_PIECE.test(l))
  if (piece) return portion(piece)
  return serving(n >= 3 ? `No single-piece size on file, so this is ${fmt(n)} full servings. Tap to fix` : 'Used a typical serving')
}

export const plural = (u: string, n: number) => (n > 1 && !/^(oz|fl oz|g|kg|mg|lb|ml|l)$/.test(u) ? (/(ch|sh|s|x)$/.test(u) ? u + 'es' : u === 'patty' ? 'patties' : u === 'leaf' ? 'leaves' : u === 'half' ? 'halves' : u + 's') : u)

export const macrosFor = (f: Macros, grams: number): Macros => ({
  kcal: (f.kcal * grams) / 100,
  protein: (f.protein * grams) / 100,
  carbs: (f.carbs * grams) / 100,
  fat: (f.fat * grams) / 100,
})
export const addMacros = (list: Macros[]): Macros =>
  list.reduce((a, b) => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 })
