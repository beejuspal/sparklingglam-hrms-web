import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { LoginPage } from './LoginPage'

const user = { id: 'user-1', employeeId: null, displayName: 'Test Employee', email: 'employee@example.test', roles: ['Employee'], permissions: ['attendance.read.own'], session: { id: 'session-1', authenticatedAtUtc: '2026-11-26T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
const challenge = { challengeId: 'challenge-1', expiresInSeconds: 300, resendAfterSeconds: 60, message: 'If eligible, a code has been sent.' }

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
})

function page() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/login']}><Routes><Route path="/login" element={<LoginPage />} /><Route path="/app" element={<h1>Signed in account</h1>} /></Routes></MemoryRouter></QueryClientProvider>)
}

async function enterEmail() {
  await screen.findByRole('heading', { name: 'Welcome back' })
  await userEvent.type(screen.getByLabelText('Work email'), 'employee@example.test')
  await userEvent.click(screen.getByRole('button', { name: 'Send sign-in code' }))
  return screen.findByLabelText('Six-digit code')
}

describe('passwordless sign in', () => {
  it('validates email without requesting a challenge', async () => {
    let requests = 0
    server.use(http.post('*/api/v1/auth/request-otp', () => { requests++; return HttpResponse.json(challenge, { status: 202 }) }))
    page()
    await screen.findByRole('heading', { name: 'Welcome back' })
    await userEvent.click(screen.getByRole('button', { name: 'Send sign-in code' }))
    expect(await screen.findByText('Enter your work email.')).toBeInTheDocument()
    expect(requests).toBe(0)
  })

  it('supports pasted leading-zero codes and completes the verified login contract', async () => {
    let submitted = ''
    server.use(
      http.post('*/api/v1/auth/request-otp', () => HttpResponse.json(challenge, { status: 202 })),
      http.post('*/api/v1/auth/verify-otp', async ({ request }) => {
        submitted = (await request.json() as { otp: string }).otp
        return HttpResponse.json({ user, permissions: user.permissions })
      }),
    )
    page()
    const input = await enterEmail()
    expect(input).toHaveFocus()
    fireEvent.paste(input, { clipboardData: { getData: () => '012 345' } })
    expect(input).toHaveValue('012345')
    expect(screen.getByRole('button', { name: /Resend in/ })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }))
    expect(await screen.findByRole('heading', { name: 'Signed in account' })).toBeInTheDocument()
    expect(submitted).toBe('012345')
  })

  it('keeps invalid-code errors generic and allows changing email', async () => {
    server.use(
      http.post('*/api/v1/auth/request-otp', () => HttpResponse.json(challenge, { status: 202 })),
      http.post('*/api/v1/auth/verify-otp', () => HttpResponse.json({ detail: 'sensitive account status' }, { status: 400 })),
    )
    page()
    await userEvent.type(await enterEmail(), '111111')
    await userEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid or expired')
    expect(screen.queryByText('sensitive account status')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Change email' }))
    expect(screen.getByLabelText('Work email')).toHaveFocus()
  })

  it('respects server throttling when resend becomes available', async () => {
    server.use(
      http.post('*/api/v1/auth/request-otp', () => HttpResponse.json({ ...challenge, resendAfterSeconds: 0 }, { status: 202 })),
      http.post('*/api/v1/auth/resend-otp', () => new HttpResponse(null, { status: 429, headers: { 'Retry-After': '60' } })),
    )
    page()
    await enterEmail()
    await userEvent.click(screen.getByRole('button', { name: 'Resend code' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts')
    expect(screen.getByRole('button', { name: /Resend in/ })).toBeDisabled()
  })
})
