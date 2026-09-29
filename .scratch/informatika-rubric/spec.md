# Specification: Informatika (Alpro 1) Grading Rubric Integration

## Problem Statement
The user has established an official grading rubric specifically for S1 Informatika (Algoritma & Pemrograman 1):
- **90 - 100**: Lengkap, terstruktur, jawaban benar, punya pemahaman flow.
- **80 - 89**: Kurang lengkap, terstruktur, jawaban benar atau hampir benar, punya pemahaman flow.
- **65 - 79**: Kurang lengkap, tidak terstruktur, jawaban salah, punya pemahaman flow.
- **< 65**: Jawaban salah, tidak lengkap, tidak ada pemahaman flow.

## Implementation Details
1. **Server Grading Logic (`server/gradingLogic.js`)**:
   - Add `getInformatikaClassification(score)` returning tier label, description, grade, color, and remidi status (<65).
   - Update `buildGradingPrompt` for Informatika to include these 4 explicit rubric tiers so AI 9Router accurately grades and provides feedback grounded in these criteria.
2. **Unit Tests (`test/runner.js`)**:
   - Add assertions for each boundary: 95, 90, 85, 80, 75, 65, 64, 50, 0.
3. **Grading Modal UI (`src/components/GradingModal.tsx`)**:
   - For Informatika submissions, render the interactive Informatika Rubric card with the 4 tiers, active tier badge, 4 criteria checklists (Kelengkapan, Struktur, Kebenaran Output, Pemahaman Flow), and quick-tier selection buttons.
4. **Asprak Dashboard UI (`src/components/AsprakDashboard.tsx`)**:
   - Show classification badge and Remidi indicator for scores < 65 in Informatika view.
5. **Multi-Viewport Visual Verification**:
   - Puppeteer test script verifying desktop, mobile, and modal views.
