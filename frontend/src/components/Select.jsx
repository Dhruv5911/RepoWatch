import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

/**
 * Custom animated dark dropdown matching the RepoWatch #020202 / #101012 / #F5BB6C aesthetic.
 * Replaces native OS <select> menus with keyboard navigation and smooth spring pop-in.
 */
export default function Select({
  value,
  onChange,
  options = [],
  placeholder = 'Select…',
  className = '',
  buttonClassName = '',
  id,
  ariaLabel,
  disabled = false,
}) {
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(-1)
  const [alignRight, setAlignRight] = useState(false)
  const wrapRef = useRef(null)

  const normValue = value === null || value === undefined ? '' : String(value)
  const items = useMemo(
    () => options.map((opt) => ({ ...opt, key: String(opt.value) })),
    [options],
  )
  const selectedIndex = items.findIndex((o) => o.key === normValue)
  const selected = selectedIndex >= 0 ? items[selectedIndex] : null

  useEffect(() => {
    if (!open) return
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const onEsc = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onEsc)
    }
  }, [open])

  const openMenu = () => {
    if (disabled) return
    if (wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect()
      setAlignRight(rect.left + 260 > window.innerWidth)
    }
    setHighlighted(selectedIndex >= 0 ? selectedIndex : 0)
    setOpen(true)
  }

  const pick = (item) => {
    onChange?.(item.value)
    setOpen(false)
  }

  const onKeyDown = (e) => {
    if (disabled) return
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openMenu()
      }
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlighted((i) => (items.length ? (i + 1) % items.length : -1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlighted((i) => (items.length ? (i - 1 + items.length) % items.length : -1))
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (highlighted >= 0 && items[highlighted]) pick(items[highlighted])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKeyDown}
        className={`w-full h-9 px-3 rounded-xl bg-[#0A0A0C] border border-white/10 hover:border-white/20 text-[13px] text-fg flex items-center justify-between gap-2 transition-[border-color,background-color,transform] duration-150 active:scale-[0.99] focus:outline-none focus:border-accent/70 disabled:opacity-50 ${buttonClassName}`}
      >
        <span className={`truncate ${selected ? 'text-fg' : 'text-fg-3'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={14}
          strokeWidth={1.75}
          className={`shrink-0 text-fg-3 transition-transform duration-200 ${open ? 'rotate-180 text-accent' : ''}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute ${alignRight ? 'right-0' : 'left-0'} mt-1.5 z-50 min-w-full w-max max-w-[min(340px,calc(100vw-2rem))] rounded-xl border border-white/[0.12] bg-[#101012]/95 backdrop-blur-xl p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.65)] max-h-64 overflow-y-auto anim-menu`}
        >
          {items.length === 0 ? (
            <div className="px-2.5 py-2 text-[12.5px] text-fg-3">No options</div>
          ) : (
            items.map((item, idx) => {
              const isSelected = item.key === normValue
              const isHighlighted = idx === highlighted
              return (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlighted(idx)}
                  onClick={() => pick(item)}
                  className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left text-[13px] transition-colors duration-100 ${
                    isSelected
                      ? 'bg-accent/15 text-accent font-medium'
                      : isHighlighted
                        ? 'bg-white/[0.06] text-white'
                        : 'text-fg-2'
                  }`}
                >
                  <span className="min-w-0 truncate">
                    <span className="block truncate">{item.label}</span>
                    {item.hint && <span className="block text-[11px] text-fg-3 font-normal truncate">{item.hint}</span>}
                  </span>
                  {isSelected && <Check size={14} strokeWidth={2} className="text-accent shrink-0" />}
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
