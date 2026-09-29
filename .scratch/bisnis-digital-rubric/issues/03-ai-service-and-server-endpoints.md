# 03: AI Prompt Customization and API Server Integration

**What to build:**
Update `buildGradingPrompt` and `parseAiGradingResponse` in `server/gradingLogic.js` and `server/aiService.js` to branch on `prodi === "bisnis-digital"`.
When evaluating Bisnis Digital:
- Evaluate 5 criteria individually: Struktur Laporan, Tugas Guided (XAMPP), Tugas Unguided (Draw.io), Analisis Pemahaman, Kreativitas Inisiatif.
- Calculate `rawScore` using rubric weights.
- Store `rubricScores` object on the submission.
- Update `server.js` grading endpoints to support `rubricScores`.

**Acceptance Criteria:**
- Endpoint `POST /api/submissions` and `PUT /api/submissions/:id/grade` store and return `rubricScores`.
