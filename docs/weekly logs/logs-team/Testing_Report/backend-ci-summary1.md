# Backend CI Test Report

| Field | Value |
|:--|:--|
| Branch | `710/merge` |
| Commit | `3fb0ad6` |
| Actor | `PrashaantM` |
| Event | `pull_request` |
| Python | `3.12` |
| Test outcome | **success** |
| Total coverage | **93.9% (593 missed / 9785 statements)** |
| Run | https://github.com/UBCO-COSC499-S2026/capstone-team-6/actions/runs/31363182858 |

## Coverage by file

| File | Statements | Missing | Coverage |
|:--|--:|--:|--:|
| `app/__init__.py` | 0 | 0 | 100.0% |
| `app/auth_utils.py` | 60 | 2 | 96.7% |
| `app/course_code_validation.py` | 31 | 0 | 100.0% |
| `app/database.py` | 28 | 3 | 89.3% |
| `app/jwt_utils.py` | 23 | 1 | 95.7% |
| `app/main.py` | 78 | 4 | 94.9% |
| `app/migrations.py` | 37 | 5 | 86.5% |
| `app/name_validation.py` | 23 | 1 | 95.7% |
| `app/parsers/__init__.py` | 0 | 0 | 100.0% |
| `app/parsers/common.py` | 36 | 0 | 100.0% |
| `app/parsers/question_aiken.py` | 84 | 3 | 96.4% |
| `app/parsers/question_blackboard.py` | 114 | 9 | 92.1% |
| `app/parsers/question_import_dispatch.py` | 77 | 5 | 93.5% |
| `app/parsers/question_respondus.py` | 343 | 11 | 96.8% |
| `app/parsers/question_respondus_csv.py` | 146 | 12 | 91.8% |
| `app/parsers/respondus_binary.py` | 38 | 2 | 94.7% |
| `app/routers/__init__.py` | 0 | 0 | 100.0% |
| `app/routers/admin.py` | 231 | 74 | 68.0% |
| `app/routers/admin_retention.py` | 48 | 28 | 41.7% |
| `app/routers/analysis.py` | 106 | 0 | 100.0% |
| `app/routers/auth.py` | 115 | 5 | 95.7% |
| `app/routers/courses.py` | 398 | 36 | 91.0% |
| `app/routers/exam_presets.py` | 47 | 18 | 61.7% |
| `app/routers/exam_questions.py` | 365 | 37 | 89.9% |
| `app/routers/exams.py` | 411 | 14 | 96.6% |
| `app/routers/exports.py` | 547 | 11 | 98.0% |
| `app/routers/grading.py` | 155 | 6 | 96.1% |
| `app/routers/instructor_dashboard.py` | 39 | 0 | 100.0% |
| `app/routers/question_bank_export.py` | 92 | 3 | 96.7% |
| `app/routers/question_bank_shares.py` | 83 | 2 | 97.6% |
| `app/routers/question_banks.py` | 227 | 5 | 97.8% |
| `app/routers/question_labels.py` | 100 | 4 | 96.0% |
| `app/routers/questions.py` | 290 | 12 | 95.9% |
| `app/routers/reports.py` | 506 | 8 | 98.4% |
| `app/routers/results.py` | 396 | 19 | 95.2% |
| `app/routers/roster.py` | 161 | 9 | 94.4% |
| `app/routers/variant_assignments.py` | 63 | 1 | 98.4% |
| `app/schemas/__init__.py` | 0 | 0 | 100.0% |
| `app/schemas/account_activation.py` | 26 | 0 | 100.0% |
| `app/schemas/admin.py` | 93 | 12 | 87.1% |
| `app/schemas/admin_retention.py` | 86 | 0 | 100.0% |
| `app/schemas/analysis.py` | 79 | 0 | 100.0% |
| `app/schemas/audit_log.py` | 28 | 0 | 100.0% |
| `app/schemas/auth.py` | 26 | 0 | 100.0% |
| `app/schemas/courses.py` | 207 | 13 | 93.7% |
| `app/schemas/exam_presets.py` | 20 | 0 | 100.0% |
| `app/schemas/exam_questions.py` | 246 | 14 | 94.3% |
| `app/schemas/exams.py` | 116 | 0 | 100.0% |
| `app/schemas/grading.py` | 125 | 0 | 100.0% |
| `app/schemas/instructor_dashboard.py` | 27 | 0 | 100.0% |
| `app/schemas/password_reset.py` | 16 | 0 | 100.0% |
| `app/schemas/question_banks.py` | 140 | 3 | 97.9% |
| `app/schemas/question_labels.py` | 92 | 16 | 82.6% |
| `app/schemas/questions.py` | 274 | 23 | 91.6% |
| `app/schemas/reports.py` | 117 | 0 | 100.0% |
| `app/schemas/results.py` | 47 | 0 | 100.0% |
| `app/schemas/roster.py` | 62 | 4 | 93.5% |
| `app/schemas/variant_assignments.py` | 16 | 0 | 100.0% |
| `app/schemas/variants.py` | 99 | 0 | 100.0% |
| `app/security/password_rules.py` | 14 | 0 | 100.0% |
| `app/security/passwords.py` | 11 | 3 | 72.7% |
| `app/services/__init__.py` | 0 | 0 | 100.0% |
| `app/services/account_activation.py` | 16 | 2 | 87.5% |
| `app/services/audit_log.py` | 10 | 0 | 100.0% |
| `app/services/bank_access.py` | 96 | 21 | 78.1% |
| `app/services/course_access.py` | 42 | 7 | 83.3% |
| `app/services/email_service.py` | 62 | 2 | 96.8% |
| `app/services/exam_access.py` | 17 | 2 | 88.2% |
| `app/services/exam_analytics.py` | 166 | 3 | 98.2% |
| `app/services/exam_auto_generation.py` | 456 | 22 | 95.2% |
| `app/services/exam_history_lock.py` | 4 | 0 | 100.0% |
| `app/services/god_admin.py` | 35 | 1 | 97.1% |
| `app/services/legal_notice.py` | 4 | 0 | 100.0% |
| `app/services/manual_grading.py` | 46 | 4 | 91.3% |
| `app/services/otp.py` | 28 | 1 | 96.4% |
| `app/services/parametric_exam_construction.py` | 9 | 9 | 0.0% |
| `app/services/password_reset.py` | 19 | 2 | 89.5% |
| `app/services/question_bank_history.py` | 13 | 0 | 100.0% |
| `app/services/question_export_builders.py` | 430 | 28 | 93.5% |
| `app/services/question_labels.py` | 108 | 3 | 97.2% |
| `app/services/randomization.py` | 3 | 1 | 66.7% |
| `app/services/rich_text.py` | 100 | 1 | 99.0% |
| `app/services/roster_enrollment.py` | 140 | 7 | 95.0% |
| `app/services/student_identity.py` | 27 | 0 | 100.0% |
| `app/services/student_pii_retention.py` | 157 | 27 | 82.8% |
| `app/services/student_reports.py` | 82 | 2 | 97.6% |
| `app/services/term_dates.py` | 43 | 1 | 97.7% |
| `app/services/variant_generation.py` | 82 | 3 | 96.3% |
| `app/services/variant_labels.py` | 20 | 0 | 100.0% |
| `app/services/variant_shuffle.py` | 105 | 6 | 94.3% |
| **TOTAL** | **9785** | **593** | **93.9%** |

## Test log tail

```text
.............................................                            [100%]
================================ tests coverage ================================
_______________ coverage: platform linux, python 3.12.13-final-0 _______________

Name                                           Stmts   Miss  Cover   Missing
----------------------------------------------------------------------------
app/__init__.py                                    0      0   100%
app/auth_utils.py                                 60      2    97%   128-129
app/course_code_validation.py                     31      0   100%
app/database.py                                   28      3    89%   18, 53, 62
app/jwt_utils.py                                  23      1    96%   13
app/main.py                                       78      4    95%   118-120, 195, 201
app/migrations.py                                 37      5    86%   29, 51, 86-90
app/name_validation.py                            23      1    96%   36
app/parsers/__init__.py                            0      0   100%
app/parsers/common.py                             36      0   100%
app/parsers/question_aiken.py                     84      3    96%   119-120, 175
app/parsers/question_blackboard.py               114      9    92%   56, 69-70, 118, 147-148, 174, 196, 277
app/parsers/question_import_dispatch.py           77      5    94%   61, 67-68, 95-96
app/parsers/question_respondus.py                343     11    97%   235, 349, 376, 379, 381, 403-404, 432, 436, 511-512
app/parsers/question_respondus_csv.py            146     12    92%   86, 91, 97, 138, 184, 218-219, 268, 293-294, 337-338
app/parsers/respondus_binary.py                   38      2    95%   76-77
app/routers/__init__.py                            0      0   100%
app/routers/admin.py                             231     74    68%   51, 245-283, 291-300, 310-344, 353-373, 382-398, 430, 463, 511-547, 575-617, 626-643
app/routers/admin_retention.py                    48     28    42%   40-42, 51-62, 80-93, 105-111, 129-143
app/routers/analysis.py                          106      0   100%
app/routers/auth.py                              115      5    96%   323, 421-422, 509-510
app/routers/courses.py                           398     36    91%   430-431, 473, 661, 779, 818, 1081-1086, 1149, 1246, 1303, 1572, 1581, 1597, 1664-1677, 1734, 1740, 1757, 1842-1888, 1937, 2055, 2126, 2148, 2172
app/routers/exam_presets.py                       47     18    62%   51-60, 86-96, 114-137
app/routers/exam_questions.py                    365     37    90%   86, 144, 164, 212, 588-613, 647-661, 975-976, 1058-1059, 1612-1641
app/routers/exams.py                             411     14    97%   522, 590, 606, 643, 842, 1064, 1071, 1244-1246, 1252, 1737, 1739, 2038
app/routers/exports.py                           547     11    98%   102, 104, 532-534, 542, 553-554, 635-636, 657
app/routers/grading.py                           155      6    96%   289, 424, 573, 800, 808, 932
app/routers/instructor_dashboard.py               39      0   100%
app/routers/question_bank_export.py               92      3    97%   175, 281-282
app/routers/question_bank_shares.py               83      2    98%   178, 331
app/routers/question_banks.py                    227      5    98%   245, 628, 802, 901, 1085
app/routers/question_labels.py                   100      4    96%   65, 88, 174, 196
app/routers/questions.py                         290     12    96%   209, 248, 429-435, 476, 929, 938, 947, 957, 974, 1208, 1236
app/routers/reports.py                           506      8    98%   106, 113, 655, 1131, 1529, 1812, 1934, 1941
app/routers/results.py                           396     19    95%   162, 192, 228, 359, 365, 410, 435, 751, 838-844, 953-966, 1175, 1446, 1449, 1478, 1657
app/routers/roster.py                            161      9    94%   124, 168, 175-176, 224-225, 233, 312, 373
app/routers/variant_assignments.py                63      1    98%   125
app/schemas/__init__.py                            0      0   100%
app/schemas/account_activation.py                 26      0   100%
app/schemas/admin.py                              93     12    87%   22, 29, 63-65, 70-72, 85, 91-93
app/schemas/admin_retention.py                    86      0   100%
app/schemas/analysis.py                           79      0   100%
app/schemas/audit_log.py                          28      0   100%
app/schemas/auth.py                               26      0   100%
app/schemas/courses.py                           207     13    94%   39, 73, 83, 127, 168, 177-182, 248, 274, 285, 322
app/schemas/exam_presets.py                       20      0   100%
app/schemas/exam_questions.py                    246     14    94%   129, 191-197, 222-230, 301, 348-349
app/schemas/exams.py                             116      0   100%
app/schemas/grading.py                           125      0   100%
app/schemas/instructor_dashboard.py               27      0   100%
app/schemas/password_reset.py                     16      0   100%
app/schemas/question_banks.py                    140      3    98%   26, 108, 114
app/schemas/question_labels.py                    92     16    83%   51, 54, 60-63, 72, 74, 88, 94-97, 103, 106, 108
app/schemas/questions.py                         274     23    92%   75, 90, 106, 139, 144, 207, 211, 215, 224, 267, 279, 316, 320, 323-327, 343-348, 359, 367, 370, 441
app/schemas/reports.py                           117      0   100%
app/schemas/results.py                            47      0   100%
app/schemas/roster.py                             62      4    94%   31, 48, 58, 61
app/schemas/variant_assignments.py                16      0   100%
app/schemas/variants.py                           99      0   100%
app/security/password_rules.py                    14      0   100%
app/security/passwords.py                         11      3    73%   23, 31-33
app/services/__init__.py                           0      0   100%
app/services/account_activation.py                16      2    88%   19-20
app/services/audit_log.py                         10      0   100%
app/services/bank_access.py                       96     21    78%   68-73, 98, 108, 170-178, 188, 196-210
app/services/course_access.py                     42      7    83%   46-47, 67, 78, 115, 158-159
app/services/email_service.py                     62      2    97%   56, 149
app/services/exam_access.py                       17      2    88%   82, 92
app/services/exam_analytics.py                   166      3    98%   77, 449, 487
app/services/exam_auto_generation.py             456     22    95%   188, 191, 517, 523, 606-607, 615, 617-618, 648-649, 667, 671, 685, 689, 714-715, 743, 829, 971, 1144, 1332
app/services/exam_history_lock.py                  4      0   100%
app/services/god_admin.py                         35      1    97%   32
app/services/legal_notice.py                       4      0   100%
app/services/manual_grading.py                    46      4    91%   55, 61, 132, 191
app/services/otp.py                               28      1    96%   52
app/services/parametric_exam_construction.py       9      9     0%   7-35
app/services/password_reset.py                    19      2    89%   17-18
app/services/question_bank_history.py             13      0   100%
app/services/question_export_builders.py         430     28    93%   147, 190, 271-272, 333-334, 475-476, 615, 617, 708, 785-789, 793-796, 799-802, 875-876, 878-879
app/services/question_labels.py                  108      3    97%   34, 106, 208
app/services/randomization.py                      3      1    67%   6
app/services/rich_text.py                        100      1    99%   146
app/services/roster_enrollment.py                140      7    95%   89, 170, 190, 231, 301, 312, 445
app/services/student_identity.py                  27      0   100%
app/services/student_pii_retention.py            157     27    83%   262-263, 267-274, 279, 282-283, 299, 351, 387, 397, 468-477, 491, 518-519, 566-625
app/services/student_reports.py                   82      2    98%   24, 142
app/services/term_dates.py                        43      1    98%   62
app/services/variant_generation.py                82      3    96%   285, 288, 291
app/services/variant_labels.py                    20      0   100%
app/services/variant_shuffle.py                  105      6    94%   101, 119, 148-149, 173, 227
----------------------------------------------------------------------------
TOTAL                                           9785    593    94%
Coverage JSON written to file ../docs/final/ci-cd/backend-coverage.json
1988 passed, 1 skipped in 154.86s (0:02:34)
```
