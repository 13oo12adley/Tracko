import Dexie, { type EntityTable, type Table } from 'dexie'
import type { DailyGoal, Food, FoodAlias, LogEntry } from './types'

interface Meta { key: string; value: number | string }

class TrackoDB extends Dexie {
  foods!: EntityTable<Food, 'id'>
  foodAliases!: Table<FoodAlias, string>
  logEntries!: EntityTable<LogEntry, 'id'>
  dailyGoals!: Table<DailyGoal, number>
  meta!: Table<Meta, string>
  constructor() {
    // Without this Dexie shows writes before they are committed, which can make a stuck save look finished.
    super('tracko', { cache: 'disabled' })
    // isFavorite is 0 or 1 because IndexedDB cannot index booleans.
    this.version(1).stores({
      foods: '++id, fdcId, name, source, isFavorite, lastUsedAt',
      foodAliases: 'alias, foodId',
      logEntries: '++id, dateEpochDay, mealType, foodId',
      dailyGoals: 'effectiveEpochDay',
      // Remembers which seed version is loaded, in the same transaction that loads it.
      meta: 'key',
    })
  }
}
export const db = new TrackoDB()

export const goalFor = (day: number) => db.dailyGoals.where('effectiveEpochDay').belowOrEqual(day).last()
