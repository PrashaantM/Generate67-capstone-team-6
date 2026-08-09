E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
_______________________________________________________ ERROR at setup of test_pending_instructor_cannot_login ________________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
__________________________________________ ERROR at setup of test_password_reset_confirm_success_and_login_with_new_password __________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
_____________________________________________________ ERROR at setup of test_password_reset_confirm_expired_code ______________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
_____________________________________________ ERROR at setup of test_password_reset_confirm_locks_out_after_max_attempts ______________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
________________________________________________ ERROR at setup of test_password_reset_stores_hashed_otp_not_plaintext ________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
_______________________________________________ ERROR at setup of test_concurrent_password_resets_for_multiple_accounts _______________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
________________________________________________ ERROR at setup of test_confirm_rejects_cross_account_otp_substitution ________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
_____________________________________________ ERROR at setup of test_new_password_reset_request_invalidates_previous_otp ______________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
_________________________________________________________ ERROR at setup of test_used_otp_cannot_be_replayed __________________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
____________________________________________ ERROR at setup of test_password_reset_confirm_rejects_password_without_digit _____________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
____________________________________________ ERROR at setup of test_password_reset_confirm_rejects_password_without_letter ____________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
_________________________________________ ERROR at setup of test_password_reset_confirm_rejects_non_json_form_encoded_request _________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
_______________________________________________________ ERROR at setup of test_question_bank_table_exists_in_db _______________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
__________________________________________________ ERROR at setup of test_question_bank_question_table_exists_in_db ___________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
______________________________________________________ ERROR at setup of test_offering_roster_table_exists_in_db ______________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
________________________________________________________________ ERROR at setup of test_ta_login_works ________________________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
______________________________________________________ ERROR at setup of test_instructor_owner_can_invite_new_ta ______________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
____________________________________________________________ ERROR at setup of test_admin_cannot_invite_ta ____________________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
___________________________________________________ ERROR at setup of test_ta_cannot_create_course_or_access_banks ____________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
_____________________________________________ ERROR at setup of test_ta_access_is_offering_scoped_granular_and_read_only ______________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
________________________________________________ ERROR at setup of test_student_variant_assignment_table_exists_in_db _________________________________________________

>   ???

/workspace/backend/tests/conftest.py:85: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

conn = <connection object at 0xffffa9e77740; dsn: 'user=mcq_user password=xxx dbname=mcq_platform host=db port=5432', closed: 0>

>   ???
E   psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
E   DETAIL:  Failing row contains (4508, 4004, 2, Demo Similarity Exam, 2026-08-09, Demo exam for result upload and analysis., 5.00, finalized, 2026-08-09 12:36:17.821025, null, null, null).
E   CONTEXT:  SQL statement "INSERT INTO exam (offering_id, created_by_user_id, exam_title, exam_date, instructions, total_marks, status)
E       VALUES (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE, 'Demo exam for result upload and analysis.', 5, 'finalized')
E       RETURNING exam_id"
E   PL/pgSQL function inline_code_block line 69 at SQL statement

/workspace/backend/tests/conftest.py:63: CheckViolation
========================================================================== warnings summary ===========================================================================
../usr/local/lib/python3.12/site-packages/passlib/utils/__init__.py:854
  /usr/local/lib/python3.12/site-packages/passlib/utils/__init__.py:854: DeprecationWarning: 'crypt' is deprecated and slated for removal in Python 3.13
    from crypt import crypt as _crypt

../usr/local/lib/python3.12/site-packages/reportlab/lib/rl_safe_eval.py:12
  /usr/local/lib/python3.12/site-packages/reportlab/lib/rl_safe_eval.py:12: DeprecationWarning: ast.NameConstant is deprecated and will be removed in Python 3.14; use ast.Constant instead
    haveNameConstant = hasattr(ast,'NameConstant')

tests/test_auth_utils.py::test_decode_token_expired
tests/test_auth_utils.py::test_get_current_user_expired
tests/test_jwt_utils.py::test_create_token_valid
tests/test_jwt_utils.py::test_decode_token_valid
tests/test_jwt_utils.py::test_decode_token_expired
tests/test_login.py::test_admin_login
  /usr/local/lib/python3.12/site-packages/jose/jwt.py:311: DeprecationWarning: datetime.datetime.utcnow() is deprecated and scheduled for removal in a future version. Use timezone-aware objects to represent datetimes in UTC: datetime.datetime.now(datetime.UTC).
    now = timegm(datetime.utcnow().utctimetuple())

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
======================================================================= short test summary info =======================================================================
ERROR tests/integration/test_backend_requirements_workflow.py::test_complete_backend_requirements_workflow - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_course_archive_cascade_integration.py::test_unarchive_course_restores_only_cascade_archived_offerings - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_database.py::test_database_integration_persists_row - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_empty_workflow_states.py::test_connected_empty_workflow_returns_stable_responses - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_validate_question_pool_reports_availability - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_validate_question_pool_fails_without_linked_pools - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_select_questions_respects_distribution - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_select_questions_is_deterministic_with_seed - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_attaches_questions_updates_usage_and_syncs_total_marks - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_uses_question_points_over_the_difficulty_default - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_marks_by_difficulty_override_wins_over_points - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_accounts_for_mandatory_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_regeneration_closes_numbering_gaps_before_adding_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_regeneration_pushes_excluded_question_after_included_ones - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_total_marks_excludes_excluded_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_raises_when_insufficient_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_raises_without_construction_config - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_does_not_inflate_usage_on_duplicate_attach - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_preserves_questions_when_selection_fails_with_clear - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_auto_generate_rolls_back_when_mutation_fails_mid_transaction - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::TestReconciliation::test_growth_reincludes_then_fills_from_pool - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::TestReconciliation::test_apply_reconciliation_updates_exam_total_marks - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::TestReconciliation::test_shrink_refuses_to_exclude_a_mandatory_row - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::TestReconciliation::test_cap_shortfall_leaves_state_unchanged - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::TestReconciliation::test_valid_subset_within_capacity_succeeds - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::TestReconciliation::test_capacity_counts_excluded_questions_without_a_linked_pool - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::TestReconciliation::test_renumbering_invariant_holds_after_reconciliation - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::TestReconciliation::test_reincluded_rows_keep_prior_marks - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_auto_generation_integration.py::test_preview_reconciliation_reports_reincludable_and_shortfall - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_coverage_count_integration.py::test_coverage_zero_when_question_not_on_any_exam - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_coverage_count_integration.py::test_coverage_increments_when_attached_to_two_exams - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_coverage_count_integration.py::test_coverage_decrements_when_detached - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_coverage_count_integration.py::test_archived_exam_does_not_count_toward_coverage - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_coverage_count_integration.py::test_excluded_exam_question_does_not_count_toward_coverage - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_management.py::test_list_exams_returns_created_exam - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_management.py::test_get_exam_returns_exam_details - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_management.py::test_update_exam_persists_changes - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_management.py::test_archive_exam_sets_archived_status - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_management.py::test_list_exams_filters_by_archived_status - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_management.py::test_other_instructor_cannot_view_exam - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_management.py::test_reorder_exam_questions_returns_200_against_postgres - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_management.py::test_edited_duplicate_clones_question_options_and_bank_membership - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_parameter_history_timestamptz_integration.py::test_migration_keeps_existing_naive_values_at_the_same_utc_instant - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_parameter_history_timestamptz_integration.py::test_rerunning_the_migration_does_not_shift_stored_instants - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_parameter_history_timestamptz_integration.py::test_rerunning_the_migration_is_safe_on_a_non_utc_session - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_parameter_history_timestamptz_integration.py::test_new_rows_get_a_timezone_aware_changed_at - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exam_parameter_history_timestamptz_integration.py::test_api_serializes_changed_at_with_an_offset - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_pdf_returns_200 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_pdf_content_type - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_pdf_content_disposition - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_pdf_body_is_valid_pdf - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_docx_returns_200 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_docx_content_type - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_docx_content_disposition - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_docx_body_is_valid_zip - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_all_variants_independently - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_pdf_unauthenticated_returns_403 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_docx_unauthenticated_returns_403 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_pdf_wrong_instructor_returns_404 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_docx_wrong_instructor_returns_404 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_pdf_nonexistent_variant_returns_404 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_pdf_wrong_exam_id_returns_404 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_original_pdf_returns_200 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_original_pdf_content_disposition - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_original_docx_returns_200 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_original_does_not_require_generated_variants - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_original_wrong_instructor_returns_404 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_exports_integration.py::test_export_original_unauthenticated_returns_403 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_history_concurrency.py::test_regeneration_and_assignment_upsert_are_serialized - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_history_concurrency.py::test_concurrent_result_uploads_are_serialized - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_history_concurrency.py::test_concurrent_question_bank_archive_writes_one_audit_record - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_history_concurrency.py::test_concurrent_archive_requests_are_serialized - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_history_concurrency.py::test_concurrent_unarchive_requests_are_serialized - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_history_concurrency.py::test_concurrent_course_archive_and_bank_import_are_serialized - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_dashboard_integration.py::test_dashboard_empty_state - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_dashboard_integration.py::test_dashboard_counts_are_correct - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_dashboard_integration.py::test_dashboard_upcoming_exam_excludes_past - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_dashboard_integration.py::test_dashboard_isolation_between_instructors - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_dashboard_integration.py::test_dashboard_bank_question_count_excludes_archived - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_dashboard_integration.py::test_dashboard_requires_instructor_auth - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_dashboard_integration.py::test_dashboard_rejects_admin_role - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_upcoming_exams_integration.py::test_upcoming_empty_for_new_instructor - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_upcoming_exams_integration.py::test_upcoming_excludes_past_exams - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_upcoming_exams_integration.py::test_upcoming_excludes_archived_exams - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_upcoming_exams_integration.py::test_upcoming_exams_in_chronological_order - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_upcoming_exams_integration.py::test_upcoming_today_exam_is_in_progress - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_upcoming_exams_integration.py::test_upcoming_future_exam_is_scheduled - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_upcoming_exams_integration.py::test_upcoming_isolation_between_instructors - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_upcoming_exams_integration.py::test_upcoming_requires_auth - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_instructor_upcoming_exams_integration.py::test_upcoming_date_format_is_iso - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_creates_independent_bank_with_default_name - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_keeps_identical_content_questions_correctly_separated - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_does_not_mutate_the_source_bank - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_honors_explicit_new_name - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_rejects_name_collision_in_target_course - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_auto_name_appends_suffix_on_collision - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_rejects_bank_from_a_course_the_caller_does_not_own - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_rejects_source_bank_owned_by_another_instructor - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_allows_a_collaborator_to_copy_their_own_bank - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_rejects_same_source_and_target_course - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_rejects_empty_bank - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_rejects_archived_target_course - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_auto_name_fits_varchar_200_for_a_max_length_source_name - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_rejects_missing_bank - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_allowed_via_bank_share_at_edit[edit] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_rejects_view_only_share - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_duplicate_rejects_bank_with_no_share_and_no_course_access - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_detail_reports_full_rights_for_the_owner - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_detail_reports_rights_matching_the_share_permission[view-False-False-False] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_detail_reports_rights_matching_the_share_permission[edit-True-True-False] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_duplication_integration.py::test_detail_rejects_bank_with_no_share_and_no_course_access - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_exports_active_questions_as_aiken_by_default - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_status_all_includes_archived_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_respondus_csv_extension_returns_csv_content_type - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_rejects_non_txt_extension_for_aiken - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_printable_pdf_returns_pdf_content - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_printable_docx_returns_docx_content_type - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_rejects_default_txt_extension_for_printable - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_rejects_pdf_extension_for_respondus - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_returns_404_for_a_bank_owned_by_another_instructor - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_returns_200_for_a_bank_only_shared_via_question_bank_share - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_excludes_banks_with_no_exportable_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_rejects_when_every_selected_bank_is_empty - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_zips_one_file_per_bank_named_after_the_course - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_zips_printable_pdf_files - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_returns_404_when_any_bank_is_not_owned - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_succeeds_when_all_banks_are_shared_via_question_bank_share - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_rejects_malformed_bank_ids - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_rejects_bank_from_a_different_course - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_without_course_id_nests_banks_by_course_folder - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_export_integration.py::test_bulk_export_without_course_id_returns_404_for_a_bank_not_owned - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_rename_bank_records_field_level_history - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_archive_bank_records_status_history - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_question_create_update_archive_record_history - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_answer_options_only_edit_records_history - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_history_hides_share_entries_from_non_share_managers - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_history_orders_same_transaction_diffs_numerically_not_lexically - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_share_add_update_remove_record_history - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_history_ordered_most_recent_first - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_tag_and_label_changes_are_merged_into_history - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_history_pagination_limit_and_offset - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_bank_history_integration.py::test_history_write_failure_rolls_back_bank_rename - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::test_list_question_banks_question_count_excludes_archived - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::test_list_question_banks_share_count_defaults_to_zero - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::test_list_question_banks_share_count_reflects_active_shares - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::test_list_question_banks_includes_access_flags_for_course_owner - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::test_import_rolls_back_entirely_when_bank_stat_recalculation_fails - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::test_import_txt_with_undetectable_format_is_rejected_without_creating_a_bank[tricky_4_aiken_mistyped_answers.txt] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::test_import_txt_with_undetectable_format_is_rejected_without_creating_a_bank[tricky_6_blackboard_spaces_not_tabs.txt] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::test_import_txt_with_undetectable_format_is_rejected_without_creating_a_bank[tricky_8_ambiguous.txt] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::TestRespondusImportPersistence::test_csv_import_persists_options_and_correctness - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::TestRespondusImportPersistence::test_rtf_import_persists_options_and_correctness - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_banks_integration.py::TestRespondusImportPersistence::test_docx_import_persists_options_and_correctness - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_returns_empty_list_when_question_not_used_on_any_exam - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_returns_exam_metadata_with_no_results_uploaded - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_orders_multiple_exams_by_date_descending - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_excludes_archived_exam - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_excludes_question_marked_excluded_on_exam - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_computes_correct_percentage_from_student_responses - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_returns_404_for_unknown_question - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_returns_404_when_not_owner - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_shared_view_only_instructor_does_not_see_exam_usage_from_a_course_they_cant_access - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_exam_usage_integration.py::test_requires_authentication - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_label_history_timestamptz_integration.py::test_migration_keeps_existing_naive_values_at_the_same_utc_instant - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_label_history_timestamptz_integration.py::test_rerunning_the_migration_is_safe_on_a_non_utc_session - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_label_history_timestamptz_integration.py::test_new_rows_get_a_timezone_aware_changed_at - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_label_history_timestamptz_integration.py::test_api_serializes_changed_at_with_an_offset - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_create_label_returns_usage_count_zero - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_create_label_prevents_duplicate_names_in_course - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_list_course_labels_returns_created_labels - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_update_label_renames_and_recolors - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_update_label_rejects_rename_to_existing_name - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_update_label_clears_color_with_explicit_null - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_delete_label_removes_it_from_management_list - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_assign_label_returns_updated_label_list - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_assigning_same_label_twice_is_idempotent - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_assign_label_increments_usage_count - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_remove_label_returns_updated_label_list - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_remove_label_decrements_usage_count - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_remove_unassigned_label_returns_404 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_list_question_labels_reflects_assignments - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_list_questions_filters_by_single_label - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_list_questions_filters_by_multiple_labels_match_any - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_list_questions_filters_by_multiple_labels_match_all - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_list_questions_match_all_tolerates_duplicate_label_ids - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_collaborator_can_manage_course_labels - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_collaborator_can_assign_and_remove_question_labels - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_create_question_rejects_a_label_id_from_another_course - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_create_question_rejects_a_nonexistent_label_id - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_update_question_rejects_a_label_id_from_another_course - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_update_question_rejects_replacement_with_only_a_foreign_course_label - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_update_question_rejects_replacement_with_only_a_nonexistent_label - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_update_question_rejects_replacement_with_mixed_valid_and_invalid_labels - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_update_question_combining_label_ids_with_another_field_succeeds - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_assign_label_on_archived_question_returns_409 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_shared_question_label_isolation_across_courses - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_shared_question_label_history_isolated_across_courses - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_same_instructor_bank_scoped_routes_use_the_requesting_banks_course - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_archived_course_permits_label_reads - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_archived_course_blocks_label_creation - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_archived_course_blocks_label_update - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_archived_course_blocks_label_deletion - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_archived_course_blocks_question_label_assignment - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_archived_course_blocks_question_label_removal - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_duplicate_label_assignment_does_not_double_log_audit - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_labels_integration.py::test_delete_label_writes_removed_history_for_active_assignment - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_tags_integration.py::test_add_tag_returns_updated_tag_list - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_tags_integration.py::test_adding_same_tag_twice_is_idempotent - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_tags_integration.py::test_remove_tag_returns_updated_tag_list - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_tags_integration.py::test_remove_unknown_tag_returns_404 - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_tags_integration.py::test_tag_history_records_add_and_remove_in_order - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_question_tags_integration.py::test_list_questions_filters_by_tag - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_result_import.py::test_result_import_grades_shuffled_variant_and_persists_blank_answer - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_results_import_versioning.py::test_result_import_rejects_ambiguous_variant_label_after_second_generation - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_results_import_versioning.py::test_result_import_resolves_older_generation_via_generation_id - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_results_import_versioning.py::test_result_import_uses_csv_variant_id_and_ignores_assignment - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_share_workflow_demo_integration.py::test_instructor2_view_share_lists_demo_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_share_workflow_demo_integration.py::test_instructor2_view_share_bank_detail_is_read_only - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_share_workflow_demo_integration.py::test_instructor2_view_share_appears_in_shared_with_me - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_share_workflow_demo_integration.py::test_instructor2_view_share_cannot_mutate_demo_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_share_workflow_demo_integration.py::test_instructor2_gains_edit_access_after_permission_upgrade - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_share_workflow_demo_integration.py::test_co_instructor_view_share_cannot_edit_despite_course_access - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_edit_or_manage_share_can_create_question[edit] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_edit_or_manage_share_can_update_question[edit] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_edit_or_manage_share_can_archive_question[edit] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_edit_or_manage_share_can_tag_question[edit] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_view_or_copy_share_cannot_create_question[view] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_view_or_copy_share_cannot_update_question[view] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_view_or_copy_share_cannot_archive_question[view] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_view_or_copy_share_cannot_tag_question[view] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_any_share_permission_can_read_tag_history[view] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_any_share_permission_can_read_tag_history[edit] - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_shared_bank_question_crud_integration.py::test_access_is_removed_immediately_after_share_revocation - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_create_short_answer_stores_hidden_accepted_answers - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_create_cloze_with_blank_keys - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_short_answer_not_in_exam_available_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_update_short_answer_replaces_accepted_answers - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_reject_type_change_without_replacement_answers - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_reject_mixed_accepted_answers_and_mc_options - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_cloze_patch_without_question_type_still_enforces_blank_key_rule - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_duplicate_preserves_short_answer_and_cloze_fields - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_export_skips_short_answer_instead_of_emitting_mc - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_short_answer_cloze_integration.py::test_auto_generate_skips_short_answer_and_cloze_in_pools - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_variant_generation.py::test_generate_variants_persists_rows - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_variant_generation.py::test_generate_variants_rejects_draft_exam - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_variant_generation.py::test_generate_variants_appends_new_generation - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_variant_generation.py::test_generate_variants_unique_question_orders - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_variant_generation.py::test_generate_variants_preserves_correct_answer_option_id - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_variant_generation.py::test_generate_variants_persists_answer_option_mappings - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_variant_generation.py::test_generate_variants_rejects_exam_without_questions - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/integration/test_variant_generation.py::test_generate_variants_rejects_impossible_unique_variant_count - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_account_activation.py::test_activation_confirm_success_and_login_with_new_password - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_account_activation.py::test_activation_confirm_invalid_code - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_account_activation.py::test_activation_confirm_expired_code - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_account_activation.py::test_activation_confirm_locks_out_after_max_attempts - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_account_activation.py::test_activation_confirm_already_activated_account_rejected - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_account_activation.py::test_activation_confirm_rejects_short_password - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_account_activation.py::test_activation_confirm_rejects_malformed_code - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_admin_stats.py::test_activated_instructor_with_no_login_counts_as_active - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_admin_stats.py::test_unactivated_instructor_counts_as_pending - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_admin_stats.py::test_inactive_instructor_counts_as_inactive_regardless_of_activation - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log.py::test_login_success_writes_audit_log - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log.py::test_login_failure_unknown_email_writes_audit_log - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log.py::test_login_failure_wrong_password_writes_audit_log - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log.py::test_login_failure_inactive_account_writes_audit_log - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log.py::test_admin_create_instructor_writes_audit_log - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log.py::test_admin_audit_logs_shows_recent_logins_for_multiple_accounts - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log_database.py::test_audit_log_table_exists_in_db - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log_stress.py::test_many_users_login_events_appear_in_time_filtered_audit - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log_stress.py::test_concurrent_logins_write_one_success_audit_per_user - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log_stress.py::test_actor_email_filter_does_not_leak_other_users - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log_stress.py::test_audit_pagination_is_stable_across_large_recent_window - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log_stress.py::test_audit_limit_is_capped_at_200_under_load - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log_stress.py::test_combined_filters_remain_consistent_for_many_accounts - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log_stress.py::test_instructors_cannot_access_audit_logs_even_after_login_burst - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_audit_log_stress.py::test_future_created_after_excludes_just_completed_burst - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_login.py::test_pending_instructor_cannot_login - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_password_reset_confirm_success_and_login_with_new_password - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_password_reset_confirm_expired_code - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_password_reset_confirm_locks_out_after_max_attempts - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_password_reset_stores_hashed_otp_not_plaintext - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_concurrent_password_resets_for_multiple_accounts - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_confirm_rejects_cross_account_otp_substitution - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_new_password_reset_request_invalidates_previous_otp - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_used_otp_cannot_be_replayed - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_password_reset_confirm_rejects_password_without_digit - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_password_reset_confirm_rejects_password_without_letter - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_password_reset.py::test_password_reset_confirm_rejects_non_json_form_encoded_request - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_question_bank_database.py::test_question_bank_table_exists_in_db - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_question_bank_database.py::test_question_bank_question_table_exists_in_db - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_roster_database.py::test_offering_roster_table_exists_in_db - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_ta_role.py::test_ta_login_works - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_ta_role.py::test_instructor_owner_can_invite_new_ta - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_ta_role.py::test_admin_cannot_invite_ta - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_ta_role.py::test_ta_cannot_create_course_or_access_banks - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_ta_role.py::test_ta_access_is_offering_scoped_granular_and_read_only - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
ERROR tests/test_variant_assignments_database.py::test_student_variant_assignment_table_exists_in_db - psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"
====================================================== 1423 passed, 19 skipped, 8 warnings, 297 errors in 20.89s