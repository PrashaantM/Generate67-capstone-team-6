# Valid End-to-End Workflow

Use this sequence for a clean, valid test. Generated files are saved under:

```text
docs/test-data/workflow-samples/generated/
```

They include the size, format, or exam name in the filename.

```mermaid
flowchart TD
    A[1. Create course] --> B[2. Create offering]
    B --> C[3. Import roster<br/>from generated/]
    C --> D[4. Import question bank<br/>from generated/]
    D --> E[5. Create exam]
    E --> F[6. Apply exam config<br/>from generated/]
    F --> G[7. Finalize and generate variants]
    G --> H[8. Complete exam]
    H --> I[9. Generate results CSV<br/>in generated/]
    I --> J[10. Upload results]
    J --> K[11. View analytics]
```

## 1. Create the course and offering

Use the application UI to create a course and an active course offering.

Files: none.

## 2. Import a roster

Choose one roster size:

| Test size | File or command |
|---:|---|
| 1 student | `valid-roster-1-student.csv` |
| 5 students | `valid-roster-5-students.csv` |
| 10 students | `valid-roster-10-students.csv` |
| 50 students | `New-WorkflowRosterFile.ps1 -Count 50` |
| 100 students | `New-WorkflowRosterFile.ps1 -Count 100` |

Import the roster into the same offering used by the exam.

## 3. Import a question bank

Generate or choose a question count that matches the exam you plan to create:

```powershell
.\scripts\New-WorkflowQuestionBankFile.ps1 -Count 5 -Format respondus
```

Supported counts are 5, 10, 20, and 50. Supported formats are:

- Respondus CSV: `.csv`
- AIKEN: `.txt`
- Blackboard: `.txt`

The CSV importer expects Respondus CSV rows beginning with `MC`, `TF`, or
`MR`; the generic `prompt,option_a,...` layout is not a valid CSV import format.

## 4. Create and configure the exam

Create the exam in the application and attach questions from the imported bank.
Use the matching generated configuration file:

```text
valid-exam-config-1-questions-*.json
valid-exam-config-3-questions-*.json
valid-exam-config-5-questions-*.json
valid-exam-config-10-questions-*.json
valid-exam-config-20-questions-*.json
valid-exam-config-50-questions-*.json
```

The configuration’s `questions_per_exam` must equal the exam’s actual question
count.

## 5. Finalize, generate variants, and complete

Finalize the exam, generate its variants, and move it to the required completed
or analytics-available state before uploading results.

## 6. Generate the results file

For one known exam:

```powershell
.\scripts\New-WorkflowResultsFile.ps1 -ExamId <exam-id>
```

For every accessible finalized-or-later exam:

```powershell
.\scripts\New-WorkflowTestData.ps1 -AllFinalizedExams
```

Results are written as:

```text
generated/valid-results-<exam-name>-<timestamp>.csv
```

The script reads the exam’s actual roster, variants, generation, answer keys,
and question count. Generated responses use randomized accuracy between 36%
and 96% so analytics are not artificially perfect.

## 7. Upload and verify

Upload the matching `valid-results-<exam-name>-*.csv` for that exact exam, then
open the analytics page.

If the upload reports an expected question list such as `q1 ... q9`, regenerate
the results file for that exam. Do not use the static three-question sample for
an exam with a different question count.

## One-command preparation

To generate the standard rosters, question banks, and exam configurations in one
run:

```powershell
.\scripts\New-WorkflowTestData.ps1
```

Add `-AllFinalizedExams` when exam-aware result files are also needed.
