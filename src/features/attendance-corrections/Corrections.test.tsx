import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { meKey, type CurrentUser } from '../auth/api'
import { CorrectionDetailPage } from './CorrectionDetailPage'
import { NewCorrectionPage } from './CorrectionForm'
import type { Correction } from './api'

const owner: CurrentUser = { id: 'employee-user', employeeId: 'employee-1', displayName: 'Asha Sharma', email: 'asha@example.test', roles: ['Employee'], permissions: ['attendance.read.own', 'attendance.correction.create'], session: { id: 'session-1', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
const approver: CurrentUser = { ...owner, id: 'approver-user', employeeId: 'manager-employee', displayName: 'Admin Reviewer', roles: ['AdminHR'], permissions: ['attendance.correction.approve', 'attendance.correction.manage'] }
const correction: Correction = { id: 'correction-1', employeeId: 'employee-1', employeeCode: 'SG001', employeeName: 'Asha Sharma', workingDate: '2026-11-24', sessionId: 'work-1', type: 'IncorrectCheckIn', requestedInUtc: '2026-11-24T08:45:00Z', requestedOutUtc: '2026-11-24T17:00:00Z', reason: 'The recorded check-in needs review.', status: 'Pending', assignedApproverUserId: approver.id, isDelegated: false, version: 'AAAAAAAAAAE=', revision: 1, createdAtUtc: '2026-11-25T00:00:00Z', decisionAtUtc: null, decisionByUserId: null, remarks: null, appliedSessionId: null }
const originalValuesJson = JSON.stringify({ recordId: 'record-1', sessionId: 'work-1', checkInAtUtc: '2026-11-24T09:00:00Z', checkOutAtUtc: '2026-11-24T17:00:00Z' })
const detail = (request: Correction) => ({ request, originalValuesJson, history: [{ id: 'history-1', actorUserId: owner.id, action: 'Submitted', remarks: null, originalValuesJson, newValuesJson: null, createdAtUtc: correction.createdAtUtc }] })

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
  server.use(
    http.get('*/api/v1/attendance-corrections/policy', () => HttpResponse.json({ windowDays: 7, maximumSessionHours: 24 })),
    http.get('*/api/v1/attendance-corrections/correction-1', () => HttpResponse.json(detail(correction))),
    http.get('*/api/v1/attendance/me', () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 })),
  )
})

function page(path: string, user = owner) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, user)
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes><Route path="/app/attendance-corrections/new" element={<NewCorrectionPage />} /><Route path="/app/attendance-corrections/:id" element={<CorrectionDetailPage />} /></Routes></MemoryRouter></QueryClientProvider>)
}

describe('attendance correction workflow', () => {
  it('requires a reason for early checkout and submits no proposed timestamps', async () => {
    let submitted: Record<string, unknown> | undefined
    server.use(
      http.get('*/api/v1/attendance/me', () => HttpResponse.json({ items: [{ id: 'record-1', employeeId: owner.employeeId, workingDate: '2026-11-24', timeZoneId: 'Asia/Kathmandu', classification: 'Unclassified', completeness: 'Open', workedSeconds: 3600, breakSeconds: 0, version: 'AAAAAAAAAAE=', sessions: [{ id: 'work-1', checkInAtUtc: '2026-11-24T03:15:00Z', checkOutAtUtc: null, source: 'SelfService', version: 'AAAAAAAAAAE=', breaks: [] }] }], total: 1, page: 1, pageSize: 20 })),
      http.post('*/api/v1/attendance-corrections', async ({ request }) => { submitted = await request.json() as Record<string, unknown>; return HttpResponse.json({ ...correction, ...submitted, requestedInUtc: '2026-11-24T03:15:00Z' }) }),
    )
    page('/app/attendance-corrections/new?type=EarlyCheckOut&workingDate=2026-11-24&sessionId=work-1')
    await screen.findByText(/checkout is recorded automatically at the server time/)
    expect(screen.queryByLabelText('Requested check-in (Nepal time)')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Submit correction request' }))
    expect(await screen.findByText('Explain what needs correcting.')).toBeInTheDocument()
    expect(submitted).toBeUndefined()
    await userEvent.type(screen.getByLabelText('Reason and supporting explanation'), 'Medical appointment.')
    await userEvent.click(screen.getByRole('button', { name: 'Submit correction request' }))
    await waitFor(() => expect(submitted).toEqual({ workingDate: '2026-11-24', sessionId: 'work-1', type: 'EarlyCheckOut', requestedInUtc: null, requestedOutUtc: null, reason: 'Medical appointment.' }))
  })
  it('asks no time for a missed check-out because approval records the day end time', async () => {
    let submitted: Record<string, unknown> | undefined
    server.use(
      http.get('*/api/v1/attendance/me', () => HttpResponse.json({ items: [{ id: 'record-1', employeeId: owner.employeeId, workingDate: '2026-11-24', timeZoneId: 'Asia/Kathmandu', classification: 'Unclassified', completeness: 'MissedCheckOut', workedSeconds: 0, breakSeconds: 0, version: 'AAAAAAAAAAE=', sessions: [{ id: 'work-1', checkInAtUtc: '2026-11-24T03:15:00Z', checkOutAtUtc: null, missedCheckOutAtUtc: '2026-11-24T11:20:00Z', source: 'SelfService', version: 'AAAAAAAAAAE=', breaks: [] }] }], total: 1, page: 1, pageSize: 20 })),
      http.post('*/api/v1/attendance-corrections', async ({ request }) => { submitted = await request.json() as Record<string, unknown>; return HttpResponse.json({ ...correction, ...submitted, requestedInUtc: '2026-11-24T03:15:00Z', requestedOutUtc: '2026-11-24T11:15:00Z' }) }),
    )
    page('/app/attendance-corrections/new?type=MissingCheckOut&workingDate=2026-11-24&sessionId=work-1')
    await screen.findByText(/your check-out is recorded at that working day's end time/)
    expect(screen.queryByLabelText('Requested check-out (Nepal time, optional if left open)')).not.toBeInTheDocument()
    expect(await screen.findByRole('option', { name: /missed check-out/ })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Reason and supporting explanation'), 'I forgot to check out.')
    await userEvent.click(screen.getByRole('button', { name: 'Submit correction request' }))
    await waitFor(() => expect(submitted).toEqual({ workingDate: '2026-11-24', sessionId: 'work-1', type: 'MissingCheckOut', requestedInUtc: null, requestedOutUtc: null, reason: 'I forgot to check out.' }))
  })
  it('waits for the server policy and uses its configured limits and explicit UTC payload', async () => {
    let resolvePolicy!: () => void
    const policyReady = new Promise<void>(resolve => { resolvePolicy = resolve })
    let submitted: Record<string, unknown> | undefined
    server.use(
      http.get('*/api/v1/attendance-corrections/policy', async () => { await policyReady; return HttpResponse.json({ windowDays: 14, maximumSessionHours: 48 }) }),
      http.post('*/api/v1/attendance-corrections', async ({ request }) => {
        expect(request.headers.get('X-CSRF-TOKEN')).toBe('test-csrf-token')
        submitted = await request.json() as Record<string, unknown>
        return HttpResponse.json({ ...correction, ...submitted, sessionId: null, type: 'MissingFullDay' })
      }),
    )
    page('/app/attendance-corrections/new')
    expect(await screen.findByText('Loading correction policy…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit correction request' })).not.toBeInTheDocument()
    resolvePolicy()
    expect(await screen.findByText(/within 14 organization-local day/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Working date (AD, organization-local)'), { target: { value: '2026-11-24' } })
    fireEvent.change(screen.getByLabelText('Requested check-in (Nepal time)'), { target: { value: '2026-11-24T14:45:00' } })
    fireEvent.change(screen.getByLabelText('Requested check-out (Nepal time, optional if left open)'), { target: { value: '2026-11-25T20:45:00' } })
    await userEvent.type(screen.getByLabelText('Reason and supporting explanation'), 'Please review this thirty-hour proposal under the configured limit.')
    await userEvent.click(screen.getByRole('button', { name: 'Submit correction request' }))
    await waitFor(() => expect(submitted).toEqual({ workingDate: '2026-11-24', sessionId: null, type: 'MissingFullDay', requestedInUtc: '2026-11-24T09:00:00Z', requestedOutUtc: '2026-11-25T15:00:00Z', reason: 'Please review this thirty-hour proposal under the configured limit.' }))
    expect(submitted).not.toHaveProperty('employeeId')
  })

  it('does not expose a submission form when the policy cannot be loaded', async () => {
    server.use(http.get('*/api/v1/attendance-corrections/policy', () => new HttpResponse(null, { status: 503 })))
    page('/app/attendance-corrections/new')
    expect(await screen.findByRole('alert')).toHaveTextContent('The API is unavailable')
    expect(screen.getByRole('button', { name: 'Retry policy' })).toBeEnabled()
    expect(screen.queryByLabelText('Requested check-in (Nepal time)')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit correction request' })).not.toBeInTheDocument()
  })

  it('compares original and requested times, then reloads a stale decision before retrying with the new version', async () => {
    let current = correction
    const versions: string[] = []
    server.use(
      http.get('*/api/v1/attendance-corrections/correction-1', () => HttpResponse.json(detail(current))),
      http.post('*/api/v1/attendance-corrections/correction-1/approve', async ({ request }) => {
        const body = await request.json() as { version: string }
        versions.push(body.version)
        if (versions.length === 1) {
          current = { ...current, version: 'AAAAAAAAAAI=' }
          return HttpResponse.json({ code: 'concurrency_conflict', title: 'This request changed.' }, { status: 409, headers: { 'Content-Type': 'application/problem+json' } })
        }
        current = { ...current, status: 'Approved', version: 'AAAAAAAAAAM=', decisionByUserId: approver.id, decisionAtUtc: '2026-11-27T00:00:00Z', appliedSessionId: 'work-1' }
        return HttpResponse.json(current)
      }),
    )
    page('/app/attendance-corrections/correction-1', approver)
    const comparison = await screen.findByRole('table', { name: 'Recorded snapshot compared with requested times' })
    expect(within(comparison).getByText('24 Nov 2026, 14:45:00')).toBeInTheDocument()
    expect(within(comparison).getByText('24 Nov 2026, 14:30:00')).toBeInTheDocument()
    expect(screen.getByText('Asha Sharma (SG001)')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Decision'), 'approve')
    await userEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Reload the latest record')
    expect(screen.queryByText('Decision recorded: Approved.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reload request' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    await userEvent.selectOptions(screen.getByLabelText('Decision'), 'approve')
    await userEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    expect(await screen.findByText('Decision recorded: Approved.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByLabelText('Decision')).not.toBeInTheDocument())
    expect(versions).toEqual(['AAAAAAAAAAE=', 'AAAAAAAAAAI='])
  })

  it('requires an explanation for more information and records the assigned decision without applying attendance', async () => {
    let current = correction
    let submitted: unknown
    server.use(
      http.get('*/api/v1/attendance-corrections/correction-1', () => HttpResponse.json(detail(current))),
      http.post('*/api/v1/attendance-corrections/correction-1/more-information', async ({ request }) => {
        submitted = await request.json()
        current = { ...current, status: 'MoreInformationRequired', remarks: 'Explain the terminal issue.', version: 'AAAAAAAAAAI=' }
        return HttpResponse.json(current)
      }),
    )
    page('/app/attendance-corrections/correction-1', approver)
    await userEvent.selectOptions(await screen.findByLabelText('Decision'), 'more-information')
    expect(screen.getByRole('button', { name: 'Record decision' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Decision remarks'), 'Explain the terminal issue.')
    await userEvent.click(screen.getByRole('button', { name: 'Record decision' }))
    expect(await screen.findByText('Decision recorded: More Information Required.')).toBeInTheDocument()
    expect(submitted).toEqual({ version: correction.version, remarks: 'Explain the terminal issue.' })
    expect(current.appliedSessionId).toBeNull()
    await waitFor(() => expect(screen.queryByLabelText('Decision')).not.toBeInTheDocument())
  })

  it('lets the owner revise a more-information request against its current version', async () => {
    let current: Correction = { ...correction, status: 'MoreInformationRequired', remarks: 'Explain why the check-in should move.' }
    let revised: Record<string, unknown> | undefined
    server.use(
      http.get('*/api/v1/attendance-corrections/correction-1', () => HttpResponse.json(detail(current))),
      http.post('*/api/v1/attendance-corrections/correction-1/revise', async ({ request }) => {
        revised = await request.json() as Record<string, unknown>
        current = { ...current, reason: String(revised.reason), status: 'Pending', revision: 2, version: 'AAAAAAAAAAI=' }
        return HttpResponse.json(current)
      }),
    )
    page('/app/attendance-corrections/correction-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Revise requested information' }))
    const reason = await screen.findByLabelText('Reason and supporting explanation')
    await userEvent.clear(reason)
    await userEvent.type(reason, 'The terminal was unavailable when I arrived.')
    await userEvent.click(screen.getByRole('button', { name: 'Submit revised request' }))
    expect(await screen.findByText('Revised request submitted.')).toBeInTheDocument()
    expect(revised).toEqual({ version: correction.version, reason: 'The terminal was unavailable when I arrived.', requestedInUtc: correction.requestedInUtc, requestedOutUtc: correction.requestedOutUtc })
    expect(screen.queryByRole('button', { name: 'Revise requested information' })).not.toBeInTheDocument()
  })

  it('cancels an owner request without claiming an attendance change', async () => {
    let current = correction
    let body: unknown
    server.use(
      http.get('*/api/v1/attendance-corrections/correction-1', () => HttpResponse.json(detail(current))),
      http.post('*/api/v1/attendance-corrections/correction-1/cancel', async ({ request }) => {
        body = await request.json()
        current = { ...current, status: 'Cancelled', version: 'AAAAAAAAAAI=', decisionByUserId: owner.id }
        return HttpResponse.json(current)
      }),
    )
    page('/app/attendance-corrections/correction-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel correction request' }))
    expect(await screen.findByText('Correction request cancelled.')).toBeInTheDocument()
    expect(body).toEqual({ version: correction.version, remarks: null })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel correction request' })).not.toBeInTheDocument())
    expect(current.appliedSessionId).toBeNull()
  })

  it.each([
    { title: 'HR management alone', actor: { ...approver, permissions: ['attendance.correction.manage'] }, assigned: approver.id },
    { title: 'a manager with only the approve permission', actor: { ...approver, permissions: ['attendance.correction.approve'] }, assigned: approver.id },
    { title: 'self-approval even if the record claims assignment', actor: { ...owner, permissions: ['attendance.correction.create', 'attendance.correction.approve'] }, assigned: owner.id },
  ])('hides decision controls for $title', async ({ actor, assigned }) => {
    server.use(http.get('*/api/v1/attendance-corrections/correction-1', () => HttpResponse.json(detail({ ...correction, assignedApproverUserId: assigned }))))
    page('/app/attendance-corrections/correction-1', actor)
    await screen.findByRole('heading', { name: 'Recorded and proposed comparison' })
    expect(screen.queryByRole('heading', { name: 'Administrator decision' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Record decision' })).not.toBeInTheDocument()
  })
})
