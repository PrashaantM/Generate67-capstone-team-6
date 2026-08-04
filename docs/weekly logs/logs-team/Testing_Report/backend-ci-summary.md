# Backend CI Test Report

| Field | Value |
|:--|:--|
| Branch | `608/merge` |
| Commit | `41956b3` |
| Actor | `PrashaantM` |
| Event | `pull_request` |
| Python | `3.12` |
| Test outcome | **success** |
| Total coverage | **93.7% (459 missed / 7283 statements)** |
| Run | https://github.com/UBCO-COSC499-S2026/capstone-team-6/actions/runs/30910274356 |

## Coverage by file

| File | Statements | Missing | Coverage |
|:--|--:|--:|--:|
| `app/__init__.py` | 0 | 0 | 100.0% |
| `app/auth_utils.py` | 57 | 2 | 96.5% |
| `app/database.py` | 28 | 3 | 89.3% |
| `app/jwt_utils.py` | 23 | 1 | 95.7% |
| `app/main.py` | 52 | 2 | 96.2% |
| `app/migrations.py` | 33 | 2 | 93.9% |
| `app/name_validation.py` | 12 | 1 | 91.7% |
| `app/parsers/__init__.py` | 0 | 0 | 100.0% |
| `app/parsers/common.py` | 36 | 0 | 100.0% |
| `app/parsers/question_aiken.py` | 84 | 3 | 96.4% |
| `app/parsers/question_blackboard.py` | 114 | 9 | 92.1% |
| `app/parsers/question_csv.py` | 139 | 17 | 87.8% |
| `app/parsers/question_respondus.py` | 315 | 11 | 96.5% |
| `app/parsers/question_respondus_csv.py` | 126 | 12 | 90.5% |
| `app/parsers/respondus_binary.py` | 38 | 2 | 94.7% |
| `app/routers/__init__.py` | 0 | 0 | 100.0% |
| `app/routers/admin.py` | 125 | 32 | 74.4% |
| `app/routers/analysis.py` | 123 | 2 | 98.4% |
| `app/routers/auth.py` | 82 | 0 | 100.0% |
| `app/routers/courses.py` | 200 | 11 | 94.5% |
| `app/routers/exam_presets.py` | 47 | 18 | 61.7% |
| `app/routers/exam_questions.py` | 348 | 39 | 88.8% |
| `app/routers/exams.py` | 350 | 21 | 94.0% |
| `app/routers/exports.py` | 149 | 0 | 100.0% |
| `app/routers/instructor_dashboard.py` | 35 | 0 | 100.0% |
| `app/routers/offering_banks.py` | 41 | 0 | 100.0% |
| `app/routers/question_bank_export.py` | 80 | 3 | 96.2% |
| `app/routers/question_bank_shares.py` | 71 | 2 | 97.2% |
| `app/routers/question_banks.py` | 266 | 11 | 95.9% |
| `app/routers/question_labels.py` | 100 | 4 | 96.0% |
| `app/routers/questions.py` | 246 | 13 | 94.7% |
| `app/routers/reports.py` | 447 | 49 | 89.0% |
| `app/routers/results.py` | 340 | 16 | 95.3% |
| `app/routers/roster.py` | 149 | 7 | 95.3% |
| `app/routers/variant_assignments.py` | 74 | 3 | 95.9% |
| `app/schemas/__init__.py` | 0 | 0 | 100.0% |
| `app/schemas/account_activation.py` | 12 | 0 | 100.0% |
| `app/schemas/admin.py` | 89 | 12 | 86.5% |
| `app/schemas/analysis.py` | 71 | 0 | 100.0% |
| `app/schemas/audit_log.py` | 20 | 0 | 100.0% |
| `app/schemas/auth.py` | 17 | 0 | 100.0% |
| `app/schemas/courses.py` | 122 | 10 | 91.8% |
| `app/schemas/exam_presets.py` | 20 | 0 | 100.0% |
| `app/schemas/exam_questions.py` | 239 | 14 | 94.1% |
| `app/schemas/exams.py` | 96 | 2 | 97.9% |
| `app/schemas/instructor_dashboard.py` | 27 | 0 | 100.0% |
| `app/schemas/offering_banks.py` | 17 | 0 | 100.0% |
| `app/schemas/password_reset.py` | 16 | 0 | 100.0% |
| `app/schemas/question_banks.py` | 127 | 3 | 97.6% |
| `app/schemas/question_labels.py` | 92 | 16 | 82.6% |
| `app/schemas/questions.py` | 248 | 23 | 90.7% |
| `app/schemas/reports.py` | 111 | 0 | 100.0% |
| `app/schemas/results.py` | 46 | 0 | 100.0% |
| `app/schemas/roster.py` | 62 | 4 | 93.5% |
| `app/schemas/variant_assignments.py` | 15 | 0 | 100.0% |
| `app/schemas/variants.py` | 65 | 0 | 100.0% |
| `app/security/password_rules.py` | 9 | 0 | 100.0% |
| `app/security/passwords.py` | 6 | 0 | 100.0% |
| `app/services/__init__.py` | 0 | 0 | 100.0% |
| `app/services/account_activation.py` | 16 | 2 | 87.5% |
| `app/services/audit_log.py` | 8 | 0 | 100.0% |
| `app/services/bank_access.py` | 96 | 21 | 78.1% |
| `app/services/course_access.py` | 16 | 4 | 75.0% |
| `app/services/email_service.py` | 57 | 1 | 98.2% |
| `app/services/exam_analytics.py` | 70 | 1 | 98.6% |
| `app/services/exam_auto_generation.py` | 397 | 16 | 96.0% |
| `app/services/exam_history_lock.py` | 4 | 0 | 100.0% |
| `app/services/god_admin.py` | 35 | 1 | 97.1% |
| `app/services/otp.py` | 27 | 1 | 96.3% |
| `app/services/parametric_exam_construction.py` | 9 | 9 | 0.0% |
| `app/services/password_reset.py` | 19 | 2 | 89.5% |
| `app/services/question_export_builders.py` | 168 | 6 | 96.4% |
| `app/services/question_labels.py` | 108 | 2 | 98.1% |
| `app/services/randomization.py` | 3 | 1 | 66.7% |
| `app/services/roster_enrollment.py` | 94 | 0 | 100.0% |
| `app/services/student_reports.py` | 112 | 4 | 96.4% |
| `app/services/variant_generation.py` | 62 | 2 | 96.8% |
| `app/services/variant_labels.py` | 20 | 0 | 100.0% |
| `app/services/variant_shuffle.py` | 105 | 6 | 94.3% |
| **TOTAL** | **7283** | **459** | **93.7%** |

## Test log tail

```text

tests/test_otp_service.py::test_async_extra_valid_false_is_awaited_and_rejects_match
  /home/runner/work/capstone-team-6/capstone-team-6/backend/tests/test_otp_service.py:127: DeprecationWarning: datetime.datetime.utcnow() is deprecated and scheduled for removal in a future version. Use timezone-aware objects to represent datetimes in UTC: datetime.datetime.now(datetime.UTC).
    now=datetime.utcnow(),

tests/test_variants.py::TestGenerateVariantsValidation::test_accepts_count_without_strategy
  /home/runner/work/capstone-team-6/capstone-team-6/backend/app/routers/exams.py:195: RuntimeWarning: coroutine 'AsyncMockMixin._execute_mock_call' was never awaited
    return dict(row)
  Enable tracemalloc to get traceback where the object was allocated.
  See https://docs.pytest.org/en/stable/how-to/capture-warnings.html#resource-warnings for more info.

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
================================ tests coverage ================================
_______________ coverage: platform linux, python 3.12.13-final-0 _______________

Name                                           Stmts   Miss  Cover   Missing
----------------------------------------------------------------------------
app/__init__.py                                    0      0   100%
app/auth_utils.py                                 57      2    96%   112-113
app/database.py                                   28      3    89%   18, 53, 62
app/jwt_utils.py                                  23      1    96%   13
app/main.py                                       52      2    96%   118, 124
app/migrations.py                                 33      2    94%   29, 51
app/name_validation.py                            12      1    92%   14
app/parsers/__init__.py                            0      0   100%
app/parsers/common.py                             36      0   100%
app/parsers/question_aiken.py                     84      3    96%   119-120, 175
app/parsers/question_blackboard.py               114      9    92%   56, 69-70, 118, 147-148, 174, 196, 277
app/parsers/question_csv.py                      139     17    88%   52, 57, 65, 77, 84, 99, 128-129, 151, 159, 163, 216, 223-224, 270-271, 305
app/parsers/question_respondus.py                315     11    97%   201, 289, 307, 310, 312, 333-334, 362, 366, 436-437
app/parsers/question_respondus_csv.py            126     12    90%   54, 59, 65, 106, 144, 177-178, 223, 243-244, 281-282
app/parsers/respondus_binary.py                   38      2    95%   76-77
app/routers/__init__.py                            0      0   100%
app/routers/admin.py                             125     32    74%   235, 268, 316-352, 380-422, 431-448
app/routers/analysis.py                          123      2    98%   335, 399
app/routers/auth.py                               82      0   100%
app/routers/courses.py                           200     11    94%   269, 445, 533, 674, 752, 804, 909, 915, 926, 980, 996
app/routers/exam_presets.py                       47     18    62%   51-60, 86-96, 114-137
app/routers/exam_questions.py                    348     39    89%   102, 145, 206, 554-579, 592-603, 613-627, 866-867, 944-945, 1478-1507
app/routers/exams.py                             350     21    94%   174, 215, 312, 371, 424, 613, 805, 812, 955-957, 963, 1371, 1373, 1554, 1670, 1675, 1684-1701
app/routers/exports.py                           149      0   100%
app/routers/instructor_dashboard.py               35      0   100%
app/routers/offering_banks.py                     41      0   100%
app/routers/question_bank_export.py               80      3    96%   140, 235-236
app/routers/question_bank_shares.py               71      2    97%   174, 285
app/routers/question_banks.py                    266     11    96%   284, 630, 763, 824, 830-831, 941-947, 971
app/routers/question_labels.py                   100      4    96%   65, 88, 174, 196
app/routers/questions.py                         246     13    95%   195, 234, 410-417, 471, 784, 793, 802, 812, 829, 995, 1023
app/routers/reports.py                           447     49    89%   213, 461, 463, 555, 766-769, 789-791, 806, 969, 1381, 1440, 1624, 1661, 1665, 1768-1796, 1808-1825, 1843-1860, 1876-1892, 1908-1924
app/routers/results.py                           340     16    95%   151, 181, 342, 348, 393, 418, 773-779, 901-914, 1062, 1248, 1251, 1427
app/routers/roster.py                            149      7    95%   164, 171-172, 220-221, 296, 340
app/routers/variant_assignments.py                74      3    96%   80, 92, 168
app/schemas/__init__.py                            0      0   100%
app/schemas/account_activation.py                 12      0   100%
app/schemas/admin.py                              89     12    87%   22, 29, 63-65, 70-72, 85, 91-93
app/schemas/analysis.py                           71      0   100%
app/schemas/audit_log.py                          20      0   100%
app/schemas/auth.py                               17      0   100%
app/schemas/courses.py                           122     10    92%   29, 39, 73, 83, 111, 153, 162-167
app/schemas/exam_presets.py                       20      0   100%
app/schemas/exam_questions.py                    239     14    94%   111, 173-179, 204-212, 277, 324-325
app/schemas/exams.py                              96      2    98%   24, 125
app/schemas/instructor_dashboard.py               27      0   100%
app/schemas/offering_banks.py                     17      0   100%
app/schemas/password_reset.py                     16      0   100%
app/schemas/question_banks.py                    127      3    98%   26, 108, 114
app/schemas/question_labels.py                    92     16    83%   51, 54, 60-63, 72, 74, 88, 94-97, 103, 106, 108
app/schemas/questions.py                         248     23    91%   54, 69, 85, 118, 123, 171, 175, 179, 188, 228, 235, 272, 276, 279-283, 299-304, 315, 323, 326, 384
app/schemas/reports.py                           111      0   100%
app/schemas/results.py                            46      0   100%
app/schemas/roster.py                             62      4    94%   31, 48, 58, 61
app/schemas/variant_assignments.py                15      0   100%
app/schemas/variants.py                           65      0   100%
app/security/password_rules.py                     9      0   100%
app/security/passwords.py                          6      0   100%
app/services/__init__.py                           0      0   100%
app/services/account_activation.py                16      2    88%   19-20
app/services/audit_log.py                          8      0   100%
app/services/bank_access.py                       96     21    78%   68-73, 98, 108, 170-178, 188, 196-210
app/services/course_access.py                     16      4    75%   38-39, 60-61
app/services/email_service.py                     57      1    98%   56
app/services/exam_analytics.py                    70      1    99%   21
app/services/exam_auto_generation.py             397     16    96%   116, 119, 363, 369, 420-421, 428-429, 475, 490, 514-515, 539, 625, 919, 1099
app/services/exam_history_lock.py                  4      0   100%
app/services/god_admin.py                         35      1    97%   32
app/services/otp.py                               27      1    96%   52
app/services/parametric_exam_construction.py       9      9     0%   7-35
app/services/password_reset.py                    19      2    89%   17-18
app/services/question_export_builders.py         168      6    96%   280-281, 338-339, 341-342
app/services/question_labels.py                  108      2    98%   34, 208
app/services/randomization.py                      3      1    67%   6
app/services/roster_enrollment.py                 94      0   100%
app/services/student_reports.py                  112      4    96%   24, 142, 207, 250
app/services/variant_generation.py                62      2    97%   227, 233
app/services/variant_labels.py                    20      0   100%
app/services/variant_shuffle.py                  105      6    94%   101, 119, 148-149, 173, 227
----------------------------------------------------------------------------
TOTAL                                           7283    459    94%
Coverage JSON written to file ../docs/final/ci-cd/backend-coverage.json
1450 passed, 1 skipped, 71 warnings in 40.22s
```
