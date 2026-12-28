import type { MealType } from './types'

/** Whole days since 1970 in the phone's own time zone. */
export const epochDay = (d = new Date()) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5)
const utc = (day: number) => new Date(day * 864e5)
const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { ...o, timeZone: 'UTC' })
const LONG = f({ weekday: 'long', month: 'long', day: 'numeric' })
const SHORT = f({ weekday: 'narrow' })
const NUM = f({ day: 'numeric' })
export const longDate = (day: number) => LONG.format(utc(day))
export const weekdayLetter = (day: number) => SHORT.format(utc(day))
export const dayNumber = (day: number) => NUM.format(utc(day))
export const dayTitle = (day: number, today = epochDay()) =>
  day === today ? 'Today' : day === today - 1 ? 'Yesterday' : day === today + 1 ? 'Tomorrow' : longDate(day)

export function mealForNow(d = new Date()): MealType {
  const h = d.getHours() + d.getMinutes() / 60
  return h >= 4 && h < 10.5 ? 'breakfast' : h >= 10.5 && h < 15 ? 'lunch' : h >= 17 && h < 21 ? 'dinner' : 'snack'
}
