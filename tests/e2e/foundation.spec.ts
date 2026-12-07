import { expect, test } from '@playwright/test'

test('foundation displays a mocked API contract and supports keyboard navigation', async ({ page }, testInfo) => {
  await page.route('**/api/v1/system/status', route => route.fulfill({
    json: { name: 'SparklingGlam HRMS API', version: '1.0.0', authentication: 'email-otp' },
  }))
  await page.goto('/foundation')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('foundation')
  await expect(page.getByText('API connected')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('foundation-desktop.png'), fullPage: true })
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible()
})

test('narrow viewport renders connection failure and retry without page overflow', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.route('**/api/v1/system/status', route => route.fulfill({ status: 503, json: {} }))
  await page.goto('/foundation')
  await expect(page.getByRole('alert')).toContainText('Connection unavailable')
  await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled()
  const overflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(overflows).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('foundation-mobile.png'), fullPage: true })
})

test('unknown route gives a safe way back', async ({ page }) => {
  await page.goto('/does-not-exist')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Return to your account' })).toHaveAttribute('href', '/app')
})
