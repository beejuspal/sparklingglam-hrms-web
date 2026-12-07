import { z } from 'zod'
import { apiRequest } from '../../services/api-client'

export const usersKey = ['users'] as const
const base = '/api/v1/users'

export const allRoles = ['SuperAdmin', 'AdminHR', 'Finance', 'Manager', 'Employee'] as const
export type RoleCode = typeof allRoles[number]
/** Accounts without an employee record can only hold these. */
export const administratorRoles: RoleCode[] = ['SuperAdmin', 'AdminHR', 'Finance']
export const roleLabels: Record<RoleCode, string> = { SuperAdmin: 'Super administrator', AdminHR: 'HR administrator', Finance: 'Payroll officer', Manager: 'Manager', Employee: 'Employee' }

export const userSchema = z.object({
  id: z.string(), email: z.string(), displayName: z.string(), accountKind: z.enum(['Administrator', 'Employee']),
  status: z.enum(['Active', 'Inactive', 'Blocked', 'Invited']), isActive: z.boolean(), employeeId: z.string().nullable(), employeeCode: z.string().nullable(),
  roles: z.array(z.enum(allRoles)), lastSignInAtUtc: z.string().nullable(), version: z.string(),
})
export type UserAccount = z.infer<typeof userSchema>

export async function getUsers(signal?: AbortSignal) {
  return z.object({ items: z.array(userSchema) }).parse(await apiRequest(base, { signal, renewSession: true })).items
}
export async function createUser(body: { email: string; displayName: string; roles: RoleCode[]; idempotencyKey: string }) {
  return userSchema.parse(await apiRequest(base, { method: 'POST', body, renewSession: true }))
}
export async function changeRoles(id: string, body: { roles: RoleCode[]; version: string }) {
  return userSchema.parse(await apiRequest(`${base}/${encodeURIComponent(id)}/roles`, { method: 'POST', body, renewSession: true }))
}
export async function changeStatus(id: string, body: { active: boolean; version: string }) {
  return userSchema.parse(await apiRequest(`${base}/${encodeURIComponent(id)}/status`, { method: 'POST', body, renewSession: true }))
}
