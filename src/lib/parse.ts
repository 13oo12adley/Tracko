import { tokenize } from './text'
import type { MealType } from './types'

export interface Quantity {
  /** null when the text gave no amount at all */
  qty: number | null
  unit: string | null
  /** "2 x 12 oz cans": the size of each one */
  size: { qty: number; unit: string } | null
  /** small, medium, large... */
  sizeWord: string | null
}
export interface ParsedItem extends Quantity {
  text: string
  phrase: string
  meal: MealType | null
}
/** How well a phrase names one known food. Lets the splitter tell "mac and cheese" from "eggs and toast". */
export interface Knows {
  isOneFood(phrase: string): boolean
  isFood(phrase: string): boolean
}
const KNOWS_NOTHING: Knows = { isOneFood: () => false, isFood: () => false }

const WORD_NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
}
const VULGAR: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 }

export const MASS_G: Record<string, number> = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592, mg: 0.001 }
export const VOLUME_ML: Record<string, number> = {
  ml: 1, l: 1000, 'fl oz': 29.5735, cup: 236.588, tablespoon: 14.7868, teaspoon: 4.92892, pint: 473.176, quart: 946.353, gallon: 3785.41,
}
// Longest spellings first; every one must be followed by a non-letter.
const MEASURES: [RegExp, string][] = [
  [/^(fl\.?\s*oz\.?|fluid\s+ounces?|floz)(?![a-z])/i, 'fl oz'],
  [/^(ounces?|ozs?\.?)(?![a-z])/i, 'oz'],
  [/^(pounds?|lbs?\.?)(?![a-z])/i, 'lb'],
  [/^(kilograms?|kilos?|kgs?)(?![a-z])/i, 'kg'],
  [/^(milligrams?|mg)(?![a-z])/i, 'mg'],
  [/^(grams?|gr|gms?|g)(?![a-z])/i, 'g'],
  [/^(milliliters?|millilitres?|mls?)(?![a-z])/i, 'ml'],
  [/^(tablespoons?|tbsps?\.?|tbs\.?)(?![a-z])/i, 'tablespoon'],
  [/^T(?![A-Za-z])/, 'tablespoon'],
  [/^(teaspoons?|tsps?\.?)(?![a-z])/i, 'teaspoon'],
  [/^t(?![A-Za-z])/, 'teaspoon'],
  [/^(cups?|c\.?)(?![a-z])/i, 'cup'],
  [/^(pints?|pt\.?)(?![a-z])/i, 'pint'],
  [/^(quarts?|qts?\.?)(?![a-z])/i, 'quart'],
  [/^(gallons?|gal\.?)(?![a-z])/i, 'gallon'],
  [/^(liters?|litres?|l)(?![a-z])/i, 'l'],
]
const COUNT_UNITS =
  'can|bottle|package|packet|pack|pkg|bag|box|carton|container|tub|jar|pouch|sleeve|bar|slice|piece|scoop|stick|strip|bowl|glass|mug|plate|serving|portion|order|handful|roll|patty|patties|link|fillet|filet|clove|stalk|ear|head|leaf|leaves|wedge|shot|sprig|spear|square|dollop|pat|splash|drizzle|pinch|dash|rack|side|half|halves'
const COUNT_RE = new RegExp(`^(${COUNT_UNITS})(e?s)?(?![a-z])`, 'i')
const COUNT_CANON: Record<string, string> = {
  pkg: 'package', pack: 'package', packet: 'package', patties: 'patty', filet: 'fillet', portion: 'serving', order: 'serving', side: 'serving', leaves: 'leaf', halves: 'half', carton: 'container', tub: 'container', pouch: 'package',
}
const SIZE_RE = /^(?!big (mac|n tasty|league)|mini wheat|little debbie)(extra[- ]large|xl|jumbo|large|big|medium|regular|small|mini|little)\s+(?=\S)/i
const SIZE_CANON: Record<string, string> = { 'extra-large': 'extra large', xl: 'extra large', jumbo: 'extra large', big: 'large', regular: 'medium', little: 'small', mini: 'miniature' }
// Names that start with a number that is not an amount.
const NUMBER_NAME = /^(7[- ]?up|3 musketeers|100 grand|5[- ]hour|57 sauce|\d+(\.\d+)?\s?%)/i

interface Num { n: number; rest: string; article?: boolean }

export function readNumber(input: string): Num | null {
  let s = input.replace(/^[~≈]\s*|^(about|around|approx(imately|\.)?|roughly|maybe|like)\s+/i, '')
  let m: RegExpMatchArray | null
  if (NUMBER_NAME.test(s)) return null
  if ((m = s.match(/^(a\s+)?half\s+(a\s+)?dozen\b\s*/i))) return { n: 6, rest: s.slice(m[0].length) }
  if ((m = s.match(/^(a|one|two|three|four|\d+)\s+dozen\b\s*/i))) return { n: 12 * (WORD_NUM[m[1].toLowerCase()] ?? (+m[1] || 1)), rest: s.slice(m[0].length) }
  if ((m = s.match(/^(a\s+)?couple(\s+of)?\b\s*/i))) return { n: 2, rest: s.slice(m[0].length) }
  if ((m = s.match(/^(a\s+)?few\b\s*/i))) return { n: 3, rest: s.slice(m[0].length) }
  if ((m = s.match(/^three[- ]quarters?(\s+of)?(\s+(an?|the))?\b\s*/i))) return { n: 0.75, rest: s.slice(m[0].length) }
  if ((m = s.match(/^two[- ]thirds?(\s+of)?(\s+(an?|the))?\b\s*/i))) return { n: 2 / 3, rest: s.slice(m[0].length) }
  if ((m = s.match(/^((an?|one)\s+)?half(\s+of)?(\s+(an?|the|my))?\b\s*/i)) && !/^(and|&|n)\s+half/i.test(s.slice(m[0].length)))
    return { n: 0.5, rest: s.slice(m[0].length) }
  if ((m = s.match(/^((an?|one)\s+)?quarter(\s+of)?(\s+(an?|the|my))?\b\s*/i))) return { n: 0.25, rest: s.slice(m[0].length) }
  if ((m = s.match(/^((an?|one)\s+)?third(\s+of)?(\s+(an?|the|my))?\b\s*/i))) return { n: 1 / 3, rest: s.slice(m[0].length) }

  let n: number | null = null
  let article = false
  if ((m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)\s*/)) && +m[3]) n = +m[1] + +m[2] / +m[3]
  else if ((m = s.match(/^(\d+)\s*[\/⁄]\s*(\d+)\s*/)) && +m[2]) n = +m[1] / +m[2]
  else if ((m = s.match(/^(\d+)?\s?([½¼¾⅓⅔⅛⅜⅝⅞])\s*/))) n = +(m[1] ?? 0) + VULGAR[m[2]]
  else if ((m = s.match(/^(\d{1,3}(?:,\d{3})+|\d*\.\d+|\d+)\s*/))) n = +m[1].replace(/,/g, '')
  else if ((m = s.match(/^([a-z]+)\s+/i)) && WORD_NUM[m[1].toLowerCase()]) n = WORD_NUM[m[1].toLowerCase()]
  else if ((m = s.match(/^an?\s+/i))) { n = 1; article = true }
  if (n === null || !m || !Number.isFinite(n)) return null
  s = s.slice(m[0].length)
  // "2 and a half", "2-3" (use the middle), "2 of the"
  if (!article && (m = s.match(/^(and|&)\s+(a\s+)?half\b\s*/i))) { n += 0.5; s = s.slice(m[0].length) }
  if (!article && (m = s.match(/^(?:-|–|to)\s*(\d+(?:\.\d+)?)(?!\d*\s*\/)\s*/i)) && +m[1] > n) { n = (n + +m[1]) / 2; s = s.slice(m[0].length) }
  return { n, rest: s, article }
}

function readMeasure(s: string): { unit: string; rest: string } | null {
  for (const [re, unit] of MEASURES) {
    const m = s.match(re)
    if (m) return { unit, rest: s.slice(m[0].length).replace(/^\s+/, '') }
  }
  return null
}
function readCount(s: string): { unit: string; rest: string } | null {
  const m = s.match(COUNT_RE)
  if (!m) return null
  const rest = s.slice(m[0].length).replace(/^\s+/, '')
  if (!rest.replace(/^of\b\s*/i, '')) return null // "2 patties" with nothing after: it is the food
  const u = m[1].toLowerCase()
  return { unit: COUNT_CANON[u] ?? u, rest }
}
const dropOf = (s: string) => s.replace(/^\s*of\s+(the\s+|my\s+)?/i, '').trim()

/** Read amount and food name out of one item, e.g. "Half a can of coke". */
export function parseItem(text: string): Omit<ParsedItem, 'meal'> {
  let s = text
    .trim()
    .replace(/^[-•*–]\s+/, '')
    .replace(/^(and|then|also|plus)\s+/i, '')
    .replace(/^(today\s+)?(i\s+)?(just\s+)?(had|ate|drank|have|eat|having)\s+/i, '')
    .replace(/\((\s*(?:~|about\s+)?[\d.½¼¾⅓⅔][^)]*)\)/g, ' $1 ')
    .replace(/[()]/g, ' ')
    .replace(/[.!\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  const out: Quantity = { qty: null, unit: null, size: null, sizeWord: null }

  const lead = readNumber(s)
  if (lead) {
    out.qty = lead.n
    s = lead.rest.replace(/^[x×]\s*(?=[\d\s])/i, '').trim()
    const inner = /^[\d.½¼¾]/.test(s) && !NUMBER_NAME.test(s) ? readNumber(s) : null
    const innerUnit = inner && readMeasure(inner.rest.replace(/^-/, ''))
    if (inner && innerUnit) {
      out.size = { qty: inner.n, unit: innerUnit.unit }
      s = innerUnit.rest
    } else {
      const meas = readMeasure(s.replace(/^-/, ''))
      if (meas) { out.unit = meas.unit; s = meas.rest }
    }
    const sz = s.match(SIZE_RE)
    if (sz) { out.sizeWord = canonSize(sz[2]); s = s.slice(sz[0].length) }
    const c = readCount(dropOf(s))
    if (c) {
      if (!out.unit && !out.size) out.unit = c.unit // "12 oz can of coke" already has its amount
      s = c.rest
    }
  } else {
    const c = readCount(s) ?? (/^(cup|pint|glass)\s+of\s/i.test(s) ? readMeasure(s) : null)
    if (c && /^of\s/i.test(c.rest)) { out.qty = 1; out.unit = c.unit; s = c.rest }
  }
  s = dropOf(s)
  const sz = s.match(SIZE_RE)
  if (sz) { out.sizeWord = canonSize(sz[2]); s = s.slice(sz[0].length) }

  // Amount at the end: "chicken thighs 12 oz", "eggs x2", "1 chicken breast 6 oz"
  let m = s.match(/^(.*?[a-z%)])[\s,:=–-]+(?:x\s*)?((?:~\s*)?(?:\d+\s+\d\/\d|\d+\/\d+|\d*\.?\d+|[½¼¾⅓⅔]))\s*([a-z][a-z. ]*)?$/i)
  if (m) {
    const num = readNumber(m[2])
    const u = m[3] ? readMeasure(m[3]) ?? trailingCount(m[3]) : null
    const whole = u && !u.rest.replace(/^(each|total|cooked|raw|dry)$/i, '')
    if (num && (whole || (!m[3] && out.qty === null))) {
      const state = u?.rest && /^(cooked|raw|dry)$/i.test(u.rest) ? ' ' + u.rest : ''
      if (out.qty === null) { out.qty = num.n; out.unit = u?.unit ?? null }
      else if (u && !out.unit && !out.size && (u.unit in MASS_G || u.unit in VOLUME_ML)) out.size = { qty: num.n, unit: u.unit }
      s = m[1] + state
    }
  } else if (out.qty === null && (m = s.match(/^(.*[a-z])\s*[x×]\s*(\d+)$/i))) {
    out.qty = +m[2]
    s = m[1]
  }
  return { ...out, text: text.trim(), phrase: s.replace(/[\s,:–-]+$/, '').trim() }
}
const trailingCount = (s: string) => {
  const m = s.trim().match(COUNT_RE)
  if (!m || m[0].length !== s.trim().length) return null
  const u = m[1].toLowerCase()
  return { unit: COUNT_CANON[u] ?? u, rest: '' }
}
const canonSize = (w: string) => { const k = w.toLowerCase().replace(' ', '-'); return SIZE_CANON[k] ?? k }

const NEVER_END = /(^|\s)(dr|mr|mrs|ms|st|fl|approx|no)$/i
const UNIT_END = /(^|[\s\d])(oz|ozs|tbsp|tbs|tsp|lb|lbs|c|pt|qt|gal|pkg)$/i

/** Break free text at sentence ends, commas, semicolons and new lines, without breaking "1.5", "12 oz." or "1,200". */
export function splitChunks(text: string): string[] {
  const out: string[] = []
  let buf = ''
  const flush = () => { if (/[a-z\d]/i.test(buf)) out.push(buf.trim()); buf = '' }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], prev = text[i - 1] ?? ' ', next = text[i + 1] ?? ' '
    if (ch === '\n' || ch === ';' || ch === '•') flush()
    else if (ch === ',') {
      if (/\d/.test(prev) && /^\d{3}(?!\d)/.test(text.slice(i + 1))) buf += ch
      else flush()
    } else if (ch === '.' || ch === '!') {
      if (/\d/.test(next) && !/[a-z]/i.test(prev)) buf += ch
      else if (NEVER_END.test(buf)) buf += ch
      else if (UNIT_END.test(buf) && !/[a-z]{2}/i.test(buf.replace(UNIT_END, ' ').replace(/^\s*(about|an?|half|one|two|three|four|five|six)\b/i, ''))) buf += ' '
      else flush()
    } else buf += ch
  }
  flush()
  return out
}

const MODIFIER = new Set(
  'skinless boneless raw uncooked cooked grilled baked roasted broiled steamed fried boiled scrambled drained dry plain unsweetened sweetened salted unsalted chopped sliced diced shredded lean fresh frozen canned organic toasted black rare medium well'.split(' '),
)
const DISH = new Set('sandwich wrap soup salad pizza burger casserole omelet taco burrito quesadilla sauce dip smoothy sub bowl stew pie cake cookie muffin bagel toast cereal ramen curry kabob skewer dressing'.split(' '))
const startsAmount = (s: string) => {
  const n = readNumber(s.trim())
  return (!!n && !!n.rest) || new RegExp(`^(${COUNT_UNITS}|cup)s?\\s+of\\s`, 'i').test(s.trim())
}

function splitJoined(chunk: string, knows: Knows): string[] {
  const re = /\s+(and|&|plus|\+|with|w\/)\s*(?=\S)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(chunk))) {
    const left = chunk.slice(0, m.index).trim(), right = chunk.slice(m.index + m[0].length).trim()
    if (!left || !right) continue
    if (/^(a\s+)?half\b/i.test(right) && /(\d|\b(one|two|three|four|five|six))$/i.test(left)) continue // "two and a half"
    const l = parseItem(left).phrase
    if (!l) continue
    const cut = () => [...splitJoined(left, knows), ...splitJoined(right, knows)]
    if (/^(plus|\+)$/i.test(m[1]) || startsAmount(right)) return cut()
    const rt = tokenize(right)
    if (rt.length >= 2 && DISH.has(rt[rt.length - 1]) && tokenize(l).length <= 2) return [chunk]
    if (knows.isOneFood(parseItem(chunk).phrase)) return [chunk]
    if (knows.isFood(l) && knows.isFood(parseItem(right.split(/\s+(?:and|&|plus|with|w\/)\s*/i)[0]).phrase)) return cut()
  }
  return [chunk]
}

const MEAL_WORD = '(breakfast|brunch|lunch|dinner|supper|snacks?|dessert)'
const toMeal = (w: string): MealType =>
  /^(breakfast|brunch)$/i.test(w) ? 'breakfast' : /^lunch$/i.test(w) ? 'lunch' : /^(dinner|supper)$/i.test(w) ? 'dinner' : 'snack'

export function parseMeal(text: string, knows: Knows = KNOWS_NOTHING): ParsedItem[] {
  const items: ParsedItem[] = []
  let meal: MealType | null = null
  for (let chunk of splitChunks(text)) {
    let m = chunk.match(new RegExp(`^(?:for\\s+)?${MEAL_WORD}\\s*(?::|-\\s|$)\\s*`, 'i')) ?? chunk.match(new RegExp(`^for\\s+${MEAL_WORD}\\s*`, 'i'))
    if (m) { meal = toMeal(m[1]); chunk = chunk.slice(m[0].length) }
    let here = meal
    if ((m = chunk.match(new RegExp(`\\s+(?:for|at)\\s+${MEAL_WORD}$`, 'i')))) { here = toMeal(m[1]); chunk = chunk.slice(0, m.index) }
    if (!chunk.trim()) continue
    const toks = tokenize(chunk)
    const last = items[items.length - 1]
    if (last && toks.length && toks.every((t) => MODIFIER.has(t))) {
      last.text += ', ' + chunk
      last.phrase += ' ' + chunk
      continue
    }
    for (const part of splitJoined(chunk, knows)) {
      const it = parseItem(part)
      if (it.phrase && /[a-z]/i.test(it.phrase)) items.push({ ...it, meal: here })
    }
  }
  return items
}
