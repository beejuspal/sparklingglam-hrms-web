import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { server } from '../../tests/mocks/server'
import { getApiJson } from './api-client'

describe('read-only API transport', () => {
  it('rejects external URLs', async () => {
    await expect(getApiJson('https://example.com/api/data')).rejects.toThrow('Invalid API route')
  })
  it('rejects non-JSON successful responses', async () => {
    server.use(http.get('*/api/v1/system/status', () => HttpResponse.html('<html>Unexpected proxy page</html>')))
    await expect(getApiJson('/api/v1/system/status')).rejects.toThrow('unexpected response')
  })
  it('sends browser credentials without inventing an authorization header', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    let authorization: string | null = null
    server.use(http.get('*/api/v1/system/status', ({ request }) => {
      authorization = request.headers.get('authorization')
      return HttpResponse.json({ ok: true })
    }))
    await getApiJson('/api/v1/system/status')
    expect(fetchSpy).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ credentials: 'include' }))
    expect(authorization).toBeNull()
  })
})
