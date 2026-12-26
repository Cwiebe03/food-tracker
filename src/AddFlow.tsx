import { useEffect, useMemo, useState } from 'react'
import { CorrectScreen } from './CorrectScreen'
import { deleteFood, getFoods, logFood, saveFood } from './db'
import { diaryDay } from './day'
import { FoodForm } from './FoodForm'
import {
  type CnfItem,
  findSameFood,
  type Food,
  foodName,
  foodPer,
  foodSource,
  type LastAmount,
  loadCnf,
  makeEntry,
  splitSaved,
} from './foods'
import { LogScreen } from './LogScreen'
import { SOURCE_LABEL } from './nutrition'
import { RESULT_LIMIT, searchFoods } from './search'

type Step = { name: 'pick' } | { name: 'type' } | { name: 'log' | 'correct'; food: Food }

interface Props {
  onLogged: () => Promise<void>
  onBack: () => void
}

export function AddFlow({ onLogged, onBack }: Props) {
  const [step, setStep] = useState<Step>({ name: 'pick' })
  const [query, setQuery] = useState('')
  const [saved, setSaved] = useState<Food[]>([])
  const [cnf, setCnf] = useState<CnfItem[]>()
  const [cnfFailed, setCnfFailed] = useState(false)

  function openList() {
    setCnfFailed(false)
    loadCnf().then(setCnf, () => setCnfFailed(true))
  }
  useEffect(() => {
    getFoods().then(setSaved, () => {}) // search still works without them
    openList()
  }, [])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [step])

  const { favourites, recents } = useMemo(() => splitSaved(saved), [saved])
  const results = useMemo(() => searchFoods(query, saved, cnf ?? []), [query, saved, cnf])

  async function log(food: Food, chosen: LastAmount) {
    const loggedAt = Date.now()
    const entry = makeEntry(food, chosen, { id: crypto.randomUUID(), day: diaryDay(), loggedAt })
    await logFood(entry, { ...food, lastUsed: loggedAt, lastAmount: chosen })
    await onLogged()
  }

  async function update(food: Food) {
    await saveFood(food)
    setSaved(await getFoods())
    setStep({ name: 'log', food })
  }

  if (step.name === 'type') {
    return (
      <FoodForm
        onBack={() => setStep({ name: 'pick' })}
        onSave={({ name, basis, per, amount }) => {
          const food = findSameFood(saved, { name, basis, per }) ?? {
            id: `my:${crypto.randomUUID()}`,
            source: 'manual' as const,
            name,
            basis,
            per,
            portions: [],
            favourite: false,
            lastUsed: null,
          }
          return log(food, { amount, portion: null })
        }}
      />
    )
  }
  if (step.name === 'log') {
    const { food } = step
    return (
      <LogScreen
        food={food}
        onLog={(chosen) => log(food, chosen)}
        onFavourite={() => update({ ...food, favourite: !food.favourite })}
        onCorrect={() => setStep({ name: 'correct', food })}
        onBack={() => setStep({ name: 'pick' })}
      />
    )
  }
  if (step.name === 'correct') {
    const { food } = step
    return (
      <CorrectScreen
        food={food}
        onSave={update}
        onDelete={async () => {
          await deleteFood(food.id)
          setSaved(await getFoods())
          setStep({ name: 'pick' })
        }}
        onBack={() => setStep({ name: 'log', food })}
      />
    )
  }

  const list = (foods: Food[]) => (
    <ul className="card entries">
      {foods.map((food) => {
        const { calories } = foodPer(food)
        return (
          <li key={food.id}>
            <button onClick={() => setStep({ name: 'log', food })}>
              <strong>
                {food.favourite && '★ '}
                {foodName(food)}
              </strong>
              <span className="detail block">
                {calories === null ? 'Calories not known' : `${Math.round(calories)} cal`} per{' '}
                {food.basis === 'serving' ? 'serving' : '100 g'} · {SOURCE_LABEL[foodSource(food)]}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )

  const searching = query.trim() !== ''
  return (
    <main>
      <header>
        <h1>Add food</h1>
        <button className="plain" onClick={onBack}>
          Cancel
        </button>
      </header>
      <div className="field">
        <label htmlFor="search">Search foods</label>
        <input
          id="search"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          placeholder="Try chicken breast"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        />
      </div>

      {cnfFailed && (
        <p className="error" role="alert">
          The Health Canada list didn’t load.{' '}
          <button className="plain" onClick={openList}>
            Try again
          </button>
        </p>
      )}

      {searching ? (
        <>
          {results.foods.length > 0 && list(results.foods)}
          {results.foods.length === 0 && (
            <p role="status">
              {cnf || cnfFailed ? 'No match. Try fewer words, or enter it yourself.' : 'Loading foods…'}
            </p>
          )}
          {results.more && <p>Showing the best {RESULT_LIMIT}. Add a word to narrow it down.</p>}
        </>
      ) : (
        <>
          {favourites.length > 0 && <h2>Favourites</h2>}
          {favourites.length > 0 && list(favourites)}
          {recents.length > 0 && <h2>Recent</h2>}
          {recents.length > 0 && list(recents)}
          {saved.length === 0 && <p>Foods you log will show up here, ready to add again.</p>}
        </>
      )}

      <button className="wide secondary" onClick={() => setStep({ name: 'type' })}>
        Enter a food yourself
      </button>
      <p className="note">
        Basic foods: Canadian Nutrient File, Health Canada, 2026. Contains information licensed under
        the Open Government Licence – Canada. This isn’t an official version, and Health Canada
        doesn’t endorse it.
      </p>
    </main>
  )
}
