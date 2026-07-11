# All Assigned Issues - Summary

## Quick Reference Table

| Issue # | Title | Priority | Effort | Requirements |
|---------|-------|----------|--------|--------------|
| 4 | History Preservation of Variants | High | 3-5 days | UR2.7, UR2.13, UR2.14, UR2.16 |
| 5 | Parametric Exam Generation | High | 5-7 days | UR2.9, FR4.1, UR2.21 |
| 10 | Randomize, Edit, and Manage Parameters | Medium | 2-3 days | UR2.9, FR4.1, UR2.10 |
| 14 | Page Break in Exam Export | Low | 0.5-1 day | FR4.2, FR4.3, UR2.11 |

**Total Estimated Effort:** 11-16 days

---

## ISSUE 4: History Preservation of Previously Generated Variants

### Description
Implement versioning system to preserve variant generations instead of deleting them on regeneration. Currently, regenerating variants deletes previous versions, breaking student-variant tracking (UR2.13), losing answer keys (UR2.14), and preventing audit trails (FR1.4).

### Official Requirements
- **UR2.7**: Must be able to manage exam variant from a course
- **UR2.13**: Must track which student receives which variant
- **UR2.14**: Must be able to define, edit, and validate answer keys per variant
- **UR2.16**: Track which students receive which version for scoring alignment
- **FR1.4**: User activity must be logged for auditing
- **FR6.2**: System must match responses to correct variant and answer key

### Acceptance Criteria
- [ ] Previous variant generations preserved when regenerating
- [ ] Instructors can view complete generation history
- [ ] Instructors can preview any historical variant
- [ ] Instructors can reactivate previous generation if needed
- [ ] Student-variant assignments remain valid after regeneration
- [ ] Answer keys accessible for all historical generations
- [ ] Only active generation shown in main variant list by default
- [ ] All variant management actions logged for auditing (FR1.4)
- [ ] Cannot delete generation if it has student assignments or results
- [ ] Existing functionality works without breaking changes

### Sub-Tasks

**4.1: Database Schema Updates** (0.5 days)
- Create `variant_generation_session` table
- Add `generation_id` FK to `exam_variant` table
- Add `is_active` flag to track current generation
- Create indexes for performance
- Write migration script with rollback

**4.2: Update Variant Generation Service** (1 day)
- Modify `generate_variants_for_exam()` to create generation session
- Change regenerate from DELETE to archive (set `is_active=false`)
- Link all variants to generation_id
- Update queries to filter by active generation
- Add functions: `create_generation_session()`, `archive_active_generation()`

**4.3: Create API Endpoints** (1 day)
- `GET /exams/{exam_id}/variant-generations` - List history
- `GET /exams/{exam_id}/variants?generation_id={id}` - View specific generation
- `POST /exams/{exam_id}/variant-generations/{id}/activate` - Restore generation
- `DELETE /exams/{exam_id}/variant-generations/{id}` - Delete archived generation
- Add audit logging to all endpoints

**4.4: Build Frontend UI** (1.5-2 days)
- Add "History" tab to ExamVariantPanel
- Display generation timeline with metadata
- Show active generation badge
- Add "View Variants" button per generation
- Add "Activate" button with confirmation modal
- Add "Delete" button with protection for assigned/results
- Show warnings about student assignments and uploaded results

---

## ISSUE 5: Ability to Generate Exam by Configuring Parameters

### Description
Implement automatic question selection from question banks based on configured parameters (UR2.9). System stores configuration but doesn't use it for generation. FR4.1 requires "optional substitution from question pools" which is not implemented. Instructors currently must manually select every question.

### Official Requirements
- **UR2.9**: Must configure exam parameters (questions per exam, difficulty distribution, mandatory questions) - **PRIMARY**
- **FR4.1**: System can generate variants via optional substitution from question pools - **PRIMARY**
- **UR2.21**: Must create reusable exam templates with question selection rules
- **UR2.6**: Must add questions/question bank to an exam
- **FR5.1**: Support custom marking schemes (per-question weighting)
- **FR3.1**: Questions tracked for coverage frequency

### Acceptance Criteria
- [ ] Instructors can configure all UR2.9 parameters via UI
- [ ] System automatically selects questions from linked pools (FR4.1)
- [ ] Difficulty distribution respected exactly (UR2.9)
- [ ] Mandatory questions included in selection (UR2.9)
- [ ] Marks assigned automatically by difficulty (FR5.1)
- [ ] Preview shows sample questions before generation
- [ ] Clear errors when insufficient questions available
- [ ] Configuration can be saved as reusable template (UR2.21)
- [ ] Templates can be loaded and applied to new exams
- [ ] Question usage tracking updated (FR3.1)
- [ ] Manual selection mode still available
- [ ] Performance < 1 second for 1000+ question pools

### Sub-Tasks

**5.1: Question Pool Schema Enhancement** (0.5 days)
- Verify `exam_question_pool` table exists
- Add difficulty/topic metadata to questions (UR2.4)
- Add usage tracking fields (FR3.1)
- Create indexes for filtering
- Add helper views for available questions

**5.2: Implement Selection Algorithm** (1.5 days)
- Create `exam_auto_generation.py` service
- Implement `select_questions_by_criteria()` with stratified sampling
- Implement `apply_difficulty_distribution()` for UR2.9
- Implement `validate_question_pool()` for availability check
- Implement `calculate_marks_by_difficulty()` for FR5.1
- Add seed support for reproducible generation (UR2.21)
- Handle mandatory questions (UR2.9)
- Update usage tracking (FR3.1)

**5.3: Create API Endpoints** (1 day)
- `POST /exams/{exam_id}/auto-generate` - Generate with parameters
- `POST /exams/{exam_id}/preview-selection` - Preview before generating
- `GET /exams/{exam_id}/pool-availability` - Check question availability
- `POST /exams/{exam_id}/question-pools` - Link pool to exam
- `POST /exam-templates` - Save template (UR2.21)
- `GET /exam-templates` - List templates
- `POST /exams/{exam_id}/apply-template/{id}` - Apply template

**5.4: Build Configuration UI** (2 days)
- Create `ExamAutoGenerationPanel.jsx` component
- Create `DifficultyDistributionConfig.jsx` for UR2.9 distribution
- Create `QuestionPoolSelector.jsx` for FR4.1 pool selection
- Create `MandatoryQuestionsSelector.jsx` for UR2.9
- Create `MarksAssignmentConfig.jsx` for FR5.1
- Create `ExamTemplateManager.jsx` for UR2.21
- Add mode toggle to `ExamBuilderPage.jsx`
- Create preview modal showing sample selection

**5.5: Validation & Error Handling** (0.5 days)
- Frontend validation for UR2.9 parameters
- Backend Pydantic validators
- Service layer business logic validation
- Error message templates with actionable suggestions
- Handle insufficient questions gracefully

**5.6: Testing & Documentation** (1 day)
- Unit tests for algorithm correctness
- Integration tests for full workflow
- Requirements compliance tests
- API documentation
- User guide for auto-generation
- Developer architecture documentation

---

## ISSUE 10: Add Randomize, Edit, and Manage-Parameter Controls

### Description
Add UI controls to randomize, edit, and manage exam generation parameters. Currently, exam construction configuration exists but lacks intuitive controls for randomization settings, parameter editing during exam building, and management of generation parameters. This enhances UR2.9 (configure parameters) and FR4.1 (randomization controls).

### Official Requirements
- **UR2.9**: Must configure exam parameters (number of versions, questions per exam, difficulty distribution)
- **FR4.1**: System can generate randomized variants via shuffled question/answer order
- **UR2.10**: Must generate single or multiple randomized variants
- **FR4.2**: Generate printable exam documents from selected questions

### Acceptance Criteria
- [ ] "Randomize" button to generate random seed for reproducible exams
- [ ] Seed value visible and editable by instructor
- [ ] "Edit Parameters" button accessible from exam detail page
- [ ] Modal/panel to modify all UR2.9 parameters after initial setup
- [ ] Changes to parameters validated in real-time
- [ ] Parameter history tracked (show when parameters last changed)
- [ ] Quick presets for common configurations (e.g., "Midterm 50Q", "Final 100Q")
- [ ] Parameters editable only in draft status
- [ ] Shuffle strategy controls (questions only, answers only, both)
- [ ] Preview how parameters affect variant generation
- [ ] Changes logged for audit trail (FR1.4)

### Sub-Tasks

**10.1: Add Randomization Controls** (0.5 days)
- Add "Generate Random Seed" button to variant generation UI
- Display current seed value (if set)
- Allow manual seed input for reproducibility
- Add "Randomize Strategy" selector (both/questions/answers)
- Store randomization settings in `exam_construction_config`
- Add tooltip explaining seed purpose

**10.2: Parameter Edit UI** (1 day)
- Add "Edit Parameters" button to Exam Detail page
- Create `ExamParametersModal.jsx` component
- Form fields for all UR2.9 parameters:
  - Number of versions
  - Questions per exam
  - Difficulty distribution
  - Shuffle settings
- Real-time validation of changes
- Show warning if exam has existing questions
- Disable editing if exam is finalized
- Add "Save Changes" confirmation

**10.3: Parameter Management Dashboard** (0.5-1 day)
- Create `ExamParametersSummary.jsx` component
- Display current configuration at a glance
- Show last modified timestamp and user (FR1.4)
- Add parameter change history view
- Create preset templates dropdown
- Add "Reset to Default" option
- Export/import parameter configurations

**10.4: Backend Parameter Management** (0.5 days)
- Add endpoint: `PATCH /exams/{exam_id}/construction-config`
- Validate parameter changes (can't change if finalized)
- Log parameter changes to audit log (FR1.4)
- Add parameter versioning (track changes over time)
- Add endpoint: `GET /exams/{exam_id}/parameter-history`

---

## ISSUE 14: Page Break in Exam Export Between Questions and Answer Key

### Description
Add automatic page break between exam questions section and answer key section in exported documents (DOCX/PDF). Currently, answer keys may appear immediately after questions on same page, making it difficult to distribute exam without answer key or print separate answer sheets. Improves FR4.2 (printable exam documents) and UR2.11 (export exams).

### Official Requirements
- **UR2.11**: Must export exam docx and PDFs (print-ready)
- **FR4.2**: System will generate printable exam documents and corresponding answer keys
- **FR4.3**: Each exam version is exportable as docx and PDF

### Acceptance Criteria
- [ ] Page break automatically inserted before answer key section in DOCX export
- [ ] Page break automatically inserted before answer key section in PDF export
- [ ] Answer key always starts on new page
- [ ] Page break works for all variant exports
- [ ] Page break visible in print preview
- [ ] Export option to include/exclude answer key
- [ ] Export option for separate answer key file
- [ ] Page formatting preserved (headers, footers, page numbers)
- [ ] Works with single-page exams (answer key on page 2)
- [ ] Works with multi-page exams (answer key after last question page)

### Sub-Tasks

**14.1: Update DOCX Export Generator** (0.25 days)
- Locate current DOCX generation code
- Add page break insertion before answer key section
- Test with `python-docx` or equivalent library
- Add section break if needed for different headers/footers
- Verify page numbering continues correctly
- Test with various exam lengths (1-100 questions)

**14.2: Update PDF Export Generator** (0.25 days)
- Locate current PDF generation code
- Add page break before answer key section
- If using HTML-to-PDF: add CSS `page-break-before: always`
- If using direct PDF library: insert page break command
- Test with various page sizes (Letter, A4)
- Verify answer key always starts on new page

**14.3: Add Export Options** (0.25 days)
- Add checkbox: "Include Answer Key" (default: true)
- Add radio button: "Combined" or "Separate Files"
- If separate: generate two files (exam, answer key)
- Update API schema: `ExportOptionsRequest`
- Add options to export endpoints:
  - `/exports/{exam_id}/variants/{variant_id}/pdf`
  - `/exports/{exam_id}/variants/{variant_id}/docx`
- Update UI with export options modal

**14.4: Testing & Edge Cases** (0.25 days)
- Test single-question exam (answer key on page 2)
- Test 100-question exam (answer key after many pages)
- Test with images in questions (page break positioning)
- Test with long questions (page break not mid-question)
- Verify print preview shows page break
- Test both DOCX and PDF formats
- Test separate file export option
- Update export documentation

---

## Implementation Timeline

### Recommended Order

**Week 1: Foundation & Quick Wins**
- Day 1-2: Issue 14 (Page Break in Export) - **Quick win, immediate value**
- Day 2-4: Issue 4 (Variant History) - **High priority, foundation for others**

**Week 2: Parameter Management**
- Day 5-7: Issue 10 (Randomize & Parameter Controls) - **Enhances existing features**

**Week 3: Advanced Features**
- Day 8-14: Issue 5 (Parametric Generation) - **Most complex, builds on Issue 10**

### Parallel Work Opportunities
- **Issues 4 and 14** can be done in parallel (different codebases)
- **Issues 10 and 5** have dependencies (10 should be done first)
- **Issue 14** can be done by anyone at any time (independent)

---

## Requirements Compliance Summary

### Issue 4: Variant History
✅ **Compliant with:** UR2.7, UR2.13, UR2.14, UR2.16, FR1.4, FR4.3, FR6.2  
❌ **Current status:** Non-compliant (deletes variants)

### Issue 5: Parametric Generation  
✅ **Compliant with:** UR2.9, FR4.1, UR2.21, UR2.6, FR5.1, FR3.1  
❌ **Current status:** Non-compliant (UR2.9 unused, FR4.1 not implemented)

### Issue 10: Parameter Controls
✅ **Compliant with:** UR2.9, FR4.1, UR2.10  
⚠️ **Current status:** Partial (config exists, lacks UI)

### Issue 14: Page Break Export
✅ **Compliant with:** UR2.11, FR4.2, FR4.3  
⚠️ **Current status:** Partial (exports work, formatting issue)

---

## Quick Copy Templates for Project Management

### Issue 4 - Short Description
```
Preserve variant generation history instead of deleting on regeneration. 
Maintain student-variant tracking (UR2.13), answer keys (UR2.14), and 
audit trail (FR1.4). Add UI to view, restore, and manage historical generations.
```

### Issue 5 - Short Description  
```
Implement automatic question selection from pools based on UR2.9 parameters 
(difficulty distribution, question count, mandatory questions). System should 
perform FR4.1 "optional substitution from question pools" instead of requiring 
manual selection. Include template support (UR2.21).
```

### Issue 10 - Short Description
```
Add UI controls for randomization (seed management), parameter editing 
(modify UR2.9 config), and parameter management (presets, history, audit). 
Enhance exam construction workflow with better parameter control.
```

### Issue 14 - Short Description
```
Insert automatic page break between exam questions and answer key in 
DOCX/PDF exports (FR4.2, UR2.11). Add export options for combined or 
separate files. Ensure print-ready formatting.
```

---

## Effort Summary by Developer

**Total Effort:** 11-16 days (assuming sequential work)

**By Priority:**
1. **High Priority:** Issues 4 & 5 (8-12 days)
2. **Medium Priority:** Issue 10 (2-3 days)  
3. **Low Priority:** Issue 14 (0.5-1 day)

**By Complexity:**
1. **Complex:** Issue 5 (algorithm development)
2. **Moderate:** Issues 4, 10 (architecture changes)
3. **Simple:** Issue 14 (formatting fix)

**Quick Wins First:**
- Start with Issue 14 (0.5-1 day) for immediate value
- Then Issue 4 (3-5 days) for critical compliance
- Then Issue 10 (2-3 days) to enhance UI
- Finally Issue 5 (5-7 days) for advanced features

---

## Testing Checklist

### Issue 4
- [ ] Archive creates generation session
- [ ] Student assignments preserved
- [ ] Answer keys accessible after archive
- [ ] Activation switches active generation
- [ ] Cannot delete if has assignments/results
- [ ] Audit logs written

### Issue 5
- [ ] Algorithm respects UR2.9 distribution exactly
- [ ] Sufficient questions validation works
- [ ] Preview matches actual generation
- [ ] Templates save and load correctly
- [ ] Marks assigned per difficulty
- [ ] Manual mode still works

### Issue 10
- [ ] Seed generates reproducible results
- [ ] Parameters editable in draft only
- [ ] Validation prevents invalid configs
- [ ] Presets load correctly
- [ ] Changes logged to audit
- [ ] History displays correctly

### Issue 14
- [ ] Page break in DOCX export
- [ ] Page break in PDF export
- [ ] Works with 1-question exam
- [ ] Works with 100-question exam
- [ ] Separate file export option works
- [ ] Print preview shows break

---

## Success Criteria (All Issues)

### Functional
- [ ] All official requirements (UR/FR) mapped and implemented
- [ ] No breaking changes to existing functionality
- [ ] All edge cases handled with clear error messages
- [ ] Audit trail for all management actions

### Technical
- [ ] Code coverage > 90% for new code
- [ ] Performance: No operation > 1 second
- [ ] Database indexes for all query patterns
- [ ] API documentation complete

### User Experience
- [ ] Clear error messages with actionable suggestions
- [ ] Loading states for all async operations
- [ ] Confirmation modals for destructive actions
- [ ] Accessible UI (WCAG 2.1 Level AA)

### Documentation
- [ ] User guides for all features
- [ ] Developer architecture documentation
- [ ] Requirements traceability matrix
- [ ] API documentation with examples

---

## Contact & Assignment

**Assigned To:** [Your Name]  
**Start Date:** [TBD]  
**Target Completion:** [TBD]  

**For Questions:**
- Requirements clarification: [Team Lead]
- Technical architecture: [Tech Lead]
- Testing strategy: [QA Lead]

**Last Updated:** July 9, 2026  
**Requirements Source:** Project #2 - Requirements S2026.pdf
