import { z } from 'zod'
import { apiRequest } from '../../services/api-client'

export const schedulingKey = ['scheduling'] as const
export const calendarKey = ['calendar-conversion'] as const
const date = z.iso.date()
export const calendarMetadataSchema = z.object({ minAd: date, maxAd: date, minBs: z.string(), maxBs: z.string(), todayAd: date, todayBs: z.string(), timeZoneId: z.string(), months: z.array(z.object({ value: z.number(), name: z.string() })) })
const conversionSchema = z.object({ ad: date, bs: z.string(), bsYear: z.number(), bsMonth: z.number(), bsDay: z.number(), daysInBsMonth: z.number() })
export async function getCalendarMetadata(signal?: AbortSignal) { return calendarMetadataSchema.parse(await apiRequest('/api/v1/calendar/metadata', { signal, renewSession: true })) }
export async function convertDate(kind: 'ad' | 'bs', value: string, signal?: AbortSignal) { return conversionSchema.parse(await apiRequest('/api/v1/calendar/convert?' + kind + '=' + encodeURIComponent(value), { signal, renewSession: true })) }

export const revisionSchema = z.object({ id: z.string(), effectiveFrom: date, timeZoneId: z.string(), startTime: z.string(), endTime: z.string(), workingDays: z.array(z.number()), graceMinutes: z.number(), fullDayMinutes: z.number(), halfDayMinutes: z.number(), overtimeEligible: z.boolean(), optionalHolidayQuota: z.number(), isActive: z.boolean() })
export const shiftSchema = z.object({ id: z.string(), code: z.string(), name: z.string(), version: z.string(), revisions: z.array(revisionSchema) })
export type Shift = z.infer<typeof shiftSchema>
export type ShiftInput = Omit<z.infer<typeof revisionSchema>, 'id'> & { code: string; name: string; version?: string }
export const assignmentSchema = z.object({ id: z.string(), employeeId: z.string(), shiftId: z.string(), shiftCode: z.string(), shiftName: z.string(), effectiveFrom: date, effectiveTo: date.nullable(), version: z.string() })
export type Assignment = z.infer<typeof assignmentSchema>
export const recurrenceKinds = ['None', 'AnnualGregorian', 'AnnualBikramSambat'] as const
export const holidaySchema = z.object({ id: z.string(), name: z.string(), date, description: z.string(), type: z.enum(['Mandatory', 'Optional']), isPaid: z.boolean(), isActive: z.boolean(), recurrence: z.enum(recurrenceKinds), departmentId: z.string().nullable(), workLocationId: z.string().nullable(), version: z.string() })
export type Holiday = z.infer<typeof holidaySchema>
export type HolidayInput = Omit<Holiday, 'id' | 'version'> & { version?: string }
export const specialDaySchema = z.object({ id: z.string(), date, employeeId: z.string().nullable(), isPaid: z.boolean(), reason: z.string(), isActive: z.boolean(), version: z.string() })
export type SpecialDay = z.infer<typeof specialDaySchema>
export const periodSchema = z.object({ id: z.string(), kind: z.enum(['Fiscal', 'Leave']), name: z.string(), from: date, to: date, version: z.string() })
export type Period = z.infer<typeof periodSchema>
export const daySchema = z.object({ date, shiftRevisionId: z.string().nullable(), shiftName: z.string().nullable(), timeZoneId: z.string(), kind: z.enum(['Unconfigured', 'WorkingDay', 'Holiday', 'WeeklyOff', 'Conflict']), isPaid: z.boolean().nullable(), holidayIds: z.array(z.string()), holidayNames: z.array(z.string()), selectedOptionalHolidayIds: z.array(z.string()), optionalHolidayQuota: z.number(), detail: z.string().nullable(), optionalHolidays: z.array(z.object({ id: z.string(), name: z.string(), isPaid: z.boolean() })) })
export type CalendarDay = z.infer<typeof daySchema>
export const selectionSchema = z.object({ id: z.string(), holidayId: z.string(), date, periodId: z.string(), status: z.enum(['Selected', 'Cancelled']), version: z.string() })
export type Selection = z.infer<typeof selectionSchema>
const base = '/api/v1/scheduling'
const options = (signal?: AbortSignal) => ({ signal, renewSession: true })
export async function getShifts(signal?: AbortSignal) { return z.object({ items: z.array(shiftSchema) }).parse(await apiRequest(base + '/shifts', options(signal))).items }
export async function saveShift(input: ShiftInput, id?: string) { return shiftSchema.parse(await apiRequest(base + '/shifts' + (id ? '/' + encodeURIComponent(id) + '/revisions' : ''), { method: 'POST', body: input, renewSession: true })) }
export async function getAssignments(employeeId: string, signal?: AbortSignal) { return z.object({ items: z.array(assignmentSchema) }).parse(await apiRequest(base + '/assignments?employeeId=' + encodeURIComponent(employeeId), options(signal))).items }
export async function saveAssignment(employeeId: string, body: { shiftId: string; effectiveFrom: string; effectiveTo: string | null }) { return assignmentSchema.parse(await apiRequest(base + '/employees/' + encodeURIComponent(employeeId) + '/assignments', { method: 'POST', body, renewSession: true })) }
export async function endAssignment(id: string, body: { version: string; effectiveTo: string }) { return assignmentSchema.parse(await apiRequest(base + '/assignments/' + encodeURIComponent(id) + '/end', { method: 'POST', body, renewSession: true })) }
export async function getHolidays(signal?: AbortSignal) { return z.object({ items: z.array(holidaySchema) }).parse(await apiRequest(base + '/holidays', options(signal))).items }
export async function saveHoliday(body: HolidayInput, id?: string) { return holidaySchema.parse(await apiRequest(base + '/holidays' + (id ? '/' + encodeURIComponent(id) : ''), { method: 'POST', body, renewSession: true })) }
export async function getSpecialDays(signal?: AbortSignal) { return z.object({ items: z.array(specialDaySchema) }).parse(await apiRequest(base + '/special-days', options(signal))).items }
export async function saveSpecialDay(body: Omit<SpecialDay, 'id' | 'version'> & { version?: string }, id?: string) { return specialDaySchema.parse(await apiRequest(base + '/special-days' + (id ? '/' + encodeURIComponent(id) : ''), { method: 'POST', body, renewSession: true })) }
export async function getPeriods(signal?: AbortSignal) { return z.object({ items: z.array(periodSchema) }).parse(await apiRequest(base + '/periods', options(signal))).items }
export async function savePeriod(body: Omit<Period, 'id' | 'version'> & { version?: string }, id?: string) { return periodSchema.parse(await apiRequest(base + '/periods' + (id ? '/' + encodeURIComponent(id) : ''), { method: 'POST', body, renewSession: true })) }
export async function getCalendar(employeeId: string | null, from: string, to: string, signal?: AbortSignal) { return z.object({ employeeId: z.string(), employee: z.object({ id: z.string(), employeeCode: z.string(), fullName: z.string(), workEmail: z.string(), status: z.string() }).optional(), from: date, to: date, days: z.array(daySchema) }).parse(await apiRequest(base + (employeeId ? '/employees/' + encodeURIComponent(employeeId) : '/me') + '/calendar?' + new URLSearchParams({ from, to }), options(signal))) }
export async function getSelections(periodId: string, signal?: AbortSignal) { return z.object({ items: z.array(selectionSchema) }).parse(await apiRequest(base + '/me/optional-holidays?periodId=' + encodeURIComponent(periodId), options(signal))).items }
export async function selectHoliday(body: { holidayId: string; date: string; periodId: string }) { return selectionSchema.parse(await apiRequest(base + '/me/optional-holidays', { method: 'POST', body, renewSession: true })) }
export async function cancelSelection(id: string, version: string) { return selectionSchema.parse(await apiRequest(base + '/me/optional-holidays/' + encodeURIComponent(id) + '/cancel', { method: 'POST', body: { version }, renewSession: true })) }
