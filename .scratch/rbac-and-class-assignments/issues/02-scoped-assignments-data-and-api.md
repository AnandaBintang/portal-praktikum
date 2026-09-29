# 02: Scoped Assignments Data Model and Filtered API

**What to build:**
Enhance the assignment data model with `prodi` (string) and `targetClasses` (array of class strings or `["*"]`). Migrate existing `week-01` assignment to `prodi: "informatika"` and `targetClasses: ["IF-50-REG-04"]`. Update `GET /api/assignments` to support filtering by query parameters `?prodi=...&class=...`. Update `POST /api/assignments` and `PUT /api/assignments/:id` to accept, validate, and persist `prodi` and `targetClasses`.

**Blocked by:** 01: User Data Store and RBAC Authentication Endpoint

**Status:** ready-for-agent

- [ ] `data/assignments.json` migrated with `prodi: "informatika"` and `targetClasses: ["IF-50-REG-04"]`
- [ ] `GET /api/assignments` filters by `prodi` and `class` when requested
- [ ] `POST /api/assignments` and `PUT /api/assignments/:id` persist `prodi` and `targetClasses`
- [ ] Automated tests verify assignment filtering behavior for both specific class and wildcard targets
