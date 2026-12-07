import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { AccountPage, ProtectedLayout, SessionsPage } from './AccountPages'
import { SessionEvents } from './SessionEvents'
import { meKey } from './api'

const current = { id: 'user-1', employeeId: null, displayName: 'Example Employee', email: 'employee@example.test', roles: ['Employee'], permissions: ['attendance.read.own'], session: { id: 'session-1', authenticatedAtUtc: '2026-11-26T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
const devices = [{ id: 'session-1', isCurrent: true, createdAtUtc: '2026-11-26T00:00:00Z', lastActivityAtUtc: '2026-11-26T01:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', deviceLabel: 'This browser' }, { id: 'session-2', isCurrent: false, createdAtUtc: '2026-11-25T00:00:00Z', lastActivityAtUtc: '2026-11-26T01:00:00Z', absoluteExpiresAtUtc: '2026-12-02T00:00:00Z', deviceLabel: 'Other browser' }]
const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks')
beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: async (_name: string, _options: LockOptions, callback: () => Promise<void>) => callback() } })
  authenticationChanged('signed-in')
})
afterEach(() => { if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks); else Reflect.deleteProperty(navigator, 'locks') })

function page(path = '/sessions', signedIn = true, seedUser = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (seedUser) client.setQueryData(meKey, signedIn ? current : null)
  render(<QueryClientProvider client={client}><SessionEvents /><MemoryRouter initialEntries={[path]}><Routes><Route element={<ProtectedLayout />}><Route path="/app" element={<AccountPage />} /><Route path="/sessions" element={<SessionsPage />} /></Route><Route path="/login" element={<h1>Sign in required</h1>} /></Routes></MemoryRouter></QueryClientProvider>)
  return client
}

describe('protected account and session management', () => {
  it('redirects an anonymous visitor away from private routes', async () => {
    page('/sessions', false)
    expect(await screen.findByRole('heading', { name: 'Sign in required' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Active sessions' })).not.toBeInTheDocument()
  })

  it('settles a cold anonymous restoration after refresh rejects instead of orphaning pending observers', async () => {
    page('/sessions', false, false)
    expect(await screen.findByRole('heading', { name: 'Sign in required' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows only permitted navigation and revokes another session after server confirmation', async () => {
    let revoked = false
    let csrf: string | null = null
    server.use(
      http.get('*/api/v1/auth/me', () => HttpResponse.json(current)),
      http.get('*/api/v1/auth/sessions', () => HttpResponse.json({ items: revoked ? devices.slice(0, 1) : devices })),
      http.delete('*/api/v1/auth/sessions/session-2', ({ request }) => { revoked = true; csrf = request.headers.get('x-csrf-token'); return new HttpResponse(null, { status: 204 }) }),
    )
    page()
    expect(await screen.findByText('Other browser')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Access overview' })).not.toBeInTheDocument()
    const buttons = screen.getAllByRole('button', { name: 'End session' })
    await userEvent.click(buttons[1]!)
    await waitFor(() => expect(screen.queryByText('Other browser')).not.toBeInTheDocument())
    expect(csrf).toBe('test-csrf-token')
  })

  it('clears confidential query data after logout from all devices', async () => {
    server.use(
      http.get('*/api/v1/auth/me', () => HttpResponse.json(current)),
      http.get('*/api/v1/auth/sessions', () => HttpResponse.json({ items: devices })),
      http.post('*/api/v1/auth/logout-all', () => new HttpResponse(null, { status: 204 })),
    )
    const client = page()
    client.setQueryData(['private', 'payroll'], { confidential: true })
    await screen.findByText('Other browser')
    await userEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }))
    expect(await screen.findByRole('heading', { name: 'Sign in required' })).toBeInTheDocument()
    expect(client.getQueryData(['private', 'payroll'])).toBeUndefined()
  })

  it('clears prior-identity queries before restoring a newly signed-in identity', async () => {
    server.use(
      http.get('*/api/v1/auth/me', () => HttpResponse.json(current)),
      http.get('*/api/v1/auth/sessions', () => HttpResponse.json({ items: devices })),
    )
    const client = page()
    client.setQueryData(['private', 'employee-record'], { previousIdentity: true })
    await screen.findByText('Other browser')
    act(() => authenticationChanged('signed-in'))
    expect(client.getQueryData(['private', 'employee-record'])).toBeUndefined()
  })
})
