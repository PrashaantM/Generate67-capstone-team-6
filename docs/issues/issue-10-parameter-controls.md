# ISSUE 10: Add Randomize, Edit, and Manage-Parameter Controls

## Official Requirements Mapping

### User Requirements (UR)
- **UR2.9**: Must be able to configure exam parameters (number of versions, questions per exam, mandatory questions, difficulty distribution)
  - **🎯 PRIMARY REQUIREMENT**: Need better UI controls for parameter configuration
- **UR2.10**: Must be able to generate exams with (a) Single randomized variant (b) multiple randomized variants
  - *Enhancement needed*: Randomization controls for reproducible generation

### Functional Requirements (FR)
- **FR4.1**: The system can generate randomized variants via shuffled question/answer order
  - *Enhancement needed*: Controls for shuffle strategy selection
- **FR4.2**: The system will generate printable exam documents from selected questions
  - *Prerequisite*: Parameters must be configured before generation
- **FR1.4**: User activity must be logged for auditing
  - *Implication*: Parameter changes should be auditable

---

## Main Issue Description

**Title:** Add Randomize, Edit, and Manage-Parameter Controls for Exam Generator (UR2.9 UI Enhancement)

**Description:**
The system currently has an `exam_construction_config` table that stores UR2.9 parameters (number of versions, questions per exam, difficulty distribution), but the UI for managing these parameters is limited. Instructors need:

1. **Randomization Controls**: Ability to set/generate seeds for reproducible exam generation (important for UR2.10 multiple variants)
2. **Parameter Editing**: Ability to modify UR2.9 configuration after initial setup without starting over
3. **Parameter Management**: Presets, history tracking, and audit trail for parameter changes

**Current Problems:**
1. No seed management for reproducible randomization
2. Parameters set once during initial setup, difficult to modify later
3. No parameter change history or audit trail (FR1.4)
4. No quick presets for common exam configurations
5. Shuffle strategy not clearly controllable (FR4.1)
6. Can't see how parameter changes affect generation

**Use Cases:**

**Use Case 1 - Reproducible Generation:**
Instructor wants to regenerate exam with same question order for makeup exam. Needs to set seed to match original generation.

**Use Case 2 - Parameter Adjustment:**
After creating 30 questions, instructor realizes they want 40 questions total. Needs to edit `questions_per_exam` parameter without recreating exam.

**Use Case 3 - Common Configurations:**
Instructor teaches same course every term. Wants to save "Midterm - 50Q" and "Final - 100Q" parameter presets for reuse.

**Goal:**
Enhance exam parameter configuration UI with randomization controls, editing capabilities, and management features to fully support UR2.9 configuration workflow and FR4.1 randomization requirements.

**Acceptance Criteria:**
- [ ] **UR2.9 Enhancement**: All parameters easily editable through intuitive UI
- [ ] **UR2.10 Support**: Randomization seed can be set/generated for reproducible variants
- [ ] **FR4.1 Enhancement**: Shuffle strategy clearly selectable (questions/answers/both)
- [ ] **FR1.4 Compliance**: All parameter changes logged for audit
- [ ] "Generate Random Seed" button creates reproducible seed
- [ ] Seed value visible and manually editable
- [ ] "Edit Parameters" accessible from exam detail page
- [ ] Real-time validation of parameter changes
- [ ] Parameter change history visible to instructor
- [ ] Quick preset configurations available
- [ ] Parameters only editable in draft status (safety)
- [ ] Preview shows how parameters affect generation
- [ ] Changes require confirmation before saving

**Technical Scope:**
- UI enhancement (primary focus)
- Backend endpoint for parameter editing
- Audit logging integration
- Preset management system
- Validation logic

---

## Sub-Task 10.1: Add Randomization Controls

**Title:** Implement Seed Management for Reproducible Randomization (UR2.10)

**Official Requirements:**
- **UR2.10**: Must generate single or multiple randomized variants
- **FR4.1**: Generate randomized variants via shuffled question/answer order
- **UR2.21**: Create reusable exam templates (requires reproducibility)

**Description:**
Add UI controls for managing randomization seeds. Seeds enable reproducible exam generation, which is critical for makeup exams, parallel exam forms, and template reuse (UR2.21).

**Implementation Tasks:**

1. **Add seed field to `exam_construction_config` table**:
   ```sql
   ALTER TABLE exam_construction_config 
   ADD COLUMN randomization_seed VARCHAR(64) DEFAULT NULL;
   ```

2. **Create seed generation utility**:
   ```python
   def generate_random_seed() -> str:
       """Generate cryptographically random seed for reproducible generation."""
       return secrets.token_hex(16)  # 32 character hex string
   ```

3. **Add seed controls to variant generation UI**:
   - Add "Generate Random Seed" button
   - Display current seed value in read-only input (if set)
   - Add "Edit Seed" toggle to make field editable
   - Add tooltip: "Seed ensures identical exam generation when using same parameters"

4. **Add shuffle strategy selector**:
   - Radio buttons: "Shuffle Both", "Questions Only", "Answers Only"
   - Visual icons showing what each strategy does
   - Default: "Shuffle Both" per FR4.1

5. **Update variant generation API**:
   - Accept optional `seed` parameter
   - Pass seed to shuffling algorithm
   - Store seed with generation session (Issue 4 integration)

6. **Add seed validation**:
   - Validate seed format (hex string, 16-32 chars)
   - Show warning if changing seed after variants generated
   - Prevent seed change if exam finalized

**Acceptance Criteria:**
- [ ] **UR2.10 Compliance**: Seed enables reproducible variant generation
- [ ] **FR4.1 Enhancement**: Shuffle strategy clearly selectable
- [ ] "Generate Random Seed" button creates valid seed
- [ ] Seed displayed and editable when needed
- [ ] Same seed + parameters = identical variants
- [ ] Shuffle strategy persisted in config
- [ ] Tooltip explains seed purpose
- [ ] Validation prevents invalid seeds
- [ ] Warning shown when changing seed affects existing variants

**Files to Create/Modify:**
- `infrastructure/database/init/03_exams_results.sql` (add seed column)
- `frontend/src/components/exams/RandomizationControls.jsx` (new)
- `frontend/src/components/exams/ExamVariantPanel.jsx` (integrate controls)
- `backend/app/services/variant_generation.py` (use seed)

**Dependencies:**
- None

---

## Sub-Task 10.2: Parameter Edit UI

**Title:** Add Parameter Editing Interface for Exam Configuration (UR2.9)

**Official Requirements:**
- **UR2.9**: Must be able to configure exam parameters
- **FR1.4**: User activity must be logged for auditing

**Description:**
Create UI that allows instructors to edit UR2.9 parameters after initial exam creation. Currently, parameters are set during exam setup and are difficult to modify later.

**Implementation Tasks:**

1. **Add "Edit Parameters" button** to Exam Detail page:
   - Visible when exam status = 'draft'
   - Disabled with tooltip if finalized
   - Opens parameter editing modal

2. **Create `ExamParametersModal.jsx` component**:
   ```jsx
   <Modal title="Edit Exam Parameters">
     <Form>
       <Field label="Number of Versions" type="number" min={1} max={100} />
       <Field label="Questions Per Exam" type="number" min={1} max={200} />
       
       <FieldGroup label="Difficulty Distribution">
         <Field label="Easy" type="number" min={0} />
         <Field label="Medium" type="number" min={0} />
         <Field label="Hard" type="number" min={0} />
         <ValidationMessage>Total must equal Questions Per Exam</ValidationMessage>
       </FieldGroup>
       
       <FieldGroup label="Shuffle Strategy">
         <Radio value="both" label="Shuffle Questions and Answers" />
         <Radio value="questions" label="Shuffle Questions Only" />
         <Radio value="answers" label="Shuffle Answers Only" />
       </FieldGroup>
       
       <Button type="submit">Save Changes</Button>
     </Form>
   </Modal>
   ```

3. **Add real-time validation**:
   - Difficulty distribution sum = questions per exam
   - All values non-negative
   - Show errors inline before allowing save
   - Disable save button if validation fails

4. **Add change warnings**:
   - If exam has existing questions: "This exam has 30 questions. Changing parameters may require question adjustment."
   - If variants already generated: "Changing parameters will require regenerating variants."
   - Require confirmation checkbox before saving

5. **Show current vs new values**:
   - Display side-by-side comparison
   - Highlight changed fields
   - Show impact summary (e.g., "Will need 10 more questions")

6. **Add audit logging**:
   - Log all parameter changes with before/after values
   - Include user_id and timestamp
   - Make visible in parameter history view

**Acceptance Criteria:**
- [ ] **UR2.9 Compliance**: All parameters editable through modal
- [ ] **FR1.4 Compliance**: Changes logged to audit trail
- [ ] "Edit Parameters" button visible in draft mode
- [ ] Modal shows all current parameter values
- [ ] Real-time validation prevents invalid configs
- [ ] Warnings shown for impactful changes
- [ ] Confirmation required before saving
- [ ] Changes applied immediately after confirmation
- [ ] Cannot edit if exam finalized
- [ ] Success/error feedback after save

**Files to Create/Modify:**
- `frontend/src/components/exams/ExamParametersModal.jsx` (new)
- `frontend/src/pages/ExamDetailPage.jsx` (add button)
- `frontend/src/components/exams/ExamParametersModal.module.css` (new)
- `backend/app/routers/exam_questions.py` (update PATCH endpoint)

**Dependencies:**
- None

---

## Sub-Task 10.3: Parameter Management Dashboard

**Title:** Add Parameter History, Presets, and Management Tools (UR2.9, FR1.4)

**Official Requirements:**
- **UR2.9**: Configure exam parameters
- **UR2.21**: Create reusable exam templates
- **FR1.4**: User activity must be logged for auditing

**Description:**
Create management interface showing parameter change history (FR1.4), saved presets (UR2.21 templates), and quick configuration tools. Enhances instructor workflow for exam creation.

**Implementation Tasks:**

1. **Create `ExamParametersSummary.jsx` component**:
   - Display current configuration in card layout
   - Show: versions, questions per exam, distribution, shuffle strategy
   - Add visual charts (pie chart for distribution)
   - Show last modified timestamp and user (FR1.4)

2. **Add parameter change history**:
   - Timeline view of all parameter changes
   - Show: timestamp, user, what changed, before/after values
   - Expandable entries for details
   - Filter by parameter type
   - Export history as CSV for auditing (FR1.4)

3. **Create preset management**:
   - Dropdown: "Load Preset"
   - Built-in presets:
     - "Quiz - 10 Questions" (10Q, 30% easy, 50% medium, 20% hard, 2 versions)
     - "Midterm - 50 Questions" (50Q, 25% easy, 50% medium, 25% hard, 3 versions)
     - "Final - 100 Questions" (100Q, 20% easy, 50% medium, 30% hard, 5 versions)
   - "Save as Preset" button (stores current config)
   - "Delete Preset" for custom presets
   - Presets tied to instructor account (UR2.21)

4. **Add "Reset to Default" option**:
   - Button: "Reset to Defaults"
   - Confirmation modal
   - Defaults: 1 version, 10 questions, 33% each difficulty, shuffle both

5. **Add export/import configuration**:
   - "Export Config" - Downloads JSON file
   - "Import Config" - Upload JSON file
   - Useful for sharing configs across terms/instructors (UR2.21)

6. **Create parameter comparison tool**:
   - Compare current config with another exam
   - Highlight differences
   - Quick copy button

**UI Layout:**
```
┌─────────────────────────────────────────────┐
│  Exam Parameters                            │
├─────────────────────────────────────────────┤
│  Current Configuration     [Edit] [Presets] │
│  ┌───────────────────────────────────────┐  │
│  │ 📊 3 Versions                         │  │
│  │ 📝 50 Questions                       │  │
│  │ 🎲 Shuffle: Both                     │  │
│  │ 📈 Distribution: ●●● 25% Easy        │  │
│  │                   ●●●●●● 50% Medium  │  │
│  │                   ●●● 25% Hard       │  │
│  └───────────────────────────────────────┘  │
│                                              │
│  Last modified: July 8, 2026 by Dr. Smith   │
│  [View Change History]                       │
├─────────────────────────────────────────────┤
│  Quick Actions                               │
│  [Load Preset ▼] [Save as Preset]          │
│  [Export Config] [Import Config]            │
│  [Reset to Defaults]                         │
└─────────────────────────────────────────────┘
```

**Acceptance Criteria:**
- [ ] **UR2.9 Enhancement**: Summary displays all current parameters
- [ ] **UR2.21 Compliance**: Presets save and load parameter configurations
- [ ] **FR1.4 Compliance**: Change history displays all modifications
- [ ] Parameter summary card shows current config
- [ ] Visual charts for distribution
- [ ] Change history timeline functional
- [ ] 3+ built-in presets available
- [ ] Custom presets can be saved/deleted
- [ ] Reset to defaults works
- [ ] Export/import configuration functional
- [ ] Change history exportable for auditing

**Files to Create/Modify:**
- `frontend/src/components/exams/ExamParametersSummary.jsx` (new)
- `frontend/src/components/exams/ParameterHistoryTimeline.jsx` (new)
- `frontend/src/components/exams/PresetManager.jsx` (new)
- `backend/app/routers/exam_presets.py` (new)
- `backend/app/schemas/exam_presets.py` (new)
- `infrastructure/database/init/09_exam_presets.sql` (new)

**Dependencies:**
- None

---

## Sub-Task 10.4: Backend Parameter Management Endpoints

**Title:** Create API Endpoints for Parameter Editing and History (UR2.9, FR1.4)

**Official Requirements:**
- **UR2.9**: Configure exam parameters
- **FR1.4**: User activity must be logged for auditing

**Description:**
Create backend endpoints to support parameter editing, history tracking, and preset management. Ensure all changes are auditable per FR1.4.

**Implementation Tasks:**

1. **Add `PATCH /api/v1/exams/{exam_id}/construction-config`**:
   - Update specific parameters (partial update)
   - Validate exam is in draft status
   - Validate parameter values (UR2.9 constraints)
   - Log changes to audit table (FR1.4)
   - Return updated configuration

   **Request Schema:**
   ```python
   class ExamConstructionConfigPatch(BaseModel):
       number_of_versions: Optional[int] = None
       questions_per_exam: Optional[int] = None
       difficulty_distribution: Optional[dict[str, int]] = None
       shuffle_questions: Optional[bool] = None
       shuffle_answers: Optional[bool] = None
       randomization_seed: Optional[str] = None
       
       @model_validator(mode="after")
       def validate_if_distribution_provided(self):
           # If distribution provided, validate it sums correctly
           pass
   ```

2. **Add `GET /api/v1/exams/{exam_id}/parameter-history`**:
   - Return timeline of parameter changes (FR1.4)
   - Include: timestamp, user, parameter, old_value, new_value
   - Support pagination
   - Support filtering by parameter type
   - Support date range filtering

   **Response Schema:**
   ```python
   class ParameterChangeHistory(BaseModel):
       change_id: int
       exam_id: int
       timestamp: datetime
       user_id: int
       user_name: str
       parameter_name: str
       old_value: str | int | dict
       new_value: str | int | dict
       change_reason: Optional[str] = None
   ```

3. **Add preset management endpoints**:
   - `POST /api/v1/exam-presets` - Save preset
   - `GET /api/v1/exam-presets` - List user's presets
   - `DELETE /api/v1/exam-presets/{preset_id}` - Delete preset
   - `POST /api/v1/exams/{exam_id}/apply-preset/{preset_id}` - Apply preset to exam

4. **Create audit log table for parameter changes**:
   ```sql
   CREATE TABLE exam_parameter_change_log (
       change_id SERIAL PRIMARY KEY,
       exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
       changed_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id),
       changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
       parameter_name VARCHAR(50) NOT NULL,
       old_value TEXT,
       new_value TEXT,
       change_reason TEXT
   );
   
   CREATE INDEX idx_param_change_exam ON exam_parameter_change_log(exam_id, changed_at DESC);
   ```

5. **Add parameter versioning trigger**:
   ```sql
   CREATE OR REPLACE FUNCTION log_exam_parameter_change()
   RETURNS TRIGGER AS $$
   BEGIN
       -- Log each changed field to audit table
       IF OLD.number_of_versions != NEW.number_of_versions THEN
           INSERT INTO exam_parameter_change_log 
           (exam_id, changed_by_user_id, parameter_name, old_value, new_value)
           VALUES (NEW.exam_id, current_user_id(), 'number_of_versions', 
                   OLD.number_of_versions::text, NEW.number_of_versions::text);
       END IF;
       -- ... repeat for other fields
       RETURN NEW;
   END;
   $$ LANGUAGE plpgsql;
   ```

6. **Add validation logic**:
   - Cannot change parameters if exam finalized
   - Cannot change if variants already generated (warning only)
   - Validate all UR2.9 constraints
   - Check permissions (exam owner only)

**Acceptance Criteria:**
- [ ] **UR2.9 Compliance**: PATCH endpoint updates all parameters
- [ ] **FR1.4 Compliance**: All changes logged to audit table
- [ ] PATCH endpoint validates exam status
- [ ] Parameter history endpoint returns all changes
- [ ] Preset endpoints save/load/delete successfully
- [ ] Audit table captures all modifications
- [ ] Trigger automatically logs changes
- [ ] Cannot update finalized exam parameters
- [ ] API tests cover all endpoints
- [ ] Integration tests verify audit logging

**Files to Create/Modify:**
- `backend/app/routers/exam_questions.py` (add PATCH endpoint)
- `backend/app/routers/exam_presets.py` (new)
- `backend/app/schemas/exam_questions.py` (add patch schema)
- `backend/app/schemas/exam_presets.py` (new)
- `infrastructure/database/init/09_parameter_audit.sql` (new)
- `backend/tests/test_parameter_management.py` (new)

**Dependencies:**
- None

---

## Requirements Traceability Matrix - Issue 10

| Requirement | Sub-Task | Implementation | Verification |
|------------|----------|----------------|--------------|
| UR2.9 (configure parameters) | 10.2, 10.3, 10.4 | Edit UI + management dashboard | UI tests, API tests |
| UR2.10 (generate variants) | 10.1 | Seed management controls | Reproducibility tests |
| FR4.1 (randomization) | 10.1 | Shuffle strategy selector | Generation tests |
| UR2.21 (reusable templates) | 10.3 | Preset management system | Preset tests |
| FR1.4 (audit logging) | 10.3, 10.4 | Parameter change history | Audit log tests |

---

## Success Criteria

### Functional
- [ ] Instructors can set/generate random seeds
- [ ] Same seed produces identical exams
- [ ] All UR2.9 parameters editable in draft mode
- [ ] Parameter changes logged for audit
- [ ] Presets save and load correctly
- [ ] Change history displays all modifications

### Technical
- [ ] Seed stored securely in database
- [ ] Audit log captures all changes
- [ ] Real-time validation prevents invalid configs
- [ ] API endpoints properly secured

### User Experience
- [ ] Clear tooltips explain seed purpose
- [ ] Warnings shown for impactful changes
- [ ] Presets provide quick configuration
- [ ] Change history easy to understand
- [ ] Confirmation required for changes

---

## Testing Checklist

- [ ] Seed generation produces valid seeds
- [ ] Same seed + parameters = identical variants
- [ ] Parameter edit modal validates correctly
- [ ] Cannot edit finalized exam parameters
- [ ] Changes logged to audit table
- [ ] Presets save and load correctly
- [ ] Change history displays correctly
- [ ] Export/import configuration works
- [ ] Built-in presets functional
- [ ] Reset to defaults works

---

## Estimated Effort: 2-3 days

- **10.1 Randomization Controls**: 0.5 days
- **10.2 Parameter Edit UI**: 1 day
- **10.3 Parameter Management Dashboard**: 0.5-1 day
- **10.4 Backend Endpoints**: 0.5 days

**Total:** 2.5-3 days
