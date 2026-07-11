# Multiple Variant Sets: Assessment Quality & Analytics

## Overview

The system supports **multiple active variant sets** for comprehensive educational assessment and analytics. Each "generation" represents a different set of variants that can be used for:

1. **Pedagogical Research**: Analyze variant difficulty and fairness
2. **Teaching Effectiveness**: Compare student performance across different question sets
3. **Question Quality**: Identify which questions work well and which need revision
4. **Learning Outcomes**: Measure concept mastery across different assessment approaches
5. **Academic Integrity**: Different sections receive different variants (bonus benefit)

## Educational Value

### 1. Variant Fairness Analysis

**Problem**: Are all variants equally difficult?

**Solution**: Generate multiple sets and compare average scores:

```sql
-- Compare average scores across variant sets
SELECT 
    vgs.generation_id,
    vgs.notes as set_label,
    ev.variant_label,
    COUNT(ser.student_exam_result_id) as students,
    AVG(ser.total_score) as avg_score,
    STDDEV(ser.total_score) as score_stddev,
    MIN(ser.total_score) as min_score,
    MAX(ser.total_score) as max_score
FROM variant_generation_session vgs
JOIN exam_variant ev ON vgs.generation_id = ev.generation_id
JOIN student_variant_assignment sva ON ev.variant_id = sva.variant_id
JOIN student_exam_result ser ON sva.variant_id = ser.variant_id
WHERE vgs.exam_id = 5
GROUP BY vgs.generation_id, vgs.notes, ev.variant_label
ORDER BY vgs.generation_id, ev.variant_label;
```

**Interpretation**:
- If `avg_score` varies significantly between variants → unfair assessment
- High `score_stddev` → variant discriminates well between students
- Adjust difficulty for future exams based on results

### 2. Teaching Effectiveness Measurement

**Problem**: Which topics need more instructional time?

**Solution**: Analyze performance by topic and difficulty:

```sql
-- Topic performance analysis across all variants
SELECT 
    q.topic,
    q.difficulty,
    COUNT(DISTINCT sqr.student_question_response_id) as responses,
    SUM(CASE WHEN sqr.is_correct THEN 1 ELSE 0 END) as correct,
    AVG(CASE WHEN sqr.is_correct THEN 1.0 ELSE 0.0 END) as success_rate,
    COUNT(DISTINCT vq.variant_id) as variants_used
FROM question q
JOIN exam_question eq ON q.question_id = eq.question_id
JOIN variant_question vq ON eq.exam_question_id = vq.exam_question_id
JOIN variant_answer_option vao ON vq.variant_question_id = vao.variant_question_id
JOIN student_question_response sqr ON vao.variant_answer_option_id = sqr.selected_variant_answer_option_id
WHERE eq.exam_id = 5
GROUP BY q.topic, q.difficulty
ORDER BY success_rate ASC;
```

**Insights**:
- Topics with low `success_rate` → need more teaching emphasis
- Compare success rates before/after curriculum changes
- Identify if difficulty matches actual student performance

### 3. Question Quality Analysis

**Problem**: Which questions are good discriminators?

**Solution**: Calculate discrimination index per question:

```sql
-- Question discrimination analysis
WITH student_scores AS (
    SELECT 
        ser.student_exam_result_id,
        ser.total_score,
        CASE 
            WHEN ser.percentage >= 70 THEN 'high'
            ELSE 'low'
        END as performance_group
    FROM student_exam_result ser
    WHERE ser.upload_id IN (
        SELECT upload_id FROM result_upload WHERE exam_id = 5
    )
),
question_performance AS (
    SELECT 
        q.question_id,
        q.question_text,
        q.difficulty,
        ss.performance_group,
        COUNT(*) as attempts,
        SUM(CASE WHEN sqr.is_correct THEN 1 ELSE 0 END) as correct
    FROM question q
    JOIN exam_question eq ON q.question_id = eq.question_id
    JOIN variant_question vq ON eq.exam_question_id = vq.exam_question_id
    JOIN variant_answer_option vao ON vq.variant_question_id = vao.variant_question_id
    JOIN student_question_response sqr ON vao.variant_answer_option_id = sqr.selected_variant_answer_option_id
    JOIN student_exam_result ser ON sqr.student_exam_result_id = ser.student_exam_result_id
    JOIN student_scores ss ON ser.student_exam_result_id = ss.student_exam_result_id
    WHERE eq.exam_id = 5
    GROUP BY q.question_id, q.question_text, q.difficulty, ss.performance_group
)
SELECT 
    qp_high.question_id,
    LEFT(qp_high.question_text, 60) as question_preview,
    qp_high.difficulty,
    ROUND(qp_high.correct::numeric / qp_high.attempts, 2) as high_performers_rate,
    ROUND(qp_low.correct::numeric / qp_low.attempts, 2) as low_performers_rate,
    ROUND((qp_high.correct::numeric / qp_high.attempts) - 
          (qp_low.correct::numeric / qp_low.attempts), 2) as discrimination_index
FROM question_performance qp_high
JOIN question_performance qp_low ON qp_high.question_id = qp_low.question_id
WHERE qp_high.performance_group = 'high' 
  AND qp_low.performance_group = 'low'
ORDER BY discrimination_index DESC;
```

**Interpretation**:
- `discrimination_index > 0.3` → Good question (high performers do better)
- `discrimination_index ≈ 0` → Poor question (doesn't discriminate)
- `discrimination_index < 0` → Very poor question (low performers do better!)

### 4. Longitudinal Teaching Impact

**Problem**: Is teaching improving over semesters?

**Solution**: Compare performance across different terms using different variant sets:

```sql
-- Compare performance across offerings using different variant sets
SELECT 
    co.term,
    co.year,
    co.section,
    vgs.generation_id,
    COUNT(DISTINCT s.student_id) as students,
    AVG(ser.percentage) as avg_percentage,
    STDDEV(ser.percentage) as stddev_percentage
FROM course_offering co
JOIN exam e ON co.offering_id = e.offering_id
JOIN variant_generation_session vgs ON e.exam_id = vgs.exam_id
JOIN exam_variant ev ON vgs.generation_id = ev.generation_id
JOIN student_variant_assignment sva ON ev.variant_id = sva.variant_id
JOIN student_exam_result ser ON sva.variant_id = ser.variant_id
WHERE e.exam_title LIKE '%Midterm%'
GROUP BY co.term, co.year, co.section, vgs.generation_id
ORDER BY co.year, co.term, co.section;
```

**Insight**: Track if curriculum changes lead to improved student outcomes over time.

### 5. Distractor Effectiveness Analysis

**Problem**: Are wrong answer options working properly?

**Solution**: Analyze how often each distractor is chosen:

```sql
-- Distractor analysis (which wrong answers are attractive?)
SELECT 
    q.question_id,
    LEFT(q.question_text, 50) as question,
    ao.option_text as answer_choice,
    ao.is_correct,
    COUNT(sqr.student_question_response_id) as times_selected,
    ROUND(COUNT(sqr.student_question_response_id)::numeric / 
          SUM(COUNT(sqr.student_question_response_id)) OVER (PARTITION BY q.question_id) * 100, 1) 
          as percentage
FROM question q
JOIN answer_option ao ON q.question_id = ao.question_id
JOIN variant_answer_option vao ON ao.answer_option_id = vao.answer_option_id
LEFT JOIN student_question_response sqr ON vao.variant_answer_option_id = sqr.selected_variant_answer_option_id
WHERE q.question_id IN (SELECT question_id FROM exam_question WHERE exam_id = 5)
GROUP BY q.question_id, q.question_text, ao.answer_option_id, ao.option_text, ao.is_correct
ORDER BY q.question_id, times_selected DESC;
```

**Good Question Indicators**:
- Correct answer selected 50-70% of the time
- Each distractor selected by 10-20% of students
- No distractor is never selected (wasted option)

## Use Cases

### Academic Use Cases

1. **A/B Testing**: Test two different question phrasings
   - Generate Set 1 with original questions
   - Generate Set 2 with rephrased questions
   - Compare which version students perform better on

2. **Curriculum Assessment**: Measure concept retention
   - Generate Set 1: Cover topics from first half
   - Generate Set 2: Cover topics from second half
   - Compare mastery across different instructional periods

3. **Question Bank Validation**: Test new questions
   - Generate Set 1: Established, validated questions
   - Generate Set 2: New experimental questions
   - Compare difficulty and discrimination

4. **Fairness Auditing**: Ensure equity
   - Generate multiple sets
   - Compare performance across demographics
   - Identify biased questions

### Operational Use Cases

5. **Multiple Sections**: Different sections, different variants
   - Section A gets Set 1, Section B gets Set 2
   - Reduces answer sharing between sections

6. **Time-Shifted Exams**: Morning vs afternoon
   - Morning exam uses Set 1
   - Afternoon exam uses Set 2
   - Students can't communicate answers between slots

7. **Make-Up Exams**: Equivalent but different
   - Original exam uses Set 1
   - Make-up exam uses Set 2
   - Maintain fairness for late test-takers

8. **Re-Assessment**: Track improvement
   - Initial assessment uses Set 1
   - Re-assessment after intervention uses Set 2
   - Measure learning gains

## How It Works

### Concept: Generation = Variant Set

```
Exam: "Midterm 2026"
  ├─ Generation 1 (Set 1): 5 variants (A, B, C, D, E)
  │    └─ Assigned to: Section 001 students
  │
  ├─ Generation 2 (Set 2): 5 variants (A, B, C, D, E)  
  │    └─ Assigned to: Section 002 students
  │
  └─ Generation 3 (Set 3): 3 variants (A, B, C)
       └─ Assigned to: Make-up exam students
```

**Key Points:**
- Each generation has its own set of variants
- Variants within a generation share the same difficulty distribution
- Variants across generations have different questions/orders
- Multiple generations can be active simultaneously

## Database Tracking

### Generation Metadata: `variant_generation_session`

```sql
SELECT 
    generation_id,
    exam_id,
    count,                  -- How many variants in this set
    strategy,               -- Shuffle strategy used
    generated_at,           -- When created
    generated_by_user_id,   -- Who created it
    is_active,              -- Active or Archived
    notes                   -- Optional notes (e.g., "Section 001")
FROM variant_generation_session
WHERE exam_id = 5 AND is_active = TRUE;
```

### Variants: `exam_variant`

```sql
SELECT 
    variant_id,
    exam_id,
    variant_label,          -- 'A', 'B', 'C', etc.
    generation_id,          -- Which set this variant belongs to
    status,
    generated_at
FROM exam_variant
WHERE exam_id = 5
ORDER BY generation_id, variant_label;
```

### Student Assignments: `student_variant_assignment`

```sql
-- Track which student got which variant
SELECT 
    sva.student_id,
    s.student_number,
    s.first_name,
    s.last_name,
    ev.variant_label,
    ev.generation_id,
    sva.assigned_at
FROM student_variant_assignment sva
JOIN student s ON sva.student_id = s.student_id
JOIN exam_variant ev ON sva.variant_id = ev.variant_id
WHERE sva.exam_id = 5
ORDER BY ev.generation_id, ev.variant_label, s.last_name;
```

### Complete Tracking Query

```sql
-- See which students took which variants from which generation
SELECT 
    vgs.generation_id,
    vgs.generated_at as set_created,
    vgs.notes as set_label,
    ev.variant_label,
    ev.variant_id,
    COUNT(sva.student_id) as students_assigned,
    STRING_AGG(CONCAT(s.first_name, ' ', s.last_name), ', ') as student_names
FROM variant_generation_session vgs
JOIN exam_variant ev ON vgs.generation_id = ev.generation_id
LEFT JOIN student_variant_assignment sva ON ev.variant_id = sva.variant_id
LEFT JOIN student s ON sva.student_id = s.student_id
WHERE vgs.exam_id = 5
GROUP BY vgs.generation_id, vgs.generated_at, vgs.notes, ev.variant_label, ev.variant_id
ORDER BY vgs.generation_id, ev.variant_label;
```

## Workflow

### 1. Create First Variant Set

```javascript
// Frontend: Click "Generate New Set"
POST /api/v1/exams/5/generate-variants
{
  "count": 5,
  "strategy": "both"
}

// Result: Generation 1 created with 5 variants (A-E)
```

### 2. Assign to Student Group (Section 001)

```sql
-- Add note to identify which group uses this set
UPDATE variant_generation_session
SET notes = 'Section 001 - Morning'
WHERE generation_id = 1;

-- Assign students to variants (example: round-robin)
INSERT INTO student_variant_assignment (exam_id, student_id, variant_id)
SELECT 
    5,                      -- exam_id
    s.student_id,
    ev.variant_id
FROM student s
CROSS JOIN LATERAL (
    SELECT variant_id 
    FROM exam_variant 
    WHERE exam_id = 5 AND generation_id = 1
    ORDER BY variant_label
    LIMIT 1 OFFSET (ROW_NUMBER() OVER (ORDER BY s.student_id) - 1) % 5
) ev
WHERE s.section = '001';
```

### 3. Create Second Variant Set

```javascript
// Frontend: Click "Generate New Set" again
POST /api/v1/exams/5/generate-variants
{
  "count": 5,
  "strategy": "both"
}

// Result: Generation 2 created with 5 NEW variants (A-E)
// Both Generation 1 and 2 are now ACTIVE
```

### 4. Assign to Different Student Group (Section 002)

```sql
UPDATE variant_generation_session
SET notes = 'Section 002 - Afternoon'
WHERE generation_id = 2;

-- Assign Section 002 students to Generation 2 variants
INSERT INTO student_variant_assignment (exam_id, student_id, variant_id)
SELECT 
    5,
    s.student_id,
    ev.variant_id
FROM student s
CROSS JOIN LATERAL (
    SELECT variant_id 
    FROM exam_variant 
    WHERE exam_id = 5 AND generation_id = 2
    ORDER BY variant_label
    LIMIT 1 OFFSET (ROW_NUMBER() OVER (ORDER BY s.student_id) - 1) % 5
) ev
WHERE s.section = '002';
```

### 5. Archive Old Sets (After Exam)

```javascript
// After exam is complete, archive sets no longer needed
POST /api/v1/exams/5/variant-generations/1/activate
{
  "notes": "Archiving after exam completion"
}
// Note: This uses "activate" endpoint with is_active=false in backend
```

OR manually:

```sql
UPDATE variant_generation_session
SET is_active = FALSE, notes = 'Archived after exam completion'
WHERE generation_id = 1;
```

## Difficulty Distribution

### Per-Variant Difficulty Tracking

To see the difficulty breakdown of each variant:

```sql
-- Count questions by difficulty for a specific variant
SELECT 
    ev.variant_id,
    ev.variant_label,
    ev.generation_id,
    q.difficulty,
    COUNT(*) as question_count
FROM exam_variant ev
JOIN variant_question vq ON ev.variant_id = vq.variant_id
JOIN exam_question eq ON vq.exam_question_id = eq.exam_question_id
JOIN question q ON eq.question_id = q.question_id
WHERE ev.exam_id = 5
GROUP BY ev.variant_id, ev.variant_label, ev.generation_id, q.difficulty
ORDER BY ev.generation_id, ev.variant_label, q.difficulty;
```

### Example Output

```
variant_id | variant_label | generation_id | difficulty | question_count
-----------+---------------+---------------+------------+----------------
        1  |       A       |       1       |   easy     |       3
        1  |       A       |       1       |  medium    |       5
        1  |       A       |       1       |   hard     |       2
        2  |       B       |       1       |   easy     |       3
        2  |       B       |       1       |  medium    |       5
        2  |       B       |       1       |   hard     |       2
```

### Store Difficulty Config

```sql
-- Store difficulty distribution in generation metadata
UPDATE variant_generation_session
SET notes = jsonb_build_object(
    'section', 'Section 001',
    'difficulty', jsonb_build_object('easy', 3, 'medium', 5, 'hard', 2)
)::text
WHERE generation_id = 1;
```

## Frontend Views

### All Generations View

```
┌─────────────────────────────────────────────────────────────┐
│ Exam Variants                              ⚙️ Configure      │
│                                           Generate New Set   │
├─────────────────────────────────────────────────────────────┤
│ [Current Variants] [All Generation Sets]                    │
├─────────────────────────────────────────────────────────────┤
│ Set # | Generated    | By          | Variants | Status      │
├───────┼──────────────┼─────────────┼──────────┼─────────────┤
│ Set 3 | Jul 10, 7:30 | Instructor  | 5        | Active      │
│ Set 2 | Jul 10, 7:15 | Instructor  | 5        | Active      │
│ Set 1 | Jul 10, 7:00 | Instructor  | 5        | Archived    │
└─────────────────────────────────────────────────────────────┘
```

### Variant List (All Active Sets)

```
┌─────────────────────────────────────────────────────────────┐
│ Current Variants (Showing all active generation sets)       │
├─────────────────────────────────────────────────────────────┤
│ Set | Variant | Status    | Students Assigned               │
├─────┼─────────┼───────────┼─────────────────────────────────┤
│  3  |    A    | generated | 12 students                     │
│  3  |    B    | generated | 13 students                     │
│  3  |    C    | generated | 12 students                     │
│  2  |    A    | generated | 15 students                     │
│  2  |    B    | generated | 14 students                     │
└─────────────────────────────────────────────────────────────┘
```

## Security Considerations

### 1. Prevent Cross-Contamination
- Students in different generations should NOT see each other's variants
- Export functions must filter by generation_id
- Result uploads must validate student-variant assignments

### 2. Assignment Validation
```sql
-- Check: Each student assigned to exactly one variant
SELECT 
    exam_id,
    student_id,
    COUNT(*) as assignment_count
FROM student_variant_assignment
WHERE exam_id = 5
GROUP BY exam_id, student_id
HAVING COUNT(*) != 1;
-- Should return 0 rows
```

### 3. Generation Isolation
```sql
-- Check: All students in one section use same generation
SELECT 
    s.section,
    ev.generation_id,
    COUNT(*) as student_count
FROM student s
JOIN student_variant_assignment sva ON s.student_id = sva.student_id
JOIN exam_variant ev ON sva.variant_id = ev.variant_id
WHERE sva.exam_id = 5
GROUP BY s.section, ev.generation_id
ORDER BY s.section, ev.generation_id;
```

## Best Practices

1. **Label Each Set**: Use the `notes` field to identify which group uses each generation
2. **Track Assignments**: Always maintain the student_variant_assignment table
3. **Verify Balance**: Ensure students are distributed evenly across variants within a set
4. **Archive After Use**: Mark completed generations as inactive
5. **Difficulty Consistency**: All variants within a generation should have same difficulty
6. **Document Strategy**: Record why multiple sets were created

## Future Enhancements

- [ ] UI for assigning students to variant sets
- [ ] UI showing difficulty breakdown per variant
- [ ] Automatic student-variant assignment algorithms
- [ ] Export filtered by generation_id
- [ ] Result validation against assignments
- [ ] Generation comparison tools
