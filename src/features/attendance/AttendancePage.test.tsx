import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { meKey, type CurrentUser } from '../auth/api'
import { AttendancePage } from './AttendancePage'

const user: CurrentUser = { id: 'user-1', employeeId: 'employee-1', displayName: 'Asha Sharma', email: 'asha@example.test', roles: ['Employee'], permissions: ['attendance.read.own', 'attendance.write.own', 'attendance.correction.create'], session: { id: 'session-1', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
const record = { id: 'record-1', employeeId: 'employee-1', workingDate: '2026-11-26', timeZoneId: 'Asia/Kathmandu', classification: 'Unclassified', completeness: 'Open', workedSeconds: 3600, breakSeconds: 300, version: 'AAAAAAAAAAE=', sessions: [{ id: 'work-1', checkInAtUtc: '2026-11-26T17:45:00Z', checkOutAtUtc: null, source: 'Browser', version: 'AAAAAAAAAAE=', breaks: [] }] }
// Test calendar: a BS date is the AD date with 57 added to the year.
const calendar = http.get('*/api/v1/calendar/convert', ({ request }) => {
  const params = new URL(request.url).searchParams
  const ad = params.get('ad') ?? params.get('bs')!.replace(/^\d{4}/, year => String(Number(year) - 57))
  const bs = ad.replace(/^\d{4}/, year => String(Number(year) + 57))
  return HttpResponse.json({ ad, bs, bsYear: Number(bs.slice(0, 4)), bsMonth: Number(bs.slice(5, 7)), bsDay: Number(bs.slice(8)), daysInBsMonth: 30 })
})
beforeEach(() => { Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function(this: HTMLDialogElement) { this.open = true } }); Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function(this: HTMLDialogElement) { this.open = false } }); vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} }); authenticationChanged('signed-in'); server.use(http.get('*/api/v1/attendance/me', () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20, from: '2026-11-22', to: '2026-11-28' })), calendar) })
function page(path = '/app/attendance', permissions = user.permissions, employeeId: string | null = user.employeeId) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, { ...user, permissions, employeeId })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes><Route path="/app/attendance" element={<AttendancePage />} /><Route path="/app/attendance/employees/:employeeId" element={<AttendancePage />} /></Routes></MemoryRouter></QueryClientProvider>)
}
describe('basic attendance', () => {
  it.each(['/app/attendance', '/app/attendance/employees/employee-1'])('hides the employee identity card on own attendance at %s', async path => {
    const history = { items: [record], total: 1, page: 1, pageSize: 20, from: '2026-11-22', to: '2026-11-28', employee: { id: user.employeeId, fullName: user.displayName, employeeCode: 'SG001', workEmail: user.email, status: 'Active' } }
    server.use(
      http.get('*/api/v1/attendance/current', () => HttpResponse.json({ record: null, openSessionId: null, canCheckIn: false, canCheckOut: false, officeStartTime: '09:00', officeEndTime: '17:00' })),
      http.get('*/api/v1/attendance/me', () => HttpResponse.json(history)),
      http.get('*/api/v1/attendance/employees/:id', () => HttpResponse.json(history)),
    )
    page(path)
    expect(await screen.findByRole('heading', { name: '2083-11-26 BS' })).toBeInTheDocument()
    expect(screen.queryByText('Viewing attendance for')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: user.displayName })).not.toBeInTheDocument()
    expect(screen.queryByText(/Employee details are unavailable/)).not.toBeInTheDocument()
  })
  it.each([true, false])('identifies the selected employee when history has records: %s', async hasRecords => {
    server.use(http.get('*/api/v1/attendance/employees/:id', () => HttpResponse.json({ items: hasRecords ? [{ ...record, employeeId: 'employee-2' }] : [], total: hasRecords ? 1 : 0, page: 1, pageSize: 20, from: '2026-11-22', to: '2026-11-28', employee: { id: 'employee-2', fullName: 'Nisha Thapa', employeeCode: 'SG002', workEmail: 'nisha@example.test', status: 'Active' } })))
    page('/app/attendance/employees/employee-2', ['attendance.read.team'])
    expect(await screen.findByRole('heading', { name: 'Nisha Thapa' })).toBeInTheDocument()
    expect(screen.getByText('SG002')).toBeInTheDocument()
    expect(screen.getByText('nisha@example.test')).toBeInTheDocument()
    expect(screen.getByText('Active', { exact: true })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: user.displayName })).not.toBeInTheDocument()
    if (!hasRecords) expect(screen.getByText(/No attendance recorded in this range/)).toBeInTheDocument()
  })
  it.each(['/app/attendance', '/app/attendance/employees/employee-2'])('automatically loads seven server-selected days on %s', async path => {
    let received: URLSearchParams | undefined
    server.use(
      http.get('*/api/v1/attendance/current', () => HttpResponse.json({ record: null, openSessionId: null, canCheckIn: false, canCheckOut: false, officeStartTime: '09:00', officeEndTime: '17:00' })),
      http.get('*/api/v1/attendance/' + (path.endsWith('employee-2') ? 'employees/:id' : 'me'), ({ request }) => {
        received = new URL(request.url).searchParams
        return HttpResponse.json({ items: [{ ...record, workingDate: '2026-01-02' }], total: 1, page: 1, pageSize: 20, from: '2025-12-29', to: '2026-01-04' })
      }),
    )
    page(path, ['attendance.read.own', 'attendance.read.team'])
    expect(await screen.findByRole('heading', { name: '2083-01-02 BS' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('History from (BS)')).toHaveValue('2082-12-29'))
    await waitFor(() => expect(screen.getByLabelText('History to (BS, inclusive)')).toHaveValue('2083-01-04'))
    expect(received?.has('from')).toBe(false)
    expect(received?.has('to')).toBe(false)
  })
  it('asks for no check-in or check-out on a weekly day off', async () => {
    server.use(http.get('*/api/v1/attendance/current', () => HttpResponse.json({ record: null, openSessionId: null, canCheckIn: false, canCheckOut: false, officeStartTime: '09:00', officeEndTime: '17:00', weeklyOff: true })))
    page()
    expect(await screen.findByText('Weekly day off')).toBeInTheDocument()
    expect(screen.getByText(/counted as present/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /check (in|out)/i })).not.toBeInTheDocument()
  })
  it('retries a lost check-in response using the same UUID and no client identity or clock', async () => {
    const keys: string[] = []
    let checkedIn = false
    server.use(http.get('*/api/v1/attendance/current', () => HttpResponse.json({ record: checkedIn ? record : null, openSessionId: checkedIn ? 'work-1' : null, canCheckIn: !checkedIn, canCheckOut: checkedIn, officeStartTime: "09:00", officeEndTime: "17:00" })), http.post('*/api/v1/attendance/check-in', async ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key')!)
      expect(request.headers.get('X-CSRF-TOKEN')).toBe('test-csrf-token')
      expect(await request.json()).toEqual({})
      checkedIn = true
      return keys.length === 1 ? HttpResponse.error() : HttpResponse.json(record)
    }))
    page()
    await userEvent.click(await screen.findByRole('button', { name: 'Check in' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Retry check in' }))
    await screen.findByText('Checked in')
    expect(keys).toHaveLength(2)
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(keys[1]).toBe(keys[0])
    expect(screen.getByRole('button', { name: 'Check in' })).toBeDisabled()
  })
  it('enables checkout, requires a modal reason, and displays an existing pending request instead of duplicating it', async () => {
    let submitted: Record<string, unknown> | undefined
    let directCalls = 0
    server.use(
      http.get('*/api/v1/attendance/current', () => HttpResponse.json({ record, openSessionId: 'work-1', canCheckIn: false, canCheckOut: false, officeStartTime: '09:00', officeEndTime: '17:00', earlyCheckoutRequest: submitted ? { id: 'early-1', status: 'Pending', reason: submitted.reason, requestedOutUtc: '2026-11-26T18:00:00Z' } : null })),
      http.post('*/api/v1/attendance/check-out', () => { directCalls++; return HttpResponse.json(record) }),
      http.post('*/api/v1/attendance-corrections', async ({ request }) => {
        submitted = await request.json() as Record<string, unknown>
        return HttpResponse.json({ id: 'early-1', employeeId: user.employeeId, employeeCode: 'SG001', employeeName: user.displayName, workingDate: record.workingDate, sessionId: 'work-1', type: 'EarlyCheckOut', requestedInUtc: record.sessions[0]!.checkInAtUtc, requestedOutUtc: '2026-11-26T18:00:00Z', reason: submitted.reason, status: 'Pending', assignedApproverUserId: 'manager-1', isDelegated: false, version: 'AAAAAAAAAAE=', revision: 1, createdAtUtc: '2026-11-26T18:00:00Z', decisionAtUtc: null, decisionByUserId: null, remarks: null, appliedSessionId: null })
      }),
    )
    page()
    expect(await screen.findByText('Checked in')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check out' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Check out' }))
    expect(await screen.findByRole('dialog', { name: 'Request early checkout' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Send approval request' }))
    expect(await screen.findByText('Please explain why you need to leave early.')).toBeInTheDocument()
    expect(submitted).toBeUndefined()
    await userEvent.type(screen.getByLabelText('Reason for early checkout'), 'Medical appointment.')
    expect(screen.queryByText('Please explain why you need to leave early.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Send approval request' }))
    await screen.findByText(/Your early-checkout request has been submitted/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(submitted).toEqual({ workingDate: record.workingDate, sessionId: 'work-1', type: 'EarlyCheckOut', reason: 'Medical appointment.', requestedInUtc: null, requestedOutUtc: null })
    expect(directCalls).toBe(0)
    await userEvent.click(screen.getByRole('button', { name: 'Refresh attendance' }))
    await userEvent.click(screen.getByRole('button', { name: 'Check out' }))
    expect(await screen.findByText('Your early-checkout request is awaiting approval.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send approval request' })).not.toBeInTheDocument()
  })
  it('allows cancellation of the early-checkout modal without changing attendance', async () => {
    server.use(http.get('*/api/v1/attendance/current', () => HttpResponse.json({ record, openSessionId: 'work-1', canCheckIn: false, canCheckOut: false, officeStartTime: '09:00', officeEndTime: '17:00' })))
    page()
    await screen.findByText('Checked in')
    await userEvent.click(screen.getByRole('button', { name: 'Check out' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Checked in')).toBeInTheDocument()
  })
  it('records normal checkout directly at office end without an approval modal', async () => {
    let checkedOut = false
    server.use(http.get('*/api/v1/attendance/current', () => HttpResponse.json({ record, openSessionId: checkedOut ? null : 'work-1', canCheckIn: false, canCheckOut: !checkedOut, officeStartTime: '09:00', officeEndTime: '17:00' })), http.post('*/api/v1/attendance/check-out', () => { checkedOut = true; return HttpResponse.json(record) }))
    page()
    await screen.findByText('Checked in')
    await userEvent.click(screen.getByRole('button', { name: 'Check out' }))
    await screen.findByText('No open work session')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check out' })).toBeDisabled()
  })
  it('keeps check-in disabled before start time and after a completed checkout', async () => {
    let complete = false
    server.use(http.get('*/api/v1/attendance/current', () => HttpResponse.json({ record: complete ? { ...record, completeness: 'Complete' } : null, openSessionId: null, canCheckIn: false, canCheckOut: false, officeStartTime: '09:00', officeEndTime: '17:00' })))
    page()
    await screen.findByText('No open work session')
    expect(screen.getByRole('button', { name: 'Check in' })).toBeDisabled()
    complete = true
    await userEvent.click(screen.getByRole('button', { name: 'Refresh attendance' }))
    await screen.findByText('Attendance is complete for today. Another check-in is not allowed.')
    expect(screen.getByRole('button', { name: 'Check in' })).toBeDisabled()
  })
  it('picks a history date from the Nepali calendar', async () => {
    server.use(http.get('*/api/v1/calendar/metadata', () => HttpResponse.json({ minAd: '2020-01-01', maxAd: '2035-12-31', minBs: '2077-01-01', maxBs: '2092-12-30', todayAd: '2026-11-28', todayBs: '2083-11-28', timeZoneId: 'Asia/Kathmandu', months: [{ value: 11, name: 'Falgun' }] })))
    page('/app/attendance/employees/employee-2', ['attendance.read.team'])
    const from = screen.getByLabelText('History from (BS)')
    expect(screen.queryByRole('button', { name: 'Open Nepali calendar' })).not.toBeInTheDocument()
    await userEvent.hover(from)
    expect(screen.getByRole('group', { name: 'History from (BS) calendar' })).toBeInTheDocument()
    await userEvent.unhover(from)
    expect(screen.queryByRole('group', { name: 'History from (BS) calendar' })).not.toBeInTheDocument()
    await userEvent.click(from)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('group', { name: 'History from (BS) calendar' })).not.toBeInTheDocument()
    await userEvent.click(from)
    expect(await screen.findByText('Falgun 2083 BS')).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: '2083-11-05' }))
    await waitFor(() => expect(screen.getByLabelText('History from (BS)')).toHaveValue('2083-11-05'))
    expect(screen.queryByRole('group', { name: 'History from (BS) calendar' })).not.toBeInTheDocument()
  })
  it('loads another authorized employee history without providing clock controls', async () => {
    let query: URLSearchParams | undefined
    server.use(http.get('*/api/v1/attendance/employees/:id', ({ request }) => { query = new URL(request.url).searchParams; return HttpResponse.json({ items: [{ ...record, employeeId: 'employee-2' }], total: 1, page: 1, pageSize: 20 }) }))
    page('/app/attendance/employees/employee-2', ['attendance.read.team'])
    fireEvent.change(screen.getByLabelText('History from (BS)'), { target: { value: '2083-11-26' } })
    fireEvent.change(screen.getByLabelText('History to (BS, inclusive)'), { target: { value: '2083-11-27' } })
    await userEvent.click(screen.getByRole('button', { name: 'Load history' }))
    expect(await screen.findByRole('heading', { name: '2083-11-26 BS' })).toBeInTheDocument()
    expect(query?.get('from')).toBe('2026-11-26')
    expect(screen.queryByRole('button', { name: 'Check in' })).not.toBeInTheDocument()
    expect(screen.queryByText('Request correction')).not.toBeInTheDocument()
  })
  it('does not expose clock actions to an unlinked administrator', async () => {
    server.use(http.get('*/api/v1/people/employees', () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 })))
    page('/app/attendance', ['attendance.read.all'], null)
    expect(screen.getByText(/Clocking requires a linked employee profile/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check in' })).not.toBeInTheDocument()
  })
  it('shows a missed check-out as absent and links to a missing check-out correction', async () => {
    const missed = { ...record, completeness: 'MissedCheckOut', workedSeconds: 0, sessions: [{ ...record.sessions[0], checkOutAtUtc: null, missedCheckOutAtUtc: '2026-11-26T11:20:00Z' }] }
    server.use(
      http.get('*/api/v1/attendance/current', () => HttpResponse.json({ record: missed, openSessionId: null, canCheckIn: false, canCheckOut: false, officeStartTime: '09:00', officeEndTime: '17:00', checkOutDeadlineTime: '17:05' })),
      http.get('*/api/v1/attendance/me', () => HttpResponse.json({ items: [missed], total: 1, page: 1, pageSize: 20, from: '2026-11-20', to: '2026-11-26' })),
    )
    page()
    expect(await screen.findByText('You did not check out in time, so this day is marked absent.')).toBeInTheDocument()
    expect(screen.getByText(/Check out by 17:05/)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '2083-11-26 BS' })).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: 'Request missing check-out correction' })
    expect(links[0]).toHaveAttribute('href', '/app/attendance-corrections/new?type=MissingCheckOut&workingDate=2026-11-26&sessionId=work-1')
    expect(screen.getByRole('button', { name: 'Check in' })).toBeDisabled()
    expect(screen.queryByText('Attendance is complete for today. Another check-in is not allowed.')).not.toBeInTheDocument()
  })
})
