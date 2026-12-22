import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { EmptyState, PageHeader, StatusBadge } from '../../components/shared/WorkspaceUI'
import { useCurrentUser } from '../auth/api'
import { Field, NoAccess, PeopleError } from '../people/shared'
import { administratorRoles, allRoles, changeRoles, changeStatus, createUser, getUsers, roleLabels, usersKey, type RoleCode, type UserAccount } from './api'

const formSchema = z.object({
  email: z.email('Enter a valid email address.').max(320),
  displayName: z.string().trim().min(1, 'Enter a name.').max(200),
  roles: z.array(z.enum(allRoles)).min(1, 'Choose at least one role.'),
})
type Values = z.infer<typeof formSchema>

/** SuperAdmin page: create administrator accounts, change roles, activate or deactivate accounts. */
export function UsersPage() {
  const { data: me } = useCurrentUser()
  const allowed = !!me?.permissions.includes('users.manage')
  const users = useQuery({ queryKey: usersKey, queryFn: ({ signal }) => getUsers(signal), enabled: allowed })
  if (!allowed) return <NoAccess />
  return <>
    <PageHeader eyebrow="Access" title="Users" description="Sign-in is by email code, so there are no passwords. Employees get an account when they are added on the Employees page; give them extra roles here. Create separate accounts for administrators who are not employees." />
    <CreateUserForm />
    {users.isLoading && <p className="mt-5" role="status">Loading users…</p>}{users.isError && <PeopleError error={users.error} />}
    {users.data?.length === 0 && <EmptyState>No user accounts yet.</EmptyState>}
    <ul className="sheet mt-6">{users.data?.map(user => <UserRow key={user.id + user.version} user={user} isSelf={user.id === me?.id} />)}</ul>
  </>
}

function CreateUserForm() {
  const client = useQueryClient()
  const requestKey = useRef<{ fingerprint: string; key: string } | null>(null)
  const { register, handleSubmit, reset, formState: { errors } } = useForm<Values>({ resolver: zodResolver(formSchema), defaultValues: { email: '', displayName: '', roles: [] } })
  const create = useMutation({ retry: false, mutationFn: (values: Values) => {
    const fingerprint = JSON.stringify(values)
    if (requestKey.current?.fingerprint !== fingerprint) requestKey.current = { fingerprint, key: crypto.randomUUID() }
    return createUser({ email: values.email.trim(), displayName: values.displayName.trim(), roles: values.roles as RoleCode[], idempotencyKey: requestKey.current.key })
  }, onSuccess: async () => { requestKey.current = null; reset(); await client.invalidateQueries({ queryKey: usersKey }) } })
  return <form className="auth-panel mt-6" aria-labelledby="new-user-title" noValidate onSubmit={handleSubmit(values => create.mutate(values))}>
    <h2 id="new-user-title" className="text-lg font-semibold">New administrator account</h2>
    <p className="mt-1 text-sm text-stone-600">For people who are not employees, such as an owner or an outside payroll officer. They sign in with a code sent to this email.</p>
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <Field label="Email" htmlFor="new-user-email" error={errors.email?.message}><input id="new-user-email" className="text-input" type="email" autoComplete="off" aria-invalid={!!errors.email} {...register('email')} /></Field>
      <Field label="Display name" htmlFor="new-user-name" error={errors.displayName?.message}><input id="new-user-name" className="text-input" aria-invalid={!!errors.displayName} {...register('displayName')} /></Field>
    </div>
    <fieldset className="mt-4"><legend className="field-label mb-2">Roles</legend>
      <div className="flex flex-wrap gap-4">{administratorRoles.map(role => <label key={role} className="inline-flex items-center gap-2 text-sm"><input type="checkbox" value={role} {...register('roles')} />{roleLabels[role]}</label>)}</div>
      {errors.roles && <p className="field-error" role="alert">{errors.roles.message}</p>}
    </fieldset>
    <button className="primary-button mt-5" type="submit" disabled={create.isPending}>{create.isPending ? 'Creating account…' : 'Create account'}</button>
    {create.isSuccess && <p className="mt-3 text-sm text-emerald-800" role="status">Account created. The person can now sign in with their email.</p>}
    {create.isError && <PeopleError error={create.error} />}
  </form>
}

function UserRow({ user, isSelf }: { user: UserAccount; isSelf: boolean }) {
  const client = useQueryClient()
  const [roles, setRoles] = useState<RoleCode[]>(user.roles)
  const choices = user.employeeId ? allRoles : administratorRoles
  const changed = roles.length !== user.roles.length || roles.some(role => !user.roles.includes(role))
  const done = () => client.invalidateQueries({ queryKey: usersKey })
  const saveRoles = useMutation({ retry: false, mutationFn: () => changeRoles(user.id, { roles, version: user.version }), onSuccess: done })
  const setStatus = useMutation({ retry: false, mutationFn: (active: boolean) => changeStatus(user.id, { active, version: user.version }), onSuccess: done })
  const id = 'user-' + user.id
  function toggle(role: RoleCode, on: boolean) { saveRoles.reset(); setRoles(current => on ? allRoles.filter(item => item === role || current.includes(item)) : current.filter(item => item !== role)) }
  return <li className="auth-panel" aria-labelledby={id + '-name'}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 break-words"><h2 id={id + '-name'} className="text-lg font-semibold">{user.displayName}{isSelf && <span className="text-sm font-normal text-stone-500"> (you)</span>}</h2>
        <p className="text-sm text-stone-600">{user.email} · {user.employeeCode ? `Employee ${user.employeeCode}` : 'Administrator account'}</p></div>
      <StatusBadge value={user.status === 'Blocked' ? 'Inactive' : user.status}>{user.status === 'Blocked' ? 'Deactivated' : user.isActive ? 'Can sign in' : user.status}</StatusBadge>
    </div>
    <fieldset className="mt-4"><legend className="field-label mb-2">Roles</legend>
      <div className="flex flex-wrap gap-4">{choices.map(role => {
        const locked = (role === 'Employee' && !!user.employeeId) || (role === 'SuperAdmin' && isSelf && user.roles.includes('SuperAdmin'))
        return <label key={role} className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={roles.includes(role)} disabled={locked || saveRoles.isPending} onChange={event => toggle(role, event.target.checked)} />{roleLabels[role]}</label>
      })}</div>
    </fieldset>
    <div className="mt-4 flex flex-wrap gap-3">
      <button className="secondary-button" type="button" disabled={!changed || roles.length === 0 || saveRoles.isPending} onClick={() => saveRoles.mutate()}>{saveRoles.isPending ? 'Saving…' : 'Save roles'}</button>
      {!isSelf && (user.status === 'Blocked'
        ? <button className="secondary-button" type="button" disabled={setStatus.isPending} onClick={() => setStatus.mutate(true)}>{setStatus.isPending ? 'Activating…' : 'Activate'}</button>
        : <button className="secondary-button" type="button" disabled={setStatus.isPending} onClick={() => { if (window.confirm(`Deactivate ${user.displayName}? They will be signed out and cannot sign in until activated.`)) setStatus.mutate(false) }}>{setStatus.isPending ? 'Deactivating…' : 'Deactivate'}</button>)}
    </div>
    {changed && <p className="mt-2 text-xs text-stone-600">Saving signs this person out so the new roles apply at their next sign-in.</p>}
    {saveRoles.isError && <PeopleError error={saveRoles.error} />}{setStatus.isError && <PeopleError error={setStatus.error} />}
  </li>
}
