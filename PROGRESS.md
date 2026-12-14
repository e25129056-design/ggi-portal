Done: login, logout, roles, account creation (Super Administrator), login/account audit records.
Done (stage 2): schools, programmes, approval gate, enrolment with student IDs, student search, draft semester history.
Not tested: anything that needs a live MongoDB connection.
Outstanding before real use: password change and reset, MFA, account deactivation, audit log viewer.
Done (stages 3-4, core): grade scale, scores, approval, GPA, graduation, PDFs with QR, revocation, public verification.
Not built: stages 5-7; lecturer and student portals; result correction; PDF digital signatures; transfer credit.
Done: student portal (own results, documents), one-time password link from registry (not emailed).
Next: email, MFA, account deactivation.
Stage 2 outstanding: edit/archive schools, programmes and student profiles; photo, contacts and prior education; document uploads; status changes; CSV import.

## Repository preparation (2026-12-14)
- Added a root README with local setup, scripts, project status and deployment cautions.
- Expanded secret-safe `.env.example` and `.gitignore`.
- Added security policy, contribution guidance, project overview and deployment checklist.
- Added GitHub Actions CI workflow for Node 22, npm ci, tests and build.
- Added an unauthenticated API health endpoint and a basic health endpoint test.
- These preparation changes do not mean the application is production-ready. CI and build results still need to be observed after dependencies install.
