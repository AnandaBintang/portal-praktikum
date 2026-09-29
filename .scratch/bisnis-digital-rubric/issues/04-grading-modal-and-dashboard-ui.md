# 04: Grading Modal Breakdown and Dashboard Remidi Indicators

**What to build:**
Update `GradingModal.tsx` and `AsprakDashboard.tsx`:
- `GradingModal.tsx`:
  - Show the 5-criterion breakdown card with weights when reviewing a Bisnis Digital submission.
  - Interactive inputs/sliders for Asprak manual adjustment, dynamically recomputing the total score.
  - Grade category pill (Sangat Baik, Baik, Cukup, or Kurang/Remidi).
- `AsprakDashboard.tsx`:
  - Show "REMIDI" badge on submissions with score < 60.
  - Display grade classification in table row or details.

**Acceptance Criteria:**
- Asprak can view and edit individual rubric components.
- Remidi tag displays clearly for scores below 60.
