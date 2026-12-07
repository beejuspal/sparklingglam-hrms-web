import { expect, test } from '@playwright/test'

for (const width of [1280, 375]) {
  test('employee submits simple BS leave without calendar or policy setup at ' + width + 'px', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    const request = { id: 'request-1', employeeId: 'employee-1', employeeCode: 'SG001', employeeName: 'Asha Sharma', startDate: '2026-11-28', endDate: '2026-11-28', dayPart: 'Full', requestedDays: 1, workingDays: null, reason: 'Family appointment.', status: 'Pending', assignedApproverUserId: null, attachmentId: null, version: 'AAAAAAAAAAE=', createdAtUtc: '2026-11-27T00:00:00Z', decisionAtUtc: null, decisionByUserId: null, remarks: null, warnings: ['Working-day count is not available without a configured calendar.'] }
    const day = { date: '2026-11-28', dayPart: 'Full', requestedUnits: 1, workingUnits: null, calendarKind: 'Unconfigured' }
    let submitted: Record<string, unknown> | undefined
    await page.route('**/api/v1/auth/**', route => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/me')) return route.fulfill({ json: { id: 'owner-1', employeeId: 'employee-1', displayName: 'Asha Sharma', email: 'asha@example.test', roles: ['Employee'], permissions: ['leave.read.own', 'leave.request.create'], session: { id: 'session-1', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } } })
      if (path.endsWith('/csrf')) return route.fulfill({ json: { requestToken: 'leave-csrf' } })
      if (path.endsWith('/activity')) return route.fulfill({ status: 204 })
      return route.fulfill({ status: 404, json: {} })
    })
    await page.route('**/api/v1/calendar/convert?*', route => { const params = new URL(route.request().url()).searchParams; return route.fulfill({ json: { ad: params.get('ad') ?? '2026-11-28', bs: params.get('bs') ?? '2083-08-12', bsYear: 2083, bsMonth: 8, bsDay: 12, daysInBsMonth: 30 } }) })
    await page.route('**/api/v1/leave/**', route => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/types')) return route.fulfill({ json: { items: [{ id: 'type-casual', code: 'CL', name: 'Casual Leave', yearlyDays: 12, exceedPolicy: 'Block', isActive: true, version: 'AAAAAAAAAAE=' }] } })
      if (path.endsWith('/me/balances')) return route.fulfill({ json: { items: [{ leaveTypeId: 'type-casual', code: 'CL', name: 'Casual Leave', fiscalYear: 2083, fiscalYearLabel: '2083/84', entitlement: 12, used: 2, pending: 0, remaining: 10, exceedPolicy: 'Block' }] } })
      if (path.endsWith('/quote')) return route.fulfill({ json: { employeeId: 'employee-1', startDate: request.startDate, endDate: request.endDate, dayPart: request.dayPart, requestedDays: 1, workingDays: null, warnings: request.warnings, days: [day] } })
      if (path.endsWith('/requests') && route.request().method() === 'POST') { submitted = route.request().postDataJSON() as Record<string, unknown>; return route.fulfill({ json: request }) }
      if (path.endsWith('/requests/request-1')) return route.fulfill({ json: { request, days: [day], history: [] } })
      return route.fulfill({ status: 404, json: {} })
    })
    await page.goto('/app/leave/new')
    await page.getByLabel('Leave type').selectOption('type-casual')
    await page.getByLabel('Start date (BS, inclusive)').fill('2083-08-12')
    await page.getByLabel('End date (BS, inclusive)').fill('2083-08-12')
    await page.getByLabel('Reason for leave').fill(request.reason)
    await expect(page.getByRole('button', { name: 'Submit leave request' })).toBeEnabled()
    await expect(page.getByRole('heading', { name: 'My leave balance · FY 2083/84' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
    await page.screenshot({ path: testInfo.outputPath('simple-leave-' + width + '.png'), fullPage: true })
    await page.getByRole('button', { name: 'Submit leave request' }).click()
    await expect(page).toHaveURL(/\/app\/leave\/requests\/request-1$/)
    await expect(page.getByRole('heading', { name: 'Reason for leave' })).toBeVisible()
    expect(submitted).toEqual({ startDate: request.startDate, endDate: request.endDate, dayPart: 'Full', reason: request.reason, attachmentId: null, leaveTypeId: 'type-casual', idempotencyKey: expect.any(String) })
    await expect(page.getByText(/No paid\/unpaid outcome is calculated here/)).toBeVisible()
  })
}
