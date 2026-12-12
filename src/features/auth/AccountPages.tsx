import { useEffect, useRef, useState } from 'react'
import { PageHeader } from '../../components/shared/WorkspaceUI'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, LayoutDashboard, LogOut, Menu, Monitor, PanelLeftClose, PanelLeftOpen, Sparkles, Users, X } from 'lucide-react'
import { WorkspaceNav } from '../../components/shared/WorkspaceNav'
import { currentSection, navGroups, type NavAccess } from '../../components/shared/navModel'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { authenticationChanged } from '../../services/api-client'
import { authError, getSessions, logout, revokeSession, useCurrentUser } from './api'
import { UserActivity } from './SessionEvents'
import { DashboardCalendar } from '../scheduling/DashboardCalendar'

const roleNames: Record<string, string> = { SuperAdmin: 'Super administrator', AdminHR: 'HR administrator', Manager: 'Manager', Finance: 'Payroll officer', Employee: 'Employee' }

export function ProtectedLayout() {
  const user = useCurrentUser()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [rail, setRail] = useState(() => { try { return localStorage.getItem('hrms.nav.rail') === '1' } catch { return false } })
  const menuButton = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()
  const signout = useMutation({ mutationFn: () => logout(), onSuccess: () => navigate('/login', { replace: true }) })
  if (user.isPending) return <main className="auth-loading" role="status">Restoring your session…</main>
  if (user.isError) return <main className="auth-loading"><h1 className="text-2xl font-semibold">Unable to restore your session</h1><p className="mt-4" role="alert">{authError(user.error)}</p><Link className="mt-5 inline-block underline" to="/login">Return to sign in</Link></main>
  if (!user.data) return <Navigate to="/login" replace />
  const me = user.data
  const has = (...codes: string[]) => me.permissions.some(permission => codes.includes(permission))
  const canReadPeople = has('employees.read', 'employees.read.own', 'employees.read.team')
  const salary = has('salary.manage')
  const access: NavAccess = {
    people: canReadPeople, organization: canReadPeople || has('employees.create', 'employees.update'),
    attendance: has('attendance.read.own', 'attendance.read.team', 'attendance.read.all'),
    corrections: has('attendance.correction.create', 'attendance.correction.approve', 'attendance.correction.manage'),
    scheduling: has('scheduling.manage', 'holiday.manage'),
    leave: has('leave.read.own', 'leave.read.team', 'leave.read.all', 'leave.request.create', 'leave.request.approve', 'leave.request.manage'),
    payslips: !!user.data.employeeId && has('salary.read.own'), salary, payroll: salary || has('payroll.approve'),
    users: has('users.manage'),
  }
  const section = currentSection(navGroups(access), location.pathname)
  const roles = user.data.roles.map(role => roleNames[role] ?? role).join(', ')
  const initials = user.data.displayName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('')
  function toggleRail() {
    setRail(previous => { try { localStorage.setItem('hrms.nav.rail', previous ? '0' : '1') } catch { /* preference only */ } return !previous })
  }
  return <div className="workspace-shell" data-rail={rail}>
    <UserActivity />
    <a href="#account-content" className="skip-link">Skip to main content</a>
    <div className="mobile-workspace-bar"><Link className="brand" to="/app"><span className="brand-mark"><Sparkles size={21} aria-hidden="true" /></span><span>SparklingGlam<small>People workspace</small></span></Link><button ref={menuButton} className="icon-button" type="button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-controls="workspace-sidebar" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button></div>
    {menuOpen && <div className="sidebar-backdrop" aria-hidden="true" onClick={() => setMenuOpen(false)} />}
    <aside id="workspace-sidebar" className="workspace-sidebar" data-open={menuOpen} onKeyDown={event => { if (event.key === 'Escape' && menuOpen) { setMenuOpen(false); menuButton.current?.focus() } }}>
      <div className="sidebar-head"><Link className="brand sidebar-brand" to="/app" onClick={() => setMenuOpen(false)}><span className="brand-mark"><Sparkles size={22} aria-hidden="true" /></span><span className="nav-text">SparklingGlam<small>People workspace</small></span></Link>
        <button className="rail-toggle" type="button" aria-label={rail ? 'Expand sidebar' : 'Collapse sidebar'} aria-pressed={rail} onClick={toggleRail}>{rail ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}</button></div>
      <nav className="workspace-nav" aria-label="Account navigation" onClick={event => { if ((event.target as HTMLElement).closest('a') && menuOpen) { setMenuOpen(false); requestAnimationFrame(() => document.getElementById('account-content')?.focus()) } }}>
        <WorkspaceNav access={access} rail={rail && !menuOpen} />
      </nav>
      <div className="sidebar-profile"><span className="user-avatar">{initials}</span><div className="nav-text"><strong>{user.data.displayName}</strong><small>{roles}</small></div></div>
    </aside>
    <div className="workspace-body">
      <header className="workspace-topbar"><p className="workspace-breadcrumb"><span>Workspace</span><ChevronRight size={14} aria-hidden="true" /><strong>{section}</strong></p>
        <UserMenu name={user.data.displayName} email={user.data.email} roles={roles} initials={initials} busy={signout.isPending} onSignOut={() => signout.mutate()} /></header>
      <main id="account-content" tabIndex={-1} className="workspace-content">
        {signout.isError && <p role="alert" className="field-error mb-5">{authError(signout.error)}</p>}
        <Outlet />
      </main>
      <footer className="workspace-footer"><span>SparklingGlam HRMS</span><span>People. Connected.</span></footer>
    </div>
  </div>
}

function UserMenu({ name, email, roles, initials, busy, onSignOut }: { name: string; email: string; roles: string; initials: string; busy: boolean; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => { if (!panel.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close)
  }, [open])
  return <div className="user-menu" onKeyDown={event => { if (event.key === 'Escape' && open) { setOpen(false); button.current?.focus() } }}>
    <button ref={button} className="user-menu-button" type="button" aria-label="Account menu" aria-expanded={open} aria-controls="user-menu-panel" onClick={() => setOpen(!open)}>
      <span className="user-avatar">{initials}</span><span className="user-menu-name"><strong>{name}</strong><small>{roles}</small></span><ChevronDown size={15} aria-hidden="true" /></button>
    {open && <div ref={panel} id="user-menu-panel" className="user-menu-panel">
      <p className="user-menu-identity"><strong>{name}</strong><span className="break-all">{email}</span><small>{roles}</small></p>
      <Link className="user-menu-item" to="/app" onClick={() => setOpen(false)}><LayoutDashboard size={16} aria-hidden="true" />Dashboard</Link>
      <Link className="user-menu-item" to="/sessions" onClick={() => setOpen(false)}><Monitor size={16} aria-hidden="true" />Active sessions</Link>
      <button className="user-menu-item text-red-800" type="button" disabled={busy} onClick={onSignOut}><LogOut size={16} aria-hidden="true" />{busy ? 'Signing out…' : 'Sign out'}</button>
    </div>}
  </div>
}

export function AccountPage() {
  const { data: user } = useCurrentUser()
  if (!user) return null
  return <>
    <PageHeader eyebrow="Your workspace" title={'Welcome, ' + user.displayName} description="Today’s Nepali calendar and your account." />
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
      <DashboardCalendar />
      <section className="auth-panel" aria-labelledby="profile-title"><div className="section-heading"><div><p className="eyebrow">Profile</p><h2 id="profile-title">Account details</h2></div><span className="feature-icon"><Users size={21} aria-hidden="true" /></span></div><dl className="detail-grid"><div><dt>Email</dt><dd className="break-all">{user.email}</dd></div><div><dt>Role</dt><dd>{user.roles.map(role => roleNames[role] ?? role).join(', ')}</dd></div><div><dt>Signed in</dt><dd><time dateTime={user.session.authenticatedAtUtc}>{new Date(user.session.authenticatedAtUtc).toLocaleString()}</time></dd></div><div><dt>Sign-in method</dt><dd>Email code</dd></div></dl></section>
    </div>
  </>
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
