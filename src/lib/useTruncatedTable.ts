import { useEffect, useMemo, useState } from 'react'

export type RowLimitOption = 5 | 10 | 25 | 50 | 'all'

export function useIsPrinting(): boolean {
  const [isPrinting, setIsPrinting] = useState(false)

  useEffect(() => {
    const enter = () => setIsPrinting(true)
    const exit = () => setIsPrinting(false)
    window.addEventListener('beforeprint', enter)
    window.addEventListener('afterprint', exit)
    return () => {
      window.removeEventListener('beforeprint', enter)
      window.removeEventListener('afterprint', exit)
    }
  }, [])

  return isPrinting
}

export function useTableTruncation<T>(
  items: T[],
  defaultLimit: RowLimitOption = 5,
  forceExpand = false
) {
  const [limit, setLimit] = useState<RowLimitOption>(defaultLimit)

  const visibleItems = useMemo(() => {
    if (forceExpand || limit === 'all') return items
    return items.slice(0, limit)
  }, [items, limit, forceExpand])

  const totalCount = items.length
  const hiddenCount = Math.max(0, totalCount - visibleItems.length)
  const isTruncated = hiddenCount > 0

  return {
    limit,
    setLimit,
    visibleItems,
    totalCount,
    hiddenCount,
    isTruncated,
    showAll: () => setLimit('all'),
    collapse: () => setLimit(defaultLimit),
  }
}