import { useState } from 'react'
import { daysBetween, formatShortDay } from './day'
import { type ChartPoint, lineSegments, weightScale } from './weight'

const WIDTH = 340
const HEIGHT = 240
const LEFT = 34
const RIGHT = WIDTH - 10
const TOP = 10
const BOTTOM = HEIGHT - 26

export const formatPounds = (pounds: number) => pounds.toFixed(1)

/** Daily weigh-ins as dots, the 7-day average as a line, and the goal as a dashed line. */
export function WeightChart({ points, goal }: { points: ChartPoint[]; goal: number | null }) {
  const [picked, setPicked] = useState<string>()
  const first = points[0]!
  const last = points.at(-1)!
  const span = daysBetween(first.day, last.day)
  const { min, max, ticks } = weightScale(points, goal)
  const x = (day: string) => (span === 0 ? (LEFT + RIGHT) / 2 : LEFT + 6 + (daysBetween(first.day, day) / span) * (RIGHT - LEFT - 12))
  const y = (pounds: number) => BOTTOM - ((pounds - min) / (max - min)) * (BOTTOM - TOP)
  const shown = points.find((p) => p.day === picked) ?? last

  function pick(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const at = ((event.clientX - box.left) / box.width) * WIDTH
    setPicked(points.reduce((a, b) => (Math.abs(x(b.day) - at) < Math.abs(x(a.day) - at) ? b : a)).day)
  }

  return (
    <figure className="chart">
      <p className="readout" aria-live="polite">
        <strong>{formatShortDay(shown.day)}</strong> {formatPounds(shown.pounds)} lb · average{' '}
        {formatPounds(shown.average)} lb
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Chart of your weight. Every weigh-in is listed below."
        onPointerDown={pick}
        onPointerMove={pick}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line className="grid" x1={LEFT} x2={RIGHT} y1={y(tick)} y2={y(tick)} />
            <text x={LEFT - 6} y={y(tick) + 4} textAnchor="end">
              {tick}
            </text>
          </g>
        ))}
        {goal !== null && (
          <>
            <line className="goal" x1={LEFT} x2={RIGHT} y1={y(goal)} y2={y(goal)} />
            <text className="goal-label" x={LEFT + 4} y={y(goal) - 6}>
              Goal {Number(goal.toFixed(1))} lb
            </text>
          </>
        )}
        <line className="cursor" x1={x(shown.day)} x2={x(shown.day)} y1={TOP} y2={BOTTOM} />
        {points.map((p) => (
          <circle key={p.day} className="weigh-in" cx={x(p.day)} cy={y(p.pounds)} r={points.length > 31 ? 2.5 : 4} />
        ))}
        {lineSegments(points).map((segment) => (
          <polyline
            key={segment[0]!.day}
            className="average"
            points={segment.map((p) => `${x(p.day)},${y(p.average)}`).join(' ')}
          />
        ))}
        <circle className="picked" cx={x(shown.day)} cy={y(shown.average)} r={5} />
        <text x={span === 0 ? x(first.day) : LEFT} y={HEIGHT - 6} textAnchor={span === 0 ? 'middle' : 'start'}>
          {formatShortDay(first.day)}
        </text>
        {span > 0 && (
          <text x={RIGHT} y={HEIGHT - 6} textAnchor="end">
            {formatShortDay(last.day)}
          </text>
        )}
      </svg>
      <figcaption>
        <span className="key dot" /> Weigh-in <span className="key line" /> 7-day average
      </figcaption>
    </figure>
  )
}
