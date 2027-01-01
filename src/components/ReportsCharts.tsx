import { useId, useMemo, useState } from 'react'
import { shortInstitutionLabel } from '../lib/reportChartUtils'

export type PairedBarItem = {
  id: string
  fullName: string
  shortLabel?: string
  subtitle?: string
  primary: number
  secondary: number
}

export type TrendPoint = {
  year: number
  enrolled: number
  graduates: number
  schools: number
}

export type DonutSegment = {
  label: string
  value: number
  color?: string
}

export type CoverageItem = {
  label: string
  count: number
  total: number
  hint?: string
}

const DEFAULT_SERIES_COLORS = ['var(--accent)', '#0d9488', '#6366f1', '#64748b']

function getNiceCeiling(maxRaw: number): number {
  if (maxRaw <= 0) return 10
  if (maxRaw <= 5) return 5
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxRaw)))
  const normalized = maxRaw / magnitude
  if (normalized <= 1.2) return Math.ceil(1.2 * magnitude)
  if (normalized <= 2) return 2 * magnitude
  if (normalized <= 2.5) return 2.5 * magnitude
  if (normalized <= 5) return 5 * magnitude
  if (normalized <= 7.5) return 7.5 * magnitude
  return 10 * magnitude
}

function roundedTopBarPath(x: number, y: number, w: number, h: number, r = 4): string {
  if (h <= 0 || w <= 0) return ''
  const radius = Math.min(r, h, w / 2)
  return [
    `M ${x} ${y + h}`,
    `L ${x} ${y + radius}`,
    `Q ${x} ${y} ${x + radius} ${y}`,
    `L ${x + w - radius} ${y}`,
    `Q ${x + w} ${y} ${x + w} ${y + radius}`,
    `L ${x + w} ${y + h}`,
    'Z',
  ].join(' ')
}

export function PairedBarChart({
  title,
  subtitle,
  items,
  primaryLabel = 'Enrolled',
  secondaryLabel = 'Graduates',
  primaryColor = 'var(--accent)',
  secondaryColor = '#0d9488',
}: {
  title: string
  subtitle?: string
  items: PairedBarItem[]
  primaryLabel?: string
  secondaryLabel?: string
  primaryColor?: string
  secondaryColor?: string
}) {
  const [limit, setLimit] = useState<'8' | '15' | 'all'>('8')
  const [hovered, setHovered] = useState<PairedBarItem | null>(null)

  const sorted = useMemo(
    () => [...items].sort((a, b) => b.primary + b.secondary - (a.primary + a.secondary)),
    [items]
  )

  const visible = useMemo(() => {
    if (limit === 'all') return sorted
    return sorted.slice(0, Number(limit))
  }, [sorted, limit])

  const maxRaw = useMemo(
    () => Math.max(0, ...visible.map((i) => Math.max(i.primary, i.secondary))),
    [visible]
  )
  const yMax = getNiceCeiling(maxRaw)
  const tickCount = 4
  const ticks = Array.from({ length: tickCount + 1 }, (_, idx) => (yMax / tickCount) * idx)

  const chartHeight = 220
  const padTop = 18
  const padRight = 14
  const padBottom = 38
  const padLeft = 40
  const plotHeight = chartHeight - padTop - padBottom
  const slotWidth = Math.max(54, Math.floor(540 / Math.max(visible.length, 1)))
  const svgWidth = Math.max(540, padLeft + padRight + visible.length * slotWidth)
  const plotWidth = svgWidth - padLeft - padRight

  return (
    <div className="emis-card p-5" style={{ fontFamily: 'inherit' }}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            {title}
          </h4>
          {subtitle && (
            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: primaryColor }}
              />
              {primaryLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: secondaryColor }}
              />
              {secondaryLabel}
            </span>
          </div>

          {items.length > 8 && (
            <select
              aria-label="Chart institution count"
              value={limit}
              onChange={(e) => setLimit(e.target.value as '8' | '15' | 'all')}
              className="emis-input print:hidden py-1 pl-2 pr-6 text-[11px]"
              style={{ width: 'auto' }}
            >
              <option value="8">Top 8</option>
              {items.length > 15 && <option value="15">Top 15</option>}
              <option value="all">All ({items.length})</option>
            </select>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          No data available for the selected filters.
        </p>
      ) : (
        <div className="relative">
          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${chartHeight}`}
              className="block h-auto w-full"
              style={{
                minWidth: visible.length > 10 ? `${visible.length * 56}px` : undefined,
                fontFamily: 'inherit',
              }}
              role="img"
              aria-label={title}
            >
              {ticks.map((tick) => {
                const y = padTop + plotHeight - (tick / yMax) * plotHeight
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={padLeft + plotWidth}
                      y2={y}
                      stroke="var(--border-subtle)"
                      strokeWidth={1}
                      strokeDasharray={tick === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize={10}
                      fill="var(--text-muted)"
                    >
                      {Math.round(tick)}
                    </text>
                  </g>
                )
              })}

              {visible.map((item, idx) => {
                const slotX = padLeft + idx * (plotWidth / visible.length)
                const innerSlot = plotWidth / visible.length
                const barWidth = Math.min(18, Math.max(8, innerSlot * 0.28))
                const gap = 4
                const groupWidth = barWidth * 2 + gap
                const startX = slotX + (innerSlot - groupWidth) / 2

                const h1 = (item.primary / yMax) * plotHeight
                const y1 = padTop + plotHeight - h1
                const h2 = (item.secondary / yMax) * plotHeight
                const y2 = padTop + plotHeight - h2

                const label = item.shortLabel ?? shortInstitutionLabel(item.fullName)
                const isActive = hovered?.id === item.id

                return (
                  <g
                    key={item.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHovered(item)}
                    onMouseLeave={() => setHovered(null)}
                  >
                    <rect
                      x={slotX + 2}
                      y={padTop}
                      width={Math.max(0, innerSlot - 4)}
                      height={plotHeight}
                      rx={6}
                      fill={isActive ? 'var(--bg-card-muted)' : 'transparent'}
                    />
                    {h1 > 0 && (
                      <path
                        d={roundedTopBarPath(startX, y1, barWidth, h1, 4)}
                        fill={primaryColor}
                      />
                    )}
                    {h2 > 0 && (
                      <path
                        d={roundedTopBarPath(startX + barWidth + gap, y2, barWidth, h2, 4)}
                        fill={secondaryColor}
                      />
                    )}
                    <text
                      x={slotX + innerSlot / 2}
                      y={padTop + plotHeight + 16}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={isActive ? 700 : 600}
                      fill={isActive ? 'var(--text-primary)' : 'var(--text-muted)'}
                    >
                      {label}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>

          <div
            className="mt-2 min-h-5 text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {hovered ? (
              <span>
                <strong style={{ color: 'var(--text-primary)' }}>{hovered.fullName}</strong>
                {hovered.subtitle ? ` · ${hovered.subtitle}` : ''} — {primaryLabel}:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {hovered.primary.toLocaleString()}
                </strong>
                , {secondaryLabel}:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {hovered.secondary.toLocaleString()}
                </strong>
              </span>
            ) : (
              <span>
                Hover a bar group for full institution name and counts
                {items.length > visible.length
                  ? ` · Showing top ${visible.length} of ${items.length}`
                  : ''}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function YearlyTrendChart({
  title,
  subtitle,
  data,
  enrolledLabel = 'Enrolled',
  graduatesLabel = 'Graduates',
}: {
  title: string
  subtitle?: string
  data: TrendPoint[]
  enrolledLabel?: string
  graduatesLabel?: string
}) {
  const gradId = useId().replace(/:/g, '')
  const enrolledGradId = `${gradId}-enrolled`
  const gradsGradId = `${gradId}-grads`
  const [hovered, setHovered] = useState<TrendPoint | null>(null)

  const sorted = useMemo(() => [...data].sort((a, b) => a.year - b.year), [data])
  const hasMixedReporting = useMemo(
    () => new Set(sorted.map((d) => d.schools)).size > 1,
    [sorted]
  )

  if (sorted.length === 0) {
    return (
      <div className="emis-card p-5" style={{ fontFamily: 'inherit' }}>
        <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
          {title}
        </h4>
        <p className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          No annual records available for the selected filters.
        </p>
      </div>
    )
  }

  // Fallback for a single filtered academic year (avoids broken 1-dot area chart)
  if (sorted.length === 1) {
    const pt = sorted[0]
    const maxVal = Math.max(1, pt.enrolled, pt.graduates)
    return (
      <div className="emis-card p-5" style={{ fontFamily: 'inherit' }}>
        <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
          {title}
        </h4>
        <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Single recorded year: {pt.year} ({pt.schools}{' '}
          {pt.schools === 1 ? 'school' : 'schools'} reporting)
        </p>
        <div className="mt-5 space-y-3">
          {[
            { label: enrolledLabel, val: pt.enrolled, color: 'var(--accent)' },
            { label: graduatesLabel, val: pt.graduates, color: '#0d9488' },
          ].map((row) => (
            <div key={row.label} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {row.label}
                </span>
                <span className="tabular-nums font-bold" style={{ color: 'var(--text-primary)' }}>
                  {row.val.toLocaleString()}
                </span>
              </div>
              <div
                className="h-3 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-card-muted)' }}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.round((row.val / maxVal) * 100)}%`,
                    backgroundColor: row.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  const maxRaw = Math.max(0, ...sorted.map((d) => Math.max(d.enrolled, d.graduates)))
  const yMax = getNiceCeiling(maxRaw)
  const ticks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax]

  const width = 520
  const height = 220
  const padTop = 18
  const padRight = 24
  const padBottom = 46
  const padLeft = 42
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom

  const xFor = (idx: number) => padLeft + (idx / (sorted.length - 1)) * plotW
  const yFor = (val: number) => padTop + plotH - (val / yMax) * plotH
  const baseline = padTop + plotH

  const enrolledLine = sorted
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i)} ${yFor(d.enrolled)}`)
    .join(' ')
  const enrolledArea = `${enrolledLine} L ${xFor(sorted.length - 1)} ${baseline} L ${xFor(0)} ${baseline} Z`

  const gradsLine = sorted
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i)} ${yFor(d.graduates)}`)
    .join(' ')
  const gradsArea = `${gradsLine} L ${xFor(sorted.length - 1)} ${baseline} L ${xFor(0)} ${baseline} Z`

  return (
    <div className="emis-card p-5" style={{ fontFamily: 'inherit' }}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            {title}
          </h4>
          {subtitle && (
            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            {enrolledLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#0d9488' }} />
            {graduatesLabel}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full"
        style={{ fontFamily: 'inherit' }}
        role="img"
        aria-label={title}
      >
        <defs>
          <linearGradient id={enrolledGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
          </linearGradient>
          <linearGradient id={gradsGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0d9488" stopOpacity={0.22} />
            <stop offset="100%" stopColor="#0d9488" stopOpacity={0.02} />
          </linearGradient>
        </defs>

        {ticks.map((tick) => {
          const y = yFor(tick)
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={padLeft + plotW}
                y2={y}
                stroke="var(--border-subtle)"
                strokeWidth={1}
                strokeDasharray={tick === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize={10}
                fill="var(--text-muted)"
              >
                {Math.round(tick)}
              </text>
            </g>
          )
        })}

        <path d={enrolledArea} fill={`url(#${enrolledGradId})`} />
        <path d={gradsArea} fill={`url(#${gradsGradId})`} />

        <path
          d={enrolledLine}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeDasharray={hasMixedReporting ? '5 4' : undefined}
        />
        <path
          d={gradsLine}
          fill="none"
          stroke="#0d9488"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeDasharray={hasMixedReporting ? '5 4' : undefined}
        />

        {sorted.map((pt, i) => {
          const cx = xFor(i)
          const isActive = hovered?.year === pt.year
          return (
            <g
              key={pt.year}
              className="cursor-pointer"
              onMouseEnter={() => setHovered(pt)}
              onMouseLeave={() => setHovered(null)}
            >
              <rect
                x={cx - 24}
                y={padTop}
                width={48}
                height={plotH}
                fill="transparent"
              />
              {isActive && (
                <line
                  x1={cx}
                  y1={padTop}
                  x2={cx}
                  y2={baseline}
                  stroke="var(--border-subtle)"
                  strokeWidth={1.5}
                />
              )}
              <circle
                cx={cx}
                cy={yFor(pt.enrolled)}
                r={isActive ? 5.5 : 4}
                fill="var(--accent)"
                stroke="var(--bg-card)"
                strokeWidth={2}
              />
              <circle
                cx={cx}
                cy={yFor(pt.graduates)}
                r={isActive ? 5.5 : 4}
                fill="#0d9488"
                stroke="var(--bg-card)"
                strokeWidth={2}
              />
              <text
                x={cx}
                y={baseline + 17}
                textAnchor="middle"
                fontSize={10.5}
                fontWeight={isActive ? 700 : 600}
                fill={isActive ? 'var(--text-primary)' : 'var(--text-muted)'}
              >
                {pt.year}
              </text>
              <text
                x={cx}
                y={baseline + 30}
                textAnchor="middle"
                fontSize={9}
                fill="var(--text-muted)"
              >
                n={pt.schools}
              </text>
            </g>
          )
        })}
      </svg>

      <div className="mt-2 min-h-5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
        {hovered ? (
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>{hovered.year}</strong> (
            {hovered.schools} {hovered.schools === 1 ? 'school' : 'schools'} reporting) —{' '}
            {enrolledLabel}:{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {hovered.enrolled.toLocaleString()}
            </strong>
            , {graduatesLabel}:{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {hovered.graduates.toLocaleString()}
            </strong>
          </span>
        ) : hasMixedReporting ? (
          <span>
            Dashed line: reporting count varies by year (<code>n=</code> schools under each year).
            Lower totals in newer years reflect fewer submissions, not necessarily decline.
          </span>
        ) : (
          <span>Hover any year marker for exact counts.</span>
        )}
      </div>
    </div>
  )
}

export function DonutStatCard({
  title,
  segments,
  centerValue,
  centerLabel,
  emptyLabel = 'No records yet',
}: {
  title: string
  segments: DonutSegment[]
  centerValue?: string
  centerLabel?: string
  emptyLabel?: string
}) {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0)
  const size = 128
  const strokeWidth = 18
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const cx = size / 2
  const cy = size / 2

  const arcSegments = segments
    .filter((s) => s.value > 0)
    .map((seg, i) => {
      const ratio = total > 0 ? seg.value / total : 0
      return {
        label: seg.label,
        value: seg.value,
        pct: Math.round(ratio * 100),
        color: seg.color ?? DEFAULT_SERIES_COLORS[i % DEFAULT_SERIES_COLORS.length],
        dash: ratio * circumference,
      }
    })

  const arcs = arcSegments.map((item, idx) => ({
    ...item,
    offset:
      idx === 0
        ? 0
        : -arcSegments.slice(0, idx).reduce((sum, prev) => sum + prev.dash, 0),
  }))

  const displayCenterValue = centerValue ?? total.toLocaleString()
  const displayCenterLabel = centerLabel ?? (total === 0 ? 'None' : 'Total')

  return (
    <div className="emis-card p-5" style={{ fontFamily: 'inherit' }}>
      <h4 className="mb-4 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h4>

      <div className="flex flex-wrap items-center gap-5">
        <div className="relative shrink-0" style={{ width: size, height: size }}>
          <svg
            viewBox={`0 0 ${size} ${size}`}
            className="h-full w-full"
            style={{ fontFamily: 'inherit' }}
            role="img"
            aria-label={title}
          >
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="var(--bg-card-muted)"
              strokeWidth={strokeWidth}
            />
            {total > 0 && (
              <g transform={`rotate(-90 ${cx} ${cy})`}>
                {arcs.map((arc) => (
                  <circle
                    key={arc.label}
                    cx={cx}
                    cy={cy}
                    r={radius}
                    fill="none"
                    stroke={arc.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${arc.dash} ${Math.max(0, circumference - arc.dash)}`}
                    strokeDashoffset={arc.offset}
                    strokeLinecap="butt"
                  />
                ))}
              </g>
            )}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span
              className="tabular-nums text-lg font-bold leading-none"
              style={{ color: 'var(--text-primary)' }}
            >
              {displayCenterValue}
            </span>
            <span
              className="mt-1 text-[10px] font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              {displayCenterLabel}
            </span>
          </div>
        </div>

        <div className="min-w-30 flex-1 space-y-2">
          {total === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {emptyLabel}
            </p>
          ) : (
            segments.map((seg, i) => {
              const pct = total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0
              const color = seg.color ?? DEFAULT_SERIES_COLORS[i % DEFAULT_SERIES_COLORS.length]
              return (
                <div key={seg.label} className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                      {seg.label}
                    </span>
                  </span>
                  <span
                    className="tabular-nums shrink-0 font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {seg.value.toLocaleString()}{' '}
                    <span style={{ color: 'var(--text-muted)' }}>({pct}%)</span>
                  </span>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

export function HorizontalCoverageChart({
  title,
  subtitle,
  items,
}: {
  title: string
  subtitle?: string
  items: CoverageItem[]
}) {
  return (
    <div className="emis-card p-5" style={{ fontFamily: 'inherit' }}>
      <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h4>
      {subtitle && (
        <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {subtitle}
        </p>
      )}

      <div className="mt-4 space-y-3">
        {items.map((item) => {
          const pct = item.total > 0 ? Math.round((item.count / item.total) * 100) : 0
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {item.label}
                </span>
                <span className="tabular-nums shrink-0" style={{ color: 'var(--text-muted)' }}>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {item.count}/{item.total}
                  </strong>{' '}
                  ({pct}%)
                </span>
              </div>
              <div
                className="h-2.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-card-muted)' }}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: pct >= 75 ? '#0d9488' : 'var(--accent)',
                  }}
                />
              </div>
              {item.hint && (
                <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {item.hint}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}