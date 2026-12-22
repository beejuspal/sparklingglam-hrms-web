import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { meKey, type CurrentUser } from '../auth/api'
import { EmployeeDetailPage } from './EmployeeDetailPage'
import { NewEmployeePage } from './EmployeeForm'
import { EmployeesPage } from './EmployeesPage'
import { LookupPage } from './LookupPage'

const employee = { id: 'employee-1', userId: 'user-1', employeeCode: 'SG001', firstName: 'Asha', lastName: 'Sharma', workEmail: 'asha@example.test', phone: '12345', joiningDate: '2026-01-01', leavingDate: null, status: 'Active', version: 'AQIDBA==' }
const lookup = { id: 'lookup-1', code: 'ENG', name: 'Engineering', isActive: true, parentDepartmentId: null, address: null, version: 'AQIDBA==' }
const user: CurrentUser = { id: 'admin-1', employeeId: null, displayName: 'HR Admin', email: 'hr@example.test', roles: ['AdminHR'], permissions: ['employees.read', 'employees.create', 'employees.update'], session: { id: 'session-1', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
  server.use(http.get('*/api/v1/people/lookups/:kind', () => HttpResponse.json({ items: [lookup] })), http.get('*/api/v1/people/employees/:id/photo', () => new HttpResponse(null, { status: 404 })))
})
function page(path: string, permissions = user.permissions, employeeId: string | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, { ...user, permissions, employeeId })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes><Route path="/app/employees" element={<EmployeesPage />} /><Route path="/app/employees/new" element={<NewEmployeePage />} /><Route path="/app/employees/:id" element={<EmployeeDetailPage />} /><Route path="/app/organization" element={<LookupPage />} /></Routes></MemoryRouter></QueryClientProvider>)
}
describe('employee management', () => {
  it('shows an employee their own emergency contact without HR edit controls', async () => {
    const emergencyContact = { name: 'Sita Sharma', relationship: 'Sibling', phone: '98765' }
    server.use(http.get('*/api/v1/people/employees/:id', () => HttpResponse.json({ ...employee, emergencyContact })), http.get('*/api/v1/people/employees/:id/assignments', () => HttpResponse.json({ employment: [], managers: [] })))
    page('/app/employees/employee-1', ['employees.read.own'], employee.id)
    expect(await screen.findByRole('heading', { name: 'Emergency contact' })).toBeInTheDocument()
    expect(screen.getByText('Sita Sharma')).toBeInTheDocument()
    expect(screen.getByText('Sibling')).toBeInTheDocument()
    expect(screen.getByText('98765')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit employee' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload photo' })).not.toBeInTheDocument()
  })
  it('shows HR that an active employee has a deactivated sign-in', async () => {
    server.use(http.get('*/api/v1/people/employees', () => HttpResponse.json({ items: [{ ...employee, signInDeactivated: true }], total: 1, page: 1, pageSize: 20 })))
    page('/app/employees')
    expect(await screen.findByText('Sign-in deactivated')).toBeInTheDocument()
  })
  it('limits the scope picker and hides create controls for an employee', async () => {
    let scope = ''
    server.use(http.get('*/api/v1/people/employees', ({ request }) => { scope = new URL(request.url).searchParams.get('scope')!; return HttpResponse.json({ items: [employee], total: 1, page: 1, pageSize: 20 }) }))
    page('/app/employees', ['employees.read.own'])
    expect(await screen.findByRole('link', { name: 'Asha Sharma' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add employee' })).not.toBeInTheDocument()
    expect(within(screen.getByLabelText('Scope')).queryByRole('option', { name: 'All employees' })).not.toBeInTheDocument()
    expect(scope).toBe('own')
  })
  it('sends search filters and resets pagination when filters change', async () => {
    const searches: URLSearchParams[] = []
    server.use(http.get('*/api/v1/people/employees', ({ request }) => { const params = new URL(request.url).searchParams; searches.push(params); return HttpResponse.json({ items: [employee], total: 42, page: Number(params.get('page')), pageSize: 20 }) }))
    page('/app/employees')
    await screen.findByRole('link', { name: 'Asha Sharma' })
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByText('Page 2 of 3')
    await userEvent.type(screen.getByLabelText('Search name, code or email'), 'Asha')
    await userEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() => expect(searches.at(-1)?.get('search')).toBe('Asha'))
    expect(searches.at(-1)?.get('page')).toBe('1')
  })
  it('validates onboarding before sending a request', async () => {
    let creates = 0
    server.use(http.post('*/api/v1/people/employees', () => { creates++; return HttpResponse.json(employee) }))
    page('/app/employees/new')
    await userEvent.click(screen.getByRole('button', { name: 'Create employee' }))
    expect(await screen.findByText('Enter an employee code.')).toBeInTheDocument()
    expect(creates).toBe(0)
  })
  it('rejects a bad PAN, then sends the tax and bank details with the profile', async () => {
    let body: { payment?: Record<string, string | null> } | undefined
    server.use(http.get('*/api/v1/people/employees/:id', () => HttpResponse.json(employee)), http.get('*/api/v1/people/employees/:id/assignments', () => HttpResponse.json({ employment: [], managers: [] })), http.post('*/api/v1/people/employees/:id', async ({ request }) => { body = await request.json() as typeof body; return HttpResponse.json(employee) }))
    page('/app/employees/employee-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit employee' }))
    await userEvent.type(screen.getByLabelText('PAN'), '12AB')
    await userEvent.click(screen.getByRole('button', { name: 'Save employee' }))
    expect(await screen.findByText('PAN is 9 digits.')).toBeInTheDocument()
    expect(body).toBeUndefined()
    await userEvent.clear(screen.getByLabelText('PAN'))
    await userEvent.type(screen.getByLabelText('PAN'), '123456789')
    await userEvent.type(screen.getByLabelText('Bank name'), 'Nepal Bank')
    await userEvent.type(screen.getByLabelText('Account number'), '00AB12')
    await userEvent.click(screen.getByRole('button', { name: 'Save employee' }))
    await waitFor(() => expect(body?.payment).toEqual({ panNumber: '123456789', ssfNumber: null, bankName: 'Nepal Bank', bankAccountName: null, bankAccountNumber: '00AB12' }))
  })
  it('keeps an edit open and explains a stale rowversion conflict', async () => {
    server.use(http.get('*/api/v1/people/employees/:id', () => HttpResponse.json(employee)), http.get('*/api/v1/people/employees/:id/assignments', () => HttpResponse.json({ employment: [], managers: [] })), http.post('*/api/v1/people/employees/:id', () => HttpResponse.json({ title: 'The record was updated by another request.', code: 'concurrency_conflict' }, { status: 409, headers: { 'content-type': 'application/problem+json' } })))
    page('/app/employees/employee-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit employee' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save employee' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Reload the latest record')
    expect(screen.getByLabelText('First name')).toHaveValue('Asha')
  })
  it('uses the refreshed employee version for a following assignment', async () => {
    let version = employee.version
    const versions: string[] = []
    server.use(http.get('*/api/v1/people/employees/:id', () => HttpResponse.json({ ...employee, version })), http.get('*/api/v1/people/employees/:id/assignments', () => HttpResponse.json({ employment: [], managers: [] })), http.post('*/api/v1/people/employees/:id/employment', async ({ request }) => { const body = await request.json() as { version: string }; versions.push(body.version); version = 'BQYHCA=='; return HttpResponse.json({ ...employee, version }) }))
    page('/app/employees/employee-1')
    for (let index = 0; index < 2; index++) {
      await userEvent.click(await screen.findByRole('button', { name: 'Add employment record' }))
      await userEvent.selectOptions(screen.getByLabelText('Department'), lookup.id)
      await userEvent.selectOptions(screen.getByLabelText('Designation'), lookup.id)
      await userEvent.selectOptions(screen.getByLabelText('Work location'), lookup.id)
      await userEvent.type(screen.getByLabelText('Employment type'), 'Full-time')
      fireEvent.change(screen.getByLabelText('Effective from'), { target: { value: `2026-0${index + 1}-01` } })
      await userEvent.click(screen.getByRole('button', { name: 'Save assignment' }))
      await screen.findByText('Assignment saved.')
    }
    expect(versions).toEqual([employee.version, 'BQYHCA=='])
  })
  it('deactivates organization records using their current version', async () => {
    let submitted: unknown
    server.use(http.post('*/api/v1/people/lookups/departments/:id', async ({ request }) => { submitted = await request.json(); return HttpResponse.json({ ...lookup, isActive: false }) }))
    page('/app/organization')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Engineering' }))
    await userEvent.click(screen.getByLabelText('Active', { selector: 'input' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save record' }))
    await waitFor(() => expect(submitted).toMatchObject({ isActive: false, version: lookup.version }))
  })
  it('preserves emergency contact details when saving another profile field', async () => {
    const emergencyContact = { name: 'Sita Sharma', relationship: 'Sibling', phone: '98765' }
    let submitted: unknown
    server.use(http.get('*/api/v1/people/employees/:id', () => HttpResponse.json({ ...employee, emergencyContact })), http.get('*/api/v1/people/employees/:id/assignments', () => HttpResponse.json({ employment: [], managers: [] })), http.post('*/api/v1/people/employees/:id', async ({ request }) => { submitted = await request.json(); return HttpResponse.json({ ...employee, emergencyContact, version: 'BQYHCA==' }) }))
    page('/app/employees/employee-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit employee' }))
    await userEvent.clear(screen.getByLabelText('Phone (optional)'))
    await userEvent.type(screen.getByLabelText('Phone (optional)'), '99999')
    await userEvent.click(screen.getByRole('button', { name: 'Save employee' }))
    await waitFor(() => expect(submitted).toMatchObject({ phone: '99999', emergencyContact, joiningDate: employee.joiningDate }))
  })
  it('rejects non-PNG uploads before transmitting private image content', async () => {
    let uploads = 0
    server.use(http.get('*/api/v1/people/employees/:id', () => HttpResponse.json(employee)), http.get('*/api/v1/people/employees/:id/assignments', () => HttpResponse.json({ employment: [], managers: [] })), http.post('*/api/v1/people/employees/:id/photo', () => { uploads++; return HttpResponse.json({ id: employee.id, version: 'BQYHCA==' }) }))
    page('/app/employees/employee-1')
    const fileInput = await screen.findByLabelText(/Upload PNG/)
    fireEvent.change(fileInput, { target: { files: [new File(['private'], 'image.jpg', { type: 'image/jpeg' })] } })
    await userEvent.click(screen.getByRole('button', { name: 'Upload photo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a PNG image up to 256 KB.')
    expect(uploads).toBe(0)
  })
})
