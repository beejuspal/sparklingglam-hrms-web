import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { meKey, type CurrentUser } from '../auth/api'
import { BsDateField } from './BsDateField'
import { CalendarPage } from './CalendarPage'
import { SchedulingPage } from './SchedulingPage'

const user: CurrentUser = { id: 'user-1', employeeId: 'employee-1', displayName: 'Asha Sharma', email: 'asha@example.test', roles: ['Employee'], permissions: ['attendance.read.own', 'holiday.select.own'], session: { id: 'session-1', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
const metadata = { minAd: '1944-04-13', maxAd: '2043-04-13', minBs: '2001-01-01', maxBs: '2099-12-30', todayAd: '2026-11-28', todayBs: '2083-08-12', timeZoneId: 'Asia/Kathmandu', months: [] }
const conversion = (ad: string, bs = '2083-08-12') => ({ ad, bs, bsYear: 2083, bsMonth: 8, bsDay: Number(bs.slice(-2)), daysInBsMonth: 30 })
const day = { date: '2026-11-28', shiftRevisionId: null, shiftName: null, timeZoneId: 'Asia/Kathmandu', kind: 'Unconfigured', isPaid: null, holidayIds: [], holidayNames: [], selectedOptionalHolidayIds: [], optionalHolidayQuota: 0, detail: null, optionalHolidays: [] }
beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
  server.use(http.get('*/api/v1/calendar/metadata', () => HttpResponse.json(metadata)), http.get('*/api/v1/calendar/convert', ({ request }) => { const params = new URL(request.url).searchParams; return HttpResponse.json(conversion(params.get('ad') ?? (params.get('bs')?.endsWith('-01') ? '2026-11-17' : '2026-12-16'), params.get('bs') ?? '2083-08-12')) }), http.get('*/api/v1/scheduling/periods', () => HttpResponse.json({ items: [] })))
})
function renderPage(node: React.ReactNode, path = '/app/calendar', permissions = user.permissions, employeeId: string | null = user.employeeId) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, { ...user, permissions, employeeId })
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes><Route path="/app/calendar" element={node} /><Route path="/app/calendar/employees/:employeeId" element={node} /></Routes></MemoryRouter></QueryClientProvider>)
}
function DateHarness() { const [value, setValue] = useState(''); return <><BsDateField id="bs-date" label="Effective date (BS)" value={value} onChange={setValue} /><output aria-label="Canonical date">{value}</output></> }

describe('Bikram Sambat date entry', () => {
  it('keeps invalid dates out of canonical form state and clears the previous valid date while editing', async () => {
    server.use(http.get('*/api/v1/calendar/convert', ({ request }) => { const bs = new URL(request.url).searchParams.get('bs'); return bs === '2083-08-12' ? HttpResponse.json(conversion('2026-11-28')) : HttpResponse.json({ title: 'Invalid calendar date', detail: 'This date is outside the supported calendar.', code: 'invalid_calendar_date' }, { status: 400 }) }))
    renderPage(<DateHarness />)
    fireEvent.change(screen.getByLabelText('Effective date (BS)'), { target: { value: '2083-08-12' } })
    await waitFor(() => expect(screen.getByLabelText('Canonical date')).toHaveTextContent('2026-11-28'))
    fireEvent.change(screen.getByLabelText('Effective date (BS)'), { target: { value: '2083-08-99' } })
    expect(screen.getByLabelText('Canonical date')).toBeEmptyDOMElement()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText('Canonical date')).toBeEmptyDOMElement()
  })
  it('does not restore an older conversion when a later edit has already completed', async () => {
    let finishFirst: (() => void) | undefined
    server.use(http.get('*/api/v1/calendar/convert', async ({ request }) => { const bs = new URL(request.url).searchParams.get('bs')!; if (bs.endsWith('-12')) await new Promise<void>(resolve => { finishFirst = resolve }); return HttpResponse.json(conversion(bs.endsWith('-12') ? '2026-11-28' : '2026-11-29', bs)) }))
    renderPage(<DateHarness />)
    fireEvent.change(screen.getByLabelText('Effective date (BS)'), { target: { value: '2083-08-12' } })
    await waitFor(() => expect(finishFirst).toBeDefined())
    fireEvent.change(screen.getByLabelText('Effective date (BS)'), { target: { value: '2083-08-13' } })
    await waitFor(() => expect(screen.getByLabelText('Canonical date')).toHaveTextContent('2026-11-29'))
    finishFirst!()
    await waitFor(() => expect(screen.getByLabelText('Effective date (BS)')).toHaveValue('2083-08-13'))
    expect(screen.getByLabelText('Canonical date')).toHaveTextContent('2026-11-29')
  })
})

describe('work calendar', () => {
  it('keeps optional holiday actions hidden for own read-only calendar access', async () => {
    server.use(http.get('*/api/v1/scheduling/me/calendar', () => HttpResponse.json({ employeeId: user.employeeId, from: '2026-11-17', to: '2026-12-16', days: [day] })))
    renderPage(<CalendarPage />, '/app/calendar', ['attendance.read.own'])
    expect(await screen.findByText('No shift configured')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Optional holidays' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Leave-year period' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Select optional holiday' })).not.toBeInTheDocument()
  })
  it.each(['/app/calendar', '/app/calendar/employees/employee-1'])('hides employee identity for own calendar at %s and leaves periods unconfigured', async path => {
    const result = { employeeId: user.employeeId, employee: { id: user.employeeId, fullName: user.displayName, employeeCode: 'SG001', workEmail: user.email, status: 'Active' }, from: '2026-11-17', to: '2026-12-16', days: [day] }
    server.use(http.get('*/api/v1/scheduling/me/calendar', () => HttpResponse.json(result)), http.get('*/api/v1/scheduling/employees/:id/calendar', () => HttpResponse.json(result)))
    renderPage(<CalendarPage />, path)
    expect(await screen.findByText('No shift configured')).toBeInTheDocument()
    expect(screen.queryByText('Viewing calendar for')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: user.displayName })).not.toBeInTheDocument()
    expect(await screen.findByText(/HR must configure a leave-year period/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Select optional holiday' })).not.toBeInTheDocument()
  })
  it('identifies another employee and lets a manager search only the team scope', async () => {
    let scope: string | null = null
    server.use(http.get('*/api/v1/people/employees', ({ request }) => { scope = new URL(request.url).searchParams.get('scope'); return HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }) }), http.get('*/api/v1/scheduling/employees/:id/calendar', () => HttpResponse.json({ employeeId: 'employee-2', employee: { id: 'employee-2', fullName: 'Nisha Thapa', employeeCode: 'SG002', workEmail: 'nisha@example.test', status: 'Active' }, from: '2026-11-17', to: '2026-12-16', days: [day] })))
    renderPage(<CalendarPage />, '/app/calendar/employees/employee-2', ['attendance.read.team'])
    expect(await screen.findByRole('heading', { name: 'Nisha Thapa' })).toBeInTheDocument()
    expect(screen.getByText('SG002 · nisha@example.test')).toBeInTheDocument()
    expect(scope).toBe('team')
    expect(screen.queryByText('Your holiday choices')).not.toBeInTheDocument()
  })
  it('does not expose scheduling management to an employee', () => {
    renderPage(<SchedulingPage />)
    expect(screen.getByRole('heading', { name: 'Access unavailable' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add shift' })).not.toBeInTheDocument()
  })
  it('requires a configured leave period and sends only the chosen optional holiday occurrence', async () => {
    let submitted: unknown
    const optionalDay = { ...day, kind: 'WorkingDay', shiftRevisionId: 'revision-1', shiftName: 'Morning', optionalHolidayQuota: 2, optionalHolidays: [{ id: 'holiday-1', name: 'Personal holiday', isPaid: true }] }
    const result = { employeeId: user.employeeId, from: '2026-11-17', to: '2026-12-16', days: [optionalDay] }
    server.use(
      http.get('*/api/v1/scheduling/me/calendar', () => HttpResponse.json(result)),
      http.get('*/api/v1/scheduling/periods', () => HttpResponse.json({ items: [{ id: 'period-1', kind: 'Leave', name: 'Approved leave year', from: '2026-04-14', to: '2027-04-14', version: 'version-1' }] })),
      http.get('*/api/v1/scheduling/me/optional-holidays', () => HttpResponse.json({ items: [] })),
      http.post('*/api/v1/scheduling/me/optional-holidays', async ({ request }) => { submitted = await request.json(); return HttpResponse.json({ id: 'selection-1', holidayId: 'holiday-1', date: '2026-11-28', periodId: 'period-1', status: 'Selected', version: 'version-1' }) }),
    )
    renderPage(<CalendarPage />)
    await screen.findByText('Optional holidays', { exact: true })
    expect(screen.queryByRole('button', { name: 'Select optional holiday' })).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Leave-year period'), await screen.findByRole('option', { name: 'Approved leave year' }))
    const select = await screen.findByRole('button', { name: 'Select optional holiday' })
    await waitFor(() => expect(select).toBeEnabled())
    await userEvent.click(select)
    expect(await screen.findByText('Optional holiday selected.')).toBeInTheDocument()
    expect(submitted).toEqual({ holidayId: 'holiday-1', date: '2026-11-28', periodId: 'period-1' })
  })
  it('does not assume working days or numeric business rules in a new shift', async () => {
    server.use(http.get('*/api/v1/scheduling/shifts', () => HttpResponse.json({ items: [] })))
    renderPage(<SchedulingPage />, '/app/calendar', ['scheduling.manage'])
    await userEvent.click(await screen.findByRole('button', { name: 'Add shift' }))
    expect(screen.getAllByRole('checkbox').filter(input => (input as HTMLInputElement).checked)).toHaveLength(1)
    expect(screen.getByLabelText('Monday')).not.toBeChecked()
    expect(screen.getByLabelText('Saturday')).not.toBeChecked()
    expect(screen.queryByLabelText('Minimum full day (minutes)')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Optional holidays per leave period')).toHaveValue('')
  })
})

