import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { BsDate } from '../scheduling/BsDateField'
import { downloadApiFile } from '../../services/download'
import { getRun, money, monthLabel, payrollKey, adjustPaidDays, recalculateRun, setFestival, transitionRun, type PayrollLine, type PayrollRun, type RunTransition } from './api'

export function PayrollRunPage() {
  const { id = '' } = useParams()
  const { data: user } = useCurrentUser()
  const permissions = user?.permissions ?? []
  const canManage = permissions.includes('salary.manage')
  const canApprove = permissions.includes('payroll.approve')
  const query = useQuery({ queryKey: [...payrollKey, 'run', id], queryFn: ({ signal }) => getRun(id, signal), enabled: canManage || canApprove })
  if (!canManage && !canApprove) return <NoAccess />
  if (query.isLoading) return <p role="status">Loading payroll run…</p>
  if (query.isError || !query.data) return <PeopleError error={query.error} />
  const { run, lines, history } = query.data
  const draft = run.status === 'Draft'
  return <>
    <PageHeader eyebrow="Payroll run" title={monthLabel(run.bsYear, run.bsMonth)} description={`${run.monthDays} days · ${lines.length} employee(s)`} back={{ to: '/app/payroll', label: 'Back to payroll runs' }} actions={<><StatusBadge value={run.status}>{run.status}</StatusBadge><button className="secondary-button" type="button" onClick={() => { void downloadApiFile('/api/v1/payroll/runs/' + encodeURIComponent(run.id) + '/export', 'payroll-' + run.bsYear + '-' + String(run.bsMonth).padStart(2, '0') + '.csv') }}>Download CSV</button></>} />
    <div className="sheet mt-6">
    <section className="auth-panel mt-6"><p><BsDate value={run.fromDate} /> → <BsDate value={run.toDate} /></p>
      <p className="mt-2 font-semibold">Gross {money(run.totalGross)} · Net {money(run.totalNet)}</p>
      {run.warnings.map((warning, index) => <p key={index} className="info-note mt-3">{warning}</p>)}
      {run.status === 'Approved' && <p className="mt-3 text-sm text-stone-600">Approved and locked. Leave approvals and attendance corrections for these dates are refused. Employees can now see their payslips.</p>}
      <RunActions run={run} canManage={canManage} canApprove={canApprove} isSubmitter={run.submittedByUserId === user?.id} />
    </section>
    <div className="auth-panel relative mt-6 overflow-x-auto"><table className="w-full text-left text-sm [&_td]:px-3 [&_td]:py-2 [&_td]:whitespace-nowrap [&_th]:px-3 [&_th]:py-2">
      <thead><tr><th scope="col">Employee</th><th scope="col">Paid days</th><th scope="col">Gross</th><th scope="col">SSF</th><th scope="col">TDS</th><th scope="col">Other deductions</th><th scope="col">Net</th><th scope="col">Festival allowance</th><th scope="col"><span className="sr-only">Payslip</span></th></tr></thead>
      <tbody>{lines.map(line => <tr key={line.id} className="align-top"><th scope="row" className="font-medium">{line.employeeName} <span className="text-stone-500">{line.employeeCode}</span>{line.warnings.map((warning, index) => <p key={index} className="mt-1 text-xs font-normal text-amber-800">{warning}</p>)}</th>
        <td>{line.paidDays} / {run.monthDays}{!!line.adjustmentDays && <p className="text-xs text-amber-800">Adjusted {line.adjustmentDays > 0 ? '+' : ''}{line.adjustmentDays}</p>}{draft && canManage && <PaidDaysAdjustment run={run} line={line} />}</td><td>{money(line.gross)}</td><td>{money(line.ssfEmployee)}</td><td>{money(line.tds)}</td><td>{money(line.cit + line.otherDeductions)}</td><td className="font-semibold">{money(line.net)}</td>
        <td>{draft && canManage ? <FestivalToggle run={run} line={line} /> : line.festival > 0 ? money(line.festival) : '—'}</td>
        <td><Link className="underline" to={'/app/payslips/' + line.id}>Payslip</Link></td></tr>)}</tbody>
    </table></div>
    <section className="auth-panel mt-6"><h2 className="font-semibold">History</h2><ul className="mt-3 space-y-1 text-sm">{history.map((item, index) => <li key={index}>{new Date(item.createdAtUtc).toLocaleString()} · {item.action}{item.remarks ? ' — ' + item.remarks : ''}</li>)}</ul></section>
    </div>
  </>
}

function RunActions({ run, canManage, canApprove, isSubmitter }: { run: PayrollRun; canManage: boolean; canApprove: boolean; isSubmitter: boolean }) {
  const client = useQueryClient()
  const [remarks, setRemarks] = useState('')
  const done = (detail: Awaited<ReturnType<typeof getRun>>) => { client.setQueryData([...payrollKey, 'run', run.id], detail); return client.invalidateQueries({ queryKey: [...payrollKey, 'runs'] }) }
  const recalc = useMutation({ retry: false, mutationFn: () => recalculateRun(run.id, run.version), onSuccess: done })
  const move = useMutation({ retry: false, mutationFn: (action: RunTransition) => transitionRun(run.id, action, { version: run.version, remarks: remarks.trim() || null }), onSuccess: async detail => { setRemarks(''); await done(detail) } })
  const busy = recalc.isPending || move.isPending
  const open = !run.monthEnded
  return <div className="mt-5 space-y-3">
    <div className="flex flex-wrap gap-3">
      {run.status === 'Draft' && canManage && <><button className="secondary-button" type="button" disabled={busy} onClick={() => recalc.mutate()}>{recalc.isPending ? 'Recalculating…' : 'Recalculate'}</button><button className="primary-button" type="button" disabled={busy || open || run.needsRecalculation} onClick={() => move.mutate('submit')}>{move.isPending ? 'Submitting…' : 'Submit for approval'}</button></>}
      {run.status === 'Submitted' && canApprove && !isSubmitter && <button className="primary-button" type="button" disabled={busy || open} onClick={() => move.mutate('approve')}>{move.isPending ? 'Approving…' : 'Approve payroll'}</button>}
    </div>
    {run.needsRecalculation && <div className="info-note flex flex-wrap items-center gap-3" role="status"><span>This draft was calculated before the month ended. Recalculate it so the final attendance and leave are used before submitting.</span>{canManage && <button className="secondary-button" type="button" disabled={busy} onClick={() => recalc.mutate()}>Recalculate now</button>}</div>}
    {open && run.status !== 'Approved' && <p className="info-note">This month has not ended yet. Payroll can be submitted and approved from the day after <BsDate value={run.toDate} />; recalculate it then.</p>}
    {run.status === 'Draft' && canApprove && <p className="text-sm text-stone-600">Approve appears once the run is submitted. An administrator who did not submit it approves it: if you submit it, another SuperAdmin or AdminHR must approve.</p>}
    {run.status === 'Submitted' && canApprove && isSubmitter && <p className="text-sm text-stone-600">You submitted this run, so another administrator (SuperAdmin or AdminHR) must approve it.</p>}
    {run.status === 'Submitted' && canApprove && !isSubmitter && <div className="flex flex-wrap items-end gap-3"><Field label="Reason for sending back" htmlFor="run-remarks"><input id="run-remarks" className="text-input" maxLength={2000} value={remarks} onChange={event => setRemarks(event.target.value)} /></Field><button className="secondary-button" type="button" disabled={busy || !remarks.trim()} onClick={() => move.mutate('reject')}>Send back to draft</button></div>}
    {recalc.isError && <PeopleError error={recalc.error} />}{move.isError && <PeopleError error={move.error} />}
  </div>
}

function PaidDaysAdjustment({ run, line }: { run: PayrollRun; line: PayrollLine }) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [days, setDays] = useState(String(line.adjustmentDays ?? 0))
  const [reason, setReason] = useState(line.adjustmentReason ?? '')
  const number = Number(days)
  const valid = days.trim() !== '' && Number.isFinite(number) && number >= -31 && number <= 31 && number * 2 === Math.round(number * 2) && (number === 0 || reason.trim().length > 0)
  const save = useMutation({ retry: false, mutationFn: () => adjustPaidDays(run.id, line.employeeId, { version: run.version, days: number, reason: number === 0 ? null : reason.trim() }),
    onSuccess: async detail => { client.setQueryData([...payrollKey, 'run', run.id], detail); await client.invalidateQueries({ queryKey: [...payrollKey, 'runs'] }); setOpen(false) } })
  if (!open) return <button type="button" className="mt-1 block text-xs underline" onClick={() => setOpen(true)}>Adjust paid days<span className="sr-only"> for {line.employeeName}</span></button>
  return <form className="mt-2 space-y-2 whitespace-normal" onSubmit={event => { event.preventDefault(); if (valid) save.mutate() }}>
    <label className="block text-xs" htmlFor={'adj-days-' + line.employeeId}>Days to add or remove (for example 12 or -2.5)</label>
    <input id={'adj-days-' + line.employeeId} className="text-input w-28" inputMode="decimal" value={days} onChange={event => setDays(event.target.value)} />
    <label className="block text-xs" htmlFor={'adj-reason-' + line.employeeId}>Reason (required)</label>
    <input id={'adj-reason-' + line.employeeId} className="text-input w-56" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
    <div className="flex gap-2"><button className="primary-button" type="submit" disabled={!valid || save.isPending}>Save adjustment</button><button className="secondary-button" type="button" onClick={() => setOpen(false)}>Cancel</button></div>
    {!valid && <p className="field-error">Use whole or half days from -31 to 31 and give a reason. Enter 0 to remove it.</p>}{save.isError && <PeopleError error={save.error} />}
  </form>
}

function FestivalToggle({ run, line }: { run: PayrollRun; line: PayrollLine }) {
  const client = useQueryClient()
  const [amount, setAmount] = useState(line.festivalAmount === null ? '' : String(line.festivalAmount))
  const valid = amount.trim() === '' || /^\d{1,10}(\.\d{1,2})?$/.test(amount.trim())
  const save = useMutation({ retry: false, mutationFn: (include: boolean) => setFestival(run.id, line.employeeId, { version: run.version, include, amount: include && amount.trim() ? Number(amount) : null }),
    onSuccess: async detail => { client.setQueryData([...payrollKey, 'run', run.id], detail); await client.invalidateQueries({ queryKey: [...payrollKey, 'runs'] }) } })
  const id = 'festival-' + line.employeeId
  return <div className="space-y-2">
    <label className="flex items-center gap-2"><input type="checkbox" checked={line.includeFestival} disabled={save.isPending || !valid} onChange={event => save.mutate(event.target.checked)} />Include</label>
    <label className="sr-only" htmlFor={id}>Festival amount for {line.employeeName}</label>
    <input id={id} className="text-input w-32" inputMode="decimal" placeholder={String(line.basicMonthly)} value={amount} onChange={event => setAmount(event.target.value)} onBlur={() => { if (line.includeFestival && valid && (amount.trim() === '' ? null : Number(amount)) !== line.festivalAmount) save.mutate(true) }} />
    {line.includeFestival && <p className="text-xs">{money(line.festival)}</p>}
    {!valid && <p className="field-error" role="alert">Enter an amount in NPR.</p>}{save.isError && <PeopleError error={save.error} />}
  </div>
}
