import { z } from 'zod'
import { apiRequest, getApiBlob } from '../../services/api-client'

export const leaveKey = ['leave'] as const
const base = '/api/v1/leave'
const date = z.iso.date()
export const dayParts = ['Full', 'AM', 'PM'] as const
export const requestStatuses = ['Pending', 'Approved', 'Rejected', 'Cancelled'] as const
export type DateInput = { startDate: string; endDate: string; dayPart: typeof dayParts[number]; leaveTypeId: string }
const daySchema = z.object({ date, dayPart: z.enum(dayParts), requestedUnits: z.number(), workingUnits: z.number().nullable(), calendarKind: z.string() })
export const exceedPolicies = ['Block', 'Warn'] as const
export const leaveTypeSchema = z.object({ id: z.string(), code: z.string(), name: z.string(), exceedPolicy: z.enum(exceedPolicies), isActive: z.boolean(), isPaid: z.boolean() })
export type LeaveType = z.infer<typeof leaveTypeSchema>
const typeUsageSchema = z.object({ leaveTypeId: z.string().nullable(), name: z.string(), used: z.number(), pending: z.number(), isPaid: z.boolean() })
/** One shared yearly pool for the paid leave types in a BS fiscal year; unpaid leave is listed in byType but not counted. */
export const balanceSchema = z.object({ fiscalYear: z.number(), fiscalYearLabel: z.string(), entitlement: z.number(), used: z.number(), pending: z.number(), remaining: z.number(), byType: z.array(typeUsageSchema) })
export const allowanceSchema = z.object({ yearlyDays: z.number(), version: z.string() })
export type LeaveAllowance = z.infer<typeof allowanceSchema>
export type LeaveBalance = z.infer<typeof balanceSchema>
const quoteSchema = z.object({ employeeId: z.string(), startDate: date, endDate: date, dayPart: z.enum(dayParts), requestedDays: z.number(), workingDays: z.number().nullable(), warnings: z.array(z.string()), days: z.array(daySchema), balances: z.array(balanceSchema).nullable().optional(), exceedsBalance: z.boolean().optional() })
export async function getLeaveTypes(signal?: AbortSignal) { return z.object({ items: z.array(leaveTypeSchema) }).parse(await apiRequest(base + '/types', { signal, renewSession: true })).items }
export async function getLeaveAllowance(signal?: AbortSignal) { return allowanceSchema.parse(await apiRequest(base + '/allowance', { signal, renewSession: true })) }
export async function updateLeaveAllowance(body: { yearlyDays: number; version: string }) { return allowanceSchema.parse(await apiRequest(base + '/allowance', { method: 'POST', body, renewSession: true })) }
export async function getMyBalances(signal?: AbortSignal) { return z.object({ items: z.array(balanceSchema) }).parse(await apiRequest(base + '/me/balances', { signal, renewSession: true })).items }
export const requestSchema = z.object({ id: z.string(), employeeId: z.string(), employeeCode: z.string(), employeeName: z.string(), startDate: date, endDate: date, dayPart: z.enum(dayParts), requestedDays: z.number(), workingDays: z.number().nullable(), reason: z.string(), status: z.enum(requestStatuses), assignedApproverUserId: z.string().nullable(), attachmentId: z.string().nullable(), version: z.string(), createdAtUtc: z.string(), decisionAtUtc: z.string().nullable(), decisionByUserId: z.string().nullable(), remarks: z.string().nullable(), warnings: z.array(z.string()), leaveTypeId: z.string().nullable().optional(), leaveTypeName: z.string().nullable().optional() })
export type LeaveRequest = z.infer<typeof requestSchema>
export type RequestScope = 'own' | 'team' | 'all' | 'assigned'
export type RequestAction = 'approve' | 'reject' | 'cancel'
const detailSchema = z.object({ request: requestSchema, days: z.array(daySchema), history: z.array(z.object({ id: z.string(), actorUserId: z.string(), action: z.string(), remarks: z.string().nullable(), createdAtUtc: z.string() })) })
const deliverySchema = z.object({ id: z.string(), status: z.enum(['Pending', 'Processing', 'Sent', 'Failed', 'Suppressed']), attemptCount: z.number(), safeFailureCode: z.string().nullable(), sentAtUtc: z.string().nullable() })
const opts = (signal?: AbortSignal) => ({ signal, renewSession: true })
export async function quoteLeave(body: DateInput) { return quoteSchema.parse(await apiRequest(base + '/quote', { method: 'POST', body, renewSession: true })) }
export async function submitLeave(body: DateInput & { reason: string; idempotencyKey: string; attachmentId: string | null }) { return requestSchema.parse(await apiRequest(base + '/requests', { method: 'POST', body, renewSession: true })) }
export async function getRequests(filters: { scope: RequestScope; status: string; page: number; pageSize: number }, signal?: AbortSignal) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '').map(([key, value]) => [key, String(value)]))
  return z.object({ items: z.array(requestSchema), total: z.number(), page: z.number(), pageSize: z.number() }).parse(await apiRequest(base + '/requests?' + params, opts(signal)))
}
export async function getRequest(id: string, signal?: AbortSignal) { return detailSchema.parse(await apiRequest(base + '/requests/' + encodeURIComponent(id), opts(signal))) }
export async function decideRequest(id: string, action: RequestAction, body: { version: string; remarks: string | null }) { return requestSchema.parse(await apiRequest(base + '/requests/' + encodeURIComponent(id) + '/' + action, { method: 'POST', body, renewSession: true })) }
export async function getDeliveries(id: string, signal?: AbortSignal) { return z.object({ items: z.array(deliverySchema) }).parse(await apiRequest(base + '/requests/' + encodeURIComponent(id) + '/deliveries', opts(signal))).items }
export async function retryDeliveries(id: string, body: { version: string; remarks: string }) { return z.object({ retried: z.number() }).parse(await apiRequest(base + '/requests/' + encodeURIComponent(id) + '/retry-notifications', { method: 'POST', body, renewSession: true })) }
export async function uploadEvidence(file: File) {
  const contentBase64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result.slice(reader.result.indexOf(',') + 1)) : reject(new Error('Unable to read document.')); reader.onerror = () => reject(new Error('Unable to read document.')); reader.readAsDataURL(file) })
  return z.object({ id: z.string(), fileName: z.string(), contentType: z.string(), sizeBytes: z.number() }).parse(await apiRequest(base + '/evidence', { method: 'POST', body: { fileName: file.name, contentType: file.type, contentBase64 }, renewSession: true }))
}
export async function downloadEvidence(id: string) { const blob = await getApiBlob(base + '/evidence/' + encodeURIComponent(id)); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'leave-evidence' + (blob.type === 'application/pdf' ? '.pdf' : blob.type === 'image/png' ? '.png' : ''); link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) }
