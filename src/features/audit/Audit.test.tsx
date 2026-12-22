import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { authenticationChanged } from '../../services/api-client'
import { meKey, type CurrentUser } from '../auth/api'
import { AuditPage } from './AuditPage'

const session = { id: 's1', authenticatedAtUtc: '2026-12-07T00:00:00Z', absoluteExpiresAtUtc: '2026-12-08T00:00:00Z', authMethod: 'email-otp' as const }
const superAdmin: CurrentUser = { id: 'super', employeeId: null, displayName: 'Owner', email: 'owner@example.test', roles: ['SuperAdmin'], permissions: ['users.manage'], session }

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', class { onmessage = null; postMessage() {} })
  authenticationChanged('signed-in')
})
function show(user: CurrentUser) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(meKey, user)
  return render(<QueryClientProvider client={client}><MemoryRouter><AuditPage /></MemoryRouter></QueryClientProvider>)
}

describe('activity log', () => {
  it('is unavailable without users.manage', () => {
    show({ ...superAdmin, permissions: ['employees.read'] })
    expect(screen.getByText('Access unavailable')).toBeInTheDocument()
  })

  it('lists readable entries in Nepal time and filters by area', async () => {
    const urls: string[] = []
    server.use(http.get('*/api/v1/audit', ({ request }) => {
      urls.push(request.url)
      return HttpResponse.json({ items: [{ atUtc: '2026-12-10T03:30:00Z', source: 'People', action: 'employee.updated', actor: 'Hari HR', outcome: null }, { atUtc: '2026-12-10T03:00:00Z', source: 'Sign-in', action: 'Login', actor: null, outcome: 'Succeeded' }], total: 2, page: 1, pageSize: 50 })
    }))
    show(superAdmin)
    expect(await screen.findByText('Employee updated')).toBeInTheDocument()
    expect(screen.getByText('10 Dec 2026, 09:15')).toBeInTheDocument()
    expect(screen.getByText('System')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Area'), 'Payroll')
    await waitFor(() => expect(urls.at(-1)).toContain('source=Payroll'))
  })
})
