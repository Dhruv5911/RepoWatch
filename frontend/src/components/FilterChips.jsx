import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * Horizontal scrollable pill filter chip strip with automatic edge scroll arrows.
 */
export default function FilterChips({ chips = [], active, onChange, leadingAction, className = '' }) {
  const scrollerRef = useRef(null)
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(false)

  const syncArrows = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    setCanLeft(el.scrollLeft > 4)
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [])

  useEffect(() => {
    syncArrows()
    const el = scrollerRef.current
    if (!el) return
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncArrows) : null
    ro?.observe(el)
    window.addEventListener('resize', syncArrows)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', syncArrows)
    }
  }, [chips, syncArrows])

  const scrollBy = (delta) => {
    scrollerRef.current?.scrollBy({ left: delta, behavior: 'smooth' })
  }

  return (
    <div className={`relative flex items-center ${className}`}>
      {canLeft && (
        <div className="pointer-events-none absolute left-0 inset-y-0 z-10 flex items-center pr-6 bg-gradient-to-r from-[#020202] via-[#020202]/90 to-transparent">
          <button
            type="button"
            onClick={() => scrollBy(-220)}
            aria-label="Scroll filters left"
            className="pointer-events-auto grid place-items-center size-8 rounded-full bg-[#121216] border border-white/10 text-fg-2 hover:text-white hover:bg-[#1E1E24] transition-colors"
          >
            <ChevronLeft size={16} />
          </button>
        </div>
      )}

      <div
        ref={scrollerRef}
        onScroll={syncArrows}
        className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 w-full"
        role="tablist"
        aria-label="Filter categories"
      >
        {leadingAction && <div className="shrink-0">{leadingAction}</div>}
        {chips.map((chip) => {
          const isActive = chip.id === active
          return (
            <button
              key={chip.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange?.(chip.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg border text-[13px] whitespace-nowrap transition-colors duration-150 ${
                isActive
                  ? 'bg-white text-[#0A0A0C] border-white font-medium'
                  : 'bg-white/[0.08] hover:bg-white/[0.14] text-fg-2 hover:text-white border-transparent'
              }`}
            >
              <span>{chip.label}</span>
              {chip.count !== undefined && chip.count !== null && (
                <span
                  className={`tabular-nums text-[11px] ${
                    isActive ? 'text-[#0A0A0C]/65' : 'text-fg-3'
                  }`}
                >
                  {chip.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {canRight && (
        <div className="pointer-events-none absolute right-0 inset-y-0 z-10 flex items-center pl-6 bg-gradient-to-l from-[#020202] via-[#020202]/90 to-transparent">
          <button
            type="button"
            onClick={() => scrollBy(220)}
            aria-label="Scroll filters right"
            className="pointer-events-auto grid place-items-center size-8 rounded-full bg-[#121216] border border-white/10 text-fg-2 hover:text-white hover:bg-[#1E1E24] transition-colors"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  )
}
