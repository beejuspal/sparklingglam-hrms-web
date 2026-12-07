import { z } from 'zod'
import { apiRequest } from '../../services/api-client'

export const lookupKinds = ['departments', 'designations', 'locations'] as const
export type LookupKind = typeof lookupKinds[number]
export const lookupSchema = z.object({ id: z.string(), code: z.string(), name: z.string(), isActive: z.boolean(), parentDepartmentId: z.string().nullable(), address: z.string().nullable(), version: z.string() })
export type Lookup = z.infer<typeof lookupSchema>
export const employeeSchema = z.object({
  id: z.string(), userId: z.string().nullable(), employeeCode: z.string(), firstName: z.string(), lastName: z.string(), workEmail: z.string(), phone: z.string().nullable(),
  joiningDate: z.string(), leavingDate: z.string().nullable(), status: z.enum(['Active', 'Inactive', 'Resigned']), version: z.string(),
  emergencyContact: z.object({ name: z.string(), relationship: z.string(), phone: z.string() }).nullable().optional(), photoFileObjectId: z.string().nullable().optional(),
})
export type Employee = z.infer<typeof employeeSchema>
export type EmployeeScope = 'all' | 'team' | 'own'
export interface EmployeeFilters { scope: EmployeeScope; search: string; status: string; departmentId: string; page: number; pageSize: number }
const interval = { id: z.string(), effectiveFrom: z.string(), effectiveTo: z.string().nullable() }
const assignmentsSchema = z.object({
  employment: z.array(z.object({ ...interval, departmentId: z.string(), designationId: z.string(), workLocationId: z.string(), employmentType: z.string() })),
  managers: z.array(z.object({ ...interval, managerEmployeeId: z.string() })),
  approvers: z.array(z.object({ ...interval, approverUserId: z.string(), requestKind: z.string() })),
})
export type Assignments = z.infer<typeof assignmentsSchema>
export const peopleKey = ['people'] as const
const base = '/api/v1/people'
export function lookupKey(kind: LookupKind) { return [...peopleKey, 'lookups', kind] }
export async function getLookups(kind: LookupKind, signal?: AbortSignal) {
  return z.object({ items: z.array(lookupSchema) }).parse(await apiRequest(`${base}/lookups/${kind}`, { signal, renewSession: true })).items
}
export async function saveLookup(kind: LookupKind, body: { code: string; name: string; isActive: boolean; parentDepartmentId: string | null; address: string | null; version?: string }, id?: string) {
  return lookupSchema.parse(await apiRequest(`${base}/lookups/${kind}${id ? `/${encodeURIComponent(id)}` : ''}`, { method: 'POST', body, renewSession: true }))
}
export async function getEmployees(filters: EmployeeFilters, signal?: AbortSignal) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '').map(([key, value]) => [key, String(value)]))
  return z.object({ items: z.array(employeeSchema), total: z.number(), page: z.number(), pageSize: z.number() }).parse(await apiRequest(`${base}/employees?${query}`, { signal, renewSession: true }))
}
export async function getEmployee(id: string, signal?: AbortSignal) {
  return employeeSchema.parse(await apiRequest(`${base}/employees/${encodeURIComponent(id)}`, { signal, renewSession: true }))
}
export async function saveEmployee(body: Omit<Employee, 'id' | 'userId' | 'version'> & { version?: string }, id?: string) {
  return employeeSchema.parse(await apiRequest(`${base}/employees${id ? `/${encodeURIComponent(id)}` : ''}`, { method: 'POST', body, renewSession: true }))
}
export async function getAssignments(id: string, signal?: AbortSignal) {
  return assignmentsSchema.parse(await apiRequest(`${base}/employees/${encodeURIComponent(id)}/assignments`, { signal, renewSession: true }))
}
export async function saveAssignment(id: string, kind: 'employment' | 'manager' | 'approver', body: Record<string, string | null>) {
  return employeeSchema.parse(await apiRequest(`${base}/employees/${encodeURIComponent(id)}/${kind}`, { method: 'POST', body, renewSession: true }))
}
export async function getApprovers(search: string, requestKind: string, signal?: AbortSignal) {
  return z.object({ items: z.array(z.object({ id: z.string(), displayName: z.string(), email: z.string() })) }).parse(await apiRequest(`${base}/approvers?search=${encodeURIComponent(search)}&requestKind=${encodeURIComponent(requestKind)}`, { signal, renewSession: true })).items
}
export async function endAssignment(id: string, kind: 'employment' | 'manager' | 'approver', assignmentId: string, effectiveTo: string, version: string) {
  return employeeSchema.parse(await apiRequest(`${base}/employees/${encodeURIComponent(id)}/${kind}/${encodeURIComponent(assignmentId)}/end`, { method: 'POST', body: { effectiveTo, version }, renewSession: true }))
}
