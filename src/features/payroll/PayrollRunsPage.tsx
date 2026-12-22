import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { EmptyState, PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { getCalendarMetadata } from '../scheduling/api'
import { bsMonthNames, createRun, fiscalYearLabel, getRuns, monthLabel, money, payrollKey } from './api'
import { PayrollSettingsSection } from './PayrollSettings'
import { GoLiveSection } from './GoLiveSection'

export function PayrollRunsPage() {
  const { data: user } = useCurrentUser()
  const permissions = user?.permissions ?? []
  const canManage = permissions.includes('salary.manage')
  const allowed = canManage || permissions.includes('payroll.approve')
  const runs = useQuery({ queryKey: [...payrollKey, 'runs'], queryFn: ({ signal }) => getRuns(signal), enabled: allowed })
  const today = useQuery({ queryKey: ['calendar-metadata'], queryFn: ({ signal }) => getCalendarMetadata(signal), enabled: allowed, staleTime: 60 * 60 * 1000 })
  if (!allowed) return <NoAccess />
  const [todayYear, todayMonth] = (today.data?.todayBs ?? '').split('-').map(Number)
  const fiscalYear = todayYear && todayMonth ? (todayMonth >= 4 ? todayYear : todayYear - 1) : null
  return <>
    <PageHeader eyebrow="Payroll" title="Payroll runs" description="Create a draft for a BS month, review each employee's pay, then submit it. An administrator who did not submit it approves it; approval locks that month." />
    {canManage && todayYear && todayMonth && <NewRunForm key={today.data?.todayBs} year={todayYear} month={todayMonth} />}
    {runs.isLoading && <p className="mt-5" role="status">Loading payroll runs…</p>}{runs.isError && <PeopleError error={runs.error} />}
    {runs.data?.length === 0 && <EmptyState>No payroll runs yet.</EmptyState>}
    <ul className="sheet mt-6">{runs.data?.map(run => <li className="auth-panel flex flex-wrap items-center justify-between gap-3" key={run.id}><div className="min-w-0"><h2 className="text-base font-semibold">{monthLabel(run.bsYear, run.bsMonth)}</h2><p className="mt-1 text-sm text-stone-600">FY {fiscalYearLabel(run.fiscalYear)} · {run.employeeCount} employee(s) · Gross {money(run.totalGross)} · Net {money(run.totalNet)}</p></div><div className="flex flex-wrap items-center gap-4"><StatusBadge value={run.status}>{run.status}</StatusBadge><Link className="secondary-button" to={'/app/payroll/runs/' + run.id}>Open run</Link></div></li>)}</ul>
    {canManage && <GoLiveSection />}
    {canManage && fiscalYear && <PayrollSettingsSection key={fiscalYear} initialFiscalYear={fiscalYear} />}
  </>
}

function NewRunForm({ year: initialYear, month: initialMonth }: { year: number; month: number }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [year, setYear] = useState(String(initialYear))
  const [month, setMonth] = useState(String(initialMonth))
  const create = useMutation({ retry: false, mutationFn: () => createRun({ bsYear: Number(year), bsMonth: Number(month) }), onSuccess: async detail => { await client.invalidateQueries({ queryKey: payrollKey }); navigate('/app/payroll/runs/' + detail.run.id) } })
  const valid = /^\d{4}$/.test(year)
  const future = valid && Number(year) * 12 + Number(month) > initialYear * 12 + initialMonth
  return <form className="mt-6 flex flex-wrap items-end gap-4" onSubmit={event => { event.preventDefault(); if (valid && !future) create.mutate() }}>
    <Field label="BS year" htmlFor="run-year"><input id="run-year" className="text-input w-28" inputMode="numeric" value={year} onChange={event => { setYear(event.target.value); create.reset() }} /></Field>
    <Field label="BS month" htmlFor="run-month"><select id="run-month" className="text-input" value={month} onChange={event => { setMonth(event.target.value); create.reset() }}>{bsMonthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</select></Field>
    <button className="primary-button" type="submit" disabled={!valid || future || create.isPending}>{create.isPending ? 'Calculating payroll…' : 'Create draft run'}</button>
    {!valid && <p className="field-error" role="alert">Enter a 4-digit BS year.</p>}
    {future && <p className="field-error" role="alert">Payroll can't be created for a future month. Choose {monthLabel(initialYear, initialMonth)} or earlier.</p>}{create.isError && <PeopleError error={create.error} />}
  </form>
}
