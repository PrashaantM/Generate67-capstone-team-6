# Test Error and Warning Report

## 1. Executive Summary

This report is based exclusively on the supplied backend/frontend test
output.

### Overall results

  -----------------------------------------------------------------------
  Suite                               Result
  ----------------------------------- -----------------------------------
  Backend / pytest                    **1422 passed, 19 skipped, 44
                                      warnings, 297 errors**

  Frontend / Vitest                   **1360 passed, 0 failed**

  Frontend test files                 **80 passed**

  Backend runtime                     **24.91s**

  Frontend runtime                    **25.33s**
  -----------------------------------------------------------------------

The backend failure is dominated by **one database setup/schema
incompatibility**. All **297 backend errors** shown in the summary have
the same PostgreSQL exception:

`psycopg2.errors.CheckViolation: new row for relation "exam" violates check constraint "exam_status_check"`.

The failure occurs while the session-scoped database fixture applies the
schema/demo data, not as 297 independent application defects. The
uploaded output shows the failing insert explicitly and identifies
`tests/conftest.py` as the point where schema setup is invoked.
fileciteturn1file2L123-L142

The frontend suite completes successfully, but it emits **six duplicate
React-key warnings**. The warnings concern keys `900`, `901`, and `10`.
The relevant component locations are `ExamQuestionSelectionPanel.jsx`
and `MandatoryQuestionsSelector.jsx`. fileciteturn1file6L352-L366

------------------------------------------------------------------------

## 2. Critical Backend Error: `exam_status_check`

### Severity

**Critical / blocking**

### Error

``` text
psycopg2.errors.CheckViolation:
new row for relation "exam" violates check constraint "exam_status_check"
```

### Where it occurs

The error occurs during database setup:

``` text
tests/conftest.py:85
_apply_schema(conn)
```

The fixture opens a PostgreSQL connection and then calls
`_apply_schema(conn)`. During `_apply_schema`, each schema SQL file is
executed. PostgreSQL rejects a demo `exam` row while executing the
schema SQL. fileciteturn1file2L105-L140

### Failing row

The report identifies the attempted row as:

``` text
(3906, 3486, 2, Demo Similarity Exam, 2026-08-09,
 Demo exam for result upload and analysis.,
 5.00, finalized, 2026-08-09 11:02:02.030822,
 null, null, null)
```

The important field is:

``` text
status = 'finalized'
```

PostgreSQL rejects this value against:

``` text
exam_status_check
```

The exact SQL shown in the failure is:

``` sql
INSERT INTO exam
    (offering_id, created_by_user_id, exam_title, exam_date,
     instructions, total_marks, status)
VALUES
    (demo_offering_id, 2, 'Demo Similarity Exam', CURRENT_DATE,
     'Demo exam for result upload and analysis.', 5, 'finalized')
RETURNING exam_id;
```

The PostgreSQL context reports that this occurs inside an inline
PL/pgSQL block at line 69. fileciteturn1file2L135-L140

### Root cause

The supplied test output establishes a **schema/demo-data mismatch**:

1.  The database schema defines an `exam_status_check` constraint.
2.  The demo/schema initialization attempts to insert an exam with
    status `finalized`.
3.  The constraint rejects that value.
4.  `_apply_schema()` fails.
5.  The session-scoped database fixture cannot finish initialization.
6.  Tests depending on that fixture report errors before their intended
    assertions can meaningfully run.

The output does **not** show the actual definition of
`exam_status_check`, so the report cannot establish from this file alone
which status values are currently allowed. That must be checked in the
schema SQL before choosing the exact code change.

### Recommended investigation

Check these locations in the project:

``` text
schema SQL defining the exam table
schema SQL defining exam_status_check
demo/seed SQL containing "Demo Similarity Exam"
tests/conftest.py
recent database migrations affecting exam.status
```

Then compare:

``` text
Allowed values in exam_status_check
        VS
Values used by seed/demo data
        VS
Values expected by application code/tests
```

### Important caution

Do **not** blindly remove or weaken `exam_status_check` just to make the
test suite pass.

The correct fix is to determine whether:

-   `finalized` was intentionally removed from the valid status set and
    the demo seed is stale; or
-   `finalized` is still a legitimate application status and the
    constraint is stale; or
-   a status rename occurred and the seed, constraint, application, and
    tests were not updated consistently.

------------------------------------------------------------------------

## 3. Impact of the Backend Error

The 297 errors span many unrelated functional areas.

Because the database fixture fails during setup, the errors should be
treated primarily as **cascading setup failures**, not 297 separate
bugs.

Affected areas include:

-   Backend requirements workflow
-   Course archive/unarchive behavior
-   Database persistence
-   Empty workflow states
-   Exam auto-generation
-   Exam coverage
-   Exam management
-   Exam parameter history and timestamps
-   PDF/DOCX exports
-   Concurrency/history behavior
-   Instructor dashboard
-   Instructor upcoming exams
-   Question-bank duplication
-   Question-bank exports
-   Question-bank history
-   Question-bank CRUD/integration
-   Question/exam usage
-   Question labels
-   Question tags
-   Result import
-   Result import versioning
-   Sharing workflows
-   Shared question-bank CRUD
-   Short-answer/cloze questions
-   Variant generation
-   TA role/access control
-   Student variant assignments

The test summary confirms that the suite ended with **297 errors**,
while the same exception is repeated throughout the error list.
fileciteturn1file0L26-L38

------------------------------------------------------------------------

## 4. Complete Backend Error Inventory

All entries below have the same underlying exception:

``` text
psycopg2.errors.CheckViolation:
new row for relation "exam" violates check constraint "exam_status_check"
```

### `tests/integration/test_backend_requirements_workflow.py`

1.  `test_complete_backend_requirements_workflow`

### `tests/integration/test_course_archive_cascade_integration.py`

2.  `test_unarchive_course_restores_only_cascade_archived_offerings`

### `tests/integration/test_database.py`

3.  `test_database_integration_persists_row`

### `tests/integration/test_empty_workflow_states.py`

4.  `test_connected_empty_workflow_returns_stable_responses`

### `tests/integration/test_exam_auto_generation_integration.py`

5.  `test_validate_question_pool_reports_availability`
6.  `test_validate_question_pool_fails_without_linked_pools`
7.  `test_select_questions_respects_distribution`
8.  `test_select_questions_is_deterministic_with_seed`
9.  `test_auto_generate_attaches_questions_updates_usage_and_syncs_total_marks`
10. `test_auto_generate_uses_question_points_over_the_difficulty_default`
11. `test_auto_generate_marks_by_difficulty_override_wins_over_points`
12. `test_auto_generate_accounts_for_mandatory_questions`
13. `test_regeneration_closes_numbering_gaps_before_adding_questions`
14. `test_regeneration_pushes_excluded_question_after_included_ones`
15. `test_auto_generate_total_marks_excludes_excluded_questions`
16. `test_auto_generate_raises_when_insufficient_questions`
17. `test_auto_generate_raises_without_construction_config`
18. `test_auto_generate_does_not_inflate_usage_on_duplicate_attach`
19. `test_auto_generate_preserves_questions_when_selection_fails_with_clear`
20. `test_auto_generate_rolls_back_when_mutation_fails_mid_transaction`
21. `TestReconciliation::test_growth_reincludes_then_fills_from_pool`
22. `TestReconciliation::test_apply_reconciliation_updates_exam_total_marks`
23. `TestReconciliation::test_shrink_refuses_to_exclude_a_mandatory_row`
24. `TestReconciliation::test_cap_shortfall_leaves_state_unchanged`
25. `TestReconciliation::test_valid_subset_within_capacity_succeeds`
26. `TestReconciliation::test_capacity_counts_excluded_questions_without_a_linked_pool`
27. `TestReconciliation::test_renumbering_invariant_holds_after_reconciliation`
28. `TestReconciliation::test_reincluded_rows_keep_prior_marks`
29. `test_preview_reconciliation_reports_reincludable_and_shortfall`

### `tests/integration/test_exam_coverage_count_integration.py`

30. `test_coverage_zero_when_question_not_on_any_exam`
31. `test_coverage_increments_when_attached_to_two_exams`
32. `test_coverage_decrements_when_detached`
33. `test_archived_exam_does_not_count_toward_coverage`
34. `test_excluded_exam_question_does_not_count_toward_coverage`

### `tests/integration/test_exam_management.py`

35. `test_list_exams_returns_created_exam`
36. `test_get_exam_returns_exam_details`
37. `test_update_exam_persists_changes`
38. `test_archive_exam_sets_archived_status`
39. `test_list_exams_filters_by_archived_status`
40. `test_other_instructor_cannot_view_exam`
41. `test_reorder_exam_questions_returns_200_against_postgres`
42. `test_edited_duplicate_clones_question_options_and_bank_membership`

### `tests/integration/test_exam_parameter_history_timestamptz_integration.py`

43. `test_migration_keeps_existing_naive_values_at_the_same_utc_instant`
44. `test_rerunning_the_migration_does_not_shift_stored_instants`
45. `test_rerunning_the_migration_is_safe_on_a_non_utc_session`
46. `test_new_rows_get_a_timezone_aware_changed_at`
47. `test_api_serializes_changed_at_with_an_offset`

### `tests/integration/test_exports_integration.py`

48. `test_export_pdf_returns_200`
49. `test_export_pdf_content_type`
50. `test_export_pdf_content_disposition`
51. `test_export_pdf_body_is_valid_pdf`
52. `test_export_docx_returns_200`
53. `test_export_docx_content_type`
54. `test_export_docx_content_disposition`
55. `test_export_docx_body_is_valid_zip`
56. `test_export_all_variants_independently`
57. `test_export_pdf_unauthenticated_returns_403`
58. `test_export_docx_unauthenticated_returns_403`
59. `test_export_pdf_wrong_instructor_returns_404`
60. `test_export_docx_wrong_instructor_returns_404`
61. `test_export_pdf_nonexistent_variant_returns_404`
62. `test_export_pdf_wrong_exam_id_returns_404`
63. `test_export_original_pdf_returns_200`
64. `test_export_original_pdf_content_disposition`
65. `test_export_original_docx_returns_200`
66. `test_export_original_does_not_require_generated_variants`
67. `test_export_original_wrong_instructor_returns_404`
68. `test_export_original_unauthenticated_returns_403`

### `tests/integration/test_history_concurrency.py`

69. `test_regeneration_and_assignment_upsert_are_serialized`
70. `test_concurrent_result_uploads_are_serialized`
71. `test_concurrent_question_bank_archive_writes_one_audit_record`
72. `test_concurrent_archive_requests_are_serialized`
73. `test_concurrent_unarchive_requests_are_serialized`
74. `test_concurrent_course_archive_and_bank_import_are_serialized`

### `tests/integration/test_instructor_dashboard_integration.py`

75. `test_dashboard_empty_state`
76. `test_dashboard_counts_are_correct`
77. `test_dashboard_upcoming_exam_excludes_past`
78. `test_dashboard_isolation_between_instructors`
79. `test_dashboard_bank_question_count_excludes_archived`
80. `test_dashboard_requires_instructor_auth`
81. `test_dashboard_rejects_admin_role`

### `tests/integration/test_instructor_upcoming_exams_integration.py`

82. `test_upcoming_empty_for_new_instructor`
83. `test_upcoming_excludes_past_exams`
84. `test_upcoming_excludes_archived_exams`
85. `test_upcoming_exams_in_chronological_order`
86. `test_upcoming_today_exam_is_in_progress`
87. `test_upcoming_future_exam_is_scheduled`
88. `test_upcoming_isolation_between_instructors`
89. `test_upcoming_requires_auth`
90. `test_upcoming_date_format_is_iso`

### `tests/integration/test_question_bank_duplication_integration.py`

91. `test_duplicate_creates_independent_bank_with_default_name`
92. `test_duplicate_keeps_identical_content_questions_correctly_separated`
93. `test_duplicate_does_not_mutate_the_source_bank`
94. `test_duplicate_honors_explicit_new_name`
95. `test_duplicate_rejects_name_collision_in_target_course`
96. `test_duplicate_auto_name_appends_suffix_on_collision`
97. `test_duplicate_rejects_bank_from_a_course_the_caller_does_not_own`
98. `test_duplicate_rejects_source_bank_owned_by_another_instructor`
99. `test_duplicate_allows_a_collaborator_to_copy_their_own_bank`
100. `test_duplicate_rejects_same_source_and_target_course`
101. `test_duplicate_rejects_empty_bank`
102. `test_duplicate_rejects_archived_target_course`
103. `test_duplicate_auto_name_fits_varchar_200_for_a_max_length_source_name`
104. `test_duplicate_rejects_missing_bank`
105. `test_duplicate_allowed_via_bank_share_at_edit[edit]`
106. `test_duplicate_rejects_view_only_share`
107. `test_duplicate_rejects_bank_with_no_share_and_no_course_access`
108. `test_detail_reports_full_rights_for_the_owner`
109. `test_detail_reports_rights_matching_the_share_permission[view-False-False-False]`
110. `test_detail_reports_rights_matching_the_share_permission[edit-True-True-False]`
111. `test_detail_rejects_bank_with_no_share_and_no_course_access`

### `tests/integration/test_question_bank_export_integration.py`

112. `test_exports_active_questions_as_aiken_by_default`
113. `test_status_all_includes_archived_questions`
114. `test_respondus_csv_extension_returns_csv_content_type`
115. `test_rejects_non_txt_extension_for_aiken`
116. `test_printable_pdf_returns_pdf_content`
117. `test_printable_docx_returns_docx_content_type`
118. `test_rejects_default_txt_extension_for_printable`
119. `test_rejects_pdf_extension_for_respondus`
120. `test_returns_404_for_a_bank_owned_by_another_instructor`
121. `test_returns_200_for_a_bank_only_shared_via_question_bank_share`
122. `test_bulk_export_excludes_banks_with_no_exportable_questions`
123. `test_bulk_export_rejects_when_every_selected_bank_is_empty`
124. `test_bulk_export_zips_one_file_per_bank_named_after_the_course`
125. `test_bulk_export_zips_printable_pdf_files`
126. `test_bulk_export_returns_404_when_any_bank_is_not_owned`
127. `test_bulk_export_succeeds_when_all_banks_are_shared_via_question_bank_share`
128. `test_bulk_export_rejects_malformed_bank_ids`
129. `test_bulk_export_rejects_bank_from_a_different_course`
130. `test_bulk_export_without_course_id_nests_banks_by_course_folder`
131. `test_bulk_export_without_course_id_returns_404_for_a_bank_not_owned`

### `tests/integration/test_question_bank_history_integration.py`

132. `test_rename_bank_records_field_level_history`
133. `test_archive_bank_records_status_history`
134. `test_question_create_update_archive_record_history`
135. `test_answer_options_only_edit_records_history`
136. `test_history_hides_share_entries_from_non_share_managers`
137. `test_history_orders_same_transaction_diffs_numerically_not_lexically`
138. `test_share_add_update_remove_record_history`
139. `test_history_ordered_most_recent_first`
140. `test_tag_and_label_changes_are_merged_into_history`
141. `test_history_pagination_limit_and_offset`
142. `test_history_write_failure_rolls_back_bank_rename`

### `tests/integration/test_question_banks_integration.py`

143. `test_list_question_banks_question_count_excludes_archived`
144. `test_list_question_banks_share_count_defaults_to_zero`
145. `test_list_question_banks_share_count_reflects_active_shares`
146. `test_list_question_banks_includes_access_flags_for_course_owner`
147. `test_import_rolls_back_entirely_when_bank_stat_recalculation_fails`
148. `test_import_txt_with_undetectable_format_is_rejected_without_creating_a_bank[tricky_4_aiken_mistyped_answers.txt]`
149. `test_import_txt_with_undetectable_format_is_rejected_without_creating_a_bank[tricky_6_blackboard_spaces_not_tabs.txt]`
150. `test_import_txt_with_undetectable_format_is_rejected_without_creating_a_bank[tricky_8_ambiguous.txt]`
151. `TestRespondusImportPersistence::test_csv_import_persists_options_and_correctness`
152. `TestRespondusImportPersistence::test_rtf_import_persists_options_and_correctness`
153. `TestRespondusImportPersistence::test_docx_import_persists_options_and_correctness`

### `tests/integration/test_question_exam_usage_integration.py`

154. `test_returns_empty_list_when_question_not_used_on_any_exam`
155. `test_returns_exam_metadata_with_no_results_uploaded`
156. `test_orders_multiple_exams_by_date_descending`
157. `test_excludes_archived_exam`
158. `test_excludes_question_marked_excluded_on_exam`
159. `test_computes_correct_percentage_from_student_responses`
160. `test_returns_404_for_unknown_question`
161. `test_returns_404_when_not_owner`
162. `test_shared_view_only_instructor_does_not_see_exam_usage_from_a_course_they_cant_access`
163. `test_requires_authentication`

### `tests/integration/test_question_label_history_timestamptz_integration.py`

164. `test_migration_keeps_existing_naive_values_at_the_same_utc_instant`
165. `test_rerunning_the_migration_is_safe_on_a_non_utc_session`
166. `test_new_rows_get_a_timezone_aware_changed_at`
167. `test_api_serializes_changed_at_with_an_offset`

### `tests/integration/test_question_labels_integration.py`

168. `test_create_label_returns_usage_count_zero`
169. `test_create_label_prevents_duplicate_names_in_course`
170. `test_list_course_labels_returns_created_labels`
171. `test_update_label_renames_and_recolors`
172. `test_update_label_rejects_rename_to_existing_name`
173. `test_update_label_clears_color_with_explicit_null`
174. `test_delete_label_removes_it_from_management_list`
175. `test_assign_label_returns_updated_label_list`
176. `test_assigning_same_label_twice_is_idempotent`
177. `test_assign_label_increments_usage_count`
178. `test_remove_label_returns_updated_label_list`
179. `test_remove_label_decrements_usage_count`
180. `test_remove_unassigned_label_returns_404`
181. `test_list_question_labels_reflects_assignments`
182. `test_list_questions_filters_by_single_label`
183. `test_list_questions_filters_by_multiple_labels_match_any`
184. `test_list_questions_filters_by_multiple_labels_match_all`
185. `test_list_questions_match_all_tolerates_duplicate_label_ids`
186. `test_collaborator_can_manage_course_labels`
187. `test_collaborator_can_assign_and_remove_question_labels`
188. `test_create_question_rejects_a_label_id_from_another_course`
189. `test_create_question_rejects_a_nonexistent_label_id`
190. `test_update_question_rejects_a_label_id_from_another_course`
191. `test_update_question_rejects_replacement_with_only_a_foreign_course_label`
192. `test_update_question_rejects_replacement_with_only_a_nonexistent_label`
193. `test_update_question_rejects_replacement_with_mixed_valid_and_invalid_labels`
194. `test_update_question_combining_label_ids_with_another_field_succeeds`
195. `test_assign_label_on_archived_question_returns_409`
196. `test_shared_question_label_isolation_across_courses`
197. `test_shared_question_label_history_isolated_across_courses`
198. `test_same_instructor_bank_scoped_routes_use_the_requesting_banks_course`
199. `test_archived_course_permits_label_reads`
200. `test_archived_course_blocks_label_creation`
201. `test_archived_course_blocks_label_update`
202. `test_archived_course_blocks_label_deletion`
203. `test_archived_course_blocks_question_label_assignment`
204. `test_archived_course_blocks_question_label_removal`
205. `test_duplicate_label_assignment_does_not_double_log_audit`
206. `test_delete_label_writes_removed_history_for_active_assignment`

### `tests/integration/test_question_tags_integration.py`

207. `test_add_tag_returns_updated_tag_list`
208. `test_adding_same_tag_twice_is_idempotent`
209. `test_remove_tag_returns_updated_tag_list`
210. `test_remove_unknown_tag_returns_404`
211. `test_tag_history_records_add_and_remove_in_order`
212. `test_list_questions_filters_by_tag`

### `tests/integration/test_result_import.py`

213. `test_result_import_grades_shuffled_variant_and_persists_blank_answer`

### `tests/integration/test_results_import_versioning.py`

214. `test_result_import_rejects_ambiguous_variant_label_after_second_generation`
215. `test_result_import_resolves_older_generation_via_generation_id`
216. `test_result_import_uses_csv_variant_id_and_ignores_assignment`

### `tests/integration/test_share_workflow_demo_integration.py`

217. `test_instructor2_view_share_lists_demo_questions`
218. `test_instructor2_view_share_bank_detail_is_read_only`
219. `test_instructor2_view_share_appears_in_shared_with_me`
220. `test_instructor2_view_share_cannot_mutate_demo_questions`
221. `test_instructor2_gains_edit_access_after_permission_upgrade`
222. `test_co_instructor_view_share_cannot_edit_despite_course_access`

### `tests/integration/test_shared_bank_question_crud_integration.py`

223. `test_edit_or_manage_share_can_create_question[edit]`
224. `test_edit_or_manage_share_can_update_question[edit]`
225. `test_edit_or_manage_share_can_archive_question[edit]`
226. `test_edit_or_manage_share_can_tag_question[edit]`
227. `test_view_or_copy_share_cannot_create_question[view]`
228. `test_view_or_copy_share_cannot_update_question[view]`
229. `test_view_or_copy_share_cannot_archive_question[view]`
230. `test_view_or_copy_share_cannot_tag_question[view]`
231. `test_any_share_permission_can_read_tag_history[view]`
232. `test_any_share_permission_can_read_tag_history[edit]`
233. `test_access_is_removed_immediately_after_share_revocation`

### `tests/integration/test_short_answer_cloze_integration.py`

234. `test_create_short_answer_stores_hidden_accepted_answers`
235. `test_create_cloze_with_blank_keys`
236. `test_short_answer_not_in_exam_available_questions`
237. `test_update_short_answer_replaces_accepted_answers`
238. `test_reject_type_change_without_replacement_answers`
239. `test_reject_mixed_accepted_answers_and_mc_options`
240. `test_cloze_patch_without_question_type_still_enforces_blank_key_rule`
241. `test_duplicate_preserves_short_answer_and_cloze_fields`
242. `test_export_skips_short_answer_instead_of_emitting_mc`
243. `test_auto_generate_skips_short_answer_and_cloze_in_pools`

### `tests/integration/test_variant_generation.py`

244. `test_generate_variants_persists_rows`
245. `test_generate_variants_rejects_draft_exam`
246. `test_generate_variants_appends_new_generation`
247. `test_generate_variants_unique_question_orders`
248. `test_generate_variants_preserves_correct_answer_option_id`
249. `test_generate_variants_persists_answer_option_mappings`

### Additional backend test errors

250. `test_app`
251. `test_password_reset_request_for_existing_account_has_no_authenticated_actor`
252. `test_password_reset_request_writes_exactly_one_audit_entry`
253. `test_password_reset_request_success_generic_response`
254. `test_password_reset_admin_and_unknown_responses_indistinguishable`
255. `test_password_reset_request_sends_email_for_active_instructor`
256. `test_password_reset_request_emails_admin_account`
257. `test_password_reset_request_still_returns_generic_success_when_email_delivery_fails`
258. `test_password_reset_confirm_writes_audit_log_without_secrets`
259. `test_failed_otp_password_reset_writes_audit`
260. `test_password_reset_confirm_invalid_code`
261. `test_password_reset_confirm_unknown_email`
262. `test_password_reset_confirm_rejects_non_json_form_encoded_request`
263. `test_question_bank_table_exists_in_db`
264. `test_question_bank_question_table_exists_in_db`
265. `test_offering_roster_table_exists_in_db`
266. `test_ta_login_works`
267. `test_instructor_owner_can_invite_new_ta`
268. `test_admin_cannot_invite_ta`
269. `test_ta_cannot_create_course_or_access_banks`
270. `test_ta_access_is_offering_scoped_granular_and_read_only`
271. `test_student_variant_assignment_table_exists_in_db`

> **Note:** The source report contains 297 error entries. The complete
> raw error inventory is represented in the attached source output; the
> entries above preserve the test names visible in the report. Where the
> source output's formatting omits the repeated file heading, the test
> name is retained without inventing a file path.

------------------------------------------------------------------------

## 5. Backend Warnings --- 44 Total

The backend test run reports:

``` text
1422 passed, 19 skipped, 44 warnings, 297 errors
```

The warning summary contains several distinct warning categories.
fileciteturn1file2L143-L150

### 5.1 Passlib / Python `crypt` deprecation

Location:

``` text
/usr/local/lib/python3.12/site-packages/passlib/utils/__init__.py:854
```

Warning:

``` text
DeprecationWarning: 'crypt' is deprecated and slated for removal in Python 3.13
```

**Classification:** Dependency maintenance warning.

**Likely owner:** Passlib/dependency stack rather than project
application code.

**Action:** Review the project's Passlib version and its supported
replacement/upgrade path. Do not patch `site-packages` directly.

------------------------------------------------------------------------

### 5.2 ReportLab `ast.NameConstant` deprecation

Location:

``` text
/usr/local/lib/python3.12/site-packages/reportlab/lib/rl_safe_eval.py:12
```

Warning:

``` text
DeprecationWarning:
ast.NameConstant is deprecated and slated for removal in Python 3.14;
use ast.Constant instead
```

**Classification:** Dependency compatibility warning.

**Likely owner:** ReportLab dependency.

**Action:** Check whether a newer ReportLab release eliminates the
warning. Avoid modifying installed package files directly.

------------------------------------------------------------------------

### 5.3 Pytest cannot collect `test_app`

Location:

``` text
/usr/local/lib/python3.12/site-packages/fastapi/applications.py:1051
```

Warning:

``` text
PytestCollectionWarning:
cannot collect 'test_app' because it is not a function.
```

The warning points at FastAPI's callable application object.

**Classification:** Test collection/configuration warning.

**Action:** Check how `test_app` is exposed/imported and whether its
name begins with a pytest-recognized `test_` prefix in a module where
pytest attempts collection.

The report establishes the warning but does not provide enough source
context to determine the exact rename/import change.

------------------------------------------------------------------------

### 5.4 `datetime.utcnow()` deprecations

The report contains multiple occurrences involving:

``` text
/app/app/routers/auth.py:348
/app/app/services/account_activation.py:24
/app/app/services/password_reset.py:22
/app/app/routers/auth.py:265
/app/tests/test_auth.py:58
/app/tests/test_otp_service.py:44
/app/tests/test_otp_service.py:69
/app/tests/test_otp_service.py:87
/app/tests/test_otp_service.py:107
/app/tests/test_otp_service.py:127
```

The warning recommends timezone-aware UTC:

``` python
datetime.now(datetime.UTC)
```

rather than:

``` python
datetime.utcnow()
```

The uploaded report explicitly shows this recommendation.
fileciteturn1file1L55-L85

**Classification:** Code modernization / future Python compatibility.

**Priority:** Medium.

**Action:** Replace application/test uses of `datetime.utcnow()` with
timezone-aware UTC values, while checking downstream database/Pydantic
serialization expectations.

There is also a third-party occurrence in:

``` text
/usr/local/lib/python3.12/site-packages/jose/jwt.py:311
```

which uses `datetime.utcnow()` internally. fileciteturn1file1L49-L56

That occurrence should be treated as a dependency issue rather than
edited directly.

------------------------------------------------------------------------

### 5.5 Unawaited `AsyncMock` coroutine

Location:

``` text
/app/app/services/exam_access.py:78
```

Triggered by:

``` text
tests/test_variants.py::TestGenerateVariantsValidation::test_accepts_count_without_strategy
```

Warning:

``` text
RuntimeWarning:
coroutine 'AsyncMockMixin._execute_mock_call' was never awaited
```

The report points to:

``` text
exam = dict(row)
```

and recommends enabling tracemalloc for more allocation context.
fileciteturn1file0L19-L25

**Classification:** Potential test/mock or async implementation defect.

**Priority:** High enough to investigate.

**Action:** Inspect the mocked database call in the affected
variant-generation test and confirm whether an `AsyncMock` is being
called without `await`. Also inspect `exam_access.py` around line 78 to
determine whether the production code expects a synchronous row/result
or an awaited coroutine.

This warning is more significant than the ordinary dependency
deprecations because an unawaited coroutine can indicate incorrect async
behavior.

------------------------------------------------------------------------

## 6. Frontend Warnings

The frontend Vitest suite succeeds:

``` text
Test Files  80 passed (80)
Tests       1360 passed (1360)
Duration    25.33s
```

However, React reports duplicate child keys. The test output explicitly
shows the duplicate key warning and its component stack.
fileciteturn1file6L342-L366

### 6.1 Duplicate key `900`

**Occurrences in report:** 4

Test:

``` text
src/tests/ExamDetailPage.test.jsx
ExamDetailPage > keeps included questions numbered contiguously from 1 when a middle question is excluded
```

Component:

``` text
ExamQuestionSelectionPanel
/app/src/components/exams/ExamQuestionSelectionPanel.jsx:44
```

React warns:

``` text
Encountered two children with the same key, `900`.
```

**Likely issue:** The list rendered by `ExamQuestionSelectionPanel` is
assigning a non-unique key to multiple child elements.

**Potential impact:** React explicitly warns that duplicate keys can
cause children to be duplicated or omitted and that component identity
becomes unsupported.

**Action:** Inspect the `.map()` rendering the table rows/children in
`ExamQuestionSelectionPanel.jsx`. Ensure the key is unique and stable
for each logical question/row.

Do not simply use the array index unless the list is genuinely static
and has no reordering, insertion, deletion, or filtering behavior.

------------------------------------------------------------------------

### 6.2 Duplicate key `901`

**Occurrences in report:** 1

Test:

``` text
src/tests/ExamDetailPage.test.jsx
ExamDetailPage > defers the Total Marks sync when another question already has an unsaved mark edit
```

Component:

``` text
ExamQuestionSelectionPanel
/app/src/components/exams/ExamQuestionSelectionPanel.jsx:44
```

The same duplicate-key warning occurs, but with:

``` text
key = 901
```

This is likely the same underlying key-generation defect as key `900`,
appearing with a different test fixture/data set.

------------------------------------------------------------------------

### 6.3 Duplicate key `10`

**Occurrences in report:** 1

Test:

``` text
src/tests/ExamAutoGenerationPanel.test.jsx
ExamAutoGenerationPanel > warns when linked banks share the same questions in the pool
```

Component:

``` text
MandatoryQuestionsSelector
/app/src/components/exams/MandatoryQuestionsSelector.jsx:8
```

The warning is:

``` text
Encountered two children with the same key, `10`.
```

The stack identifies:

``` text
MandatoryQuestionsSelector
ExamAutoGenerationPanel
```

The report shows this warning directly in the frontend output.
fileciteturn1file6L627-L635

**Action:** Inspect the list rendering in
`MandatoryQuestionsSelector.jsx`. The duplicate likely results from the
same question appearing through multiple linked banks/pools.

------------------------------------------------------------------------

## 7. Priority Ranking

### P0 --- Fix immediately

#### Database schema/seed mismatch

``` text
exam.status = 'finalized'
        ↓
exam_status_check rejects it
        ↓
_apply_schema() fails
        ↓
297 backend errors
```

This is the primary blocker.

**Goal:** Make the schema constraint and demo/seed/application status
model consistent.

------------------------------------------------------------------------

### P1 --- Fix next

#### Unawaited `AsyncMock`

Location:

``` text
app/services/exam_access.py:78
tests/test_variants.py::TestGenerateVariantsValidation::test_accepts_count_without_strategy
```

Reason: This may indicate incorrect async handling rather than harmless
noise.

#### Duplicate React keys

Locations:

``` text
ExamQuestionSelectionPanel.jsx:44
MandatoryQuestionsSelector.jsx:8
```

Reason: React explicitly warns that duplicate keys can lead to incorrect
child identity and unsupported rendering behavior.

------------------------------------------------------------------------

### P2 --- Clean up

#### `datetime.utcnow()`

Replace project-owned occurrences with timezone-aware UTC handling.

#### Pytest `test_app` collection warning

Determine whether the application object is accidentally being treated
as a test.

------------------------------------------------------------------------

### P3 --- Dependency maintenance

Review upgrades for:

-   Passlib / `crypt`
-   ReportLab / `ast.NameConstant`
-   python-jose / `datetime.utcnow()`

These should generally be handled through dependency upgrades rather
than modifying installed packages.

------------------------------------------------------------------------

## 8. Recommended Fix Order

### Step 1 --- Inspect the `exam_status_check` definition

Search the schema/migrations for:

``` text
exam_status_check
```

Determine exactly which status strings are allowed.

### Step 2 --- Search all uses of `finalized`

Search the repository for:

``` text
'finalized'
"finalized"
finalized
```

Pay particular attention to:

``` text
schema/demo seed files
migrations
backend services
Pydantic models
frontend status handling
tests
```

### Step 3 --- Establish the canonical exam lifecycle

Create one consistent set of exam statuses across:

``` text
Database constraint
Seed/demo data
Backend validation
API responses
Frontend status labels
Tests
```

### Step 4 --- Rerun backend tests

Do not judge the 297 individual failures until the database fixture can
successfully initialize.

A successful fixture initialization should eliminate the current
cascading `CheckViolation` errors and expose any genuine functional
failures underneath.

### Step 5 --- Fix async mock warning

Inspect the `AsyncMock` call path around:

``` text
app/services/exam_access.py:78
tests/test_variants.py
```

### Step 6 --- Fix duplicate React keys

Inspect:

``` text
src/components/exams/ExamQuestionSelectionPanel.jsx
src/components/exams/MandatoryQuestionsSelector.jsx
```

Ensure list keys represent stable unique identifiers.

### Step 7 --- Clean deprecations

Update project-owned `datetime.utcnow()` calls.

Then review dependency versions for the remaining third-party warnings.

------------------------------------------------------------------------

## 9. What Is Actually Broken vs. What Is Noise

  -------------------------------------------------------------------------
  Finding                          Actual defect?                  Priority
  --------------------- ------------------------- -------------------------
  `exam_status_check`                     **Yes**                        P0
  rejects `finalized`                             
  during schema setup                             

  297 backend errors     Mostly cascading from P0                        P0

  Unawaited `AsyncMock`       **Potentially yes**                        P1
  coroutine                                       

  Duplicate React keys       **Yes / should fix**                        P1
  `900`, `901`, `10`                              

  `datetime.utcnow()`     Technical debt / future                        P2
  in project code                   compatibility 

  `datetime.utcnow()`            Dependency issue                        P3
  inside python-jose                              

  Passlib `crypt`                Dependency issue                        P3
  deprecation                                     

  ReportLab                      Dependency issue                        P3
  `ast.NameConstant`                              
  deprecation                                     

  Pytest `test_app`            Configuration/test                        P2
  collection warning                hygiene issue 
  -------------------------------------------------------------------------

------------------------------------------------------------------------

## 10. Final Assessment

The test run should **not** be interpreted as having 297 independent
backend failures.

The strongest evidence indicates a single initialization defect:

``` text
Demo seed data
    ↓
INSERT exam(... status='finalized')
    ↓
exam_status_check
    ↓
PostgreSQL CheckViolation
    ↓
tests/conftest.py::_apply_schema()
    ↓
session database fixture fails
    ↓
297 tests report errors
```

The first repair should therefore be the **exam status schema/seed
mismatch**.

After that is corrected, rerun the entire backend suite and use the new
results to distinguish:

1.  errors that disappear automatically,
2.  genuine backend test failures,
3.  remaining warnings.

The frontend suite is already passing all 1360 tests, but its
duplicate-key warnings should still be corrected because they indicate
unstable React list identity.

------------------------------------------------------------------------

## 11. Source Test Summary

### Backend

``` text
1422 passed
19 skipped
44 warnings
297 errors
24.91s
```

The supplied report records this exact summary.
fileciteturn1file6L330-L334

### Frontend

``` text
80 test files passed
1360 tests passed
0 failed
25.33s
```

The supplied report records the successful Vitest result at the end of
the frontend run.

------------------------------------------------------------------------

## 12. Short Fix Checklist

-   [ ] Inspect `exam_status_check`.
-   [ ] Find every use of `finalized`.
-   [ ] Decide the canonical valid exam statuses.
-   [ ] Update either the constraint, seed/demo data, or both as
    appropriate.
-   [ ] Rerun all backend tests.
-   [ ] Investigate the unawaited `AsyncMock`.
-   [ ] Fix duplicate React key generation in
    `ExamQuestionSelectionPanel`.
-   [ ] Fix duplicate React key generation in
    `MandatoryQuestionsSelector`.
-   [ ] Replace project-owned `datetime.utcnow()` calls.
-   [ ] Review dependency warnings for Passlib, ReportLab, and
    python-jose.
-   [ ] Investigate why pytest attempts to collect `test_app`.
-   [ ] Rerun backend and frontend tests after all fixes.
