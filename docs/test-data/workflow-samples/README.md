# End-to-end workflow samples

Use these files in order: create the course/offering, import the question bank, add roster students, create an exam, attach questions, finalize/generate variants, complete the exam, then upload results. Files are deliberately split into `valid` and `invalid` cases so each failure can be tested independently.

The checked-in CSV files form one fixed three-question example. Do not upload
`valid-results.csv` into an unrelated exam: result files must match that exam's
roster, question count, variant identifiers, generation, and shuffled answer
labels.

| Workflow step | Valid input | Invalid input | Expected invalid result |
|---|---|---|---|
| Course metadata | `valid-course.json` | `invalid-course.json` | Name contains unsupported `<` and exceeds the display-name limit. |
| Question-bank import | `valid-question-bank.csv` | `invalid-question-bank.csv` | Respondus CSV duplicate option text and invalid correct label are rejected. |
| AIKEN question-bank import | `valid-question-bank-aiken.txt` | `invalid-question-bank-aiken.txt` | Missing answer marker / invalid answer label is rejected. |
| Respondus question-bank import | `valid-question-bank-respondus.csv` | `invalid-question-bank-respondus.csv` | Unsupported type and malformed correct-answer field are rejected. |
| Blackboard question-bank import | `valid-question-bank-blackboard.txt` | `invalid-question-bank-blackboard.txt` | Missing correctness marker is rejected. |
| Roster import | `valid-roster-1-student.csv`, `valid-roster-5-students.csv`, `valid-roster-10-students.csv`, or generated 50/100-student files | `invalid-roster.csv` | Duplicate student number and invalid email are rejected atomically. |
| Exam configuration | `valid-exam-config.json` | `invalid-exam-config.json` | Difficulty totals do not equal the requested question count. |
| Results import | `valid-results.csv` | `invalid-results.csv` | Unknown student, ambiguous variant label, and invalid answer are reported by row. |

The `.csv` question-bank samples use the application's Respondus CSV format
(for example, rows begin with `MC` or `TF`). This is what `.csv` means at both
import entry points -- creating a new bank and appending to an existing one --
so the same file behaves identically either way.

## Recommended repeatable workflow

Generate a unique roster before starting a teammate test:

```powershell
.\scripts\New-WorkflowRosterFile.ps1 -Count 10
```

Import the generated roster into the intended course offering. After creating
the exam, generate its variants exactly once and move the exam to Completed.
Then generate a results file that is guaranteed to match that exam:

```powershell
.\scripts\New-WorkflowResultsFile.ps1 -ExamId 123
```

If `-ExamId` is omitted, the script selects the newest accessible completed
exam that has variants and a non-empty roster. It reads the current roster,
uses only the latest variant generation, includes both `variant_id` and
`generation_id`, detects the real question columns, and obtains valid shuffled
answers from each variant's answer key.

Generated files use the exam ID, sanitized title, and millisecond timestamp in
their names, and are written under `workflow-samples/generated/`, which is
ignored by Git. Upload the generated file from the Results page for the same
exam.

For minimal setup, use `valid-roster-1-student.csv`,
`valid-roster-5-students.csv`, or `valid-roster-10-students.csv`. Generate the
larger sizes with:

```powershell
.\scripts\New-WorkflowRosterFile.ps1 -Count 50
.\scripts\New-WorkflowRosterFile.ps1 -Count 100
```

These samples use valid eight-digit student numbers, but the application will
still reject them if those numbers already exist in the selected offering with
different email addresses. The generator is preferred for repeated testing
because it creates fresh unique records each time.

Question-bank files can be generated in Respondus CSV, AIKEN, or Blackboard
format. Supported sizes are 5, 10, 20, and 50 questions:

To generate all standard roster and question-bank fixtures with one command:

```powershell
.\scripts\New-WorkflowTestData.ps1
```

This creates roster files for 1, 5, 10, 50, and 100 students, plus question
banks for 5, 10, 20, and 50 questions in all three supported formats.

```powershell
.\scripts\New-WorkflowQuestionBankFile.ps1 -Count 5 -Format respondus
.\scripts\New-WorkflowQuestionBankFile.ps1 -Count 10 -Format aiken
.\scripts\New-WorkflowQuestionBankFile.ps1 -Count 20 -Format blackboard
.\scripts\New-WorkflowQuestionBankFile.ps1 -Count 50 -Format respondus
```

Generated filenames include the question count and format.

The comprehensive command also creates valid exam configuration files for 1,
3, 5, 10, 20, and 50 questions. Each file's difficulty distribution totals its
`questions_per_exam` value.

To include valid results files for existing completed exams, pass their IDs in
the same command. The script reads each exam's actual roster, variants, answer
keys, and question count:

```powershell
.\scripts\New-WorkflowTestData.ps1 -ExamIds 123,456,789
```

For example, pass the IDs of your 3-, 5-, 10-, 20-, and 50-question exams.
The generated results files are valid only for those specific exam IDs.
Responses are generated with a random per-student accuracy target between 36%
and 96% by default, so analytics are not artificially perfect. Override the
range when calling `New-WorkflowResultsFile.ps1` with
`-MinCorrectPercent` and `-MaxCorrectPercent` if needed.


To let the script select an accessible completed exam automatically, use:

```powershell
.\scripts\New-WorkflowTestData.ps1 -AutoSelectCompletedExam
```

The selected exam must have generated variants and a non-empty roster. A
generic results file cannot work across arbitrary exams because question count,
roster identity, variant IDs, generation IDs, and answer keys differ.

To generate results for every accessible completed exam:

```powershell
.\scripts\New-WorkflowTestData.ps1 -AllCompletedExams
```

Each output filename includes the exam name. Exams without a
usable roster or generated variants will fail validation and should be skipped
or completed before rerunning.

To generate named results files for all finalized-or-later exams, use:

```powershell
.\scripts\New-WorkflowTestData.ps1 -AllFinalizedExams
```

This includes finalized, completed, and analytics-available exams. The files
are structurally matched to each exam; result upload may still require the
exam to be moved to its result-accepting lifecycle state.

## Why a result upload can still be rejected

- The exam must be Completed or Analytics Available.
- The course and offering must be active.
- Every student must belong to that exam's offering roster.
- A student can have only one result for an exam; use a fresh exam copy when
  repeating the test.
- Label-only imports become ambiguous after regeneration. Generated files
  avoid this by including `variant_id` and `generation_id`.
- The `q1...qN` columns and answer labels must match the selected variant.

The static `valid-results.csv` assumes one generation containing variants `1`
and `2`, two of the three students in `valid-roster.csv`, and an exam with exactly
three questions. Student numbers in the samples are eight digits, matching
the roster validation rule. The file is useful only when the complete
checked-in sample workflow is followed without regeneration.
