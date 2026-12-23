import { useEffect, useState } from 'react'

/**
 * Tweens numeric figures with easeOutQuint on mount/change.
 * Respects prefers-reduced-motion and renders non-numeric values directly.
 */
export default function AnimatedNumber({ value, decimals = 0, duration = 420 }) {
  const numeric = typeof value === 'number' ? value : Number(value)
  const isNum = value !== null && value !== undefined && value !== '' && Number.isFinite(numeric)
  const [display, setDisplay] = useState(() => (isNum ? 0 : value))

  useEffect(() => {
    if (!isNum) {
      setDisplay(value)
      return
    }
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(numeric)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 5)
      setDisplay(numeric * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
      else setDisplay(numeric)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [isNum, numeric, value, duration])

  if (!isNum) return <>{value}</>
  const n = Number(display)
  return <>{Number.isFinite(n) ? n.toFixed(decimals) : numeric.toFixed(decimals)}</>
}
