const IRREGULAR: Record<string, string> = {
  leaves: 'leaf', loaves: 'loaf', halves: 'half', knives: 'knife', geese: 'goose',
  yoghurt: 'yogurt', yoghurts: 'yogurt', omelette: 'omelet', omelettes: 'omelet',
  donut: 'doughnut', donuts: 'doughnut', barbecue: 'bbq', barbeque: 'bbq', chilli: 'chili',
  mayo: 'mayonnaise', veggie: 'vegetable', veggies: 'vegetable', wholewheat: 'wheat', chocolat: 'chocolate',
}
const STOP = new Set(['of', 'the', 'a', 'an', 'with', 'in', 'on', 'and', 'or', 'some', 'my', 'n', 'w', 'to', 'as', 'from', 'for'])

/** Rough singular form. It only has to be consistent, since food names go through it too. */
export function singular(w: string): string {
  if (IRREGULAR[w]) return IRREGULAR[w]
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 4 && w.endsWith('ie')) return w.slice(0, -2) + 'y'
  if (w.length > 4 && w.endsWith('oes')) return w.slice(0, -2)
  if (/(ch|sh|ss|x|zz)es$/.test(w)) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1)
  return w
}

export function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w && !STOP.has(w))
    .map(singular)
}

export const aliasKey = (s: string) => tokenize(s).join(' ')
