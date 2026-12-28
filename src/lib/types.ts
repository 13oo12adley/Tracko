export type FoodSource = 'foundation' | 'sr' | 'fndds' | 'label' | 'branded' | 'off' | 'custom'
/** m meat, fish, egg; g grain, legume; v fruit, veg; b drink; x infant; o other */
export type FoodGroup = 'm' | 'g' | 'v' | 'b' | 'x' | 'o'
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export const MEALS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack']

export interface Macros {
  kcal: number
  protein: number
  carbs: number
  fat: number
}

/** Nutrients are always per 100 g. */
export interface Food extends Macros {
  id: number
  fdcId?: number
  name: string
  source: FoodSource
  group: FoodGroup
  fiber: number
  sugar: number
  sodium: number
  /** [label for one unit, grams] */
  portions: [string, number][]
  servingG: number
  isFavorite: 0 | 1
  lastUsedAt: number
}

export interface FoodAlias {
  alias: string
  foodId: number
  /** Used instead of foodId when the user weighs this food raw. */
  rawFoodId?: number
  origin: 'seed' | 'user'
}

/** Macros are copied in, so editing a food later never rewrites history. */
export interface LogEntry extends Macros {
  id: number
  dateEpochDay: number
  mealType: MealType
  foodId: number
  name: string
  text: string
  grams: number
  amountLabel: string
  loggedAt: number
}

export interface DailyGoal extends Macros {
  effectiveEpochDay: number
}
