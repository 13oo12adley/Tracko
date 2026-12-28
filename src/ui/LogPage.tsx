import { useLiveQuery } from 'dexie-react-hooks'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { addMacros, macrosFor, resolveAmount, servingWords } from '../lib/amount'
import { dayTitle, epochDay, mealForNow } from '../lib/dates'
import { goalFor } from '../lib/db'
import { getLibrary, markUsed, saveFood, useLibrary } from '../lib/library'
import { addEntries, updateEntry, useBook } from '../lib/logbook'
import { removeEntries } from '../lib/removed'
import { parseItem } from '../lib/parse'
import { useSettings } from '../lib/settings'
import { MEALS, type Food, type LogEntry, type MealType } from '../lib/types'
import { AmountPicker } from './AmountPicker'
import { int, niceName } from './bits'
import { DayHeader } from './DayHeader'
import { readDraft, type DraftRow, type Overrides } from './draft'
import { FoodFinder } from './FoodFinder'
import { Sheet } from './Sheet'

const DRAFT = 'tracko.draft'
const MEAL_NAME: Record<MealType, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' }

export function LogPage() {
  const { index, status } = useLibrary()
  const { weighed } = useSettings()
  const [day, setDay] = useState(epochDay)
  const [text, setText] = useState(() => { try { return localStorage.getItem(DRAFT) ?? '' } catch { return '' } })
  const [meal, setMeal] = useState<MealType | null>(null)
  const [over, setOver] = useState<Overrides>({})
  const [editing, setEditing] = useState<string | null>(null)
  const [entry, setEntry] = useState<LogEntry | null>(null)
  const [undo, setUndo] = useState<{ ids: number[]; text: string; left?: string; note: string } | null>(null)

  const { entries: all, stuck } = useBook()
  const entries = useMemo(() => all?.filter((e) => e.dateEpochDay === day), [all, day])
  const latest = useMemo(() => all?.reduce<LogEntry | undefined>((a, e) => (!a || e.dateEpochDay > a.dateEpochDay ? e : a), undefined), [all])
  const goal = useLiveQuery(() => goalFor(day), [day])
  const eaten = useMemo(() => addMacros(entries ?? []), [entries])

  const typed = useDeferredValue(text)
  const rows = useMemo(() => (status === 'ready' ? readDraft(typed, index, weighed === 'raw', over) : []), [typed, index, status, weighed, over])
  const ready = rows.filter((r) => r.food)
  const pending = useMemo(() => addMacros(ready.map((r) => r.macros!)), [rows]) // eslint-disable-line
  const target = meal ?? mealForNow()
  const row = rows.find((r) => r.key === editing)

  useEffect(() => { try { localStorage.setItem(DRAFT, text) } catch { /* the draft just won't survive a restart */ } }, [text])
  // An app left open overnight should come back on the new day.
  const seen = useRef(epochDay())
  useEffect(() => {
    const wake = () => {
      const now = epochDay()
      if (document.visibilityState === 'visible' && now !== seen.current) { seen.current = now; setDay(now); setMeal(null) }
    }
    document.addEventListener('visibilitychange', wake)
    return () => document.removeEventListener('visibilitychange', wake)
  }, [])
  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(t)
  }, [undo])

  function log() {
    // Read the text as it is now, in case the list on screen is a keystroke behind.
    const rows = readDraft(text, getLibrary().index, weighed === 'raw', over)
    const good = rows.filter((r) => r.food), rest = rows.filter((r) => !r.food)
    if (!good.length) return
    const now = Date.now()
    // Saved before this returns, so clearing the box can never lose a meal.
    const ids = addEntries(good.map((r, i) => ({
      dateEpochDay: day, mealType: r.item.meal ?? target, foodId: r.food!.id, name: r.food!.name, text: r.item.text,
      grams: r.amount!.grams, amountLabel: r.amount!.label, loggedAt: now + i, ...r.macros!,
    })))
    const left = rest.map((r) => r.item.text).join('\n')
    setText(left)
    setOver({})
    setUndo({ ids, text, left, note: `Logged ${good.length} ${good.length === 1 ? 'item' : 'items'}` })
    if (!rest.length) (document.activeElement as HTMLElement)?.blur()
    markUsed(good.map((r) => r.food!.id), now).catch(() => {}) // only affects the Recent list
  }
  function takeBack() {
    removeEntries(undo!.ids)
    setText((now) => (now.trim() && now !== undo!.text && now !== undo!.left ? `${undo!.text}\n${now}` : undo!.text))
    setUndo(null)
  }
  function copyToToday(list: LogEntry[]) {
    const now = Date.now()
    const ids = addEntries(list.map(({ id: _id, ...e }, i) => ({ ...e, dateEpochDay: epochDay(), loggedAt: now + i })))
    setUndo({ ids, text, note: 'Copied to today' })
    setDay(epochDay())
  }

  const composing = text.trim().length > 0
  return (
    <>
      <DayHeader loaded={!!entries} day={day} setDay={setDay} eaten={eaten} pending={composing ? pending : addMacros([])} goal={goal} />

      {stuck && (
        <p role="status" className="mt-4 rounded-lg bg-lift px-3 py-2">
          Your phone’s storage is not responding, so Tracko is keeping your entries in its second copy. You can keep logging. Older entries may be missing until it recovers. If Tracko is also open in a Chrome or Safari tab, close that tab, then restart the app.
        </p>
      )}
      <section aria-label="Add food" className="mt-5 scroll-mt-3 rounded-xl bg-flesh p-3">
        <label htmlFor="entry" className="block px-1 font-display text-xl font-bold">What did you eat?</label>
        <textarea id="entry" rows={Math.min(7, Math.max(3, text.split('\n').length, Math.ceil(text.length / 34)))} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'Tap here and type your meal\nExample: 2 eggs, toast, 8 oz milk'} autoCapitalize="sentences"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); log() } }}
          className="entry mt-2 block w-full resize-none rounded-lg px-3 py-2.5 text-lg leading-snug" />
        <div className="mt-2 flex gap-2">
          <select aria-label="Meal" className="field !w-auto" value={target} onChange={(e) => setMeal(e.target.value as MealType)}>
            {MEALS.map((m) => <option key={m} value={m}>{m === 'snack' ? 'Snack' : MEAL_NAME[m]}</option>)}
          </select>
          <button className="btn btn-main btn-log flex-1 tabular-nums" disabled={!ready.length} onClick={log}>
            {ready.length ? `Log ${ready.length} ${ready.length === 1 ? 'item' : 'items'}, ${int(pending.kcal)} kcal` : 'Log'}
          </button>
        </div>
        {composing && ready.length > 0 && <p className="mt-2 text-sm text-soft">Not logged yet. Tap Log to save {ready.length === 1 ? 'it' : 'these'}.</p>}
        {composing && rows.length > 0 && <ul className="mt-2">{rows.map((r) => <DraftLine key={r.key} r={r} target={target} onClick={() => setEditing(r.key)} />)}</ul>}
      </section>

      {MEALS.map((m) => {
        const list = entries?.filter((e) => e.mealType === m) ?? []
        if (!list.length) return null
        return (
          <section key={m} className="mt-6">
            <h2 className="flex items-baseline justify-between border-b border-rule pb-1 font-display text-lg font-bold">
              {MEAL_NAME[m]}
              <span className="flex items-baseline gap-4 font-sans text-base">
                {day !== epochDay() && <button className="min-h-9 font-semibold text-soft" onClick={() => copyToToday(list)}>Copy to today</button>}
                <span className="tabular-nums">{int(addMacros(list).kcal)}</span>
              </span>
            </h2>
            <ul>
              {list.map((e) => (
                <li key={e.id}>
                  <button className="flex w-full justify-between gap-3 py-2 text-left" onClick={() => setEntry(e)}>
                    <span className="min-w-0 leading-snug">{niceName(e.name)}<span className="block text-sm text-soft">{e.amountLabel}{!/ g$/.test(e.amountLabel) && `, ${int(e.grams)} g`}</span></span>
                    <span className="shrink-0 text-right leading-snug"><span className="tabular-nums">{int(e.kcal)}</span><MacroDots e={e} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {entries?.length === 0 && !composing && <p className="mt-6 text-soft">Nothing logged {dayTitle(day).toLowerCase() === 'today' ? 'yet today' : 'on this day'}. Type a meal the way you would say it, amounts first or last.{!goal && ' Set a daily goal in Settings to see what is left.'}</p>}
      {entries?.length === 0 && latest && latest.dateEpochDay !== day && (
        <button className="btn mt-3" onClick={() => setDay(latest.dateEpochDay)}>Go to your latest entries, {dayTitle(latest.dateEpochDay)}</button>
      )}

      {undo && (
        <div role="status" className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-20 mx-auto flex max-w-sm items-center justify-between rounded-lg bg-ink py-1 pl-4 pr-1 text-on-ink">
          <span className="py-2">{undo.note}</span>{undo.ids.length > 0 && <button className="min-h-11 px-4 font-bold underline underline-offset-4" onClick={takeBack}>Undo</button>}
        </div>
      )}
      {row && <DraftSheet r={row} onClose={() => setEditing(null)} onAmount={(v) => { setOver({ ...over, [row.key]: v }); setEditing(null) }} onFood={() => { const { [row.key]: _gone, ...keep } = over; setOver(keep) }} />}
      {entry && <EntrySheet e={entry} onClose={() => setEntry(null)} />}
    </>
  )
}

const MacroDots = ({ e }: { e: LogEntry }) => (
  <span className="block text-sm tabular-nums"><span className="text-beet">{int(e.protein)}</span> <span className="text-corn">{int(e.carbs)}</span> <span className="text-avocado">{int(e.fat)}</span></span>
)

function DraftLine({ r, target, onClick }: { r: DraftRow; target: MealType; onClick: () => void }) {
  if (!r.food) {
    return (
      <li className="border-t border-rule">
        <button className="flex w-full items-center justify-between gap-3 py-2.5 text-left" onClick={onClick}>
          <span className="leading-snug">{r.item.phrase}<span className="block text-sm text-soft">Not on this phone yet</span></span>
          <span className="shrink-0 rounded-md bg-lift px-3 py-1.5 font-semibold">Find it</span>
        </button>
      </li>
    )
  }
  const hint = [r.confidence === 'low' && `Best guess for “${r.item.phrase}”, tap to check`, r.amount!.guess, r.item.details?.some((d) => /\d\s*(oz|lb|g)\b/i.test(d)) && 'The size in brackets was not used, check the amount', r.item.uncounted && `Not counted: ${r.item.uncounted.join(', ')}. Add an amount to count it`, r.macros!.kcal > 2500 && 'That is a lot for one item, check the amount'].filter(Boolean).join('. ')
  return (
    <li className="border-t border-rule">
      <button className="flex w-full justify-between gap-3 py-2.5 text-left" onClick={onClick}>
        <span className="min-w-0 leading-snug">
          {niceName(r.food.name)}
          <span className="block text-sm text-soft">{r.amount!.label === '1 serving' ? servingWords(r.food!) ?? '1 serving' : r.amount!.label}{!/ g$/.test(r.amount!.label) && `, ${int(r.amount!.grams)} g`}{r.item.meal && r.item.meal !== target && `, ${r.item.meal}`}</span>
          {r.item.details && <span className="block text-sm text-soft">Counted as one dish, including {r.item.details.join(', ')}</span>}
        {hint && <span className="block text-sm text-corn">{hint}</span>}
        </span>
        <span className="shrink-0 tabular-nums">{int(r.macros!.kcal)}</span>
      </button>
    </li>
  )
}

const MEASURED = ['g', 'kg', 'oz', 'lb', 'mg', 'ml', 'l', 'fl oz', 'cup', 'tablespoon', 'teaspoon', 'pint', 'quart', 'gallon']
const isAdded = (f: Food) => f.source === 'custom' || f.source === 'branded' || f.source === 'off'

function DraftSheet({ r, onClose, onAmount, onFood }: { r: DraftRow; onClose: () => void; onAmount: (v: { grams: number; label: string }) => void; onFood: () => void }) {
  const [finding, setFinding] = useState(!r.food)
  const [picked, setPicked] = useState(false)
  const unit = r.item.unit && !MEASURED.includes(r.item.unit) ? r.item.unit : 'serving'
  if (finding || !r.food) {
    return (
      <Sheet tall title={`Find “${r.item.phrase}”`} onClose={onClose}>
        <FoodFinder phrase={r.item.phrase} unit={unit} current={r.food?.id} onPick={() => { onFood(); setPicked(true); setFinding(false) }} />
      </Sheet>
    )
  }
  const food = r.food
  const save = (v: { grams: number; label: string }) => {
    // The first amount set for a food you just added is what "a package" or "a serving" of it means from now on.
    const measured = r.item.size || (r.item.unit && MEASURED.includes(r.item.unit))
    if (picked && isAdded(food) && !measured) {
      const one = v.grams / (r.item.qty ?? 1)
      void saveFood({ ...food, servingG: one, portions: [[unit, one], ...food.portions.filter(([l]) => l !== unit)] })
    }
    onAmount(v)
  }
  return (
    <Sheet title={niceName(food.name)} onClose={onClose}>
      <p className="mb-3 text-soft">For “{r.item.text}”. How much did you have?</p>
      <AmountPicker key={food.id} food={food} start={r.amount!} onSave={save} saveLabel="Done" />
      <button className="btn mt-2 w-full" onClick={() => setFinding(true)}>Choose a different food</button>
    </Sheet>
  )
}

function EntrySheet({ e, onClose }: { e: LogEntry; onClose: () => void }) {
  const { index } = useLibrary()
  const [meal, setMeal] = useState(e.mealType)
  const [finding, setFinding] = useState(false)
  const [now, setNow] = useState(e)
  const food = index.get(now.foodId)
  // Edit from the entry's own numbers, so history does not shift if the food was changed since.
  const per100 = macrosFor(now, 10000 / Math.max(now.grams, 0.01))
  const item = parseItem(e.text)
  if (finding) {
    return (
      <Sheet tall title="Choose a different food" onClose={onClose}>
        <FoodFinder phrase={item.phrase} unit="serving" current={now.foodId} onPick={(f) => {
          const amount = resolveAmount(f, item)
          const patch = { foodId: f.id, name: f.name, grams: amount.grams, amountLabel: amount.label, ...macrosFor(f, amount.grams) }
          updateEntry(e.id, patch)
          setNow({ ...now, ...patch })
          setFinding(false)
        }} />
      </Sheet>
    )
  }
  return (
    <Sheet title={niceName(now.name)} onClose={onClose}>
      <p className="mb-3 text-soft">You typed “{e.text}”.</p>
      <label className="mb-2 grid gap-1">Meal
        <select className="field" value={meal} onChange={(x) => { const m = x.target.value as MealType; setMeal(m); updateEntry(e.id, { mealType: m }) }}>
          {MEALS.map((m) => <option key={m} value={m}>{m === 'snack' ? 'Snack' : MEAL_NAME[m]}</option>)}
        </select>
      </label>
      <AmountPicker key={now.foodId} food={{ ...per100, portions: food?.portions ?? [], servingG: food?.servingG, name: food?.name, group: food?.group }} start={{ grams: now.grams, label: now.amountLabel }} saveLabel="Save amount"
        onSave={(v) => { updateEntry(e.id, { grams: v.grams, amountLabel: v.label, ...macrosFor(per100, v.grams) }); onClose() }} />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button className="btn" onClick={() => setFinding(true)}>Change food</button>
        <button className="btn text-beet" onClick={() => { removeEntries([e.id]); onClose() }}>Delete</button>
      </div>
    </Sheet>
  )
}
