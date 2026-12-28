import { tokenize } from './text'
import { mealForNow } from './dates'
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
  /** Ingredients that are part of this dish already, so they are shown but not counted again. */
  details?: string[]
  /** Cooking ingredients named without an amount, such as "sautéed in butter". Not counted. */
  uncounted?: string[]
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
  'can|bottle|package|packet|pack|pkg|bag|box|carton|container|tub|jar|pouch|sleeve|bar|slice|piece|scoop|stick|strip|bowl|glass|mug|plate|serving|portion|order|handful|roll|patty|patties|link|fillet|filet|clove|stalk|ear|head|leaf|leaves|wedge|shot|block|sprig|spear|square|dollop|pat|splash|drizzle|pinch|dash|rack|side|half|halves'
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
  const b = readBrackets(text)
  let s = b.text
    .trim()
    .replace(/^[-•*–]\s+/, '')
    .replace(/^(and|then|also|plus)\s+/i, '')
    .replace(/^(today\s+)?(i\s+)?(just\s+)?(had|ate|drank|have|eat|having)\s+/i, '')
    .replace(/[.!\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  const out: Quantity = { qty: null, unit: null, size: null, sizeWord: null }

  const lead = readNumber(s)
  if (lead) {
    out.qty = lead.n
    // "side of ~15 French fries" is handled below; this is the plain case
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
    if (c && /^of\s/i.test(c.rest)) {
      out.qty = 1; out.unit = c.unit; s = c.rest
      const more = readNumber(dropOf(s))
      if (more && !more.article) { out.qty = more.n; out.unit = null; s = more.rest }
    }
  }
  s = dropOf(s)
  const sz = s.match(SIZE_RE)
  if (sz) { out.sizeWord = canonSize(sz[2]); s = s.slice(sz[0].length) }

  // "5 cucumber slices"
  const tail = out.qty !== null && !out.unit && !out.size ? s.match(/^(.*[a-z])\s+(slice|piece|wedge|clove|stalk|square|spear)s?$/i) : null
  if (tail && !/^(pizza|pork|beef|chicken)$/i.test(tail[1])) { out.unit = tail[2].toLowerCase(); s = tail[1] }

  // Amount at the end: "chicken thighs 12 oz", "eggs x2", "1 chicken breast 6 oz"
  let m = s.match(/^(.*?[a-z%)])[\s,:=–-]+(?:x\s*)?((?:~\s*)?(?:\d+\s+\d\/\d|\d+\/\d+|\d*\.?\d+|[½¼¾⅓⅔]))\s*([a-z][a-z. ]*)?$/i)
  if (m) {
    const num = readNumber(m[2])
    const u = m[3] ? readMeasure(m[3]) ?? trailingCount(m[3]) : null
    const whole = u && !u.rest.replace(/^(each|total|cooked|raw|dry)$/i, '')
    if (num && num.n > 0 && (whole || (!m[3] && out.qty === null))) {
      const state = u?.rest && /^(cooked|raw|dry)$/i.test(u.rest) ? ' ' + u.rest : ''
      if (out.qty === null) { out.qty = num.n; out.unit = u?.unit ?? null }
      else if (u && !out.unit && !out.size && (u.unit in MASS_G || u.unit in VOLUME_ML)) out.size = { qty: num.n, unit: u.unit }
      s = m[1] + state
    }
  } else if (out.qty === null && (m = s.match(/^(.*[a-z])\s*[x×]\s*(\d+)$/i))) {
    out.qty = +m[2]
    s = m[1]
  }
  // "3-egg omelet": omelets are sized by the egg, so the count stays 3
  s = s.replace(/^-?\s*egg\s+(?=.*\bomelet)/i, (m) => { void m; return '' })
  if (b.weight && !(out.unit && (out.unit in MASS_G || (out.unit in VOLUME_ML && !(b.weight.unit in MASS_G)))) && !out.size) {
    // "(5 oz)" is the weight of each one; "(approx. 1.5 cups)" describes the whole bowl
    out.size = b.weight
    out.unit = null
    out.qty ??= 1
  } else if (b.pieces && (out.qty ?? 1) === 1 && !(out.unit && out.unit in MASS_G)) {
    out.qty = b.pieces
    out.unit = /^pieces?$/i.test(b.pieceWord!) ? 'piece' : null
  }
  out.sizeWord ??= b.sizeWord
  const phrase = s.replace(/[\s,:–-]+$/, '').trim()
  return { ...out, text: text.trim(), phrase: b.keep ? `${phrase} ${b.keep}` : phrase, ...(b.details.length ? { details: b.details } : {}) }
}

/** Pull "(5 oz)", "(8 pieces)", "(medium)", "(unsweetened)" and "(ground beef, marinara)" apart, since each means something different. */
function readBrackets(text: string) {
  const out = { text, weight: null as Quantity['size'], pieces: 0, pieceWord: '', sizeWord: null as string | null, keep: '', details: [] as string[] }
  out.text = text.replace(/\(([^)]*)\)?/g, (_, inner: string) => {
    const t = inner.trim().replace(/^(approx(imately|\.)?|about|around|roughly|~)\s*/i, '')
    const n = readNumber(t)
    const u = n && readMeasure(n.rest.replace(/^-/, ''))
    if (n && u && !u.rest) { out.weight = { qty: n.n, unit: u.unit }; return ' ' }
    if (n && !u && /^[a-z]+(\s[a-z]+)?$/i.test(n.rest) && !/^(inch|in|calories?|cal|kcal|min|minutes?)$/i.test(n.rest.replace(/^-/, ''))) { out.pieces = n.n; out.pieceWord = n.rest; return ' ' }
    for (const part of t.split(/\s*[,;]\s*/)) {
      const size = part.match(/^(extra[- ]large|jumbo|large|medium|small|mini)$/i)
      const words = tokenize(part)
      if (size) out.sizeWord = canonSize(size[1])
      else if (words.length && words.every((w) => MODIFIER.has(w))) out.keep += (out.keep && ' ') + part
      else if (/^made (with|from)\s/i.test(part)) out.details.push(part.replace(/^made (with|from)\s+/i, ''))
      else if (/[a-z]{3}/i.test(part) && !/\d\s*(%|-?inch|g\b)|^(eaten|homemade|bakery|no |in |made )/i.test(part)) out.details.push(part)
    }
    return ' '
  })
  return out
}
const trailingCount = (s: string) => {
  const m = s.trim().match(COUNT_RE)
  if (!m || m[0].length !== s.trim().length) return null
  const u = m[1].toLowerCase()
  return { unit: COUNT_CANON[u] ?? u, rest: '' }
}
const canonSize = (w: string) => { const k = w.toLowerCase().replace(' ', '-'); return SIZE_CANON[k] ?? k }

const NEVER_END = /(^|\s)(dr|mr|mrs|ms|st|fl|approx|no)$|^\s*\d{1,3}$/i
const UNIT_END = /(^|[\s\d])(oz|ozs|tbsp|tbs|tsp|lb|lbs|c|pt|qt|gal|pkg)$/i

/** Break free text at sentence ends, commas, semicolons and new lines, without breaking "1.5", "12 oz." or "1,200". */
export const splitChunks = (text: string): string[] => splitSentences(text).flat()
/** Sentences, each a list of comma-separated parts. */
interface Sentence extends Array<string> { newLine?: boolean }
function splitSentences(text: string): Sentence[] {
  const out: Sentence[] = [[]]
  out[0].newLine = true
  let buf = '', depth = 0
  const flush = (sentence = true, line = false) => {
    if (/[a-z\d]/i.test(buf)) out[out.length - 1].push(buf.trim())
    buf = ''
    if (sentence && out[out.length - 1].length) out.push([])
    if (line) out[out.length - 1].newLine = true
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], prev = text[i - 1] ?? ' ', next = text[i + 1] ?? ' '
    if (ch === '(' && text.indexOf(')', i) > 0 && !text.slice(i, text.indexOf(')', i)).includes('\n')) depth = 1
    if (ch === ')') depth = 0
    if (depth) buf += ch
    else if (ch === '\n' || ch === ';' || ch === '•') flush(true, ch === '\n')
    else if (ch === ',') {
      if (/\d/.test(prev) && /^\d{3}(?!\d)/.test(text.slice(i + 1))) buf += ch
      else flush(false)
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
const DISH = new Set(
  'sandwich wrap panini burger cheeseburger hamburger soup salad pizza casserole omelet taco burrito quesadilla enchilada fajita sauce dip smoothy sub bowl stew chili pie cake cookie muffin bagel toast cereal ramen pho curry kabob skewer dressing fry risotto lasagna gumbo paella jambalaya scampi pasta stirfry'.split(' '),
)
/** Dishes whose USDA entry already contains the usual ingredients. */
const COMPOSITE = new Set(
  'sandwich wrap panini burger cheeseburger hamburger taco burrito quesadilla enchilada soup stew chili pho ramen pizza risotto curry masala casserole lasagna pie omelet gumbo paella jambalaya scampi parmesan latte cappuccino mocha smoothy congee'.split(' '),
)
const isComposite = (phrase: string) => {
  const t = tokenize(phrase)
  if (t[0] === 'string' || (t.includes('parmesan') && !t.includes('eggplant') && !t.includes('chicken') && !t.includes('veal'))) return false
  return t.some((w) => COMPOSITE.has(w)) || t.includes('stuffed') || (t.includes('stir') && t.includes('fry')) || (t.includes('pad') && t.includes('thai')) || (t.includes('salad') && /pasta|macaroni|potato|tuna|egg|chicken/.test(phrase))
}
/** Eaten next to a dish rather than inside it: "soup with crackers", "burger with fries". */
const SIDE = new Set('fry chip cracker salad ranch bread naan rice fruit apple banana drink coke soda beer coffee tea juice water toast egg hummus guacamole'.split(' '))
/** Next to nothing in calories, and rarely measured. Skipped unless an amount is given. */
const SEASONING = new Set(
  'salt sea flaky kosher pepper black red flake cinnamon turmeric herb basil cilantro parsley mint dill oregano thyme rosemary garlic lemon lime scallion chive ginger paprika cumin nutmeg spice seasoning vinegar nori zest'.split(' '),
)
const onlySeasoning = (s: string) => { const t = tokenize(s); return t.length > 0 && t.every((w) => SEASONING.has(w)) }
const startsAmount = (s: string) => {
  const n = readNumber(s.trim())
  return (!!n && !!n.rest) || new RegExp(`^(${COUNT_UNITS}|cup)s?\\s+of\\s`, 'i').test(s.trim())
}

/** One spelling for the many ways to say "with". */
const plainJoins = (s: string) =>
  s
    .replace(/\s+(cooked|boiled|poached|made|prepared)\s+(in|with)\s+(plain\s+)?water\b/gi, '')
    .replace(/,?\s+(lightly\s+)?(topped|drizzled|dusted|sprinkled|mixed|tossed|served|garnished|finished|spread|seasoned|toasted|sweetened)\s+with\s+/gi, ' with ')
    .replace(/^(topped|drizzled|dusted|sprinkled|mixed|tossed|served|garnished|finished|spread|seasoned)\s+with\s+/i, '')
    .replace(/\s+(cooked|saut[eé]ed|fried|tossed|simmered|seared|scrambled)\s+(in|with)\s+/gi, (_, _v, _j, at: number, all: string) =>
      startsAmount(all.slice(at).replace(/^\s+\S+\s+\S+\s+/, '')) ? ' with ' : ' cookedin ')

interface Part { text: string; details: string[]; open: boolean; cooking?: boolean }

/** Split "a with b and c" into separate foods, or keep the extras as details when the dish already includes them. */
function splitJoined(chunk: string, knows: Knows): Part[] {
  const whole = (text = chunk, details: string[] = [], open = false): Part[] => [{ text, details, open }]
  // Brackets keep their place in the text but must not be split inside.
  const masked = chunk.replace(/\([^)]*\)/g, (m) => '\u0001'.repeat(m.length))
  const made = masked.match(/\s+(?:(?:made|filled|stuffed|loaded)\s+(?:with|from|of)|cookedin)\s+/i)
  const re = /\s+(and|&|plus|\+|with|w\/|in|over|on|cookedin)\s*(?=\S)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(masked))) {
    const left = chunk.slice(0, m.index).trim(), right = chunk.slice(m.index + m[0].length).trim()
    if (!left || !right) continue
    if (/^(a\s+)?half\b/i.test(right) && /(\d|\b(one|two|three|four|five|six))$/i.test(left)) continue // "two and a half"
    const isMade = made && m.index >= made.index! && m.index < made.index! + made[0].length
    const l = parseItem(isMade ? chunk.slice(0, made.index) : left).phrase
    if (!l) continue
    const join = m[1].toLowerCase()
    const cut = () => [...splitJoined(left, knows), ...splitJoined(right, knows)]
    const amount = startsAmount(right)
    if (isMade) {
      const rest = splitJoined(right, knows)
      const measured = rest.slice(1).filter((p) => startsAmount(p.text))
      return [{ text: chunk.slice(0, made.index).trim(), details: rest.filter((p) => !measured.includes(p)).map((p) => p.text), open: true, cooking: join === 'cookedin' }, ...measured]
    }
    if (join === 'on' || join === 'in' || join === 'over') {
      if (amount) return cut()
      continue
    }
    if (join === 'plus' || join === '+' || amount) return cut()
    const rt = tokenize(right.split(/\s+(?:with|in|over|on|cookedin)\s+/i)[0])
    if (join === 'and' && rt.length >= 2 && DISH.has(rt[rt.length - 1]) && tokenize(l).length <= 2) continue
    if (onlySeasoning(right)) return splitJoined(left, knows)
    const first = parseItem(right.split(/\s+(?:and|&|plus|with|w\/)\s*/i)[0]).phrase
    if (join === 'with' || join === 'w/') {
      const lt = tokenize(first)
      if (isComposite(l) && !SIDE.has(lt[lt.length - 1])) {
        const rest = splitJoined(right, knows), measured = rest.filter((p) => startsAmount(p.text))
        return [{ text: left, details: rest.filter((p) => !measured.includes(p)).map((p) => p.text), open: true }, ...measured]
      }
    }
    if (knows.isOneFood(parseItem(chunk).phrase)) return whole()
    if (knows.isFood(l) && knows.isFood(first)) return cut()
  }
  return whole()
}

const MEAL_WORD = '(breakfast|brunch|lunch|dinner|supper|snacks?|dessert)'
const CLOCK = /^(?:at\s+)?(\d{1,2})[:.](\d{2})\s*([ap])\.?m?\.?(?:\s*[:,–-])?\s*|^(?:at\s+)?(\d{1,2})\s*([ap])\.?m\.?(?:\s*[:,–-])?\s*|^([01]?\d|2[0-3]):([0-5]\d)\s*[:,–-]?\s+/i
function readClock(s: string): { meal: MealType; rest: string } | null {
  const m = s.match(CLOCK)
  if (!m) return null
  let h = +(m[1] ?? m[4] ?? m[6])
  const half = (m[3] ?? m[5] ?? '').toLowerCase()
  if (half) h = (h % 12) + (half === 'p' ? 12 : 0)
  return { meal: mealForNow(new Date(2000, 0, 1, h, +(m[2] ?? m[7] ?? 0))), rest: s.slice(m[0].length) }
}
/** "Bento box:" names the meal; the foods follow it. */
const TITLE = /^([a-z][a-z'’&/ -]{2,44}):\s*/i
const NO_NAME = /^(portion|serving|bowl|plate|slice|piece|cup)?s?$/i

const toMeal = (w: string): MealType =>
  /^(breakfast|brunch)$/i.test(w) ? 'breakfast' : /^lunch$/i.test(w) ? 'lunch' : /^(dinner|supper)$/i.test(w) ? 'dinner' : 'snack'

export function parseMeal(text: string, knows: Knows = KNOWS_NOTHING): ParsedItem[] {
  const items: ParsedItem[] = []
  let meal: MealType | null = null
  let lineMeal = null as MealType | null
  for (const sentence of splitSentences(text)) {
    if (sentence.newLine) lineMeal = null
    let title = ''
    let cooking = false
    let dish = null as ParsedItem | null // ingredients named without an amount belong to this
    let here = lineMeal ?? meal
    sentence.forEach((raw, i) => {
      let chunk = raw.replace(/\s+/g, ' ')
      let m: RegExpMatchArray | null
      if (i === 0) {
        chunk = chunk.replace(/^\d{1,3}[.)]\s+(?=\S)/, '').replace(/^[-•*–]\s+/, '')
        const clock = readClock(chunk)
        if (clock) { here = lineMeal = clock.meal; chunk = clock.rest }
        m = chunk.match(new RegExp(`^(?:for\\s+)?${MEAL_WORD}\\s*(?::|-\\s|\\(.*\\)$|$)\\s*`, 'i')) ?? chunk.match(new RegExp(`^for\\s+${MEAL_WORD}\\s*`, 'i'))
        if (m) { here = toMeal(m[1]); if (clock) lineMeal = here; else meal = here; chunk = chunk.slice(m[0].length) }
        if ((m = chunk.match(TITLE))) { title = m[1]; chunk = chunk.slice(m[0].length) }
      }
      let mealHere = here
      if ((m = chunk.match(new RegExp(`\\s+(?:for|at)\\s+${MEAL_WORD}$`, 'i')))) { mealHere = toMeal(m[1]); chunk = chunk.slice(0, m.index) }
      chunk = plainJoins(chunk.replace(/^(and|then|also)\s+/i, '')).trim()
      if (!chunk) return
      const toks = tokenize(chunk)
      const last = items[items.length - 1]
      if (i > 0 && last && toks.length && toks.every((t) => MODIFIER.has(t))) {
        last.text += ', ' + chunk
        last.phrase += ' ' + chunk
        return
      }
      const amount = startsAmount(chunk)
      if (dish && !amount) {
        const bits = splitJoined(chunk, knows)
        const loose = bits.filter((p) => !startsAmount(p.text)).map((p) => p.text)
        const field = cooking ? 'uncounted' : 'details'
        const named = cooking ? loose.filter((t) => !onlySeasoning(t)) : loose
        if (named.length) dish[field] = [...(dish[field] ?? []), ...named]
        const measured = bits.filter((p) => startsAmount(p.text))
        if (!measured.length) return
        chunk = measured.map((p) => p.text).join(' and ')
      }
      if (!startsAmount(chunk) && onlySeasoning(chunk)) return
      dish = null
      for (const part of splitJoined(chunk, knows)) {
        const it = parseItem(part.text)
        if (!startsAmount(part.text) && onlySeasoning(it.phrase)) continue
        // "Shepherd's pie: 1.5-cup portion": the title is the food
        if (NO_NAME.test(it.phrase) && title) it.phrase = title
        if (!it.phrase || !/[a-z]/i.test(it.phrase)) continue
        const item: ParsedItem = { ...it, meal: mealHere }
        const extra = part.cooking ? part.details.filter((t) => !onlySeasoning(t)) : []
        const details = [...(it.details ?? []), ...(part.cooking ? [] : part.details)]
        if (details.length) item.details = details
        if (extra.length) item.uncounted = extra
        items.push(item)
        if (part.open) { dish = item; cooking = !!part.cooking }
      }
    })
  }
  return items
}
