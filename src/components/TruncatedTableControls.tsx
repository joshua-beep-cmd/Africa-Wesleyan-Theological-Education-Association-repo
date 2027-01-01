import type { RowLimitOption } from '../lib/useTruncatedTable'

export type { RowLimitOption }

export function RowLimitSelect({
  value,
  onChange,
  totalCount,
  label = 'Rows',
}: {
  value: RowLimitOption
  onChange: (next: RowLimitOption) => void
  totalCount: number
  label?: string
}) {
  return (
    <label
      className="print:hidden inline-flex items-center gap-1.5 text-xs"
      style={{ color: 'var(--text-muted)' }}
    >
      <span>{label}:</span>
      <select
        value={String(value)}
        onChange={(e) => {
          const raw = e.target.value
          onChange(raw === 'all' ? 'all' : (Number(raw) as RowLimitOption))
        }}
        className="emis-input py-1 pl-2 pr-6 text-xs"
        style={{ width: 'auto' }}
      >
        <option value="5">5</option>
        <option value="10">10</option>
        <option value="25">25</option>
        <option value="50">50</option>
        <option value="all">All ({totalCount})</option>
      </select>
    </label>
  )
}

export function TruncatedTableFooter({
  shownCount,
  totalCount,
  hiddenCount,
  defaultLimit = 5,
  itemLabel = 'rows',
  onShowAll,
  onCollapse,
}: {
  shownCount: number
  totalCount: number
  hiddenCount: number
  defaultLimit?: number
  itemLabel?: string
  onShowAll: () => void
  onCollapse: () => void
}) {
  if (totalCount <= defaultLimit) return null

  return (
    <div
      className="print:hidden flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-table-head)',
        color: 'var(--text-muted)',
      }}
    >
      <span>
        Showing{' '}
        <strong style={{ color: 'var(--text-primary)' }}>
          {shownCount} of {totalCount}
        </strong>{' '}
        {itemLabel}
        {hiddenCount > 0 ? ` (${hiddenCount} hidden · full list included in PDF/Print)` : ''}
      </span>

      {hiddenCount > 0 ? (
        <button
          type="button"
          onClick={onShowAll}
          className="cursor-pointer font-semibold hover:underline"
          style={{ color: 'var(--accent)' }}
        >
          Show all {totalCount} {itemLabel}
        </button>
      ) : (
        <button
          type="button"
          onClick={onCollapse}
          className="cursor-pointer font-semibold hover:underline"
          style={{ color: 'var(--accent)' }}
        >
          Collapse to top {defaultLimit}
        </button>
      )}
    </div>
  )
}