import { PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useCurrentUser } from '../auth/api'
import { attendanceKey } from '../attendance/api'
import { getApprovers } from '../people/api'
import { Field, PeopleError } from '../people/shared'
import { correctionsKey, correctionLabel, decideCorrection, getCorrection, originalSnapshot, reassignCorrection, type Correction } from './api'
import { CorrectionForm } from './CorrectionForm'

export function CorrectionDetailPage() {
  const { id } = useParams()
  const client = useQueryClient()
  const { data: user } = useCurrentUser()
  const query = useQuery({ queryKey: [...correctionsKey, 'detail', id], queryFn: ({ signal }) => getCorrection(id!, signal), enabled: !!id })
  const [revising, setRevising] = useState(false)
  const [reassigning, setReassigning] = useState(false)
  const [notice, setNotice] = useState('')
  if (query.isPending) return <p role="status">Loading correction and recorded snapshot…</p>
  if (query.isError) return <><Link to="/app/attendance-corrections" className="underline">Back to corrections</Link><PeopleError error={query.error} /><button className="secondary-button mt-4" type="button" onClick={() => { void query.refetch() }}>Reload request</button></>
  const request = query.data.request
  const own = user?.employeeId === request.employeeId
  const open = request.status === 'Pending' || request.status === 'MoreInformationRequired'
  const canRevise = own && request.status === 'MoreInformationRequired' && user?.permissions.includes('attendance.correction.create')
  const canCancel = own && open && user?.permissions.includes('attendance.correction.create')
  const canDecide = !own && request.status === 'Pending' && request.assignedApproverUserId === user?.id && user.permissions.includes('attendance.correction.approve')
  const canReassign = open && !!user?.permissions.includes('attendance.correction.manage')
  const original = originalSnapshot(query.data.originalValuesJson)
  const updated = async (message: string) => { setNotice(message); setRevising(false); setReassigning(false); await Promise.all([client.invalidateQueries({ queryKey: correctionsKey }), client.invalidateQueries({ queryKey: attendanceKey })]) }
  return <>
    <PageHeader eyebrow="Request details" title={request.workingDate + ' · ' + correctionLabel(request.type)} description={request.employeeName + ' (' + request.employeeCode + ')'} back={{ to: '/app/attendance-corrections', label: 'Back to corrections' }} actions={<button type="button" className="secondary-button" onClick={() => { setRevising(false); setReassigning(false); void query.refetch() }}>Reload request</button>} />
    <p className="flex flex-wrap items-center gap-2 text-sm text-stone-500"><StatusBadge value={request.status}>{correctionLabel(request.status)}</StatusBadge><span>Revision {request.revision}{request.isDelegated ? ' · Reassigned by HR' : ''}</span></p>
    {notice && <p className="mt-5 text-emerald-900" role="status">{notice}</p>}
    <section className="auth-panel mt-6" aria-labelledby="comparison-title"><h2 id="comparison-title" className="text-xl font-semibold">Recorded and proposed comparison</h2><p className="mt-3 text-sm text-stone-600">All timestamps in this comparison are UTC. The working date is organization-local. Approval applies the requested change; an early-checkout approval records departure at the request submission time. Rejection leaves attendance unchanged.</p><p className="mt-3 text-xs text-stone-500 sm:hidden">Scroll the comparison horizontally to review both columns.</p><div className="mt-5 overflow-x-auto" role="region" aria-label="Scrollable attendance comparison" tabIndex={0}><table className="w-full min-w-[560px] text-left text-sm"><caption className="sr-only">Recorded snapshot compared with requested UTC times</caption><thead><tr className="border-b border-stone-200"><th className="p-3">Timestamp</th><th className="p-3">Recorded snapshot (UTC)</th><th className="p-3">Requested (UTC)</th></tr></thead><tbody><tr className="border-b border-stone-100"><th scope="row" className="p-3 font-medium">Check-in</th><td className="whitespace-nowrap p-3">{original?.checkInAtUtc ?? 'Not recorded'}</td><td className="whitespace-nowrap p-3">{request.requestedInUtc}</td></tr><tr><th scope="row" className="p-3 font-medium">Check-out</th><td className="whitespace-nowrap p-3">{original?.checkOutAtUtc ?? 'Not recorded / open'}</td><td className="whitespace-nowrap p-3">{request.requestedOutUtc ?? (request.type === 'EarlyCheckOut' ? 'Resubmission required' : 'Leave open')}</td></tr></tbody></table></div>{!original && <p className="mt-4 text-sm text-stone-600">The recorded snapshot could not be displayed. Reload before deciding.</p>}<h3 className="mt-6 font-semibold">Employee explanation</h3><p className="mt-3 whitespace-pre-wrap break-words text-stone-700">{request.reason}</p>{request.remarks && <><h3 className="mt-5 font-semibold">Latest decision or information request</h3><p className="mt-2 whitespace-pre-wrap break-words">{request.remarks}</p></>}</section>
    {canDecide && original && <DecisionForm key={`${request.id}-${request.version}`} request={request} onSaved={updated} />}
    {(canRevise || canCancel || canReassign) && <div className="mt-6 flex flex-wrap gap-3">{canRevise && <button className="primary-button" type="button" onClick={() => { setRevising(true); setReassigning(false) }}>Revise requested information</button>}{canReassign && <button className="secondary-button" type="button" onClick={() => { setReassigning(true); setRevising(false) }}>Reassign approver</button>}</div>}
    {revising && canRevise && <CorrectionForm key={request.version} request={request} onSaved={() => { void updated('Revised request submitted.') }} onCancel={() => setRevising(false)} />}
    {reassigning && canReassign && <ReassignForm key={request.version} request={request} onSaved={updated} />}
    {canCancel && <CancelForm key={`cancel-${request.version}`} request={request} onSaved={updated} />}
    <section className="auth-panel mt-7" aria-labelledby="correction-history-title"><h2 id="correction-history-title" className="text-xl font-semibold">Request history</h2><ol className="mt-5 space-y-4">{query.data.history.map(entry => <li className="border-l-2 border-stone-200 pl-4" key={entry.id}><p className="font-medium">{correctionLabel(entry.action)}</p><p className="mt-1 break-all text-xs text-stone-600">{entry.createdAtUtc} · {entry.actorUserId === user?.id ? 'You' : `Account ${entry.actorUserId}`}</p>{entry.remarks && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{entry.remarks}</p>}</li>)}</ol>{query.data.history.length === 0 && <p className="mt-4">No history entries available.</p>}</section>
  </>
}

function DecisionForm({ request, onSaved }: { request: Correction; onSaved: (message: string) => Promise<void> }) {
  const [action, setAction] = useState<'' | 'approve' | 'reject' | 'more-information'>('')
  const [remarks, setRemarks] = useState('')
  const mutation = useMutation({ retry: false, mutationFn: () => decideCorrection(request.id, action as 'approve' | 'reject' | 'more-information', { version: request.version, remarks: remarks.trim() || null }), onSuccess: value => onSaved(`Decision recorded: ${correctionLabel(value.status)}.`) })
  return <form className="auth-panel mt-6 space-y-5" onSubmit={event => { event.preventDefault(); mutation.mutate() }}><h2 className="text-xl font-semibold">Assigned approver decision</h2><Field label="Decision" htmlFor="correction-decision"><select id="correction-decision" className="text-input" required value={action} onChange={event => setAction(event.target.value as typeof action)}><option value="">Choose a decision…</option><option value="approve">Approve requested change</option><option value="reject">Reject request</option><option value="more-information">Request more information</option></select></Field><Field label="Decision remarks" htmlFor="correction-decision-remarks"><textarea id="correction-decision-remarks" className="text-input" rows={3} required={action === 'reject' || action === 'more-information'} maxLength={2000} value={remarks} onChange={event => setRemarks(event.target.value)} /></Field><p className="text-sm text-stone-600">Remarks are required for rejection or more information. The server rechecks assignment, self-approval, eligibility and concurrent changes before applying a decision.</p>{mutation.isError && <PeopleError error={mutation.error} />}<button className="primary-button" type="submit" disabled={mutation.isPending || !action || ((action === 'reject' || action === 'more-information') && !remarks.trim())}>{mutation.isPending ? 'Recording…' : 'Record decision'}</button></form>
}

function CancelForm({ request, onSaved }: { request: Correction; onSaved: (message: string) => Promise<void> }) {
  const [remarks, setRemarks] = useState('')
  const mutation = useMutation({ retry: false, mutationFn: () => decideCorrection(request.id, 'cancel', { version: request.version, remarks: remarks.trim() || null }), onSuccess: () => onSaved('Correction request cancelled.') })
  return <form className="auth-panel mt-6 space-y-4" onSubmit={event => { event.preventDefault(); mutation.mutate() }}><h2 className="text-lg font-semibold">Cancel your pending request</h2><Field label="Cancellation remarks (optional)" htmlFor="correction-cancel-remarks"><textarea id="correction-cancel-remarks" className="text-input" rows={2} maxLength={2000} value={remarks} onChange={event => setRemarks(event.target.value)} /></Field>{mutation.isError && <PeopleError error={mutation.error} />}<button className="secondary-button text-red-800" type="submit" disabled={mutation.isPending}>Cancel correction request</button></form>
}

function ReassignForm({ request, onSaved }: { request: Correction; onSaved: (message: string) => Promise<void> }) {
  const { data: user } = useCurrentUser()
  const [search, setSearch] = useState('')
  const [approver, setApprover] = useState('')
  const [remarks, setRemarks] = useState('')
  const candidates = useQuery({ queryKey: [...correctionsKey, 'approvers', search], queryFn: ({ signal }) => getApprovers(search, 'AttendanceCorrection', signal) })
  const mutation = useMutation({ retry: false, mutationFn: () => reassignCorrection(request.id, { version: request.version, approverUserId: approver, remarks: remarks.trim() }), onSuccess: () => onSaved('Approver reassigned and audited.') })
  return <form className="auth-panel mt-5 space-y-5" onSubmit={event => { event.preventDefault(); mutation.mutate() }}><h2 className="text-lg font-semibold">HR reassignment</h2><Field label="Search eligible approvers" htmlFor="correction-approver-search"><input id="correction-approver-search" className="text-input" maxLength={100} value={search} onChange={event => setSearch(event.target.value)} /></Field><Field label="New assigned approver" htmlFor="correction-new-approver"><select id="correction-new-approver" className="text-input" required value={approver} onChange={event => setApprover(event.target.value)}><option value="">Choose an eligible account…</option>{candidates.data?.filter(candidate => !(user?.employeeId === request.employeeId && candidate.id === user.id)).map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.displayName} ({candidate.email})</option>)}</select></Field>{candidates.isPending && <p role="status">Loading eligible approvers…</p>}{candidates.isError && <PeopleError error={candidates.error} />}<Field label="Reassignment reason" htmlFor="correction-reassign-reason"><textarea id="correction-reassign-reason" className="text-input" required maxLength={2000} value={remarks} onChange={event => setRemarks(event.target.value)} /></Field>{mutation.isError && <PeopleError error={mutation.error} />}<button className="primary-button" type="submit" disabled={mutation.isPending || !approver || !remarks.trim()}>Save approver reassignment</button></form>
}
