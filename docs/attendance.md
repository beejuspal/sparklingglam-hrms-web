# Basic attendance and corrections

The user selected basic attendance first, then corrections/approvals, and reverted Phase 5. Date fields retain Gregorian AD dates. Workweek/shift/holiday rules and BS conversion are deferred. Records are Unclassified; raw attendance durations are not paid time or overtime.

## Run and sign in

Use ordinary `dotnet run --project src/HRMS.Api`, `dotnet run --project src/HRMS.Worker` in separate backend terminals and `npm run dev` here. API/worker load shared Development User Secrets; Vite obtains only development certificate settings in its local Node configuration. No startup environment-loader script is required. Keep the worker running for OTP mail. Sign in again after permission migrations revoke older sessions.

The initial administrator can review organization-wide history and manage the correction queue. Clocking and employee requests require a linked employee profile. Administrator accounts without a profile do not clock on behalf of employees.

## Attendance

Open `/app/attendance`. Office hours are 09:00–17:00 in the organization timezone, configured in the API appsettings.json. Check in is enabled from 09:00. After check-in, Check out is enabled: at/after 17:00 it records normal checkout immediately; before 17:00 it opens a modal requiring a reason. Submitting sends the request to the assigned approver. Approval automatically closes attendance using the server-captured request submission time; no second checkout click is needed. A pending request is displayed when the modal is reopened, rather than creating another. After checkout, another check-in is blocked for that working date. Break controls have been removed. The server-provided canCheckIn flag controls check-in; open-session state enables the checkout button, and canCheckOut selects direct checkout versus the approval modal; state refreshes every 30 seconds or manually. The working date is the check-in date in the stored organization timezone, including sessions crossing midnight. A lost response offers a retry using the same request key; resolve that request before another clock action. The UI never sends a timestamp or employee identity in a clock action.

Session history loads automatically for the last seven organization-local calendar dates, including today. The API selects the range and returns from/to values to prefill the controls. This applies to personal history and authorized employee histories. Change the inclusive AD dates and select Load history for another range (at most 366 days inclusive). Only recorded attendance is shown; a date without a record is not fabricated or classified as absent. Authorized managers/HR can search employees and open `/app/attendance/employees/{id}`. The API enforces own/current-team/all scope. Session timestamps display with the record's timezone. Approval and identity changes invalidate private caches.

## Correction workflow

Open `/app/attendance-corrections` or follow a session's correction link. Pick a working date/type/session, propose explicit UTC timestamps and provide a reason. Inputs labeled UTC are interpreted as UTC and sent with Z, regardless of your browser timezone. The working date remains organization-local. Current limits are loaded from the API: initially seven calendar days for submission/revision and a maximum corrected session of 24 hours. Loading/invalid policy blocks submission; these are not frontend-only constants.

EarlyCheckOut requests need today’s open session and a reason, with no proposed timestamps. They propose a server-captured departure time for the original unchanged session. Approval applies that time atomically; a revision proposes its new submission time. Other correction types retain the existing timestamp workflow. Creation changes no attendance. Review the recorded snapshot and requested times on the detail page. The comparison table scrolls horizontally on narrow screens and can receive keyboard focus. An employee can cancel an open request or revise it after a more-information decision. Revision rechecks the original record and deadline.

An assigned eligible approver sees decision controls. Approval applies the proposal transactionally; rejection preserves the original attendance. Rejection/more-information requires remarks. Self-approval and unassigned approval are forbidden even for HR. HR with explicit management permission can review the full queue and reassign an open request to an eligible approver with an audited reason. Reassignment does not itself approve.

Stale decisions return a conflict. Reload, compare again and use the latest version. No approval success appears before the persisted response. History shows actors/actions/remarks and timestamps; business notification delivery remains Phase 7.

## Limits and review

Requests submitted within seven days may be approved later, but timestamps must still satisfy eligibility/chronology and the configured duration. An open proposal may age beyond the duration cap; MoreInformationRequired revisions still must meet the submission deadline. Close or resolve an open session before offboarding. An inactive user cannot clock or submit new requests, while a valid previously submitted historical correction can still be approved.

The API guides document the full contracts and constraints. Automated UI/browser tests use mocked transport; the workspace verification checklist covers real SQL-backed browser use. No commit/push/deployment or further phase is authorized by passing tests.


Attendance history identifies its subject with a Viewing attendance for card showing the employee’s name, employee code, work email and status. Identity is returned with the same authorized history response and is present even for an empty range. Changing employee routes uses a separate cache key, so the previous employee’s identity is not reused.

The employee identity card is hidden on personal attendance, including an explicit route to the signed-in employee’s own ID. It remains visible when an authorized reviewer opens another employee’s attendance history.
