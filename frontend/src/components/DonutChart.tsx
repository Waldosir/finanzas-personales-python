import { useState, type ReactNode } from 'react'
import { formatMoney } from '../utils/format'

export interface DonutSlice {
  id: string | number
  label: string
  value: number
}

interface DonutChartProps {
  title: string
  subtitle: string
  slices: DonutSlice[]
  emptyMessage: string
  palette?: string[]
  centerLabel?: string
  headerAction?: ReactNode
}

const DEFAULT_PALETTE = [
  '#10b981', // emerald-500
  '#3b82f6', // blue-500
  '#8b5cf6', // violet-500
  '#f59e0b', // amber-500
  '#06b6d4', // cyan-500
  '#ec4899', // pink-500
  '#14b8a6', // teal-500
  '#f97316', // orange-500
]

interface DonutSegment extends DonutSlice {
  percent: number
  dashLength: number
  dashOffset: number
  color: string
}

function buildSegments(
  validSlices: DonutSlice[],
  total: number,
  circumference: number,
  palette: string[],
): DonutSegment[] {
  const result: DonutSegment[] = []
  let accumulatedPercent = 0

  for (let index = 0; index < validSlices.length; index++) {
    const slice = validSlices[index]
    const percent = total > 0 ? slice.value / total : 0
    result.push({
      ...slice,
      percent,
      dashLength: percent * circumference,
      dashOffset: -accumulatedPercent * circumference,
      color: palette[index % palette.length],
    })
    accumulatedPercent += percent
  }

  return result
}

export function DonutChart({
  title,
  subtitle,
  slices,
  emptyMessage,
  palette = DEFAULT_PALETTE,
  centerLabel = 'Total',
  headerAction,
}: DonutChartProps) {
  const [hoveredId, setHoveredId] = useState<string | number | null>(null)

  const validSlices = slices.filter((slice) => slice.value > 0)
  const total = validSlices.reduce((acc, slice) => acc + slice.value, 0)

  const size = 200
  const strokeWidth = 28
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius

  const activeSlice =
    hoveredId !== null
      ? validSlices.find((slice) => slice.id === hoveredId) ?? null
      : null

  const segments = buildSegments(validSlices, total, circumference, palette)

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>
        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>

      {segments.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <div className="flex h-36 w-36 items-center justify-center rounded-full border-[18px] border-slate-100 dark:border-slate-800">
            <span className="text-sm font-semibold text-slate-400 dark:text-slate-500">
              {formatMoney(0)}
            </span>
          </div>
          <p className="mt-4 max-w-xs text-sm text-slate-500 dark:text-slate-400">
            {emptyMessage}
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center gap-6 sm:flex-row sm:items-center">
          {/* Dona SVG */}
          <div className="relative h-50 w-50 shrink-0">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="h-full w-full -rotate-90"
              role="img"
              aria-label={title}
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                strokeWidth={strokeWidth}
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              {segments.map((segment) => {
                const isHovered = hoveredId === segment.id
                const isDimmed = hoveredId !== null && !isHovered

                return (
                  <circle
                    key={segment.id}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={segment.color}
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${segment.dashLength} ${circumference}`}
                    strokeDashoffset={segment.dashOffset}
                    onMouseEnter={() => setHoveredId(segment.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className="cursor-pointer transition-all duration-200"
                    style={{ opacity: isDimmed ? 0.45 : 1 }}
                  />
                )
              })}
            </svg>

            {/* Lectura central */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <span className="max-w-full truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {activeSlice ? activeSlice.label : centerLabel}
              </span>
              <span className="mt-0.5 text-base font-bold tracking-tight">
                {formatMoney(activeSlice ? activeSlice.value : total)}
              </span>
              {activeSlice && (
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {((activeSlice.value / total) * 100).toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          {/* Leyenda interactiva */}
          <ul className="w-full flex-1 space-y-2">
            {segments.map((segment) => {
              const isHovered = hoveredId === segment.id
              return (
                <li
                  key={segment.id}
                  onMouseEnter={() => setHoveredId(segment.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className={[
                    'flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-sm transition-colors',
                    isHovered
                      ? 'bg-slate-100 dark:bg-slate-800'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60',
                  ].join(' ')}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: segment.color }}
                    />
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                      {segment.label}
                    </span>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatMoney(segment.value)}
                    </span>
                    <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                      {(segment.percent * 100).toFixed(1)}%
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
