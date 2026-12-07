export class ApiError extends Error {
  constructor(message: string, readonly status?: number, readonly retryAfterSeconds?: number, readonly code?: string) {
    super(message)
    this.name = 'ApiError'
  }
}

type SessionChange = 'signed-in' | 'signed-out' | 'refreshed'
let csrf: string | null = null
let csrfFlight: Promise<string> | null = null
let csrfVersion = 0
let refreshFlight: Promise<void> | null = null
let refreshBlocked = false
let channel: BroadcastChannel | undefined
const rotationStateKey = 'hrms.refresh-state'

// This is coordination state, never an authentication token or user identifier.
// A pending marker survives a tab crash or lost refresh response. Only a confirmed
// rotation or explicit new OTP login clears it; a waiting tab checks it under lock.
function rotationBlocked() {
  try { return localStorage.getItem(rotationStateKey) === '0' }
  catch { return true }
}
function markRotation(blocked: boolean) {
  try { localStorage.setItem(rotationStateKey, blocked ? '0' : '1'); return true }
  catch { return false }
}

function discardCsrf() {
  csrf = null
  csrfFlight = null
  csrfVersion++
}

function announce(change: SessionChange, broadcast = true) {
  window.dispatchEvent(new CustomEvent('hrms-session-change', { detail: change }))
  if (broadcast) sessionChannel()?.postMessage({ change })
}

function sessionChannel() {
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('hrms-session')
    channel.onmessage = event => {
      const change: unknown = event.data?.change
      if (change === 'signed-in' || change === 'signed-out' || change === 'refreshed') {
        discardCsrf()
        if (change === 'signed-in') refreshBlocked = false
        if (change === 'signed-out') refreshBlocked = true
        announce(change, false)
      }
    }
  }
  return channel
}

/** Only change markers cross tabs; JWTs, refresh tokens and OTPs never enter JS storage. */
export function authenticationChanged(change: 'signed-in' | 'signed-out') {
  discardCsrf()
  refreshBlocked = change === 'signed-out'
  if (!markRotation(refreshBlocked)) refreshBlocked = true
  announce(change)
}

export function listenForSessionChanges(listener: (change: SessionChange) => void) {
  sessionChannel()
  const handler = (event: Event) => listener((event as CustomEvent<SessionChange>).detail)
  window.addEventListener('hrms-session-change', handler)
  return () => window.removeEventListener('hrms-session-change', handler)
}

function apiUrl(path: string) {
  const url = new URL(path, window.location.origin)
  if (!path.startsWith('/api/') || url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) {
    throw new ApiError('Invalid API route.')
  }
  return url
}

async function send(path: string, init: RequestInit = {}) {
  const url = apiUrl(path)
  const deadline = AbortSignal.timeout(15_000)
  const signal = init.signal ? AbortSignal.any([init.signal, deadline]) : deadline
  let response: Response
  try {
    response = await fetch(url, {
      ...init, signal, credentials: 'include', headers: { Accept: 'application/json', ...init.headers },
    })
  } catch (error) {
    if (init.signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw error
    if (deadline.aborted) throw new ApiError('The request timed out. Please try again.')
    throw new ApiError('The API could not be reached. Check that the backend is running.')
  }
  return response
}

async function requestToken() {
  if (csrf) return csrf
  const version = csrfVersion
  csrfFlight ??= (async () => {
    const response = await send('/api/v1/auth/csrf')
    if (!response.ok) throw await failure(response)
    const value = await json(response)
    if (typeof value !== 'object' || value === null || !('requestToken' in value) || typeof value.requestToken !== 'string') {
      throw new ApiError('The API returned an unexpected response.')
    }
    if (version !== csrfVersion) throw new ApiError('Your session context changed. Please try again.', 403)
    csrf = value.requestToken
    return csrf
  })().finally(() => { if (version === csrfVersion) csrfFlight = null })
  return csrfFlight
}

async function failure(response: Response) {
  const auth = !response.url || new URL(response.url).pathname.startsWith('/api/v1/auth')
  const messages: Record<number, string> = {
    400: auth ? 'The code is invalid or expired. Check the code or request another.' : 'Check the supplied fields and dates.',
    401: 'Your session has expired. Please sign in again.',
    403: 'This action is unavailable. Refresh the page and try again.',
    404: 'The requested item is unavailable.',
    409: 'This change conflicts with the current records.',
    429: 'Too many attempts. Please wait before trying again.',
  }
  const header = response.headers.get('retry-after')
  const seconds = header && /^\d+$/.test(header) ? Number(header) : undefined
  if (!auth && response.status < 500 && response.headers.get('content-type')?.includes('application/problem+json')) {
    try {
      const problem: unknown = await response.json()
      if (typeof problem === 'object' && problem !== null && 'code' in problem && typeof problem.code === 'string' &&
        ['invalid_people_request', 'people_conflict', 'concurrency_conflict', 'not_found', 'privileged_identity', 'leave_configuration', 'leave_conflict'].includes(problem.code) &&
        'title' in problem && typeof problem.title === 'string' && problem.title.length <= 400 && [...problem.title].every(character => character.charCodeAt(0) >= 32)) {
        return new ApiError(problem.title, response.status, seconds, problem.code)
      }
    } catch { /* An unexpected error body must not replace the safe fallback message. */ }
  }
  return new ApiError(messages[response.status] ?? 'The API is unavailable. Try again shortly.', response.status, seconds)
}

async function json(response: Response): Promise<unknown> {
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new ApiError('The API returned an unexpected response.')
  }
  try { return await response.json() as unknown }
  catch { throw new ApiError('The API returned an unexpected response.') }
}

async function refreshSession() {
  if (refreshFlight) return refreshFlight
  if (refreshBlocked || !navigator.locks) throw new ApiError('Your session has expired. Please sign in again.', 401)
  refreshFlight ??= navigator.locks.request('hrms-refresh', { signal: AbortSignal.timeout(30_000) }, async () => {
    if (refreshBlocked || rotationBlocked()) throw new ApiError('Your session has expired. Please sign in again.', 401)
    // An expired JWT changes the server's antiforgery identity to anonymous.
    // A waiting tab may also inherit new cookies, so never reuse its cached token.
    discardCsrf()
    // Another tab may have rotated the shared cookies while this tab waited.
    const current = await send('/api/v1/auth/me')
    if (current.ok) return
    if (current.status !== 401) throw await failure(current)
    if (refreshBlocked || rotationBlocked() || !markRotation(true)) throw new ApiError('Your session has expired. Please sign in again.', 401)
    try {
      const response = await send('/api/v1/auth/refresh', {
        method: 'POST', headers: { 'X-CSRF-TOKEN': await requestToken() },
      })
      if (!response.ok) throw await failure(response)
      if (!markRotation(false)) throw new ApiError('Please sign in again to restore your session.', 401)
      discardCsrf()
      announce('refreshed')
    } catch (error) {
      // A lost rotation response is ambiguous. Never retry that refresh token.
      refreshBlocked = true
      markRotation(true)
      announce('signed-out')
      throw error
    }
  }).finally(() => { refreshFlight = null })
  return refreshFlight
}

interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  renewSession?: boolean
  freshCsrf?: boolean
  idempotencyKey?: string
}

export async function apiRequest(path: string, options: ApiRequestOptions = {}): Promise<unknown> {
  const method = options.method ?? 'GET'
  const unsafe = method !== 'GET'
  if (options.freshCsrf) discardCsrf()
  const makeRequest = async () => send(path, {
    method, signal: options.signal,
    headers: {
      ...(unsafe ? { 'X-CSRF-TOKEN': await requestToken() } : {}),
      ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  })
  let response = await makeRequest()
  if (response.status === 401 && options.renewSession) {
    await refreshSession()
    response = await makeRequest()
  }
  if (!response.ok) {
    if (response.status === 403) discardCsrf()
    throw await failure(response)
  }
  return response.status === 204 ? undefined : json(response)
}

export function getApiJson(path: string, signal?: AbortSignal) {
  return apiRequest(path, { signal })
}

/** Private binary content stays in memory and never enters a persistent query cache. */
export async function getApiBlob(path: string, signal?: AbortSignal) {
  let response = await send(path, { signal, cache: 'no-store' })
  if (response.status === 401) {
    await refreshSession()
    response = await send(path, { signal, cache: 'no-store' })
  }
  if (!response.ok) throw await failure(response)
  return response.blob()
}
