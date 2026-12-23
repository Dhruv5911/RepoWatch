import { useCallback, useEffect, useRef, useState } from 'react'
import { getHealth } from '../api'
import { errorMessage } from '../api/client'

/** Run an async loader, exposing { data, error, loading, reload, setData }. */
export function useAsync(fn, deps = []) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  const reqIdRef = useRef(0)
  const mountedRef = useRef(true)
  fnRef.current = fn

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const reload = useCallback(async () => {
    const reqId = ++reqIdRef.current
    setLoading(true)
    setError('')
    try {
      const d = await fnRef.current()
      if (mountedRef.current && reqId === reqIdRef.current) {
        setData(d)
      }
      return d
    } catch (e) {
      if (mountedRef.current && reqId === reqIdRef.current) {
        setError(errorMessage(e))
      }
      return null
    } finally {
      if (mountedRef.current && reqId === reqIdRef.current) {
        setLoading(false)
      }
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
