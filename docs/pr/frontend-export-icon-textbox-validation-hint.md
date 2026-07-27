# Frontend export icon and name validation

## Summary

- Change export navigation and action icons to use an upward/outgoing arrow, reserving downward arrows for imports and downloads.
- Add shared validation for course, exam, and question-bank names.
- Limit new or edited names to 24 characters and reject unsupported symbols while allowing common title punctuation.
- Show the limit and accepted-character guidance beside the relevant text boxes.
- Mirror the validation in the backend schemas so API requests cannot bypass the frontend.

## Validation

- Backend name-validation and course-schema tests pass.
- Exam detail and frontend name-validation tests pass.
- The full frontend build is currently blocked in this local environment because the installed `node_modules` is missing the already-declared `mammoth` package.

## Manual checks

1. Open Courses and try creating a name longer than 24 characters or containing `<`/`>`; confirm the inline error prevents submission.
2. Create a course with a name such as `BIO 101 - Lab (A&B)`; confirm it succeeds.
3. Open New Exam and edit an existing draft; confirm the same validation and hint appear for the exam title.
4. Create, edit, and copy a question bank; confirm the 24-character limit and validation are consistent.
5. Confirm export icons point upward/outward and import/download controls retain their downward direction.
