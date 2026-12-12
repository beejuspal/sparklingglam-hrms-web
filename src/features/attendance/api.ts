import { z } from 'zod'
import { apiRequest } from '../../services/api-client'

export const attendanceKey = ['attendance'] as const
export const attendanceRecordSchema = z.object({
  id: z.string(), employeeId: z.string(), workingDate: z.string(), timeZoneId: z.string(), classification: z.string(), completeness: z.string(),
  workedSeconds: z.number(), breakSeconds: z.number(), version: z.string(),
  sessions: z.array(z.object({ id: z.string(), checkInAtUtc: z.string(), checkOutAtUtc: z.string().nullable(), missedCheckOutAtUtc: z.string().nullable().optional(), source: z.string(), version: z.string(), breaks: z.array(z.object({ id: z.string(), startAtUtc: z.string(), endAtUtc: z.string().nullable() })) })),
})
export type AttendanceRecord = z.infer<typeof attendanceRecordSchema>
export type ClockAction = 'check-in' | 'check-out'
const base = '/api/v1/attendance'
export async function getCurrentAttendance(signal?: AbortSignal) {
  return z.object({ record: attendanceRecordSchema.nullable(), openSessionId: z.string().nullable(), canCheckIn: z.boolean(), canCheckOut: z.boolean(), officeStartTime: z.string(), officeEndTime: z.string(), checkOutDeadlineTime: z.string().optional(), weeklyOff: z.boolean().optional(), workingDate: z.string().optional(), timeZoneId: z.string().optional(), shiftName: z.string().nullable().optional(), earlyCheckoutRequest: z.object({ id: z.string(), status: z.string(), requestedOutUtc: z.string().nullable(), reason: z.string() }).nullable().optional() }).parse(await apiRequest(`${base}/current`, { signal, renewSession: true }))
}
export async function clockAttendance(action: ClockAction, idempotencyKey: string) {
  return attendanceRecordSchema.parse(await apiRequest(`${base}/${action}`, { method: 'POST', body: {}, idempotencyKey, renewSession: true }))
}
export async function getAttendanceHistory(employeeId: string | null, filters: { from: string; to: string; page: number; pageSize: number }, signal?: AbortSignal) {
  const path = employeeId ? `/employees/${encodeURIComponent(employeeId)}` : '/me'
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '').map(([key, value]) => [key, String(value)]))
  return z.object({ items: z.array(attendanceRecordSchema), total: z.number(), page: z.number(), pageSize: z.number(), from: z.iso.date().optional(), to: z.iso.date().optional(), employee: z.object({ id: z.string(), employeeCode: z.string(), fullName: z.string(), workEmail: z.string(), status: z.string() }).optional() }).parse(await apiRequest(`${base}${path}?${query}`, { signal, renewSession: true }))
}
/** The API marks a day MissedCheckOut when nobody checked out by the end time plus the grace period; it counts as absent. */
export function completenessLabel(value: string) {
  return value === 'MissedCheckOut' ? 'Absent (missed check-out)' : value
}
export function missingCheckOutLink(workingDate: string, sessionId: string) {
  return `/app/attendance-corrections/new?type=MissingCheckOut&workingDate=${encodeURIComponent(workingDate)}&sessionId=${encodeURIComponent(sessionId)}`
}
export function elapsed(seconds: number) {
  const value = Math.max(0, Math.floor(seconds))
  return `${Math.floor(value / 3600)}h ${Math.floor(value % 3600 / 60)}m ${value % 60}s`
}
export function attendanceInstant(value: string | null, timeZone: string) {
  if (!value) return 'Open'
  try { return `${new Intl.DateTimeFormat('en-GB', { timeZone, dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23' }).format(new Date(value))} (${timeZone})` }
  catch { return value }
}
