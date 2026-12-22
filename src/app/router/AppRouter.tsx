import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router'
import { LoginPage } from '../../features/auth/LoginPage'
import { AccountPage, ProtectedLayout, SessionsPage } from '../../features/auth/AccountPages'

const EmployeesPage = lazy(() => import('../../features/people/EmployeesPage').then(module => ({ default: module.EmployeesPage })))
const LookupPage = lazy(() => import('../../features/people/LookupPage').then(module => ({ default: module.LookupPage })))
const NewEmployeePage = lazy(() => import('../../features/people/EmployeeForm').then(module => ({ default: module.NewEmployeePage })))
const EmployeeDetailPage = lazy(() => import('../../features/people/EmployeeDetailPage').then(module => ({ default: module.EmployeeDetailPage })))
const AttendancePage = lazy(() => import('../../features/attendance/AttendancePage').then(module => ({ default: module.AttendancePage })))
const MonthlySummaryPage = lazy(() => import('../../features/attendance/MonthlySummaryPage').then(module => ({ default: module.MonthlySummaryPage })))
const CorrectionsPage = lazy(() => import('../../features/attendance-corrections/CorrectionsPage').then(module => ({ default: module.CorrectionsPage })))
const NewCorrectionPage = lazy(() => import('../../features/attendance-corrections/CorrectionForm').then(module => ({ default: module.NewCorrectionPage })))
const CorrectionDetailPage = lazy(() => import('../../features/attendance-corrections/CorrectionDetailPage').then(module => ({ default: module.CorrectionDetailPage })))

const SchedulingPage = lazy(() => import('../../features/scheduling/SchedulingPage').then(module => ({ default: module.SchedulingPage })))
const CalendarPage = lazy(() => import('../../features/scheduling/CalendarPage').then(module => ({ default: module.CalendarPage })))
const LeavePage = lazy(() => import('../../features/leave/LeavePage').then(module => ({ default: module.LeavePage })))
const NewLeaveRequestPage = lazy(() => import('../../features/leave/LeaveForm').then(module => ({ default: module.NewLeaveRequestPage })))
const LeaveRequestPage = lazy(() => import('../../features/leave/LeaveRequestPage').then(module => ({ default: module.LeaveRequestPage })))
const SalaryPage = lazy(() => import('../../features/payroll/SalaryPage').then(module => ({ default: module.SalaryPage })))
const PayrollRunsPage = lazy(() => import('../../features/payroll/PayrollRunsPage').then(module => ({ default: module.PayrollRunsPage })))
const PayrollRunPage = lazy(() => import('../../features/payroll/PayrollRunPage').then(module => ({ default: module.PayrollRunPage })))
const PayslipsPage = lazy(() => import('../../features/payroll/PayslipsPage').then(module => ({ default: module.PayslipsPage })))
const PayslipPage = lazy(() => import('../../features/payroll/PayslipsPage').then(module => ({ default: module.PayslipPage })))
const AuditPage = lazy(() => import('../../features/audit/AuditPage').then(module => ({ default: module.AuditPage })))
const UsersPage = lazy(() => import('../../features/users/UsersPage').then(module => ({ default: module.UsersPage })))

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/app" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedLayout />}>
          <Route path="/app" element={<AccountPage />} />
          <Route path="/sessions" element={<SessionsPage />} />
          <Route path="/app/employees" element={<Suspense fallback={<p role="status">Loading employees…</p>}><EmployeesPage /></Suspense>} />
          <Route path="/app/employees/new" element={<Suspense fallback={<p role="status">Loading employee form…</p>}><NewEmployeePage /></Suspense>} />
          <Route path="/app/employees/:id" element={<Suspense fallback={<p role="status">Loading employee record…</p>}><EmployeeDetailPage /></Suspense>} />
          <Route path="/app/scheduling" element={<Suspense fallback={<p role="status">Loading work schedules…</p>}><SchedulingPage /></Suspense>} />
          <Route path="/app/calendar" element={<Suspense fallback={<p role="status">Loading work calendar…</p>}><CalendarPage /></Suspense>} />
          <Route path="/app/calendar/employees/:employeeId" element={<Suspense fallback={<p role="status">Loading employee calendar…</p>}><CalendarPage /></Suspense>} />
          <Route path="/app/leave" element={<Suspense fallback={<p role="status">Loading leave workspace…</p>}><LeavePage /></Suspense>} />
          <Route path="/app/leave/new" element={<Suspense fallback={<p role="status">Loading leave form…</p>}><NewLeaveRequestPage /></Suspense>} />
          <Route path="/app/leave/requests/:id" element={<Suspense fallback={<p role="status">Loading leave request…</p>}><LeaveRequestPage /></Suspense>} />
          <Route path="/app/audit" element={<Suspense fallback={<p role="status">Loading activity log…</p>}><AuditPage /></Suspense>} />
          <Route path="/app/users" element={<Suspense fallback={<p role="status">Loading users…</p>}><UsersPage /></Suspense>} />
          <Route path="/app/salary" element={<Suspense fallback={<p role="status">Loading salaries…</p>}><SalaryPage /></Suspense>} />
          <Route path="/app/payroll" element={<Suspense fallback={<p role="status">Loading payroll…</p>}><PayrollRunsPage /></Suspense>} />
          <Route path="/app/payroll/runs/:id" element={<Suspense fallback={<p role="status">Loading payroll run…</p>}><PayrollRunPage /></Suspense>} />
          <Route path="/app/payslips" element={<Suspense fallback={<p role="status">Loading payslips…</p>}><PayslipsPage /></Suspense>} />
          <Route path="/app/payslips/:lineId" element={<Suspense fallback={<p role="status">Loading payslip…</p>}><PayslipPage /></Suspense>} />
          <Route path="/app/organization" element={<Suspense fallback={<p role="status">Loading organization records…</p>}><LookupPage /></Suspense>} />
          <Route path="/app/attendance" element={<Suspense fallback={<p role="status">Loading attendance…</p>}><AttendancePage /></Suspense>} />
          <Route path="/app/attendance/employees/:employeeId" element={<Suspense fallback={<p role="status">Loading employee attendance…</p>}><AttendancePage /></Suspense>} />
          <Route path="/app/monthly-summary" element={<Suspense fallback={<p role="status">Loading monthly summary…</p>}><MonthlySummaryPage /></Suspense>} />
          <Route path="/app/attendance-corrections" element={<Suspense fallback={<p role="status">Loading corrections…</p>}><CorrectionsPage /></Suspense>} />
          <Route path="/app/attendance-corrections/new" element={<Suspense fallback={<p role="status">Loading correction form…</p>}><NewCorrectionPage /></Suspense>} />
          <Route path="/app/attendance-corrections/:id" element={<Suspense fallback={<p role="status">Loading request comparison…</p>}><CorrectionDetailPage /></Suspense>} />
        </Route>
        <Route path="*" element={<main className="standalone-state"><p className="eyebrow">404 · Page unavailable</p><h1 className="text-3xl font-semibold">Page not found</h1><p className="mt-4 text-stone-600">This page is unavailable.</p><Link className="primary-button mt-6" to="/app">Return to your account</Link></main>} />
      </Routes>
    </BrowserRouter>
  )
}
