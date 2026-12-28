import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseMeal } from '../src/lib/parse'
import { readDraft } from '../src/ui/draft'
import { makeIndex } from './helpers'

// 90 real-world style log lines. samples.expected.txt holds what Tracko makes of each one.
// After a deliberate change, review the difference and run: npx vitest run -u
const index = makeIndex()
const lines = readFileSync('tests/samples.txt', 'utf8').split('\n').filter(Boolean)
const rows = (s: string) => readDraft(s, index, false, {})

it('reads every sample the way it did when last reviewed', async () => {
  const out = lines.map((l) => [l, ...rows(l).map((r) => {
    const notes = [r.item.details && `includes ${r.item.details.join('; ')}`, r.item.uncounted && `not counted ${r.item.uncounted.join('; ')}`, r.confidence === 'low' && 'guess'].filter(Boolean).join(' | ')
    return r.food ? `    ${r.item.phrase} -> ${r.food.name} | ${r.amount!.label} | ${Math.round(r.amount!.grams)} g | ${Math.round(r.macros!.kcal)} kcal | ${r.item.meal}${notes && ' | ' + notes}` : `    ${r.item.phrase} -> NOT FOUND`
  })].join('\n')).join('\n\n')
  await expect(out + '\n').toMatchFileSnapshot('samples.expected.txt')
})
it('leaves at most the six foods USDA has nothing like', () => {
  expect(lines.flatMap(rows).filter((r) => !r.food).map((r) => r.item.phrase)).toEqual([
    'Caprese panini on ciabatta roll', 'chicken shawarma', 'fresh spring roll with peanut sauce', 'tonkotsu ramen', 'mushroom risotto', 'baba ganoush',
  ])
})
it('never turns one line into an absurd amount', () => {
  for (const l of lines) for (const r of rows(l)) expect(r.macros?.kcal ?? 0, l).toBeLessThan(1100)
})
describe('structure', () => {
  const p = (s: string) => parseMeal(s, { isOneFood: (x) => index.isOneFood(x), isFood: (x) => !!index.resolve(x).food })
  it('uses the time for the meal, for that line only', () => {
    expect(p('7:30 AM: 2 eggs; toast\n6:15 PM: steak\nbanana').map((i) => i.meal)).toEqual(['breakfast', 'breakfast', 'dinner', null])
    expect(p('Breakfast (1–25)\n2 eggs').map((i) => i.meal)).toEqual(['breakfast'])
  })
  it('does not count listed ingredients twice, but keeps measured extras and sides', () => {
    expect(p('1.5 cups beef stew with potatoes, carrots, and celery, 1 dinner roll').map((i) => i.phrase)).toEqual(['beef stew', 'dinner roll'])
    expect(p('tomato soup with crackers').map((i) => i.phrase)).toEqual(['tomato soup', 'crackers'])
    expect(p('latte made with 2% milk and 1 tsp honey').map((i) => i.phrase)).toEqual(['latte', 'honey'])
    expect(p('6 oz shrimp sautéed in butter')[0]).toMatchObject({ phrase: 'shrimp', uncounted: ['butter'] })
  })
  it('tells bracketed weights, pieces and notes apart', () => {
    expect(p('1 glass (5 oz) wine')[0].size).toEqual({ qty: 5, unit: 'oz' })
    expect(p('1 California roll (8 pieces)')[0]).toMatchObject({ qty: 8, unit: 'piece' })
    expect(p('1 oz almonds (approx. 23 nuts)')[0]).toMatchObject({ qty: 1, unit: 'oz' })
  })
})
