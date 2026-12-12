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
import type { PayrollRunDetail } from './api'
import { PayrollRunPage } from './PayrollRunPage'
import { PayrollRunsPage } from './PayrollRunsPage'
import { PayslipPage } from './PayslipsPage'
import { SalaryPage } from './SalaryPage'

const session = { id: 's1', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' as const }
const hr: CurrentUser = { id: 'hr-user', employeeId: 'hr-employee', displayName: 'Hari HR', email: 'hr@example.test', roles: ['AdminHR'], permissions: ['salary.manage', 'salary.read.own'], session }
const admin: CurrentUser = { ...hr, id: 'admin-user', employeeId: null, displayName: 'Admin', roles: ['SuperAdmin'], permissions: ['salary.manage', 'payroll.approve'] }
const staff: CurrentUser = { ...hr, id: 'staff-user', employeeId: 'employee-1', displayName: 'Asha Sharma', roles: ['Employee'], permissions: ['salary.read.own'] }
const line: PayrollRunDetail['lines'][number] = { id: 'line-1', employeeId: 'employee-1', employeeCode: 'SG001', employeeName: 'Asha Sharma', paidDays: 30, absentDays: 0, unpaidLeaveDays: 0, basicMonthly: 30000, earnedBasic: 30000, allowances: 2000, includeFestival: false, festivalAmount: null, festival: 0, gross: 32000, ssfEmployee: 3300, ssfEmployer: 6000, cit: 0, tds: 0, otherDeductions: 0, totalDeductions: 3300, net: 28700,
  items: [{ kind: 'Earning', name: 'Basic salary', amount: 30000 }, { kind: 'Earning', name: 'Transport', amount: 2000 }, { kind: 'Deduction', name: 'SSF employee contribution', amount: 3300 }, { kind: 'Employer', name: 'SSF employer contribution', amount: 6000 }], warnings: [] }
const run: PayrollRunDetail['run'] = { id: 'run-1', bsYear: 2083, bsMonth: 7, fiscalYear: 2083, fromDate: '2026-10-18', toDate: '2026-11-16', monthDays: 30, status: 'Draft', warnings: ['No income tax slabs are configured for FY 2083/84, so TDS is 0 for everyone.'], employeeCount: 1, totalGross: 32000, totalNet: 28700, createdByUserId: 'hr-user', submittedByUserId: null, submittedAtUtc: null, approvedByUserId: null, approvedAtUtc: null, calculatedAtUtc: '2026-11-17T00:00:00Z', version: 'AAAAAAAAAAE=', monthEnded: true, needsRecalculation: false }
const detail = (overrides: Partial<typeof run> = {}, lineOverrides: Partial<typeof line> = {}): PayrollRunDetail => ({ run: { ...run, ...overrides }, lines: [{ ...line, ...lineOverrides }], history: [] })

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
  server.use(http.get('*/api/v1/calendar/convert', ({ request }) => {
    const params = new URL(request.url).searchParams; const bs = params.get('bs') ?? '2083-07-01'
    return HttpResponse.json({ ad: params.get('ad') ?? '2026-10-18', bs, bsYear: 2083, bsMonth: 7, bsDay: Number(bs.slice(-2)), daysInBsMonth: 30 })
  }))
})
function show(node: ReactNode, path: string, route: string, user: CurrentUser) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, user)
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes><Route path={route} element={node} /></Routes></MemoryRouter></QueryClientProvider>)
}

describe('payroll run', () => {
  it('shows the missing tax slab note and lets HR include the festival allowance in a draft', async () => {
    let body: unknown
    server.use(http.get('*/api/v1/payroll/runs/run-1', () => HttpResponse.json(detail())),
      http.post('*/api/v1/payroll/runs/run-1/employees/employee-1/festival', async ({ request }) => { body = await request.json(); return HttpResponse.json(detail({ version: 'AAAAAAAAAAI=' }, { includeFestival: true, festival: 30000, gross: 62000, net: 58700 })) }))
    show(<PayrollRunPage />, '/app/payroll/runs/run-1', '/app/payroll/runs/:id', hr)
    expect(await screen.findByText(/No income tax slabs are configured/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Include' }))
    await waitFor(() => expect(body).toEqual({ version: run.version, include: true, amount: null }))
    expect(await screen.findByText('NPR 58,700.00')).toBeInTheDocument()
  })
  it('does not offer approval to the person who submitted the run', async () => {
    server.use(http.get('*/api/v1/payroll/runs/run-1', () => HttpResponse.json(detail({ status: 'Submitted', submittedByUserId: 'admin-user' }))))
    show(<PayrollRunPage />, '/app/payroll/runs/run-1', '/app/payroll/runs/:id', admin)
    expect(await screen.findByText(/another administrator \(SuperAdmin or AdminHR\) must approve it/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve payroll' })).not.toBeInTheDocument()
  })
  it('explains to an approver that a draft must be submitted before Approve appears', async () => {
    server.use(http.get('*/api/v1/payroll/runs/run-1', () => HttpResponse.json(detail())))
    show(<PayrollRunPage />, '/app/payroll/runs/run-1', '/app/payroll/runs/:id', admin)
    expect(await screen.findByText(/Approve appears once the run is submitted/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit for approval' })).toBeEnabled()
  })
  it('disables submit and approve while the month is still open', async () => {
    server.use(http.get('*/api/v1/payroll/runs/run-1', () => HttpResponse.json(detail({ monthEnded: false }))))
    const first = show(<PayrollRunPage />, '/app/payroll/runs/run-1', '/app/payroll/runs/:id', hr)
    expect(await screen.findByText(/This month has not ended yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit for approval' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Recalculate' })).toBeEnabled()
    first.unmount()
    server.use(http.get('*/api/v1/payroll/runs/run-1', () => HttpResponse.json(detail({ status: 'Submitted', submittedByUserId: 'hr-user', monthEnded: false }))))
    show(<PayrollRunPage />, '/app/payroll/runs/run-1', '/app/payroll/runs/:id', admin)
    expect(await screen.findByRole('button', { name: 'Approve payroll' })).toBeDisabled()
  })
  it('asks for a recalculation when the draft was calculated before the month ended', async () => {
    let recalculated = false
    server.use(http.get('*/api/v1/payroll/runs/run-1', () => HttpResponse.json(detail({ needsRecalculation: true }))),
      http.post('*/api/v1/payroll/runs/run-1/recalculate', () => { recalculated = true; return HttpResponse.json(detail({ version: 'AAAAAAAAAAI=' })) }))
    show(<PayrollRunPage />, '/app/payroll/runs/run-1', '/app/payroll/runs/:id', hr)
    expect(await screen.findByText(/calculated before the month ended/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit for approval' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Recalculate now' }))
    await waitFor(() => expect(recalculated).toBe(true))
    expect(await screen.findByRole('button', { name: 'Submit for approval' })).toBeEnabled()
    expect(screen.queryByText(/calculated before the month ended/)).not.toBeInTheDocument()
  })
  it('refuses to create a draft for a month after the current BS month', async () => {
    let created = false
    server.use(http.get('*/api/v1/payroll/runs', () => HttpResponse.json({ items: [] })),
      http.get('*/api/v1/calendar/metadata', () => HttpResponse.json({ minAd: '2020-01-01', maxAd: '2035-12-31', minBs: '2076-09-16', maxBs: '2092-09-16', todayAd: '2026-12-07', todayBs: '2083-08-21', timeZoneId: 'Asia/Kathmandu', months: [] })),
      http.get('*/api/v1/payroll/settings*', () => HttpResponse.json({}, { status: 404 })),
      http.post('*/api/v1/payroll/runs', () => { created = true; return HttpResponse.json({}, { status: 500 }) }))
    show(<PayrollRunsPage />, '/app/payroll', '/app/payroll', hr)
    const month = await screen.findByLabelText('BS month')
    expect(screen.getByRole('button', { name: 'Create draft run' })).toBeEnabled()
    fireEvent.change(month, { target: { value: '9' } })
    expect(await screen.findByText(/can't be created for a future month/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create draft run' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('BS year'), { target: { value: '2084' } })
    fireEvent.change(month, { target: { value: '1' } })
    expect(screen.getByRole('button', { name: 'Create draft run' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('BS year'), { target: { value: '2083' } })
    fireEvent.change(month, { target: { value: '8' } })
    expect(screen.getByRole('button', { name: 'Create draft run' })).toBeEnabled()
    expect(created).toBe(false)
  })
  it('waits for the server before showing an approved run', async () => {
    let finish: (() => void) | undefined
    server.use(http.get('*/api/v1/payroll/runs/run-1', () => HttpResponse.json(detail({ status: 'Submitted', submittedByUserId: 'hr-user' }))),
      http.post('*/api/v1/payroll/runs/run-1/approve', async () => { await new Promise<void>(resolve => { finish = resolve }); return HttpResponse.json(detail({ status: 'Approved', submittedByUserId: 'hr-user', approvedByUserId: 'admin-user' })) }))
    show(<PayrollRunPage />, '/app/payroll/runs/run-1', '/app/payroll/runs/:id', admin)
    await userEvent.click(await screen.findByRole('button', { name: 'Approve payroll' }))
    await waitFor(() => expect(finish).toBeDefined())
    expect(screen.getByRole('button', { name: 'Approving…' })).toBeDisabled()
    expect(screen.queryByText(/Approved and locked/)).not.toBeInTheDocument()
    finish!()
    expect(await screen.findByText(/Approved and locked/)).toBeInTheDocument()
  })
})

describe('payslip', () => {
  it('itemizes earnings, deductions, employer contributions and net pay', async () => {
    server.use(http.get('*/api/v1/payroll/payslips/line-1', () => HttpResponse.json({ lineId: 'line-1', runId: 'run-1', bsYear: 2083, bsMonth: 7, fromDate: run.fromDate, toDate: run.toDate, monthDays: 30, runStatus: 'Approved', organizationName: 'SparklingGlam', approvedAtUtc: '2026-11-18T00:00:00Z', line })))
    show(<PayslipPage />, '/app/payslips/line-1', '/app/payslips/:lineId', staff)
    expect(await screen.findByRole('heading', { name: 'Payslip · Kartik 2083' })).toBeInTheDocument()
    expect(screen.getByText('Transport')).toBeInTheDocument()
    expect(screen.getByText('Net pay NPR 28,700.00')).toBeInTheDocument()
    expect(screen.getByText(/Employer contributions \(not deducted from your pay\): SSF employer contribution NPR 6,000.00/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Print or save as PDF' })).toBeInTheDocument()
  })
  it('shows absent days and unpaid leave separately', async () => {
    server.use(http.get('*/api/v1/payroll/payslips/line-1', () => HttpResponse.json({ lineId: 'line-1', runId: 'run-1', bsYear: 2083, bsMonth: 7, fromDate: run.fromDate, toDate: run.toDate, monthDays: 30, runStatus: 'Approved', organizationName: 'SparklingGlam', approvedAtUtc: '2026-11-18T00:00:00Z', line: { ...line, paidDays: 27, absentDays: 2, unpaidLeaveDays: 1 } })))
    show(<PayslipPage />, '/app/payslips/line-1', '/app/payslips/:lineId', staff)
    expect(await screen.findByText(/Paid days 27 of 30 · Absent \(unpaid\) 2 day\(s\) · Unpaid leave 1 day\(s\)/)).toBeInTheDocument()
  })
})

describe('salary structure', () => {
  it('validates amounts and saves a revision with SSF and allowances', async () => {
    let body: unknown
    server.use(http.get('*/api/v1/payroll/salary/employees', () => HttpResponse.json({ items: [{ employeeId: 'employee-1', employeeCode: 'SG001', employeeName: 'Asha Sharma', status: 'Active', current: null }] })),
      http.get('*/api/v1/payroll/salary/employees/employee-1/structures', () => HttpResponse.json({ items: [] })),
      http.post('*/api/v1/payroll/salary/employees/employee-1/structures', async ({ request }) => { body = await request.json(); return HttpResponse.json({ id: 's1', employeeId: 'employee-1', effectiveFrom: '2026-10-18', basicMonthly: 30000, ssfEnrolled: true, citMonthly: 0, taxStatus: 'Single', allowances: [{ name: 'Transport', amount: 2000 }], deductions: [], createdAtUtc: '2026-11-17T00:00:00Z' }) }))
    show(<SalaryPage />, '/app/salary', '/app/salary', hr)
    await userEvent.click(await screen.findByRole('button', { name: 'Set salary' }))
    fireEvent.change(screen.getByLabelText('Effective from (BS)'), { target: { value: '2083-07-01' } })
    await userEvent.type(screen.getByLabelText('Basic salary per month (NPR)'), '30,000')
    await userEvent.click(screen.getByRole('button', { name: 'Save salary revision' }))
    expect(await screen.findByText('Enter an amount in NPR with up to 2 decimals.')).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Basic salary per month (NPR)')); await userEvent.type(screen.getByLabelText('Basic salary per month (NPR)'), '30000')
    await userEvent.click(screen.getByLabelText('Enrolled in Social Security Fund (SSF)'))
    await userEvent.click(screen.getByRole('button', { name: 'Add allowance' }))
    await userEvent.type(screen.getByLabelText('Fixed allowances 1 name'), 'Transport'); await userEvent.type(screen.getByLabelText('Fixed allowances 1 amount (NPR)'), '2000')
    await userEvent.click(screen.getByRole('button', { name: 'Save salary revision' }))
    await waitFor(() => expect(body).toEqual({ effectiveFrom: '2026-10-18', basicMonthly: 30000, ssfEnrolled: true, citMonthly: null, taxStatus: 'Single', allowances: [{ name: 'Transport', amount: 2000 }], deductions: [] }))
  })
})
