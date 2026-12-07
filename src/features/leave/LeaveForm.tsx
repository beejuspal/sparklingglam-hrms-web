import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { PageHeader } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { BsDate, BsDateField } from '../scheduling/BsDateField'
import { dayParts, getLeaveTypes, getMyBalances, leaveKey, quoteLeave, submitLeave, uploadEvidence, type DateInput } from './api'
import { leaveLabel, leaveUnits } from './format'
import { LeaveBalances } from './LeaveBalances'

export function NewLeaveRequestPage() {
  const { data: user } = useCurrentUser()
  if (!user?.employeeId || !user.permissions.includes('leave.request.create')) return <NoAccess />
  return <><PageHeader eyebrow="Time away" title="Request leave" description="Choose the dates and explain your request. Your manager or HR will review it." back={{ to: '/app/leave', label: 'Back to leave' }} /><LeaveForm /></>
}

function LeaveForm() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [input, setInput] = useState<DateInput>({ startDate: '', endDate: '', dayPart: 'Full', leaveTypeId: '' })
  const types = useQuery({ queryKey: [...leaveKey, 'types'], queryFn: ({ signal }) => getLeaveTypes(signal) })
  const balances = useQuery({ queryKey: [...leaveKey, 'balances'], queryFn: ({ signal }) => getMyBalances(signal) })
  const selectedType = types.data?.find(type => type.id === input.leaveTypeId)
  const [reason, setReason] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileEpoch, setFileEpoch] = useState(0)
  const [attachment, setAttachment] = useState<{ id: string; fileName: string } | null>(null)
  const [validation, setValidation] = useState('')
  const requestKey = useRef<{ fingerprint: string; key: string } | null>(null)
  const quote = useMutation({ retry: false, mutationFn: quoteLeave })
  const preview = quote.data && JSON.stringify(quote.variables) === JSON.stringify(input) ? quote.data : null
  const upload = useMutation({ retry: false, mutationFn: uploadEvidence, onSuccess: result => { setAttachment(result); setFile(null) } })
  const submit = useMutation({ retry: false, mutationFn: () => {
    const payload = { ...input, reason: reason.trim(), attachmentId: attachment?.id ?? null }
    const fingerprint = JSON.stringify(payload)
    if (requestKey.current?.fingerprint !== fingerprint) requestKey.current = { fingerprint, key: crypto.randomUUID() }
    return submitLeave({ ...payload, idempotencyKey: requestKey.current.key })
  }, onSuccess: async request => { await client.invalidateQueries({ queryKey: leaveKey }); navigate('/app/leave/requests/' + request.id) } })
  const validDates = !!input.leaveTypeId && !!input.startDate && !!input.endDate && input.endDate >= input.startDate && (input.dayPart === 'Full' || input.startDate === input.endDate)
  const blocked = !!preview?.exceedsBalance && selectedType?.isPaid === true && selectedType.exceedPolicy === 'Block'
  function validateDates() {
    if (!input.leaveTypeId) { setValidation('Choose a leave type.'); return false }
    if (!input.startDate || !input.endDate || input.endDate < input.startDate) { setValidation('Choose a valid date range.'); return false }
    if (input.dayPart !== 'Full' && input.startDate !== input.endDate) { setValidation('AM or PM half-day leave must use one date.'); return false }
    setValidation(''); return true
  }
  function change(next: Partial<DateInput>) { setInput(previous => ({ ...previous, ...next })); setValidation(''); quote.reset(); submit.reset() }
  function send() {
    if (!validateDates()) return
    if (!reason.trim()) { setValidation('Explain why you are requesting leave.'); return }
    if (file) { setValidation('Upload the selected document or remove it before submitting.'); return }
    if (blocked) { setValidation('This request is more than your remaining yearly leave balance.'); return }
    submit.mutate()
  }
  function sendDocument() {
    if (!file || !['application/pdf', 'image/png'].includes(file.type) || file.size < 1 || file.size > 1024 * 1024) { setValidation('Choose a PDF or PNG document up to 1 MB.'); return }
    setValidation(''); upload.mutate(file)
  }
  return <div className="auth-panel mt-6">
    <LeaveBalances balances={balances.data} isLoading={balances.isLoading} error={balances.error} />
    <form className="mt-6" onSubmit={event => { event.preventDefault(); if (validateDates()) quote.mutate(input) }}><fieldset disabled={submit.isPending} className="min-w-0 space-y-5"><legend className="sr-only">Leave dates</legend>
      <div className="grid gap-5 sm:grid-cols-2"><Field label="Leave type" htmlFor="leave-type"><select id="leave-type" className="text-input" required value={input.leaveTypeId} onChange={event => change({ leaveTypeId: event.target.value })}><option value="">{types.isLoading ? 'Loading leave types…' : 'Choose a leave type'}</option>{types.data?.map(type => <option key={type.id} value={type.id}>{type.isPaid ? type.name : type.name + ' (not paid)'}</option>)}</select></Field>{selectedType && !selectedType.isPaid && <p className="info-note sm:col-span-2">Unpaid leave does not use your yearly leave balance. If approved, these days are deducted from your salary.</p>}{types.isError && <PeopleError error={types.error} />}<BsDateField id="leave-start" label="Start date (BS, inclusive)" value={input.startDate} onChange={value => change({ startDate: value })} required /><BsDateField id="leave-end" label="End date (BS, inclusive)" value={input.endDate} onChange={value => change({ endDate: value })} required /><Field label="Day part" htmlFor="leave-day-part"><select id="leave-day-part" className="text-input" value={input.dayPart} onChange={event => change({ dayPart: event.target.value as DateInput['dayPart'] })}>{dayParts.map(part => <option key={part} value={part}>{part === 'Full' ? 'Full day(s)' : part + ' half day'}</option>)}</select></Field></div>
      <p className="text-sm text-stone-600">Full-day requests can span dates. AM or PM requests use one date. A working-day preview is optional; a missing calendar setup does not prevent submitting your request.</p>
      {input.dayPart !== 'Full' && input.startDate && input.endDate && input.startDate !== input.endDate && <p className="field-error" role="alert">AM or PM half-day leave must use one date.</p>}
      <button className="secondary-button" type="submit" disabled={quote.isPending || !validDates}>{quote.isPending ? 'Checking dates…' : 'Preview dates'}</button>
    </fieldset></form>
    {quote.isError && <div className="mt-4"><PeopleError error={quote.error} /><p className="mt-2 text-sm text-stone-600">You can submit the selected dates without a preview.</p></div>}
    {preview && <section className="mt-6 rounded-xl border border-teal-200 bg-teal-50/50 p-5" aria-labelledby="leave-preview-title"><h2 id="leave-preview-title" className="text-xl font-semibold">Date preview</h2><p className="mt-3 font-semibold">{leaveUnits(preview.requestedDays)} requested day(s)</p><p className="mt-2 text-sm">{preview.workingDays === null ? 'Working-day count is unavailable. You can still submit this request.' : leaveUnits(preview.workingDays) + ' configured working day(s)'}</p>{preview.warnings.map((warning, index) => <p className="mt-2 text-sm text-stone-600" key={index}>{warning}</p>)}<details className="mt-4"><summary className="cursor-pointer text-sm underline">View dates</summary><ul className="mt-3 space-y-2">{preview.days.map(day => <li className="text-sm" key={day.date}><BsDate value={day.date} /> · {leaveLabel(day.calendarKind)} · {leaveUnits(day.requestedUnits)} requested day(s)</li>)}</ul></details></section>}
    <form className="mt-7" onSubmit={event => { event.preventDefault(); send() }}><fieldset disabled={submit.isPending} className="min-w-0 space-y-5"><legend className="sr-only">Leave reason and document</legend>
      <Field label="Reason for leave" htmlFor="leave-reason"><textarea id="leave-reason" className="text-input" required maxLength={2000} rows={4} value={reason} onChange={event => { setReason(event.target.value); submit.reset() }} /></Field>
      <section className="rounded-xl border border-stone-200 p-4" aria-labelledby="leave-document-title"><h2 id="leave-document-title" className="font-semibold">Supporting document (optional)</h2><p className="mt-2 text-sm text-stone-600">Private PDF or PNG, up to 1 MB.</p><Field label="Document" htmlFor="leave-document"><input key={fileEpoch} id="leave-document" className="photo-file-input mt-3" type="file" accept="application/pdf,image/png" disabled={upload.isPending} onChange={event => { setFile(event.target.files?.[0] ?? null); setAttachment(null); upload.reset() }} /></Field><div className="mt-3 flex flex-wrap gap-3"><button className="secondary-button" type="button" disabled={!file || upload.isPending} onClick={sendDocument}>{upload.isPending ? 'Uploading…' : 'Upload document'}</button>{(file || attachment) && <button className="secondary-button" type="button" disabled={upload.isPending} onClick={() => { setFile(null); setAttachment(null); setFileEpoch(value => value + 1); upload.reset() }}>Remove document</button>}</div>{attachment && <p role="status" className="mt-3 text-sm text-teal-800">Document ready: {attachment.fileName}</p>}{upload.isError && <PeopleError error={upload.error} />}</section>
      {validation && <p className="field-error" role="alert">{validation}</p>}{submit.isError && <PeopleError error={submit.error} />}
      <p className="text-sm text-stone-600">If a response is lost, retry the unchanged request or check your request list. A rejected request does not automatically mark a date absent or unpaid.</p>
      <button className="primary-button" type="submit" disabled={!validDates || !reason.trim() || upload.isPending || !!file || blocked}>{submit.isPending ? 'Submitting request…' : 'Submit leave request'}</button>
    </fieldset></form>
  </div>
}
