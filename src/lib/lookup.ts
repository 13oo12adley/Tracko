import type { Food } from './types'

export type NewFood = Omit<Food, 'id'>
export interface LookupResult { foods: NewFood[]; from: 'usda' | 'off'; note?: string }

const r1 = (n: unknown) => Math.round((Number(n) || 0) * 10) / 10
const title = (s: string) => (/[a-z]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()))
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()
const base = { group: 'o' as const, isFavorite: 0 as const, lastUsedAt: 0 }

/** "6 PIECES" for 28 g becomes ["pieces", 4.7] */
function household(text: string | undefined, grams: number): [string, number][] {
  const m = tidy(text ?? '').toLowerCase().replace(/\(.*?\)/g, '').trim().match(/^(\d+\/\d+|\d*\.?\d+)\s+(.+)$/)
  if (!m || /^(g|oz|onz|ml|grm|gram|ounce)/.test(m[2])) return []
  const [a, b] = m[1].split('/').map(Number)
  const n = b ? a / b : a
  return n > 0 ? [[m[2].slice(0, 40).trim(), r1(grams / n)]] : []
}

/** Some records say 0 kcal next to real macros. Work it out from the macros then; trust any other figure. */
const energy = (kcal: number | undefined, p: number, c: number, f: number) => {
  const fromMacros = 4 * p + 4 * c + 9 * f
  return Math.round(kcal === undefined || (kcal === 0 && fromMacros > 20) ? fromMacros : kcal)
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function fromFdc(f: any): NewFood | null {
  const n = (id: number) => f.foodNutrients?.find((x: any) => x.nutrientId === id)?.value
  if (n(1008) === undefined && n(1003) === undefined) return null
  const brand = tidy(f.brandName || f.brandOwner || '')
  const desc = title(tidy(f.description ?? ''))
  const g = /^(g|grm|ml|mlt)$/i.test(f.servingSizeUnit ?? '') ? Number(f.servingSize) || 0 : 0
  const portions = g ? household(f.householdServingFullText, g) : []
  const pack = String(f.packageWeight ?? '').match(/([\d.]+)\s*(g|ml)\b/i)
  if (pack && +pack[1] > 0) portions.push(['package', +pack[1]])
  return {
    ...base, fdcId: f.fdcId, source: 'branded',
    group: /^ml/i.test(f.servingSizeUnit ?? '') ? 'b' : 'o',
    name: brand && !desc.toLowerCase().includes(brand.toLowerCase()) ? `${desc} (${title(brand)})` : desc,
    kcal: energy(n(1008), n(1003) ?? 0, n(1005) ?? 0, n(1004) ?? 0),
    protein: r1(n(1003)), carbs: r1(n(1005)), fat: r1(n(1004)), fiber: r1(n(1079)), sugar: r1(n(2000)), sodium: Math.round(n(1093) ?? 0),
    portions, servingG: r1(g || 100),
  }
}
export function fromOff(p: any): NewFood | null {
  const n = p.nutriments ?? {}
  const kcal = n['energy-kcal_100g'] ?? (n['energy_100g'] !== undefined ? n['energy_100g'] / 4.184 : undefined)
  if (!p.product_name || kcal === undefined) return null
  const brand = tidy(String(p.brands ?? '').split(',')[0])
  const name = tidy(p.product_name)
  const g = Number(p.serving_quantity) || 0
  const portions = g ? household(p.serving_size, g) : []
  if (Number(p.product_quantity) > 0) portions.push(['package', Number(p.product_quantity)])
  return {
    ...base, source: 'off', group: /ml|\bl\b/i.test(p.product_quantity_unit ?? p.serving_quantity_unit ?? '') ? 'b' : 'o',
    name: brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} (${brand})` : name,
    kcal: energy(Number(kcal), Number(n.proteins_100g) || 0, Number(n.carbohydrates_100g) || 0, Number(n.fat_100g) || 0), protein: r1(n.proteins_100g), carbs: r1(n.carbohydrates_100g), fat: r1(n.fat_100g),
    fiber: r1(n.fiber_100g), sugar: r1(n.sugars_100g), sodium: Math.round((Number(n.sodium_100g) || 0) * 1000),
    portions, servingG: r1(g || 100),
  }
}
const usable = (list: (NewFood | null)[]) => {
  const seen = new Set<string>()
  return list.filter((f): f is NewFood => {
    if (!f) return false
    const k = `${f.name.toLowerCase()}|${f.kcal}|${f.servingG}`
    return !seen.has(k) && !!seen.add(k)
  })
}
async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) })
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status })
  return res.json()
}

export async function searchUsda(query: string, key: string): Promise<NewFood[]> {
  const q = new URLSearchParams({ api_key: key || 'DEMO_KEY', query, dataType: 'Branded', pageSize: '20' })
  return usable(((await getJson(`https://api.nal.usda.gov/fdc/v1/foods/search?${q}`)).foods ?? []).map(fromFdc))
}
export async function searchOff(query: string): Promise<NewFood[]> {
  const q = new URLSearchParams({
    search_terms: query, search_simple: '1', action: 'process', json: '1', page_size: '20',
    fields: 'code,product_name,brands,nutriments,serving_quantity,serving_quantity_unit,serving_size,product_quantity,product_quantity_unit',
  })
  return usable(((await getJson(`https://world.openfoodfacts.org/cgi/search.pl?${q}`)).products ?? []).map(fromOff))
}

/** USDA first, Open Food Facts when USDA has nothing or cannot be reached. */
export async function lookup(query: string, key: string): Promise<LookupResult> {
  let note: string | undefined
  try {
    const foods = await searchUsda(query, key)
    if (foods.length) return { foods, from: 'usda' }
  } catch (e) {
    const status = (e as { status?: number }).status
    note = status === 429 ? 'USDA’s hourly limit is used up. A free key in Settings raises it.' : status === 403 ? 'USDA rejected the key. Check it in Settings.' : 'USDA could not be reached.'
  }
  return { foods: await searchOff(query), from: 'off', note }
}
