import { z } from 'zod'
import { apiRequest } from '../../services/api-client'

export const correctionsKey = ['attendance-corrections'] as const
export const correctionTypes = ['MissingCheckIn', 'MissingCheckOut', 'MissingFullDay', 'IncorrectCheckIn', 'IncorrectCheckOut', 'TechnicalIssue', 'Other', 'EarlyCheckOut'] as const
export const correctionStatuses = ['Pending', 'MoreInformationRequired', 'Approved', 'Rejected', 'Cancelled'] as const
export const correctionSchema = z.object({
  id: z.string(), employeeId: z.string(), employeeCode: z.string(), employeeName: z.string(), workingDate: z.string(), sessionId: z.string().nullable(), type: z.enum(correctionTypes), requestedInUtc: z.string(), requestedOutUtc: z.string().nullable(), reason: z.string(), status: z.enum(correctionStatuses), assignedApproverUserId: z.string(), isDelegated: z.boolean(), version: z.string(), revision: z.number(), createdAtUtc: z.string(), decisionAtUtc: z.string().nullable(), decisionByUserId: z.string().nullable(), remarks: z.string().nullable(), appliedSessionId: z.string().nullable(),
})
export type Correction = z.infer<typeof correctionSchema>
export type CorrectionScope = 'own' | 'assigned' | 'all'
export type CorrectionInput = { workingDate: string; sessionId: string | null; type: typeof correctionTypes[number]; requestedInUtc: string | null; requestedOutUtc: string | null; reason: string }
const base = '/api/v1/attendance-corrections'
export async function getCorrectionPolicy(signal?: AbortSignal) { return z.object({ windowDays: z.number().int().positive(), maximumSessionHours: z.number().int().positive() }).parse(await apiRequest(`${base}/policy`, { signal, renewSession: true })) }
export async function getCorrections(filters: { scope: CorrectionScope; status: string; page: number; pageSize: number }, signal?: AbortSignal) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '').map(([key, value]) => [key, String(value)]))
  return z.object({ items: z.array(correctionSchema), total: z.number(), page: z.number(), pageSize: z.number() }).parse(await apiRequest(`${base}?${query}`, { signal, renewSession: true }))
}
export async function getCorrection(id: string, signal?: AbortSignal) {
  return z.object({ request: correctionSchema, history: z.array(z.object({ id: z.string(), actorUserId: z.string(), action: z.string(), remarks: z.string().nullable(), originalValuesJson: z.string().nullable(), newValuesJson: z.string().nullable(), createdAtUtc: z.string() })), originalValuesJson: z.string() }).parse(await apiRequest(`${base}/${encodeURIComponent(id)}`, { signal, renewSession: true }))
}
export async function createCorrection(body: CorrectionInput) { return correctionSchema.parse(await apiRequest(base, { method: 'POST', body, renewSession: true })) }
export async function reviseCorrection(id: string, body: { version: string; reason: string; requestedInUtc: string | null; requestedOutUtc: string | null }) { return correctionSchema.parse(await apiRequest(`${base}/${encodeURIComponent(id)}/revise`, { method: 'POST', body, renewSession: true })) }
export async function decideCorrection(id: string, action: 'approve' | 'reject' | 'more-information' | 'cancel', body: { version: string; remarks: string | null }) { return correctionSchema.parse(await apiRequest(`${base}/${encodeURIComponent(id)}/${action}`, { method: 'POST', body, renewSession: true })) }
export function correctionLabel(value: string) { return value.replace(/([a-z])([A-Z])/g, '$1 $2') }
// The organization runs on Nepal time (UTC+05:45, no daylight saving). The API sends and receives UTC.
const nepalOffsetMs = (5 * 60 + 45) * 60_000
const nepalFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23' })
export function nepalTime(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : nepalFormat.format(date) }
export function utcProposal(value: string): string | null {
  if (!value) return null
  const time = Date.parse(`${value}+05:45`)
  return Number.isNaN(time) ? value : new Date(time).toISOString().replace('.000Z', 'Z')
}
export function nepalInput(value: string | null) { return value ? new Date(Date.parse(value) + nepalOffsetMs).toISOString().slice(0, 19) : '' }
export const originalSnapshotSchema = z.object({ recordId: z.string().nullable(), sessionId: z.string().nullable(), checkInAtUtc: z.string().nullable(), checkOutAtUtc: z.string().nullable() })
export function originalSnapshot(value: string) { try { const parsed = originalSnapshotSchema.safeParse(JSON.parse(value)); return parsed.success ? parsed.data : null } catch { return null } }
