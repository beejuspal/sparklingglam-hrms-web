# SparklingGlam HRMS web

React, strict TypeScript, Vite and Tailwind frontend for SparklingGlam HRMS: OTP sign-in, people, attendance and corrections, BS scheduling and calendars, leave (types, one shared yearly pool with used-by-type, requests/approvals, HR yearly allowance), salary structures, payroll runs with settings and approvals, and payslips with a print view. Server state uses TanStack Query, forms use React Hook Form + Zod, and every response is validated. How it works: [docs/how-it-works.md](docs/how-it-works.md). Past phase guides: [docs/history/](docs/history/); scope log: [docs/history.md](docs/history.md).

## Local setup

Use Node **24.14.1**, npm **11.11.0** and the .NET SDK used by the sibling backend repository. Dependencies are pinned exactly in package.json and package-lock.json. The existing API User Secrets contain the development certificate path/password. Start directly from this repository; no environment-loader script is required:

```powershell
npm ci
npm run dev
```

Open **https://localhost:5173**. Run the independent API at **https://localhost:7080** and its email delivery worker in separate terminals using ordinary dotnet run or Visual Studio Development launch profiles. The browser never receives email-provider credentials. See the backend README for User Secrets setup and operator provisioning.

Vite proxies `/api` and `/health` to the HTTPS API, preserving the browser Origin. Its local Node configuration invokes `dotnet user-secrets list` for the sibling HRMS.Api project, retaining only Kestrel:Certificates:Default:Path and Password for HTTPS setup. CLI output/errors are never logged or sent to the browser. The existing public devcert.pem alongside the PFX validates the upstream API certificate; TLS validation stays enabled. No certificate password is placed in VITE_ variables or bundled client code. Optional HRMS_DEV_CERT_PATH / HRMS_DEV_CERT_PASSWORD / HRMS_DEV_CERT_CA_PATH and API_PROXY_TARGET environment overrides remain available, but the startup script is unnecessary. Production builds and mock-only tests do not read User Secrets. General frontend hosting does not require this development-only certificate lookup.

## Structure and decisions

- `src/app/providers` creates the QueryClient once per application instance and mounts the render error boundary.
- `src/app/router` owns `/login`, protected `/app` and `/sessions`, permission-aware `/app/access`, `/foundation` and the safe not-found page.
- `src/features/auth` owns validated auth contracts, email/code forms, session restoration, account/session UI and identity/activity events.
- `src/features/foundation` owns the status contract, query and status UI.
- `src/services/api-client.ts` sends credentials and in-memory CSRF tokens, uses bounded requests/cancellation, and returns safe status-based errors rather than raw server diagnostics. Unsafe auth requests require CSRF, including OTP request/verify, refresh and logout.
- `src/components/shared` and `src/styles` hold cross-cutting presentation.
- `tests` configures MSW and Playwright; feature-specific behavior tests stay beside their code.

The status contract is `GET /api/v1/system/status` → `{ "name": "SparklingGlam HRMS API", "phase": 8, "authentication": "email-otp" }`. This is the highest implemented milestone, not a claim that Phase 5/7 is delivered. A successful response proves API reachability only. SQL Server setup and `/health/ready` checks are documented in the independent backend repository. The client validates network contracts rather than casting unchecked data.

Only dependencies consumed by implemented features are installed. TanStack Table, Recharts and SignalR remain for their consuming slices. React Compiler and experimental features are not enabled. No additional global state library or fake signed-in user is used. The test environment uses compatible jsdom 29.1.1 and keeps engine checks enabled.

## Session security and behavior

Access/refresh tokens remain in secure HTTP-only cookies and never enter localStorage, sessionStorage, query data or BroadcastChannel. CSRF request tokens are memory-only and are fetched again when identity changes or access expiry changes the antiforgery context. Current-device logout fetches fresh CSRF even when the access token has expired; it does not rotate a token just to log out.

Restoration and protected requests coordinate one refresh promise per tab and a browser-wide Web Lock. After taking the lock, the tab probes `/me` again so a waiting tab can use cookies already rotated by another tab. One API retry is allowed; an ambiguous refresh failure is never retried. A non-secret one-character `hrms.refresh-state` localStorage marker records pending/blocked rotation before the request and is cleared only after confirmed rotation or new OTP login. It contains no token, user identity or secret and prevents a queued/reloaded tab from replaying after a crash or lost response. Browsers without the required lock/storage support fail closed to reauthentication.

BroadcastChannel carries only signed-in/signed-out/refreshed markers. Identity changes clear private query results while preserving the active identity query's observers, preventing a cold restore from hanging. UI permission checks control navigation only; the backend authorizes every protected operation. Email OTP is not a stronger factor; privileged operations requiring stronger assurance remain unavailable until an approved method is implemented.

Authenticated, trusted pointer/keyboard activity sends a bounded activity signal at most once per minute. Session restoration, query polling and token refresh do not keep an idle session alive.

## Verification

```powershell
npm run typecheck
npm run lint
npm run test -- --run
npm run build
npx playwright install chromium
npm run test:e2e
```

Vitest/React Testing Library/MSW cover forms/paste/leading zeroes, generic errors, resend cooldown, protected routes, session revocation/cache clearing, CSRF identity changes and refresh races/failures. Playwright exercises sign-in/session navigation, mobile/keyboard behavior and the foundation against mocked responses. Its explicit `--mode testing` dev server uses HTTP only for those mocks; it is not the real authentication configuration. These mocks do **not** prove real SQL, SMTP, JWT cookies or CSRF enforcement. Real verification must use the HTTPS frontend/API and configured worker/provider.

Manual checks: open `/app` anonymously and verify redirection to sign-in; request a code for a provisioned email and verify its delivery; paste a code beginning with zero; check the cooldown/change-email/invalid-code paths; inspect secure HTTP-only cookies; reload to restore the session; use two tabs; end another session and sign out of all devices. Confirm private routes are unavailable afterward and no token appears in web storage. Test mobile width, keyboard focus and unknown routes. Actual executed results are recorded in the workspace Phase 3 report.

## Independent Git workflow

This remains an independent local Git repository. See `AGENTS.md` and `CLAUDE.md` for current rules; retired agent skills are kept in `docs/history/agent-skills/`.

## References

The foundation follows official [Vite setup](https://vite.dev/guide/), [Tailwind Vite integration](https://tailwindcss.com/docs/installation/using-vite), [React Router declarative installation](https://reactrouter.com/start/declarative/installation), [TanStack Query quick start](https://tanstack.com/query/latest/docs/framework/react/quick-start), [Vitest setup](https://vitest.dev/guide/) and [MSW Node integration](https://mswjs.io/guides/integrations/node). Exact registry releases and Node/peer compatibility are checked during installation and recorded in the lockfile.

Forms/session coordination follow [React Hook Form](https://react-hook-form.com/get-started), [Zod](https://zod.dev/api), [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) and [Vite HTTPS options](https://vite.dev/config/server-options#server-https). Context7 was unavailable; official sources and installed types supplied current API evidence.
