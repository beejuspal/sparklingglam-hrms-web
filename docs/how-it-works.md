# How the web app works

React 19 + TypeScript + Vite + Tailwind. It talks only to the API at `/api/v1` (proxied by `npm run dev`).

## Structure
- `src/app/`: providers and `router/AppRouter.tsx` (lazy routes). Navigation shows a link only when the user has the matching permission; the API still checks every request.
- `src/features/<feature>/`: `api.ts` (fetch functions, Zod schemas, query keys), pages, forms and tests. Features: auth, people, attendance, attendance-corrections, scheduling, leave, payroll, users.
- `src/services/api-client.ts`: the only HTTP client. Cookie sessions, an in-memory CSRF token and one shared token refresh across tabs.

## Pages by role
- **Everyone**: My account, Active sessions, Attendance, Work calendar, Leave (request leave and see the shared yearly pool), My payslips.
- **Managers**: view their team’s attendance and leave. Only SuperAdmin and Admin approve leave and attendance corrections.
- **HR (AdminHR)**: Employees, Organization, Work schedules, leave pool size, Salaries, Payroll runs.
- **Finance**: Salaries and Payroll runs (prepare and submit, cannot approve). Drafts only for the current or earlier BS months; submit and approve only after the month ends.
- **SuperAdmin**: everything above, payroll approval, and **Users** (create administrator accounts, change roles, deactivate).

## Conventions
- Server data via TanStack Query; forms via React Hook Form + Zod; every API response is validated with Zod.
- Dates are entered and shown in Bikram Sambat; the API takes Gregorian dates.
- No optimistic success for approvals or money; loading, empty and error states on every page.
- Nothing sensitive in localStorage or `VITE_` variables.

Tests: Vitest + Testing Library + MSW next to each feature, Playwright specs in `tests/e2e` against mocked API responses.
History of how this was built: [docs/history.md](history.md) and [docs/history/](history/).
