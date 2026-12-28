import { useMemo } from 'react'
import { addMacros } from '../lib/amount'
import { dayNumber, dayTitle, epochDay, longDate, weekdayLetter } from '../lib/dates'
import { useBook } from '../lib/logbook'
import type { DailyGoal, Macros } from '../lib/types'
import { int, MACROS } from './bits'

const kcalOf = (m: Macros) => MACROS.map((x) => m[x.key] * x.per)

/** Calories so far as one bar, split by macro. What you are typing shows as a hatched extension. */
function EnergyBar({ eaten, pending, goal }: { eaten: Macros; pending: Macros; goal?: number }) {
  const total = eaten.kcal + pending.kcal
  const scale = Math.max(goal ?? 2000, total, 1)
  const seg = (m: Macros, isPending: boolean) => {
    const parts = kcalOf(m), sum = parts.reduce((a, b) => a + b, 0) || 1
    return MACROS.map((x, i) => (
      <span key={x.key + isPending} className={`${x.bg} ${isPending ? 'pending' : ''} h-full transition-[width] duration-300`} style={{ width: `${((parts[i] / sum) * m.kcal * 100) / scale}%` }} />
    ))
  }
  return (
    <div aria-hidden className="relative mt-2">
      <div className="flex h-7 overflow-hidden rounded-md bg-flesh">{seg(eaten, false)}{seg(pending, true)}</div>
      {goal && total > goal && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${(goal / scale) * 100}%` }} />}
    </div>
  )
}

export function DayHeader({ day, setDay, eaten, pending, goal, loaded }: { loaded: boolean; day: number; setDay: (d: number) => void; eaten: Macros; pending: Macros; goal?: DailyGoal }) {
  const today = epochDay()
  const end = day > today ? day : today - Math.floor((today - day) / 7) * 7
  const start = end - 6
  const { entries: all } = useBook()
  const week = useMemo(() => {
    const out = new Map<number, number>()
    for (const e of all ?? []) if (e.dateEpochDay >= start && e.dateEpochDay <= end) out.set(e.dateEpochDay, (out.get(e.dateEpochDay) ?? 0) + e.kcal)
    return out
  }, [start, end, all])
  const top = Math.max(goal?.kcal ?? 0, 1, ...week.values())
  const sum = addMacros([eaten, pending])
  const left = goal ? goal.kcal - sum.kcal : 0
  const title = dayTitle(day, today)
  return (
    <header>
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold leading-tight">
          {title}{title !== longDate(day) && <span className="font-sans text-base font-normal text-soft"> {longDate(day)}</span>}
        </h1>
      </div>
      <div className="mt-2 flex items-stretch">
        <button aria-label="Week before" className="-ml-3 w-9 text-2xl text-soft" onClick={() => setDay(day - 7)}>‹</button>
        {Array.from({ length: 7 }, (_, i) => start + i).map((d) => {
          const k = week.get(d) ?? 0
          return (
            <button key={d} onClick={() => setDay(d)} aria-current={d === day ? 'date' : undefined} aria-label={`${longDate(d)}, ${int(k)} calories`}
              className={`flex flex-1 flex-col items-center rounded-md pb-1 pt-1.5 text-sm ${d === day ? 'bg-flesh font-bold' : 'text-soft'}`}>
              <span className="flex h-7 w-2.5 items-end rounded-sm bg-lift"><span className={`w-full rounded-sm ${d === day ? 'bg-ink' : 'bg-soft'}`} style={{ height: `${Math.min(100, (k / top) * 100)}%` }} /></span>
              <span className="mt-1 leading-tight">{weekdayLetter(d)}</span><span className="leading-tight tabular-nums">{dayNumber(d)}</span>
            </button>
          )
        })}
        <button aria-label="Week after" disabled={day >= today} className="-mr-3 w-9 text-2xl text-soft disabled:opacity-30" onClick={() => setDay(Math.min(today, day + 7))}>›</button>
      </div>
      <p className="mt-4 flex items-baseline justify-between">
        <span><span className="font-display text-4xl font-extrabold tabular-nums tracking-tight">{loaded ? int(eaten.kcal) : '…'}</span> kcal{pending.kcal >= 0.5 && <span className="text-soft"> + {int(pending.kcal)} not logged</span>}</span>
        {goal && <span className="tabular-nums text-soft">{left >= 0 ? `${int(left)} left` : `${int(-left)} over`}{pending.kcal < 0.5 && `${left >= 0 ? ' of' : ''} ${int(goal.kcal)}`}</span>}
      </p>
      <EnergyBar eaten={eaten} pending={pending} goal={goal?.kcal} />
      <dl className="mt-2 flex justify-between gap-2">
        {MACROS.map((x) => (
          <div key={x.key} className="flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
            <dt className={`${x.text} font-semibold`}>{x.name}</dt>
            <dd>{int(sum[x.key])}{goal && goal[x.key] > 0 ? <span className="text-soft">/{int(goal[x.key])}</span> : ' g'}</dd>
          </div>
        ))}
      </dl>
    </header>
  )
}
