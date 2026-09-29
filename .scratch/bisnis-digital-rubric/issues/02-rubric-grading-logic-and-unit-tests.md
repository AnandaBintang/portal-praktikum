# 02: Rubric Grading Logic and Unit Tests

**What to build:**
Implement `calculateRubricGrade` and `getGradeClassification` in `server/gradingLogic.js`. Extend `test/runner.js` with comprehensive assertions covering:
- Correct weighted score computation (10%, 30%, 30%, 20%, 10%)
- Boundary classification for Sangat Baik, Baik, Cukup, and Kurang (Remidi)
- Verification that late penalties apply correctly to rubric-calculated raw scores

**Acceptance Criteria:**
- `npm test` passes all rubric assertions without regression.
