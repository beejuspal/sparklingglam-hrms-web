# Frontend engineering instructions

Current rules only. Past scope decisions are in `docs/history.md`; `CLAUDE.md` has commands and layout.

## Stack
React 19, strict TypeScript, Vite, Tailwind 4. Feature folders under `src/features/<feature>/` own `api.ts` (fetchers, Zod schemas, query keys), pages, forms and tests. TanStack Query for server state, React Router, React Hook Form + Zod, Lucide icons. No other global state library. Add a dependency only when a feature needs it.

## Current features
Auth (email OTP), people, attendance and corrections, scheduling (shifts, holidays, BS calendar), leave (types, one shared yearly pool with used-by-type, HR yearly allowance, requests/approvals), salary structures, payroll runs with settings and festival toggle, payslips with a print view, Users page for SuperAdmin (accounts, roles, activation).

## Rules
- `src/services/api-client.ts` is the only HTTP transport (credentialed fetch, in-memory CSRF, cross-tab refresh). It supports GET/POST/DELETE.
- Validate every API response with Zod; don't cast.
- No tokens or identity in localStorage/sessionStorage. No secrets in `VITE_` variables. Never log User Secrets output.
- No optimistic success for approvals or money. Show loading, empty and error states. Accessible, keyboard-usable, responsive UI.
- Users enter and see Bikram Sambat dates; the API takes ISO Gregorian `yyyy-MM-dd`.
- UI permission checks only hide navigation; the API is authoritative.
- OTP wording must not imply the account exists or the email was delivered.

## Verification
```powershell
npm run typecheck
npm run lint
npm run test -- --run
npm run build
npm run test:e2e
```
Mocked API tests do not prove SQL or auth; report what actually ran and what was skipped.

## Git
Independent history from the backend. Feature branches. Do not commit, push, merge or deploy without the user's OK. API contract changes need matching backend changes.
