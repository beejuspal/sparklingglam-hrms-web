import { z } from 'zod'
import { apiRequest } from '../../services/api-client'

export const payrollKey = ['payroll'] as const
const base = '/api/v1/payroll'
const date = z.iso.date()
const opts = (signal?: AbortSignal) => ({ signal, renewSession: true })
const send = (method: 'POST', body: unknown) => ({ method, body, renewSession: true })

export const taxStatuses = ['Single', 'Married'] as const
const componentSchema = z.object({ name: z.string(), amount: z.number() })
export const structureSchema = z.object({ id: z.string(), employeeId: z.string(), effectiveFrom: date, basicMonthly: z.number(), ssfEnrolled: z.boolean(), citMonthly: z.number(), taxStatus: z.enum(taxStatuses), allowances: z.array(componentSchema), deductions: z.array(componentSchema), createdAtUtc: z.string() })
export type SalaryStructure = z.infer<typeof structureSchema>
const salaryEmployeeSchema = z.object({ employeeId: z.string(), employeeCode: z.string(), employeeName: z.string(), status: z.string(), current: structureSchema.nullable() })
export type SalaryEmployee = z.infer<typeof salaryEmployeeSchema>
export type StructureInput = { effectiveFrom: string; basicMonthly: number; ssfEnrolled: boolean; citMonthly: number | null; taxStatus: typeof taxStatuses[number]; allowances: { name: string; amount: number }[]; deductions: { name: string; amount: number }[] }

const slabSchema = z.object({ upperLimit: z.number().nullable(), rate: z.number() })
export type Slab = z.infer<typeof slabSchema>
export const settingsSchema = z.object({ fiscalYear: z.number(), fiscalYearLabel: z.string(), settingsFromFiscalYear: z.number().nullable(), ssfEmployeeRate: z.number(), ssfEmployerRate: z.number(), ssfExemptsFirstSlab: z.boolean(), retirementDeductionCap: z.number().nullable(), singleSlabs: z.array(slabSchema), marriedSlabs: z.array(slabSchema) })
export type PayrollSettings = z.infer<typeof settingsSchema>
export type SettingsInput = Omit<PayrollSettings, 'fiscalYear' | 'fiscalYearLabel' | 'settingsFromFiscalYear'>

export const runStatuses = ['Draft', 'Submitted', 'Approved'] as const
export const runSchema = z.object({ id: z.string(), bsYear: z.number(), bsMonth: z.number(), fiscalYear: z.number(), fromDate: date, toDate: date, monthDays: z.number(), status: z.enum(runStatuses), warnings: z.array(z.string()), employeeCount: z.number(), totalGross: z.number(), totalNet: z.number(), createdByUserId: z.string(), submittedByUserId: z.string().nullable(), submittedAtUtc: z.string().nullable(), approvedByUserId: z.string().nullable(), approvedAtUtc: z.string().nullable(), calculatedAtUtc: z.string(), version: z.string(), monthEnded: z.boolean(), needsRecalculation: z.boolean() })
export type PayrollRun = z.infer<typeof runSchema>
const payLineSchema = z.object({ kind: z.enum(['Earning', 'Deduction', 'Employer']), name: z.string(), amount: z.number() })
export const lineSchema = z.object({ id: z.string(), employeeId: z.string(), employeeCode: z.string(), employeeName: z.string(), paidDays: z.number(), absentDays: z.number(), unpaidLeaveDays: z.number(), basicMonthly: z.number(), earnedBasic: z.number(), allowances: z.number(), includeFestival: z.boolean(), festivalAmount: z.number().nullable(), festival: z.number(), gross: z.number(), ssfEmployee: z.number(), ssfEmployer: z.number(), cit: z.number(), tds: z.number(), otherDeductions: z.number(), totalDeductions: z.number(), net: z.number(), items: z.array(payLineSchema), warnings: z.array(z.string()), adjustmentDays: z.number().optional(), adjustmentReason: z.string().nullable().optional() })
export type PayrollLine = z.infer<typeof lineSchema>
const detailSchema = z.object({ run: runSchema, lines: z.array(lineSchema), history: z.array(z.object({ actorUserId: z.string(), action: z.string(), remarks: z.string().nullable(), createdAtUtc: z.string() })) })
export type PayrollRunDetail = z.infer<typeof detailSchema>
const payslipSummarySchema = z.object({ lineId: z.string(), runId: z.string(), bsYear: z.number(), bsMonth: z.number(), fromDate: date, toDate: date, gross: z.number(), totalDeductions: z.number(), net: z.number(), approvedAtUtc: z.string().nullable() })
const payslipSchema = z.object({ lineId: z.string(), runId: z.string(), bsYear: z.number(), bsMonth: z.number(), fromDate: date, toDate: date, monthDays: z.number(), runStatus: z.enum(runStatuses), organizationName: z.string(), approvedAtUtc: z.string().nullable(), line: lineSchema })
export type Payslip = z.infer<typeof payslipSchema>
export type RunTransition = 'submit' | 'approve' | 'reject'

export async function getSalaryEmployees(signal?: AbortSignal) { return z.object({ items: z.array(salaryEmployeeSchema) }).parse(await apiRequest(base + '/salary/employees', opts(signal))).items }
export async function getStructures(employeeId: string, signal?: AbortSignal) { return z.object({ items: z.array(structureSchema) }).parse(await apiRequest(base + '/salary/employees/' + encodeURIComponent(employeeId) + '/structures', opts(signal))).items }
export async function createStructure(employeeId: string, body: StructureInput) { return structureSchema.parse(await apiRequest(base + '/salary/employees/' + encodeURIComponent(employeeId) + '/structures', send('POST', body))) }
export async function getSettings(fiscalYear: number, signal?: AbortSignal) { return settingsSchema.parse(await apiRequest(base + '/settings/' + fiscalYear, opts(signal))) }
export async function saveSettings(fiscalYear: number, body: SettingsInput) { return settingsSchema.parse(await apiRequest(base + '/settings/' + fiscalYear, send('POST', body))) }
export async function getRuns(signal?: AbortSignal) { return z.object({ items: z.array(runSchema) }).parse(await apiRequest(base + '/runs', opts(signal))).items }
export async function createRun(body: { bsYear: number; bsMonth: number }) { return detailSchema.parse(await apiRequest(base + '/runs', send('POST', body))) }
export async function getRun(id: string, signal?: AbortSignal) { return detailSchema.parse(await apiRequest(base + '/runs/' + encodeURIComponent(id), opts(signal))) }
export async function recalculateRun(id: string, version: string) { return detailSchema.parse(await apiRequest(base + '/runs/' + encodeURIComponent(id) + '/recalculate', send('POST', { version }))) }
export async function transitionRun(id: string, action: RunTransition, body: { version: string; remarks: string | null }) { return detailSchema.parse(await apiRequest(base + '/runs/' + encodeURIComponent(id) + '/' + action, send('POST', body))) }
export async function adjustPaidDays(id: string, employeeId: string, body: { version: string; days: number; reason: string | null }) { return detailSchema.parse(await apiRequest(base + '/runs/' + encodeURIComponent(id) + '/employees/' + encodeURIComponent(employeeId) + '/adjustment', send('POST', body))) }
const goLiveSchema = z.object({ date: z.string().nullable() })
export async function getGoLive(signal?: AbortSignal) { return goLiveSchema.parse(await apiRequest(base + '/go-live', { signal, renewSession: true })) }
export async function saveGoLive(date: string | null) { return goLiveSchema.parse(await apiRequest(base + '/go-live', send('POST', { date }))) }
export async function setFestival(id: string, employeeId: string, body: { version: string; include: boolean; amount: number | null }) { return detailSchema.parse(await apiRequest(base + '/runs/' + encodeURIComponent(id) + '/employees/' + encodeURIComponent(employeeId) + '/festival', send('POST', body))) }
export async function getMyPayslips(signal?: AbortSignal) { return z.object({ items: z.array(payslipSummarySchema) }).parse(await apiRequest(base + '/payslips/me', opts(signal))).items }
export async function getPayslip(lineId: string, signal?: AbortSignal) { return payslipSchema.parse(await apiRequest(base + '/payslips/' + encodeURIComponent(lineId), opts(signal))) }

export const bsMonthNames = ['Baisakh', 'Jestha', 'Ashadh', 'Shrawan', 'Bhadra', 'Ashwin', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'] as const
export const monthLabel = (year: number, month: number) => `${bsMonthNames[month - 1] ?? month} ${year}`
const npr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const money = (value: number) => 'NPR ' + npr.format(value)
export const fiscalYearLabel = (year: number) => `${year}/${String((year + 1) % 100).padStart(2, '0')}`
