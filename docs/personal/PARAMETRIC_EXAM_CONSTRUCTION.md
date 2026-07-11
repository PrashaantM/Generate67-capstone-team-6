# Parametric Exam Construction

## Overview

**Parametric Exam Construction** enables dynamic question selection from question banks based on difficulty distribution and mandatory question requirements. This is implemented as part of **Issue #5: Parametric Exam Generation**.

## Key Features

### 1. Difficulty-Based Question Selection
- Specify how many questions of each difficulty level (easy, medium, hard)
- System randomly selects questions from the bank to match distribution
- Example: 3 easy (30%), 5 medium (50%), 2 hard (20%)

### 2. Mandatory Questions
- Mark specific questions as "mandatory"
- These questions appear in **ALL exam variants**
- Useful for key concepts that must be tested

### 3. Question Bank Integration
- Pull questions directly from question banks
- No need to manually add each question to the exam
- Different question sets can be generated for different variants

### 4. Dynamic Exam Construction
- Each time you "construct" the exam, different questions are selected
- Maintains difficulty distribution
- Always includes mandatory questions

## Database Schema

### Tables Involved

1. **`exam_question_pool`**
   ```sql
   pool_id                 SERIAL PRIMARY KEY
   exam_id                 INTEGER (FK to exam)
   bank_id                 INTEGER (FK to question_bank)
   questions_to_draw       INTEGER  -- Total questions to select
   difficulty_distribution JSONB    -- {"easy": 3, "medium": 5, "hard": 2}
   ```

2. **`exam_construction_config`**
   ```sql
   exam_id                 INTEGER PRIMARY KEY
   number_of_versions      INTEGER  -- How many variants to generate
   questions_per_exam      INTEGER  -- Total questions per exam
   shuffle_questions       BOOLEAN  -- Shuffle question order in variants
   shuffle_answers         BOOLEAN  -- Shuffle answer options
   difficulty_distribution JSONB    -- {"easy": 3, "medium": 5, "hard": 2}
   ```

3. **`exam_question`**
   ```sql
   exam_question_id        SERIAL PRIMARY KEY
   exam_id                 INTEGER
   question_id             INTEGER
   question_number         INTEGER
   marks                   NUMERIC
   is_mandatory            BOOLEAN  -- TRUE for mandatory questions
   ```

4. **`question_bank`**
   - Contains pools of questions with varied difficulty levels

5. **`question`**
   - Individual questions with `difficulty` field (easy, medium, hard)

## How It Works

### Step 1: Create Question Bank
```sql
INSERT INTO question_bank (course_id, created_by_user_id, bank_name, description)
VALUES (1, 2, 'Software Testing Bank', 'Questions for software testing exams');
```

### Step 2: Add Questions with Varied Difficulty
```sql
-- Add easy questions
INSERT INTO question (question_text, difficulty, topic, status)
VALUES ('What is unit testing?', 'easy', 'Testing Basics', 'active');

-- Add medium questions
INSERT INTO question (question_text, difficulty, topic, status)
VALUES ('Explain integration testing patterns', 'medium', 'Testing', 'active');

-- Add hard questions
INSERT INTO question (question_text, difficulty, topic, status)
VALUES ('Design a testing strategy for microservices', 'hard', 'Advanced', 'active');
```

### Step 3: Configure Exam to Use Question Bank
```sql
-- Link exam to question bank with difficulty distribution
INSERT INTO exam_question_pool (
    exam_id, 
    bank_id, 
    questions_to_draw,
    difficulty_distribution
)
VALUES (
    5,  -- Exam ID
    2,  -- Bank ID
    10, -- Total questions
    '{"easy": 3, "medium": 5, "hard": 2}'::jsonb
);

-- Configure exam construction settings
INSERT INTO exam_construction_config (
    exam_id,
    number_of_versions,
    questions_per_exam,
    shuffle_questions,
    shuffle_answers,
    difficulty_distribution
)
VALUES (
    5,   -- Exam ID
    5,   -- Generate 5 variants
    10,  -- 10 questions per exam
    TRUE,
    TRUE,
    '{"easy": 3, "medium": 5, "hard": 2}'::jsonb
);
```

### Step 4: Add Mandatory Questions (Optional)
```sql
-- Add a mandatory question that MUST appear in all variants
INSERT INTO exam_question (
    exam_id,
    question_id,
    question_number,
    marks,
    is_mandatory
)
VALUES (
    5,    -- Exam ID
    100,  -- Question ID
    1,    -- Position
    1.00,
    TRUE  -- Mandatory
);
```

### Step 5: Construct Exam from Pool
```python
from app.services.parametric_exam_construction import construct_exam_from_pool

# This selects questions from the bank based on difficulty distribution
result = await construct_exam_from_pool(db, exam_id=5)

# Result:
# {
#     "exam_id": 5,
#     "questions_added": 8,          # Non-mandatory questions added
#     "mandatory_questions": 2,       # Mandatory questions already in exam
#     "difficulty_breakdown": {
#         "easy": 3,
#         "medium": 5,
#         "hard": 2
#     },
#     "total_questions": 10
# }
```

### Step 6: Generate Variants
Once the exam is constructed with questions, generate variants normally:
```sql
-- Finalize the exam
UPDATE exam SET status = 'finalized' WHERE exam_id = 5;
```

Then use the variant generation UI or API to create variants.

## Example: Full Workflow

See the demo seed file: `infrastructure/database/init/99_parametric_exam_seed.sql`

This creates:
- **Question bank** with 30 questions (10 easy, 15 medium, 5 hard)
- **Exam ID 5**: Parametric Construction Demo Exam
- **Configuration**: Draw 10 questions (3 easy, 5 medium, 2 hard)
- **2 mandatory questions**: 1 easy, 1 medium
- **Auto-constructed**: 8 additional questions selected randomly

### Testing the Demo

1. **View the constructed exam:**
   ```sql
   SELECT eq.question_number, eq.is_mandatory, q.difficulty, q.question_text
   FROM exam_question eq
   JOIN question q ON eq.question_id = q.question_id
   WHERE eq.exam_id = 5
   ORDER BY eq.question_number;
   ```

2. **Generate variants** (frontend):
   - Navigate to Exam ID 5
   - Click "Generate Variants"
   - Set count (e.g., 5 variants)
   - Click Confirm
   - Each variant will have the same difficulty distribution but may have different questions (except mandatory ones)

3. **Reconstruct with different questions:**
   ```python
   # Clear non-mandatory questions
   from app.services.parametric_exam_construction import clear_non_mandatory_questions
   await clear_non_mandatory_questions(db, exam_id=5)
   
   # Reconstruct with new random selection
   await construct_exam_from_pool(db, exam_id=5)
   ```

## Service API

### `construct_exam_from_pool(db, exam_id, rng=None)`

**Purpose**: Constructs an exam by selecting questions from a linked question bank.

**Arguments**:
- `db`: Database connection
- `exam_id`: ID of the exam to construct
- `rng`: Optional random number generator for reproducibility

**Returns**:
```python
{
    "exam_id": int,
    "questions_added": int,
    "mandatory_questions": int,
    "difficulty_breakdown": {"easy": int, "medium": int, "hard": int},
    "total_questions": int
}
```

**Raises**:
- `LookupError`: If exam or pool configuration not found
- `InsufficientQuestionsError`: If bank doesn't have enough questions

### `clear_non_mandatory_questions(db, exam_id)`

**Purpose**: Removes all non-mandatory questions from an exam.

**Arguments**:
- `db`: Database connection
- `exam_id`: ID of the exam

**Returns**: Number of questions removed (int)

## Benefits

1. **Reduced Manual Work**: No need to manually select and add each question
2. **Fairness**: Different students can get different (but equivalent) exams
3. **Security**: Reduces cheating by having multiple question sets
4. **Consistency**: All exams maintain the same difficulty distribution
5. **Flexibility**: Easy to update question pools without touching exams
6. **Mandatory Content**: Ensure key concepts are always tested

## Future Enhancements

### Planned for Issue #5
- [ ] UI for configuring difficulty distribution
- [ ] API endpoint to trigger exam construction
- [ ] Support for topic-based selection (not just difficulty)
- [ ] Learning outcome alignment
- [ ] Question pool weights (prefer certain questions)

### Potential Future Features
- Auto-construction during variant generation
- Multiple question banks per exam
- Question difficulty adaptation based on historical data
- Topic coverage requirements
- Question reuse constraints (avoid same question in multiple exams)

## Files

- **Service**: `backend/app/services/parametric_exam_construction.py`
- **Seed Data**: `infrastructure/database/init/99_parametric_exam_seed.sql`
- **Test Script**: `backend/test_parametric.py`
- **Schema**: `infrastructure/database/init/06_exam_question_pools.sql`

## Related Issues

- **Issue #4**: Exam Variant History Preservation
- **Issue #5**: Parametric Exam Generation (this feature)
- **Issue #10**: Add Randomize, Edit, and Manage-Parameter Controls
