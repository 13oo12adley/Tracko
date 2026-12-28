import { describe, expect, it } from 'vitest'
import { macrosFor, resolveAmount, servingWords } from '../src/lib/amount'
import { fromFdc, fromOff, shortlist } from '../src/lib/lookup'
import { readDraft } from '../src/ui/draft'
import { makeIndex } from './helpers'

const index = makeIndex()
const read = (s: string, raw = false) => readDraft(s, index, raw, {})
const names = (s: string) => read(s).map((r) => r.food?.name ?? null)

describe('the example from the spec', () => {
  const rows = read('12 oz of chicken thighs. 4oz rice. Chicken broth. Half a can of coke. Package of Smarties')
  it('gives five rows, and leaves the brand it does not know alone', () => {
    expect(rows.map((r) => !!r.food)).toEqual([true, true, true, true, false])
    expect(rows[4].item).toMatchObject({ phrase: 'Smarties', unit: 'package', qty: 1 })
  })
  it('gets the numbers right', () => {
    expect(rows[0].amount!.grams).toBeCloseTo(340.2, 1)
    expect(rows[0].macros!.kcal).toBeCloseTo((rows[0].food!.kcal * 340.194) / 100, 3)
    expect(rows[1].food!.name).toMatch(/^Rice, white, cooked/)
    expect(rows[3].food!.name).toBe('Soft drink, cola')
    expect(rows[3].amount!.grams).toBe(186)
    expect(rows[2].amount!.guess).toBeTruthy()
  })
})
describe('matching', () => {
  it.each([
    ['2 eggs and toast', ['Egg, whole, boiled or poached', 'Bread, white, toasted']],
    ['mac and cheese', ['Macaroni or noodles with cheese']],
    ['eggs and bacon', ['Egg, whole, boiled or poached', 'Pork bacon, NS as to fresh, smoked or cured, cooked']],
    ['peanut butter and jelly sandwich', ['Peanut butter and jelly sandwich, NFS']],
    ['coffee with 2 tbsp cream', ['Coffee, brewed', 'Cream, half and half']],
    ['12 oz raw chicken breast', ['Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw']],
    ['grilled chicken thigh', ['Chicken thigh, baked, broiled, or roasted, skin not eaten, from raw']],
    ['fried banana ice cream', ['Ice cream, fried']],
    ['brocolli', ['Broccoli, raw']],
  ])('%s', (s, want) => expect(names(s)).toEqual(want))
  it('offers the closest known food for an unknown brand, marked as a guess', () => {
    expect(read('kirkland protein bar')[0]).toMatchObject({ confidence: 'low' })
    expect(read('fresh spring roll')[0].food).toBeNull()
  })
  it('honors the raw setting only for weighed food', () => {
    expect(read('4 oz rice', true)[0].food!.name).toMatch(/raw/)
    expect(read('1 cup rice', true)[0].food!.name).toMatch(/cooked/)
    expect(read('4 oz cooked rice', true)[0].food!.name).toMatch(/cooked/)
  })
  it.each([['2 slices of bacon', 16], ['half an avocado', 75], ['1 large egg', 50], ['16 oz beer', 480], ['2 tbsp peanut butter', 32], ['medium fries', 145], ['1 burger', 145], ['8 oz milk', 244]])('%s weighs %d g', (s, g) => {
    expect(Math.round(read(s)[0].amount!.grams)).toBe(g)
  })
  it.each([
    ['14 honey hot wings', 14 * 35], ['6 buffalo wings', 6 * 35], ['10 chicken wings', 350], ['10 boneless wings', 350],
    ['15 m&ms', 10.5], ['4 oreos', 44], ['3 cokes', 3 * 372], ['2 beers', 720], ['8 baby carrots', 80], ['10 cherry tomatoes', 170],
    ['4 celery sticks', 16], ['10 tater tots', 79], ['2 egg rolls', 128], ['2 bratwursts', 150], ['3 donuts', 225], ['20 grapes', 140], ['non-alcoholic beer', 355], ['whiskey', 42], ['Guinness 0.0', 440], ['a guinness non-alcoholic', 440], ['1 can of non-alcoholic Guinness', 440], ['12 oz guinness 0', 355], ['2 guinness', 880], ['1 dozen eggs', 600], ['2 dozen hot wings', 840], ['3 bananas', 378], ['2 pork chops', 240],
  ])('counts pieces, not servings: %s', (s, g) => expect(Math.round(read(s)[0].amount!.grams * 10) / 10).toBeCloseTo(g, 0))
  it('a name you chose beats the built-in one', () => {
    const ix = makeIndex(), other = ix.search('soft drink cola diet')[0].food
    ix.setAlias({ alias: 'coke', foodId: other.id, origin: 'user' })
    expect(ix.resolve('Coke').food!.id).toBe(other.id)
  })
})
it('finds foods from half-typed words', () => {
  expect(index.search('chick thi', { prefix: true, limit: 5 }).every((h) => /chicken.*thigh/i.test(h.food.name))).toBe(true)
})
describe('online results', () => {
  // Trimmed from live responses for "smarties", 2026-12-27.
  it('reads USDA branded foods', () => {
    const f = fromFdc({ fdcId: 2114799, description: 'SMARTIES', brandOwner: 'Holiday Candy Corp, Inc.', brandName: 'CANDY CARNIVAL', packageWeight: '3.15 oz/89 g', servingSizeUnit: 'g', servingSize: 7, householdServingFullText: '1 ROLL', foodNutrients: [{ nutrientId: 1003, value: 0 }, { nutrientId: 1004, value: 0 }, { nutrientId: 1005, value: 85.7 }, { nutrientId: 1008, value: 357 }] })!
    expect(f).toMatchObject({ name: 'Smarties (Candy Carnival)', kcal: 357, carbs: 85.7, servingG: 7, portions: [['roll', 7], ['package', 89]] })
    const a = resolveAmount({ ...f, id: 1 }, { qty: 1, unit: 'roll', size: null, sizeWord: null, phrase: 'smarties' })
    expect(Math.round(macrosFor(f, a.grams).kcal)).toBe(25)
  })
  it('repairs a record that claims 0 kcal, but leaves diet soda alone', () => {
    const rec = (carbs: number) => fromFdc({ description: 'X', foodNutrients: [{ nutrientId: 1008, value: 0 }, { nutrientId: 1005, value: carbs }] })!.kcal
    expect(rec(85.7)).toBe(343)
    expect(rec(0.3)).toBe(0)
  })
  it('reads Open Food Facts', () => {
    expect(fromOff({ product_name: 'SMARTIES Hexa Multipack 6x34g', brands: 'Nestlé, Smarties', serving_quantity: 17, serving_size: '17 g (portion)', nutriments: { 'energy-kcal_100g': 467, proteins_100g: 5.3, carbohydrates_100g: 68.5, fat_100g: 18.4, sodium_100g: 0.052 } })).toMatchObject({ kcal: 467, protein: 5.3, sodium: 52, servingG: 17 })
    expect(fromOff({ product_name: 'No numbers', nutriments: {} })).toBeNull()
  })
})

describe('finding a food by its everyday name', () => {
  const index = makeIndex()
  it.each([['coke', /^Soft drink, cola$/], ['cok', /^Soft drink, cola/], ['diet coke', /cola, diet/], ['guinness 0.0', /Guinness 0\.0/i]])('%s', (q, name) => {
    expect(index.suggest(q, 8)[0].name).toMatch(name)
  })
  it('offers nothing for an empty box', () => expect(index.suggest(' ', 8)).toEqual([]))
  it('reads a product from the Open Food Facts search service', () => {
    expect(fromOff({ product_name: 'Zero Sugar', brands: ['xx:Coca-Cola'], serving_quantity: 330, serving_quantity_unit: 'ml', serving_size: '330ml', nutriments: { 'energy-kcal_100g': 0.3 } }))
      .toMatchObject({ name: 'Zero Sugar (Coca-Cola)', servingG: 330, group: 'b' })
  })
})

describe('curry and rice', () => {
  const index = makeIndex()
  it.each(['a cup of green curry and white rice', '1 cup red curry with rice', '1 cup thai green curry chicken and jasmine rice'])('%s', (t) => {
    const rows = readDraft(t, index, false, {})
    expect(rows.map((r) => r.food?.name)).toEqual(['Thai curry with chicken and coconut milk (green, red or yellow)', 'Rice, white, cooked, no added fat'])
    expect(rows.map((r) => Math.round(r.macros!.kcal))).toEqual([286, 152])
  })
})
describe('short, sized search results', () => {
  const index = makeIndex()
  it.each([['white rice', '3/4 cup'], ['green curry', '1 cup'], ['coke', '1 can (12 fl oz)'], ['egg', '1 egg'], ['oreo', '3 sandwiches']])('%s: %s', (q, words) => {
    expect(servingWords(index.suggest(q, 10)[0])).toBe(words)
  })
  it('lists each kind of rice once', () => {
    const names = index.suggest('white rice', 10).map((f) => f.name)
    expect(names).not.toContain('Rice, white, cooked, NS as to fat')
  })
  it('keeps one of a product entered many times, and not the mistyped one', () => {
    const p = (kcal: number, servingG = 100) => fromOff({ product_name: 'Heineken 0.0', brands: ['xx:Heineken'], serving_quantity: servingG === 100 ? undefined : servingG, serving_quantity_unit: 'ml', nutriments: { 'energy-kcal_100g': kcal, carbohydrates_100g: kcal / 4 } })!
    const got = shortlist([p(53, 250), p(21), p(21, 330), p(27, 331)], () => 1)
    expect(got).toHaveLength(1)
    expect(got[0]).toMatchObject({ kcal: 21, servingG: 330 })
  })
})
