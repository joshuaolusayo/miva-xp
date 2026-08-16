# Examination & CBT Centre Management Platform
## Comprehensive Feature Specification

**Technology Stack**
* Backend: NestJS
* Frontend — Student Exam Portal: Next.js
* Frontend — Examination Management Portal: Next.js
* Database: PostgreSQL
* ORM: Prisma
* Real-time communication: WebSockets / Socket.IO
* Authentication: JWT-based authentication with secure refresh/session strategy
* File processing: CSV parser/validation service
* Maps: Geocoding + map provider integration
* Caching / ephemeral state: Redis
* Background processing: BullMQ + Redis, where required
* Object/file storage: S3-compatible storage where required
* Email/SMS/notification provider: configurable
* Deployment: containerised services or equivalent cloud deployment

---
# 1. Feature Overview
The platform introduces a centralised examination operations system for managing:
1. CBT centre onboarding and management.
2. CBT centre capacity and device monitoring.
3. Examination creation and scheduling.
4. Assignment of examinations to centres.
5. Real-time examination centre/device monitoring.
6. Student examination attendance.
7. Student examination sessions.
8. Examination lifecycle management.
9. Examination reporting and exports.
10. Administrative audit and operational monitoring.

The system will consist of two primary user-facing applications:

### Application A — Student Exam Portal
A focused examination-taking application where students:
* Select whether they are writing remotely or from a CBT centre.
* Authenticate a CBT centre when applicable.
* Select an available examination.
* Authenticate themselves.
* Take the examination.
* Submit the examination.
* Have their examination attendance/session automatically recorded.

### Application B — Examination Management Portal
An administrative platform where authorised platform users can:
* Onboard CBT centres.
* Manage centre information.
* Manage centre capacity.
* View centres on a map.
* Create and manage examinations.
* Upload examination questions.
* Assign examinations to centres.
* Monitor connected CBT devices in real time.
* Monitor students currently taking examinations.
* View attendance.
* View examination statistics.
* Export reports.
* Manage users and permissions.
* Review audit logs.
* Monitor incidents and abnormal activity.

Both applications communicate with the same central backend/API.

---
# 2. Primary Objectives
The system must eliminate the current dependence on manual CBT attendance spreadsheets and uncontrolled centre selection.

The platform must provide a reliable source of truth for:
* Which centres are authorised to conduct an examination.
* Which devices are currently connected at each centre.
* How many devices are actually available.
* Which students wrote an examination.
* Where each student wrote the examination.
* When each student started.
* When each student submitted or timed out.
* Which examination was taken.
* Which centre conducted the examination.
* How many unique students wrote at each centre.
* How many unique students wrote each examination.
* Centre capacity versus actual connected capacity.

---
# 3. Core Concepts
The following concepts must be clearly separated in the system.

## 3.1 Centre
A physical CBT location authorised by the organisation.

## 3.2 Device
A physical computer/laptop being used to access the examination system.

## 3.3 Device Session
A period during which a device is connected and authenticated to a CBT centre.

## 3.4 Examination
A defined examination containing questions, configuration, timing, and availability rules.

## 3.5 Examination-Centre Assignment
The relationship defining whether an examination can be taken from a particular centre.

## 3.6 Examination Session
A student's individual attempt at an examination.

## 3.7 Attendance
The operational record of the student's participation in an examination.
Attendance should be derived from the examination session rather than maintained as an independent spreadsheet-like process.

---
# 4. User Roles

## 4.1 Platform Super Admin
Full system access.
Capabilities:
* Manage platform administrators.
* Create/update/suspend CBT centres.
* Manage examinations.
* Upload questions.
* Assign examinations to centres.
* Monitor all centres.
* Monitor all devices.
* Monitor all examination sessions.
* View reports.
* Export reports.
* View audit logs.
* Configure system settings.

## 4.2 Platform Admin
Operational administrative access.
Capabilities should be configurable through permissions.
Typical permissions:
* Centre management.
* Examination management.
* Attendance management.
* Reporting.
* Monitoring.

## 4.3 Centre Admin
Restricted to their own CBT centre.
Can:
* View centre information.
* View declared capacity.
* View currently connected devices.
* View active examination sessions at their centre.
* View centre attendance.
* View centre reports where permitted.

Centre admins must not be able to:
* Alter examination attendance.
* Change examination start/end times.
* Assign examinations to themselves.
* Modify historical sessions.
* Delete audit records.
* Manipulate device counts.

## 4.4 Student
Can:
* Access examinations.
* Select remote/CBT centre mode.
* Authenticate their centre when required.
* Authenticate themselves.
* Start an examination.
* Take an examination.
* Submit an examination.
* View permitted examination results where supported.

---
# 5. CBT Centre Management

## 5.1 Create Centre
Platform admins must be able to create a CBT centre.

Required fields:
* Centre name.
* Centre ID.
* Organisation/company name.
* State.
* City.
* Full address.
* Contact person's name.
* Contact phone.
* Contact email.
* Declared device capacity.
* Maximum concurrent device capacity.
* Latitude.
* Longitude.
* Status.

The system should automatically generate a unique Centre ID.

Example: `CBT-LAG-00027`

Centre IDs must be globally unique.

---
# 6. Centre Location
The system must support location management.

When an address is entered:
1. The system should geocode the address.
2. Latitude and longitude should be stored.
3. The location should be displayed on a map.
4. The administrator should be able to adjust the pin manually if necessary.
5. The final coordinates should be stored as the centre's official location.

The centre profile should show: State, City, Address, Latitude, Longitude, Map location.

The map integration should be abstracted behind a service so that the underlying provider can be changed later.

---
# 7. Centre Capacity
Each centre must have:

### Declared Capacity
The number of devices the centre claims it can provide. Example: `100`

### Maximum Concurrent Capacity
The maximum number of devices the platform permits to connect simultaneously. Example: `100`

### Current Online Devices
Number of devices currently connected. Example: `73`

### Devices Currently in Examination
Number of connected devices currently being used by students. Example: `61`

### Available Devices
Calculated as: `Online Devices - Devices Currently in Examination`. Example: `73 - 61 = 12`

The dashboard should distinguish clearly between: declared capacity, online devices, devices currently being used, available devices.

---
# 8. Centre Status
Centre statuses: Pending, Active, Suspended, Inactive.

A suspended or inactive centre must not be able to authenticate devices for examinations.

---
# 9. Centre Authentication
Each centre receives a Centre ID and an initial temporary password.

```text
Centre ID: CBT-LAG-00027
Temporary Password: ********
```

The initial password must be temporary. On first successful authentication, the centre administrator should be required to change it.
Passwords must be securely hashed. The system must never store plaintext passwords.

---
# 10. Centre Credentials Security
The system should support: password change, password reset, account lockout/rate limiting, login attempt monitoring, session revocation, centre suspension, credential rotation.

Repeated failed authentication attempts should trigger rate limiting.

---
# 11. Examination Management
Platform admins must be able to create examinations.

Examination fields: name, code, description, instructions, examination date, scheduled start time, scheduled end time, duration, number of questions, maximum score, pass mark, question configuration, status, availability mode.

---
# 12. Examination Status
An examination should support: Draft, Scheduled, Live, Paused, Closed, Archived.

### Draft — being configured.
### Scheduled — ready for future execution.
### Live — students are permitted to start.
### Paused — temporarily prevented from starting or continuing, depending on configuration.
### Closed — no further participation is permitted.
### Archived — historical examination.

---
# 13. Examination Scheduling
An examination must have an explicit schedule.

The system must determine whether an examination is available based on: examination status, current date, current time, centre assignment, centre status, student eligibility.

The student portal must not rely on frontend time calculations as the source of truth. The backend must determine whether an examination is currently available.

---
# 14. Examination Centre Availability
An examination can be configured as:

### Option A — All Active Centres
The examination is available at all eligible active centres.

### Option B — Selected Centres
The administrator selects specific centres. Example: CBT-LAG-00001, CBT-LAG-00007, CBT-ILR-00003, CBT-ABJ-00004.

The system should create explicit examination-centre assignments.

---
# 15. Examination-Centre Capacity
The system should optionally support an examination-specific centre capacity.

Example: Centre capacity `100`, Examination capacity `80`. The examination can therefore use only 80 devices at that centre. This should be configurable.

---
# 16. Question Upload
The examination management portal must support CSV question upload. The upload process must not immediately publish the questions.

Workflow: select examination, upload CSV, parse CSV, validate structure, validate every question, display validation results, allow administrator to correct/re-upload, import only after successful validation, store imported questions, associate questions with examination.

---
# 17. CSV Validation
The system must validate: required columns, question text, question type, options, correct answer, marks, question ordering, duplicate question identifiers, invalid answer references, missing values, unsupported question types.

The system must report errors by row.

```text
Row 17:
Correct answer "E" does not match any available option.
```

The system must not partially import an invalid upload unless partial imports are explicitly supported later.

---
# 18. Question Versioning
Once an examination becomes live, its question set should be immutable. If questions must be changed: create a new version. Do not silently modify the active examination. This is important for examination integrity and auditing.

---
# 19. Student Exam Portal — Entry Flow
The student opens the examination portal. The first step is:

### Where are you writing this examination?
Options: **Remote / Personal Laptop** or **CBT Centre**

---
# 20. Remote Examination Flow
If the student chooses Remote / Personal Laptop, they do not provide Centre ID or Centre password.

The system records `location_type = REMOTE`. The student can proceed to examination authentication.

---
# 21. CBT Centre Flow
If the student chooses CBT Centre, they must enter Centre ID and Centre password.

The backend validates:
1. Centre exists.
2. Centre is active.
3. Credentials are valid.
4. Centre is authorised for the selected examination.
5. Centre has available capacity.
6. Current examination schedule permits participation.

Only after successful validation can the device proceed.

---
# 22. Device Registration
When a CBT device successfully authenticates, the backend creates a device session containing: device session ID, centre ID, device identifier, browser information, operating system, IP address, connected timestamp, last heartbeat timestamp, disconnected timestamp, status.

---
# 23. Device Identity
The system should generate a persistent device identifier using a privacy-conscious browser/device identification strategy. The system should avoid relying exclusively on IP address because multiple devices can share one public IP, and should avoid treating the IP address as a permanent identity.

---
# 24. Device Heartbeat
Connected CBT devices must send periodic heartbeat messages. The server updates `last_seen_at`.

If heartbeat communication stops beyond the configured timeout, the device session becomes `OFFLINE`. The dashboard must automatically update.

---
# 25. Real-Time Device Monitoring
WebSockets / Socket.IO should be used. The management portal should receive events such as: device connected, device disconnected, device heartbeat, device entered examination, device exited examination, centre capacity changed, student started examination, student submitted examination, student timed out, examination status changed.

No manual page refresh should be required.

---
# 26. Device Connection Limit
A centre cannot exceed its configured maximum concurrent devices. The backend must reject the connection or prevent examination access when at capacity, and should record the rejected attempt.

---
# 27. Device Status
Possible statuses: Connecting, Online, In Examination, Idle, Offline, Blocked.

---
# 28. Examination Selection
After centre/device validation, the student should see only examinations that are currently available to that student/device. The backend should determine available examinations. The frontend must not expose hidden or unavailable examinations merely because they exist in the API response.

---
# 29. Student Authentication
After selecting an examination, the student enters Student/Matriculation number and Student password.

The backend validates: student exists, student is eligible, student has not already completed the examination, student is allowed to take the examination, examination is currently live, student's centre is authorised if applicable, student has not exceeded attempt limits.

---
# 30. Duplicate Attempt Prevention
The backend must prevent a student from starting multiple concurrent examination sessions unless multiple sessions are explicitly permitted. Administrators may have an override mechanism where necessary.

---
# 31. Examination Session Creation
When the student successfully starts an examination, the backend creates an `ExamSession` with: session ID, student ID, examination ID, centre ID if CBT, device session ID if CBT, location type, started at, expected end time, status.

---
# 32. Attendance Recording
Starting an examination automatically records attendance, including student, student ID, examination, centre, state, city, centre address, device, start time, end time, session status.

For remote examinations: centre fields should be null, location type should be `REMOTE`.

---
# 33. Examination Timer
The examination timer must be server-authoritative. The client must not determine the actual examination expiry time. When the session starts, the backend calculates `session_end_time`. The frontend displays the remaining time based on the server-provided end timestamp.

---
# 34. Automatic Expiry
When the examination reaches its end time: the student can no longer submit new answers, the session is automatically submitted/finalised, `ended_at` is recorded, status becomes `TIME_EXPIRED`, device state is updated, management dashboard receives a real-time event.

The system should not depend exclusively on the browser remaining open for this process.

---
# 35. Student Submission
When a student clicks Submit: validate session, save final answers, calculate/finalise submission state, record `ended_at`, mark session as `SUBMITTED`, release the device from examination occupancy, notify management portal in real time.

---
# 36. Unexpected Disconnection
If a student's browser disconnects, the system should not immediately assume the examination is abandoned. The session should temporarily remain active. A reconnection grace period should be configurable.

On reconnection: verify session, verify student, verify device, restore examination state, continue from the server-controlled session.

If the grace period expires: the session may become `ABANDONED` or another configured state.

---
# 37. Centre Device Reconnection
If a device loses internet connectivity but reconnects, the system should attempt to restore the device session. The backend should distinguish: temporary network interruption, intentional logout, browser closure, session expiration, centre suspension.

---
# 38. Live Centre Dashboard
The management portal must provide a real-time centre monitoring dashboard, e.g. Declared Capacity 100, Online Devices 73, In Examination 61, Available 12. The numbers update automatically.

---
# 39. Centre Monitoring List
Administrators should be able to see a table of Centre, State, Capacity, Online, In Exam, Available, Status.

---
# 40. Live Examination Dashboard
For each live examination: registered students, students started, students currently writing, students completed, students timed out, students disconnected, students absent, active centres, online devices, devices in use. All values should update in real time.

---
# 41. Student Live Monitoring
Administrators should be able to view currently active examination sessions with fields: student name, student ID, examination, centre, device, start time, expected end time, current status.

---
# 42. Centre Drill-Down
Clicking a centre should show: Centre Information (name, ID, location, contact, capacity), Live Device Information (device, status, connected time, current student, examination), Live Student Information (student, examination, started, status), Attendance (total students, started, completed, in progress, absent).

---
# 43. Examination Attendance Dashboard
For each examination: Registered, Started, Completed, In Progress, Absent.

The administrator must be able to filter by: centre, state, city, examination, date, student, status, time range.

---
# 44. Unique Student Reporting
The system must be able to calculate unique students by examination, centre, state, date. The answer must be based on unique student IDs, not number of attendance records.

---
# 45. Student Examination History
Administrators should be able to search for a student and see: examination history, centre, start time, end time, duration, status, score where available.

---
# 46. Reports
The system should provide: Centre Attendance Report, Examination Summary Report, Centre Utilisation Report (see full field lists in the spec source).

---
# 47. Export
Reports should support CSV and XLSX. Large exports should be generated asynchronously ("Export requested." → "Export ready.").

---
# 48. Map Dashboard
The management portal should include a map showing all active centres with markers showing name, ID, location, capacity, online devices, students writing, status. Clicking a marker opens the centre summary.

---
# 49. Notifications
The platform should support operational notifications (centre online/offline, capacity reached, device disconnected, mass disconnection, exam started/ended, student started/submitted, incident occurred). In-app initially; email/SMS/push can be added later.

---
# 50. Alerts
Configurable operational alerts: Capacity Alert, Low Availability, Unexpected Device Count, Mass Disconnection, Examination Incident.

---
# 51. Audit Logging
Every important administrative operation must be audited (centre/exam/question/session lifecycle events, report/export generation). Audit records: actor, action, entity type, entity ID, timestamp, IP address where appropriate, previous value, new value. Audit logs should be immutable to normal administrators.

---
# 52. Security
Secure authentication, password hashing, JWT/session security, RBAC, permission-based authorisation, rate limiting, login attempt protection, API validation, input sanitisation, CSRF protection where applicable, secure HTTP headers, WebSocket authentication, session expiry, session revocation, audit logging.

---
# 53. API Security
Every management API must validate authenticated user, user role, user permission, entity ownership/scope. A Centre Admin must never be able to access another centre's data by changing a Centre ID in the request. All access must be enforced server-side.

---
# 54. WebSocket Security
WebSocket connections must be authenticated. A device must not be able to subscribe to another centre's monitoring channel. A Centre Admin must not be able to subscribe to platform-wide monitoring channels. Rooms/channels should be scoped, e.g. `centre:{centreId}`, `exam:{examId}`, `admin:monitoring`.

---
# 55. Database Model
See `backend/prisma/schema.prisma` for the implemented schema (User, Centre, CentreUser, Device, DeviceSession, Exam, ExamCentre, ExamQuestion, Student, ExamSession, ExamAnswer, AuditLog, RefreshToken).

---
# 56. Important Database Constraints
Uniqueness (Centre ID, Examination code, Student identifier, Device identifier), one active examination session per student/examination where required, one active device session per device where required. Indexes on Centre ID, Examination ID, Student ID, Centre+Examination, Student+Examination, Device+Centre, session status, start/end timestamps.

---
# 57. Data Retention
Retention policy (examination sessions, attendance, device sessions, audit logs, questions, export files, telemetry) should be configurable. Historical examination data should not be deleted simply because the examination is closed.

---
# 58. Backend Architecture
Suggested NestJS modules: AuthModule, UsersModule, StudentsModule, CentresModule, CentreUsersModule, DevicesModule, DeviceSessionsModule, ExamsModule, ExamQuestionsModule, ExamCentresModule, ExamSessionsModule, AnswersModule, AttendanceModule, ReportsModule, ExportsModule, NotificationsModule, AuditLogsModule, MapsModule, WebSocketModule, HealthModule.

---
# 59. Real-Time Architecture
Socket.IO/WebSockets for device connections, heartbeats, status changes, live counts, session changes, capacity changes, exam state changes. Redis for Socket.IO scaling, distributed session state, pub/sub, locks, rate limiting, background jobs.

---
# 60. Background Jobs
BullMQ (or equivalent) for large report generation, CSV processing, XLSX generation, email notifications, scheduled examination transitions, stale device session cleanup, heartbeat reconciliation.

---
# 61. API Groups
See `backend/src/modules/*/*.controller.ts` for the implemented routes. Grouped as: Authentication, Centres, Centre Devices, Exams, Exam Centres, Questions, Student Examination.

---
# 62. WebSocket Events
Device: `device.connected`, `device.heartbeat`, `device.disconnected`, `device.status_changed`. Examination: `exam.started`, `exam.paused`, `exam.closed`. Student: `student.exam_started`, `student.exam_submitted`, `student.exam_expired`, `student.exam_disconnected`, `student.exam_reconnected`. Monitoring: `centre.stats_updated`, `exam.stats_updated`, `monitoring.alert`.

---
# 63. Student Portal Architecture
Minimal UI, fast loading, reliable session persistence, responsiveness, examination security, timer accuracy, automatic recovery from network interruption. Screens: Location Selection, Centre Authentication, Examination Selection, Student Authentication, Examination Instructions, Examination, Submission Confirmation, Completion, Error/Recovery.

---
# 64. Management Portal Architecture
Sections: Dashboard, Centres, Examinations, Attendance, Reports, Administration (Users, Roles, Permissions, Audit logs, System settings).

---
# 65-67. Dashboard / Centre / Examination Metrics
See spec source for the full metric lists surfaced on each dashboard.

---
# 68. Operational Edge Cases
No available device, centre suspended mid-exam, device disconnect, browser refresh, multiple tabs, browser close, shared credentials, exam ends while writing, backend restart, WebSocket disconnect — all must be handled explicitly (see spec source for the policy on each).

---
# 69. Critical Architectural Rule
**WebSockets must never be the source of truth for attendance or examination state.** The database is the source of truth. WebSockets communicate state changes in real time. If the WebSocket fails, the examination still works.

---
# 70. Transactional Integrity
Starting an examination must be transactional: eligibility check, centre eligibility check, capacity check, duplicate session check, exam session creation, device status update — protected against race conditions.

---
# 71. Concurrency Control
Centre capacity checks must support concurrent requests using PostgreSQL transactions/locking or another appropriate concurrency strategy.

---
# 72. Examination Integrity
Once live: questions, duration, and centre assignments cannot be silently changed; student sessions cannot be silently deleted; attendance records cannot be edited by normal administrators. Any administrative override must be explicitly recorded.

---
# 73. Manual Overrides
Super Admins may force-submit an exam, extend time, reopen/terminate a session, disconnect/block a device, reassign a student, or allow resume — every override requires a reason, an authorised administrator, a timestamp, and an audit record.

---
# 74. Student Eligibility
An eligibility layer: student belongs to examination, belongs to cohort, registered for subject, has not already completed, is within the examination window. The exact source can depend on the existing student/SIS system.

---
# 75. Integration With Existing Exam System
If an existing examination engine exists, this platform should become the operational layer around it rather than rebuilding it. (For this build: greenfield — no existing engine to integrate with; see docs/FEATURES.md.)

---
# 76-78. Observability, Health Checks, Testing Requirements
See spec source for the full lists of metrics, health endpoints, and required unit/integration/E2E test coverage.

---
# 79. Performance Requirements
Designed for simultaneous examination starts at scale (e.g. 100 centres × 100 devices = 10,000 devices). Production capacity should be established through load testing.

---
# 80-83. Redis Usage, File Storage, Backups, Data Privacy
See spec source.

---
# 84-87. API Pagination, Search and Filtering, Time/Timezone Handling, Idempotency
All timestamps stored in UTC; backend authoritative for exam start/end/duration/attendance timestamps. Submission, upload processing, disconnect, and session finalisation must be idempotent.

---
# 88. Notifications Architecture
Event-driven: `ExamSessionStarted` → NotificationService → WebSocket → Admin Dashboard. Later: Email/SMS/Push.

---
# 89. Future Extensions
Multiple attempts, result publication, automated result processing, online proctoring, webcam monitoring, browser lockdown, anti-cheating detection, centre scoring/ranking/billing/contracts, biometric verification, QR-based registration, offline examination, multi-tenant/white-label.

---
# 90-91. Recommended MVP Scope / Post-MVP
See `docs/FEATURES.md` for how this build maps onto the MVP scope and phased roadmap.

---
# 92. Definition of Done
See `docs/FEATURES.md` — Definition of Done checklist tracked per phase.

---
# 93. Recommended Implementation Order
Phase 1 — Foundation. Phase 2 — Centre Management. Phase 3 — Device Management. Phase 4 — Examination Management. Phase 5 — Student Exam Flow. Phase 6 — Attendance & Monitoring. Phase 7 — Reports. Phase 8 — Hardening.
Tracked in detail in `docs/FEATURES.md`.

---
# 94. High-Level Success Criteria
The platform should let an administrator answer, at any point during an examination, which centres are operational, how many computers are online, who is writing and where, when they started/finished, unique student counts per centre/examination, and which centres are under/over capacity — and afterwards produce a complete, auditable record without a manual attendance spreadsheet.

---
# 95. Core Product Principle
**The examination management platform controls the examination environment; the student portal executes the examination.** The backend and management platform own every decision about availability, authorisation, and timing — the Student Exam Portal stays deliberately simple.

---
# 96. Student Centre Selection, Reassignment & Sign-In Clearance (Addendum)
Captured after the sections above were written — extends sections 21 (CBT Centre Flow), 28 (Examination Selection), 29 (Student Authentication), 73 (Manual Overrides), and 74 (Student Eligibility) rather than replacing them. Not yet built — tracked as Phase 5 scope in `docs/FEATURES.md`.

## 96.1 Centre Selection Window
For centre-based (non-remote) participation, the platform admin must be able to open a **centre selection window**. While open, a student picks their state, then picks from the CBT centres registered in that state, as their intended writing centre. The admin sets a closing date; once it passes, the window closes automatically and the student can no longer change their own selection.

## 96.2 Sign-In Clearance
On examination day, a student is only **cleared** to sign in and write at a centre if their selected/assigned centre matches the centre they are physically authenticating at (the same check family as section 29's "student's centre is authorised if applicable"). A student attempting to sign in at any other centre must be rejected with a clear, specific reason — never silently allowed through.

## 96.3 Exception Handling (Reassignment)
A student who is not cleared at the centre they need to write at (for example, because the selection window already closed) cannot self-serve a change. Resolution is admin-mediated:
* The student may contact the Platform Admin directly — e.g. by email. This is an out-of-band process, not an in-platform ticketing/messaging feature.
* Alternatively, a CBT Centre Admin may escalate to the Platform Admin on the student's behalf.
* A Platform Admin (or Super Admin) can reassign the student's centre at any time via a manual override. This is the same class of action as the existing "reassign a student" override in section 73, and carries the same requirements: a reason, an authorised administrator, a timestamp, and an audit record.
* The moment a student's centre assignment changes, they become cleared to sign in and write at the new centre — no separate "re-clear" step.

## 96.4 Platform-Wide Bypass
The platform admin must be able to toggle a setting that, while enabled, allows **any** student to sign in and write at **any** centre regardless of their selected/assigned centre — effectively suspending the clearance check in 96.2. When this setting is off (the default), the manual reassignment path in 96.3 is the only way to resolve a centre mismatch.

## 96.5 Open Design Questions for Implementation
* Whether the centre-selection window and the bypass toggle are properties of the platform as a whole, or of each individual examination (leaning towards per-examination, consistent with how centre availability in section 14 already works per-exam).
* Whether a student's centre selection is tied to one examination, or persists as a general profile-level "home centre" reused across examinations.
* Data model: most likely a new selection record (e.g. `centreId` + `selectedAt`/`lockedAt`, scoped to student × examination or to the student profile) — to be finalised alongside the rest of `StudentsModule` in Phase 5, not assumed here.
