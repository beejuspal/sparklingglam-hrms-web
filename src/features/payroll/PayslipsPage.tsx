import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { EmptyState, PageHeader } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { NoAccess, PeopleError } from '../people/shared'
import { BsDate } from '../scheduling/BsDateField'
import { getMyPayslips, getPayslip, money, monthLabel, payrollKey } from './api'

export function PayslipsPage() {
  const { data: user } = useCurrentUser()
  const allowed = !!user?.employeeId && !!user.permissions.includes('salary.read.own')
  const slips = useQuery({ queryKey: [...payrollKey, 'my-payslips'], queryFn: ({ signal }) => getMyPayslips(signal), enabled: allowed })
  if (!allowed) return <NoAccess />
  return <>
    <PageHeader eyebrow="Payroll" title="My payslips" description="Payslips appear here once payroll for the month is approved." />
    {slips.isLoading && <p className="mt-5" role="status">Loading payslips…</p>}{slips.isError && <PeopleError error={slips.error} />}
    {slips.data?.length === 0 && <EmptyState>No approved payslips yet.</EmptyState>}
    <ul className="mt-6 space-y-4">{slips.data?.map(slip => <li className="auth-panel flex flex-wrap items-center justify-between gap-4" key={slip.lineId}><div><h2 className="text-lg font-semibold">{monthLabel(slip.bsYear, slip.bsMonth)}</h2><p className="mt-1 text-sm text-stone-600">Gross {money(slip.gross)} · Deductions {money(slip.totalDeductions)} · Net {money(slip.net)}</p></div><Link className="secondary-button" to={'/app/payslips/' + slip.lineId}>View payslip</Link></li>)}</ul>
  </>
}

/** Print-friendly payslip; use the browser's print dialog to save it as PDF. */
export function PayslipPage() {
  const { lineId = '' } = useParams()
  const slip = useQuery({ queryKey: [...payrollKey, 'payslip', lineId], queryFn: ({ signal }) => getPayslip(lineId, signal) })
  if (slip.isLoading) return <p role="status">Loading payslip…</p>
  if (slip.isError || !slip.data) return <PeopleError error={slip.error} />
  const { line } = slip.data
  const earnings = line.items.filter(item => item.kind === 'Earning')
  const deductions = line.items.filter(item => item.kind === 'Deduction')
  const employer = line.items.filter(item => item.kind === 'Employer')
  return <article className="payslip auth-panel" aria-labelledby="payslip-title">
    <div className="flex flex-wrap items-start justify-between gap-4 print:hidden"><Link className="underline" to="/app/payslips">Back to my payslips</Link><button className="secondary-button" type="button" onClick={() => window.print()}>Print or save as PDF</button></div>
    <header className="mt-4"><p className="eyebrow">{slip.data.organizationName}</p><h1 id="payslip-title" className="text-2xl font-semibold">Payslip · {monthLabel(slip.data.bsYear, slip.data.bsMonth)}</h1>
      <p className="mt-2">{line.employeeName} · {line.employeeCode}</p>
      <p className="mt-1 text-sm text-stone-600"><BsDate value={slip.data.fromDate} /> → <BsDate value={slip.data.toDate} /> · Paid days {line.paidDays} of {slip.data.monthDays}{line.absentDays > 0 ? ` · Absent (unpaid) ${line.absentDays} day(s)` : ''}{line.unpaidLeaveDays > 0 ? ` · Unpaid leave ${line.unpaidLeaveDays} day(s)` : ''}</p>
      {slip.data.runStatus !== 'Approved' && <p className="info-note mt-3">Draft: this payroll is not approved yet.</p>}</header>
    <div className="mt-6 grid gap-6 sm:grid-cols-2">
      <PayTable title="Earnings" rows={earnings} total={line.gross} totalLabel="Gross earnings" />
      <PayTable title="Deductions" rows={deductions} total={line.totalDeductions} totalLabel="Total deductions" />
    </div>
    <p className="mt-6 text-xl font-semibold">Net pay {money(line.net)}</p>
    {employer.length > 0 && <p className="mt-3 text-sm text-stone-600">Employer contributions (not deducted from your pay): {employer.map(item => `${item.name} ${money(item.amount)}`).join(', ')}</p>}
    <p className="mt-6 text-xs text-stone-500">All amounts in Nepalese rupees (NPR).</p>
  </article>
}

function PayTable({ title, rows, total, totalLabel }: { title: string; rows: { name: string; amount: number }[]; total: number; totalLabel: string }) {
  return <table className="w-full text-left text-sm"><caption className="mb-2 text-left font-semibold">{title}</caption>
    <tbody>{rows.length === 0 && <tr><td colSpan={2} className="text-stone-500">None</td></tr>}{rows.map((row, index) => <tr key={index}><th scope="row" className="font-normal">{row.name}</th><td className="text-right">{money(row.amount)}</td></tr>)}</tbody>
    <tfoot><tr><th scope="row">{totalLabel}</th><td className="text-right font-semibold">{money(total)}</td></tr></tfoot></table>
}
