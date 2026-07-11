# Variant Set Analytics: Measuring Teaching & Assessment Quality

## Overview

Multiple variant sets enable powerful analytics for **pedagogical research** and **assessment improvement**. This guide shows how to use variant data to measure teaching effectiveness, identify problematic questions, and improve student learning outcomes.

## Quick Reference: Key Metrics

| Metric | Purpose | Good Range | Action If Outside Range |
|--------|---------|------------|------------------------|
| **Variant Fairness** (avg score difference) | Ensure all variants equally difficult | < 5% | Adjust question difficulty |
| **Discrimination Index** | Identify good questions | 0.3 - 0.7 | Remove/revise poor questions |
| **Success Rate by Topic** | Find weak teaching areas | 60-80% | Increase instructional time |
| **Distractor Appeal** | Check answer options | 10-20% each | Rewrite ineffective distractors |
| **Score Standard Deviation** | Assessment spread | 15-25% | Adjust difficulty mix |

## Analytics Workflows

### Workflow 1: Are My Variants Fair?

**Goal**: Ensure Set 1 and Set 2 are equally difficult

**Steps**:
1. Generate 2 variant sets for the same exam
2. Assign different student groups to each set
3. After grading, run fairness analysis
4. Adjust future exams based on results

**SQL Query**:
```sql
-- Compare average scores between variant sets
SELECT 
    vgs.generation_id,
    vgs.notes as set_description,
    COUNT(DISTINCT sva.student_id) as student_count,
    ROUND(AVG(ser.percentage), 1) as avg_score,
    ROUND(STDDEV(ser.percentage), 1) as stddev,
    MIN(ser.percentage) as min_score,
    MAX(ser.percentage) as max_score
FROM variant_generation_session vgs
JOIN exam_variant ev ON vgs.generation_id = ev.generation_id
JOIN student_variant_assignment sva ON ev.variant_id = sva.variant_id
JOIN student_exam_result ser ON sva.variant_id = ser.variant_id
WHERE vgs.exam_id = 5
GROUP BY vgs.generation_id, vgs.notes
ORDER BY vgs.generation_id;
```

**Interpretation**:
- `avg_score` difference < 5% → Fair variants ✅
- `avg_score` difference > 10% → Unfair, one set is harder ❌
- High `stddev` → Good assessment (discriminates well)
- Low `stddev` → Too easy or too hard for everyone

**Example Result**:
```
generation_id | set_description | student_count | avg_score | stddev | min | max
--------------|-----------------|---------------|-----------|--------|-----|-----
      1       | Section 001     |      45       |   72.3    |  18.2  | 35  | 98
      2       | Section 002     |      43       |   71.8    |  17.9  | 38  | 95
```
✅ **Analysis**: Only 0.5% difference → Fair variants!

### Workflow 2: Which Topics Need More Teaching?

**Goal**: Identify concepts students struggle with

**Steps**:
1. Group questions by topic and difficulty
2. Calculate success rate per topic
3. Prioritize topics with low success rates
4. Adjust curriculum for next term

**SQL Query**:
```sql
-- Topic mastery analysis
WITH topic_performance AS (
    SELECT 
        q.topic,
        q.difficulty,
        COUNT(*) as total_attempts,
        SUM(CASE WHEN sqr.is_correct THEN 1 ELSE 0 END) as correct_count
    FROM question q
    JOIN exam_question eq ON q.question_id = eq.question_id
    JOIN variant_question vq ON eq.exam_question_id = vq.exam_question_id
    JOIN variant_answer_option vao ON vq.variant_question_id = vao.variant_question_id
    JOIN student_question_response sqr ON vao.variant_answer_option_id = sqr.selected_variant_answer_option_id
    WHERE eq.exam_id = 5
    GROUP BY q.topic, q.difficulty
)
SELECT 
    topic,
    difficulty,
    total_attempts,
    correct_count,
    ROUND(correct_count::numeric / total_attempts * 100, 1) as success_rate,
    CASE 
        WHEN (correct_count::numeric / total_attempts) < 0.5 THEN '🔴 Critical - Reteach'
        WHEN (correct_count::numeric / total_attempts) < 0.7 THEN '🟡 Needs Attention'
        ELSE '🟢 Mastered'
    END as status
FROM topic_performance
ORDER BY success_rate ASC;
```

**Example Result**:
```
topic                | difficulty | attempts | correct | success_rate | status
---------------------|------------|----------|---------|--------------|------------------
Pointer Arithmetic   | medium     | 120      | 45      | 37.5%        | 🔴 Critical
Recursion Basics     | medium     | 120      | 72      | 60.0%        | 🟡 Needs Attention
Loop Control         | easy       | 120      | 98      | 81.7%        | 🟢 Mastered
```

**Action Items**:
- 🔴 **Pointer Arithmetic**: Add 2 more lectures, create practice problems
- 🟡 **Recursion**: Add visual demonstrations, example walkthroughs
- 🟢 **Loops**: Students understand, maintain current approach

### Workflow 3: Are My Questions Good?

**Goal**: Identify which questions discriminate well between high/low performers

**Steps**:
1. Separate students into high performers (top 27%) and low performers (bottom 27%)
2. Calculate success rate for each group per question
3. Compute discrimination index
4. Remove or revise poor questions

**SQL Query**:
```sql
-- Question discrimination analysis
WITH student_performance AS (
    SELECT 
        ser.student_exam_result_id,
        ser.percentage,
        NTILE(100) OVER (ORDER BY ser.percentage) as percentile
    FROM student_exam_result ser
    WHERE ser.upload_id IN (SELECT upload_id FROM result_upload WHERE exam_id = 5)
),
student_groups AS (
    SELECT 
        student_exam_result_id,
        CASE 
            WHEN percentile >= 73 THEN 'high'
            WHEN percentile <= 27 THEN 'low'
            ELSE 'middle'
        END as performance_group
    FROM student_performance
),
question_stats AS (
    SELECT 
        q.question_id,
        LEFT(q.question_text, 50) as question,
        sg.performance_group,
        COUNT(*) as attempts,
        SUM(CASE WHEN sqr.is_correct THEN 1 ELSE 0 END) as correct
    FROM question q
    JOIN exam_question eq ON q.question_id = eq.question_id
    JOIN variant_question vq ON eq.exam_question_id = vq.exam_question_id
    JOIN variant_answer_option vao ON vq.variant_question_id = vao.variant_question_id
    JOIN student_question_response sqr ON vao.variant_answer_option_id = sqr.selected_variant_answer_option_id
    JOIN student_groups sg ON sqr.student_exam_result_id = sg.student_exam_result_id
    WHERE eq.exam_id = 5 AND sg.performance_group IN ('high', 'low')
    GROUP BY q.question_id, q.question_text, sg.performance_group
)
SELECT 
    q_high.question_id,
    q_high.question,
    ROUND(q_high.correct::numeric / q_high.attempts, 2) as high_success,
    ROUND(q_low.correct::numeric / q_low.attempts, 2) as low_success,
    ROUND((q_high.correct::numeric / q_high.attempts) - 
          (q_low.correct::numeric / q_low.attempts), 2) as discrimination_index,
    CASE 
        WHEN (q_high.correct::numeric / q_high.attempts) - (q_low.correct::numeric / q_low.attempts) > 0.3 THEN '🟢 Excellent'
        WHEN (q_high.correct::numeric / q_high.attempts) - (q_low.correct::numeric / q_low.attempts) > 0.15 THEN '🟡 Acceptable'
        WHEN (q_high.correct::numeric / q_high.attempts) - (q_low.correct::numeric / q_low.attempts) >= 0 THEN '🔴 Poor'
        ELSE '💀 Very Poor (Negative)'
    END as quality
FROM question_stats q_high
JOIN question_stats q_low ON q_high.question_id = q_low.question_id
WHERE q_high.performance_group = 'high' AND q_low.performance_group = 'low'
ORDER BY discrimination_index DESC;
```

**Interpretation**:
- **D > 0.4**: Excellent question, keep it
- **0.3 < D ≤ 0.4**: Good question
- **0.15 < D ≤ 0.3**: Acceptable, but could improve
- **0 < D ≤ 0.15**: Poor, consider revising
- **D < 0**: Very poor, low performers do better (remove immediately!)

**Example Result**:
```
question_id | question                                  | high  | low   | D     | quality
------------|-------------------------------------------|-------|-------|-------|-------------------
    15      | Explain Big-O complexity of...           | 0.92  | 0.31  | 0.61  | 🟢 Excellent
    8       | What does 'static' keyword mean          | 0.85  | 0.63  | 0.22  | 🟡 Acceptable
    22      | Which statement is true about pointers   | 0.54  | 0.51  | 0.03  | 🔴 Poor
    11      | Calculate output of recursive function   | 0.45  | 0.67  | -0.22 | 💀 Very Poor (Remove!)
```

**Action Items**:
- Q15: Excellent discriminator, keep
- Q8: Acceptable, but could be more challenging
- Q22: Too easy or ambiguous, revise
- Q11: **CRITICAL**: Low performers do better → Confusing/trick question, remove!

### Workflow 4: Are My Distractors Working?

**Goal**: Ensure wrong answers are plausible but incorrect

**Steps**:
1. Count how often each answer option is selected
2. Check if distractors attract reasonable percentage of students
3. Identify unused or overly attractive distractors

**SQL Query**:
```sql
-- Distractor effectiveness
SELECT 
    q.question_id,
    LEFT(q.question_text, 40) as question,
    ao.default_label,
    LEFT(ao.option_text, 30) as option,
    ao.is_correct,
    COUNT(sqr.student_question_response_id) as selections,
    ROUND(COUNT(sqr.student_question_response_id)::numeric * 100.0 / 
          SUM(COUNT(sqr.student_question_response_id)) OVER (PARTITION BY q.question_id), 1) 
          as percent,
    CASE 
        WHEN ao.is_correct AND COUNT(sqr.student_question_response_id)::numeric / 
             SUM(COUNT(sqr.student_question_response_id)) OVER (PARTITION BY q.question_id) BETWEEN 0.5 AND 0.75 
             THEN '🟢 Good'
        WHEN ao.is_correct THEN '🟡 Check'
        WHEN NOT ao.is_correct AND COUNT(sqr.student_question_response_id) = 0 THEN '🔴 Never Selected'
        WHEN NOT ao.is_correct AND COUNT(sqr.student_question_response_id)::numeric / 
             SUM(COUNT(sqr.student_question_response_id)) OVER (PARTITION BY q.question_id) > 0.4 
             THEN '🟡 Too Attractive'
        ELSE '🟢 Good'
    END as status
FROM question q
JOIN answer_option ao ON q.question_id = ao.question_id
JOIN variant_answer_option vao ON ao.answer_option_id = vao.answer_option_id
LEFT JOIN student_question_response sqr ON vao.variant_answer_option_id = sqr.selected_variant_answer_option_id
WHERE q.question_id IN (SELECT question_id FROM exam_question WHERE exam_id = 5)
GROUP BY q.question_id, q.question_text, ao.answer_option_id, ao.default_label, ao.option_text, ao.is_correct
ORDER BY q.question_id, ao.default_label;
```

**Example Result**:
```
question_id | question                    | label | option              | correct | selections | percent | status
------------|----------------------------|-------|---------------------|---------|------------|---------|-------------------
     5      | What is polymorphism?      | A     | Many forms...       | TRUE    | 72         | 60.0%   | 🟢 Good
     5      | What is polymorphism?      | B     | Single form...      | FALSE   | 28         | 23.3%   | 🟢 Good
     5      | What is polymorphism?      | C     | No forms...         | FALSE   | 20         | 16.7%   | 🟢 Good
     5      | What is polymorphism?      | D     | Abstract class      | FALSE   | 0          | 0.0%    | 🔴 Never Selected
```

**Good Question**: 60% got it right, distractors B & C are plausible
**Problem**: Distractor D never selected → Either too obviously wrong or confusing
**Fix**: Rewrite distractor D to be more plausible

### Workflow 5: Longitudinal Tracking (Semester-to-Semester)

**Goal**: Measure if teaching improvements lead to better outcomes

**Steps**:
1. Use same exam title across multiple terms
2. Generate different variant sets each term
3. Compare performance trends
4. Correlate with curriculum changes

**SQL Query**:
```sql
-- Semester comparison
SELECT 
    co.year,
    co.term,
    e.exam_title,
    vgs.generation_id,
    COUNT(DISTINCT s.student_id) as students,
    ROUND(AVG(ser.percentage), 1) as avg_score,
    ROUND(STDDEV(ser.percentage), 1) as stddev,
    ROUND(AVG(CASE WHEN ser.percentage >= 70 THEN 1 ELSE 0 END) * 100, 1) as pass_rate
FROM course_offering co
JOIN exam e ON co.offering_id = e.offering_id
JOIN variant_generation_session vgs ON e.exam_id = vgs.exam_id
JOIN exam_variant ev ON vgs.generation_id = ev.generation_id
JOIN student_variant_assignment sva ON ev.variant_id = sva.variant_id
JOIN student_exam_result ser ON sva.variant_id = ser.variant_id
LEFT JOIN offering_roster orost ON co.offering_id = orost.offering_id
LEFT JOIN student s ON orost.student_id = s.student_id
WHERE e.exam_title = 'Midterm Exam'
GROUP BY co.year, co.term, e.exam_title, vgs.generation_id
ORDER BY co.year, co.term;
```

**Example Result**:
```
year | term   | exam_title   | generation_id | students | avg_score | stddev | pass_rate
-----|--------|--------------|---------------|----------|-----------|--------|----------
2024 | Fall   | Midterm Exam | 1             | 45       | 68.2      | 19.1   | 62.2%
2025 | Spring | Midterm Exam | 3             | 48       | 72.5      | 18.3   | 70.8%
2025 | Fall   | Midterm Exam | 7             | 52       | 75.1      | 17.9   | 76.9%
```

**Analysis**: 
- Scores improving over time ✅
- Pass rate increased from 62% → 77% 
- Standard deviation decreasing (more consistent performance)
- **Conclusion**: Curriculum changes are working!

## Integration with Teaching

### Before Semester
1. Review previous semester's analytics
2. Identify weak topics (Workflow 2)
3. Adjust lecture time allocation
4. Revise or remove poor questions (Workflow 3)

### During Semester
1. Generate variant sets for different sections
2. Assign students to appropriate sets
3. Track which set each section receives

### After Exam
1. Run fairness analysis (Workflow 1)
2. Identify problematic questions (Workflow 3)
3. Check distractor effectiveness (Workflow 4)
4. Update question bank based on findings

### End of Semester
1. Run topic mastery analysis (Workflow 2)
2. Compare to previous semesters (Workflow 5)
3. Document what worked and what didn't
4. Plan improvements for next term

## Tools & Automation

### Recommended Dashboard Metrics

Create a view showing:
1. **Variant Fairness**: Score difference between sets
2. **Top 5 Hardest Topics**: Lowest success rates
3. **Poor Questions**: Discrimination index < 0.15
4. **Unused Distractors**: Never or rarely selected
5. **Semester Trend**: Pass rate over time

### Export for Statistical Analysis

```sql
-- Export data for external analysis (R, Python, Excel)
COPY (
    SELECT 
        s.student_id,
        s.student_number,
        ev.variant_label,
        vgs.generation_id,
        q.topic,
        q.difficulty,
        sqr.is_correct,
        ser.percentage as overall_score
    FROM student s
    JOIN student_variant_assignment sva ON s.student_id = sva.student_id
    JOIN exam_variant ev ON sva.variant_id = ev.variant_id
    JOIN variant_generation_session vgs ON ev.generation_id = vgs.generation_id
    JOIN student_exam_result ser ON sva.variant_id = ser.variant_id
    JOIN student_question_response sqr ON ser.student_exam_result_id = sqr.student_exam_result_id
    JOIN variant_answer_option vao ON sqr.selected_variant_answer_option_id = vao.variant_answer_option_id
    JOIN variant_question vq ON vao.variant_question_id = vq.variant_question_id
    JOIN exam_question eq ON vq.exam_question_id = eq.exam_question_id
    JOIN question q ON eq.question_id = q.question_id
    WHERE vgs.exam_id = 5
) TO '/tmp/exam_analytics.csv' WITH CSV HEADER;
```

## Common Pitfalls

1. **Small Sample Size**: Need 30+ students per variant for reliable stats
2. **Selection Bias**: Don't assign high performers to one set
3. **Ignoring Context**: Low scores might indicate teaching issue, not bad questions
4. **Over-Adjustment**: Don't revise questions after one semester
5. **Forgetting Purpose**: Analytics serve teaching, not just statistics

## Resources

- **Classical Test Theory**: Discrimination index, item difficulty
- **Item Response Theory**: More advanced psychometric analysis
- **Cohen's d**: Effect size for comparing groups
- **Cronbach's Alpha**: Internal consistency reliability

---

**Next Steps**: Use these analytics to continuously improve your assessments and teaching!
