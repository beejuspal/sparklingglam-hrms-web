import { expect, test } from '@playwright/test'

for (const width of [1280, 375]) {
  test('Bikram Sambat own calendar remains readable at ' + width + 'px', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('**/api/v1/auth/**', route => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/me')) return route.fulfill({ json: { id: 'employee-user', employeeId: 'employee-1', displayName: 'Asha Sharma', email: 'asha@example.test', roles: ['Employee'], permissions: ['attendance.read.own'], session: { id: 'session-user', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } } })
      if (path.endsWith('/csrf')) return route.fulfill({ json: { requestToken: 'calendar-csrf' } })
      if (path.endsWith('/activity')) return route.fulfill({ status: 204 })
      return route.fulfill({ status: 404, json: {} })
    })
    await page.route('**/api/v1/calendar/**', route => {
      const url = new URL(route.request().url())
      if (url.pathname.endsWith('/metadata')) return route.fulfill({ json: { minAd: '1944-04-13', maxAd: '2043-04-13', minBs: '2001-01-01', maxBs: '2099-12-30', todayAd: '2026-11-28', todayBs: '2083-08-12', timeZoneId: 'Asia/Kathmandu', months: [] } })
      const bs = url.searchParams.get('bs') ?? '2083-08-12'
      return route.fulfill({ json: { ad: bs.endsWith('-01') ? '2026-11-17' : '2026-12-16', bs, bsYear: 2083, bsMonth: 8, bsDay: Number(bs.slice(-2)), daysInBsMonth: 30 } })
    })
    await page.route('**/api/v1/scheduling/**', route => {
      if (new URL(route.request().url()).pathname.endsWith('/periods')) return route.fulfill({ json: { items: [] } })
      return route.fulfill({ json: { employeeId: 'employee-1', employee: { id: 'employee-1', fullName: 'Asha Sharma', employeeCode: 'SG001', workEmail: 'asha@example.test', status: 'Active' }, from: '2026-11-17', to: '2026-12-16', days: Array.from({ length: 30 }, (_, index) => ({ date: new Date(Date.UTC(2026, 10, 17 + index)).toISOString().slice(0, 10), shiftRevisionId: 'revision-1', shiftName: 'Morning shift', timeZoneId: 'Asia/Kathmandu', kind: index === 2 ? 'Conflict' : 'WorkingDay', isPaid: index === 2 ? null : true, holidayIds: [], holidayNames: [], selectedOptionalHolidayIds: [], optionalHolidayQuota: 2, detail: index === 2 ? 'Conflicting holiday payment rules need HR review.' : null, optionalHolidays: [] })) } })
    })
    await page.goto('/app/calendar')
    await expect(page.getByRole('list', { name: 'Work calendar for 2083-08 BS' })).toBeVisible()
    await expect(page.getByText('Needs HR review', { exact: true })).toBeVisible()
    await expect(page.getByText('Viewing calendar for', { exact: true })).toHaveCount(0)
    await expect(page.getByLabel('Calendar month (BS, YYYY-MM)')).toHaveValue('2083-08')
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
    await page.screenshot({ path: testInfo.outputPath('calendar-' + width + '.png'), fullPage: true })
  })
}
