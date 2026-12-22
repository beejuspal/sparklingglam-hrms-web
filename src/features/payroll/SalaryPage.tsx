import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Controller, useFieldArray, useForm, type Control, type UseFormRegister } from 'react-hook-form'
import { z } from 'zod'
import { EmptyState, PageHeader } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { BsDate, BsDateField } from '../scheduling/BsDateField'
import { createStructure, getSalaryEmployees, getStructures, money, payrollKey, taxStatuses, type SalaryEmployee, type SalaryStructure } from './api'

const amount = z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter an amount in NPR with up to 2 decimals.')
const componentSchema = z.object({ name: z.string().trim().min(1, 'Enter a name.').max(100), amount })
const formSchema = z.object({
  effectiveFrom: z.iso.date('Choose the date this salary starts.'),
  basicMonthly: amount,
  ssfEnrolled: z.boolean(),
  citMonthly: z.string().trim().regex(/^(\d{1,10}(\.\d{1,2})?)?$/, 'Enter an amount in NPR or leave it empty.'),
  taxStatus: z.enum(taxStatuses),
  allowances: z.array(componentSchema).max(20),
  deductions: z.array(componentSchema).max(20),
})
type Values = z.infer<typeof formSchema>

export function SalaryPage() {
  const { data: user } = useCurrentUser()
  const allowed = !!user?.permissions.includes('salary.manage')
  const employees = useQuery({ queryKey: [...payrollKey, 'salary-employees'], queryFn: ({ signal }) => getSalaryEmployees(signal), enabled: allowed })
  const [selected, setSelected] = useState<SalaryEmployee | null>(null)
  if (!allowed) return <NoAccess />
  return <>
    <PageHeader eyebrow="Payroll" title="Salaries" description="Set each employee's monthly salary. A new revision starts on its effective date; earlier revisions are kept for history." />
    {employees.isLoading && <p className="mt-5" role="status">Loading employees…</p>}{employees.isError && <PeopleError error={employees.error} />}
    {employees.data?.length === 0 && <EmptyState>No employees yet.</EmptyState>}
    {!!employees.data?.length && <div className="auth-panel relative mt-6 overflow-x-auto"><table className="w-full text-left text-sm [&_td]:px-3 [&_td]:py-2 [&_td]:whitespace-nowrap [&_th]:px-3 [&_th]:py-2">
      <thead><tr><th scope="col">Employee</th><th scope="col">Status</th><th scope="col">Basic / month</th><th scope="col">SSF</th><th scope="col">Since</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{employees.data.map(row => <tr key={row.employeeId}><th scope="row" className="font-medium">{row.employeeName} <span className="text-stone-500">{row.employeeCode}</span></th><td>{row.status}</td><td>{row.current ? money(row.current.basicMonthly) : 'Not set'}</td><td>{row.current ? (row.current.ssfEnrolled ? 'Enrolled' : 'No') : '—'}</td><td>{row.current ? <BsDate value={row.current.effectiveFrom} /> : '—'}</td>
        <td><button className="secondary-button" type="button" onClick={() => setSelected(row)}>{row.current ? 'Revise salary' : 'Set salary'}</button></td></tr>)}</tbody>
    </table></div>}
    {selected && <EmployeeSalary key={selected.employeeId} employee={selected} self={selected.employeeId === user?.employeeId} onClose={() => setSelected(null)} />}
  </>
}

function EmployeeSalary({ employee, self, onClose }: { employee: SalaryEmployee; self: boolean; onClose: () => void }) {
  const history = useQuery({ queryKey: [...payrollKey, 'structures', employee.employeeId], queryFn: ({ signal }) => getStructures(employee.employeeId, signal) })
  return <section className="auth-panel mt-6" aria-labelledby="salary-employee-title">
    <div className="flex flex-wrap items-start justify-between gap-3"><h2 id="salary-employee-title" className="text-xl font-semibold">{employee.employeeName} · {employee.employeeCode}</h2><button className="secondary-button" type="button" onClick={onClose}>Close</button></div>
    {self ? <p className="info-note mt-4">You cannot change your own salary. Ask another HR or finance user.</p> : <StructureForm employeeId={employee.employeeId} current={employee.current} />}
    <h3 className="mt-8 font-semibold">Salary history</h3>
    {history.isLoading && <p role="status">Loading salary history…</p>}{history.isError && <PeopleError error={history.error} />}
    {history.data?.length === 0 && <p className="mt-2 text-sm text-stone-600">No salary has been set yet.</p>}
    <ul className="mt-3 space-y-3">{history.data?.map(item => <li key={item.id} className="rounded-lg border border-stone-200 p-3 text-sm"><StructureSummary structure={item} /></li>)}</ul>
  </section>
}

export function StructureSummary({ structure }: { structure: SalaryStructure }) {
  return <><p className="font-medium">From <BsDate value={structure.effectiveFrom} /> · Basic {money(structure.basicMonthly)} · {structure.taxStatus} · SSF {structure.ssfEnrolled ? 'enrolled' : 'not enrolled'}{structure.citMonthly > 0 ? ' · CIT ' + money(structure.citMonthly) : ''}</p>
    {structure.allowances.length > 0 && <p className="mt-1 text-stone-600">Allowances: {structure.allowances.map(item => `${item.name} ${money(item.amount)}`).join(', ')}</p>}
    {structure.deductions.length > 0 && <p className="mt-1 text-stone-600">Deductions: {structure.deductions.map(item => `${item.name} ${money(item.amount)}`).join(', ')}</p>}</>
}

function StructureForm({ employeeId, current }: { employeeId: string; current: SalaryStructure | null }) {
  const client = useQueryClient()
  const toText = (items: { name: string; amount: number }[]) => items.map(item => ({ name: item.name, amount: String(item.amount) }))
  const { register, control, handleSubmit, reset, formState: { errors } } = useForm<Values>({ resolver: zodResolver(formSchema), defaultValues: {
    effectiveFrom: '', basicMonthly: current ? String(current.basicMonthly) : '', ssfEnrolled: current?.ssfEnrolled ?? false, citMonthly: current?.citMonthly ? String(current.citMonthly) : '',
    taxStatus: current?.taxStatus ?? 'Single', allowances: toText(current?.allowances ?? []), deductions: toText(current?.deductions ?? []) } })
  const save = useMutation({ retry: false, mutationFn: (values: Values) => createStructure(employeeId, {
    effectiveFrom: values.effectiveFrom, basicMonthly: Number(values.basicMonthly), ssfEnrolled: values.ssfEnrolled, citMonthly: values.citMonthly ? Number(values.citMonthly) : null, taxStatus: values.taxStatus,
    allowances: values.allowances.map(item => ({ name: item.name.trim(), amount: Number(item.amount) })), deductions: values.deductions.map(item => ({ name: item.name.trim(), amount: Number(item.amount) })) }),
  onSuccess: async () => { reset(undefined, { keepValues: true }); await client.invalidateQueries({ queryKey: payrollKey }) } })
  return <form className="mt-5 space-y-5" noValidate onSubmit={handleSubmit(values => save.mutate(values))}><fieldset disabled={save.isPending} className="min-w-0 space-y-5"><legend className="font-semibold">New salary revision</legend>
    <div className="grid gap-5 sm:grid-cols-2">
      <Controller control={control} name="effectiveFrom" render={({ field }) => <BsDateField id="salary-from" label="Effective from (BS)" value={field.value} onChange={field.onChange} error={errors.effectiveFrom?.message} required />} />
      <Field label="Basic salary per month (NPR)" htmlFor="salary-basic" error={errors.basicMonthly?.message}><input id="salary-basic" className="text-input" inputMode="decimal" {...register('basicMonthly')} /></Field>
      <Field label="Tax status" htmlFor="salary-tax"><select id="salary-tax" className="text-input" {...register('taxStatus')}>{taxStatuses.map(status => <option key={status} value={status}>{status}</option>)}</select></Field>
      <Field label="CIT per month (NPR, optional)" htmlFor="salary-cit" error={errors.citMonthly?.message}><input id="salary-cit" className="text-input" inputMode="decimal" {...register('citMonthly')} /></Field>
    </div>
    <label className="flex items-center gap-2"><input type="checkbox" {...register('ssfEnrolled')} />Enrolled in Social Security Fund (SSF)</label>
    <Components control={control} register={register} name="allowances" title="Fixed allowances" errors={errors.allowances} />
    <Components control={control} register={register} name="deductions" title="Fixed deductions" errors={errors.deductions} />
    {save.isError && <PeopleError error={save.error} />}{save.isSuccess && <p role="status" className="text-sm text-teal-800">Salary revision saved.</p>}
    <button className="primary-button" type="submit">{save.isPending ? 'Saving salary…' : 'Save salary revision'}</button>
  </fieldset></form>
}

function Components({ control, register, name, title, errors }: { control: Control<Values>; register: UseFormRegister<Values>; name: 'allowances' | 'deductions'; title: string; errors?: { name?: { message?: string }; amount?: { message?: string } }[] | { message?: string } }) {
  const { fields, append, remove } = useFieldArray({ control, name })
  const rows = Array.isArray(errors) ? errors : []
  return <section aria-label={title}><h3 className="font-semibold">{title}</h3>
    {fields.length === 0 && <p className="mt-1 text-sm text-stone-600">None.</p>}
    {fields.map((field, index) => <div key={field.id} className="mt-3 flex flex-wrap items-end gap-3">
      <Field label={`${title} ${index + 1} name`} htmlFor={`${name}-${index}-name`} error={rows[index]?.name?.message}><input id={`${name}-${index}-name`} className="text-input" {...register(`${name}.${index}.name`)} /></Field>
      <Field label={`${title} ${index + 1} amount (NPR)`} htmlFor={`${name}-${index}-amount`} error={rows[index]?.amount?.message}><input id={`${name}-${index}-amount`} className="text-input w-40" inputMode="decimal" {...register(`${name}.${index}.amount`)} /></Field>
      <button className="secondary-button" type="button" onClick={() => remove(index)}>Remove</button>
    </div>)}
    <button className="secondary-button mt-3" type="button" disabled={fields.length >= 20} onClick={() => append({ name: '', amount: '' })}>Add {name === 'allowances' ? 'allowance' : 'deduction'}</button>
  </section>
}
