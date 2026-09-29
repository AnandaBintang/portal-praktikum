# 05: End-to-End Verification and Multi-Device Visual Audit

**What to build:**
Create comprehensive automated end-to-end tests and visual screenshot audits with Puppeteer covering: 1) Login across all roles (`admin`, `dosen.koordinator`, `asprak.if`, `asprak.bd`), 2) Verification of class-first student form flow in Bisnis Digital vs Informatika, 3) Assignment creation targeting a specific class, 4) Responsive audit across mobile, tablet, and desktop viewports.

**Blocked by:** 04: Asprak/Dosen Dashboard RBAC and Assignment Creation Modal

**Status:** ready-for-agent

- [ ] Automated script tests login for each role and asserts authorization scopes
- [ ] End-to-end test confirms students in Bisnis Digital 05-01 only see tasks assigned to 05-01
- [ ] Puppeteer screenshots taken and verified via vision analysis for mobile and desktop
- [ ] All test suites (`npm test` and build) pass without warnings or errors
