import { aliasKey } from './text'
import type { Food, FoodAlias, FoodGroup, FoodSource } from './types'

type Row = [fdcId: number, src: 0 | 1 | 2 | 3, name: string, group: FoodGroup, n: number[], servingG: number, portions: [string, number][]]
export interface SeedFile { version: number; foods: Row[]; aliases: [string, number, number][] }
const SRC: FoodSource[] = ['foundation', 'sr', 'fndds', 'label']

export const seedFood = ([fdcId, src, name, group, n, servingG, portions]: Row): Omit<Food, 'id'> => ({
  fdcId, name, source: SRC[src], group,
  kcal: n[0], protein: n[1], carbs: n[2], fat: n[3], fiber: n[4], sugar: n[5], sodium: n[6],
  portions, servingG, isFavorite: 0, lastUsedAt: 0,
})
export const seedAliases = (seed: SeedFile, idOf: (fdcId: number) => number | undefined): FoodAlias[] =>
  seed.aliases.flatMap(([a, cooked, raw]) => {
    const foodId = idOf(cooked)
    return foodId === undefined ? [] : [{ alias: aliasKey(a), foodId, rawFoodId: raw ? idOf(raw) : undefined, origin: 'seed' as const }]
  })
