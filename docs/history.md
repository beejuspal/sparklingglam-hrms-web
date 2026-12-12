# History

Past scope decisions, moved out of `AGENTS.md` on 7 December 2026. Current rules live in `AGENTS.md` and `CLAUDE.md`; this file is history only.

## Timeline

- **Phases 1–4**: OTP sign-in, sessions, people/organization, employee photos.
- **Phase 6/8**: attendance with office hours (09:00–17:00), early checkout with mandatory reason and approval, corrections. Break actions removed.
- **28 Nov 2026 – Phase 5 reauthorized**: shifts, workweeks, holidays, BS date entry and display, year periods.
- **28 Nov 2026 – Phase 9 leave accounting**, then **29 Nov 2026** replaced by a simple request/approve/reject flow without balances.
- **7 Dec 2026 – payroll** (branch `feature/payroll-and-simplify`): leave types and yearly balances on the leave pages, HR edit of yearly days, Salaries page, Payroll runs (settings, draft, festival allowance, submit/approve/reject), My payslips with a print-friendly payslip.

## Original AGENTS.md (to 29 November 2026), condensed

Use stable React, strict TypeScript, Vite and Tailwind CSS. Feature directories own API calls, query keys, models, schemas and UI. TanStack Query owns server state; React Router owns routing. Use React Hook Form/Zod, TanStack Table and Lucide when a feature needs them. Show server-derived state, retain request keys for uncertain retries, never show optimistic approval success. No tokens in localStorage/sessionStorage. Shared transport uses credentialed requests, memory-only CSRF and browser-wide refresh coordination. `npm run dev` reads the HTTPS certificate settings from the sibling API's User Secrets; never log them.

The retired agent skills (generic restatements of AGENTS.md) are kept under `docs/history/agent-skills/` for reference.
- **7 Dec 2026 – shared leave pool**: the leave balance shows one yearly pool (yearly days, used, pending, remaining) with a used-by-type table; HR edits the single yearly allowance on the leave page instead of days per type.
- **7 Dec 2026 – user management and cleanup**: Users page (`/app/users`, shown only with `users.manage`) to create administrator accounts, change roles and activate/deactivate accounts. The foundation status check now expects `version` instead of `phase`. Phase docs moved to `docs/history/`; current overview in `docs/how-it-works.md`.
- **7 Dec 2026 – payroll month timing**: the new-run form refuses months after the current BS month; Submit and Approve are disabled with an explanation until the month has ended (`monthEnded` from the API); a draft explains to approvers that Approve appears only after someone else submits it.
- **7 Dec 2026 – unpaid leave**: the leave form marks Unpaid Leave "(not paid)" and explains the salary deduction; the balance table lists unpaid leave as not from the pool; payslips show absent days and unpaid leave separately.
- **7 Dec 2026 – stale drafts**: the run page shows a "calculated before the month ended" banner with Recalculate now, and Submit stays disabled until the draft is recalculated (`needsRecalculation` from the API).
- **10 Dec 2026 – missed check-out**: the attendance page shows the check-out deadline and, after a missed check-out, an "absent" banner with a Request missing check-out correction link; history labels the day "Absent (missed check-out)". The correction form asks no time for Missing check-out (the server uses the day's end time).
