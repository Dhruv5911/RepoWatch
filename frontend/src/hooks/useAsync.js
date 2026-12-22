import { useCallback, useEffect, useRef, useState } from 'react'
import { getHealth } from '../api'
import { errorMessage } from '../api/client'

/** Run an async loader, exposing { data, error, loading, reload, setData }. */
export function useAsync(fn, deps = []) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  fnRef.current = fn

  const reload = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const d = await fnRef.current()
      setData(d)
      return d
    } catch (e) {
      setError(errorMessage(e))
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { data, error, loading, reload, setData }
}

let healthCache = null
let healthPromise = null

export function useHealth() {
  const [health, setHealth] = useState(healthCache)
  const [error, setError] = useState('')
  useEffect(() => {
    if (healthCache) return
    if (!healthPromise) healthPromise = getHealth()
    healthPromise
      .then((h) => {
        healthCache = h
        setHealth(h)
      })
      .catch((e) => {
        healthPromise = null
        setError(errorMessage(e))
      })
  }, [])
  return { health, error }
}
