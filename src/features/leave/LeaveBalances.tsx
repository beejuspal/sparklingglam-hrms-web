import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { PeopleError } from '../people/shared'
import { getLeaveAllowance, leaveKey, updateLeaveAllowance, type LeaveAllowance, type LeaveBalance } from './api'
import { leaveUnits } from './format'

/** One shared yearly pool for all leave types in the current BS fiscal year (Shrawan to Ashadh), with use by type. */
export function LeaveBalances({ balances, isLoading, error }: { balances?: LeaveBalance[]; isLoading: boolean; error: unknown }) {
  if (isLoading) return <p role="status">Loading leave balance…</p>
  if (error) return <PeopleError error={error} />
  const balance = balances?.[0]
  if (!balance) return null
  return <section aria-labelledby="leave-balance-title">
    <h2 id="leave-balance-title" className="text-lg font-semibold">My leave balance · FY {balance.fiscalYearLabel}</h2>
    <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      <div><dt className="text-stone-600">Yearly days</dt><dd className="text-lg font-semibold">{leaveUnits(balance.entitlement)}</dd></div>
      <div><dt className="text-stone-600">Used</dt><dd className="text-lg font-semibold">{leaveUnits(balance.used)}</dd></div>
      <div><dt className="text-stone-600">Pending</dt><dd className="text-lg font-semibold">{leaveUnits(balance.pending)}</dd></div>
      <div><dt className="text-stone-600">Remaining</dt><dd className="text-lg font-semibold">{leaveUnits(balance.remaining)}</dd></div>
    </dl>
    {balance.byType.length > 0 && <table className="mt-3 w-full text-left text-sm"><caption className="sr-only">Leave used by type</caption>
      <thead><tr><th scope="col">Leave type</th><th scope="col">Used</th><th scope="col">Pending</th></tr></thead>
      <tbody>{balance.byType.map(item => <tr key={item.leaveTypeId ?? item.name}><th scope="row" className="font-medium">{item.name}{!item.isPaid && <span className="font-normal text-stone-600"> (unpaid, not from the pool)</span>}</th><td>{leaveUnits(item.used)}</td><td>{leaveUnits(item.pending)}</td></tr>)}</tbody></table>}
    <p className="mt-2 text-xs text-stone-600">One yearly pool shared by Casual, Sick and Bereavement leave, counted in working days. Requests beyond it are refused, except Bereavement leave, which goes to review with a warning. Unpaid leave does not use the pool; approved unpaid days are deducted from salary.</p>
  </section>
}

/** HR edits the one yearly leave allowance shared by all leave types (default 12 days). */
export function LeaveAllowanceSection() {
  const allowance = useQuery({ queryKey: [...leaveKey, 'allowance'], queryFn: ({ signal }) => getLeaveAllowance(signal) })
  return <section className="auth-panel mt-6" aria-labelledby="leave-allowance-title">
    <h2 id="leave-allowance-title" className="text-lg font-semibold">Yearly leave allowance</h2>
    <p className="mt-1 text-sm text-stone-600">One pool for all leave types, for every employee in each BS fiscal year. Use whole or half days.</p>
    {allowance.isLoading && <p role="status">Loading leave allowance…</p>}{allowance.isError && <PeopleError error={allowance.error} />}
    {allowance.data && <AllowanceForm key={allowance.data.version} allowance={allowance.data} />}
  </section>
}

function AllowanceForm({ allowance }: { allowance: LeaveAllowance }) {
  const client = useQueryClient()
  const [days, setDays] = useState(String(allowance.yearlyDays))
  const value = Number(days)
  const valid = days.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 366 && Number.isInteger(value * 2)
  const save = useMutation({ retry: false, mutationFn: () => updateLeaveAllowance({ yearlyDays: value, version: allowance.version }), onSuccess: () => client.invalidateQueries({ queryKey: leaveKey }) })
  return <div className="mt-4 flex flex-wrap items-end gap-3">
    <div><label className="field-label mb-2" htmlFor="leave-allowance-days">Leave days per year</label><input id="leave-allowance-days" className="text-input w-32" inputMode="decimal" value={days} onChange={event => { setDays(event.target.value); save.reset() }} /></div>
    <button className="secondary-button" type="button" disabled={!valid || save.isPending || value === allowance.yearlyDays} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save'}</button>
    {!valid && <p className="field-error" role="alert">Enter 0 to 366 in half-day steps.</p>}{save.isError && <PeopleError error={save.error} />}
  </div>
}
