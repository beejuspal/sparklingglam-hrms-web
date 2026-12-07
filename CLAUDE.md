# employee-hrms-web

React 19 + strict TypeScript + Vite + Tailwind 4 frontend for SparklingGlam HRMS. Node 24, npm 11 (pinned exact versions; use `npm ci`).
`AGENTS.md` holds the same current rules for other agents; the dated scope log is in `docs/history.md`.

## Commands
```powershell
npm ci
npm run dev                  # https://localhost:5173, proxies /api and /health to https://localhost:7080
npm run typecheck
npm run lint
npm run test -- --run        # Vitest + RTL + MSW
npx vitest run src/features/leave   # one folder
npm run build
npm run test:e2e             # Playwright against mocked API (--mode testing)
```
`npm run dev` reads the dev HTTPS cert path from the sibling API's User Secrets (see `vite.config.ts`). Never log that output.

## Layout
- `src/app/` — providers (QueryClient, error boundary) and `router/AppRouter.tsx` (lazy routes, permission-aware nav).
- `src/features/<feature>/` — each owns `api.ts` (fetchers, Zod schemas, query keys), pages, forms and co-located tests. Features: auth, people, attendance, attendance-corrections, scheduling (calendar, shifts, `BsDateField`), leave (types, balances, requests), payroll (salaries, runs, settings, payslips with print view), users (SuperAdmin account management), foundation.
- `src/services/api-client.ts` — the only HTTP transport: credentialed fetch, in-memory CSRF token, cross-tab refresh via Web Locks.
- `src/components/shared/`, `src/styles/` — shared UI and CSS.
- `tests/` — MSW handlers, Vitest setup, Playwright specs.

## Conventions
- Server state in TanStack Query; forms with React Hook Form + Zod; no other global state library.
- Validate every API response with Zod; don't cast.
- No tokens or identity in localStorage/sessionStorage. No secrets in `VITE_` variables.
- No optimistic success for approvals or money. Show loading, empty and error states.
- Dates: users enter and see Bikram Sambat; the API takes ISO Gregorian `yyyy-MM-dd`.
- UI permission checks only hide navigation; the API is authoritative.
- Add a dependency only when a feature needs it.
