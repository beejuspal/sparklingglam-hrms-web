import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ProtectedLayout } from '../../features/auth/AccountPages'
import { meKey, type CurrentUser } from '../../features/auth/api'
import { authenticationChanged } from '../../services/api-client'

const session = { id: 's1', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' as const }
const employee: CurrentUser = { id: 'u1', employeeId: 'e1', displayName: 'Asha Sharma', email: 'asha@example.test', roles: ['Employee'], permissions: ['attendance.read.own', 'leave.request.create', 'leave.read.own', 'salary.read.own', 'attendance.correction.create'], session }
const admin: CurrentUser = { ...employee, id: 'u2', employeeId: null, displayName: 'Sita Admin', roles: ['SuperAdmin'], permissions: ['users.manage', 'salary.manage', 'payroll.approve', 'employees.read', 'scheduling.manage'] }

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
  localStorage.removeItem('hrms.nav.groups'); localStorage.removeItem('hrms.nav.rail')
})
function show(user: CurrentUser, path = '/app') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, user)
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes><Route element={<ProtectedLayout />}><Route path="*" element={<h1>Page</h1>} /></Route></Routes></MemoryRouter></QueryClientProvider>)
}
const nav = () => screen.getByRole('navigation', { name: 'Account navigation' })

describe('workspace navigation', () => {
  it('shows only the groups an employee may use, collapsed until opened', async () => {
    show(employee)
    expect(within(nav()).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    const myWork = within(nav()).getByRole('button', { name: 'My work' })
    expect(myWork).toHaveAttribute('aria-expanded', 'false')
    expect(within(nav()).queryByRole('link', { name: 'Attendance' })).not.toBeInTheDocument()
    await userEvent.click(myWork)
    expect(myWork).toHaveAttribute('aria-expanded', 'true')
    expect(within(nav()).getAllByRole('link').map(link => link.textContent)).toEqual(['Dashboard', 'Attendance', 'Monthly summary', 'Attendance corrections', 'Leave', 'Work calendar', 'My payslips', 'Active sessions'])
    for (const hidden of ['People', 'Payroll', 'Administration']) expect(within(nav()).queryByRole('button', { name: hidden })).not.toBeInTheDocument()
    expect(within(nav()).queryByRole('link', { name: 'Work schedules' })).not.toBeInTheDocument()
  })

  it('opens the active group, highlights the page and names it in the top bar', () => {
    show(admin, '/app/payroll/runs/run-1')
    expect(within(nav()).getByRole('button', { name: 'Payroll' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(nav()).getByRole('link', { name: 'Payroll runs' })).toHaveClass('active')
    expect(within(nav()).getByRole('link', { name: 'Salaries' })).not.toHaveClass('active')
    expect(screen.getByText('Payroll › Payroll runs')).toBeInTheDocument()
    // A group with one permitted page is a plain link.
    expect(within(nav()).getByRole('link', { name: 'Users' })).toBeInTheDocument()
    expect(within(nav()).queryByRole('button', { name: 'Administration' })).not.toBeInTheDocument()
    expect(within(nav()).getByRole('link', { name: 'Work schedules' })).toBeInTheDocument()
    expect(within(nav()).queryByRole('button', { name: 'My work' })).not.toBeInTheDocument()
  })

  it('remembers expanded groups only after the user toggles one', async () => {
    const first = show(admin)
    expect(localStorage.getItem('hrms.nav.groups')).toBeNull()
    await userEvent.click(within(nav()).getByRole('button', { name: 'People' }))
    expect(JSON.parse(localStorage.getItem('hrms.nav.groups')!)).toEqual({ people: true })
    first.unmount()
    show(admin)
    expect(within(nav()).getByRole('button', { name: 'People' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(nav()).getByRole('link', { name: 'Employees' })).toBeInTheDocument()
  })

  it('moves focus through the menu with arrow keys', async () => {
    show(admin)
    within(nav()).getByRole('link', { name: 'Dashboard' }).focus()
    await userEvent.keyboard('{ArrowDown}')
    expect(within(nav()).getByRole('button', { name: 'People' })).toHaveFocus()
    await userEvent.keyboard('{End}')
    expect(within(nav()).getByRole('link', { name: 'Active sessions' })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(within(nav()).getByRole('link', { name: 'Dashboard' })).toHaveFocus()
  })

  it('collapses to an icon rail that keeps every page reachable by name', async () => {
    const { container } = show(admin)
    await userEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(container.querySelector('.workspace-shell')).toHaveAttribute('data-rail', 'true')
    expect(within(nav()).getByRole('link', { name: 'Payroll runs' })).toHaveAttribute('title', 'Payroll runs')
    expect(localStorage.getItem('hrms.nav.rail')).toBe('1')
    await userEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))
    expect(container.querySelector('.workspace-shell')).toHaveAttribute('data-rail', 'false')
  })

  it('opens the mobile drawer and closes it with Escape, returning focus to the menu button', async () => {
    show(employee)
    const toggle = screen.getByRole('button', { name: 'Open navigation' })
    await userEvent.click(toggle)
    expect(document.getElementById('workspace-sidebar')).toHaveAttribute('data-open', 'true')
    within(nav()).getByRole('link', { name: 'Dashboard' }).focus()
    await userEvent.keyboard('{Escape}')
    expect(document.getElementById('workspace-sidebar')).toHaveAttribute('data-open', 'false')
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveFocus()
  })

  it('offers the signed-in identity and sign out from the account menu', async () => {
    show(admin)
    const menu = screen.getByRole('button', { name: 'Account menu' })
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
    await userEvent.click(menu)
    expect(menu).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('asha@example.test')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
    expect(menu).toHaveFocus()
  })
})
