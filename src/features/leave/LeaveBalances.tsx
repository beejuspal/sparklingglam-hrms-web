import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { PeopleError } from '../people/shared'
import { getLeaveTypes, leaveKey, updateLeaveType, type LeaveBalance, type LeaveType } from './api'
import { leaveUnits } from './format'

/** Yearly balance per leave type for the current BS fiscal year (Shrawan to Ashadh). */
export function LeaveBalances({ balances, isLoading, error }: { balances?: LeaveBalance[]; isLoading: boolean; error: unknown }) {
  if (isLoading) return <p role="status">Loading leave balances…</p>
  if (error) return <PeopleError error={error} />
  if (!balances?.length) return null
  return <section aria-labelledby="leave-balance-title">
    <h2 id="leave-balance-title" className="text-lg font-semibold">My leave balance · FY {balances[0]?.fiscalYearLabel}</h2>
    <table className="mt-3 w-full text-left text-sm"><thead><tr><th scope="col">Leave type</th><th scope="col">Yearly days</th><th scope="col">Used</th><th scope="col">Pending</th><th scope="col">Remaining</th></tr></thead>
      <tbody>{balances.map(balance => <tr key={balance.leaveTypeId}><th scope="row" className="font-medium">{balance.name}</th><td>{leaveUnits(balance.entitlement)}</td><td>{leaveUnits(balance.used)}</td><td>{leaveUnits(balance.pending)}</td><td>{leaveUnits(balance.remaining)}</td></tr>)}</tbody></table>
    <p className="mt-2 text-xs text-stone-600">Counted in working days. Requests beyond the balance are refused, except Bereavement leave, which goes to review with a warning.</p>
  </section>
}

/** HR edits each leave type's yearly entitlement (default 12 days). */
export function LeaveTypesSection() {
  const types = useQuery({ queryKey: [...leaveKey, 'types'], queryFn: ({ signal }) => getLeaveTypes(signal) })
  return <section className="auth-panel mt-6" aria-labelledby="leave-types-title">
    <h2 id="leave-types-title" className="text-lg font-semibold">Leave types and yearly entitlement</h2>
    <p className="mt-1 text-sm text-stone-600">Applies to every employee for each BS fiscal year. Use whole or half days.</p>
    {types.isLoading && <p role="status">Loading leave types…</p>}{types.isError && <PeopleError error={types.error} />}
    <ul className="mt-4 space-y-3">{types.data?.filter(type => type.isActive).map(type => <LeaveTypeRow key={type.id + type.version} type={type} />)}</ul>
  </section>
}

function LeaveTypeRow({ type }: { type: LeaveType }) {
  const client = useQueryClient()
  const [days, setDays] = useState(String(type.yearlyDays))
  const value = Number(days)
  const valid = days.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 366 && Number.isInteger(value * 2)
  const save = useMutation({ retry: false, mutationFn: () => updateLeaveType(type.id, { yearlyDays: value, version: type.version }), onSuccess: () => client.invalidateQueries({ queryKey: leaveKey }) })
  const id = 'leave-type-days-' + type.id
  return <li className="flex flex-wrap items-end gap-3">
    <div><label className="field-label mb-2" htmlFor={id}>{type.name} days per year</label><input id={id} className="text-input w-32" inputMode="decimal" value={days} onChange={event => { setDays(event.target.value); save.reset() }} /></div>
    <button className="secondary-button" type="button" disabled={!valid || save.isPending || value === type.yearlyDays} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save'}</button>
    {!valid && <p className="field-error" role="alert">Enter 0 to 366 in half-day steps.</p>}{save.isError && <PeopleError error={save.error} />}
  </li>
}
