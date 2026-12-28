import { describe, expect, it } from 'vitest'
import { parseItem, parseMeal, splitChunks } from '../src/lib/parse'

const p = (s: string) => { const { qty, unit, phrase, size, sizeWord } = parseItem(s); return { qty, unit, phrase, size, sizeWord } }
const base = { size: null, sizeWord: null }

describe('amounts', () => {
  it.each([
    ['12 oz of chicken thighs', 12, 'oz', 'chicken thighs'],
    ['4oz rice', 4, 'oz', 'rice'],
    ['Half a can of coke', 0.5, 'can', 'coke'],
    ['Package of Smarties', 1, 'package', 'Smarties'],
    ['1 1/2 cups brown rice', 1.5, 'cup', 'brown rice'],
    ['1½ cups milk', 1.5, 'cup', 'milk'],
    ['½ cup oats', 0.5, 'cup', 'oats'],
    ['two and a half cups of milk', 2.5, 'cup', 'milk'],
    ['2-3 slices bacon', 2.5, 'slice', 'bacon'],
    ['a couple of eggs', 2, null, 'eggs'],
    ['half dozen eggs', 6, null, 'eggs'],
    ['1 T peanut butter', 1, 'tablespoon', 'peanut butter'],
    ['1 t sugar', 1, 'teaspoon', 'sugar'],
    ['.5 lb steak', 0.5, 'lb', 'steak'],
    ['1,200 g potatoes', 1200, 'g', 'potatoes'],
    ['chicken thighs 12 oz', 12, 'oz', 'chicken thighs'],
    ['eggs x3', 3, null, 'eggs'],
    ['I had 3 tacos', 3, null, 'tacos'],
    ['Chicken broth', null, null, 'Chicken broth'],
    ['7up', null, null, '7up'],
    ['2% milk', null, null, '2% milk'],
    ['1 cup 2% milk', 1, 'cup', '2% milk'],
    ['12 oz can of coke', 12, 'oz', 'coke'],
  ])('%s', (s, qty, unit, phrase) => expect(p(s)).toEqual({ ...base, qty, unit, phrase }))
  it('multiplies "2 12 oz cans"', () => expect(p('2 12 oz cans of diet coke')).toEqual({ qty: 2, unit: null, phrase: 'diet coke', size: { qty: 12, unit: 'oz' }, sizeWord: null }))
  it('reads a weight in brackets', () => expect(p('1 chicken breast (6 oz)').size).toEqual({ qty: 6, unit: 'oz' }))
  it('keeps size words apart but not in brand names', () => {
    expect(p('2 large eggs')).toMatchObject({ qty: 2, sizeWord: 'large', phrase: 'eggs' })
    expect(p('1 big mac').phrase).toBe('big mac')
  })
})
describe('splitting', () => {
  it('does not break decimals, abbreviations or thousands', () => {
    expect(splitChunks('8 oz. steak. 1.5 cups rice, 1,200 g ham; dr. pepper')).toEqual(['8 oz  steak', '1.5 cups rice', '1,200 g ham', 'dr. pepper'])
    expect(splitChunks('rice 4 oz. Chicken broth')).toEqual(['rice 4 oz', 'Chicken broth'])
  })
  it('joins a trailing description to the food before it', () => expect(parseMeal('1 cup rice, cooked, 2 eggs').map((i) => i.phrase)).toEqual(['rice cooked', 'eggs']))
  it('picks up meal names, without tripping on breakfast sausage', () => {
    expect(parseMeal('Breakfast: 2 eggs, toast\nlunch: ham').map((i) => i.meal)).toEqual(['breakfast', 'breakfast', 'lunch'])
    expect(parseMeal('breakfast sausage')[0]).toMatchObject({ meal: null, phrase: 'breakfast sausage' })
  })
  it('survives junk', () => { for (const s of ['', '...', ',,,', '12', 'oz', '1/0 cup rice', '((', 'and and and', '🍕']) expect(() => parseMeal(s)).not.toThrow() })
})
