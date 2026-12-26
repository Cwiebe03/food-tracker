import { type CheckIn, type CheckInRecord, FAST_POUNDS, MIN_CALORIES, MIN_WEIGH_INS, SLOW_POUNDS } from './checkIn'
import { formatDay } from './day'
import type { Targets } from './nutrition'
import { useSaving } from './useSaving'

const whole = (n: number) => Math.round(n).toLocaleString('en-CA')

/** One decimal, or two when rounding would land exactly on a limit and look wrong. */
function pounds(lost: number): string {
  const size = Math.abs(lost)
  const short = Number(size.toFixed(1))
  return short !== size && (short === SLOW_POUNDS || short === FAST_POUNDS) ? size.toFixed(2) : size.toFixed(1)
}

function change(lost: number): string {
  if (lost === 0) return 'Your weight held steady last week.'
  return `You ${lost > 0 ? 'lost' : 'gained'} ${pounds(lost)} lb last week.`
}

interface Props {
  result: CheckIn
  record: CheckInRecord
  targets: Targets
  /** Gets the new targets only when the owner says yes. */
  onAnswer: (week: string, accepted?: Targets) => Promise<void>
  /** On the Today screen the card goes away once answered, so it always needs a button. */
  dismissable?: boolean
}

export function CheckInCard({ result, record, targets, onAnswer, dismissable }: Props) {
  const { busy, failed, run } = useSaving()
  if (result.status === 'none') return null

  let body
  if (result.status === 'starting') {
    body = (
      <p>
        Your first check-in can be on {formatDay(result.readyOn)}. Weigh in at least {MIN_WEIGH_INS} times a week,
        Monday to Sunday.
      </p>
    )
  } else if (result.status === 'too few') {
    body = (
      <p>
        No comparison this week. It needs at least {MIN_WEIGH_INS} weigh-ins in each week. Last week had{' '}
        {result.lastWeek}, and the week before had {result.weekBefore}.
      </p>
    )
  } else {
    const { week, lost, before, after, advice } = result
    const answer = (accepted?: Targets) => void run(() => onAnswer(week, accepted))
    const alreadyAccepted = record.answer?.week === week && record.answer.accepted
    const suggestion = !alreadyAccepted && (advice.kind === 'less' || advice.kind === 'more') ? advice : undefined
    body = (
      <>
        <p>
          <strong>{change(lost)}</strong> Weekly average: {before.toFixed(1)} lb, then {after.toFixed(1)} lb.
        </p>
        {alreadyAccepted && <p>You said yes to this week’s change. You can adjust your targets in Settings.</p>}
        {!alreadyAccepted && advice.kind === 'steady' && <p>That’s on track. Your targets stay the same.</p>}
        {!alreadyAccepted && advice.kind === 'one slow week' && (
          <p>One slow week is normal, so nothing changes. After two in a row, the app may suggest eating a little less.</p>
        )}
        {!alreadyAccepted && advice.kind === 'at goal' && <p>You’re at or below your goal, so there’s no need to eat less.</p>}
        {!alreadyAccepted && advice.kind === 'at minimum' && (
          <p>That’s two slow weeks, but the app never suggests going below {whole(MIN_CALORIES)} calories.</p>
        )}
        {!alreadyAccepted && advice.kind === 'too soon' && (
          <p>That’s two slow weeks, but your calorie target changed less than two weeks ago. Give it more time.</p>
        )}
        {suggestion && (
          <>
            <p>
              {suggestion.kind === 'less'
                ? `That’s two weeks in a row under ${SLOW_POUNDS} lb.`
                : `That’s faster than ${FAST_POUNDS} lb a week.`}{' '}
              Eat {whole(Math.abs(suggestion.targets.calories - targets.calories))}{' '}
              {suggestion.kind === 'less' ? 'fewer' : 'more'} calories a day?
            </p>
            <p>
              Calories: {whole(targets.calories)} → <strong>{whole(suggestion.targets.calories)}</strong>
              <br />
              Carbs: {whole(targets.carbs)} g → <strong>{whole(suggestion.targets.carbs)} g</strong>
              <br />
              Protein and fat stay the same.
            </p>
          </>
        )}
        {failed && (
          <p className="error" role="alert">
            That didn’t save. Please try again.
          </p>
        )}
        {suggestion ? (
          <div className="choices">
            <button disabled={busy} onClick={() => answer(suggestion.targets)}>
              Change to {whole(suggestion.targets.calories)}
            </button>
            {dismissable && (
              <button className="secondary" disabled={busy} onClick={() => answer()}>
                Keep {whole(targets.calories)}
              </button>
            )}
          </div>
        ) : (
          dismissable && (
            <button className="wide secondary" disabled={busy} onClick={() => answer()}>
              OK
            </button>
          )
        )}
      </>
    )
  }
  return (
    <section className="card check-in">
      <h2>Weekly check-in</h2>
      {body}
    </section>
  )
}
