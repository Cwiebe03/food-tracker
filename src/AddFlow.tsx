import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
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
import { labelFood } from './label'
import { LogScreen } from './LogScreen'
import { BASIS_LABEL, SOURCE_LABEL } from './nutrition'
import { getPackagedFood, NotFoundError, OffError, type PackagedHit, searchPackaged } from './off'
import { RESULT_LIMIT, searchFoods } from './search'

/** Loaded only when it's opened, because the scanner is large. */
const ScanScreen = lazy(() => import('./ScanScreen'))
const LabelScreen = lazy(() => import('./LabelScreen'))

/** Keeps the packaged food button within reach. */
const FIRST_RESULTS = 8

type Step =
  | { name: 'pick' | 'scan' }
  | { name: 'type' | 'label'; code?: string }
  | { name: 'scanned'; code: string; missing?: boolean; problem?: string }
  | { name: 'log' | 'correct'; food: Food }

interface Props {
  /** The earlier day being filled in, or nothing for today. */
  pastDay?: string
  onLogged: () => Promise<void>
  onBack: () => void
}

export function AddFlow({ pastDay, onLogged, onBack }: Props) {
  const [step, setStep] = useState<Step>({ name: 'pick' })
  const lookup = useRef(0)
  const [query, setQuery] = useState('')
  const [saved, setSaved] = useState<Food[]>([])
  const [cnf, setCnf] = useState<CnfItem[]>()
  const [showAll, setShowAll] = useState(false)
  const [cnfFailed, setCnfFailed] = useState(false)
  const [packaged, setPackaged] = useState<{ query: string; everywhere: boolean; hits: PackagedHit[] }>()
  const [waiting, setWaiting] = useState(false)
  const [problem, setProblem] = useState<string>()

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

  /** Runs one request at a time, and turns failures into a message. */
  async function online(action: () => Promise<void>) {
    setWaiting(true)
    setProblem(undefined)
    try {
      await action()
    } catch (error) {
      setProblem(error instanceof OffError ? error.message : 'Something went wrong. Please try again.')
    }
    setWaiting(false)
  }

  const findPackaged = (everywhere: boolean) =>
    online(async () => {
      const words = query.trim()
      const hits = await searchPackaged(words, everywhere)
      setPackaged({ query: words, everywhere, hits })
    })

  const openPackaged = (code: string) => {
    const own = saved.find((food) => food.id === `off:${code}`)
    if (own) setStep({ name: 'log', food: own })
    else void online(async () => setStep({ name: 'log', food: await getPackagedFood(code) }))
  }

  /** Finds a scanned product: on this phone first, then on Open Food Facts. */
  async function lookUp(code: string) {
    const own = saved.find((food) => food.id === `off:${code}` || food.id === `my:${code}`)
    if (own) return setStep({ name: 'log', food: own })
    const ticket = ++lookup.current
    let next: Step
    setStep({ name: 'scanned', code })
    try {
      next = { name: 'log', food: await getPackagedFood(code) }
    } catch (error) {
      const problem = error instanceof OffError ? error.message : 'Something went wrong. Please try again.'
      next = { name: 'scanned', code, problem, missing: error instanceof NotFoundError }
    }
    if (ticket === lookup.current) setStep(next) // unless they tapped Cancel meanwhile
  }

  async function log(food: Food, chosen: LastAmount) {
    const loggedAt = Date.now()
    const entry = makeEntry(food, chosen, { id: crypto.randomUUID(), day: pastDay ?? diaryDay(), loggedAt })
    await logFood(entry, { ...food, lastUsed: loggedAt, lastAmount: chosen })
    await onLogged()
  }

  async function update(food: Food, before: Food) {
    await saveFood(food, before)
    setSaved(await getFoods())
    setStep({ name: 'log', food })
  }

  if (step.name === 'scan') {
    const back = () => setStep({ name: 'pick' })
    return (
      <Suspense fallback={<main aria-busy="true" />}>
        <ScanScreen onCode={(code) => void lookUp(code)} onBack={back} />
      </Suspense>
    )
  }
  if (step.name === 'scanned') {
    const { code, problem, missing } = step
    return (
      <main>
        <header>
          <h1>Barcode {code}</h1>
          <button
            className="plain"
            onClick={() => {
              lookup.current++
              setStep({ name: 'pick' })
            }}
          >
            Cancel
          </button>
        </header>
        <p role="status">{problem ?? 'Asking Open Food Facts…'}</p>
        {problem && (
          <div className="stack">
            {missing && <p>Add it once from the label, and the app will know it next time you scan it.</p>}
            {!missing && <button onClick={() => void lookUp(code)}>Try again</button>}
            <button className={missing ? '' : 'secondary'} onClick={() => setStep({ name: 'label', code })}>
              Photograph the label
            </button>
            <button className="secondary" onClick={() => setStep({ name: 'type', code })}>
              Enter it from the label
            </button>
            <button className="secondary" onClick={() => setStep({ name: 'scan' })}>
              Scan again
            </button>
          </div>
        )}
      </main>
    )
  }
  if (step.name === 'label') {
    const { code } = step
    return (
      <Suspense fallback={<main aria-busy="true" />}>
        <LabelScreen
          pastDay={pastDay}
          onType={() => setStep({ name: 'type', code })}
          onBack={() => setStep({ name: 'pick' })}
          onSave={({ name, serving, per, chosen }) => {
            const fresh = labelFood(`my:${code ?? crypto.randomUUID()}`, name, serving, per)
            const same = code ? undefined : findSameFood(saved, fresh)
            // An older copy without the serving size would lose it, so keep the new one's.
            return log(same ? { ...same, portions: fresh.portions } : fresh, chosen)
          }}
        />
      </Suspense>
    )
  }
  if (step.name === 'type') {
    const { code } = step
    return (
      <FoodForm
        pastDay={pastDay}
        onBack={() => setStep({ name: 'pick' })}
        onSave={({ name, basis, per, amount }) => {
          // A scanned product keeps its barcode as its id, so the next scan finds it.
          const same = code ? undefined : findSameFood(saved, { name, basis, per })
          const food = same ?? {
            id: `my:${code ?? crypto.randomUUID()}`,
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
        pastDay={pastDay}
        food={food}
        onLog={(chosen) => log(food, chosen)}
        onFavourite={() => update({ ...food, favourite: !food.favourite }, food)}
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
        onSave={(next) => update(next, food)}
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
                {food.basis === 'serving' ? 'serving' : BASIS_LABEL[food.basis]} · {SOURCE_LABEL[foodSource(food)]}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )

  const searching = query.trim() !== ''
  const shown = packaged?.query === query.trim() ? packaged : undefined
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
          onChange={(event) => {
            setQuery(event.target.value)
            setProblem(undefined)
            setShowAll(false)
          }}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        />
      </div>
      <button className="wide secondary" onClick={() => setStep({ name: 'scan' })}>
        Scan a barcode
      </button>
      <button className="wide secondary" onClick={() => setStep({ name: 'label' })}>
        Photograph a nutrition label
      </button>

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
          {results.foods.length > 0 && list(showAll ? results.foods : results.foods.slice(0, FIRST_RESULTS))}
          {!showAll && results.foods.length > FIRST_RESULTS && (
            <button className="plain start" onClick={() => setShowAll(true)}>
              Show more basic foods
            </button>
          )}
          {results.foods.length === 0 && (
            <p role="status">
              {cnf || cnfFailed ? 'No match in your foods or basic foods.' : 'Loading foods…'}
            </p>
          )}
          {showAll && results.more && <p>Showing the best {RESULT_LIMIT}. Add a word to narrow it down.</p>}

          <h2>Packaged foods</h2>
          <p role="status">
            {waiting
              ? 'Asking Open Food Facts…'
              : (problem ??
                (!shown
                  ? 'Search brand-name products. This needs a connection.'
                  : shown.hits.length === 0
                    ? shown.everywhere
                      ? 'No match. Try fewer words, or enter it yourself from the label.'
                      : 'No match among products sold in Canada.'
                    : shown.everywhere
                      ? 'Showing products from all countries.'
                      : 'Showing products sold in Canada.'))}
          </p>
          {shown && shown.hits.length > 0 && (
            <ul className="card entries">
              {shown.hits.map((hit) => (
                <li key={hit.code}>
                  <button disabled={waiting} onClick={() => openPackaged(hit.code)}>
                    <strong>{hit.name}</strong>
                    <span className="detail block">
                      {hit.calories === null
                        ? 'No calories listed'
                        : `About ${Math.round(hit.calories)} cal per 100 g or ml`}{' '}
                      {hit.size && `· ${hit.size} `}· Open Food Facts
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!shown?.everywhere && (
            <button className="wide secondary" disabled={waiting} onClick={() => void findPackaged(shown !== undefined)}>
              {shown ? 'Search all countries' : 'Search packaged foods'}
            </button>
          )}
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
      <p className="note">
        Packaged foods: ©{' '}
        <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">
          Open Food Facts
        </a>{' '}
        contributors, available under the{' '}
        <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
          Open Database License
        </a>
        . Volunteers enter these, so check the label.
      </p>
    </main>
  )
}
