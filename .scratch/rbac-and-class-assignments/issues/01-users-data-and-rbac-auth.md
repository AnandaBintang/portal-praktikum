# 01: User Data Store and RBAC Authentication Endpoint

**What to build:**
Create the persistent user repository in `data/users.json` with initial accounts (`admin`, `asprak.if`, `asprak.bd`, `dosen.koordinator`). Upgrade `POST /api/auth/login` in `server.js` to validate credentials dynamically against `data/users.json`, returning the user's identity, role (`admin` | `dosen` | `asprak`), and `assignedClasses`. Add automated unit tests to verify valid logins, invalid credentials, and role payloads.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `data/users.json` created with initial accounts: `admin`, `asprak.if`, `asprak.bd`, and `dosen.koordinator`
- [ ] `POST /api/auth/login` checks username and password against `data/users.json`
- [ ] Login response returns token and user object with `id`, `username`, `name`, `role`, and `assignedClasses`
- [ ] Unit tests in `test/runner.js` cover authentication success and failure cases
