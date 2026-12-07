import { expect, test, type Page } from '@playwright/test'

// Contract-backed UI tests. Backend SQL tests separately establish authorization and atomicity.
const employeeId = 'employee-attendance'
async function authenticate(page: Page, permissions: string[]) {
  const user = { id: 'employee-user', employeeId, displayName: 'Asha Sharma', email: 'asha@example.test', roles: ['Employee'], permissions, session: { id: 'session-user', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
  await page.route('**/api/v1/auth/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/me')) return route.fulfill({ json: user })
    if (path.endsWith('/csrf')) return route.fulfill({ json: { requestToken: 'attendance-csrf' } })
    if (path.endsWith('/activity')) return route.fulfill({ status: 204 })
    return route.fulfill({ status: 404, json: {} })
  })
}
function record(open: boolean, onBreak: boolean, hasBreak: boolean) {
  return { id: 'record-1', employeeId, workingDate: '2026-11-27', timeZoneId: 'Asia/Kathmandu', classification: 'Unclassified', completeness: open ? 'Open' : 'Complete', workedSeconds: 3600, breakSeconds: hasBreak ? 600 : 0, version: 'AAAAAAAAAAE=', sessions: [{ id: 'work-session', checkInAtUtc: '2026-11-27T03:15:00Z', checkOutAtUtc: open ? null : '2026-11-27T04:25:00Z', source: 'SelfService', version: 'AAAAAAAAAAE=', breaks: hasBreak ? [{ id: 'break-1', startAtUtc: '2026-11-27T04:15:00Z', endAtUtc: onBreak ? null : '2026-11-27T04:25:00Z' }] : [] }] }
}

test('clocking retries a lost response with the same key and uses server-returned checkout state', async ({ page }, testInfo) => {
  await authenticate(page, ['attendance.read.own', 'attendance.write.own'])
  let checkedIn = false, open = false
  const calls: Array<{ action: string; key: string }> = []
  await page.route('**/api/v1/attendance/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/me')) return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 20, from: '2026-11-21', to: '2026-11-27', employee: { id: employeeId, fullName: 'Asha Sharma', employeeCode: 'SG001', workEmail: 'asha@example.test', status: 'Active' } } })
    if (path.endsWith('/current')) return route.fulfill({ json: { record: checkedIn ? record(open, false, false) : null, openSessionId: open ? 'work-session' : null, canCheckIn: !checkedIn, canCheckOut: open, officeStartTime: '09:00', officeEndTime: '17:00' } })
    const key = route.request().headers()['idempotency-key'] ?? ''
    expect(key).toMatch(/^[0-9a-f-]{36}$/)
    expect(route.request().headers()['x-csrf-token']).toBe('attendance-csrf')
    expect(route.request().postDataJSON()).toEqual({})
    calls.push({ action: path, key })
    if (path.endsWith('/check-in')) {
      checkedIn = true; open = true
      if (calls.length === 1) return route.abort('failed') // Committed effect, response unavailable.
    } else if (path.endsWith('/check-out')) { open = false }
    else return route.fulfill({ status: 404, json: {} })
    return route.fulfill({ json: record(open, false, false) })
  })
  await page.goto('/app/attendance')
  await expect(page.getByRole('button', { name: 'Check in', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Check in', exact: true }).click()
  await expect(page.getByText('The action may already have been recorded.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Retry check in' }).click()
  await expect(page.getByRole('button', { name: 'Check out', exact: true })).toBeEnabled()
  expect(calls[0]!.key).toBe(calls[1]!.key)
  await page.getByRole('button', { name: 'Check out', exact: true }).click()
  await expect(page.getByText('No open work session', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Check in', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: /break/i })).toHaveCount(0)
  expect(new Set(calls.slice(1).map(item => item.key)).size).toBe(2)
  await page.screenshot({ path: testInfo.outputPath('attendance-desktop.png'), fullPage: true })
})

test('own read-only attendance hides clock and team controls and has no mobile overflow', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await authenticate(page, ['attendance.read.own'])
  await page.route('**/api/v1/attendance/**', route => route.fulfill({ json: new URL(route.request().url()).pathname.endsWith('/me') ? { items: [], total: 0, page: 1, pageSize: 20, from: '2026-11-21', to: '2026-11-27', employee: { id: employeeId, fullName: 'Asha Sharma', employeeCode: 'SG001', workEmail: 'asha@example.test', status: 'Active' } } : { record: null, openSessionId: null, canCheckIn: false, canCheckOut: false, officeStartTime: '09:00', officeEndTime: '17:00' } }))
  await page.goto('/app/attendance')
  await expect(page.getByText('No open work session', { exact: true })).toBeVisible()
  await expect(page.getByText('Viewing attendance for', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Check in', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'My team histories' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Employee histories' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Work schedules' })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('attendance-mobile.png'), fullPage: true })
})


test('employee history clearly identifies whose records are shown even for an empty range', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await authenticate(page, ['attendance.read.team'])
  await page.route('**/api/v1/attendance/employees/selected-employee**', route => route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 20, from: '2026-11-22', to: '2026-11-28', employee: { id: 'selected-employee', fullName: 'Nisha Thapa', employeeCode: 'SG002', workEmail: 'nisha@example.test', status: 'Active' } } }))
  await page.goto('/app/attendance/employees/selected-employee')
  await expect(page.getByRole('heading', { name: 'Nisha Thapa', exact: true })).toBeVisible()
  await expect(page.getByText('SG002', { exact: true })).toBeVisible()
  await expect(page.getByText('nisha@example.test', { exact: true })).toBeVisible()
  await expect(page.getByText('No attendance recorded in this range.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Check in', exact: true })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('employee-attendance-identity-mobile.png'), fullPage: true })
})


for (const width of [1280, 375]) {
  test('early checkout requests approval through an accessible modal at ' + width + 'px', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await authenticate(page, ['attendance.read.own', 'attendance.write.own', 'attendance.correction.create'])
    let submitted: Record<string, unknown> | undefined
    let approved = false
    let directCheckoutCalls = 0
    await page.route('**/api/v1/attendance/**', async route => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/current')) return route.fulfill({ json: { record: record(!approved, false, false), openSessionId: approved ? null : 'work-session', canCheckIn: false, canCheckOut: false, officeStartTime: '09:00', officeEndTime: '17:00', earlyCheckoutRequest: submitted && !approved ? { id: 'early-request', status: 'Pending', reason: submitted.reason, requestedOutUtc: '2026-11-27T04:25:00Z' } : null } })
      if (path.endsWith('/me')) return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 20, from: '2026-11-21', to: '2026-11-27' } })
      if (path.endsWith('/check-out')) directCheckoutCalls++
      return route.fulfill({ status: 409, json: {} })
    })
    await page.route('**/api/v1/attendance-corrections', async route => {
      expect(route.request().headers()['x-csrf-token']).toBe('attendance-csrf')
      submitted = route.request().postDataJSON() as Record<string, unknown>
      return route.fulfill({ json: { ...submitted, id: 'early-request', employeeId, employeeCode: 'SG001', employeeName: 'Asha Sharma', requestedInUtc: '2026-11-27T03:15:00Z', requestedOutUtc: '2026-11-27T04:25:00Z', status: 'Pending', assignedApproverUserId: 'manager-user', isDelegated: false, version: 'AAAAAAAAAAE=', revision: 1, createdAtUtc: '2026-11-27T04:25:00Z', decisionAtUtc: null, decisionByUserId: null, remarks: null, appliedSessionId: null } })
    })
    await page.goto('/app/attendance')
    const checkout = page.getByRole('button', { name: 'Check out', exact: true })
    await expect(checkout).toBeEnabled()
    await checkout.click()
    const modal = page.getByRole('dialog', { name: 'Request early checkout' })
    await expect(modal).toBeVisible()
    await expect(page.getByLabel('Reason for early checkout')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
    await expect(checkout).toBeFocused()
    await checkout.click()
    await page.getByRole('button', { name: 'Send approval request' }).click()
    await expect(page.getByText('Please explain why you need to leave early.')).toBeVisible()
    await expect(page.getByLabel('Reason for early checkout')).toBeFocused()
    await page.getByLabel('Reason for early checkout').fill('Medical appointment.')
    await expect(page.getByText('Please explain why you need to leave early.')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    await page.screenshot({ path: testInfo.outputPath('early-checkout-modal.png'), fullPage: false })
    await page.getByRole('button', { name: 'Send approval request' }).click()
    await expect(modal).toHaveCount(0)
    await expect(page.getByText('Your early-checkout request has been submitted.', { exact: false })).toBeVisible()
    expect(submitted).toEqual({ workingDate: '2026-11-27', sessionId: 'work-session', type: 'EarlyCheckOut', reason: 'Medical appointment.', requestedInUtc: null, requestedOutUtc: null })
    await checkout.click()
    await expect(page.getByText('Your early-checkout request is awaiting approval.')).toBeVisible()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    approved = true
    await page.getByRole('button', { name: 'Refresh attendance' }).click()
    await expect(page.getByText('No open work session', { exact: true })).toBeVisible()
    await expect(checkout).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Check in', exact: true })).toBeDisabled()
    expect(directCheckoutCalls).toBe(0)
  })
}
