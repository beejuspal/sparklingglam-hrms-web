import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { meKey, type CurrentUser } from '../auth/api'
import { NewLeaveRequestPage } from './LeaveForm'
import { LeavePage } from './LeavePage'
import { LeaveRequestPage } from './LeaveRequestPage'
import type { LeaveRequest } from './api'

const owner: CurrentUser = { id: 'owner-user', employeeId: 'employee-1', displayName: 'Asha Sharma', email: 'asha@example.test', roles: ['Employee'], permissions: ['leave.read.own', 'leave.request.create'], session: { id: 's1', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
const manager: CurrentUser = { ...owner, id: 'manager-user', employeeId: 'manager-employee', roles: ['AdminHR'], permissions: ['leave.read.all', 'leave.request.approve', 'leave.request.manage'] }
const request: LeaveRequest = { id: 'request-1', employeeId: 'employee-1', employeeCode: 'SG001', employeeName: owner.displayName, startDate: '2026-11-28', endDate: '2026-11-28', dayPart: 'Full', requestedDays: 1, workingDays: null, reason: 'Family appointment.', status: 'Pending', assignedApproverUserId: null, attachmentId: null, version: 'AAAAAAAAAAE=', createdAtUtc: '2026-11-27T01:00:00Z', decisionAtUtc: null, decisionByUserId: null, remarks: null, warnings: ['Working calendar is not configured.'] }
const day = { date: '2026-11-28', dayPart: 'Full', requestedUnits: 1, workingUnits: null, calendarKind: 'Unconfigured' }
const quote = { employeeId: owner.employeeId, startDate: request.startDate, endDate: request.endDate, dayPart: 'Full', requestedDays: 1, workingDays: null, warnings: request.warnings, days: [day] }
const types = [{ id: 'type-casual', code: 'CL', name: 'Casual Leave', exceedPolicy: 'Block', isActive: true, isPaid: true }, { id: 'type-sick', code: 'SL', name: 'Sick Leave', exceedPolicy: 'Block', isActive: true, isPaid: true }, { id: 'type-bereavement', code: 'BL', name: 'Bereavement Leave', exceedPolicy: 'Warn', isActive: true, isPaid: true }]
const balances = [{ fiscalYear: 2083, fiscalYearLabel: '2083/84', entitlement: 12, used: 11.5, pending: 0, remaining: 0.5, byType: [{ leaveTypeId: 'type-casual', name: 'Casual Leave', used: 7, pending: 0, isPaid: true }, { leaveTypeId: 'type-sick', name: 'Sick Leave', used: 4.5, pending: 0, isPaid: true }] }]
const detail = (value = request) => ({ request: value, days: [day], history: [{ id: 'h1', actorUserId: owner.id, action: 'Submitted', remarks: null, createdAtUtc: request.createdAtUtc }] })

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
  server.use(http.get('*/api/v1/leave/types', () => HttpResponse.json({ items: types })), http.get('*/api/v1/leave/me/balances', () => HttpResponse.json({ items: balances })), http.get('*/api/v1/leave/requests', () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 })), http.get('*/api/v1/leave/requests/request-1', () => HttpResponse.json(detail())), http.get('*/api/v1/calendar/convert', ({ request: incoming }) => {
    const params = new URL(incoming.url).searchParams; const bs = params.get('bs') ?? '2083-08-12'
    return HttpResponse.json({ ad: params.get('ad') ?? (bs.endsWith('-13') ? '2026-11-29' : '2026-11-28'), bs, bsYear: 2083, bsMonth: 8, bsDay: Number(bs.slice(-2)), daysInBsMonth: 30 })
  }))
})
function show(node: ReactNode, path = '/app/leave', user = owner) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, user)
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes><Route path="/app/leave" element={node} /><Route path="/app/leave/new" element={node} /><Route path="/app/leave/requests/:id" element={path.endsWith('/new') ? <h1>Saved leave request</h1> : node} /></Routes></MemoryRouter></QueryClientProvider>)
}
async function fillDates(type = 'type-casual') {
  await userEvent.selectOptions(await screen.findByLabelText('Leave type'), await screen.findByRole('option', { name: types.find(item => item.id === type)?.name }))
  fireEvent.change(screen.getByLabelText('Start date (BS, inclusive)'), { target: { value: '2083-08-12' } })
  fireEvent.change(screen.getByLabelText('End date (BS, inclusive)'), { target: { value: '2083-08-12' } })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Preview dates' })).toBeEnabled())
}

describe('simple leave requests', () => {
  it('loads own requests with the yearly balance but without leave-type administration or an own identity card', async () => {
    let scope: string | null = null
    server.use(http.get('*/api/v1/leave/requests', ({ request: incoming }) => { scope = new URL(incoming.url).searchParams.get('scope'); return HttpResponse.json({ items: [request], total: 1, page: 1, pageSize: 20 }) }))
    show(<LeavePage />)
    expect(await screen.findByRole('link', { name: 'Review request' })).toBeInTheDocument()
    expect(scope).toBe('own')
    expect(screen.queryByText(owner.displayName)).not.toBeInTheDocument()
    expect(await screen.findByText('My leave balance · FY 2083/84')).toBeInTheDocument()
    expect(screen.queryByText(/Yearly leave allowance/)).not.toBeInTheDocument()
    expect(screen.getByText(/Rejected dates remain normal working dates/)).toBeInTheDocument()
  })
  it('submits dates and reason without a quote or configured calendar and reuses the unchanged retry key', async () => {
    const bodies: Record<string, unknown>[] = []
    server.use(http.post('*/api/v1/leave/requests', async ({ request: incoming }) => { bodies.push(await incoming.json() as Record<string, unknown>); return bodies.length === 1 ? HttpResponse.json({}, { status: 503 }) : HttpResponse.json(request) }))
    show(<NewLeaveRequestPage />, '/app/leave/new')
    await fillDates(); await userEvent.type(screen.getByLabelText('Reason for leave'), request.reason)
    await userEvent.click(screen.getByRole('button', { name: 'Submit leave request' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Submit leave request' }))
    expect(await screen.findByRole('heading', { name: 'Saved leave request' })).toBeInTheDocument()
    expect(bodies).toHaveLength(2); expect(bodies[0]).toEqual(bodies[1])
    expect(bodies[0]).toEqual({ startDate: request.startDate, endDate: request.endDate, dayPart: 'Full', reason: request.reason, attachmentId: null, leaveTypeId: 'type-casual', idempotencyKey: expect.any(String) })
  })
  it('clears an advisory preview after a BS date change without blocking a valid full-day range', async () => {
    server.use(http.post('*/api/v1/leave/quote', () => HttpResponse.json(quote)))
    show(<NewLeaveRequestPage />, '/app/leave/new'); await fillDates()
    await userEvent.click(screen.getByRole('button', { name: 'Preview dates' }))
    expect(await screen.findByRole('heading', { name: 'Date preview' })).toBeInTheDocument()
    expect(screen.getByText('Working-day count is unavailable. You can still submit this request.')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Reason for leave'), request.reason)
    fireEvent.change(screen.getByLabelText('End date (BS, inclusive)'), { target: { value: '2083-08-13' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Submit leave request' })).toBeEnabled())
    expect(screen.queryByRole('heading', { name: 'Date preview' })).not.toBeInTheDocument()
  })
  it('explains why a half-day request cannot span multiple dates', async () => {
    show(<NewLeaveRequestPage />, '/app/leave/new'); await fillDates()
    fireEvent.change(screen.getByLabelText('End date (BS, inclusive)'), { target: { value: '2083-08-13' } })
    await userEvent.selectOptions(screen.getByLabelText('Day part'), 'AM')
    expect(await screen.findByRole('alert')).toHaveTextContent('AM or PM half-day leave must use one date.')
    expect(screen.getByRole('button', { name: 'Submit leave request' })).toBeDisabled()
  })
  it('locks dates, reason and evidence while submission is in flight', async () => {
    let finish: (() => void) | undefined
    server.use(http.post('*/api/v1/leave/requests', async () => { await new Promise<void>(resolve => { finish = resolve }); return HttpResponse.json(request) }))
    show(<NewLeaveRequestPage />, '/app/leave/new'); await fillDates(); await userEvent.type(screen.getByLabelText('Reason for leave'), request.reason)
    await userEvent.click(screen.getByRole('button', { name: 'Submit leave request' })); await waitFor(() => expect(finish).toBeDefined())
    for (const label of ['Start date (BS, inclusive)', 'End date (BS, inclusive)', 'Day part', 'Reason for leave', 'Document']) expect(screen.getByLabelText(label)).toBeDisabled()
    finish!(); expect(await screen.findByRole('heading', { name: 'Saved leave request' })).toBeInTheDocument()
  })
  it('rejects unsupported evidence before upload', async () => {
    let uploads = 0
    server.use(http.post('*/api/v1/leave/evidence', () => { uploads++; return HttpResponse.json({}) }))
    show(<NewLeaveRequestPage />, '/app/leave/new')
    await userEvent.upload(screen.getByLabelText('Document'), new File(['private'], 'evidence.jpg', { type: 'image/jpeg' }), { applyAccept: false })
    await userEvent.click(screen.getByRole('button', { name: 'Upload document' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a PDF or PNG document up to 1 MB.'); expect(uploads).toBe(0)
  })
  it('shows the yearly balance and blocks a casual request beyond it', async () => {
    server.use(http.post('*/api/v1/leave/quote', () => HttpResponse.json({ ...quote, warnings: ['This request is more than your remaining yearly leave balance and cannot be submitted.'], balances, exceedsBalance: true })))
    show(<NewLeaveRequestPage />, '/app/leave/new')
    expect(await screen.findByRole('heading', { name: 'My leave balance · FY 2083/84' })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: 'Casual Leave 7 0' })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: 'Sick Leave 4.5 0' })).toBeInTheDocument()
    await fillDates(); await userEvent.type(screen.getByLabelText('Reason for leave'), request.reason)
    await userEvent.click(screen.getByRole('button', { name: 'Preview dates' }))
    expect(await screen.findByText(/more than your remaining yearly leave balance and cannot/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit leave request' })).toBeDisabled()
  })
  it('offers unpaid leave outside the pool and never blocks it on the balance', async () => {
    const unpaid = { id: 'type-unpaid', code: 'UL', name: 'Unpaid Leave', exceedPolicy: 'Block', isActive: true, isPaid: false }
    server.use(http.get('*/api/v1/leave/types', () => HttpResponse.json({ items: [...types, unpaid] })),
      http.get('*/api/v1/leave/me/balances', () => HttpResponse.json({ items: [{ ...balances[0]!, byType: [...balances[0]!.byType, { leaveTypeId: 'type-unpaid', name: 'Unpaid Leave', used: 3, pending: 0, isPaid: false }] }] })),
      http.post('*/api/v1/leave/quote', () => HttpResponse.json({ ...quote, warnings: ['Unpaid leave does not use your yearly leave balance. Approved days are deducted from salary.'], exceedsBalance: false })))
    show(<NewLeaveRequestPage />, '/app/leave/new')
    expect(await screen.findByRole('row', { name: /Unpaid Leave.*unpaid, not from the pool.*3 0/ })).toBeInTheDocument()
    await userEvent.selectOptions(await screen.findByLabelText('Leave type'), await screen.findByRole('option', { name: 'Unpaid Leave (not paid)' }))
    expect(screen.getByText(/If approved, these days are deducted from your salary/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Start date (BS, inclusive)'), { target: { value: '2083-08-12' } })
    fireEvent.change(screen.getByLabelText('End date (BS, inclusive)'), { target: { value: '2083-08-12' } })
    await userEvent.type(screen.getByLabelText('Reason for leave'), request.reason)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Preview dates' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Preview dates' }))
    expect(await screen.findByText(/Approved days are deducted from salary/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit leave request' })).toBeEnabled()
  })
  it('allows bereavement leave beyond the balance with a warning', async () => {
    server.use(http.post('*/api/v1/leave/quote', () => HttpResponse.json({ ...quote, warnings: ['This request is more than your remaining yearly leave balance. Bereavement Leave can still be submitted for review.'], exceedsBalance: true })))
    show(<NewLeaveRequestPage />, '/app/leave/new')
    await fillDates('type-bereavement'); await userEvent.type(screen.getByLabelText('Reason for leave'), request.reason)
    await userEvent.click(screen.getByRole('button', { name: 'Preview dates' }))
    expect(await screen.findByText(/Bereavement Leave can still be submitted for review/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit leave request' })).toBeEnabled()
  })
  it('lets HR change the one yearly allowance shared by all leave types', async () => {
    let body: unknown
    server.use(http.get('*/api/v1/leave/allowance', () => HttpResponse.json({ yearlyDays: 12, version: 'AAAAAAAAAAE=' })),
      http.post('*/api/v1/leave/allowance', async ({ request: incoming }) => { body = await incoming.json(); return HttpResponse.json({ yearlyDays: 15, version: 'AAAAAAAAAAI=' }) }))
    show(<LeavePage />, '/app/leave', { ...owner, permissions: [...owner.permissions, 'leave.manage'] })
    const input = await screen.findByLabelText('Leave days per year')
    expect(input).toHaveValue('12')
    await userEvent.clear(input); await userEvent.type(input, '15')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(body).toEqual({ yearlyDays: 15, version: 'AAAAAAAAAAE=' }))
  })
})

describe('simple leave review', () => {
  it('lets an administrator review and waits for persistence', async () => {
    let finish: (() => void) | undefined; let body: unknown; let current = request
    server.use(http.get('*/api/v1/leave/requests/request-1', () => HttpResponse.json(detail(current))), http.post('*/api/v1/leave/requests/request-1/approve', async ({ request: incoming }) => { body = await incoming.json(); await new Promise<void>(resolve => { finish = resolve }); current = { ...request, status: 'Approved', version: 'AAAAAAAAAAI=' }; return HttpResponse.json(current) }))
    show(<LeaveRequestPage />, '/app/leave/requests/request-1', manager)
    expect(await screen.findByRole('heading', { name: owner.displayName })).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Decision'), 'approve'); await userEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    await waitFor(() => expect(finish).toBeDefined()); expect(screen.getByRole('button', { name: 'Recording decision…' })).toBeDisabled()
    expect(screen.queryByText('Decision recorded: Approved.')).not.toBeInTheDocument()
    finish!(); expect(await screen.findByText('Decision recorded: Approved.')).toBeInTheDocument()
    expect(body).toEqual({ version: request.version, remarks: null })
  })
  it('never offers self-approval and approved requests have no cancellation or reversal controls', async () => {
    server.use(http.get('*/api/v1/leave/requests/request-1', () => HttpResponse.json(detail({ ...request, status: 'Approved' }))))
    show(<LeaveRequestPage />, '/app/leave/requests/request-1', { ...owner, permissions: [...owner.permissions, 'leave.request.approve'] })
    expect(await screen.findByRole('heading', { name: 'Reason for leave' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Decision')).not.toBeInTheDocument(); expect(screen.queryByRole('button', { name: /cancel|revers/i })).not.toBeInTheDocument()
  })
  it('hides self-approval on a pending request even when the owner has approval permission', async () => {
    show(<LeaveRequestPage />, '/app/leave/requests/request-1', { ...owner, permissions: [...owner.permissions, 'leave.request.approve'] })
    expect(await screen.findByRole('button', { name: 'Cancel pending request' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Decision')).not.toBeInTheDocument()
  })
  it('lets an administrator cancel approved leave only with a reason', async () => {
    let body: unknown; let current: LeaveRequest = { ...request, status: 'Approved' }
    server.use(http.get('*/api/v1/leave/requests/request-1', () => HttpResponse.json(detail(current))), http.get('*/api/v1/leave/requests/request-1/deliveries', () => HttpResponse.json({ items: [] })), http.post('*/api/v1/leave/requests/request-1/cancel', async ({ request: incoming }) => { body = await incoming.json(); current = { ...current, status: 'Cancelled', version: 'AAAAAAAAAAI=' }; return HttpResponse.json(current) }))
    show(<LeaveRequestPage />, '/app/leave/requests/request-1', manager)
    const cancel = await screen.findByRole('button', { name: 'Cancel approved leave' })
    expect(cancel).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Reason for cancelling'), 'Employee came to work.')
    await userEvent.click(cancel)
    expect(await screen.findByText('Approved leave cancelled. The days are back in the balance.')).toBeInTheDocument()
    expect(body).toEqual({ version: request.version, remarks: 'Employee came to work.' })
  })
  it('does not offer an employee a way to cancel their own approved leave', async () => {
    server.use(http.get('*/api/v1/leave/requests/request-1', () => HttpResponse.json(detail({ ...request, status: 'Approved' }))))
    show(<LeaveRequestPage />, '/app/leave/requests/request-1')
    await screen.findByText('Family appointment.')
    expect(screen.queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()
  })
  it('keeps rejection independent of absence and unpaid classifications', async () => {
    server.use(http.get('*/api/v1/leave/requests/request-1', () => HttpResponse.json(detail({ ...request, status: 'Rejected', remarks: 'Please attend work.' }))))
    show(<LeaveRequestPage />, '/app/leave/requests/request-1')
    expect(await screen.findByText(/The dates remain normal working dates/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Decision')).not.toBeInTheDocument()
  })
  it('does not report approval success for a stale version', async () => {
    server.use(http.post('*/api/v1/leave/requests/request-1/approve', () => HttpResponse.json({ title: 'Reload before deciding.', code: 'concurrency_conflict' }, { status: 409, headers: { 'Content-Type': 'application/problem+json' } })), http.get('*/api/v1/leave/requests/request-1/deliveries', () => HttpResponse.json({ items: [] })))
    show(<LeaveRequestPage />, '/app/leave/requests/request-1', manager); await screen.findByLabelText('Decision')
    await userEvent.selectOptions(screen.getByLabelText('Decision'), 'approve'); await userEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Reload before deciding.'); expect(screen.queryByText('Decision recorded: Approved.')).not.toBeInTheDocument()
  })
  it('limits delivery recovery to HR and sends the reviewed version with a reason', async () => {
    let body: unknown
    let failed = true
    server.use(http.get('*/api/v1/leave/requests/request-1/deliveries', () => HttpResponse.json({ items: [{ id: 'delivery-1', status: failed ? 'Failed' : 'Pending', attemptCount: failed ? 8 : 0, safeFailureCode: failed ? 'delivery-unavailable' : null, sentAtUtc: null }] })), http.post('*/api/v1/leave/requests/request-1/retry-notifications', async ({ request: incoming }) => { body = await incoming.json(); failed = false; return HttpResponse.json({ retried: 1 }) }))
    show(<LeaveRequestPage />, '/app/leave/requests/request-1', { ...manager, permissions: ['leave.read.all', 'leave.request.manage'] })
    const retry = await screen.findByRole('button', { name: 'Retry failed notifications' })
    expect(retry).toBeDisabled(); await userEvent.type(screen.getByLabelText('Email retry reason'), 'SMTP settings corrected.')
    await userEvent.click(retry)
    expect(await screen.findByText('1 failed notification(s) scheduled for retry.')).toBeInTheDocument()
    expect(body).toEqual({ version: request.version, remarks: 'SMTP settings corrected.' })
  })
})
