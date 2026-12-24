import type { ReactNode } from 'react'

type TooltipProps = {
  label: string
  side?: 'right' | 'left' | 'top' | 'bottom'
  align?: 'center' | 'end' | 'start'
  children: ReactNode
}

export default function Tooltip({
  label,
  side = 'right',
  align = 'center',
  children,
}: TooltipProps) {
  const sideClasses =
    side === 'right'
      ? 'left-full ml-3 top-1/2 -translate-y-1/2'
      : side === 'left'
        ? 'right-full mr-3 top-1/2 -translate-y-1/2'
        : side === 'top'
          ? `bottom-full mb-2 ${
              align === 'end'
                ? 'right-0'
                : align === 'start'
                  ? 'left-0'
                  : 'left-1/2 -translate-x-1/2'
            }`
          : `top-full mt-2 ${
              align === 'end'
                ? 'right-0'
                : align === 'start'
                  ? 'left-0'
                  : 'left-1/2 -translate-x-1/2'
            }`

  return (
    <div className="group relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium opacity-0 shadow-lg transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 ${sideClasses}`}
        style={{
          backgroundColor: 'var(--tooltip-bg)',
          color: 'var(--tooltip-text)',
        }}
      >
        {label}
      </span>
    </div>
  )
}