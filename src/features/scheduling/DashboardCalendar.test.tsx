import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { meKey } from '../auth/api'
import { DashboardCalendar } from './DashboardCalendar'

describe('dashboard calendar', () => {
  it('shows the current Nepali month with today marked', async () => {
    server.use(
      http.get('*/api/v1/calendar/metadata', () => HttpResponse.json({ minAd: '2020-01-01', maxAd: '2035-12-31', minBs: '2077-01-01', maxBs: '2092-12-30', todayAd: '2026-12-12', todayBs: '2083-08-26', timeZoneId: 'Asia/Kathmandu', months: [{ value: 8, name: 'Mangsir' }] })),
      http.get('*/api/v1/calendar/convert', () => HttpResponse.json({ ad: '2026-11-17', bs: '2083-08-01', bsYear: 2083, bsMonth: 8, bsDay: 1, daysInBsMonth: 29 })),
    )
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(meKey, { id: 'admin-1', employeeId: null, permissions: [] })
    render(<QueryClientProvider client={client}><MemoryRouter><DashboardCalendar /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByRole('heading', { name: 'Mangsir 2083 BS' })).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: '2083-08-26, today, weekly day off' })).toHaveAttribute('aria-current', 'date')
    expect(screen.getAllByRole('img')).toHaveLength(29)
    // 2026-11-21 is a Saturday.
    expect(screen.getByRole('img', { name: '2083-08-05, weekly day off' })).toHaveClass('bg-red-100', 'text-red-700')
    expect(screen.getByRole('img', { name: '2083-08-04' })).not.toHaveClass('text-red-700')
  })
})
