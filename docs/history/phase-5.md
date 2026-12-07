# Phase 5 — Work schedules and calendar

Open **Work schedules** as HR/SuperAdmin to configure effective shifts, workweek, employee assignments, holidays, special days and year periods. New forms accept Bikram Sambat dates and show their server-validated AD equivalent. Date edits clear canonical values until conversion succeeds; invalid or stale conversion responses cannot submit a previous date.

Open **Work calendar** for the current BS month. Authorized reviewers can choose a team/all employee using their existing scope; the calendar identifies the viewed employee. Own calendars hide the extra identity card. Optional choices require an explicit Leave period and an applicable shift quota. Conflicts and unconfigured days remain visible, without inventing a weekend or year boundary.

The existing attendance page displays an assigned shift when configured and retains office hours for unassigned employees. Early-checkout reason/approval, no repeat same-date check-in and removed break actions are preserved. Existing non-scheduling forms retain their AD fields.

See [implementation](../../../docs/history/phase-5/implementation-notes.md) and [verification/manual checklist](../../../docs/history/phase-5/verification.md). Sign in again after the permission migration. Keep the API and OTP worker running. Phase 7 and later phases remain behind manual verification gates.
