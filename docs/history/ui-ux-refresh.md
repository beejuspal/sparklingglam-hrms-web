# Workspace UI refresh — 28 November 2026

The user requested a professional, friendly experience across login and the application pages. A subsequent request added automatic seven-day attendance history.

## What changed and why

- A consistent teal/slate palette, typography, spacing, cards, buttons, focus states and readable form controls replace the previous minimal presentation. The existing fonts and Lucide icons are reused; no dependency or external asset was added.
- Login has a two-column desktop layout and a focused mobile card. Email/code labels, validation, paste support, resend countdown and generic account-eligibility wording remain intact.
- The authenticated workspace has a permission-aware desktop sidebar, breadcrumbs, profile information and a collapsible mobile navigation. Escape closes mobile navigation and returns focus to its toggle; choosing a destination moves focus into the main content.
- Account home provides real permission-based shortcuts and account/security information. No invented metrics, attendance totals or authenticated users are introduced.
- Employees, organization, attendance, corrections, request details and account/security pages share page headings, clearer actions, status badges, empty states and consistent cards. Employee forms group personal, employment and emergency-contact fields. Validation errors are linked to the relevant controls. Tables can scroll within their containers, and the employee result region is keyboard-focusable. Photo selection and error pages receive matching styling.
- The API now selects the most recent seven organization-local calendar dates when both history bounds are omitted. Response from/to values prefill the frontend filters and history loads immediately, for both own and authorized employee history. Custom ranges remain available. Missing dates do not become synthetic attendance or absences. The additive frontend metadata schema also accepts older explicit-range responses.

Authentication, CSRF, permissions, employee provisioning, approval effects, office-hour gates and request idempotency retain their existing behavior. No SQL migration, credential change, commit, push or deployment was performed. The history default is the only backend behavior changed in this update.

## Verification actually executed

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm run test -- --run` | Latest run: **57 passed across 9 files**. Two new cases verify automatic personal/employee history and server-selected dates crossing a year boundary. |
| `npm run build` | Passed after the history update; main JavaScript 468.27 KB / 144.73 KB gzip, CSS 34.01 KB / 8.26 KB gzip. |
| `npm run test:e2e` | **19 Chromium tests passed** for the UI refresh, including new mobile disclosure/focus and desktop/mobile organization/form cases. Browser mocks do not prove SMTP or SQL. Later skip-link clipping and automatic-history edits were not rerun in Chromium after the optional browser recheck was declined; no new browser pass is claimed for those final edits. |
| Screenshot review | Desktop login/account/employee profile and mobile login/employee form/correction comparison were inspected. Existing viewport overflow assertions passed in the browser run. |
| `dotnet build HRMS.slnx --no-restore -m:1 /nodeReuse:false` | Passed, all eight projects; zero warnings/errors after briefly stopping the executable that blocked the initial build. API restarted afterward. |
| Focused `dotnet test tests/HRMS.IntegrationTests --no-build --filter FullyQualifiedName~BasicAttendanceTests -m:1 /nodeReuse:false` | **11 passed, 0 failed, 0 skipped**, using only SparklingGlamHrms_Tests. Includes seven-day inclusion/exclusion, own/employee routes, custom ranges and invalid partial range. |
| Development HTTPS checks during UI delivery | Login returned HTTP 200 and API proxy readiness HTTP 200 Healthy. These preceded the subsequent history backend restart. |

Initial component tests found ambiguous labels when field wrappers were also assigned input labels. That wrapper labeling was removed, individual input error associations were added, all 24 affected focused tests passed, and the full frontend suite subsequently passed. An initial backend rebuild encountered the running API executable lock; stopping the verified project API allowed a clean build and successful SQL checks.

Context7 tools were unavailable. Navigation/disclosure behavior was checked against the official [React Router NavLink documentation](https://reactrouter.com/api/components/NavLink) and [W3C disclosure pattern](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/).

## Manual review

1. Refresh https://localhost:5173/login. Review email entry, keyboard focus, code verification, changing email and resend countdown with your existing registered account.
2. Sign in and inspect the account shortcuts, role-based sidebar, employee directory/profile, organization tabs and request inbox. On a phone-sized window, open navigation, use a destination and verify it closes cleanly.
3. Open Add employee and submit empty fields to review validation. Inspect the grouped fields and optional emergency contact without creating a synthetic employee.
4. Open Attendance or an authorized employee's history. The date controls should already contain today and six days earlier in Nepal time, and existing records should appear without pressing Load history. Change the dates and load a custom range.
5. Verify the 09:00/17:00 attendance gates, early-checkout approval and correction decisions still follow the approved workflow. Inspect tables on a narrow screen and use keyboard focus to scroll the comparison.

The separate OTP email worker was found stopped during follow-up diagnostics and was restarted. Queued messages had zero send attempts before restart. The later delivery-status query was declined, so live delivery is not confirmed in this report. Keep the worker running separately from the API; restarting only the API does not send queued mail.


## Employee identity follow-up

Added a Viewing attendance for card above Session history with the selected employee’s name, code, work email and status. The API includes the minimal identity in the authorized history response, including empty ranges, instead of requiring unrelated employee-profile permissions or using the signed-in viewer’s identity. No migration or new dependency was needed. Final checks: 59 frontend tests, 3 attendance browser tests and 11 attendance SQL tests passed; typecheck, lint and both builds passed. Mobile identity-card screenshot inspected separately. Refresh the employee attendance page and verify the card identifies the selected employee, including when filters return no records.

Personal-attendance simplification: the identity card and missing-identity message are now hidden when viewing the signed-in employee's own attendance, including a direct route to their own employee ID. Authorized reviewers still see the card for other employees. All 11 focused attendance component tests passed, including both self-view routes and other-employee populated/empty histories. This is a frontend presentation change; backend permissions and response contracts remain unchanged.
