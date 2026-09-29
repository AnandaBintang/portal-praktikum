# 03: Form Warning Alert and Wiring

Wire `existingSubmission` into `src/App.tsx`:
1. Render warning alert card above the file upload card.
2. Toggle submit button text to "Kirim Ulang & Timpa Laporan".
3. Trigger `ResubmitConfirmModal` when submitting if `existingSubmission` exists.
4. Update `SubmissionSuccessModal.tsx` to display updated submission badge.
