import client from './client'

const clean = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))

const data = (p) => p.then((r) => r.data)

// System
export const getHealth = () => data(client.get('/health'))

// Auth
export const requestRegisterOtp = (body) => data(client.post('/auth/register/request-otp', body))
export const verifyRegisterOtp = (body) => data(client.post('/auth/register/verify-otp', body))
export const register = (body) => data(client.post('/auth/register', body))
export const login = (body) => data(client.post('/auth/login', body))
export const logout = () => data(client.post('/auth/logout'))
export const getMe = () => data(client.get('/auth/me'))
export const setGithubToken = (token) => data(client.put('/auth/github-token', { token }))
export const deleteGithubToken = () => data(client.delete('/auth/github-token'))
export const setGeminiKey = (key) => data(client.put('/auth/gemini-key', { key }))
export const deleteGeminiKey = () => data(client.delete('/auth/gemini-key'))

// GitHub
export const inspectRepo = (url) => data(client.post('/github/inspect', { url }))
export const getRepoTree = (url, branch) => data(client.get('/github/tree', { params: clean({ url, branch }) }))
export const getRepoFile = (url, branch, path) =>
  data(client.get('/github/file', { params: clean({ url, branch, path }) }))

// Repositories
export const listRepositories = () => data(client.get('/repositories'))
export const deleteRepository = (id) => data(client.delete(`/repositories/${id}`))

// Analyses
export const createAnalysis = (body) => data(client.post('/analyses', body))
export const createDemoAnalysis = () => data(client.post('/analyses/demo'))
export const scanSnippet = (body) => data(client.post('/analyses/snippet', body))
export const listAnalyses = (repositoryId) =>
  data(client.get('/analyses', { params: clean({ repository_id: repositoryId }) }))
export const getAnalysis = (id) => data(client.get(`/analyses/${id}`))
export const getAnalysisIssues = (id, filters) =>
  data(client.get(`/analyses/${id}/issues`, { params: clean(filters) }))
export const getAnalysisTests = (id) => data(client.get(`/analyses/${id}/tests`))
export const getAnalysisSource = (id, path) =>
  data(client.get(`/analyses/${id}/source`, { params: { path } }))
export const exportAnalysis = (id, format = 'json') =>
  data(
    client.get(`/analyses/${id}/export`, {
      params: { format },
      responseType: format === 'markdown' ? 'text' : 'json',
    }),
  )
export const compareAnalysis = (id, againstId) =>
  data(client.get(`/analyses/${id}/compare`, { params: clean({ against_id: againstId }) }))
export const deleteAnalysis = (id) => data(client.delete(`/analyses/${id}`))

// Issues
export const listIssues = (filters) => data(client.get('/issues', { params: clean({ limit: 200, ...filters }) }))
export const updateIssue = (id, verification_status) =>
  data(client.patch(`/issues/${id}`, { verification_status }))
export const bulkUpdateIssues = (issue_ids, verification_status) =>
  data(client.patch('/issues/bulk', { issue_ids, verification_status }))

// Tests
export const updateTest = (id, approval_status) => data(client.patch(`/tests/${id}`, { approval_status }))

// Dashboard
export const getDashboardStats = () => data(client.get('/dashboard/stats'))

// Chat
export const sendChat = (body) => data(client.post('/chat', body))
