# 04: Asprak/Dosen Dashboard RBAC and Assignment Creation Modal

**What to build:**
Update the Asprak and Dosen dashboard (`AsprakDashboard.tsx`) to display the authenticated user's profile, role badge (`Dosen`, `Asprak`, or `Admin`), and assigned classes. Restrict metrics, class filter options, monitoring matrix rows, and CSV download to the classes assigned to the user (unless `*`). Update `AssignmentModal.tsx` so the creator can designate target classes (specific class or all classes in the prodi) when creating or editing assignments.

**Blocked by:** 03: Student Portal Class-First Flow and Dynamic Task Filtering

**Status:** ready-for-agent

- [ ] Top dashboard bar shows logged-in user name, role badge, and assigned classes
- [ ] Dashboard matrix and KPI cards only display data from classes assigned to the logged-in user
- [ ] `AssignmentModal` allows selecting target classes (single class, multi-class, or all classes)
- [ ] CSV export endpoint `/api/rekap/csv` filters exported records according to user's class authorizations
