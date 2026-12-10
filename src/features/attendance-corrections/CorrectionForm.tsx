import { PageHeader } from '../../components/shared/WorkspaceUI'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { useCurrentUser } from '../auth/api'
import { attendanceInstant, getAttendanceHistory } from '../attendance/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { correctionsKey, correctionLabel, correctionTypes, createCorrection, getCorrectionPolicy, reviseCorrection, utcInput, utcProposal, type Correction } from './api'

const timestamp = z.string().refine(value => value === '' || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(value), 'Enter a valid UTC date and time.')
const fieldsSchema = z.object({ workingDate: z.iso.date('Choose the organization-local working date.'), sessionId: z.string(), type: z.enum(correctionTypes), requestedIn: timestamp, requestedOut: timestamp, reason: z.string().trim().min(1, 'Explain what needs correcting.').max(2000) })
const formSchema = (maximumHours: number) => fieldsSchema.superRefine((value, context) => {
  const issue = (path: 'sessionId' | 'requestedIn' | 'requestedOut', message: string) => context.addIssue({ code: 'custom', path: [path], message })
  if (value.type === 'MissingFullDay' || value.type === 'MissingCheckIn') {
    if (value.sessionId) issue('sessionId', 'A missing session must not target an existing session.')
    if (!value.requestedIn) issue('requestedIn', 'Enter the missing check-in time in UTC.')
    if (value.type === 'MissingFullDay' && !value.requestedOut) issue('requestedOut', 'Enter the missing check-out time in UTC.')
  }
  if (['MissingCheckOut', 'IncorrectCheckIn', 'IncorrectCheckOut', 'EarlyCheckOut'].includes(value.type) && !value.sessionId) issue('sessionId', 'Choose the recorded session to correct.')
  if (value.type === 'EarlyCheckOut' || value.type === 'MissingCheckOut') return
  if (value.type === 'IncorrectCheckIn' && !value.requestedIn) issue('requestedIn', 'Enter the corrected check-in time in UTC.')
  if (value.type === 'IncorrectCheckOut' && !value.requestedOut) issue('requestedOut', 'Enter the corrected check-out time in UTC.')
  if (!value.sessionId && !value.requestedIn) issue('requestedIn', 'Enter a requested UTC check-in time for a new session.')
  if (value.requestedIn && value.requestedOut) {
    const seconds = (Date.parse(utcProposal(value.requestedOut)!) - Date.parse(utcProposal(value.requestedIn)!)) / 1000
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > maximumHours * 3600) issue('requestedOut', `Use a positive requested session no longer than ${maximumHours} hours.`)
  }
})
type Values = z.infer<typeof fieldsSchema>
const serverTimedType = (type: Values['type']) => type === 'EarlyCheckOut' || type === 'MissingCheckOut'

export function NewCorrectionPage() {
  const { data: user } = useCurrentUser()
  const [parameters] = useSearchParams()
  if (!user?.employeeId || !user.permissions.includes('attendance.correction.create')) return <NoAccess />
  return <><PageHeader eyebrow="Attendance request" title="Request attendance correction" description="Tell us what needs attention. Your assigned approver will review the details before any change is made." back={{ to: '/app/attendance-corrections', label: 'Back to corrections' }} /><CorrectionForm initialType={parameters.get('type') === 'EarlyCheckOut' ? 'EarlyCheckOut' : parameters.get('type') === 'MissingCheckOut' ? 'MissingCheckOut' : undefined} initialDate={parameters.get('workingDate') ?? ''} initialSession={parameters.get('sessionId') ?? ''} /></>
}

export function CorrectionForm({ request, initialDate = '', initialSession = '', initialType, onSaved, onCancel }: { request?: Correction; initialDate?: string; initialSession?: string; initialType?: typeof correctionTypes[number]; onSaved?: () => void; onCancel?: () => void }) {
  const policy = useQuery({ queryKey: [...correctionsKey, 'policy'], queryFn: ({ signal }) => getCorrectionPolicy(signal) })
  if (policy.isPending) return <p className="mt-5" role="status">Loading correction policy…</p>
  if (policy.isError) return <div className="mt-5"><PeopleError error={policy.error} /><button className="secondary-button mt-3" type="button" onClick={() => { void policy.refetch() }}>Retry policy</button></div>
  return <CorrectionEditor request={request} initialDate={initialDate} initialSession={initialSession} initialType={initialType} onSaved={onSaved} onCancel={onCancel} policy={policy.data} />
}

function CorrectionEditor({ request, initialDate, initialSession, initialType, onSaved, onCancel, policy }: { request?: Correction; initialDate: string; initialSession: string; initialType?: typeof correctionTypes[number]; onSaved?: () => void; onCancel?: () => void; policy: { windowDays: number; maximumSessionHours: number } }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()
  const { register, handleSubmit, control, setValue, formState: { errors } } = useForm<Values>({ resolver: zodResolver(formSchema(policy.maximumSessionHours)), defaultValues: { workingDate: request?.workingDate ?? initialDate, sessionId: request?.sessionId ?? initialSession, type: request?.type ?? initialType ?? (initialSession ? 'IncorrectCheckIn' : 'MissingFullDay'), requestedIn: utcInput(request?.requestedInUtc ?? null), requestedOut: utcInput(request?.requestedOutUtc ?? null), reason: request?.reason ?? '' } })
  const [workingDate, sessionId, type] = useWatch({ control, name: ['workingDate', 'sessionId', 'type'] })
  const earlyCheckout = type === 'EarlyCheckOut'
  // Both are timed by the server: early checkout at submission, a missed check-out at the working day's end time.
  const serverTimed = earlyCheckout || type === 'MissingCheckOut'
  const history = useQuery({ queryKey: [...correctionsKey, 'source-sessions', workingDate], queryFn: ({ signal }) => getAttendanceHistory(null, { from: workingDate, to: workingDate, page: 1, pageSize: 20 }, signal), enabled: !request && !!user?.permissions.includes('attendance.read.own') && z.iso.date().safeParse(workingDate).success })
  const sessions = history.data?.items.flatMap(record => record.sessions.map(session => ({ ...session, timeZoneId: record.timeZoneId }))) ?? []
  const selected = sessions.find(session => session.id === sessionId)
  const mutation = useMutation({
    retry: false,
    mutationFn: (values: Values) => request ? reviseCorrection(request.id, { version: request.version, reason: values.reason, requestedInUtc: serverTimedType(values.type) ? null : utcProposal(values.requestedIn), requestedOutUtc: serverTimedType(values.type) ? null : utcProposal(values.requestedOut) }) : createCorrection({ workingDate: values.workingDate, sessionId: values.sessionId || null, type: values.type, requestedInUtc: serverTimedType(values.type) ? null : utcProposal(values.requestedIn), requestedOutUtc: serverTimedType(values.type) ? null : utcProposal(values.requestedOut), reason: values.reason }),
    onSuccess: async value => { await client.invalidateQueries({ queryKey: correctionsKey }); if (onSaved) onSaved(); else navigate(`/app/attendance-corrections/${value.id}`) },
  })
  return <form className="auth-panel mt-6 space-y-5" noValidate onSubmit={handleSubmit(values => mutation.mutate(values))}>
    <h2 className="text-xl font-semibold">{request ? 'Provide revised information' : earlyCheckout ? 'Early checkout request' : 'Correction proposal'}</h2>
    <p className="info-note">Current policy: employee submission within {policy.windowDays} organization-local day(s); requested sessions at most {policy.maximumSessionHours} hour(s). Approval may occur after the submission deadline.</p>
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Working date (AD, organization-local)" htmlFor="correction-working-date" error={errors.workingDate?.message}><input aria-invalid={!!errors.workingDate} aria-describedby={errors.workingDate ? 'correction-working-date-error' : undefined} className="text-input" id="correction-working-date" type="date" readOnly={!!request} {...register('workingDate', { onChange: () => setValue('sessionId', '') })} /></Field>
      <Field label="Correction type" htmlFor="correction-type" error={errors.type?.message}>{request ? <><input id="correction-type" className="text-input" readOnly value={correctionLabel(request.type)} /><input type="hidden" {...register('type')} /></> : <select className="text-input" id="correction-type" {...register('type')}>{correctionTypes.map(type => <option value={type} key={type}>{correctionLabel(type)}</option>)}</select>}</Field>
      <Field label="Recorded session (optional for a new session)" htmlFor="correction-session" error={errors.sessionId?.message}><select aria-invalid={!!errors.sessionId} aria-describedby={errors.sessionId ? 'correction-session-error' : undefined} id="correction-session" className="text-input" disabled={!!request} value={sessionId} onChange={event => setValue('sessionId', event.target.value, { shouldValidate: true })}><option value="">New / missing session</option>{request?.sessionId && <option value={request.sessionId}>Original recorded session</option>}{sessions.map(session => <option value={session.id} key={session.id}>{attendanceInstant(session.checkInAtUtc, session.timeZoneId)} → {session.checkOutAtUtc ? 'closed' : session.missedCheckOutAtUtc ? 'missed check-out' : 'open'}</option>)}</select></Field>
      <div className="flex items-end">{selected && !serverTimed && <button className="secondary-button" type="button" onClick={() => { setValue('requestedIn', utcInput(selected.checkInAtUtc)); setValue('requestedOut', utcInput(selected.checkOutAtUtc)) }}>Copy recorded times as proposal</button>}</div>
      {!serverTimed && <><Field label="Requested check-in (UTC)" htmlFor="correction-in" error={errors.requestedIn?.message}><input aria-invalid={!!errors.requestedIn} aria-describedby={errors.requestedIn ? 'correction-in-error' : undefined} className="text-input" id="correction-in" type="datetime-local" step="1" {...register('requestedIn')} /></Field>
      <Field label="Requested check-out (UTC, optional if left open)" htmlFor="correction-out" error={errors.requestedOut?.message}><input aria-invalid={!!errors.requestedOut} aria-describedby={errors.requestedOut ? 'correction-out-error' : undefined} className="text-input" id="correction-out" type="datetime-local" step="1" {...register('requestedOut')} /></Field></>}
    </div>
    {earlyCheckout && <p className="text-sm">Explain why you need to leave early. If approved, checkout is recorded automatically at the server time you submit this request. You do not need to check out again.</p>}
    {type === 'MissingCheckOut' && <p className="text-sm">Use this when you forgot to check out and the day was marked absent. If approved, your check-out is recorded at that working day's end time. You do not enter a time.</p>}
    {!serverTimed && <p className="text-sm leading-relaxed text-stone-600">Enter the timestamp fields as UTC, not your computer’s local time. They are sent with an explicit Z offset. For Nepal time, UTC is 5 hours 45 minutes earlier. The working date remains the organization-local date. Blank optional times on an existing session retain the recorded or previously proposed value.</p>}
    {history.isFetching && <p role="status">Loading your recorded sessions…</p>}{history.isError && <PeopleError error={history.error} />}
    <Field label="Reason and supporting explanation" htmlFor="correction-reason" error={errors.reason?.message}><textarea aria-invalid={!!errors.reason} aria-describedby={errors.reason ? 'correction-reason-error' : undefined} id="correction-reason" className="text-input" rows={4} maxLength={2000} {...register('reason')} /></Field>
    {mutation.isError && <PeopleError error={mutation.error} />}
    <p className="text-sm text-stone-600">An early-checkout approval completes attendance using the request submission time. Other corrections change attendance only after approval. After a lost response, check your request list before resubmitting.</p>
    <div className="form-actions"><button className="primary-button" type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Submitting…' : request ? 'Submit revised request' : 'Submit correction request'}</button>{onCancel && <button className="secondary-button" type="button" onClick={onCancel}>Cancel revision</button>}</div>
  </form>
}
