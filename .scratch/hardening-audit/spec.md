# Specification: Portal Hardening — Authentication, Integrity, Reliability, UX, and Missing Features

**Status:** ready-for-agent

## Problem Statement

An audit of the portal found that it works for a trusted, small setting but is not safe or reliable for real graded use:

- **Anyone can act as a manager.** The server never verifies the login token. Grading, assignment/student CRUD, Quiz Bonus, CSV recap, and every Asesmen Onsite manager route are reachable without logging in; onsite manager routes accept only `?actor=<username>` with no secret. Passwords are stored in plaintext and shared across accounts.
- **Anyone can act as a student.** Students are identified by NIM alone. A classmate who knows a NIM (the roster is public) can submit for them, overwrite and reset an already validated grade, join their Percobaan with the Kode Asesmen, and read their grades on the check page.
- **Student code can compromise the server.** The Runner Go is configured in `local` mode (no sandbox) in the current environment. Even in `bwrap` mode there is no process, CPU, or disk limit, and the run endpoint and terminal WebSocket have no authentication beyond an attempt id.
- **Uploaded reports and personal data are public.** Reports are served statically with guessable names, and the full roster, all submissions, grades, and AI-indicated flags are exposed.
- **The server can crash or lose data.** Async routes have no error handling, writes rewrite whole tables without transactions (lost updates), assignment ids collide after a delete, deletes of referenced rows silently do nothing, and the documented start script points at a file that does not exist.
- **Grading can mislead.** The AI fallback invents scores from text length; report text is injectable into the prompt; PDF extraction silently depends on an undocumented Python package.
- **The exam UI is fragile.** Native `alert`/`confirm` for destructive actions, no error boundary, the run controls fall below the fold, no clear autosave/connection failure signal, and minimal accessibility.
- **Staff lack basic tools.** No account management, no audit log of grade changes, no onsite grade export, no notifications, no asynchronous grading status.

## Solution

Deliver the hardening in ordered phases, each shippable on its own and each verified at one test seam: the HTTP API.

1. **Real authentication and authorization** for managers (Admin, Dosen, Asprak): hashed passwords, server-issued sessions, role and class scope enforced on every manager route, including Asesmen Onsite. The `actor` query/body parameter is removed.
2. **Student identity**: each student proves identity with a per-student secret (PIN) for submitting reports, joining an Asesmen Onsite, running code, and viewing the check page. Public endpoints stop returning other students' data.
3. **Safe code execution**: the Runner Go refuses unsandboxed mode in production, enforces process/CPU/disk limits, and the run endpoint and terminal WebSocket require a valid Percobaan session.
4. **Protected files**: uploads are served through authorized routes with unguessable names; old files are removed on resubmission.
5. **Reliability and data integrity**: central error handling, transactional row-level writes instead of whole-table rewrites, collision-free ids, real deletes with clear rules for referenced rows, a working start script, one lockfile.
6. **Trustworthy grading**: failures of the AI service leave the draft score empty (like the Auto-grade Output rule "fail-closed") instead of fabricating a score; prompt-injection mitigation; explicit PDF extraction dependency.
7. **Exam and dashboard UX and accessibility fixes.**
8. **Missing features** staff need: account management, grade audit log, onsite export, asynchronous grading, configurable classes/prodi.

## User Stories

### Manager authentication and authorization
1. As an Asprak, I want to log in with my own password, so that nobody else can act in my name.
2. As an Admin, I want passwords stored only as salted hashes, so that a database or file leak does not reveal credentials.
3. As an Admin, I want existing plaintext accounts migrated to hashed passwords with forced first-login password change, so that the shared default password stops working.
4. As an Asprak, I want the server to issue a session on login and reject requests with a missing, expired, or invalid session, so that the API cannot be used without logging in.
5. As an Asprak, I want my session to expire after inactivity and to be revocable on logout, so that a lost laptop does not keep access.
6. As an Admin, I want repeated failed logins to be throttled per account and per IP, so that passwords cannot be brute-forced.
7. As an Asprak, I want to see only submissions, students, assignments, quiz records, and CSV rows of the classes I am assigned to, so that scope matches the RBAC rules already specified.
8. As an Asprak, I want grading, marking on-time, Quiz Bonus entry, and assignment/student changes to be rejected for classes outside my assignment, so that a mistaken or hostile client cannot cross class boundaries.
9. As a Dosen Koordinator, I want the same operations across all classes, so that I can oversee the whole practicum.
10. As an Admin, I want the recorded grader name taken from the authenticated user rather than from the request body, so that the audit trail cannot be forged.
11. As a manager of Asesmen Onsite, I want all onsite manager routes (list, create, edit, start, extend, close, review, reset, delete) to require my session instead of an `actor` parameter, so that knowing the username `admin` grants nothing.
12. As a manager, I want an Asesmen Onsite's Soal Asesmen to be unreadable by non-managers before it goes live, so that questions cannot leak early.
13. As an Admin, I want cross-origin access restricted to the portal's own origin, so that other websites cannot call the API with a user's session.
14. As an Admin, I want standard security headers (content security policy, frame protection, no-sniff, HSTS behind HTTPS), so that common browser attacks are mitigated.

### Student identity and privacy
15. As a student, I want to submit a report only after proving my identity with my PIN, so that nobody can submit or overwrite my report.
16. As a student, I want a PIN distributed to me by staff and changeable by me, so that I control access to my own record.
17. As an Asprak, I want to reset a student's PIN from the student management screen, so that a forgotten PIN does not block submission.
18. As a student, I want a resubmission to never silently erase a grade already validated by staff unless I explicitly confirm and the policy allows it, so that my validated score is protected.
19. As an Asprak, I want a validated submission to require an explicit unlock before a student can resubmit, so that grades are not reset by accident or abuse.
20. As a group leader, I want to add only students from my own class who confirm membership (or are verifiable), so that I cannot overwrite another student's work.
21. As a student, I want the check page to require my NIM and PIN, so that classmates cannot view my grades and feedback.
22. As a student, I want the check page to throttle repeated attempts, so that NIMs and PINs cannot be enumerated.
23. As a student joining an Asesmen Onsite, I want to enter Kode Asesmen, NIM, and PIN, so that a friend knowing my NIM cannot enter my Percobaan.
24. As a student, I want the Kode Asesmen join step to reveal only the assessment title and class eligibility, not the full class roster, so that other students' names and NIMs are not exposed.
25. As an Asprak, I want Kode Asesmen generated with a cryptographically secure random source and join attempts rate-limited, so that codes cannot be guessed.
26. As a student, I want my Percobaan actions (autosave, run, submit, integrity events) authorized by a per-Percobaan token issued at join, so that knowing an attempt id is not enough.
27. As a student, I want public endpoints to stop returning the full student list, all submissions, and AI-indicated flags, so that my personal data and grades are private.
28. As an Asprak, I want the student dropdown on the public submit form replaced by NIM entry with verification, so that the roster is not exposed.
29. As a student, I want the server-assigned prodi on my submission derived from my class and assignment rather than from the form, so that data cannot be mislabelled.

### Safe code execution
30. As an Admin, I want the Runner Go to refuse to start in unsandboxed mode when running in production, so that student code cannot read server secrets or the database.
31. As an Admin, I want the sandbox to limit process count, CPU time, memory, and disk usage, so that a fork bomb or disk filler cannot take the server down.
32. As an Admin, I want sandbox failures to fail closed (empty code score, clear message), consistent with the Runner Go definition, so that errors never award or deny scores incorrectly.
33. As a student, I want a clear message when the runner is busy or unavailable, so that I know to retry rather than assume my code is wrong.
34. As an Asprak, I want one student's long-running program not to block everyone else's runs, so that a live Asesmen Onsite stays usable with 30+ participants.
35. As an Admin, I want the terminal WebSocket to verify the Percobaan token, check the Origin header, and limit message size, so that it cannot be abused as a free code-execution service.
36. As an Admin, I want per-attempt rate limits on run requests, so that one participant cannot monopolize the runner.
37. As an Admin, I want a startup self-check that reports the active runner mode and refuses unsafe configuration, so that misconfiguration is caught before an exam.

### Files
38. As a student, I want my report visible only to me and to authorized staff, so that classmates cannot download it.
39. As an Asprak, I want to download a report through an authorized endpoint scoped to my classes, so that file access follows the same rules as data access.
40. As an Admin, I want uploaded files stored under unguessable names generated from a secure random source, so that URLs cannot be predicted.
41. As an Admin, I want the previous file removed from disk when a student resubmits, so that storage does not grow without bound.
42. As an Admin, I want uploaded file type verified by content (PDF/ZIP signature) in addition to extension and MIME, so that disguised files are rejected.
43. As a student, I want upload errors returned as a clear JSON message in the portal, so that I know what to fix.

### Reliability and data integrity
44. As an Admin, I want every route's failures handled centrally and returned as a JSON error, so that a database outage never crashes the process or hangs a request.
45. As an Admin, I want the process to log unhandled errors with a request id and keep serving other requests, so that I can diagnose incidents.
46. As an Admin, I want `pnpm start` and `pnpm server` to run the real server entry, so that deployment instructions work.
47. As a developer, I want a single lockfile for pnpm, so that installs are reproducible.
48. As an Asprak, I want two managers saving grades at the same time to both succeed without overwriting each other, so that no grade is lost.
49. As an Admin, I want writes to affect only the changed rows inside a transaction, so that a failure midway never leaves tables inconsistent.
50. As an Admin, I want MySQL to be the only runtime source of truth, with the JSON copies no longer written, so that two stores cannot disagree.
51. As an Asprak, I want new assignments to get unique ids that never collide after deletions, so that the wrong assignment is never edited or graded.
52. As an Asprak, I want deleting an assignment or student that has submissions to either cascade cleanly or be blocked with a clear message, so that the API never says "deleted" while the record remains.
53. As an Admin, I want a versioned migration runner with a schema version table, so that I know which migrations have been applied on each server.
54. As an Admin, I want scheduled backups of the database and uploads with a documented restore step, so that data can be recovered.
55. As an Admin, I want the `/api/health` endpoint to be cheap and robust, so that monitoring does not generate load or errors.
56. As an Admin, I want one `.env` loader used consistently, so that configuration parsing does not differ between modules.
57. As an Admin, I want the database user to be a least-privilege account rather than root, documented in the environment template, so that a leaked credential has limited impact.
58. As an Asprak, I want the CSV rekap protected against spreadsheet formula injection and computing averages over validated assignments only (or clearly labelled), so that exports are safe and not misleading.
59. As an Asprak, I want an onsite grade CSV export alongside the assignment recap, so that Asesmen Onsite scores can be reported without manual copying.

### Trustworthy grading
60. As an Asprak, I want an AI service failure to leave the draft score empty with a visible "not auto-graded" reason, so that no invented score is mistaken for analysis.
61. As an Asprak, I want submissions marked clearly when AI grading was not performed, so that I know they need full manual review.
62. As an Asprak, I want report text isolated from grading instructions in the prompt and instructions to ignore commands inside the report, so that a student cannot dictate their draft score.
63. As an Asprak, I want PDFs whose text extraction fails to be flagged for manual review, so that unreadable reports are not scored from an empty string.
64. As an Admin, I want the PDF extraction dependency installed and checked at startup or replaced with an installed library, so that behavior is the same on every machine.
65. As a student, I want my upload accepted quickly and graded in the background with a visible status, so that I am not blocked for a minute or lose the upload on a timeout.
66. As an Asprak, I want graded drafts retried automatically after transient AI failures, so that outages do not leave a backlog of blanks.

### Exam UX (student)
67. As a student in an Asesmen Onsite, I want the Run button and STDIN input always visible without scrolling, so that I can test code quickly during limited time.
68. As a student, I want a visible autosave status (saved, saving, failed) and a warning if saving fails or the connection drops, so that I never lose work unknowingly.
69. As a student, I want a warning before leaving or closing the page during a Percobaan, so that I do not forfeit time by accident.
70. As a student, I want clear feedback when I leave fullscreen, stating that it is recorded as an Event Integritas, so that expectations are transparent.
71. As a student, I want the output and terminal panel placed next to the code, so that I can see results without scrolling.
72. As a student, I want language support limits explained (only Go can be run), so that I understand why other languages show no Run button.
73. As a student, I want the timer to resync with the server clock after reconnection, so that the displayed time stays accurate.

### Dashboard UX and accessibility
74. As an Asprak, I want destructive actions (close, delete, regenerate Kode Asesmen, reset Percobaan) to use in-app confirmation dialogs naming the target, so that mistakes are less likely than with browser prompts.
75. As an Asprak, I want errors shown as inline notices rather than native alert boxes, so that the interface stays consistent.
76. As a user, I want a visible fallback screen and a reload option if a component fails, so that one error never blanks the page.
77. As a keyboard user, I want modals to trap focus, close with Escape, and restore focus on close, so that the portal is operable without a mouse.
78. As a screen-reader user, I want tabs, status badges, and form fields to expose roles, labels, and state beyond color, so that content is understandable.
79. As a user, I want browser back/forward and direct links to work for every view, so that navigation is predictable.
80. As an Asprak, I want dashboard tables paginated and filtered on the server, so that the dashboard stays fast as submissions grow.
81. As a student on mobile, I want all forms and the check page usable at narrow widths, so that I can use the portal from my phone.
82. As an Asprak, I want rich-text prompts rendered through a proven sanitizer, so that a mistake in a hand-written filter cannot enable script injection.

### Staff features
83. As an Admin, I want a screen to create, deactivate, and reset passwords for staff accounts and assign prodi/classes, so that I do not edit data files.
84. As an Admin, I want an audit log of grade changes (who, when, old and new value, source), so that disputes can be resolved.
85. As an Asprak, I want to be notified (email or messaging) when a student resubmits an already graded report, so that I can re-review.
86. As a student, I want a notification when my grade is validated or a deadline is near, so that I do not need to check manually.
87. As an Admin, I want class lists, prodi mapping, and semester defined in configuration or a settings screen, so that a new semester needs no code change.
88. As an Asprak, I want a similarity indication between reports of the same assignment, so that copied work is easier to spot (still an Indikasi Anticheat, not an automatic verdict).
89. As an Admin, I want a one-click exportable data archive for a semester, so that closing out a term is easy.

### Quality and delivery
90. As a developer, I want the API testable in-process against a test MySQL database, so that behavior is checked without a browser.
91. As a developer, I want CI to run unit tests, API tests, typecheck, and build on each change, so that regressions are caught.
92. As a developer, I want the manual Puppeteer scripts to read credentials from environment variables, so that no password is hard-coded in the repo.
93. As a developer, I want specs and tickets outside the shipped application bundle, so that the repo stays focused.

## Implementation Decisions

**Phasing.** Ship in this order, each phase independently deployable: (1) manager auth and onsite manager auth, plus central error handling and start-script fix; (2) student PIN identity and privacy of public endpoints; (3) runner hardening and WebSocket auth; (4) file protection; (5) transactional row-level persistence and id/delete integrity; (6) grading trust; (7) UX and accessibility; (8) staff features.

**Authentication.**
- Passwords hashed with a memory-hard algorithm (argon2id preferred; bcrypt acceptable if a native dependency is a problem). A one-time migration rehashes existing accounts and flags `mustChangePassword`.
- Sessions are server-issued opaque tokens stored server-side with expiry and revocation; delivered as an HttpOnly, Secure, SameSite cookie. The frontend stops storing a token in localStorage and treats the server as source of truth for identity.
- A single authorization layer exposes "require manager" and "require manager for class/prodi" and replaces the `actor` parameter everywhere, including all Asesmen Onsite manager routes. Existing assessment management rules (`canManageAssessment`, `canManageClasses`) are reused, driven by the session user.
- Grader names are derived from the session user. Request-provided `asprakName`/`actor` fields are ignored and removed from the frontend.
- Login is rate-limited per account and per IP with temporary lockout and uniform error messages.
- CORS limited to configured origins; security headers added via a standard middleware.

**Student identity.**
- Add a PIN per student (hashed). PINs are generated in bulk and shown once to staff; student can change it; staff can reset it.
- Required for: report submission, check page, Asesmen Onsite join. Join returns a per-Percobaan token required for autosave, run, submit, events, and terminal.
- Roster endpoints for students become manager-only. Public flows use NIM + PIN entry; the Asesmen Onsite code lookup returns only assessment metadata.
- Resubmission policy: a VALIDATED submission cannot be resubmitted unless a manager unlocks it; group membership requires same-class students and an explicit rule (no overwrite of others' VALIDATED grades).
- Kode Asesmen generation uses a secure random source; join and code lookup are rate-limited.

**Runner and terminal.**
- Production rejects `local` mode and unknown modes at startup with a clear error. The default for non-development is `bwrap`.
- Sandbox adds process count, CPU, file size/disk quotas (e.g. cgroup or resource limits), keeps memory limit, and removes reliance on polling the whole process table where a native limit is available.
- Builds and runs are queued with bounded concurrency configurable above 1 where resources allow, with per-attempt rate limits and a clear "runner busy" response.
- WebSocket upgrade validates Origin and the Percobaan token, sets a small maximum payload, and ties sessions to the attempt lifecycle (submit, expiry, reset).
- Output and error semantics stay as in the Runner Go and Status Output definitions: failure never awards or removes score silently.

**Files.**
- Uploaded names come from a UUID-like secure random generator. Report and question downloads go through authorized routes (students only for their own, managers scoped by class; question attachments visible to students of target classes). The public static `/uploads` mount is removed.
- Content-signature verification added to the existing format check. Replaced files are deleted after the new record is committed.

**Persistence and integrity.**
- Replace whole-array rewrite plus mirror with row-level inserts/updates inside transactions using MySQL as the only runtime store; stop writing the JSON archive. Keep migration/validation scripts working from the archive for historical data.
- Introduce collision-free identifiers (UUID or generated unique keys) for assignments, submissions, and quiz records; existing ids remain valid.
- Delete rules: assignments or students with dependent submissions are blocked (409 with a clear message) unless an explicit archive/cascade option is chosen by an Admin; the API result always reflects the real outcome.
- Add a schema version table and a migration runner replacing ad-hoc dated SQL files; backups scheduled and documented.
- Central error middleware returns JSON for every failure (including upload filter errors); async route handlers are wrapped; a process-level handler logs and keeps the process healthy; request ids included in logs.
- Environment loading consolidated to one place; environment template recommends a least-privilege DB user.
- Fix `package.json` scripts to the real server entry; keep one lockfile (pnpm).
- CSV export escapes formula-leading characters and clarifies averages; add onsite grade export.

**Grading.**
- AI failure or truncated output leaves the draft score null with status "not auto-graded"; the heuristic fallback score table is removed. The dashboard surfaces the state and offers retry.
- Prompts wrap report text in clearly delimited, instruction-ignoring sections; output validated against the schema.
- Grading runs through a background job queue with status (queued, grading, done, failed), retry with backoff, and idempotency per submission; the upload request returns once the file is stored.
- PDF extraction dependency made explicit (installed library or documented/checked runtime requirement); extraction failure marks the submission for manual review.

**Frontend.**
- Replace native `alert`/`confirm` with shared dialog and toast components; add an error boundary at the application root and per major view.
- Exam page layout: run controls, STDIN, and output visible next to the editor at common viewport sizes; autosave status indicator; unload warning; server-time resync.
- Modal accessibility: focus trap, Escape, focus return, labelled roles; status and tab semantics beyond color.
- Replace pathname-based view switching with a real router; server-side pagination and filtering for submissions and students; narrow-width layouts verified.
- Rich-text sanitization switched to a maintained sanitizer library.

**Staff features.**
- Account management screen (create, deactivate, reset password, assign prodi/classes); audit log table for grade-affecting actions; configurable classes/prodi/semester replacing hard-coded values in server and frontend; notifications via a pluggable channel; report similarity indication stored as a passive Event Integritas-style signal; semester export.

## Testing Decisions

**One seam: the HTTP API.** The Express application is exposed as an importable app (no listening on import) so tests start it in-process and call endpoints through `fetch` against a dedicated, throwaway MySQL test database created from the migrations. Tests drive behavior end to end: login, role/class scope, student PIN flows, submissions, grading, onsite lifecycle, uploads/downloads, runner and WebSocket (with an injectable fake runner for deterministic results, plus a small number of real-sandbox tests gated by environment).

**What makes a good test:** assert external behavior only — status codes, response bodies, and persisted effects visible through the API. Never assert internal function calls, SQL text, or file layout. Each test sets up its own data, is deterministic (fake clock and fake AI/runner where needed), and is safe to run together with the whole suite.

**Priority behaviors to cover** (each phase's acceptance):
- Every manager route returns 401 without a session and 403 for out-of-scope classes; the `actor` parameter has no effect.
- Student endpoints require PIN; a wrong PIN or another student's attempt token is rejected; rate limits engage.
- Resubmission cannot reset a VALIDATED submission; group members from other classes or others' VALIDATED records are rejected.
- Concurrent grade saves on different submissions both persist; delete of referenced assignment/student behaves per the rules and the response matches stored state.
- Unique ids after deletes; upload errors return JSON; a database failure returns a JSON 5xx without killing the process.
- Runner refuses unsafe mode under production configuration; terminal WebSocket rejects missing token or wrong Origin.
- AI failure leaves draft score null and flagged; report text containing instructions does not change the prompt structure (tested through a recording fake AI).
- Uploads are not reachable via a static public path and downloads honor scope.
- CSV export escapes formula-leading values.

**Prior art:** `test/runner.js` (plain `node:assert`, run via `pnpm test`) for pure logic, which stays and keeps passing; Puppeteer scripts in `scripts/` for visual verification of UX changes. The new API tests live alongside and are invoked by the same `test` script, then wired into CI.

## Out of Scope

- Campus SSO/LDAP integration (PIN + password only in this spec).
- Replacing MySQL, or moving to a microservice or multi-server architecture.
- Support for running languages other than Go in the Runner Go.
- Fully automatic cheating verdicts; Event Integritas and similarity remain passive indications for managers, per the Indikasi Anticheat definition.
- Redesigning the visual theme.
- Payment, LMS integration, or public self-registration.

## Further Notes

- Source of this spec: the repository audit report in this conversation. Findings flagged as inferred there (process crash on async rejection, undeleted referenced rows) should be reproduced by the first API test of the relevant phase before the fix lands.
- Operational prerequisite independent of code: the deployed `.env` must not use `ONSITE_RUNNER_MODE=local` or a root database user; rotate the shared default password immediately.
- Glossary terms (Asesmen Onsite, Percobaan, Kode Asesmen, Runner Go, Status Output, Event Integritas, Indikasi Anticheat) follow the project's domain glossary; any new terms (e.g. PIN Mahasiswa, Sesi Pengelola) should be added to the glossary when implemented.
- Suggested next step: run the ticket-splitting skill on this spec to produce one tracer-bullet issue per phase under this feature's `issues/` folder.
