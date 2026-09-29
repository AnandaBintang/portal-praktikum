# Specification: Resubmission Warning and Awareness Flow for Students

## Problem Statement
When a student who has already submitted an assignment for a given week attempts to submit again, they should be explicitly warned and made aware that:
1. They have already submitted this assignment previously (with timestamp and previous filename).
2. Submitting a new file will overwrite/replace their previous submission.
3. A confirmation dialog must prompt them before the replacement takes effect.

## Key Requirements
1. **Student Form Warning Alert**:
   - As soon as `selectedAssignmentId` and `selectedNim` are chosen, check `submissions` for an existing record.
   - If found, display an amber/orange warning alert card above the file upload card detailing the previous submission timestamp and filename.
2. **Submit Button Labeling**:
   - Change submit CTA to "Kirim Ulang & Timpa Berkas" when an existing submission is detected.
3. **Resubmission Confirmation Modal (`ResubmitConfirmModal.tsx`)**:
   - On clicking the submit button, display a confirmation modal comparing the previous file and the new file before sending the request.
4. **Backend Tracking (`server.js`)**:
   - Flag `isResubmission: true`, record `resubmittedAt`, `previousSubmittedAt`, `previousFileName`.
5. **Success Feedback**:
   - `SubmissionSuccessModal.tsx` reflects that the submission was updated/replaced.
