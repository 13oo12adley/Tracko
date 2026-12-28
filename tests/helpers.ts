import { readFileSync } from 'node:fs'
import { FoodIndex } from '../src/lib/match'
import { seedAliases, seedFood, type SeedFile } from '../src/lib/seed'

export const seed: SeedFile = JSON.parse(readFileSync('public/seed_foods.json', 'utf8'))
export const makeIndex = () => new FoodIndex(seed.foods.map((r) => ({ ...seedFood(r), id: r[0] })), seedAliases(seed, (x) => x))
