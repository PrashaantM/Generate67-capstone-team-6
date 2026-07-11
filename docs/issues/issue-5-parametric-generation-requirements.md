# ISSUE 5: Ability to Generate Exam by Configuring Parameters

## Official Requirements Mapping

### User Requirements (UR)
- **UR2.6**: Must be able to add questions/question bank to an exam
  - *Current gap*: Only supports manual selection, not parametric selection from banks
- **UR2.9**: Must be able to configure exam parameters (number of versions, questions per exam, mandatory questions, difficulty distribution)
  - **🎯 PRIMARY REQUIREMENT**: This is the core requirement for parametric generation
  - *Current gap*: Configuration exists but is not used for automatic question selection
- **UR2.10**: Must be able to generate exams with (a) Single randomized variant (b) multiple randomized variants
  - *Implication*: Exam generation should support automated question selection before variant shuffling
- **UR2.21**: Must be able to create reusable exam templates for future terms (Layout, Section structure, Question selection rules)
  - **🎯 KEY REQUIREMENT**: "Question selection rules" implies automated selection logic
- **UR2.4**: Must be able to provide question banks with metadata (topic, difficulty, etc.)
  - *Prerequisite*: Metadata required for parametric selection filters

### Functional Requirements (FR)
- **FR4.1**: The system can generate randomized variants via:
  - Shuffled question/answer order
  - **Optional substitution from question pools** ← **🎯 CRITICAL: This explicitly requires automatic selection**
- **FR4.2**: The system will generate printable exam documents and corresponding answer keys from selected questions and question banks
  - *Implication*: "From question banks" suggests automated selection capability
- **FR3.1**: Questions can be reused across exams and tracked for coverage frequency
  - *Implication*: Automated selection should track question usage
- **FR5.1**: The system must support custom marking schemes, including per-question weighting
  - *Implication*: Automatic selection should assign appropriate marks per difficulty

---

## Main Issue Description

**Title:** Implement Parametric/Automatic Exam Generation from Configuration (UR2.9, FR4.1)

**Description:**
Currently, instructors must manually select every question for an exam through the Exam Builder interface. This is time-consuming for large exams and doesn't leverage the existing question bank organization by difficulty, topics, or other metadata.

**UR2.9 explicitly requires** the ability to configure exam parameters including "questions per exam" and "difficulty distribution", but the system only stores these values—it doesn't use them to automatically select questions.

**FR4.1 explicitly requires** "optional substitution from question pools", which means the system must support automatic question selection from pools based on criteria, not just manual selection.

**UR2.21 requires** "question selection rules" for reusable exam templates, which cannot be achieved with manual selection alone—it requires automated parametric generation.

**Current Problems:**
1. **UR2.9 Non-Compliance**: Configuration parameters are stored but not used
2. **FR4.1 Non-Compliance**: No "substitution from question pools" capability exists
3. **UR2.21 Non-Compliance**: Cannot create reusable templates with "question selection rules"
4. Manual selection doesn't scale for large exams (50+ questions)
5. Difficulty distribution must be manually balanced by instructor
6. No way to ensure consistent exam difficulty across terms

**Use Case (UR2.9 Compliance):**
An instructor wants to create a 20-question exam with:
- 6 easy questions (1 mark each) - 30% of exam
- 10 medium questions (2 marks each) - 50% of exam
- 4 hard questions (3 marks each) - 20% of exam
- Questions drawn from "Midterm Topics" question banks
- Total marks: 32

Instead of manually finding and selecting 20 questions with the right difficulty balance, the instructor configures these parameters per UR2.9, and the system automatically selects appropriate questions from the linked question banks per FR4.1.

**Goal:**
Implement automatic exam generation that allows instructors to specify parameters (UR2.9: number of questions, difficulty distribution, question pools) and have the system automatically select appropriate questions from the question banks (FR4.1: substitution from pools), attach them to the exam, and assign marks (FR5.1: per-question weighting).

**Acceptance Criteria:**
- [ ] **UR2.9 Compliance**: Instructors can configure exam generation parameters (count, difficulty distribution)
- [ ] **FR4.1 Compliance**: System performs "optional substitution from question pools" automatically
- [ ] **UR2.21 Compliance**: Configuration can be saved as reusable template with "question selection rules"
- [ ] **UR2.6 Enhancement**: Question banks linked to exam for automatic selection
- [ ] **FR5.1 Compliance**: Marks automatically assigned based on difficulty (custom weighting)
- [ ] System validates that sufficient questions exist matching criteria
- [ ] Preview functionality shows what questions would be selected
- [ ] Auto-generation attaches questions and assigns appropriate marks
- [ ] Manual selection mode still available as alternative (backward compatibility)
- [ ] Clear error messages when criteria cannot be met
- [ ] Reproducible generation with optional seed parameter
- [ ] Works with existing variant generation system (UR2.10)
- [ ] Question usage tracked per FR3.1

**Technical Scope:**
- Question selection algorithm (FR4.1: pool substitution logic)
- Backend API endpoints
- Frontend configuration UI (UR2.9 parameter configuration)
- Validation logic
- Integration testing
- Template saving (UR2.21)

**Regulatory Compliance:**
- Supports fair exam construction with consistent difficulty (UR2.9)
- Enables reusable exam patterns across terms (UR2.21)
- Maintains audit trail of automatic selections (FR1.4)

---

## Sub-Task 5.1: Question Pool Schema Validation and Enhancement

**Title:** Verify and Enhance Question Pool Infrastructure (UR2.6, UR2.4, FR4.1)

**Official Requirements:**
- **UR2.6**: Must be able to add questions/question bank to an exam
- **UR2.4**: Must be able to provide question banks with metadata (topic, difficulty, etc.)
- **FR4.1**: Optional substitution from question pools
- **UR2.9**: Configure difficulty distribution

**Description:**
Before implementing automatic question selection (FR4.1: pool substitution), we need to ensure the database schema properly supports question pools with filtering criteria. The system needs to link exams to question banks/pools (UR2.6) and store selection criteria (UR2.9) for automated generation (FR4.1).

**Technical Details:**
Review and enhance the existing question pool infrastructure to support parametric generation. The schema should allow instructors to specify which question banks to draw from (UR2.6) and apply filters based on metadata (UR2.4: difficulty, topic, etc.).

**Implementation Tasks:**

1. **Review existing schema** in `infrastructure/database/init/06_exam_question_pools.sql`:
   - Verify `exam_question_pool` or similar table exists
   - Check relationships to `exam`, `question_bank`, and `question` tables
   - Verify difficulty and topic metadata on questions (UR2.4)

2. **Add/verify required fields** on `question` table (UR2.4 compliance):
   - `difficulty_level` (easy, medium, hard) - **required for UR2.9**
   - `topic_tags` (JSONB array for flexible tagging)
   - `estimated_time_minutes`
   - `question_type` (for future filtering)
   - `usage_count` (for FR3.1: track coverage frequency)
   - `last_used_in_exam_id` (for FR3.1)

3. **Create or enhance `exam_question_pool` table** (UR2.6, FR4.1):
   ```sql
   CREATE TABLE IF NOT EXISTS exam_question_pool (
       pool_id SERIAL PRIMARY KEY,
       exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
       question_bank_id INTEGER NOT NULL REFERENCES question_bank(question_bank_id),
       difficulty_filter VARCHAR(20)[],  -- Array: ['easy', 'medium'] for UR2.9
       topic_filter JSONB,                -- {'tags': ['algebra', 'calculus']} per UR2.4
       max_questions INTEGER,             -- Limit from this pool
       priority INTEGER DEFAULT 1,        -- Selection priority order
       created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
       created_by_user_id INTEGER REFERENCES "user"(user_id),  -- FR1.4 audit
       UNIQUE(exam_id, question_bank_id)
   );
   ```

4. **Create indexes for performance** (support large question banks):
   - Index on `question.difficulty_level` for filtering (UR2.9)
   - GIN index on `question.topic_tags` for JSONB queries (UR2.4)
   - Index on `exam_question_pool.exam_id`
   - Index on `question.usage_count` for FR3.1 queries

5. **Add helper views** for question availability:
   ```sql
   -- View to show available questions per pool (FR4.1 pool substitution)
   CREATE VIEW available_questions_by_pool AS
   SELECT 
       ep.pool_id,
       ep.exam_id,
       q.question_id,
       q.difficulty_level,  -- UR2.9
       q.topic_tags,        -- UR2.4
       q.usage_count        -- FR3.1
   FROM exam_question_pool ep
   JOIN question_bank qb ON qb.question_bank_id = ep.question_bank_id
   JOIN question_bank_item qbi ON qbi.question_bank_id = qb.question_bank_id
   JOIN question q ON q.question_id = qbi.question_id
   WHERE q.status = 'active'
     AND (ep.difficulty_filter IS NULL OR q.difficulty_level = ANY(ep.difficulty_filter))
   ```

6. **Add constraints** per UR2.4:
   - Ensure `difficulty_level` is one of: easy, medium, hard
   - Validate `topic_tags` is valid JSONB array

**Acceptance Criteria:**
- [ ] **UR2.6 Compliance**: Schema supports linking exams to multiple question pools
- [ ] **UR2.4 Compliance**: Questions have difficulty and topic metadata fields
- [ ] **UR2.9 Compliance**: Difficulty filters can be applied to pools
- [ ] **FR4.1 Compliance**: Structure supports pool substitution queries
- [ ] **FR3.1 Compliance**: Usage tracking fields exist on questions
- [ ] Filters can be applied to question pools
- [ ] Indexes created for performant queries (handle 1000+ question banks)
- [ ] Migration script handles existing data
- [ ] Database constraints prevent invalid configurations
- [ ] Documentation updated with schema details

**Files to Create/Modify:**
- `infrastructure/database/init/06_exam_question_pools.sql`
- `infrastructure/database/migrations/002_enhance_question_pools.sql`
- `docs/database/schema.md`

**Dependencies:**
- None (foundation for other sub-tasks)

---

## Sub-Task 5.2: Implement Automatic Question Selection Algorithm

**Title:** Build Question Selection Service for Parametric Exam Generation (FR4.1, UR2.9)

**Official Requirements:**
- **FR4.1**: The system can generate randomized variants via optional substitution from question pools
  - **🎯 PRIMARY REQUIREMENT**: This is the core algorithm requirement
- **UR2.9**: Must be able to configure exam parameters (number of versions, questions per exam, mandatory questions, difficulty distribution)
  - **🎯 PRIMARY REQUIREMENT**: Algorithm must respect these parameters
- **FR5.1**: The system must support custom marking schemes, including per-question weighting
- **FR3.1**: Questions can be reused across exams and tracked for coverage frequency
- **UR2.21**: Question selection rules (for templates)

**Description:**
Implement the core algorithm that automatically selects questions from question pools (FR4.1: "substitution from question pools") based on configured parameters (UR2.9). The algorithm must respect difficulty distributions, pool preferences, and ensure variety while being deterministic with a seed for reproducibility (UR2.21: reusable rules).

**Technical Details:**
Create a new service module that handles the logic of selecting questions from available pools based on exam construction configuration. The service implements FR4.1's "optional substitution from question pools" requirement.

**Implementation Tasks:**

1. **Create new service file**: `backend/app/services/exam_auto_generation.py`

2. **Implement core selection function** (FR4.1 pool substitution):
   ```python
   async def select_questions_by_criteria(
       db: asyncpg.Connection,
       exam_id: int,
       config: ExamConstructionConfig,  # UR2.9 parameters
       seed: Optional[str] = None  # UR2.21 reproducible templates
   ) -> list[QuestionSelection]:
       """
       Automatically select questions from linked pools (FR4.1).
       
       Algorithm:
       1. Fetch available questions from all linked pools
       2. Group by difficulty level (UR2.9)
       3. Sample from each difficulty group according to distribution (UR2.9)
       4. Ensure no duplicates
       5. Track usage (FR3.1)
       6. Return with proposed marks based on difficulty (FR5.1)
       """
   ```

3. **Implement difficulty distribution matching** (UR2.9 compliance):
   ```python
   def apply_difficulty_distribution(
       available_questions: dict[str, list[Question]],
       distribution: dict[str, int],  # UR2.9: difficulty_distribution parameter
       seed: Optional[str] = None
   ) -> list[Question]:
       """
       Sample questions respecting difficulty ratios (UR2.9).
       
       Example (per UR2.9 configuration):
       distribution = {"easy": 6, "medium": 10, "hard": 4}
       Returns exactly 6 easy, 10 medium, 4 hard questions
       """
   ```

4. **Implement validation function** (UR2.9 parameter validation):
   ```python
   async def validate_question_pool(
       db: asyncpg.Connection,
       exam_id: int,
       config: ExamConstructionConfig  # UR2.9 parameters
   ) -> ValidationResult:
       """
       Check if sufficient questions exist to meet UR2.9 criteria.
       
       Returns:
       - is_valid: bool
       - available_count: dict[str, int] (by difficulty - UR2.9)
       - required_count: dict[str, int] (from UR2.9 config)
       - missing_count: dict[str, int]
       - warnings: list[str]
       """
   ```

5. **Implement marks assignment** (FR5.1 per-question weighting):
   ```python
   def calculate_marks_by_difficulty(
       difficulty: str,
       config: ExamConstructionConfig
   ) -> Decimal:
       """
       Assign marks based on difficulty level (FR5.1).
       
       Default strategy (customizable per FR5.1):
       - easy: 1 mark
       - medium: 2 marks
       - hard: 3 marks
       
       Adjustable via configuration.
       """
   ```

6. **Add usage tracking** (FR3.1 compliance):
   ```python
   async def update_question_usage(
       db: asyncpg.Connection,
       question_ids: list[int],
       exam_id: int
   ) -> None:
       """
       Track question reuse across exams (FR3.1).
       
       Updates:
       - question.usage_count
       - question.last_used_in_exam_id
       - Allows instructors to track coverage frequency
       """
   ```

7. **Add randomization with seed support** (UR2.21 reproducible templates):
   - Use `random.Random(seed)` for deterministic selection
   - Store seed in generation metadata for reproducibility
   - Default to random seed if not provided
   - Enables template reuse across terms (UR2.21)

8. **Handle mandatory questions** (UR2.9 requirement):
   ```python
   async def include_mandatory_questions(
       db: asyncpg.Connection,
       exam_id: int,
       config: ExamConstructionConfig
   ) -> list[Question]:
       """
       Handle UR2.9: mandatory questions parameter.
       
       Mandatory questions are included first, then remaining
       slots filled according to difficulty distribution.
       """
   ```

9. **Handle edge cases**:
   - Not enough questions in any difficulty category (UR2.9 validation)
   - No pools linked to exam (FR4.1 prerequisite)
   - Distribution doesn't sum to total questions (UR2.9 validation)
   - Duplicate questions across pools (FR4.1 pool overlap)
   - Respect question status (active only)
   - Respect course boundaries (UR2.6)

**Algorithm Pseudocode (FR4.1 + UR2.9):**
```python
1. Load all exam_question_pools for the exam (UR2.6)
2. For each pool, fetch eligible questions (FR4.1: from pools)
   - Active status only
   - Match difficulty_filter if specified (UR2.9)
   - Match topic_filter if specified (UR2.4)
3. Group all questions by difficulty level (UR2.9)
4. Include mandatory questions first (UR2.9)
5. For each difficulty in distribution (UR2.9):
   a. Check if enough questions available
   b. Random sample required count (using seed for UR2.21)
   c. Remove selected from available pool
6. Assign marks based on difficulty (FR5.1)
7. Update usage tracking (FR3.1)
8. Return QuestionSelection objects
```

**Acceptance Criteria:**
- [ ] **FR4.1 Compliance**: Algorithm performs "substitution from question pools" automatically
- [ ] **UR2.9 Compliance**: Respects all configuration parameters (count, distribution, mandatory)
- [ ] **UR2.21 Compliance**: Deterministic with seed (reproducible templates)
- [ ] **FR5.1 Compliance**: Assigns marks per difficulty (custom weighting)
- [ ] **FR3.1 Compliance**: Updates question usage tracking
- [ ] Algorithm selects correct number of questions per difficulty
- [ ] Respects difficulty distribution exactly
- [ ] No duplicate questions selected
- [ ] Handles insufficient questions gracefully
- [ ] Performance: < 1 second for pools with 1000+ questions
- [ ] Unit tests covering all edge cases
- [ ] Integration tests with real database

**Files to Create/Modify:**
- `backend/app/services/exam_auto_generation.py` (new)
- `backend/app/schemas/exam_questions.py` (add new schemas)
- `backend/tests/test_exam_auto_generation.py` (new)
- `backend/tests/integration/test_auto_generation_integration.py` (new)

**Dependencies:**
- Sub-task 5.1 (Question Pool Schema) must be completed first

---

## Sub-Task 5.3: Create REST API Endpoints for Auto-Generation

**Title:** Build API Endpoints for Parametric Exam Generation (UR2.9, FR4.1)

**Official Requirements:**
- **UR2.9**: Must be able to configure exam parameters
- **FR4.1**: Optional substitution from question pools
- **UR2.21**: Create reusable exam templates
- **FR1.4**: User activity must be logged for auditing
- **UR2.6**: Add questions/question bank to an exam

**Description:**
Create REST API endpoints that expose the automatic question selection functionality to the frontend. These endpoints implement the UR2.9 configuration interface and FR4.1 pool substitution capability.

**Technical Details:**
Add new endpoints to handle the full workflow: configuration validation → preview → generation. Integration with existing exam construction config endpoints (UR2.9).

**Implementation Tasks:**

1. **POST `/api/v1/exams/{exam_id}/auto-generate`** (UR2.9 + FR4.1 primary endpoint)
   - Generate exam questions automatically
   - Input: ExamAutoGenerateRequest (UR2.9 parameters)
   - Process:
     - Validate exam is in draft status
     - Check exam ownership
     - Validate sufficient questions available (FR4.1 pool availability)
     - Select questions using algorithm (FR4.1 substitution)
     - Attach questions to exam via bulk operation (UR2.6)
     - Assign marks and question numbers (FR5.1)
     - Update exam total_marks
     - Track usage (FR3.1)
     - Log action (FR1.4)
   - Output: List of attached questions

   **Request Schema (UR2.9 parameters):**
   ```python
   class ExamAutoGenerateRequest(BaseModel):
       questions_per_exam: int = Field(..., gt=0, le=200)  # UR2.9
       difficulty_distribution: dict[str, int]  # UR2.9 difficulty distribution
       pool_ids: list[int] = Field(default_factory=list)  # FR4.1 pools
       marks_by_difficulty: dict[str, Decimal] = Field(  # FR5.1 weighting
           default_factory=lambda: {
               "easy": Decimal("1.0"),
               "medium": Decimal("2.0"),
               "hard": Decimal("3.0")
           }
       )
       mandatory_question_ids: list[int] = Field(default_factory=list)  # UR2.9
       randomization_seed: Optional[str] = None  # UR2.21 templates
       save_as_template: bool = False  # UR2.21
       template_name: Optional[str] = None  # UR2.21
       
       @model_validator(mode="after")
       def validate_distribution_sum(self):
           # Check distribution sums to questions_per_exam (UR2.9)
           pass
   ```

2. **POST `/api/v1/exams/{exam_id}/preview-selection`** (UR2.9 validation)
   - Preview what questions would be selected (dry-run)
   - Same input as auto-generate
   - Process:
     - Run selection algorithm (FR4.1)
     - Don't attach to exam
     - Return example questions and metadata
   - Output: Preview with sample questions

   **Response Schema:**
   ```python
   class SelectionPreviewResponse(BaseModel):
       is_valid: bool
       total_questions: int  # UR2.9 questions_per_exam
       total_marks: Decimal  # FR5.1
       questions_by_difficulty: dict[str, int]  # UR2.9 distribution
       available_by_difficulty: dict[str, int]  # FR4.1 pool availability
       sample_questions: list[QuestionPreview]  # FR4.1 substitution preview
       usage_stats: dict[str, int]  # FR3.1 coverage frequency
       warnings: list[str]
       errors: list[str]
   ```

3. **GET `/api/v1/exams/{exam_id}/pool-availability`** (FR4.1 pool inspection)
   - Check question availability from linked pools
   - No request body
   - Returns counts by difficulty level (UR2.9)
   - Helps instructor understand constraints

   **Response Schema:**
   ```python
   class PoolAvailabilityResponse(BaseModel):
       exam_id: int
       linked_pools: list[PoolInfo]  # FR4.1
       total_available: int
       available_by_difficulty: dict[str, int]  # UR2.9
       available_by_topic: dict[str, int]  # UR2.4
       usage_distribution: dict[str, int]  # FR3.1
   ```

4. **POST `/api/v1/exams/{exam_id}/question-pools`** (UR2.6, FR4.1)
   - Link a question bank/pool to exam for auto-generation
   - Input: pool_id, optional filters (UR2.9 difficulty, UR2.4 topics)
   - Output: Created pool configuration
   - Log action (FR1.4)

5. **DELETE `/api/v1/exams/{exam_id}/question-pools/{pool_id}`** (UR2.6)
   - Remove pool link from exam
   - Validate exam is still in draft status
   - Log action (FR1.4)

6. **POST `/api/v1/exam-templates`** (UR2.21 reusable templates)
   - Save exam configuration as reusable template
   - Input: template_name, configuration (UR2.9 params), selection_rules
   - Output: Template ID
   - Enables "reusable exam templates for future terms" (UR2.21)

7. **GET `/api/v1/exam-templates`** (UR2.21)
   - List available templates for instructor
   - Filter by course or offering

8. **POST `/api/v1/exams/{exam_id}/apply-template/{template_id}`** (UR2.21)
   - Apply saved template to exam
   - Executes auto-generation with template rules

**Error Handling:**
- **400 Bad Request**: Invalid distribution (UR2.9), exam not draft
- **404 Not Found**: Exam or pools not found (UR2.6)
- **422 Unprocessable Entity**: Insufficient questions available (FR4.1)
- **403 Forbidden**: Not exam owner

**Acceptance Criteria:**
- [ ] **UR2.9 Compliance**: All configuration parameters exposed via API
- [ ] **FR4.1 Compliance**: Pool substitution endpoint implemented
- [ ] **UR2.21 Compliance**: Template save/load/apply endpoints working
- [ ] **UR2.6 Compliance**: Pool linking endpoints functional
- [ ] **FR1.4 Compliance**: All actions logged for auditing
- [ ] **FR3.1 Compliance**: Usage tracking updated after generation
- [ ] All endpoints implemented with proper routing
- [ ] Request validation using Pydantic schemas
- [ ] Authentication and authorization checks
- [ ] Ownership verification for exam access
- [ ] Proper HTTP status codes
- [ ] Clear error messages for validation failures
- [ ] API documentation in OpenAPI/Swagger
- [ ] Unit tests for each endpoint
- [ ] Integration tests for full workflow
- [ ] Rate limiting considerations for preview endpoint

**Files to Create/Modify:**
- `backend/app/routers/exam_questions.py`
- `backend/app/routers/exam_templates.py` (new - UR2.21)
- `backend/app/schemas/exam_questions.py`
- `backend/tests/test_exam_questions.py`
- `backend/tests/integration/test_exam_auto_generation_api.py`

**Dependencies:**
- Sub-task 5.2 (Selection Algorithm) must be completed first

---

## Sub-Task 5.4: Build Configuration UI for Auto-Generation

**Title:** Create Frontend Interface for Parametric Exam Configuration (UR2.9, FR4.1)

**Official Requirements:**
- **UR2.9**: Must be able to configure exam parameters (number of versions, questions per exam, mandatory questions, difficulty distribution)
  - **🎯 PRIMARY UI REQUIREMENT**: All UR2.9 parameters must have UI controls
- **FR4.1**: Optional substitution from question pools
- **UR2.21**: Must be able to create reusable exam templates
- **UR2.6**: Add questions/question bank to an exam

**Description:**
Build a user-friendly interface that allows instructors to configure automatic exam generation parameters (UR2.9), link question pools (UR2.6, FR4.1), preview the selection, and trigger generation. The UI should provide clear feedback about question availability and make it easy to adjust parameters to meet constraints.

**Technical Details:**
Create new React components for the auto-generation workflow and integrate them into the existing Exam Builder page. The UI must expose all UR2.9 configuration parameters and support FR4.1 pool selection.

**Implementation Tasks:**

1. **Create `ExamAutoGenerationPanel.jsx` component**:
   - Main container for auto-generation configuration (UR2.9 UI)
   - Sections:
     - Question pool selection (FR4.1)
     - Total questions input (UR2.9: questions_per_exam)
     - Difficulty distribution configuration (UR2.9: difficulty_distribution)
     - Mandatory questions selector (UR2.9: mandatory questions)
     - Marks assignment (FR5.1)
     - Template save/load (UR2.21)
     - Preview and generate buttons

2. **Create `DifficultyDistributionConfig.jsx` sub-component** (UR2.9 UI):
   - Input fields for each difficulty level
   - Visual representation (pie chart or bar chart)
   - Real-time validation (sum must equal total - UR2.9)
   - Slider or number input options
   - Show available vs required counts (FR4.1 pool availability)

   **UI Layout (UR2.9 configuration):**
   ```
   ┌─────────────────────────────────────┐
   │  Difficulty Distribution (UR2.9)    │
   ├─────────────────────────────────────┤
   │  Total Questions: [20]              │
   │                                     │
   │  Easy:    [6]  (12 available) ✓    │
   │  Medium:  [10] (15 available) ✓    │
   │  Hard:    [4]  (8 available)  ✓    │
   │                                     │
   │  Total: 20/20 ✓                    │
   │                                     │
   │  [Preview Selection] [Generate]     │
   └─────────────────────────────────────┘
   ```

3. **Create `QuestionPoolSelector.jsx` sub-component** (FR4.1, UR2.6):
   - List of available question banks
   - Checkboxes to select pools for generation (FR4.1)
   - Show question counts per pool
   - Show difficulty distribution per pool (UR2.9 preview)
   - Filter options by topic if needed (UR2.4)
   - "Link Question Bank" button (UR2.6)

4. **Create `MandatoryQuestionsSelector.jsx`** (UR2.9):
   - UI to specify mandatory questions parameter
   - Search and select specific questions
   - Show selected mandatory questions with remove option
   - Adjust difficulty distribution automatically when mandatory questions selected

5. **Create `MarksAssignmentConfig.jsx` sub-component** (FR5.1):
   - Input for marks per difficulty level
   - Default values: easy=1, medium=2, hard=3
   - Show calculated total marks
   - Option to use custom marks per question later
   - Validates per FR5.1 custom marking schemes

6. **Create `ExamTemplateManager.jsx`** (UR2.21):
   - Save current configuration as template
   - Input: template name
   - List saved templates
   - Load template button (applies to current exam)
   - Delete template button
   - Shows: template name, parameters, last used date

7. **Update `ExamBuilderPage.jsx`**:
   - Add mode toggle: "Manual Selection" | "Auto-Generate" (UR2.9)
   - Show appropriate UI based on mode
   - Preserve existing manual selection functionality (backward compatibility)
   - Add breadcrumb/step indicator
   - Integrate template selector (UR2.21)

   **Mode Toggle:**
   ```
   ┌───────────────────────────────────────────────┐
   │  [🔲 Manual Selection] [✓ Auto-Generate]      │
   │  Configuration (UR2.9) | Templates (UR2.21)   │
   └───────────────────────────────────────────────┘
   ```

8. **Implement Preview Modal** (UR2.9 validation):
   - Component: `GenerationPreviewModal.jsx`
   - Triggered by "Preview Selection" button
   - Shows:
     - Validation status (✓ or ✗)
     - Example questions that would be selected (FR4.1 preview)
     - Distribution breakdown (UR2.9)
     - Total marks calculation (FR5.1)
     - Usage frequency warnings (FR3.1)
     - Warnings or errors
   - Actions: "Looks Good - Generate" or "Adjust Parameters"

9. **Create API client functions** in `frontend/src/api/exams.js`:
   ```javascript
   export async function autoGenerateExam(examId, config)  // UR2.9 + FR4.1
   export async function previewQuestionSelection(examId, config)  // UR2.9
   export async function fetchPoolAvailability(examId)  // FR4.1
   export async function linkQuestionPool(examId, poolConfig)  // UR2.6
   export async function saveExamTemplate(template)  // UR2.21
   export async function fetchExamTemplates()  // UR2.21
   export async function applyExamTemplate(examId, templateId)  // UR2.21
   ```

10. **Add validation and error handling**:
    - Real-time validation as user types (UR2.9 parameters)
    - Show inline errors next to fields
    - Disable Generate button if validation fails
    - Show helpful error messages from API
    - Loading states during preview and generation

11. **Add success flow**:
    - After generation completes, show success message
    - Display number of questions attached (UR2.9 confirmation)
    - Show difficulty distribution achieved
    - Option to review questions or proceed to finalize
    - Update exam builder to show attached questions

**User Flow (UR2.9 + FR4.1 + UR2.21):**
```
1. Instructor navigates to Exam Builder
2. Toggles to "Auto-Generate" mode (UR2.9 UI)
3. Selects question pools (FR4.1 - checkboxes)
4. Sets total questions: 20 (UR2.9: questions_per_exam)
5. Configures distribution (UR2.9: difficulty_distribution):
   - Easy: 6
   - Medium: 10
   - Hard: 4
6. (Optional) Selects mandatory questions (UR2.9)
7. (Optional) Adjusts marks per difficulty (FR5.1)
8. (Optional) Saves as template "Midterm Pattern" (UR2.21)
9. Clicks "Preview Selection"
10. Reviews preview modal (FR4.1 pool substitution preview):
    - ✓ 6 easy questions available (12 total)
    - ✓ 10 medium questions available (15 total)
    - ✓ 4 hard questions available (8 total)
    - Shows 3 example questions
    - Usage stats shown (FR3.1)
11. Clicks "Generate Exam"
12. System performs FR4.1 pool substitution
13. Success message: "20 questions added to exam (UR2.9)"
14. Returns to exam builder showing attached questions
```

**Acceptance Criteria:**
- [ ] **UR2.9 Compliance**: UI exposes all configuration parameters
  - [ ] questions_per_exam input
  - [ ] difficulty_distribution configuration
  - [ ] mandatory questions selector
  - [ ] number_of_versions (existing)
- [ ] **FR4.1 Compliance**: Pool selection UI for substitution
- [ ] **UR2.21 Compliance**: Template save/load/apply functionality
- [ ] **UR2.6 Compliance**: Link question banks to exam
- [ ] **FR5.1 Compliance**: Custom marks configuration per difficulty
- [ ] Mode toggle between manual and auto-generation
- [ ] Configuration UI for all required parameters
- [ ] Real-time validation with helpful messages
- [ ] Preview functionality before generation
- [ ] Clear feedback on question availability (FR4.1)
- [ ] Loading states for async operations
- [ ] Error handling with user-friendly messages
- [ ] Success confirmation after generation
- [ ] Responsive design for different screen sizes
- [ ] Accessible (ARIA labels, keyboard navigation)
- [ ] Component tests with React Testing Library
- [ ] Integration tests for full workflow

**Files to Create/Modify:**
- `frontend/src/components/exams/ExamAutoGenerationPanel.jsx` (new)
- `frontend/src/components/exams/DifficultyDistributionConfig.jsx` (new)
- `frontend/src/components/exams/QuestionPoolSelector.jsx` (new)
- `frontend/src/components/exams/MandatoryQuestionsSelector.jsx` (new)
- `frontend/src/components/exams/MarksAssignmentConfig.jsx` (new)
- `frontend/src/components/exams/ExamTemplateManager.jsx` (new - UR2.21)
- `frontend/src/components/exams/GenerationPreviewModal.jsx` (new)
- `frontend/src/components/exams/ExamAutoGenerationPanel.module.css` (new)
- `frontend/src/pages/ExamBuilderPage.jsx`
- `frontend/src/api/exams.js`
- `frontend/src/tests/ExamAutoGenerationPanel.test.jsx` (new)
- `frontend/src/tests/ExamBuilderPage.test.jsx`

**Dependencies:**
- Sub-task 5.3 (API Endpoints) must be completed first

---

## Sub-Task 5.5: Implement Validation and Error Handling

**Title:** Add Comprehensive Validation for Auto-Generation Workflow (UR2.9, FR4.1)

**Official Requirements:**
- **UR2.9**: Configure exam parameters - must validate all parameters
- **FR4.1**: Optional substitution from question pools - must validate pool availability
- **UR2.21**: Reusable exam templates - must validate template consistency
- **UR2.6**: Add questions/question bank to exam - must validate bank access

**Description:**
Implement robust validation at both frontend and backend to ensure exam auto-generation requests comply with UR2.9 parameter requirements and FR4.1 pool availability constraints. Provide clear error messages when requirements cannot be met.

**Technical Details:**
Add validation logic across the full stack to catch configuration errors early and provide actionable feedback to instructors. Validation should occur at multiple stages: client-side (immediate feedback), API request (schema validation), and service layer (business logic validation).

**Implementation Tasks:**

1. **Backend Pydantic Validators** (`backend/app/schemas/exam_questions.py`):
   ```python
   class ExamAutoGenerateRequest(BaseModel):
       # ... fields per UR2.9 ...
       
       @model_validator(mode="after")
       def validate_distribution_sum(self):
           """UR2.9: Distribution must sum to questions_per_exam."""
           total = sum(self.difficulty_distribution.values())
           if total != self.questions_per_exam:
               raise ValueError(
                   f"Difficulty distribution ({total}) must sum to "
                   f"questions_per_exam ({self.questions_per_exam}). "
                   "UR2.9 requirement."
               )
           return self
       
       @model_validator(mode="after")
       def validate_difficulty_keys(self):
           """UR2.9: Only allow valid difficulty levels."""
           valid_levels = {"easy", "medium", "hard"}
           invalid = set(self.difficulty_distribution.keys()) - valid_levels
           if invalid:
               raise ValueError(
                   f"Invalid difficulty levels: {invalid}. "
                   f"Must be one of: {valid_levels} per UR2.9"
               )
           return self
       
       @model_validator(mode="after")
       def validate_mandatory_count(self):
           """UR2.9: Mandatory questions count must not exceed total."""
           if len(self.mandatory_question_ids) >= self.questions_per_exam:
               raise ValueError(
                   "Mandatory questions must be less than total questions. "
                   "UR2.9 requirement."
               )
           return self
       
       @model_validator(mode="after")
       def validate_marks_keys(self):
           """FR5.1: Marks keys must match distribution keys."""
           if set(self.marks_by_difficulty.keys()) != set(self.difficulty_distribution.keys()):
               raise ValueError(
                   "marks_by_difficulty keys must match difficulty_distribution keys. "
                   "FR5.1 requirement."
               )
           return self
   ```

2. **Service Layer Validation** (`backend/app/services/exam_auto_generation.py`):
   ```python
   class InsufficientQuestionsError(Exception):
       """Raised when FR4.1 pool substitution cannot meet UR2.9 requirements."""
       def __init__(self, required: dict, available: dict):
           self.required = required  # UR2.9 distribution
           self.available = available  # FR4.1 pool availability
           missing = {
               k: required[k] - available.get(k, 0) 
               for k in required 
               if required[k] > available.get(k, 0)
           }
           message = "Insufficient questions per UR2.9 distribution: " + ", ".join(
               f"need {v} more {k}" for k, v in missing.items()
           )
           super().__init__(message)
   
   class NoPoolsLinkedError(Exception):
       """Raised when FR4.1 pool substitution has no pools to draw from."""
       def __init__(self):
           super().__init__(
               "At least one question pool must be linked to the exam. "
               "FR4.1 requires pools for substitution. (UR2.6 to link pools)"
           )
   
   async def validate_and_select_questions(...):
       # Check pools exist (FR4.1 prerequisite)
       if not pool_ids:
           raise NoPoolsLinkedError()
       
       # Check exam status
       if exam_status != "draft":
           raise ValueError(
               "Can only auto-generate for draft exams. "
               "This prevents accidental changes to finalized exams."
           )
       
       # Check for existing questions
       existing_count = await count_exam_questions(db, exam_id)
       if existing_count > 0:
           raise ValueError(
               f"Exam already has {existing_count} questions. "
               "Remove them before auto-generating or continue with manual selection."
           )
       
       # Validate mandatory questions exist (UR2.9)
       if mandatory_question_ids:
           valid = await verify_questions_exist(db, mandatory_question_ids)
           if not valid:
               raise ValueError(
                   "Some mandatory questions (UR2.9) do not exist or are inactive."
               )
       
       # Check question availability per UR2.9 distribution (FR4.1 pool query)
       available = await count_available_questions(db, exam_id, pool_ids)
       for difficulty, count in distribution.items():
           if available.get(difficulty, 0) < count:
               raise InsufficientQuestionsError(distribution, available)
   ```

3. **Frontend Validation** (`frontend/src/components/exams/DifficultyDistributionConfig.jsx`):
   ```javascript
   function validateDistribution(distribution, totalQuestions, availability) {
       const errors = {};
       const warnings = [];
       
       // UR2.9: Check sum
       const sum = Object.values(distribution).reduce((a, b) => a + b, 0);
       if (sum !== totalQuestions) {
           errors.sum = `Distribution sum (${sum}) must equal total questions (${totalQuestions}). UR2.9 requirement.`;
       }
       
       // Check negative values
       Object.entries(distribution).forEach(([difficulty, count]) => {
           if (count < 0) {
               errors[difficulty] = "Count cannot be negative (UR2.9)";
           }
       });
       
       // FR4.1: Check availability from pools
       Object.entries(distribution).forEach(([difficulty, count]) => {
           const available = availability[difficulty] || 0;
           if (count > available) {
               errors[difficulty] = 
                   `Need ${count} ${difficulty} questions (UR2.9), only ${available} available in pools (FR4.1)`;
           } else if (count === available && available > 0) {
               warnings.push(
                   `Using all ${count} available ${difficulty} questions (no variety). ` +
                   `Consider linking more question banks (UR2.6).`
               );
           }
       });
       
       return { isValid: Object.keys(errors).length === 0, errors, warnings };
   }
   ```

4. **Error Message Templates**:
   Create clear, actionable error messages referencing requirements:
   ```javascript
   const ERROR_MESSAGES = {
       INSUFFICIENT_QUESTIONS: (difficulty, needed, available) =>
           `Not enough ${difficulty} questions to meet your UR2.9 distribution. ` +
           `Need ${needed}, found ${available} in linked pools (FR4.1). ` +
           `Add more ${difficulty} questions to the linked question banks (UR2.6) or ` +
           `reduce the ${difficulty} count in your distribution.`,
       
       NO_POOLS_LINKED: 
           "No question banks linked to this exam. FR4.1 requires pools for automatic " +
           "substitution. Link at least one question bank (UR2.6) to use auto-generation.",
       
       DISTRIBUTION_MISMATCH: (sum, total) =>
           `Distribution adds up to ${sum} questions, but UR2.9 requires total of ${total}. ` +
           `Adjust the distribution to match your total.`,
       
       EXAM_NOT_DRAFT:
           "Can only auto-generate for draft exams. This exam is finalized.",
       
       ALREADY_HAS_QUESTIONS: (count) =>
           `This exam already has ${count} questions. Remove them before ` +
           `using auto-generation, or continue with manual selection.`,
       
       TEMPLATE_INCOMPATIBLE: (templateName) =>
           `Template "${templateName}" (UR2.21) cannot be applied: insufficient questions ` +
           `in linked pools (FR4.1). Link additional question banks (UR2.6) or modify template.`
   };
   ```

5. **API Error Handling** (`backend/app/routers/exam_questions.py`):
   ```python
   @router.post("/{exam_id}/auto-generate")
   async def auto_generate_exam(...):
       try:
           result = await auto_generate_exam_questions(db, exam_id, payload)
           return result
       except NoPoolsLinkedError as e:
           raise HTTPException(
               status_code=status.HTTP_400_BAD_REQUEST,
               detail={
                   "message": str(e),
                   "requirement": "FR4.1",
                   "action": "Link question banks via UR2.6"
               }
           )
       except InsufficientQuestionsError as e:
           raise HTTPException(
               status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
               detail={
                   "message": str(e),
                   "requirement": "UR2.9 + FR4.1",
                   "required": e.required,
                   "available": e.available
               }
           )
       except ValueError as e:
           raise HTTPException(
               status_code=status.HTTP_400_BAD_REQUEST,
               detail=str(e)
           )
   ```

6. **Frontend Error Display**:
   ```jsx
   {errors.distribution && (
     <div className={styles.errorPanel} role="alert">
       <h4>Cannot Generate Exam (UR2.9 + FR4.1 Requirements Not Met)</h4>
       <ul>
         {Object.entries(errors.distribution).map(([difficulty, message]) => (
           <li key={difficulty}>
             <strong>{difficulty}:</strong> {message}
           </li>
         ))}
       </ul>
       <p className={styles.errorSuggestion}>
         <strong>Actions:</strong>
         <ul>
           <li>Link more question banks with {difficulty} questions (UR2.6)</li>
           <li>Adjust your UR2.9 difficulty distribution</li>
           <li>Add questions to existing banks (UR2.4)</li>
         </ul>
       </p>
     </div>
   )}
   ```

**Validation Checklist (Requirements Compliance):**
- [ ] **UR2.9**: Distribution sums to total questions
- [ ] **UR2.9**: All difficulty levels are valid (easy, medium, hard)
- [ ] **UR2.9**: All counts are non-negative integers
- [ ] **UR2.9**: Mandatory questions count < total questions
- [ ] **FR4.1**: Sufficient questions available per difficulty in linked pools
- [ ] **FR4.1**: At least one question pool linked
- [ ] **UR2.6**: Pool IDs exist and belong to same course
- [ ] **FR5.1**: Marks values are positive decimals
- [ ] Exam is in draft status
- [ ] Exam doesn't already have questions (or confirm overwrite)
- [ ] User has permission to access pools

**Error Categories:**
1. **Client-side validation errors**: Immediate feedback, block submission (UR2.9)
2. **API schema validation errors**: Caught by Pydantic, 422 response (UR2.9)
3. **Business logic errors**: Caught by service layer, 400/422 response (FR4.1)
4. **Unexpected errors**: Logged, 500 response with generic message

**Acceptance Criteria:**
- [ ] **UR2.9 Compliance**: All configuration parameters validated
- [ ] **FR4.1 Compliance**: Pool availability validated before generation
- [ ] **UR2.21 Compliance**: Template compatibility validated
- [ ] All validation rules implemented and tested
- [ ] Clear error messages for each validation failure
- [ ] Frontend prevents submission of invalid configurations
- [ ] Backend validates all inputs defensively
- [ ] Error responses include actionable suggestions
- [ ] Error messages reference relevant requirements (UR2.9, FR4.1, etc.)
- [ ] Validation errors don't expose sensitive information
- [ ] Unit tests for all validation functions
- [ ] Integration tests for validation workflows
- [ ] Error messages reviewed for clarity and tone

**Files to Create/Modify:**
- `backend/app/schemas/exam_questions.py`
- `backend/app/services/exam_auto_generation.py`
- `backend/app/routers/exam_questions.py`
- `frontend/src/components/exams/DifficultyDistributionConfig.jsx`
- `frontend/src/utils/validationErrors.js` (new)
- `backend/tests/test_validation.py` (new)
- `frontend/src/tests/validation.test.js` (new)

**Dependencies:**
- Sub-task 5.2 (Selection Algorithm)
- Sub-task 5.3 (API Endpoints)
- Sub-task 5.4 (Configuration UI)

---

## Sub-Task 5.6: Testing and Documentation

**Title:** Comprehensive Testing and Documentation for Auto-Generation Feature

**Official Requirements:**
- **All requirements**: Comprehensive testing ensures compliance
- **FR1.4**: Testing validates audit logging
- **UR2.9**: Testing validates parameter configuration
- **FR4.1**: Testing validates pool substitution logic
- **UR2.21**: Testing validates template functionality

**Description:**
Create thorough test coverage for the automatic exam generation feature at all levels (unit, integration, end-to-end) and document the feature for both developers and end users. Testing must verify compliance with UR2.9, FR4.1, and UR2.21.

**Technical Details:**
Write tests covering the full feature stack from algorithm correctness to UI behavior, and create documentation explaining how to use and maintain the feature.

**Implementation Tasks:**

1. **Backend Unit Tests** (`backend/tests/test_exam_auto_generation.py`):
   ```python
   # Test FR4.1: pool substitution algorithm
   def test_select_questions_with_perfect_distribution()  # UR2.9
   def test_select_questions_with_seed_is_deterministic()  # UR2.21
   def test_select_questions_excludes_inactive_questions()
   def test_select_questions_respects_difficulty_distribution()  # UR2.9
   def test_select_questions_assigns_correct_marks()  # FR5.1
   def test_insufficient_questions_raises_error()  # FR4.1 + UR2.9
   def test_no_pools_linked_raises_error()  # FR4.1
   def test_distribution_mismatch_raises_error()  # UR2.9
   def test_mandatory_questions_included_first()  # UR2.9
   def test_usage_tracking_updated()  # FR3.1
   def test_empty_pool_handled_gracefully()  # FR4.1
   def test_duplicate_questions_not_selected()
   ```

2. **Backend Integration Tests** (`backend/tests/integration/test_auto_generation_integration.py`):
   ```python
   def test_full_auto_generation_workflow()  # UR2.9 + FR4.1
   def test_auto_generate_then_finalize_then_variant_generation()  # UR2.10
   def test_auto_generate_with_multiple_pools()  # FR4.1
   def test_preview_then_generate_consistency()  # UR2.9
   def test_pool_availability_reflects_actual_questions()  # FR4.1
   def test_cannot_auto_generate_finalized_exam()
   def test_cannot_auto_generate_without_permissions()
   def test_template_save_and_apply()  # UR2.21
   def test_audit_log_created_for_generation()  # FR1.4
   ```

3. **Frontend Unit Tests** (`frontend/src/tests/ExamAutoGenerationPanel.test.jsx`):
   ```javascript
   // Test UR2.9 UI
   test('validates distribution sums to total')  // UR2.9
   test('disables generate button when validation fails')
   test('shows error messages for insufficient questions')  // FR4.1
   test('displays loading state during generation')
   test('calls API with correct UR2.9 parameters')
   test('shows success message after generation')
   test('handles API errors gracefully')
   test('template save and load works')  // UR2.21
   test('mandatory questions selector works')  // UR2.9
   ```

4. **Frontend Integration Tests** (`frontend/src/tests/AutoGenerationWorkflow.test.jsx`):
   ```javascript
   test('complete auto-generation workflow')  // UR2.9 + FR4.1
   test('toggle between manual and auto modes')
   test('preview shows accurate question sample')  // FR4.1
   test('generated questions appear in exam builder')  // UR2.6
   test('validation updates in real-time')  // UR2.9
   test('template application workflow')  // UR2.21
   ```

5. **Performance Tests**:
   - Test with large question pools (1000+ questions) - FR4.1 scalability
   - Measure selection algorithm execution time
   - Test concurrent auto-generation requests
   - Database query performance with indexes

6. **Requirements Compliance Tests** (new category):
   ```python
   # backend/tests/test_requirements_compliance.py
   def test_ur2_9_all_parameters_supported():
       """Verify UR2.9: number of versions, questions per exam, mandatory questions, difficulty distribution."""
       pass
   
   def test_fr4_1_pool_substitution_implemented():
       """Verify FR4.1: Optional substitution from question pools."""
       pass
   
   def test_ur2_21_template_functionality():
       """Verify UR2.21: Reusable exam templates with question selection rules."""
       pass
   
   def test_fr5_1_custom_marking_schemes():
       """Verify FR5.1: Per-question weighting."""
       pass
   
   def test_fr3_1_usage_tracking():
       """Verify FR3.1: Questions tracked for coverage frequency."""
       pass
   ```

7. **Edge Case Tests**:
   - Test with exactly enough questions (no variety) - FR4.1
   - Test with mixed difficulty pools - UR2.9
   - Test with questions lacking difficulty metadata - UR2.4
   - Test regeneration after manual edits
   - Test with very large exams (100+ questions) - UR2.9
   - Test template with incompatible pool - UR2.21

8. **API Documentation** (`docs/api/exam-auto-generation.md`):
   ```markdown
   # Automatic Exam Generation API
   
   ## Overview
   Endpoints for automatically generating exam questions based on UR2.9 criteria 
   using FR4.1 pool substitution.
   
   ## Requirements Implemented
   - **UR2.9**: Configure exam parameters
   - **FR4.1**: Optional substitution from question pools
   - **UR2.21**: Reusable exam templates
   - **UR2.6**: Link question banks to exam
   - **FR5.1**: Custom marking schemes
   - **FR3.1**: Question usage tracking
   
   ## Endpoints
   
   ### POST /api/v1/exams/{exam_id}/auto-generate
   Generate exam questions automatically from linked question pools.
   
   **Requirements**: UR2.9 + FR4.1
   
   **Request Body (UR2.9 parameters):**
   - questions_per_exam: Total number of questions (UR2.9)
   - difficulty_distribution: Breakdown by difficulty (UR2.9)
   - mandatory_question_ids: Specific questions to include (UR2.9)
   - pool_ids: Question banks to draw from (FR4.1)
   - marks_by_difficulty: Marks per difficulty level (FR5.1)
   - randomization_seed: Optional seed for reproducibility (UR2.21)
   
   **Response:** List of attached questions with metadata
   
   **Error Codes:**
   - 400: Invalid UR2.9 configuration
   - 422: Insufficient questions in pools (FR4.1)
   - 403: Permission denied
   
   ### POST /api/v1/exams/{exam_id}/preview-selection
   ...
   ```

9. **User Documentation** (`docs/user-guide/auto-generate-exams.md`):
   ```markdown
   # Automatically Generating Exams (UR2.9 + FR4.1)
   
   ## Overview
   This feature implements:
   - **UR2.9**: Configure exam parameters (questions per exam, difficulty distribution, mandatory questions)
   - **FR4.1**: Automatic substitution from question pools
   - **UR2.21**: Reusable exam templates
   
   ## When to Use Auto-Generation
   Use automatic exam generation when:
   - You need a large exam with specific difficulty distribution (UR2.9)
   - Your question banks are well-organized with metadata (UR2.4)
   - You want to ensure question variety across exam versions (FR4.1)
   - You want to reuse exam patterns across terms (UR2.21)
   
   ## Step-by-Step Guide
   
   ### 1. Link Question Banks (UR2.6)
   Navigate to Exam Builder and link one or more question banks to your exam.
   
   ### 2. Configure Parameters (UR2.9)
   - Select "Auto-Generate" mode
   - Set total questions (UR2.9: questions_per_exam)
   - Configure difficulty distribution (UR2.9: difficulty_distribution)
     - Easy: 30%
     - Medium: 50%
     - Hard: 20%
   - (Optional) Select mandatory questions (UR2.9)
   - (Optional) Adjust marks per difficulty (FR5.1)
   
   ### 3. Preview Selection (FR4.1)
   Click "Preview Selection" to see what questions would be selected from your pools.
   
   ### 4. Generate the Exam (FR4.1)
   Click "Generate" to perform automatic substitution from question pools.
   
   ### 5. (Optional) Save as Template (UR2.21)
   Save your configuration as a reusable template for future exams.
   
   ## Tips and Best Practices
   - Ensure question banks have sufficient questions (FR4.1)
   - Use difficulty metadata consistently (UR2.4, UR2.9)
   - Preview before generating
   - Use seeds for reproducible exams (UR2.21)
   - Review generated questions before finalizing
   ```

10. **Developer Documentation** (`docs/development/auto-generation-architecture.md`):
    ```markdown
    # Auto-Generation Architecture
    
    ## Requirements Mapping
    - **UR2.9**: Parameter configuration (exam_construction_config table)
    - **FR4.1**: Pool substitution algorithm (exam_auto_generation.py)
    - **UR2.21**: Template storage (exam_templates table)
    - **UR2.6**: Pool linking (exam_question_pool table)
    
    ## Components
    - Selection Algorithm (exam_auto_generation.py) - implements FR4.1
    - API Layer (exam_questions.py) - exposes UR2.9 configuration
    - UI Components (ExamAutoGenerationPanel.jsx) - UR2.9 parameters
    - Template Manager (exam_templates.py) - UR2.21
    
    ## Algorithm Details (FR4.1)
    The selection algorithm implements "optional substitution from question pools":
    1. Query all linked pools (exam_question_pool)
    2. Filter by UR2.9 criteria (difficulty, mandatory)
    3. Stratified random sampling per UR2.9 distribution
    4. Track usage per FR3.1
    5. Assign marks per FR5.1
    
    ## Extending the Feature
    To add new selection criteria:
    1. Update database schema (UR2.4 metadata)
    2. Modify selection algorithm (FR4.1 logic)
    3. Update API schemas (UR2.9 parameters)
    4. Add UI controls (UR2.9 configuration)
    ```

11. **Test Data Setup** (`backend/tests/fixtures/auto_generation_fixtures.py`):
    ```python
    @pytest.fixture
    def populated_question_pools(db):
        """
        Create question banks with balanced difficulty distribution (UR2.4, UR2.9).
        
        Creates 3 question banks with:
        - Easy: 15 questions per bank
        - Medium: 20 questions per bank
        - Hard: 10 questions per bank
        
        Supports testing FR4.1 pool substitution with UR2.9 distributions.
        """
        pass
    ```

**Test Coverage Goals:**
- Backend: > 95% line coverage
- Frontend: > 85% line coverage
- All UR2.9 parameters tested
- All FR4.1 pool substitution paths tested
- All error paths tested
- All edge cases covered

**Acceptance Criteria:**
- [ ] All unit tests passing
- [ ] All integration tests passing
- [ ] **UR2.9 Compliance**: All parameters tested
- [ ] **FR4.1 Compliance**: Pool substitution logic tested
- [ ] **UR2.21 Compliance**: Template functionality tested
- [ ] **FR3.1 Compliance**: Usage tracking verified
- [ ] **FR5.1 Compliance**: Marking schemes tested
- [ ] Test coverage meets goals
- [ ] Performance tests show acceptable speed
- [ ] API documentation complete with requirements mapping
- [ ] User guide written and reviewed
- [ ] Developer documentation complete
- [ ] Example test data available
- [ ] CI/CD pipeline includes new tests
- [ ] Manual testing checklist created and executed
- [ ] Requirements traceability documented

**Test Scenarios Document:**
Create `docs/testing/auto-generation-test-scenarios.md`:
```markdown
# Auto-Generation Test Scenarios (Requirements Compliance)

## UR2.9 Configuration Tests
1. Happy path: Configure 20 questions, 6 easy, 10 medium, 4 hard
2. Validation: Distribution doesn't sum to total (UR2.9 error)
3. Mandatory: Include 3 mandatory questions (UR2.9)
4. Edge: Adjust distribution after selecting mandatory (UR2.9)

## FR4.1 Pool Substitution Tests
1. Happy path: Select from multiple pools
2. Error: Insufficient questions in pools
3. Edge: Exactly enough questions (no variety)
4. Multiple: Overlapping questions across pools

## UR2.21 Template Tests
1. Save configuration as template
2. Load template to new exam
3. Apply template with insufficient pools
4. Reproducible generation with seed

## Integration Tests
1. Auto-generate → finalize → generate variants (UR2.10)
2. Auto-generate → manual edit → finalize
3. Template → auto-generate → save new template
4. Regression: Manual selection still works
```

**Files to Create/Modify:**
- `backend/tests/test_exam_auto_generation.py` (new)
- `backend/tests/test_requirements_compliance.py` (new)
- `backend/tests/integration/test_auto_generation_integration.py` (new)
- `backend/tests/fixtures/auto_generation_fixtures.py` (new)
- `frontend/src/tests/ExamAutoGenerationPanel.test.jsx` (new)
- `frontend/src/tests/AutoGenerationWorkflow.test.jsx` (new)
- `docs/api/exam-auto-generation.md` (new)
- `docs/user-guide/auto-generate-exams.md` (new)
- `docs/development/auto-generation-architecture.md` (new)
- `docs/testing/auto-generation-test-scenarios.md` (new)
- `docs/requirements/traceability-matrix.md` (update)

**Dependencies:**
- All previous sub-tasks must be completed first

---

## Requirements Traceability Matrix - Issue 5

| Requirement | Sub-Task | Implementation | Verification |
|------------|----------|----------------|--------------|
| UR2.9 (configure exam parameters) | 5.1, 5.2, 5.3, 5.4, 5.5 | Full parameter configuration UI + backend | Config tests, API tests, UI tests |
| FR4.1 (pool substitution) | 5.1, 5.2, 5.3, 5.4 | Selection algorithm + pool linking | Algorithm tests, integration tests |
| UR2.21 (reusable templates) | 5.2, 5.3, 5.4 | Template save/load/apply | Template tests, reproducibility tests |
| UR2.6 (add question banks) | 5.1, 5.3, 5.4 | Pool linking endpoints + UI | API tests, UI tests |
| FR5.1 (custom marking) | 5.2, 5.3, 5.4 | Marks assignment logic | Service tests, API tests |
| FR3.1 (usage tracking) | 5.1, 5.2 | Usage count fields + update logic | DB tests, service tests |
| UR2.4 (question metadata) | 5.1 | Difficulty/topic fields | Schema tests |
| FR1.4 (audit logging) | 5.3 | Log generation events | Audit log tests |
| UR2.10 (generate variants) | 5.6 | Integration with variant generation | Integration tests |

