import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../tests/mocks/server'
import { apiRequest, authenticationChanged } from './api-client'
import { logout } from '../features/auth/api'

const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks')

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
})
afterEach(() => {
  if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks)
  else Reflect.deleteProperty(navigator, 'locks')
  vi.unstubAllGlobals()
})

function browserLocks() {
  let tail: Promise<unknown> = Promise.resolve()
  const request = vi.fn((_name: string, _options: LockOptions, callback: () => Promise<void>) => {
    const result = tail.then(callback)
    tail = result.catch(() => {})
    return result
  })
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
  return request
}

describe('authentication transport', () => {
  it('includes CSRF on anonymous login and never exposes server error details', async () => {
    let csrfHeader: string | null = null
    server.use(http.post('*/api/v1/auth/request-otp', ({ request }) => {
      csrfHeader = request.headers.get('x-csrf-token')
      return HttpResponse.json({ detail: 'sensitive internal exception' }, { status: 503 })
    }))
    await expect(apiRequest('/api/v1/auth/request-otp', { method: 'POST', body: { email: 'employee@example.test' } })).rejects.toThrow('API is unavailable')
    expect(csrfHeader).toBe('test-csrf-token')
  })

  it('coalesces simultaneous 401 responses into one refresh and retries each API call once', async () => {
    const lock = browserLocks()
    let rotated = false
    let refreshes = 0
    server.use(
      http.get('*/api/v1/resource', () => rotated ? HttpResponse.json({ ok: true }) : new HttpResponse(null, { status: 401 })),
      http.get('*/api/v1/auth/me', () => new HttpResponse(null, { status: 401 })),
      http.post('*/api/v1/auth/refresh', ({ request }) => {
        expect(request.headers.get('x-csrf-token')).toBe('test-csrf-token')
        refreshes++; rotated = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const results = await Promise.all([apiRequest('/api/v1/resource', { renewSession: true }), apiRequest('/api/v1/resource', { renewSession: true })])
    expect(results).toEqual([{ ok: true }, { ok: true }])
    expect(refreshes).toBe(1)
    expect(lock).toHaveBeenCalledTimes(1)
  })

  it('joins an existing same-tab refresh when a staggered 401 arrives during its pending POST', async () => {
    const lock = browserLocks()
    let releaseRefresh = () => {}
    const heldRefresh = new Promise<void>(resolve => { releaseRefresh = resolve })
    let reportRefreshStarted = () => {}
    const refreshStarted = new Promise<void>(resolve => { reportRefreshStarted = resolve })
    let reportSecondResponse = () => {}
    const secondResponse = new Promise<void>(resolve => { reportSecondResponse = resolve })
    let rotated = false
    let refreshes = 0
    let pendingResources = 0
    const originalFetch = globalThis.fetch
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const response = await originalFetch(input, init)
      if (new URL(String(input)).pathname === '/api/v1/resource' && response.status === 401 && ++pendingResources === 2) reportSecondResponse()
      return response
    })
    server.use(
      http.get('*/api/v1/resource', () => rotated ? HttpResponse.json({ ok: true }) : new HttpResponse(null, { status: 401 })),
      http.post('*/api/v1/auth/refresh', async () => {
        refreshes++; reportRefreshStarted(); await heldRefresh; rotated = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const first = apiRequest('/api/v1/resource', { renewSession: true })
    await refreshStarted
    expect(localStorage.getItem('hrms.refresh-state')).toBe('0')
    let secondSettled = false
    const second = apiRequest('/api/v1/resource', { renewSession: true }).then(value => { secondSettled = true; return { value } }, error => { secondSettled = true; return { error } })
    try {
      await secondResponse
      // The response has arrived; drain its continuation before releasing rotation.
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(secondSettled).toBe(false)
    } finally { releaseRefresh() }
    await expect(first).resolves.toEqual({ ok: true })
    await expect(second).resolves.toEqual({ value: { ok: true } })
    expect(refreshes).toBe(1)
    expect(lock).toHaveBeenCalledTimes(1)
  })

  it('queues another tab behind a legitimate pending rotation instead of rejecting its marker', async () => {
    const lock = browserLocks()
    vi.resetModules()
    const firstTab = await import('./api-client')
    vi.resetModules()
    const secondTab = await import('./api-client')
    firstTab.authenticationChanged('signed-in')
    secondTab.authenticationChanged('signed-in')
    let releaseRefresh = () => {}
    const heldRefresh = new Promise<void>(resolve => { releaseRefresh = resolve })
    let reportRefreshStarted = () => {}
    const refreshStarted = new Promise<void>(resolve => { reportRefreshStarted = resolve })
    let rotated = false
    let refreshes = 0
    server.use(
      http.get('*/api/v1/resource', () => rotated ? HttpResponse.json({ ok: true }) : new HttpResponse(null, { status: 401 })),
      http.get('*/api/v1/auth/me', () => rotated ? HttpResponse.json({ restored: true }) : new HttpResponse(null, { status: 401 })),
      http.post('*/api/v1/auth/refresh', async () => {
        refreshes++; reportRefreshStarted(); await heldRefresh; rotated = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const first = firstTab.apiRequest('/api/v1/resource', { renewSession: true })
    await refreshStarted
    expect(localStorage.getItem('hrms.refresh-state')).toBe('0')
    const second = secondTab.apiRequest('/api/v1/resource', { renewSession: true }).then(value => ({ value }), error => ({ error }))
    try {
      await vi.waitFor(() => expect(lock).toHaveBeenCalledTimes(2))
    } finally { releaseRefresh() }
    await expect(first).resolves.toEqual({ ok: true })
    await expect(second).resolves.toEqual({ value: { ok: true } })
    expect(refreshes).toBe(1)
    expect(localStorage.getItem('hrms.refresh-state')).toBe('1')
  })

  it('checks restored cookies after obtaining the cross-tab lock before rotating', async () => {
    browserLocks()
    let calls = 0
    let refreshes = 0
    server.use(
      http.get('*/api/v1/resource', () => ++calls === 1 ? new HttpResponse(null, { status: 401 }) : HttpResponse.json({ ok: true })),
      http.get('*/api/v1/auth/me', () => HttpResponse.json({ restored: true })),
      http.post('*/api/v1/auth/refresh', () => { refreshes++; return new HttpResponse(null, { status: 204 }) }),
    )
    await expect(apiRequest('/api/v1/resource', { renewSession: true })).resolves.toEqual({ ok: true })
    expect(refreshes).toBe(0)
  })

  it('replaces an authenticated CSRF token with a fresh anonymous token before refresh', async () => {
    browserLocks()
    let tokenCalls = 0
    let refreshed = false
    let refreshHeader: string | null = null
    server.use(
      http.get('*/api/v1/auth/csrf', () => HttpResponse.json({ requestToken: ++tokenCalls === 1 ? 'old-authenticated' : 'new-anonymous' })),
      http.post('*/api/v1/warm-token', () => new HttpResponse(null, { status: 204 })),
      http.get('*/api/v1/resource', () => refreshed ? HttpResponse.json({ ok: true }) : new HttpResponse(null, { status: 401 })),
      http.post('*/api/v1/auth/refresh', ({ request }) => {
        refreshHeader = request.headers.get('x-csrf-token'); refreshed = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    await apiRequest('/api/v1/warm-token', { method: 'POST' })
    await apiRequest('/api/v1/resource', { renewSession: true })
    expect(tokenCalls).toBe(2)
    expect(refreshHeader).toBe('new-anonymous')
  })

  it('does not retry an ambiguous refresh network failure', async () => {
    browserLocks()
    let refreshes = 0
    server.use(
      http.get('*/api/v1/resource', () => new HttpResponse(null, { status: 401 })),
      http.post('*/api/v1/auth/refresh', () => { refreshes++; return HttpResponse.error() }),
    )
    await expect(apiRequest('/api/v1/resource', { renewSession: true })).rejects.toThrow('could not be reached')
    await expect(apiRequest('/api/v1/resource', { renewSession: true })).rejects.toThrow('session has expired')
    expect(refreshes).toBe(1)
  })

  it('blocks a queued independent tab after ambiguous rotation even without broadcast delivery', async () => {
    browserLocks()
    vi.resetModules()
    const firstTab = await import('./api-client')
    vi.resetModules()
    const secondTab = await import('./api-client')
    firstTab.authenticationChanged('signed-in')
    secondTab.authenticationChanged('signed-in')
    let refreshes = 0
    server.use(
      http.get('*/api/v1/resource', () => new HttpResponse(null, { status: 401 })),
      http.post('*/api/v1/auth/refresh', () => { refreshes++; return HttpResponse.error() }),
    )
    const results = await Promise.allSettled([firstTab.apiRequest('/api/v1/resource', { renewSession: true }), secondTab.apiRequest('/api/v1/resource', { renewSession: true })])
    expect(results.every(result => result.status === 'rejected')).toBe(true)
    expect(refreshes).toBe(1)
    expect(localStorage.getItem('hrms.refresh-state')).toBe('0')
  })

  it('gets fresh anonymous CSRF for one-click logout with expired access, without rotating', async () => {
    let tokenCalls = 0
    let logoutHeader: string | null = null
    let refreshes = 0
    server.use(
      http.get('*/api/v1/auth/csrf', () => HttpResponse.json({ requestToken: ++tokenCalls === 1 ? 'old-authenticated' : 'fresh-anonymous' })),
      http.post('*/api/v1/warm-token', () => new HttpResponse(null, { status: 204 })),
      http.post('*/api/v1/auth/logout', ({ request }) => { logoutHeader = request.headers.get('x-csrf-token'); return new HttpResponse(null, { status: 204 }) }),
      http.post('*/api/v1/auth/refresh', () => { refreshes++; return new HttpResponse(null, { status: 204 }) }),
    )
    await apiRequest('/api/v1/warm-token', { method: 'POST' })
    await logout()
    expect(logoutHeader).toBe('fresh-anonymous')
    expect(tokenCalls).toBe(2)
    expect(refreshes).toBe(0)
  })

  it('fails closed without a reliable browser-wide lock', async () => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
    let refreshes = 0
    server.use(http.post('*/api/v1/auth/refresh', () => { refreshes++; return new HttpResponse(null, { status: 204 }) }))
    await expect(apiRequest('/api/v1/auth/me', { renewSession: true })).rejects.toThrow('session has expired')
    expect(refreshes).toBe(0)
  })

  it('bounds a failed protected retry to one rotation', async () => {
    browserLocks()
    let refreshes = 0
    let resourceCalls = 0
    server.use(
      http.get('*/api/v1/resource', () => { resourceCalls++; return new HttpResponse(null, { status: 401 }) }),
      http.post('*/api/v1/auth/refresh', () => { refreshes++; return new HttpResponse(null, { status: 204 }) }),
    )
    await expect(apiRequest('/api/v1/resource', { renewSession: true })).rejects.toThrow('session has expired')
    expect(refreshes).toBe(1)
    expect(resourceCalls).toBe(2)
  })
})
