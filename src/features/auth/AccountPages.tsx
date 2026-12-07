import { useRef, useState } from 'react'
import { PageHeader } from '../../components/shared/WorkspaceUI'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Banknote, Building2, CalendarCheck, CalendarDays, ChevronRight, Clock3, ClipboardCheck, FileText, LayoutDashboard, LogOut, Menu, Monitor, ReceiptText, ShieldCheck, Sparkles, UserCog, Users, X } from 'lucide-react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { authenticationChanged } from '../../services/api-client'
import { authError, getSessions, logout, revokeSession, useCurrentUser } from './api'
import { UserActivity } from './SessionEvents'

const roleNames: Record<string, string> = { SuperAdmin: 'Super administrator', AdminHR: 'HR administrator', Manager: 'Manager', Finance: 'Payroll officer', Employee: 'Employee' }

export function ProtectedLayout() {
  const user = useCurrentUser()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()
  const signout = useMutation({ mutationFn: () => logout(), onSuccess: () => navigate('/login', { replace: true }) })
  if (user.isPending) return <main className="auth-loading" role="status">Restoring your session…</main>
  if (user.isError) return <main className="auth-loading"><h1 className="text-2xl font-semibold">Unable to restore your session</h1><p className="mt-4" role="alert">{authError(user.error)}</p><Link className="mt-5 inline-block underline" to="/login">Return to sign in</Link></main>
  if (!user.data) return <Navigate to="/login" replace />
  const canReviewAccess = user.data.permissions.includes('auditlogs.view')
  const canReadPeople = user.data.permissions.some(permission => ['employees.read', 'employees.read.own', 'employees.read.team'].includes(permission))
  const canReadOrganization = canReadPeople || user.data.permissions.some(permission => ['employees.create', 'employees.update'].includes(permission))
  const canReadAttendance = user.data.permissions.some(permission => ['attendance.read.own', 'attendance.read.team', 'attendance.read.all'].includes(permission))
  const canReadCorrections = user.data.permissions.some(permission => ['attendance.correction.create', 'attendance.correction.approve', 'attendance.correction.manage'].includes(permission))
  const canManageScheduling = user.data.permissions.some(permission => ['scheduling.manage', 'holiday.manage'].includes(permission))
  const canReadLeave = user.data.permissions.some(permission => ['leave.read.own', 'leave.read.team', 'leave.read.all', 'leave.request.create', 'leave.request.approve', 'leave.request.manage'].includes(permission))
  const canManageSalary = user.data.permissions.includes('salary.manage')
  const canRunPayroll = canManageSalary || user.data.permissions.includes('payroll.approve')
  const canReadPayslips = !!user.data.employeeId && user.data.permissions.includes('salary.read.own')
  const canManageUsers = user.data.permissions.includes('users.manage')
  const section = location.pathname.startsWith('/app/users') ? 'Users' : location.pathname.startsWith('/app/salary') ? 'Salaries' : location.pathname.startsWith('/app/payroll') ? 'Payroll' : location.pathname.startsWith('/app/payslips') ? 'Payslips' : location.pathname.startsWith('/app/leave') ? 'Leave' : location.pathname.startsWith('/app/scheduling') ? 'Work schedules' : location.pathname.startsWith('/app/calendar') ? 'Work calendar' : location.pathname.startsWith('/app/attendance-corrections') ? 'Attendance corrections' : location.pathname.startsWith('/app/attendance') ? 'Attendance' : location.pathname.startsWith('/app/employees') ? 'Employees' : location.pathname === '/app/organization' ? 'Organization' : location.pathname === '/sessions' ? 'Active sessions' : location.pathname === '/app/access' ? 'Access overview' : 'My account'
  const initials = user.data.displayName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('')
  return <div className="workspace-shell">
    <UserActivity />
    <a href="#account-content" className="skip-link">Skip to main content</a>
    <div className="mobile-workspace-bar"><Link className="brand" to="/app"><span className="brand-mark"><Sparkles size={21} aria-hidden="true" /></span><span>SparklingGlam<small>People workspace</small></span></Link><button ref={menuButton} className="icon-button" type="button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-controls="workspace-sidebar" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button></div>
    <aside id="workspace-sidebar" className="workspace-sidebar" data-open={menuOpen} onKeyDown={event => { if (event.key === 'Escape') { setMenuOpen(false); menuButton.current?.focus() } }}>
      <Link className="brand sidebar-brand" to="/app" onClick={() => setMenuOpen(false)}><span className="brand-mark"><Sparkles size={22} aria-hidden="true" /></span><span>SparklingGlam<small>People workspace</small></span></Link>
      <div className="workspace-switch"><span className="workspace-switch-icon"><Building2 size={18} aria-hidden="true" /></span><div><strong>SparklingGlam HRMS</strong><small>Your organization workspace</small></div></div>
      <nav className="workspace-nav" aria-label="Account navigation" onClick={event => { if ((event.target as HTMLElement).closest('a') && menuOpen) { setMenuOpen(false); requestAnimationFrame(() => document.getElementById('account-content')?.focus()) } }}>
        <p className="nav-group-label">Workspace</p>
        <NavLink className="workspace-nav-link" to="/app" end><LayoutDashboard size={18} aria-hidden="true" />My account</NavLink>
        {canReadPeople && <NavLink className="workspace-nav-link" to="/app/employees"><Users size={18} aria-hidden="true" />Employees</NavLink>}
        {canReadAttendance && <NavLink className="workspace-nav-link" to="/app/attendance"><Clock3 size={18} aria-hidden="true" />Attendance</NavLink>}
        {canReadCorrections && <NavLink className="workspace-nav-link" to="/app/attendance-corrections"><ClipboardCheck size={18} aria-hidden="true" />Attendance corrections</NavLink>}
        {canReadAttendance && <NavLink className="workspace-nav-link" to="/app/calendar"><CalendarDays size={18} aria-hidden="true" />Work calendar</NavLink>}
        {canManageScheduling && <NavLink className="workspace-nav-link" to="/app/scheduling"><CalendarCheck size={18} aria-hidden="true" />Work schedules</NavLink>}
        {canReadLeave && <NavLink className="workspace-nav-link" to="/app/leave"><CalendarDays size={18} aria-hidden="true" />Leave</NavLink>}
        {canReadPayslips && <NavLink className="workspace-nav-link" to="/app/payslips"><FileText size={18} aria-hidden="true" />My payslips</NavLink>}
        {canManageSalary && <NavLink className="workspace-nav-link" to="/app/salary"><Banknote size={18} aria-hidden="true" />Salaries</NavLink>}
        {canRunPayroll && <NavLink className="workspace-nav-link" to="/app/payroll"><ReceiptText size={18} aria-hidden="true" />Payroll</NavLink>}
        {canReadOrganization && <NavLink className="workspace-nav-link" to="/app/organization"><Building2 size={18} aria-hidden="true" />Organization</NavLink>}
        <p className="nav-group-label mt-7">Account & security</p>
        <NavLink className="workspace-nav-link" to="/sessions"><Monitor size={18} aria-hidden="true" />Active sessions</NavLink>
        {canManageUsers && <NavLink className="workspace-nav-link" to="/app/users"><UserCog size={18} aria-hidden="true" />Users</NavLink>}
        {canReviewAccess && <NavLink className="workspace-nav-link" to="/app/access"><ShieldCheck size={18} aria-hidden="true" />Access overview</NavLink>}
      </nav>
      <div className="sidebar-footnote"><ShieldCheck size={18} aria-hidden="true" /><p>Your workspace.<br /><strong>Securely connected.</strong></p></div>
      <div className="sidebar-profile"><span className="user-avatar">{initials}</span><div><strong>{user.data.displayName}</strong><small>{user.data.roles.map(role => roleNames[role] ?? role).join(', ')}</small></div></div>
    </aside>
    <div className="workspace-body">
      <header className="workspace-topbar"><p className="workspace-breadcrumb"><span>Workspace</span><ChevronRight size={14} aria-hidden="true" /><strong>{section}</strong></p><button className="secondary-button signout-button" type="button" disabled={signout.isPending} onClick={() => signout.mutate()}><LogOut size={16} aria-hidden="true" />{signout.isPending ? 'Signing out…' : 'Sign out'}</button></header>
      <main id="account-content" tabIndex={-1} className="workspace-content">
        {signout.isError && <p role="alert" className="field-error mb-5">{authError(signout.error)}</p>}
        <Outlet />
      </main>
      <footer className="workspace-footer"><span>SparklingGlam HRMS</span><span>People. Connected.</span></footer>
    </div>
  </div>
}

export function AccountPage() {
  const { data: user } = useCurrentUser()
  if (!user) return null
  const quickLinks = [
    { to: '/app/attendance', title: 'Your attendance', description: 'Check in, check out and review your workday.', icon: CalendarCheck, show: user.permissions.some(permission => ['attendance.read.own', 'attendance.read.team', 'attendance.read.all'].includes(permission)) },
    { to: '/app/employees', title: 'Employee directory', description: 'Find the people and records you need.', icon: Users, show: user.permissions.some(permission => ['employees.read', 'employees.read.own', 'employees.read.team'].includes(permission)) },
    { to: '/app/attendance-corrections', title: 'Requests & approvals', description: 'Review attendance requests and their progress.', icon: ClipboardCheck, show: user.permissions.some(permission => ['attendance.correction.create', 'attendance.correction.approve', 'attendance.correction.manage'].includes(permission)) },
  ].filter(link => link.show)
  return <>
    <PageHeader eyebrow="Your workspace" title={'Welcome, ' + user.displayName} description="A little clarity for your workday. Your people, attendance and account tools are all here." />
    {quickLinks.length > 0 && <div className="quick-link-grid">{quickLinks.map(link => <Link className="quick-link-card" to={link.to} key={link.to}><div className="flex items-start justify-between"><span className="feature-icon"><link.icon size={22} aria-hidden="true" /></span><ArrowUpRight size={18} className="text-stone-400" aria-hidden="true" /></div><h2>{link.title}</h2><p>{link.description}</p></Link>)}</div>}
    <div className="account-overview-grid"><section className="auth-panel" aria-labelledby="profile-title"><div className="section-heading"><div><p className="eyebrow">Profile</p><h2 id="profile-title">Account details</h2></div><span className="feature-icon"><Users size={21} aria-hidden="true" /></span></div><dl className="detail-grid"><div><dt>Email</dt><dd className="break-all">{user.email}</dd></div><div><dt>Role</dt><dd>{user.roles.map(role => roleNames[role] ?? role).join(', ')}</dd></div><div><dt>Signed in</dt><dd><time dateTime={user.session.authenticatedAtUtc}>{new Date(user.session.authenticatedAtUtc).toLocaleString()}</time></dd></div><div><dt>Sign-in method</dt><dd>Email code</dd></div></dl></section>
    <section className="security-card"><span className="feature-icon"><ShieldCheck size={25} aria-hidden="true" /></span><h2>A safer workspace starts with you.</h2><p>Keep an eye on where you’re signed in. You can review your devices and end a session you don’t recognize.</p><Link className="secondary-button" to="/sessions">Review your devices<ArrowUpRight size={16} aria-hidden="true" /></Link></section></div>
  </>
}

export function AccessPage() {
  const { data: user } = useCurrentUser()
  if (!user) return null
  if (!user.permissions.includes('auditlogs.view')) return <><h1 className="text-3xl font-semibold">Access unavailable</h1><p className="mt-4">Your account is not authorized to view this section.</p></>
  return <><PageHeader eyebrow="Account & security" title="Access overview" description="Understand your assigned roles and the access they provide. Privileged changes require stronger verification." /><section className="auth-panel mt-7" aria-labelledby="roles-title"><h2 id="roles-title" className="text-lg font-semibold">Assigned roles</h2><ul className="mt-4 list-inside list-disc space-y-2">{user.roles.map(role => <li key={role}>{roleNames[role] ?? role}</li>)}</ul></section></>
}

export function SessionsPage() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const sessions = useQuery({ queryKey: ['auth', 'sessions'], queryFn: ({ signal }) => getSessions(signal), retry: false })
  const revoke = useMutation({ mutationFn: async ({ id, current }: { id: string; current: boolean }) => { await revokeSession(id); return current }, onSuccess: current => {
    if (current) { authenticationChanged('signed-out'); navigate('/login', { replace: true }) }
    else void client.invalidateQueries({ queryKey: ['auth', 'sessions'] })
  } })
  const revokeAll = useMutation({ mutationFn: () => logout(true), onSuccess: () => navigate('/login', { replace: true }) })
  const busy = revoke.isPending || revokeAll.isPending
  return <>
    <PageHeader eyebrow="Account & security" title="Active sessions" description="Know where you’re signed in. Review your devices and end any session you don’t recognize." />
    {sessions.isPending && <p className="mt-7" role="status">Loading sessions…</p>}
    {sessions.isError && <div className="mt-6" role="alert"><p className="field-error">{authError(sessions.error)}</p><button className="secondary-button mt-3" type="button" onClick={() => { void sessions.refetch() }}>Try again</button></div>}
    {(revoke.isError || revokeAll.isError) && <p role="alert" className="field-error mt-5">{authError(revoke.error ?? revokeAll.error)}</p>}
    {sessions.data && <ul className="mt-7 space-y-4">{sessions.data.map(session => <li className="auth-panel flex flex-wrap items-start justify-between gap-5" key={session.id}><div><h2 className="font-semibold">{session.deviceLabel || 'Browser session'} {session.isCurrent && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-900">This device</span>}</h2><p className="mt-3 text-sm text-stone-600">Last active: <time dateTime={session.lastActivityAtUtc}>{new Date(session.lastActivityAtUtc).toLocaleString()}</time></p><p className="mt-1 text-xs text-stone-500">Expires: {new Date(session.absoluteExpiresAtUtc).toLocaleString()}</p></div><button className="secondary-button" type="button" disabled={busy} onClick={() => revoke.mutate({ id: session.id, current: session.isCurrent })}>{revoke.isPending && revoke.variables.id === session.id ? 'Ending…' : 'End session'}</button></li>)}</ul>}
    {sessions.data?.length === 0 && <p className="mt-7">No active sessions were found.</p>}
    <button className="secondary-button mt-8 text-red-800" disabled={busy} type="button" onClick={() => revokeAll.mutate()}>{revokeAll.isPending ? 'Signing out…' : 'Sign out of all devices'}</button>
  </>
}
