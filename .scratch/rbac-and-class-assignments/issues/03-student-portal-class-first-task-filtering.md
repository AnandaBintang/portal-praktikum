# 03: Student Portal Class-First Flow and Dynamic Task Filtering

**What to build:**
Restructure the student portal form flow in `src/App.tsx`. For multi-class programs (such as Bisnis Digital), the Class selection question appears as the FIRST question before the Assignment selection. Once a class is selected (or auto-selected in single-class Informatika), the `AssignmentSelect` dropdown dynamically shows only the assignments assigned to that class (or matching `*`). If no assignments are available for that class, an informative empty state is shown.

**Blocked by:** 02: Scoped Assignments Data Model and Filtered API

**Status:** ready-for-agent

- [ ] In multi-class prodi, class selection card appears first before week selection
- [ ] Changing class dynamically updates available assignments in `AssignmentSelect`
- [ ] If selected assignment does not belong to newly selected class, assignment selection resets cleanly
- [ ] Single-class prodi (Informatika) remains streamlined with class auto-locked to `IF-50-REG-04`
- [ ] Student dropdown remains filtered to match the selected class
