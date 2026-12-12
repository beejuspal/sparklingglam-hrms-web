import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  await screen.findByRole('group', { name: 'Six-digit code' })
  return digits()
}
const digits = () => Array.from({ length: 6 }, (_, index) => screen.getByLabelText(`Digit ${index + 1} of 6`) as HTMLInputElement)
const values = () => digits().map(box => box.value).join('')
function verifyCounting(status = 200) {
  const calls: string[] = []
  server.use(
    http.post('*/api/v1/auth/request-otp', () => HttpResponse.json(challenge, { status: 202 })),
    http.post('*/api/v1/auth/verify-otp', async ({ request }) => {
      calls.push((await request.json() as { otp: string }).otp)
      return status === 200 ? HttpResponse.json({ user, permissions: user.permissions }) : HttpResponse.json({ detail: 'sensitive account status' }, { status })
    }),
  )
  return calls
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

  it('shows six labelled boxes, a masked address and a mm:ss resend countdown', async () => {
    verifyCounting()
    page()
    const boxes = await enterEmail()
    expect(boxes).toHaveLength(6)
    expect(boxes[0]).toHaveFocus()
    expect(boxes[0]).toHaveAttribute('autocomplete', 'one-time-code')
    expect(boxes[0]).toHaveAttribute('inputmode', 'numeric')
    expect(screen.getByText('e•••••e@example.test')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Resend in [01]:\d\d/ })).toBeDisabled()
  })

  it('pastes a leading-zero code with separators into every box and signs in once', async () => {
    const calls = verifyCounting()
    page()
    const boxes = await enterEmail()
    fireEvent.paste(boxes[0]!, { clipboardData: { getData: () => ' 012-345 ' } })
    expect(await screen.findByRole('heading', { name: 'Signed in account' })).toBeInTheDocument()
    expect(calls).toEqual(['012345'])
  })

  it('advances on typing, goes back and clears on Backspace, and moves with arrow keys', async () => {
    const calls = verifyCounting()
    page()
    const boxes = await enterEmail()
    await userEvent.keyboard('123')
    expect(values()).toBe('123')
    expect(boxes[3]).toHaveFocus()
    await userEvent.keyboard('{Backspace}')
    expect(values()).toBe('12')
    expect(boxes[2]).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(boxes[0]).toHaveFocus()
    await userEvent.keyboard('9')
    expect(values()).toBe('92')
    expect(boxes[1]).toHaveFocus()
    await userEvent.click(boxes[5]!) // a later empty box types into the next free one
    await userEvent.keyboard('7')
    expect(values()).toBe('927')
    expect(calls).toEqual([])
  })

  it('auto-submits the sixth digit and keeps an explicit Verify button for incomplete codes', async () => {
    const calls = verifyCounting()
    page()
    await enterEmail()
    await userEvent.keyboard('12345')
    await userEvent.click(screen.getByRole('button', { name: 'Verify and sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter all six digits')
    expect(values()).toBe('')
    await userEvent.keyboard('654321')
    expect(await screen.findByRole('heading', { name: 'Signed in account' })).toBeInTheDocument()
    expect(calls).toEqual(['654321'])
  })

  it('keeps invalid-code errors generic, clears the boxes, refocuses and allows changing email', async () => {
    verifyCounting(400)
    page()
    const boxes = await enterEmail()
    await userEvent.keyboard('111111')
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid or expired')
    expect(screen.queryByText('sensitive account status')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Six-digit code' })).toHaveAttribute('data-invalid', 'true')
    expect(values()).toBe('')
    await waitFor(() => expect(boxes[0]).toHaveFocus())
    await userEvent.keyboard('2')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Change email' }))
    expect(screen.getByLabelText('Work email')).toHaveFocus()
  })

  it('disables the boxes and buttons while verifying', async () => {
    let finish: (() => void) | undefined
    server.use(
      http.post('*/api/v1/auth/request-otp', () => HttpResponse.json(challenge, { status: 202 })),
      http.post('*/api/v1/auth/verify-otp', async () => { await new Promise<void>(resolve => { finish = resolve }); return HttpResponse.json({ user, permissions: user.permissions }) }),
    )
    page()
    await enterEmail()
    await userEvent.keyboard('123456')
    await waitFor(() => expect(finish).toBeDefined())
    expect(screen.getByRole('button', { name: 'Verifying…' })).toBeDisabled()
    expect(digits()[0]).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Change email' })).toBeDisabled()
    finish!()
    expect(await screen.findByRole('heading', { name: 'Signed in account' })).toBeInTheDocument()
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
