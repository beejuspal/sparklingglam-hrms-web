import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { server } from '../../../tests/mocks/server'
import { meKey } from '../auth/api'
import { MonthlySummaryPage } from './MonthlySummaryPage'

const row = { employeeId: 'employee-2', employeeCode: 'SG002', employeeName: 'Nisha Thapa', daysWorked: 18.5, absentDays: 2, paidLeaveDays: 1.5, unpaidLeaveDays: 1, pendingLeaveDays: 0, weeklyOffs: 4, holidays: 1, noShiftDays: 0 }

describe('monthly summary', () => {
  it('shows each employee total and moves to the previous Nepali month', async () => {
    const asked: string[] = []
    server.use(
      http.get('*/api/v1/calendar/metadata', () => HttpResponse.json({ minAd: '2020-01-01', maxAd: '2035-12-31', minBs: '2077-01-01', maxBs: '2092-12-30', todayAd: '2026-12-12', todayBs: '2083-08-26', timeZoneId: 'Asia/Kathmandu', months: [{ value: 7, name: 'Kartik' }, { value: 8, name: 'Mangsir' }] })),
      http.get('*/api/v1/attendance/monthly-summary', ({ request }) => {
        const query = new URL(request.url).searchParams
        asked.push(query.toString())
        return HttpResponse.json({ bsYear: 2083, bsMonth: Number(query.get('bsMonth') ?? 8), from: '2026-11-17', to: '2026-12-15', today: '2026-12-12', items: [row] })
      }),
    )
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(meKey, { id: 'user-1', employeeId: null, permissions: ['attendance.read.all'] })
    render(<QueryClientProvider client={client}><MemoryRouter><MonthlySummaryPage /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByRole('heading', { name: 'Mangsir 2083 BS' })).toBeInTheDocument()
    const line = (await screen.findByRole('link', { name: 'Nisha Thapa' })).closest('tr')!
    expect(within(line).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['18.5', '2', '1.5', '1', '0', '4', '1', '0'])
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(await screen.findByRole('heading', { name: 'Kartik 2083 BS' })).toBeInTheDocument()
    expect(asked).toEqual(['', 'bsYear=2083&bsMonth=7'])
  })
})
