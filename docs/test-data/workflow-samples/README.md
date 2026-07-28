# End-to-end workflow samples

Use these files in order: create the course/offering, import the question bank, add roster students, create an exam, attach questions, finalize/generate variants, then upload results. Files are deliberately split into `valid` and `invalid` cases so each failure can be tested independently.

| Workflow step | Valid input | Invalid input | Expected invalid result |
|---|---|---|---|
| Course metadata | `valid-course.json` | `invalid-course.json` | Name contains unsupported `<` and exceeds the display-name limit. |
| Question-bank import | `valid-question-bank.csv` | `invalid-question-bank.csv` | Duplicate option text and an invalid correct label are rejected. |
| AIKEN question-bank import | `valid-question-bank-aiken.txt` | `invalid-question-bank-aiken.txt` | Missing answer marker / invalid answer label is rejected. |
| Respondus question-bank import | `valid-question-bank-respondus.csv` | `invalid-question-bank-respondus.csv` | Unsupported type and malformed correct-answer field are rejected. |
| Blackboard question-bank import | `valid-question-bank-blackboard.txt` | `invalid-question-bank-blackboard.txt` | Missing correctness marker is rejected. |
| Roster import | `valid-roster.csv` | `invalid-roster.csv` | Duplicate student number and invalid email are rejected atomically. |
| Exam configuration | `valid-exam-config.json` | `invalid-exam-config.json` | Difficulty totals do not equal the requested question count. |
| Results import | `valid-results.csv` | `invalid-results.csv` | Unknown student, ambiguous variant label, and invalid answer are reported by row. |

The results samples assume the exam has two generations with variant label `1`, and that student `100001` is enrolled in the selected offering. Replace generated `variant_id`/`generation_id` values with those returned by the application when testing identifier-based imports.
