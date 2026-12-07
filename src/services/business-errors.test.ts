import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../../tests/mocks/server'
import { ApiError, apiRequest } from './api-client'

describe('safe business error feedback', () => {
  it('shows an approved business conflict without calling it an expired OTP', async () => {
    server.use(http.get('*/api/v1/attendance/current', () => HttpResponse.json({ code: 'people_conflict', title: 'There is already an open attendance session.' }, { status: 409, headers: { 'Content-Type': 'application/problem+json' } })))
    await expect(apiRequest('/api/v1/attendance/current')).rejects.toMatchObject({ status: 409, code: 'people_conflict', message: 'There is already an open attendance session.' })
  })
  it('keeps authentication failures generic', async () => {
    server.use(http.get('*/api/v1/auth/example', () => HttpResponse.json({ code: 'people_conflict', title: 'Private account information' }, { status: 400, headers: { 'Content-Type': 'application/problem+json' } })))
    await expect(apiRequest('/api/v1/auth/example')).rejects.toThrow('The code is invalid or expired.')
  })
  it.each([400, 500])('does not expose unrecognized or server exception details for HTTP %s', async status => {
    server.use(http.get('*/api/v1/attendance/current', () => HttpResponse.json({ code: status === 500 ? 'people_conflict' : 'unexpected_exception', title: 'Sensitive SQL exception detail' }, { status, headers: { 'Content-Type': 'application/problem+json' } })))
    try { await apiRequest('/api/v1/attendance/current'); throw new Error('Expected an API failure') }
    catch (error) { expect(error).toBeInstanceOf(ApiError); expect((error as Error).message).not.toContain('Sensitive') }
  })
})
