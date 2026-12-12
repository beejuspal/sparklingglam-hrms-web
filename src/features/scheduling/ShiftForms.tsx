import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { EmptyState, StatusBadge } from '../../components/shared/WorkspaceUI'
import { getEmployees } from '../people/api'
import { Field, PeopleError } from '../people/shared'
import { BsDate, BsDateField } from './BsDateField'
import { endAssignment, getAssignments, getShifts, saveAssignment, saveShift, schedulingKey, type Assignment, type Shift } from './api'

const integer = z.string().regex(/^\d+$/, 'Enter a whole number, including 0 when none applies.')
const shiftFields = z.object({ code: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(150), effectiveFrom: z.iso.date('Choose an effective start date.'), timeZoneId: z.string().trim().min(1), startTime: z.string().regex(/^\d{2}:\d{2}$/), endTime: z.string().regex(/^\d{2}:\d{2}$/), workingDays: z.array(z.string()).min(1, 'Choose at least one working day.'), optionalHolidayQuota: integer, isActive: z.boolean() }).refine(value => value.startTime !== value.endTime, { path: ['endTime'], message: 'Start and end time must differ.' })
type ShiftValues = z.infer<typeof shiftFields>
const weekdays = [[1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday'], [6, 'Saturday'], [7, 'Sunday']] as const

/** The API still requires these shift values, but nothing reads them, so they are filled in instead of asked for. */
function unusedShiftRules(startTime: string, endTime: string) {
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
  const length = (minutes(endTime) - minutes(startTime) + 1440) % 1440
  return { graceMinutes: 0, fullDayMinutes: length, halfDayMinutes: Math.max(1, Math.floor(length / 2)), overtimeEligible: false }
}

export function ShiftsPanel({ timeZoneId }: { timeZoneId: string }) {
  const shifts = useQuery({ queryKey: [...schedulingKey, 'shifts'], queryFn: ({ signal }) => getShifts(signal) })
  const [editing, setEditing] = useState<Shift | 'new' | null>(null)
  return <section className="mt-7" aria-labelledby="shifts-title"><div className="flex flex-wrap items-center justify-between gap-3"><h2 id="shifts-title" className="text-xl font-semibold">Work shifts</h2><div className="flex gap-3"><button className="secondary-button" type="button" onClick={() => { setEditing(null); void shifts.refetch() }}>Refresh shifts</button><button className="primary-button" type="button" onClick={() => setEditing('new')}>Add shift</button></div></div>
    {editing && <ShiftForm key={editing === 'new' ? 'new' : editing.version} shift={editing === 'new' ? undefined : editing} timeZoneId={timeZoneId} onClose={() => setEditing(null)} />}
    {shifts.isPending && <p className="mt-5" role="status">Loading shifts…</p>}{shifts.isError && <PeopleError error={shifts.error} />}
    {shifts.data?.length === 0 && <EmptyState>No shifts configured. Add a shift and choose its working days explicitly.</EmptyState>}
    <div className="mt-5 space-y-4">{shifts.data?.map(shift => <article className="auth-panel" key={shift.id}><div className="flex flex-wrap items-center justify-between gap-4"><div><h3 className="text-lg font-semibold">{shift.name}</h3><p className="mt-1 text-sm text-stone-500">{shift.code}</p></div><button className="secondary-button" type="button" onClick={() => setEditing(shift)}>Add revision</button></div><ol className="mt-5 divide-y divide-stone-100">{[...shift.revisions].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)).map(revision => <li className="py-4" key={revision.id}><div className="flex flex-wrap items-center gap-3"><strong className="text-sm">{revision.startTime}–{revision.endTime}</strong><StatusBadge value={revision.isActive ? 'Active' : 'Inactive'} /><span className="text-sm text-stone-500">From <BsDate value={revision.effectiveFrom} /> · {revision.timeZoneId}</span></div><p className="mt-2 text-sm text-stone-600">Working days: {weekdays.filter(([day]) => revision.workingDays.includes(day)).map(([, label]) => label).join(', ')}</p><p className="mt-2 text-xs text-stone-500">Optional holiday quota {revision.optionalHolidayQuota} per leave period</p></li>)}</ol></article>)}</div>
  </section>
}

function ShiftForm({ shift, timeZoneId, onClose }: { shift?: Shift; timeZoneId: string; onClose: () => void }) {
  const client = useQueryClient()
  const latest = shift ? [...shift.revisions].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] : undefined
  const { register, control, setValue, handleSubmit, formState: { errors } } = useForm<ShiftValues>({ resolver: zodResolver(shiftFields), defaultValues: { code: shift?.code ?? '', name: shift?.name ?? '', effectiveFrom: '', timeZoneId: latest?.timeZoneId ?? timeZoneId, startTime: latest?.startTime ?? '', endTime: latest?.endTime ?? '', workingDays: latest?.workingDays.map(String) ?? [], optionalHolidayQuota: latest ? String(latest.optionalHolidayQuota) : '', isActive: latest?.isActive ?? true } })
  const effectiveFrom = useWatch({ control, name: 'effectiveFrom' })
  const mutation = useMutation({ retry: false, mutationFn: (values: ShiftValues) => saveShift({ ...values, workingDays: values.workingDays.map(Number), ...unusedShiftRules(values.startTime, values.endTime), optionalHolidayQuota: Number(values.optionalHolidayQuota), version: shift?.version }, shift?.id), onSuccess: async () => { await client.invalidateQueries({ queryKey: schedulingKey }); onClose() } })
  return <form className="auth-panel mt-5" noValidate onSubmit={handleSubmit(values => mutation.mutate(values))}><h3 className="text-lg font-semibold">{shift ? 'New shift revision' : 'New work shift'}</h3><p className="mt-2 text-sm text-stone-500">A revision preserves earlier rules. Choose a later effective date; end times before start times create an overnight shift.</p><div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
    <Field label="Shift code" htmlFor="shift-code" error={errors.code?.message}><input className="text-input" id="shift-code" readOnly={!!shift} {...register('code')} /></Field><Field label="Shift name" htmlFor="shift-name" error={errors.name?.message}><input className="text-input" id="shift-name" {...register('name')} /></Field><BsDateField id="shift-effective" label="Effective from (BS)" value={effectiveFrom} onChange={value => setValue('effectiveFrom', value, { shouldValidate: true })} error={errors.effectiveFrom?.message} required />
    <Field label="Timezone" htmlFor="shift-zone" error={errors.timeZoneId?.message}><input className="text-input" id="shift-zone" {...register('timeZoneId')} /></Field><Field label="Start time" htmlFor="shift-start" error={errors.startTime?.message}><input className="text-input" id="shift-start" type="time" {...register('startTime')} /></Field><Field label="End time" htmlFor="shift-end" error={errors.endTime?.message}><input className="text-input" id="shift-end" type="time" {...register('endTime')} /></Field>
    {<Field label="Optional holidays per leave period" htmlFor="shift-quota" error={errors.optionalHolidayQuota?.message}><input className="text-input" id="shift-quota" inputMode="numeric" {...register('optionalHolidayQuota')} /></Field>}
  </div><fieldset className="mt-6"><legend className="field-label">Working days</legend><div className="mt-3 flex flex-wrap gap-4">{weekdays.map(([day, label]) => <label className="flex items-center gap-2 text-sm" key={day}><input type="checkbox" value={String(day)} {...register('workingDays')} />{label}</label>)}</div>{errors.workingDays && <p className="field-error" role="alert">{errors.workingDays.message}</p>}</fieldset><div className="mt-5 flex flex-wrap gap-5"><label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('isActive')} />Revision active</label></div>{mutation.isError && <PeopleError error={mutation.error} />}<div className="form-actions"><button className="primary-button" type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : 'Save shift'}</button><button className="secondary-button" type="button" onClick={onClose}>Cancel</button></div></form>
}

const assignmentFields = z.object({ shiftId: z.string().min(1, 'Choose a shift.'), effectiveFrom: z.iso.date('Choose the assignment start date.'), effectiveTo: z.union([z.literal(''), z.iso.date()]) }).refine(value => !value.effectiveTo || value.effectiveTo > value.effectiveFrom, { path: ['effectiveTo'], message: 'End date must follow the start date.' })
type AssignmentValues = z.infer<typeof assignmentFields>

export function AssignmentPanel() {
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const employees = useQuery({ queryKey: [...schedulingKey, 'employees', search], queryFn: ({ signal }) => getEmployees({ scope: 'all', search, status: '', departmentId: '', page: 1, pageSize: 20 }, signal) })
  return <section className="mt-7"><h2 className="text-xl font-semibold">Employee shift assignments</h2><form className="auth-panel mt-5 flex flex-wrap items-end gap-4" onSubmit={event => { event.preventDefault(); setSearch(draft) }}><Field label="Search employee" htmlFor="schedule-employee-search"><input className="text-input" id="schedule-employee-search" value={draft} maxLength={100} onChange={event => setDraft(event.target.value)} /></Field><button className="secondary-button" type="submit">Search employees</button><Field label="Employee" htmlFor="schedule-employee"><select className="text-input" id="schedule-employee" value={employeeId} onChange={event => setEmployeeId(event.target.value)}><option value="">Choose an employee…</option>{employees.data?.items.map(employee => <option key={employee.id} value={employee.id}>{employee.firstName} {employee.lastName} ({employee.employeeCode})</option>)}</select></Field></form>{employees.isError && <PeopleError error={employees.error} />}{employeeId && <EmployeeAssignments key={employeeId} employeeId={employeeId} />}</section>
}

function EmployeeAssignments({ employeeId }: { employeeId: string }) {
  const client = useQueryClient()
  const assignments = useQuery({ queryKey: [...schedulingKey, 'assignments', employeeId], queryFn: ({ signal }) => getAssignments(employeeId, signal) })
  const shifts = useQuery({ queryKey: [...schedulingKey, 'shifts'], queryFn: ({ signal }) => getShifts(signal) })
  const [ending, setEnding] = useState<Assignment | null>(null)
  const [formEpoch, setFormEpoch] = useState(0)
  const { register, control, setValue, handleSubmit, reset, formState: { errors } } = useForm<AssignmentValues>({ resolver: zodResolver(assignmentFields), defaultValues: { shiftId: '', effectiveFrom: '', effectiveTo: '' } })
  const [from, to] = useWatch({ control, name: ['effectiveFrom', 'effectiveTo'] })
  const save = useMutation({ retry: false, mutationFn: (values: AssignmentValues) => saveAssignment(employeeId, { ...values, effectiveTo: values.effectiveTo || null }), onSuccess: async () => { await client.invalidateQueries({ queryKey: schedulingKey }); reset(); setFormEpoch(previous => previous + 1) } })
  return <><p className="mt-5"><Link className="underline" to={'/app/calendar/employees/' + encodeURIComponent(employeeId)}>View employee work calendar</Link></p><form key={formEpoch} className="auth-panel mt-5" noValidate onSubmit={handleSubmit(values => save.mutate(values))}><h3 className="text-lg font-semibold">Assign a shift</h3><p className="mt-2 text-sm text-stone-500">Dates include the start and exclude the end. Existing overlapping assignments must be ended first.</p><div className="mt-5 grid gap-5 sm:grid-cols-3"><Field label="Work shift" htmlFor="assignment-shift" error={errors.shiftId?.message}><select className="text-input" id="assignment-shift" {...register('shiftId')}><option value="">Choose a shift…</option>{shifts.data?.map(shift => <option key={shift.id} value={shift.id}>{shift.name} ({shift.code})</option>)}</select></Field><BsDateField id="assignment-from" label="Assignment from (BS)" value={from} onChange={value => setValue('effectiveFrom', value, { shouldValidate: true })} error={errors.effectiveFrom?.message} required /><BsDateField id="assignment-to" label="Assignment end (BS, exclusive, optional)" value={to} onChange={value => setValue('effectiveTo', value, { shouldValidate: true })} error={errors.effectiveTo?.message} /></div>{save.isError && <PeopleError error={save.error} />}<div className="form-actions"><button className="primary-button" type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Assign shift'}</button><button className="secondary-button" type="button" onClick={() => { setEnding(null); void assignments.refetch(); void shifts.refetch() }}>Refresh assignments</button></div></form>
    {shifts.isError && <PeopleError error={shifts.error} />}{assignments.isPending && <p className="mt-5" role="status">Loading shift assignments…</p>}{assignments.isError && <PeopleError error={assignments.error} />}{assignments.data?.length === 0 && <EmptyState>No shift assignments for this employee.</EmptyState>}{ending && <EndAssignment key={ending.version} assignment={ending} onClose={() => setEnding(null)} />}<ul className="mt-5 space-y-3">{assignments.data?.map(item => <li className="auth-panel flex flex-wrap items-center justify-between gap-4" key={item.id}><div><h3 className="font-semibold">{item.shiftName} ({item.shiftCode})</h3><p className="mt-2 text-sm text-stone-600"><BsDate value={item.effectiveFrom} /> → {item.effectiveTo ? <BsDate value={item.effectiveTo} /> : 'Ongoing'}{item.effectiveTo && ' (exclusive)'}</p></div>{!item.effectiveTo && <button className="secondary-button" type="button" onClick={() => setEnding(item)}>End shift assignment</button>}</li>)}</ul></>
}

function EndAssignment({ assignment, onClose }: { assignment: Assignment; onClose: () => void }) {
  const client = useQueryClient()
  const [to, setTo] = useState('')
  const mutation = useMutation({ retry: false, mutationFn: () => endAssignment(assignment.id, { version: assignment.version, effectiveTo: to }), onSuccess: async () => { await client.invalidateQueries({ queryKey: schedulingKey }); onClose() } })
  return <form className="auth-panel mt-5" onSubmit={event => { event.preventDefault(); mutation.mutate() }}><h3 className="text-lg font-semibold">End {assignment.shiftName} assignment</h3><div className="mt-5 max-w-sm"><BsDateField id="end-shift-date" label="End date (BS, exclusive)" value={to} onChange={setTo} required /></div>{mutation.isError && <PeopleError error={mutation.error} />}<div className="form-actions"><button className="primary-button" type="submit" disabled={mutation.isPending || !to}>End assignment</button><button className="secondary-button" type="button" onClick={onClose}>Cancel</button></div></form>
}

