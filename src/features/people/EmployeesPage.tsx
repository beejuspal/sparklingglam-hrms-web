import { EmptyState, PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useQuery } from '@tanstack/react-query'
import { tableFeatures, useTable, type ColumnDef } from '@tanstack/react-table'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useCurrentUser } from '../auth/api'
import { getEmployees, getLookups, lookupKey, peopleKey, type Employee, type EmployeeFilters, type EmployeeScope } from './api'
import { Field, NoAccess, PeopleError } from './shared'

const features = tableFeatures({})
const columns: ColumnDef<typeof features, Employee>[] = [
  { id: 'name', header: 'Employee', cell: info => <Link className="font-semibold underline underline-offset-4" to={`/app/employees/${info.row.original.id}`}>{info.row.original.firstName} {info.row.original.lastName}</Link> },
  { accessorKey: 'employeeCode', header: 'Code' }, { accessorKey: 'workEmail', header: 'Work email' }, { accessorKey: 'status', header: 'Status', cell: info => <span className="flex flex-wrap gap-2"><StatusBadge value={info.row.original.status} />{info.row.original.signInDeactivated && <StatusBadge value="Inactive">Sign-in deactivated</StatusBadge>}</span> }, { accessorKey: 'joiningDate', header: 'Joined' },
]

export function EmployeesPage() {
  const { data: user } = useCurrentUser()
  const scopes = (['all', 'team', 'own'] as const).filter(scope => user?.permissions.includes(scope === 'all' ? 'employees.read' : `employees.read.${scope}`))
  if (!scopes.length) return <NoAccess />
  return <EmployeeDirectory key={scopes.join(',')} scopes={scopes} canCreate={!!user?.permissions.includes('employees.create')} />
}

function EmployeeDirectory({ scopes, canCreate }: { scopes: readonly EmployeeScope[]; canCreate: boolean }) {
  const [filters, setFilters] = useState<EmployeeFilters>({ scope: scopes[0]!, search: '', status: '', departmentId: '', page: 1, pageSize: 20 })
  const query = useQuery({ queryKey: [...peopleKey, 'employees', filters], queryFn: ({ signal }) => getEmployees(filters, signal) })
  const departments = useQuery({ queryKey: lookupKey('departments'), queryFn: ({ signal }) => getLookups('departments', signal) })
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setFilters({ scope: values.get('scope') as EmployeeScope, search: String(values.get('search') ?? '').trim(), status: String(values.get('status') ?? ''), departmentId: String(values.get('departmentId') ?? ''), page: 1, pageSize: Number(values.get('pageSize') ?? 20) })
  }
  return <><PageHeader eyebrow="People" title="Employees" description="Find your people, review their profiles and keep employee information up to date." actions={canCreate && <Link className="primary-button" to="/app/employees/new">Add employee</Link>} /><form className="auth-panel mt-7 grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={apply}><Field label="Search name, code or email" htmlFor="employee-search"><input className="text-input" id="employee-search" name="search" maxLength={100} placeholder="Search by name, code or email…" defaultValue="" /></Field><Field label="Scope" htmlFor="employee-scope"><select className="text-input" id="employee-scope" name="scope" defaultValue={filters.scope}>{scopes.map(scope => <option key={scope} value={scope}>{scope === 'all' ? 'All employees' : scope === 'team' ? 'My direct team' : 'My employee record'}</option>)}</select></Field><Field label="Status" htmlFor="filter-status"><select className="text-input" id="filter-status" name="status"><option value="">All statuses</option><option>Active</option><option>Inactive</option><option>Resigned</option></select></Field><Field label="Department" htmlFor="filter-department"><select className="text-input" id="filter-department" name="departmentId"><option value="">All departments</option>{departments.data?.map(item => <option value={item.id} key={item.id}>{item.name}{!item.isActive && ' (inactive)'}</option>)}</select></Field><Field label="Records per page" htmlFor="filter-page-size"><select className="text-input" id="filter-page-size" name="pageSize" defaultValue="20"><option>20</option><option>50</option><option>100</option></select></Field><button type="submit" className="primary-button min-h-12">Apply filters</button></form>{departments.isError && <PeopleError error={departments.error} />}{query.isPending && <p className="mt-7" role="status">Loading employees…</p>}{query.isError && <div className="mt-6"><PeopleError error={query.error} /><button type="button" className="secondary-button mt-3" onClick={() => { void query.refetch() }}>Try again</button></div>}{query.data && <><p className="mt-6 text-sm text-stone-600" role="status">{query.data.total} employee{query.data.total === 1 ? '' : 's'} found</p>{query.data.items.length ? <EmployeeTable items={query.data.items} /> : <EmptyState>No employees match these filters. Try a different name, department or status.</EmptyState>}<nav className="mt-5 flex flex-wrap items-center gap-4" aria-label="Employee pagination"><button className="secondary-button" type="button" disabled={filters.page <= 1 || query.isFetching} onClick={() => setFilters(previous => ({ ...previous, page: previous.page - 1 }))}>Previous</button><span>Page {query.data.page} of {Math.max(1, Math.ceil(query.data.total / query.data.pageSize))}</span><button className="secondary-button" type="button" disabled={filters.page * filters.pageSize >= query.data.total || query.isFetching} onClick={() => setFilters(previous => ({ ...previous, page: previous.page + 1 }))}>Next</button></nav></>}</>
}

function EmployeeTable({ items }: { items: Employee[] }) {
  const table = useTable({ features, columns, data: items, getRowId: row => row.id })
  return <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200 bg-white" role="region" aria-label="Employee results" tabIndex={0}><table className="data-table w-full text-left text-sm"><caption className="sr-only">Employee search results</caption><thead className="bg-stone-100">{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th className="px-4 py-4 font-semibold" scope="col" key={header.id}><table.FlexRender header={header} /></th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map(row => <tr className="border-t border-stone-100" key={row.id}>{row.getAllCells().map(cell => <td className="px-4 py-4" key={cell.id}><table.FlexRender cell={cell} /></td>)}</tr>)}</tbody></table></div>
}
