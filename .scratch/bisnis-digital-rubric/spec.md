# Specification: Bisnis Digital 2026 Practicum Grading Rubric Integration

## Problem Statement
The course "Sistem Basis Data" in Program Studi S1 Bisnis Digital adheres to the official "Panduan Rubrik Penilaian Laporan Praktikum 2026". The evaluation requires a 5-component weighted grading rubric:
1. Struktur Laporan (10%)
2. Penyelesaian Tugas Guided (30%) - for Week 1: Instalasi XAMPP
3. Penyelesaian Tugas Unguided (30%) - for Week 1: Perancangan Database dengan Draw.io
4. Analisis dan Pemahaman Konsep (20%)
5. Kreativitas dan Inisiatif (10%)

Grade classification:
- 86 - 100: Sangat Baik
- 71 - 85: Baik
- 60 - 70: Cukup
- 0 - 59: Kurang (Wajib Remidi & Revisi)

This rubric applies strictly to Bisnis Digital. S1 Informatika retains its existing programming assessment criteria (correctness, terminal execution, explanatory depth).

## Requirements

### 1. Assignment Specification Alignment
- Update Week 1 assignments for Bisnis Digital in `data/assignments.json` to explicitly demarcate:
  - **Tugas Guided**: Instalasi XAMPP (Apache & MySQL running, screenshot control panel dan phpMyAdmin).
  - **Tugas Unguided**: Perancangan Database dengan Draw.io (Entity Relationship Diagram / ERD, entitas, primary & foreign keys, relasi antartabel).

### 2. Rubric Evaluation Logic & Schema
- In `server/gradingLogic.js`:
  - Add `calculateRubricGrade({ strukturLaporan, tugasGuided, tugasUnguided, analisisPemahaman, kreativitasInisiatif })`:
    `total = Math.round(struktur * 0.10 + guided * 0.30 + unguided * 0.30 + analisis * 0.20 + kreativitas * 0.10)`
  - Add `getGradeClassification(score)`:
    - `>= 86`: `{ label: "Sangat Baik", color: "emerald", isRemidi: false }`
    - `>= 71`: `{ label: "Baik", color: "blue", isRemidi: false }`
    - `>= 60`: `{ label: "Cukup", color: "amber", isRemidi: false }`
    - `< 60`: `{ label: "Kurang (Wajib Remidi)", color: "rose", isRemidi: true }`
  - Enhance `buildGradingPrompt(assignment, student, pdfText, prodi)`:
    - If `prodi === "bisnis-digital"`, instruct LLM to assess each of the 5 rubric components on 0-100 scale, evaluate Guided XAMPP and Unguided Draw.io tasks, output JSON with `rubricScores`, `rawScore`, `feedback`, `isAiIndicated`, and `aiIndicatedReason`.

### 3. Submission Data Model & Endpoints
- Support `rubricScores` in submission payload and persistence (`submissions.json`).
- `PUT /api/submissions/:id/grade` accepts `rubricScores` and updates `rawScore`, `finalScore`, `feedback`, `isAiIndicated`, `aiIndicatedReason`.

### 4. Asprak & Dosen Frontend UI
- In `GradingModal.tsx`:
  - When reviewing a Bisnis Digital submission (or when `rubricScores` is present), render the 5-criteria breakdown card with weights (10%, 30%, 30%, 20%, 10%), scores, and grade classification badge (Sangat Baik / Baik / Cukup / Remidi).
  - Provide interactive sliders or inputs for the 5 criteria for Asprak manual adjustment, recalculating the final score in real-time.
- In `AsprakDashboard.tsx`:
  - Show a red/rose "Remidi" indicator badge next to submissions scored under 60.

### 5. Verification
- 100% test pass on unit assertions.
- Multi-viewport Puppeteer screenshot audit.
