import axios from 'axios'

export const TOKEN_KEY = 'cg_token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t)
export const clearToken = () => localStorage.removeItem(TOKEN_KEY)

const client = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 120000,
})

client.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

client.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error?.response?.status
    const url = error?.config?.url || ''
    const isAuthCall =
      url.includes('/auth/login') || url.includes('/auth/register') || url.includes('/auth/logout')
    if (status === 401 && !isAuthCall) {
      clearToken()
      const path = window.location.pathname
      if (path.startsWith('/app')) {
        window.location.assign('/login?expired=1')
      }
    }
    return Promise.reject(error)
  },
)

/** Turn any axios error into a human readable message. */
export function errorMessage(err, fallback = 'Something went wrong') {
  if (!err) return fallback
  const res = err.response
  if (!res) {
    if (err.code === 'ECONNABORTED') return 'The request timed out.'
    return 'Cannot reach the RepoWatch API. Is the backend running?'
  }
  const detail = res.data?.detail
  if (typeof detail === 'string') {
    if (res.status === 429) {
      const retry = res.headers?.['retry-after']
      return retry ? `${detail} (retry in ${retry}s)` : detail
    }
    return detail
  }
  if (Array.isArray(detail) && detail.length) {
    return detail
      .map((d) => {
        const field = Array.isArray(d.loc) ? d.loc.filter((x) => x !== 'body').join('.') : ''
        return field ? `${field}: ${d.msg}` : d.msg
      })
      .join('; ')
  }
  return `${fallback} (HTTP ${res.status})`
}

export default client
