import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { ApiError, apiRequest, authenticationChanged } from '../../services/api-client'

export const meSchema = z.object({
  id: z.string(), employeeId: z.string().nullable(), displayName: z.string(), email: z.string(),
  roles: z.array(z.string()), permissions: z.array(z.string()),
  session: z.object({ id: z.string(), authenticatedAtUtc: z.string(), absoluteExpiresAtUtc: z.string(), authMethod: z.literal('email-otp') }),
})
export type CurrentUser = z.infer<typeof meSchema>
export const meKey = ['auth', 'me'] as const
const challengeSchema = z.object({ challengeId: z.string(), expiresInSeconds: z.number(), resendAfterSeconds: z.number(), message: z.string() })
export type OtpChallenge = z.infer<typeof challengeSchema>

export async function getMe(signal?: AbortSignal) {
  try { return meSchema.parse(await apiRequest('/api/v1/auth/me', { signal, renewSession: true })) }
  catch (error) { if (error instanceof ApiError && error.status === 401) return null; throw error }
}
export function useCurrentUser() {
  return useQuery({ queryKey: meKey, queryFn: ({ signal }) => getMe(signal), retry: false, staleTime: 30_000 })
}
export async function requestOtp(email: string) {
  return challengeSchema.parse(await apiRequest('/api/v1/auth/request-otp', { method: 'POST', body: { email } }))
}
export async function resendOtp(challengeId: string) {
  return challengeSchema.parse(await apiRequest('/api/v1/auth/resend-otp', { method: 'POST', body: { challengeId } }))
}
export async function verifyOtp(challengeId: string, otp: string) {
  const result = z.object({ user: meSchema, permissions: z.array(z.string()) }).parse(
    await apiRequest('/api/v1/auth/verify-otp', { method: 'POST', body: { challengeId, otp } }),
  )
  authenticationChanged('signed-in')
  return result.user
}
export async function logout(all = false) {
  await apiRequest(`/api/v1/auth/${all ? 'logout-all' : 'logout'}`, { method: 'POST', renewSession: all, freshCsrf: true })
  authenticationChanged('signed-out')
}
export const sessionSchema = z.object({
  id: z.string(), isCurrent: z.boolean(), createdAtUtc: z.string(), lastActivityAtUtc: z.string(),
  absoluteExpiresAtUtc: z.string(), deviceLabel: z.string().nullable(),
})
export type UserSession = z.infer<typeof sessionSchema>
export async function getSessions(signal?: AbortSignal) {
  return z.object({ items: z.array(sessionSchema) }).parse(await apiRequest('/api/v1/auth/sessions', { signal, renewSession: true })).items
}
export async function revokeSession(id: string) {
  await apiRequest(`/api/v1/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE', renewSession: true })
}

export function authError(error: unknown) {
  return error instanceof ApiError ? error.message : 'The request could not be completed. Please try again.'
}
