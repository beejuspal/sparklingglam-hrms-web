import { expect, test, type Page } from '@playwright/test'

const requestId = 'correction-1'
const employeeId = 'correction-employee'
const requested = { id: requestId, employeeId, employeeCode: 'SG001', employeeName: 'Asha Sharma', workingDate: '2026-11-26', sessionId: null, type: 'MissingFullDay', requestedInUtc: '2026-11-26T03:15:00Z', requestedOutUtc: '2026-11-26T11:15:00Z', reason: 'The terminal was unavailable.', status: 'Pending', assignedApproverUserId: 'approver-user', isDelegated: false, version: 'AAAAAAAAAAE=', revision: 1, createdAtUtc: '2026-11-27T00:00:00Z', decisionAtUtc: null, decisionByUserId: null, remarks: null, appliedSessionId: null }
const originalValuesJson = JSON.stringify({ recordId: null, sessionId: null, checkInAtUtc: null, checkOutAtUtc: null })
async function authenticate(page: Page, approver = false) {
  const user = { id: approver ? 'approver-user' : 'employee-user', employeeId: approver ? 'manager-employee' : employeeId, displayName: approver ? 'Admin Reviewer' : 'Asha Sharma', email: approver ? 'manager@example.test' : 'asha@example.test', roles: [approver ? 'AdminHR' : 'Employee'], permissions: approver ? ['attendance.correction.approve', 'attendance.correction.manage'] : ['attendance.read.own', 'attendance.correction.create'], session: { id: 'signed-in-session', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
  await page.route('**/api/v1/auth/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/me')) return route.fulfill({ json: user })
    if (path.endsWith('/csrf')) return route.fulfill({ json: { requestToken: 'correction-csrf' } })
    if (path.endsWith('/activity')) return route.fulfill({ status: 204 })
    return route.fulfill({ status: 404, json: {} })
  })
}

test('employee submits Nepal-time proposal and sees a pending comparison without approval controls', async ({ page }, testInfo) => {
  await authenticate(page)
  let submitted: Record<string, unknown> | undefined
  await page.route('**/api/v1/attendance/me?*', route => route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 20 } }))
  await page.route('**/api/v1/attendance-corrections**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/policy')) return route.fulfill({ json: { windowDays: 7, maximumSessionHours: 24 } })
    if (path.endsWith(`/${requestId}`)) return route.fulfill({ json: { request: requested, history: [], originalValuesJson } })
    if (route.request().method() === 'POST') {
      expect(route.request().headers()['x-csrf-token']).toBe('correction-csrf')
      submitted = route.request().postDataJSON()
      return route.fulfill({ json: requested })
    }
    return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 20 } })
  })
  await page.goto('/app/attendance-corrections/new')
  await expect(page.getByText('Current policy:', { exact: false })).toContainText('24 hour(s)')
  await page.getByLabel('Working date (AD, organization-local)').fill('2026-11-26')
  await page.getByLabel('Requested check-in (Nepal time)', { exact: true }).fill('2026-11-26T09:00:00')
  await page.getByLabel('Requested check-out (Nepal time, optional if left open)').fill('2026-11-26T17:00:00')
  await page.getByLabel('Reason and supporting explanation').fill(requested.reason)
  await page.getByRole('button', { name: 'Submit correction request' }).click()
  await expect(page.getByRole('heading', { name: 'Recorded and proposed comparison' })).toBeVisible()
  expect(submitted).toEqual({ workingDate: '2026-11-26', sessionId: null, type: 'MissingFullDay', requestedInUtc: '2026-11-26T03:15:00Z', requestedOutUtc: '2026-11-26T11:15:00Z', reason: requested.reason })
  await expect(page.getByText('Pending', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Administrator decision' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cancel correction request' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('correction-proposal-desktop.png'), fullPage: true })
})

test('assigned approval waits for persisted response and sends the reviewed version and remarks', async ({ page }) => {
  await authenticate(page, true)
  let approved = false
  let submitted: Record<string, unknown> | undefined
  let release: (() => void) | undefined
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/attendance-corrections/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/approve')) {
      expect(route.request().headers()['x-csrf-token']).toBe('correction-csrf')
      submitted = route.request().postDataJSON()
      await held
      approved = true
      return route.fulfill({ json: { ...requested, status: 'Approved', version: 'AAAAAAAAAAI=', remarks: 'Checked the evidence.' } })
    }
    return route.fulfill({ json: { request: { ...requested, status: approved ? 'Approved' : 'Pending', version: approved ? 'AAAAAAAAAAI=' : requested.version }, history: [], originalValuesJson } })
  })
  await page.goto(`/app/attendance-corrections/${requestId}`)
  await page.getByLabel('Decision', { exact: true }).selectOption('approve')
  await page.getByLabel('Decision remarks').fill('Checked the evidence.')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByRole('button', { name: 'Recording…' })).toBeDisabled()
  await expect(page.getByText('Pending', { exact: true })).toBeVisible()
  release!()
  await expect(page.getByText('Approved', { exact: true })).toBeVisible()
  expect(submitted).toEqual({ version: requested.version, remarks: 'Checked the evidence.' })
  await expect(page.getByRole('heading', { name: 'Administrator decision' })).toHaveCount(0)
})

test('stale approver decision requires reload before sending the new request version', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await authenticate(page, true)
  const versions: string[] = []
  let currentVersion = requested.version
  let approved = false
  await page.route('**/api/v1/attendance-corrections/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/approve')) {
      expect(route.request().headers()['x-csrf-token']).toBe('correction-csrf')
      versions.push(route.request().postDataJSON().version as string)
      if (versions.length === 1) {
        currentVersion = 'AAAAAAAAAAI='
        return route.fulfill({ status: 409, contentType: 'application/problem+json', json: { code: 'concurrency_conflict', title: 'This record changed. Reload it before saving again.' } })
      }
      approved = true
      return route.fulfill({ json: { ...requested, version: 'AAAAAAAAAAM=', status: 'Approved' } })
    }
    return route.fulfill({ json: { request: { ...requested, version: currentVersion, status: approved ? 'Approved' : 'Pending' }, history: [], originalValuesJson } })
  })
  await page.goto(`/app/attendance-corrections/${requestId}`)
  await page.getByLabel('Decision', { exact: true }).selectOption('approve')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByRole('alert')).toContainText('Reload the latest record')
  await expect(page.getByText('Pending', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Reload request', exact: true }).click()
  await expect(page.getByLabel('Decision', { exact: true })).toHaveValue('')
  await page.getByLabel('Decision', { exact: true }).selectOption('approve')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByText('Approved', { exact: true })).toBeVisible()
  expect(versions).toEqual([requested.version, 'AAAAAAAAAAI='])
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('correction-mobile.png'), fullPage: true })
})
