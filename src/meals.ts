import { type Food, foodName, foodPer, foodSource, samePer } from './foods'
import type { Entry } from './nutrition'

/** A food and its amount, without the day it was eaten. */
export type MealItem = Omit<Entry, 'id' | 'day' | 'loggedAt'>

export interface Meal {
  id: string
  name: string
  items: MealItem[]
  lastUsed: number | null
}

export function toItem(entry: Entry): MealItem {
  const { id: _id, day: _day, loggedAt: _loggedAt, ...item } = entry
  return item
}

/** The number shown for an item: portions when one was picked, otherwise servings, grams or ml. */
export const itemCount = (item: MealItem) => item.portion?.count ?? item.amount

export function withCount(item: MealItem, count: number): MealItem {
  if (!item.portion) return { ...item, amount: count }
  const gramsEach = item.amount / item.portion.count
  return { ...item, amount: gramsEach * count, portion: { ...item.portion, count } }
}

/** Diary entries for a meal, kept in the meal's order. */
export function mealEntries(meal: Meal, day: string, loggedAt: number, newId: () => string): Entry[] {
  return meal.items.map((item, i) => ({ ...item, id: newId(), day, loggedAt: loggedAt + i }))
}

/** Last used first, then the ones never used, by name. */
export function sortMeals(meals: Meal[]): Meal[] {
  return [...meals].sort((a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0) || a.name.localeCompare(b.name, 'en-CA'))
}

/**
 * Carries a corrected food into saved meals. Items the owner changed by hand no longer match the
 * old version, so they are left alone. Returns only the meals that changed.
 */
export function mealsAfterCorrection(meals: Meal[], before: Food, after: Food): Meal[] {
  if (before.basis !== after.basis) return [] // the amounts wouldn't mean the same thing
  if (foodName(before) === foodName(after) && samePer(foodPer(before), foodPer(after))) return []
  const matches = (item: MealItem) =>
    item.foodId === before.id && item.name === foodName(before) && samePer(item.per, foodPer(before))
  return meals
    .filter((meal) => meal.items.some(matches))
    .map((meal) => ({
      ...meal,
      items: meal.items.map((item) => {
        if (!matches(item)) return item
        const { estimated: _estimated, ...rest } = item
        return {
          ...rest,
          name: foodName(after),
          per: foodPer(after),
          source: foodSource(after),
          ...(after.estimated && !after.correction && { estimated: after.estimated }),
        }
      }),
    }))
}
