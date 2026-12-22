import { Banknote, Briefcase, Building2, CalendarCheck, CalendarDays, Clock3, ClipboardCheck, FileText, History, LayoutDashboard, Monitor, ReceiptText, ShieldCheck, UserCog, UserRound, Users, Wallet, type LucideIcon } from 'lucide-react'

/** Permission flags the layout computes from the signed-in user. The API stays authoritative; these only hide navigation. */
export type NavAccess = {
  people: boolean; organization: boolean; attendance: boolean; corrections: boolean; scheduling: boolean; leave: boolean
  payslips: boolean; salary: boolean; payroll: boolean; users: boolean
}
export type NavItem = { to: string; label: string; icon: LucideIcon; show: boolean; end?: boolean }
export type NavGroup = { id: string; label: string; icon: LucideIcon; items: NavItem[] }

export function navGroups(access: NavAccess): NavGroup[] {
  return [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, items: [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard, show: true, end: true }] },
    { id: 'my-work', label: 'My work', icon: Briefcase, items: [
      { to: '/app/attendance', label: 'Attendance', icon: Clock3, show: access.attendance },
      { to: '/app/monthly-summary', label: 'Monthly summary', icon: CalendarCheck, show: access.attendance },
      { to: '/app/attendance-corrections', label: 'Attendance corrections', icon: ClipboardCheck, show: access.corrections },
      { to: '/app/leave', label: 'Leave', icon: CalendarDays, show: access.leave },
      { to: '/app/calendar', label: 'Work calendar', icon: CalendarDays, show: access.attendance },
      { to: '/app/payslips', label: 'My payslips', icon: FileText, show: access.payslips },
    ] },
    { id: 'people', label: 'People', icon: Users, items: [
      { to: '/app/employees', label: 'Employees', icon: Users, show: access.people },
      { to: '/app/organization', label: 'Organization', icon: Building2, show: access.organization },
    ] },
    { id: 'schedules', label: 'Schedules', icon: CalendarCheck, items: [{ to: '/app/scheduling', label: 'Work schedules', icon: CalendarCheck, show: access.scheduling }] },
    { id: 'payroll', label: 'Payroll', icon: Wallet, items: [
      { to: '/app/salary', label: 'Salaries', icon: Banknote, show: access.salary },
      { to: '/app/payroll', label: 'Payroll runs', icon: ReceiptText, show: access.payroll },
    ] },
    { id: 'admin', label: 'Administration', icon: ShieldCheck, items: [
      { to: '/app/users', label: 'Users', icon: UserCog, show: access.users },
      { to: '/app/audit', label: 'Activity log', icon: History, show: access.users },
    ] },
    { id: 'account', label: 'Account', icon: UserRound, items: [{ to: '/sessions', label: 'Active sessions', icon: Monitor, show: true }] },
  ].map(group => ({ ...group, items: group.items.filter(item => item.show) })).filter(group => group.items.length > 0)
}

export const matches = (item: NavItem, path: string) => item.end ? path === item.to : path === item.to || path.startsWith(item.to + '/')

/** "Group › Page" for the top bar; a group shown as a single link uses the page name alone. */
export function currentSection(groups: NavGroup[], path: string): string {
  for (const group of groups) {
    const item = group.items.find(entry => matches(entry, path))
    if (item) return group.items.length === 1 ? item.label : `${group.label} › ${item.label}`
  }
  return 'Dashboard'
}

