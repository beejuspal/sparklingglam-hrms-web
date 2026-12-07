# Phase 4 UI guide

Sign in at https://localhost:5173/login using your administrator-provisioned mailbox. The initial administrator remains beejus.pal@gmail.com; Gmail sender credentials remain backend User Secrets. After the Phase 4 permission migration, sign in again because affected sessions are revoked.

Open **Organization records** (`/app/organization`) to create departments, designations and locations. Switch record types using the labeled tabs. Edit records or clear Active to deactivate while retaining history.

Open **Employees** (`/app/employees`) to search by name, code or work email, filter status/department, choose an authorized scope and paginate. The backend enforces every scope independently of the UI. Employees see their own record; managers can see their current direct reports; explicit HR readers can choose all. No salary or payroll data is included.

Use **Add employee** to provision a linked Employee account. Enter actual work mailboxes rather than fictitious development records; creation does not send an invitation. That employee can request a normal sign-in OTP once active and within joining/leaving dates. Creating an employee does not grant Manager, HR or Finance. An existing account mailbox cannot be taken over by creating another employee.

Open a profile to edit contacts/status, set an optional emergency contact, upload/remove a private PNG photo, or add employment/reporting/approver history. Date intervals include their start and exclude their end; the employee's last working day is inclusive. A successor closes an older ongoing assignment. A stale edit returns a conflict: use **Reload record**, review the latest data and re-enter the intended change. Every saved profile edit ends that employee's existing sign-in sessions; they must sign in again. Deactivation also invalidates pending codes.

Manager role provisioning is an explicit local operator command described in the backend Phase 4 guide. Reporting to someone does not itself grant them a role. Approver candidates must already hold the relevant approval permission. If no candidate appears, provision an eligible manager through that operator process. Actual request approval is implemented in later workflow phases.

Photographs accept static non-interlaced 8-bit PNG up to 256 KiB and 2048×2048; export to RGB/RGBA PNG when a file uses an unsupported indexed/animated/interlaced/16-bit format. The API validates and normalizes the image. Preview bytes remain in memory; blob URLs are revoked when the record/identity changes or the component unmounts. Team-directory readers do not receive phone, emergency contact or photograph data.

Use keyboard Tab/Shift+Tab and Enter throughout forms, navigation and pagination. Loading, empty, error and conflict states are announced semantically. Automated mock-network browser/component tests do not prove real SMTP delivery or replace manual checks against the local SQL-backed API.
