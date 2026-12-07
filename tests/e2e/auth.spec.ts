import { expect, test, type Page } from '@playwright/test'

// These tests exercise UI/transport with mocked auth responses. The separate real
// HTTPS + SQL + SMTP verification is required to prove cookie authentication.
async function authMocks(page: Page, initiallySignedIn = false, administrator = false) {
  let signedIn = initiallySignedIn
  let otherSession = true
  const user = { id: 'user-1', employeeId: null, displayName: 'Example Employee', email: 'employee@example.test', roles: [administrator ? 'SuperAdmin' : 'Employee'], permissions: administrator ? ['auditlogs.view'] : ['attendance.read.own'], session: { id: 'session-1', authenticatedAtUtc: '2026-11-26T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
  const session = { createdAtUtc: '2026-11-26T00:00:00Z', lastActivityAtUtc: '2026-11-26T01:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z' }
  await page.route('**/api/v1/auth/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/csrf')) return route.fulfill({ json: { requestToken: 'mock-csrf' } })
    if (path.endsWith('/me')) return signedIn ? route.fulfill({ json: user }) : route.fulfill({ status: 401, json: {} })
    if (route.request().method() !== 'GET') expect(route.request().headers()['x-csrf-token']).toBe('mock-csrf')
    if (path.endsWith('/refresh')) return route.fulfill({ status: 401, json: {} })
    if (path.endsWith('/request-otp') || path.endsWith('/resend-otp')) return route.fulfill({ status: 202, json: { challengeId: 'mock-challenge', expiresInSeconds: 300, resendAfterSeconds: 60, message: 'If eligible, a code was sent.' } })
    if (path.endsWith('/verify-otp')) {
      if (route.request().postDataJSON().otp !== '012345') return route.fulfill({ status: 400, json: {} })
      signedIn = true
      return route.fulfill({ json: { user, permissions: user.permissions } })
    }
    if (path.endsWith('/logout') || path.endsWith('/logout-all')) { signedIn = false; return route.fulfill({ status: 204 }) }
    if (path.endsWith('/activity')) return route.fulfill({ status: 204 })
    if (path.endsWith('/sessions') && route.request().method() === 'GET') return route.fulfill({ json: { items: [{ ...session, id: 'session-1', isCurrent: true, deviceLabel: 'Current browser' }, ...(otherSession ? [{ ...session, id: 'session-2', isCurrent: false, deviceLabel: 'Other browser' }] : [])] } })
    if (path.endsWith('/sessions/session-2') && route.request().method() === 'DELETE') { otherSession = false; return route.fulfill({ status: 204 }) }
    return route.fulfill({ status: 404, json: {} })
  })
}

test('anonymous protected route leads to accessible email and code sign in', async ({ page }, testInfo) => {
  await authMocks(page)
  await page.goto('/app')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('login-initial.png'), fullPage: true })
  await page.getByLabel('Work email').fill('employee@example.test')
  await page.getByRole('button', { name: 'Send sign-in code' }).click()
  const code = page.getByLabel('Six-digit code')
  await expect(code).toBeFocused()
  await expect(page.getByRole('button', { name: /Resend in/ })).toBeDisabled()
  await code.fill('012345')
  await page.getByRole('button', { name: 'Verify and sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome, Example Employee' })).toBeVisible()
  expect(await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }))).toEqual({ local: { 'hrms.refresh-state': '1' }, session: {} })
  await page.screenshot({ path: testInfo.outputPath('account-desktop.png'), fullPage: true })
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.goto('/app')
  await expect(page).toHaveURL(/\/login$/)
})

test('narrow sign-in validates invalid code and allows changing email', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await authMocks(page)
  await page.goto('/login')
  await page.getByLabel('Work email').fill('employee@example.test')
  await page.getByRole('button', { name: 'Send sign-in code' }).click()
  await page.getByLabel('Six-digit code').fill('111111')
  await page.getByRole('button', { name: 'Verify and sign in' }).click()
  await expect(page.getByRole('alert')).toContainText('invalid or expired')
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('login-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: 'Change email' }).click()
  await expect(page.getByLabel('Work email')).toBeFocused()
})

test('session management confirms remote revocation and logout all', async ({ page }) => {
  await authMocks(page, true)
  await page.goto('/sessions')
  await expect(page.getByRole('heading', { name: 'Other browser' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Access overview' })).toHaveCount(0)
  await page.getByRole('listitem').filter({ hasText: 'Other browser' }).getByRole('button', { name: 'End session' }).click()
  await expect(page.getByRole('heading', { name: 'Other browser' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign out of all devices' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
})

test('authorized account sees its role-aware access navigation', async ({ page }) => {
  await authMocks(page, true, true)
  await page.goto('/app')
  await page.getByRole('link', { name: 'Access overview' }).click()
  await expect(page.getByRole('heading', { name: 'Access overview' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Assigned roles' })).toBeVisible()
})

test('native browser locks coordinate two restoring tabs through one held refresh', async ({ context }) => {
  let expired = false
  let refreshes = 0
  let releaseRefresh = () => {}
  const heldRefresh = new Promise<void>(resolve => { releaseRefresh = resolve })
  const user = { id: 'native-lock-user', employeeId: null, displayName: 'Native Lock Employee', email: 'native-lock@example.test', roles: ['Employee'], permissions: ['attendance.read.own'], session: { id: 'native-lock-session', authenticatedAtUtc: '2026-11-26T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
  await context.route('**/api/v1/auth/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/csrf')) return route.fulfill({ json: { requestToken: 'native-lock-csrf' } })
    if (path.endsWith('/me')) return expired ? route.fulfill({ status: 401, json: {} }) : route.fulfill({ json: user })
    if (path.endsWith('/refresh')) {
      expect(route.request().headers()['x-csrf-token']).toBe('native-lock-csrf')
      refreshes++
      await heldRefresh
      expired = false
      return route.fulfill({ status: 204 })
    }
    if (path.endsWith('/activity')) return route.fulfill({ status: 204 })
    return route.fulfill({ status: 404, json: {} })
  })
  const first = await context.newPage()
  const second = await context.newPage()
  await Promise.all([first.goto('/app'), second.goto('/app')])
  await expect(first.getByRole('heading', { name: 'Welcome, Native Lock Employee' })).toBeVisible()
  await expect(second.getByRole('heading', { name: 'Welcome, Native Lock Employee' })).toBeVisible()
  try {
    expired = true
    await Promise.all([first.reload(), second.reload()])
    await expect.poll(() => refreshes).toBe(1)
    // This is the browser's actual origin-scoped LockManager, not a mocked queue.
    await expect.poll(async () => first.evaluate(async () => {
      const locks = await navigator.locks.query()
      return locks.pending?.filter(lock => lock.name === 'hrms-refresh').length ?? 0
    })).toBe(1)
    await expect(first).toHaveURL(/\/app$/)
    await expect(second).toHaveURL(/\/app$/)
    await expect(first.getByRole('status')).toContainText('Restoring your session')
    await expect(second.getByRole('status')).toContainText('Restoring your session')
    expect(refreshes).toBe(1)
  } finally { releaseRefresh() }
  await expect(first.getByRole('heading', { name: 'Welcome, Native Lock Employee' })).toBeVisible()
  await expect(second.getByRole('heading', { name: 'Welcome, Native Lock Employee' })).toBeVisible()
  expect(refreshes).toBe(1)
})


test('mobile navigation supports disclosure, Escape and focus after navigation', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await authMocks(page, true)
  await page.goto('/app')
  const toggle = page.getByRole('button', { name: 'Open navigation' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('navigation', { name: 'Account navigation' })).toBeHidden()
  await toggle.click()
  const nav = page.getByRole('navigation', { name: 'Account navigation' })
  await expect(nav).toBeVisible()
  await nav.getByRole('link', { name: 'Active sessions' }).focus()
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await expect(nav).toBeHidden()
  await toggle.click()
  await nav.getByRole('link', { name: 'Active sessions' }).click()
  await expect(page.getByRole('heading', { name: 'Active sessions' })).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#account-content')).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('sessions-mobile.png'), fullPage: true })
})
