import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

export const systemStatus = { name: 'SparklingGlam HRMS API', version: '1.0.0', authentication: 'email-otp' }
export const server = setupServer(
  http.get('*/api/v1/system/status', () => HttpResponse.json(systemStatus)),
  http.get('*/api/v1/auth/csrf', () => HttpResponse.json({ requestToken: 'test-csrf-token' })),
  http.get('*/api/v1/auth/me', () => HttpResponse.json({}, { status: 401 })),
  http.post('*/api/v1/auth/refresh', () => new HttpResponse(null, { status: 401 })),
)
