# Specification: Multi-Class Assignment Scoping and Role-Based Access Control (RBAC)

## Problem Statement

In the existing practicum portal, assignments are globally shared across all study programs and classes. In actual academic operations, assignments differ per program study (Informatika vs Bisnis Digital) and per class (e.g., Bisnis Digital classes 05-01, 05-02, and 05-05 may have distinct tasks). Furthermore, login authentication is currently hardcoded to a single generic account (`admin / ***REMOVED***`), preventing individual teaching assistants (Asprak) and lecturers (Dosen) from having isolated access to only the classes they manage.

## Solution

1. **Scoped Assignment Architecture**:
   - Each assignment record explicitly defines `prodi` and `targetClasses` (an array of class codes).
   - In the student portal, students select their class first (for multi-class programs like Bisnis Digital, or auto-locked for single-class programs like Informatika), dynamically filtering the assignment dropdown to only display assignments designated for their class.
   - The initial `week-01` assignment is allocated to `informatika` and class `IF-50-REG-04`.

2. **Role-Based Access Control (RBAC)**:
   - A dedicated user store (`data/users.json`) maintaining credentials, roles (`admin`, `dosen`, `asprak`), assigned study programs, and assigned classes.
   - Both Dosen and Asprak possess equal operational privileges (creating assignments, grading, CSV export) scoped strictly to the classes they are assigned to manage.
   - Initial accounts configured:
     * Administrator (`admin`): access to all classes (`*`).
     * Asprak Informatika (`asprak.if`): access to class `IF-50-REG-04`.
     * Asprak Bisnis Digital (`asprak.bd`): access to classes `05-01`, `05-02`, and `05-05`.
     * Dosen Koordinator (`dosen.koordinator`): access to all classes (`*`).
   - The Asprak/Dosen dashboard reflects the user's role and class boundaries, filtering monitoring tables, metrics, and assignment creation choices accordingly.

## User Stories

1. As a student in Bisnis Digital, I want to select my class first, so that the assignment list only displays the tasks specifically given to my class.
2. As a student in Informatika, I want the portal to automatically target class IF-50-REG-04, so that I can immediately view and submit assignments for my class without extra steps.
3. As an Asprak for Bisnis Digital, I want to log in with my account and only see submissions and students from classes 05-01, 05-02, and 05-05, so that I do not get confused with other classes or study programs.
4. As an Asprak or Dosen, I want to create a new assignment with designated target classes, so that only students in those specific classes receive the assignment.
5. As an Asprak or Dosen, I want to target an assignment to all classes within my assigned program or to a specific single class, so that I have flexibility when coordinating coursework.
6. As a Dosen Koordinator or Admin, I want to log in and have visibility across all classes and study programs, so that I can oversee overall practicum execution.
7. As an Asprak, I want the assignment preview in the student portal to show the exact task details, attachment, and deadline set for my class.
8. As an Asprak, I want to download CSV recap reports filtered to the classes I am authorized to manage.

## Implementation Decisions

- **Data Models**:
  * `Assignment`: Add `prodi: string` and `targetClasses: string[]`.
  * `User`: Attributes `{ id, username, password, name, role: "admin" | "dosen" | "asprak", prodi: string[], assignedClasses: string[] }`.
- **Student Form Flow**:
  * In `src/App.tsx`, for multi-class prodi (Bisnis Digital), the Class selection question precedes the Assignment selection question.
  * Once a class is selected, `assignments` is filtered by matching `a.prodi === currentProdi && (a.targetClasses.includes(selectedClass) || a.targetClasses.includes("*"))`.
- **Backend API & Auth**:
  * `POST /api/auth/login`: Validates credentials against `data/users.json`, returning user profile with `role`, `assignedClasses`, and token.
  * `GET /api/assignments`: Accepts query params `?prodi=...&class=...` to return appropriately filtered assignments.
  * `POST /api/assignments`: Validates and saves `prodi` and `targetClasses`.
  * `GET /api/rekap/csv`: Filters exported records based on the user's class authorizations.
- **Dashboard & Modals**:
  * `AsprakDashboard`: Displays active user badge (Role + Name) and restricts class filters and monitoring rows to `user.assignedClasses` (unless `*`).
  * `AssignmentModal`: Includes class selector checkboxes/pills allowing the creator to choose specific classes or all classes in the prodi.

## Testing Decisions

- Test coverage will verify:
  1. Login authentication against `data/users.json` for all initial roles (admin, dosen, asprak.if, asprak.bd) and rejection of invalid credentials.
  2. Filtering of assignments by prodi and target class.
  3. Form submission validation ensuring submissions are associated with the student's designated class and matching assignment.
  4. Asprak authorization matrix ensuring users only access their assigned classes.
- Existing grading and penalty unit tests in `test/runner.js` must continue passing 100%.

## Out of Scope

- Self-service password reset or email verification.
- In-app GUI user account creation (account provisioning remains managed via `data/users.json` as requested).
- Fine-grained permission divergence between Dosen and Asprak (both have equal grading and task creation capabilities within their assigned classes as requested).

## Further Notes

- Existing assignments (`week-01`) will be migrated seamlessly with `prodi: "informatika"` and `targetClasses: ["IF-50-REG-04"]`.
