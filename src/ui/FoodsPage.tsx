import { useMemo, useState } from 'react'
import { deleteFood, saveFood, toggleFavorite, useLibrary } from '../lib/library'
import type { Food } from '../lib/types'
import { FoodRow, int, MacroLine, niceName, ShortList, SOURCE } from './bits'
import { FoodFinder } from './FoodFinder'
import { FoodForm } from './FoodForm'
import { Sheet } from './Sheet'

const mine = (f: Food) => f.source === 'custom' || f.source === 'branded' || f.source === 'off'

export function FoodsPage() {
  const lib = useLibrary()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const hits = useMemo(() => (q.trim() ? lib.index.suggest(q, 40) : null), [lib, q])
  const groups = useMemo(() => {
    const all = lib.index.all()
    const byName = (a: Food, b: Food) => a.name.localeCompare(b.name)
    return [
      ['Favorites', all.filter((f) => f.isFavorite).sort(byName)],
      ['Recent', all.filter((f) => f.lastUsedAt && !f.isFavorite).sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, 25)],
      ['Added by you', all.filter((f) => mine(f) && !f.isFavorite && !f.lastUsedAt).sort(byName)],
    ] as [string, Food[]][]
  }, [lib])
  const food = open === null ? undefined : lib.index.get(open)
  return (
    <>
      <h1 className="font-display text-2xl font-bold">Foods</h1>
      <div className="mt-3 flex gap-2">
        <input type="search" className="field" placeholder={`Search ${int(lib.index.size)} foods`} aria-label="Search foods" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn shrink-0" onClick={() => setAdding(true)}>Add food</button>
      </div>
      <p className="mt-2 text-sm text-soft">Numbers are for the serving shown.</p>
      {hits ? (hits.length ? <ShortList key={q} items={hits} first={8}>{(f) => <FoodRow key={f.id} food={f} onClick={() => setOpen(f.id)} />}</ShortList> : <p className="mt-4 text-soft">No match. Use Add food to look it up online or enter a label.</p>)
        : groups.map(([name, list]) => list.length > 0 && (
          <section key={name} className="mt-5">
            <h2 className="border-b border-rule pb-1 font-display text-lg font-bold">{name}</h2>
            {list.map((f) => <FoodRow key={f.id} food={f} onClick={() => setOpen(f.id)} />)}
          </section>
        ))}
      {!hits && groups.every(([, l]) => !l.length) && <p className="mt-4 text-soft">Foods you log and favorite show up here.</p>}
      {food && <FoodSheet key={food.id} food={food} onClose={() => setOpen(null)} />}
      {adding && <Sheet tall title="Add a food" onClose={() => setAdding(false)}><FoodFinder phrase={q} unit="serving" onPick={(f) => { setAdding(false); setOpen(f.id) }} /></Sheet>}
    </>
  )
}

function FoodSheet({ food, onClose }: { food: Food; onClose: () => void }) {
  const [edit, setEdit] = useState(false)
  return (
    <Sheet title={niceName(food.name)} onClose={onClose}>
      {edit ? <FoodForm start={food} unit={food.portions[0]?.[0] ?? 'serving'} onSave={async (f) => { await saveFood(f); setEdit(false) }} /> : (
        <>
          <p className="flex items-baseline justify-between"><span className="font-display text-2xl font-bold tabular-nums">{int(food.kcal)} kcal</span><MacroLine m={food} /></p>
          <p className="mt-1 text-sm text-soft">Per 100 g, with {int(food.fiber)} g fiber, {int(food.sugar)} g sugar and {int(food.sodium)} mg sodium. Source: {SOURCE[food.source]}.</p>
          {food.portions.length > 0 && (
            <table className="mt-3 w-full text-left"><tbody>
              {food.portions.map(([l, g]) => <tr key={l} className="border-t border-rule"><td className="py-1.5">1 {l}</td><td className="py-1.5 text-right tabular-nums text-soft">{g} g</td><td className="w-24 py-1.5 text-right tabular-nums">{int((food.kcal * g) / 100)} kcal</td></tr>)}
            </tbody></table>
          )}
          <div className="mt-4 grid gap-2">
            <button className="btn btn-main" onClick={() => toggleFavorite(food)}>{food.isFavorite ? 'Remove from favorites' : 'Add to favorites'}</button>
            {mine(food) && <button className="btn" onClick={() => setEdit(true)}>Edit</button>}
            {mine(food) && <button className="btn text-beet" onClick={async () => { if (confirm('Delete this food? Meals already logged keep their numbers.')) { onClose(); await deleteFood(food.id) } }}>Delete food</button>}
          </div>
        </>
      )}
    </Sheet>
  )
}
