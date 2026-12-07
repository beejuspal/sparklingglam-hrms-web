import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { meKey, type CurrentUser } from '../auth/api'
import type { UserAccount } from './api'
import { UsersPage } from './UsersPage'

const session = { id: 's1', authenticatedAtUtc: '2026-12-07T00:00:00Z', absoluteExpiresAtUtc: '2026-12-08T00:00:00Z', authMethod: 'email-otp' as const }
const superAdmin: CurrentUser = { id: 'super-user', employeeId: null, displayName: 'Owner', email: 'owner@example.test', roles: ['SuperAdmin'], permissions: ['users.manage'], session }
const hr: CurrentUser = { ...superAdmin, id: 'hr-user', displayName: 'Hari HR', roles: ['AdminHR'], permissions: ['employees.create'] }
const self: UserAccount = { id: 'super-user', email: 'owner@example.test', displayName: 'Owner', accountKind: 'Administrator', status: 'Active', isActive: true, employeeId: null, employeeCode: null, roles: ['SuperAdmin'], lastSignInAtUtc: null, version: 'AAAAAAAAAAE=' }
const staff: UserAccount = { ...self, id: 'staff-user', email: 'asha@example.test', displayName: 'Asha Sharma', accountKind: 'Employee', employeeId: 'employee-1', employeeCode: 'SG001', roles: ['Employee'] }

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
})
function show(user: CurrentUser) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, user)
  return render(<QueryClientProvider client={client}><MemoryRouter><UsersPage /></MemoryRouter></QueryClientProvider>)
}

describe('user management', () => {
  it('is unavailable without users.manage', () => {
    show(hr)
    expect(screen.getByText('Access unavailable')).toBeInTheDocument()
  })

  it('creates an administrator account with an idempotency key and only administrator roles', async () => {
    let body: Record<string, unknown> | undefined
    server.use(http.get('*/api/v1/users', () => HttpResponse.json({ items: [self] })),
      http.post('*/api/v1/users', async ({ request }) => { body = await request.json() as Record<string, unknown>; return HttpResponse.json({ ...self, id: 'new-user', email: 'fin@example.test', displayName: 'Finance', roles: ['Finance'] }) }))
    show(superAdmin)
    const form = screen.getByRole('form', { name: 'New administrator account' })
    expect(within(form).queryByLabelText('Employee')).not.toBeInTheDocument()
    await userEvent.click(within(form).getByRole('button', { name: 'Create account' }))
    expect(await within(form).findByText('Choose at least one role.')).toBeInTheDocument()
    await userEvent.type(within(form).getByLabelText('Email'), 'fin@example.test')
    await userEvent.type(within(form).getByLabelText('Display name'), 'Finance')
    await userEvent.click(within(form).getByLabelText('Payroll officer'))
    await userEvent.click(within(form).getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(body).toMatchObject({ email: 'fin@example.test', displayName: 'Finance', roles: ['Finance'] }))
    expect(body?.idempotencyKey).toEqual(expect.any(String))
    expect(await within(form).findByRole('status')).toHaveTextContent('Account created')
  })

  it('keeps the Employee role and my own SuperAdmin role locked and saves role changes', async () => {
    let body: unknown
    server.use(http.get('*/api/v1/users', () => HttpResponse.json({ items: [self, staff] })),
      http.post('*/api/v1/users/staff-user/roles', async ({ request }) => { body = await request.json(); return HttpResponse.json({ ...staff, roles: ['Manager', 'Employee'], version: 'AAAAAAAAAAI=' }) }))
    show(superAdmin)
    const mine = await screen.findByRole('listitem', { name: /Owner/ })
    expect(within(mine).getByLabelText('Super administrator')).toBeDisabled()
    expect(within(mine).queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument()
    const row = screen.getByRole('listitem', { name: 'Asha Sharma' })
    expect(within(row).getByLabelText('Employee')).toBeDisabled()
    await userEvent.click(within(row).getByLabelText('Manager'))
    await userEvent.click(within(row).getByRole('button', { name: 'Save roles' }))
    await waitFor(() => expect(body).toEqual({ roles: ['Manager', 'Employee'], version: 'AAAAAAAAAAE=' }))
  })

  it('deactivates another account after confirmation', async () => {
    let body: unknown
    vi.stubGlobal('confirm', () => true)
    server.use(http.get('*/api/v1/users', () => HttpResponse.json({ items: [self, staff] })),
      http.post('*/api/v1/users/staff-user/status', async ({ request }) => { body = await request.json(); return HttpResponse.json({ ...staff, status: 'Blocked', isActive: false }) }))
    show(superAdmin)
    const row = await screen.findByRole('listitem', { name: 'Asha Sharma' })
    await userEvent.click(within(row).getByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(body).toEqual({ active: false, version: 'AAAAAAAAAAE=' }))
  })
})
