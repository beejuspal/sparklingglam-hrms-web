import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { meKey, type CurrentUser } from '../auth/api'
import { ApprovedLeaveSummary } from './ApprovedLeaveSummary'

const user: CurrentUser = { id: 'u1', employeeId: 'e1', displayName: 'Employee', email: 'employee@example.test', roles: ['Employee'], permissions: [], session: { id: 's1', authenticatedAtUtc: '2026-11-28T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
beforeEach(() => { vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} }); authenticationChanged('signed-in') })
function show(permissions: string[], employeeId: string | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, { ...user, permissions })
  return render(<QueryClientProvider client={client}><MemoryRouter><ApprovedLeaveSummary employeeId={employeeId} from="2026-11-22" to="2026-11-28" /></MemoryRouter></QueryClientProvider>)
}
it('keeps leave details hidden from an attendance-only reader', () => {
  show(['attendance.read.all'], 'e2')
  expect(screen.queryByRole('region', { name: 'Approved leave in this date range' })).not.toBeInTheDocument()
})
it('loads the authorized own range and displays approved half-day leave without changing clock records', async () => {
  server.use(http.get('*/api/v1/leave/me/approved-days', ({ request }) => {
    const params = new URL(request.url).searchParams
    expect(params.get('from')).toBe('2026-11-22'); expect(params.get('to')).toBe('2026-11-28')
    return HttpResponse.json({ items: [{ date: '2026-11-28', dayPart: 'AM', units: 0.5, leaveTypeName: 'Annual leave', isPaid: true, requestId: 'request-1' }] })
  }), http.get('*/api/v1/calendar/convert', () => HttpResponse.json({ ad: '2026-11-28', bs: '2083-08-12', bsYear: 2083, bsMonth: 8, bsDay: 12, daysInBsMonth: 30 })))
  show(['leave.read.own'])
  expect(await screen.findByText('Leave · AM · 0.5 day(s)')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'View leave request' })).toHaveAttribute('href', '/app/leave/requests/request-1')
  expect(await screen.findByText('2083-08-12 BS')).toBeInTheDocument()
})
it('shows a failed scoped read rather than claiming no approved leave exists', async () => {
  server.use(http.get('*/api/v1/leave/employees/:id/approved-days', () => HttpResponse.json({ title: 'Leave calendar unavailable', code: 'unavailable' }, { status: 503 })))
  show(['leave.read.team'], 'e2')
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByText('No approved leave in this date range.')).not.toBeInTheDocument()
})
