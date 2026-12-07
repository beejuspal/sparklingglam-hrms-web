import { expect, test, type Page } from '@playwright/test'

// UI/transport coverage uses contract fixtures. SQL authorization, transactions
// and concurrency are independently verified by the backend integration suite.
const employee = { id: '00000000-0000-0000-0000-000000000001', userId: '00000000-0000-0000-0000-000000000002', employeeCode: 'SG001', firstName: 'Asha', lastName: 'Sharma', workEmail: 'asha@example.test', phone: null, joiningDate: '2026-01-01', leavingDate: null, status: 'Active', version: 'AQIDBA==', emergencyContact: null, photoFileObjectId: null }
const lookup = { id: '00000000-0000-0000-0000-000000000003', code: 'ENG', name: 'Engineering', isActive: true, parentDepartmentId: null, address: null, version: 'AQIDBA==' }
async function setup(page: Page, permissions = ['employees.read', 'employees.create', 'employees.update']) {
  const user = { id: 'admin-1', employeeId: null, displayName: 'HR Administrator', email: 'hr@example.test', roles: ['AdminHR'], permissions, session: { id: 'session-1', authenticatedAtUtc: '2026-11-27T00:00:00Z', absoluteExpiresAtUtc: '2026-12-03T00:00:00Z', authMethod: 'email-otp' } }
  await page.route('**/api/v1/auth/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/me')) return route.fulfill({ json: user })
    if (path.endsWith('/csrf')) return route.fulfill({ json: { requestToken: 'people-csrf' } })
    if (path.endsWith('/activity')) return route.fulfill({ status: 204 })
    return route.fulfill({ status: 404, json: {} })
  })
  await page.route('**/api/v1/people/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() !== 'GET') expect(route.request().headers()['x-csrf-token']).toBe('people-csrf')
    if (path.includes('/lookups/')) return route.fulfill({ json: { items: [lookup] } })
    if (path.endsWith('/assignments')) return route.fulfill({ json: { employment: [], managers: [], approvers: [] } })
    if (path.endsWith('/photo')) return route.fulfill({ status: 404, json: {} })
    if (path.endsWith(`/employees/${employee.id}`)) return route.fulfill({ json: employee })
    if (path.endsWith('/employees') && route.request().method() === 'GET') return route.fulfill({ json: { items: [employee], total: 1, page: 1, pageSize: 20 } })
    return route.fulfill({ status: 404, json: {} })
  })
}

test('directory search sends only populated filters and links to employee history', async ({ page }, testInfo) => {
  await setup(page)
  await page.goto('/app/employees')
  await expect(page.getByRole('link', { name: 'Asha Sharma' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('employee-directory-desktop.png'), fullPage: true })
  await page.getByLabel('Search name, code or email').fill('Asha')
  const request = page.waitForRequest(request => request.url().includes('/people/employees?') && new URL(request.url()).searchParams.get('search') === 'Asha')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  const query = new URL((await request).url()).searchParams
  expect(query.has('departmentId')).toBe(false)
  expect(query.has('status')).toBe(false)
  await page.getByRole('link', { name: 'Asha Sharma' }).click()
  await expect(page.getByRole('heading', { name: 'Employment and reporting history' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Employee photo' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('employee-desktop.png'), fullPage: true })
})

test('onboarding validates required values then provisions an employee through CSRF transport', async ({ page }, testInfo) => {
  await setup(page)
  let submitted: Record<string, unknown> | undefined
  await page.route('**/api/v1/people/employees', async route => {
    expect(route.request().headers()['x-csrf-token']).toBe('people-csrf')
    submitted = route.request().postDataJSON()
    return route.fulfill({ json: employee })
  })
  await page.goto('/app/employees/new')
  await expect(page.getByRole('heading', { name: 'Personal details' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('employee-form-desktop.png'), fullPage: true })
  await page.getByRole('button', { name: 'Create employee' }).click()
  await expect(page.getByText('Enter an employee code.')).toBeVisible()
  expect(submitted).toBeUndefined()
  await page.getByLabel('Employee code', { exact: true }).fill('SG001')
  await page.getByLabel('First name', { exact: true }).fill('Asha')
  await page.getByLabel('Last name', { exact: true }).fill('Sharma')
  await page.getByLabel('Work email', { exact: true }).fill('asha@example.test')
  await page.getByLabel('Joining date', { exact: true }).fill('2026-01-01')
  await page.getByRole('button', { name: 'Create employee' }).click()
  await expect(page.getByRole('heading', { name: 'Asha Sharma' })).toBeVisible()
  expect(submitted).toMatchObject({ employeeCode: 'SG001', workEmail: 'asha@example.test', joiningDate: '2026-01-01', emergencyContact: null, leavingDate: null, status: 'Active' })
})

test('employee own scope omits HR controls and remains usable on narrow screens', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await setup(page, ['employees.read.own'])
  await page.goto('/app/employees')
  await expect(page.getByRole('link', { name: 'Asha Sharma' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Add employee' })).toHaveCount(0)
  await expect(page.getByLabel('Scope')).toHaveValue('own')
  await page.getByRole('link', { name: 'Asha Sharma' }).click()
  await expect(page.getByRole('heading', { name: 'Asha Sharma' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit employee' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add employment record' })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('employee-mobile.png'), fullPage: true })
})


for (const width of [1440, 375]) {
  test('organization records and forms stay usable at ' + width + 'px', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await setup(page)
    await page.goto('/app/organization')
    await expect(page.getByRole('heading', { name: 'Organization', exact: true })).toBeVisible()
    await expect(page.getByText('Engineering', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Add record', exact: true }).click()
    await page.getByRole('button', { name: 'Save record', exact: true }).click()
    await expect(page.getByText('Enter a code.', { exact: true })).toBeVisible()
    await expect(page.getByText('Enter a name.', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.getByRole('button', { name: 'Work locations', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Work locations' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Add record', exact: true }).click()
    await expect(page.getByLabel('Address (optional)')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    await page.screenshot({ path: testInfo.outputPath('organization-form.png'), fullPage: true })
    await page.goto('/app/employees/new')
    await expect(page.getByRole('heading', { name: 'Employment details' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    await page.screenshot({ path: testInfo.outputPath('employee-form.png'), fullPage: true })
  })
}
