import { tokenize } from './text'
import type { Food, FoodAlias } from './types'

export type Confidence = 'high' | 'low' | 'none'
export interface Match { food: Food | null; confidence: Confidence }
/** `exact`: the name says nothing the query did not. `noun`: the last word of the query was matched. */
export interface Hit { food: Food; score: number; coverage: number; exact: boolean; noun: boolean }

const RAW = new Set(['raw', 'uncooked', 'dry', 'unprepared'])
/** Cooking words that describe the usual cooked entry, so "grilled chicken thigh" can use it. */
const PLAIN_COOKED = new Set(['cooked', 'grilled', 'baked', 'roasted', 'broiled', 'steamed', 'boiled'])
const OPTIONAL = new Set([
  ...PLAIN_COOKED, 'skinless', 'boneless', 'organic', 'fresh', 'homemade', 'leftover', 'plain', 'regular', 'sliced', 'chopped', 'diced', 'drained', 'whole', 'medium', 'large', 'small', 'favorite', 'lean',
  'mashed', 'shredded', 'grated', 'crispy', 'crusty', 'crushed', 'natural', 'pure', 'pan', 'seared', 'sauteed', 'melted', 'ripe', 'floret', 'cube', 'fillet', 'filet', 'pitted', 'shelled', 'toasted', 'buttered', 'slow', 'air', 'popped', 'cow', 'craft', 'jasmine', 'basmati', 'russet', 'honeycrisp', 'gala', 'fuji', 'halved', 'cubed', 'minced', 'warm', 'hot', 'cold', 'soft', 'hard', 'old', 'fashioned', 'store', 'bought', 'bakery', 'deli', 'kettle',
])
/** Too vague to guess from: "spring roll" is not a roll, "cookie butter" is not butter. */
const VAGUE = new Set(['roll', 'wrap', 'bun', 'cream', 'oil', 'butter', 'tot', 'wing', 'bean', 'syrup', 'broth', 'fry', 'tea'])
const NEUTRAL = new Set(['nfs', 'ns', 'raw', 'cooked', 'type', 'commercially', 'prepared', 'all', 'commercial', 'varietie', 'variety', 'year', 'round', 'average', 'broiler', 'fryer', 'added', 'fat', 'no', 'regular', 'plain', 'eaten', 'skin', 'not'])
const SPECIAL = new Set([
  'powder', 'mix', 'imitation', 'dehydrated', 'concentrate', 'infant', 'baby', 'babyfood', 'toddler', 'reduced', 'light', 'diet', 'free', 'low', 'condensed', 'substitute', 'meatless', 'vegetarian', 'dried', 'unprepared', 'undiluted', 'school', 'native', 'navajo', 'without', 'pickled', 'creamed', 'gluten', 'soy', 'coated', 'frozen', 'canned', 'sodium',
])

export class FoodIndex {
  private foods: Food[] = []
  private byId = new Map<number, number>()
  private toks: string[][] = []
  /** How many tokens belong to the part of the name before the first comma. */
  private head: number[] = []
  private shouty: boolean[] = []
  private postings = new Map<string, number[]>()
  private aliases = new Map<string, FoodAlias>()

  constructor(foods: Food[], aliases: FoodAlias[]) {
    for (const f of foods) this.put(f)
    for (const a of aliases) this.aliases.set(a.alias, a)
  }
  get size() { return this.foods.length }
  get(id: number) { const i = this.byId.get(id); return i === undefined ? undefined : this.foods[i] }
  all() { return this.foods }
  setAlias(a: FoodAlias) { this.aliases.set(a.alias, a) }
  put(f: Food) {
    const old = this.byId.get(f.id)
    if (old !== undefined && this.foods[old].name === f.name) { this.foods[old] = f; return }
    const i = this.foods.push(f) - 1
    this.byId.set(f.id, i)
    const toks = tokenize(f.name)
    this.toks.push(toks)
    this.head.push(tokenize(f.name.split(',')[0]).length)
    this.shouty.push(f.source === 'sr' && /\b[A-Z]{4,}/.test(f.name))
    for (const t of new Set(toks)) {
      const p = this.postings.get(t)
      if (p) p.push(i)
      else this.postings.set(t, [i])
    }
  }

  private expand(t: string, prefix: boolean): Map<string, number> {
    const out = new Map<string, number>()
    if (this.postings.has(t)) out.set(t, 1)
    if (prefix && t.length >= 2) for (const v of this.postings.keys()) if (v !== t && v.startsWith(t)) out.set(v, 0.6 + 0.35 * (t.length / v.length))
    if (!out.size && t.length >= 5) for (const v of this.postings.keys()) if (isTypo(t, v)) out.set(v, 0.85)
    return out
  }

  search(query: string, opts: { limit?: number; prefix?: boolean; raw?: boolean } = {}): Hit[] {
    const q = [...new Set(tokenize(query))]
    if (!q.length) return []
    const wantsRaw = opts.raw || q.some((t) => RAW.has(t))
    const saysCooked = q.some((t) => PLAIN_COOKED.has(t) || t === 'sauteed')
    const required = q.filter((t) => !OPTIONAL.has(t))
    const noun = (required.length ? required : q).at(-1)
    const N = this.foods.length
    const acc = new Map<number, { cov: number; hit: Set<string>; noun: boolean }>()
    let total = 0
    q.forEach((t) => {
      const exp = this.expand(t, !!opts.prefix)
      let df = 0
      for (const v of exp.keys()) df += this.postings.get(v)!.length
      const w = Math.log(1 + N / (1 + df)) * (OPTIONAL.has(t) && required.length ? 0.12 : 1)
      total += w
      const best = new Map<number, [number, string]>()
      for (const [v, sim] of exp) for (const i of this.postings.get(v)!) if (sim > (best.get(i)?.[0] ?? 0)) best.set(i, [sim, v])
      for (const [i, [sim, v]] of best) {
        let a = acc.get(i)
        if (!a) acc.set(i, (a = { cov: 0, hit: new Set(), noun: false }))
        a.cov += w * sim
        a.hit.add(v)
        if (t === noun) a.noun = true
      }
    })
    const hits: Hit[] = []
    for (const [i, a] of acc) {
      const coverage = a.cov / total
      if (coverage < 0.4) continue
      const f = this.foods[i], toks = this.toks[i], head = this.head[i]
      let headHit = 0, extra = 0, special = 0
      toks.forEach((t, j) => {
        if (a.hit.has(t)) { if (j < head) headHit++; return }
        if (SPECIAL.has(t)) special++
        else if (!NEUTRAL.has(t)) extra += j < head ? 1.2 : 0.6
      })
      let s = coverage + 0.18 * (headHit / Math.max(1, head)) - 0.035 * Math.min(extra, 8) - 0.06 * Math.min(special, 3)
      if (f.source === 'fndds') s += 0.05
      if (f.source === 'custom' || f.source === 'branded' || f.source === 'off') s += 0.12
      if (toks.includes('nf') || toks.includes('nfs')) s += 0.04
      if (this.shouty[i] && !a.noun) s -= 0.08
      if (f.group === 'x') s -= 0.3
      const raw = toks.some((t) => RAW.has(t))
      if (raw && !wantsRaw) s += f.group === 'v' ? (saysCooked ? -0.12 : 0.05) : f.group === 'm' || f.group === 'g' ? -0.09 : 0
      if (wantsRaw) s += raw ? 0.12 : -0.05
      if (f.isFavorite) s += 0.06
      if (f.lastUsedAt) s += 0.04
      hits.push({ food: f, score: s, coverage, exact: !extra && !special, noun: a.noun })
    }
    hits.sort((x, y) => y.score - x.score || x.food.name.length - y.food.name.length)
    return hits.slice(0, opts.limit ?? 20)
  }

  /** Foods to offer while typing: everyday names first ("coke" is "Soft drink, cola"), then matching food names. */
  suggest(query: string, limit: number): Food[] {
    const key = tokenize(query).join(' ')
    if (!key) return []
    const known = this.aliases.get(key)
    const startsSo = key.length < 3 ? [] : [...this.aliases.values()].filter((a) => a !== known && a.alias.startsWith(key))
      .sort((a, b) => a.alias.length - b.alias.length).slice(0, 4).map((a) => this.get(a.foodId))
    const found = this.search(query, { limit: limit * 2, prefix: true }).filter((h) => h.coverage > 0.5).map((h) => h.food)
    // When the words are a food's exact everyday name, longer names that merely start the same come last
    const order = known ? [this.get(known.foodId), ...found, ...startsSo] : [...startsSo, ...found]
    const out: Food[] = []
    for (const f of order) if (f && !out.some((o) => o === f || nearlySame(o, f))) out.push(f)
    return out.slice(0, limit)
  }

  /** Best single food for a phrase. `weighed` with `rawByDefault` picks the raw entry when one is on file. */
  resolve(phrase: string, opts: { rawByDefault?: boolean; weighed?: boolean; loose?: boolean } = {}): Match {
    // Fresh rolls in rice paper are nothing like the fried ones, and USDA has no entry for them
    if (/\b(fresh spring|summer) rolls?\b/i.test(phrase)) return { food: null, confidence: 'none' }
    const first = this.resolveExact(phrase, opts)
    if (first.confidence === 'high' || !opts.loose) return first
    // "tzatziki in a flatbread", "fresh spring roll with peanut sauce": try the main part
    const head = phrase.split(/\s+(?:with|in|on|over|and|&)\s+/i)[0]
    if (head !== phrase) {
      const m = this.resolveExact(head, opts)
      if (m.food && (m.confidence === 'high' || !first.food)) return { food: m.food, confidence: 'low' }
    }
    if (first.food) return first
    // "cilantro-lime rice": drop leading describing words, but only down to a name we know for certain
    const words = head.replace(/-/g, ' ').split(' ')
    for (let i = 1; i < words.length; i++) {
      const key = tokenize(words.slice(i).join(' ')).join(' ')
      if (!VAGUE.has(key) && this.aliases.has(key)) return { ...this.resolveExact(words.slice(i).join(' '), opts), confidence: 'low' }
    }
    return first
  }
  private resolveExact(phrase: string, opts: { rawByDefault?: boolean; weighed?: boolean }): Match {
    const toks = tokenize(phrase)
    if (!toks.length) return { food: null, confidence: 'none' }
    const full = this.aliases.get(toks.join(' '))
    const saysRaw = toks.some((t) => RAW.has(t))
    const saysCooked = toks.some((t) => PLAIN_COOKED.has(t))
    const useRaw = saysRaw || (!saysCooked && !!opts.rawByDefault && !!opts.weighed)
    if (full?.origin === 'user') return this.aliasHit(full, false)
    if (full) return this.aliasHit(full, useRaw)
    const core = toks.filter((t) => !OPTIONAL.has(t) && !RAW.has(t))
    const a = core.length && core.length < toks.length ? this.aliases.get(core.join(' ')) : undefined
    if (a && (!saysRaw || a.rawFoodId || !'mg'.includes(this.get(a.foodId)?.group ?? 'o'))) return this.aliasHit(a, useRaw)
    const top = this.search(phrase, { limit: 1, raw: useRaw })[0]
    if (!top || top.coverage < 0.62 || (!top.noun && top.coverage < 0.8)) return { food: null, confidence: 'none' }
    return { food: top.food, confidence: top.coverage >= 0.93 && top.score >= 0.98 ? 'high' : 'low' }
  }
  /** True when the whole phrase is one known food, so it should not be split at "and" or "with". */
  isOneFood(phrase: string): boolean {
    if (this.aliases.has(tokenize(phrase).join(' '))) return true
    return this.search(phrase, { limit: 5 }).some((h) => h.coverage > 0.99 && h.exact)
  }
  private aliasHit(a: FoodAlias, raw: boolean): Match {
    const food = this.get((raw && a.rawFoodId) || a.foodId) ?? null
    return { food, confidence: food ? 'high' : 'none' }
  }
}

/** USDA lists many foods several times over ("no added fat", "NS as to fat"). One of each is enough to choose from. */
function nearlySame(a: Food, b: Food): boolean {
  const key = (f: Food) => [...new Set(tokenize(f.name).filter((t) => !NEUTRAL.has(t) && t !== 'type'))].sort().join(' ')
  const near = (x: number, y: number) => Math.abs(x - y) <= Math.max(2, 0.08 * Math.max(x, y))
  return near(a.kcal, b.kcal) && near(a.protein, b.protein) && near(a.fat, b.fat) && key(a) === key(b)
}

/** Close misspelling of a longer word. A different ending ("smarties" / "smart") is a different word, not a typo. */
function isTypo(a: string, b: string): boolean {
  if (a[0] !== b[0] || Math.abs(a.length - b.length) > 1 || a.startsWith(b) || b.startsWith(a)) return false
  const max = a.length >= 7 ? 2 : 1
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    if (Math.min(...row) > max) return false
    prev = row
  }
  return prev[b.length] <= max
}
