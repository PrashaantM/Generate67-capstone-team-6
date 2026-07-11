# ISSUE 4: History Preservation of Previously Generated Variants

## Official Requirements Mapping

### User Requirements (UR)
- **UR2.7**: Must be able to add/edit/manage exam variant from a course
  - *Current gap*: "Manage" should include viewing variant history and restoring previous generations
- **UR2.13**: Must track which student receives which variant to match answers to the correct key
  - *Implication*: Requires preserving variant data even after regeneration to maintain student-variant associations
- **UR2.14**: Must be able to define, edit, and validate answer keys per variant
  - *Implication*: Answer keys must be preserved with their corresponding variant generation
- **UR2.16**: Instructors can track which students receive which version for scoring alignment
  - *Implication*: Version tracking requires historical preservation when variants are regenerated
- **UR2.23**: Must be able to export exams/question banks/questions per course for archiving
  - *Implication*: Archiving includes preserving variant generation history

### Functional Requirements (FR)
- **FR4.1**: The system can generate randomized variants via shuffled question/answer order and optional substitution from question pools
  - *Implication*: Multiple generation strategies should be tracked in history
- **FR4.3**: Each exam version is exportable as a docx and PDF (with version codes)
  - *Implication*: Version codes must remain valid even after regeneration events
- **FR6.2**: The system must match responses to the correct variant and answer key
  - *Implication*: Uploaded results must match to historically preserved variants
- **FR1.4**: User activity (logins, edits, imports) must be logged for auditing
  - *Implication*: Variant generation/regeneration should be auditable events

---

## Main Issue Description

**Title:** Implement History Preservation for Exam Variants (UR2.7, UR2.13, UR2.16)

**Description:**
Currently, when instructors regenerate exam variants, the system deletes all existing variants and creates a completely new set. This violates several user requirements:

1. **UR2.13 & UR2.16 Compliance**: Once variants are assigned to students, deleting them breaks the tracking system. If an instructor accidentally regenerates after distributing exams, there's no way to recover student-variant mappings.

2. **UR2.14 Compliance**: Answer keys are tied to variants. Deleting variants loses the historical answer key data needed for scoring previously administered exams.

3. **UR2.7 Enhancement**: "Manage exam variant" should include viewing generation history, comparing different generation strategies, and optionally restoring previous versions.

4. **UR2.23 Compliance**: Archiving requires preserving all variant generations as institutional records.

**Current Problems:**
- Variants assigned to students become orphaned after regeneration
- No audit trail of variant changes (conflicts with FR1.4)
- Cannot recover from accidental regeneration
- Historical exam papers cannot be verified against original variants
- Academic integrity investigations lack historical evidence

**Goal:**
Implement a versioning system that archives previous variant generations instead of deleting them, allowing instructors to view history, compare generations, and optionally restore previous versions while maintaining compliance with UR2.13, UR2.14, UR2.16, and FR1.4.

**Acceptance Criteria:**
- [ ] **UR2.7 Compliance**: Previous variant generations are preserved and manageable through UI
- [ ] **UR2.13 Compliance**: Student-variant assignments remain valid after regeneration
- [ ] **UR2.14 Compliance**: Answer keys preserved with their variant generation
- [ ] **UR2.16 Compliance**: Version tracking persists across regeneration events
- [ ] **FR1.4 Compliance**: Variant generation/regeneration logged as auditable events
- [ ] **FR4.3 Compliance**: Version codes remain valid for exported documents
- [ ] **FR6.2 Compliance**: Uploaded results can match to any historical variant generation
- [ ] Instructors can view a history of all variant generations for an exam
- [ ] Instructors can preview variants from previous generations
- [ ] Instructors can reactivate a previous generation if needed
- [ ] Only the active generation appears in the main variant list by default
- [ ] System maintains referential integrity for student assignments and results
- [ ] All existing functionality continues to work without breaking changes

**Technical Scope:**
- Database schema changes (generation session tracking)
- Backend service modifications (archive instead of delete)
- New API endpoints (history access, activation)
- Frontend UI enhancements (history timeline, restore capability)
- Migration scripts for existing data
- Audit logging integration

**Regulatory Compliance:**
- Supports institutional record retention policies (UR2.23)
- Enables academic integrity investigations with historical evidence
- Maintains chain of custody for exam variants

---

## Sub-Task 4.1: Database Schema Updates for Variant Versioning

**Title:** Add Variant Generation Session Tracking Schema (UR2.7, FR1.4)

**Official Requirements:**
- **UR2.7**: Must be able to manage exam variant from a course
- **FR1.4**: User activity must be logged for auditing
- **UR2.13**: Must track which student receives which variant

**Description:**
Create database schema to support versioning of variant generations. Currently, the `exam_variant` table has no concept of generation sessions or versioning. We need to add a new table to track generation sessions (FR1.4) and link variants to specific generations (UR2.13).

**Technical Details:**
Create a new `variant_generation_session` table to store:
- Metadata about each generation event (timestamp, user, parameters) - supports FR1.4
- Which generation is currently active
- Link individual variants to their generation session - supports UR2.13

Modify the `exam_variant` table to include a reference to the generation session.

**Implementation Tasks:**
1. Create SQL migration file in `infrastructure/database/init/`
2. Add `variant_generation_session` table with fields:
   - `generation_id` (PK)
   - `exam_id` (FK to exam)
   - `count` (number of variants generated)
   - `strategy` (shuffle strategy used) - supports FR4.1
   - `generated_at` (timestamp) - supports FR1.4
   - `generated_by_user_id` (FK to user) - supports FR1.4 auditing
   - `is_active` (boolean - only one active per exam)
   - `notes` (optional instructor notes about generation purpose)
3. Add `generation_id` column to `exam_variant` table (FK to variant_generation_session)
4. Create indexes for performance:
   - Index on `exam_id, is_active` for fetching active generation
   - Index on `generation_id` for variant lookups
   - Index on `generated_by_user_id` for audit queries
5. Add database constraints to ensure only one active generation per exam
6. Add trigger to log generation events to audit log table (FR1.4)

**Acceptance Criteria:**
- [ ] New table created with all required fields and constraints
- [ ] Foreign key relationships established correctly
- [ ] **FR1.4 Compliance**: Generation events automatically logged for auditing
- [ ] **UR2.13 Compliance**: Student-variant FK remains valid with generation_id
- [ ] Migration script runs successfully on existing database
- [ ] Existing variants can be migrated to use new schema (assigned to a default generation)
- [ ] Database tests pass with new schema
- [ ] Rollback script created in case of issues
- [ ] Constraint ensures only one active generation per exam

**Files to Create/Modify:**
- `infrastructure/database/init/08_variant_generation_versioning.sql`
- `infrastructure/database/migrations/001_add_variant_versioning.sql`

**Dependencies:**
- None (foundation for other sub-tasks)

---

## Sub-Task 4.2: Update Variant Generation Service Logic

**Title:** Modify Variant Generation Service to Archive Instead of Delete (UR2.7, UR2.14)

**Official Requirements:**
- **UR2.7**: Must be able to manage exam variant from a course
- **UR2.14**: Must be able to define, edit, and validate answer keys per variant
- **FR6.2**: The system must match responses to the correct variant and answer key

**Description:**
Update the variant generation service to preserve previous generations instead of deleting them. Currently, `generate_variants_for_exam()` with `replace_existing=True` executes a DELETE statement that violates UR2.14 (destroys answer keys) and FR6.2 (breaks result matching).

**Technical Details:**
Modify `backend/app/services/variant_generation.py` to:
1. Create a generation session record before generating variants (supports UR2.7)
2. Mark previous active generation as inactive when regenerating (preserves UR2.14 answer keys)
3. Associate all new variants with the new generation session
4. Maintain backward compatibility with existing code
5. Ensure student-variant assignments reference preserved generations (UR2.13)

**Implementation Tasks:**
1. Create new function `create_generation_session()`:
   ```python
   async def create_generation_session(
       db: asyncpg.Connection,
       exam_id: int,
       count: int,
       strategy: VariantStrategy,
       user_id: int
   ) -> int  # returns generation_id (FR1.4 audit trail)
   ```

2. Create new function `archive_active_generation()`:
   ```python
   async def archive_active_generation(
       db: asyncpg.Connection,
       exam_id: int
   ) -> None  # Marks is_active=false, preserving UR2.14 answer keys
   ```

3. Modify `generate_variants_for_exam()`:
   - Call `archive_active_generation()` instead of DELETE when `replace_existing=True`
   - **Critical**: Preserve variant_question and variant_answer_option records (UR2.14)
   - Create generation session record (FR1.4)
   - Link all new variants to generation_id
   - Update queries to filter by `is_active=true` by default
   - Add `generation_id` parameter to API responses

4. Update `_persist_plans()` to accept and use generation_id

5. Add helper query functions:
   - `get_active_generation_id(exam_id)`
   - `count_variants_in_generation(generation_id)`
   - `verify_generation_has_no_results(generation_id)` - prevent deletion if used (FR6.2)

6. Update student-variant assignment queries to respect generation_id

**Acceptance Criteria:**
- [ ] **UR2.7 Compliance**: New generation session created for every variant generation
- [ ] **UR2.14 Compliance**: Regenerate operation archives old generation without deleting answer key data
- [ ] **FR6.2 Compliance**: Result matching works with archived variants
- [ ] All variants linked to correct generation_id
- [ ] Only active generation variants returned by default
- [ ] Student assignments remain valid across regeneration
- [ ] Existing tests updated and passing
- [ ] New tests added for archiving behavior
- [ ] No breaking changes to existing API contracts
- [ ] Cannot delete generation if it has uploaded results (FR6.2 protection)

**Files to Create/Modify:**
- `backend/app/services/variant_generation.py`
- `backend/tests/test_variant_generation.py`
- `backend/tests/test_variants.py`

**Dependencies:**
- Sub-task 4.1 (Database Schema) must be completed first

---

## Sub-Task 4.3: Create API Endpoints for Variant History Management

**Title:** Add REST API Endpoints for Variant History Access (UR2.7, FR1.4)

**Official Requirements:**
- **UR2.7**: Must be able to add/edit/manage exam variant from a course
- **FR1.4**: User activity must be logged for auditing
- **FR4.3**: Each exam version is exportable (with version codes that must remain valid)
- **UR2.14**: Must be able to validate answer keys per variant

**Description:**
Create new API endpoints to allow instructors to view variant generation history, access archived variants, and manage generation sessions. These endpoints will power the frontend UI for history viewing and management while maintaining compliance with UR2.7 "manage" requirements.

**Technical Details:**
Add new endpoints to `backend/app/routers/exams.py` for managing variant generation history. All endpoints should require instructor authentication and ownership verification. Each endpoint should log activity per FR1.4.

**Implementation Tasks:**

1. **GET `/api/v1/exams/{exam_id}/variant-generations`** (UR2.7 - view history)
   - List all generation sessions for an exam
   - Return: generation_id, timestamp, count, strategy, is_active, generated_by
   - Order by generated_at DESC
   - Include variant count for each generation
   - Include student assignment count (to warn before deletion)
   - Log access per FR1.4

2. **GET `/api/v1/exams/{exam_id}/variants?generation_id={id}`** (UR2.7 - access archived variants)
   - List variants from a specific generation (defaults to active)
   - Reuse existing VariantResponse schema
   - Add optional query parameter `generation_id`
   - If omitted, return active generation
   - Support accessing archived generations for FR6.2 result matching

3. **GET `/api/v1/exams/{exam_id}/variant-generations/{generation_id}/variants/{variant_id}`**
   - View detailed preview of a variant from any generation
   - Reuse existing VariantDetailResponse schema
   - Allow accessing archived variants for verification (UR2.14)
   - Support FR4.3 version code validation

4. **POST `/api/v1/exams/{exam_id}/variant-generations/{generation_id}/activate`** (UR2.7 - manage)
   - Reactivate a previous generation
   - Mark current active generation as inactive
   - Mark selected generation as active
   - Return updated generation session metadata
   - **Critical**: Verify no results uploaded for current generation (FR6.2)
   - Log activation event (FR1.4)
   - Add warning if selected generation has different count/strategy

5. **DELETE `/api/v1/exams/{exam_id}/variant-generations/{generation_id}`** (UR2.7 - manage)
   - Permanently delete an archived generation
   - Prevent deletion of active generation
   - Prevent deletion if generation has student assignments (UR2.13, FR6.2)
   - Prevent deletion if generation has uploaded results (FR6.2)
   - Cascade delete all associated variants, variant_question, variant_answer_option
   - Require confirmation parameter (`confirm=true`)
   - Log deletion event (FR1.4)

**Request/Response Schemas:**

Create in `backend/app/schemas/variants.py`:
```python
class GenerationSessionResponse(BaseModel):
    generation_id: int
    exam_id: int
    count: int
    strategy: str  # FR4.1 strategy tracking
    generated_at: datetime  # FR1.4 audit trail
    generated_by_user_id: int  # FR1.4 audit trail
    generated_by_name: str  # For UI display
    is_active: bool
    variant_count: int
    student_assignment_count: int  # UR2.13, FR6.2 protection
    has_uploaded_results: bool  # FR6.2 protection
    notes: Optional[str] = None

class ActivateGenerationRequest(BaseModel):
    confirm: bool = True

class ActivateGenerationResponse(BaseModel):
    generation_id: int
    previous_generation_id: int
    success: bool
    warnings: list[str] = []  # Warnings about differences
```

**Acceptance Criteria:**
- [ ] All five endpoints implemented and documented
- [ ] **UR2.7 Compliance**: Full variant management capabilities exposed
- [ ] **FR1.4 Compliance**: All management actions logged for auditing
- [ ] **FR6.2 Compliance**: Cannot delete/deactivate generations with uploaded results
- [ ] **UR2.13 Compliance**: Cannot delete generations with student assignments
- [ ] Proper authentication and authorization checks
- [ ] Ownership verification for exam access
- [ ] Appropriate HTTP status codes (200, 201, 403, 404, 409)
- [ ] Error handling for edge cases (e.g., activating already active generation)
- [ ] API tests covering all endpoints and error cases
- [ ] OpenAPI documentation generated correctly
- [ ] Audit logs written for all management operations

**Files to Create/Modify:**
- `backend/app/routers/exams.py`
- `backend/app/schemas/variants.py`
- `backend/tests/test_variants.py`
- `backend/tests/integration/test_variant_generation.py`

**Dependencies:**
- Sub-task 4.2 (Service Logic) must be completed first

---

## Sub-Task 4.4: Build Frontend UI for Variant History

**Title:** Implement Variant History UI in Exam Variant Panel (UR2.7)

**Official Requirements:**
- **UR2.7**: Must be able to add/edit/manage exam variant from a course
- **FR4.3**: Each exam version is exportable (version codes must be displayed)
- **UR2.14**: Must be able to validate answer keys per variant (including historical)
- **UR2.13**: Must track which student receives which variant

**Description:**
Enhance the Exam Variant Panel to display variant generation history, allow instructors to view archived variants, and provide the ability to reactivate previous generations. The UI should make it clear which generation is currently active and provide easy access to historical data for compliance with UR2.7 "manage" requirements.

**Technical Details:**
Update `ExamVariantPanel.jsx` to add a history section that displays all generation sessions as a timeline or table, with actions to view and restore previous generations. UI must clearly communicate impacts on student assignments (UR2.13) and uploaded results (FR6.2).

**Implementation Tasks:**

1. **Update API client** (`frontend/src/api/variants.js`):
   ```javascript
   export async function fetchVariantGenerations(examId)  // UR2.7
   export async function fetchGenerationVariants(examId, generationId)  // UR2.7
   export async function activateGeneration(examId, generationId)  // UR2.7
   export async function deleteGeneration(examId, generationId)  // UR2.7
   ```

2. **Add History Tab/Section** to ExamVariantPanel:
   - Add tab navigation: "Current Variants" | "History"
   - Display generation history as a timeline or table
   - Show for each generation:
     - Generation timestamp (FR1.4 audit info)
     - Number of variants (FR4.1)
     - Strategy used (FR4.1: shuffled question/answer order)
     - Generated by (user name) - FR1.4 audit trail
     - Active badge if current
     - Student assignment count - UR2.13 indicator
     - "Has Results" indicator - FR6.2 warning
     - Version codes - FR4.3 compliance
     - Action buttons

3. **Create Generation History Component**:
   - Component: `VariantGenerationHistory.jsx`
   - Display sorted list of generations (newest first)
   - Highlight active generation
   - Show warning badges:
     - "⚠️ {count} students assigned" - UR2.13
     - "⚠️ Results uploaded" - FR6.2
   - Action buttons per generation:
     - "View Variants" - Opens modal with variant list and answer keys (UR2.14)
     - "Activate" - Restores this generation (disabled for active or if has issues)
     - "Delete" - Removes archived generation (disabled if has assignments/results)

4. **Create Variant History Modal**:
   - Shows variants from a specific archived generation
   - Display version codes per FR4.3
   - Similar layout to current variant preview
   - Read-only view (can't edit archived variants)
   - "View Answer Key" button per variant (UR2.14)
   - "Activate This Generation" button at top (UR2.7)
   - Show student assignment info if applicable (UR2.13)

5. **Add Activation Confirmation Modal**:
   - Warning: "This will make the selected generation active and archive the current variants"
   - Show comparison:
     - Current: {count} variants, strategy: {strategy}, {student_count} students assigned
     - Selected: {count} variants, strategy: {strategy}, {student_count} students assigned
   - Display warnings per FR6.2:
     - If current has results: "⚠️ Current generation has uploaded results. They will remain associated."
     - If switching strategies: "⚠️ Different shuffle strategy. Question/answer order will differ."
   - Confirm/Cancel buttons

6. **Add Deletion Confirmation Modal**:
   - Warning: "Permanently delete this variant generation?"
   - Show what will be deleted:
     - {count} variants
     - All associated question mappings
     - All associated answer keys
   - Display blockers:
     - "❌ Cannot delete: {count} students assigned" (UR2.13)
     - "❌ Cannot delete: Results uploaded" (FR6.2)
     - "❌ Cannot delete: This is the active generation"
   - Require typing "DELETE" to confirm

7. **Visual Indicators**:
   - Badge showing "Active" on current generation
   - Badge showing "Has Assignments ({count})" - UR2.13
   - Badge showing "Has Results" - FR6.2
   - Different styling for archived vs active
   - Icon showing generation count
   - Strategy badge (Questions+Answers, Questions Only, Answers Only) - FR4.1
   - Timestamp formatting (relative time + absolute)
   - Version code display per FR4.3

**UI Layout:**
```
┌─────────────────────────────────────────────────────────┐
│  Exam Variants                                          │
│  [Current Variants] [History]                           │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  History Tab:                                           │
│  ┌─────────────────────────────────────────────────┐   │
│  │ ⦿ Generation 3 (Active) 📊 Results Uploaded    │   │
│  │   2 variants • Shuffle Both • Ver: 3A, 3B      │   │
│  │   July 9, 2026, 7:00 PM • By Dr. Smith         │   │
│  │   👥 15 students assigned                       │   │
│  │   [View Variants] [View Answer Keys]           │   │
│  └─────────────────────────────────────────────────┘   │
│  ┌─────────────────────────────────────────────────┐   │
│  │ ○ Generation 2 • Ver: 2A, 2B, 2C               │   │
│  │   3 variants • Shuffle Questions Only           │   │
│  │   July 8, 2026, 2:30 PM • By Dr. Smith         │   │
│  │   👥 15 students assigned (preserved)           │   │
│  │   [View] [Activate] [Delete] ⚠️               │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

**Acceptance Criteria:**
- [ ] **UR2.7 Compliance**: History tab displays all generation sessions with full management UI
- [ ] **FR1.4 Compliance**: Audit info displayed (timestamp, user)
- [ ] **FR4.1 Compliance**: Strategy information clearly shown
- [ ] **FR4.3 Compliance**: Version codes displayed for all generations
- [ ] **UR2.13 Compliance**: Student assignment counts visible, prevent deletion if assigned
- [ ] **FR6.2 Compliance**: Results indicator shown, prevent improper deletion/activation
- [ ] **UR2.14 Compliance**: Answer keys accessible for all historical generations
- [ ] Active generation clearly marked
- [ ] Can view variants from any generation
- [ ] Activation flow works with proper confirmation and warnings
- [ ] Delete archived generation with confirmation (blocked if has assignments/results)
- [ ] Loading states for all async operations
- [ ] Error messages displayed appropriately
- [ ] Responsive design works on different screen sizes
- [ ] Accessible (keyboard navigation, screen readers, ARIA labels)
- [ ] All interactions tested with React Testing Library

**Files to Create/Modify:**
- `frontend/src/components/exams/ExamVariantPanel.jsx`
- `frontend/src/components/exams/VariantGenerationHistory.jsx` (new)
- `frontend/src/components/exams/ExamVariantPanel.module.css`
- `frontend/src/api/variants.js`
- `frontend/src/tests/ExamVariantPanel.test.jsx`
- `frontend/src/tests/VariantGenerationHistory.test.jsx` (new)

**Dependencies:**
- Sub-task 4.3 (API Endpoints) must be completed first

---

## Requirements Traceability Matrix - Issue 4

| Requirement | Sub-Task | Implementation | Verification |
|------------|----------|----------------|--------------|
| UR2.7 (manage variants) | 4.1, 4.2, 4.3, 4.4 | Full history management UI | Manual testing, E2E tests |
| UR2.13 (track student-variant) | 4.1, 4.2, 4.3 | generation_id FK, assignment count | DB integrity tests |
| UR2.14 (answer keys) | 4.2, 4.3, 4.4 | Preserve on archive, view historical | API tests, UI tests |
| UR2.16 (track versions) | 4.1, 4.2 | generation_id tracking | Integration tests |
| UR2.23 (archiving) | 4.1, 4.2 | Archive instead of delete | Service layer tests |
| FR1.4 (audit logging) | 4.1, 4.3 | Log generation events | Audit log tests |
| FR4.1 (variant generation) | 4.1, 4.2 | Track strategy per generation | Service tests |
| FR4.3 (version codes) | 4.3, 4.4 | Display in history | UI tests |
| FR6.2 (match responses) | 4.2, 4.3 | Prevent deletion if has results | API constraint tests |

