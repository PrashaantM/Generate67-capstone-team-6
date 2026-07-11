# Assessment Analytics & Multiple Variant Sets: Complete Guide

## Vision: Data-Driven Teaching Improvement

This system enables **evidence-based pedagogy** through comprehensive exam analytics. Multiple variant sets aren't just for preventing cheating—they're a powerful tool for measuring teaching effectiveness, improving assessment quality, and enhancing student learning outcomes.

## Key Features

### 1. 📊 **Assessment Quality Analytics**
- Measure variant fairness (are all versions equally difficult?)
- Calculate discrimination index (do questions separate strong/weak students?)
- Analyze distractor effectiveness (are wrong answers plausible?)
- Track question difficulty vs. actual student performance

### 2. 🎯 **Teaching Effectiveness Measurement**
- Identify which topics students struggle with most
- Compare performance before/after curriculum changes
- Measure learning gains over time
- Correlate teaching methods with student outcomes

### 3. 🔬 **Question Quality Improvement**
- Find which questions work well (keep)
- Identify problematic questions (revise/remove)
- A/B test different question phrasings
- Validate new questions before widespread use

### 4. 📈 **Longitudinal Tracking**
- Compare performance across semesters
- Measure impact of curriculum changes
- Track improvement over time
- Identify trends and patterns

### 5. 🛡️ **Academic Integrity** (Bonus)
- Multiple sections get different variants
- Reduce answer sharing opportunities
- Maintain assessment security

## Documentation Structure

### Core Concepts
1. **[MULTIPLE_VARIANT_SETS.md](./MULTIPLE_VARIANT_SETS.md)**
   - How variant sets work
   - Database schema and tracking
   - Workflow examples
   - 8 use cases (academic + operational)

2. **[VARIANT_ANALYTICS_GUIDE.md](./VARIANT_ANALYTICS_GUIDE.md)**
   - 5 analytics workflows with SQL queries
   - Quick reference metrics table
   - Interpretation guidelines
   - Integration with teaching cycle

3. **[PARAMETRIC_EXAM_CONSTRUCTION.md](./PARAMETRIC_EXAM_CONSTRUCTION.md)**
   - Dynamic question selection from banks
   - Difficulty-based distribution
   - Mandatory questions
   - Question bank integration

## Quick Start: Using Analytics

### Step 1: Generate Variant Sets

```javascript
// Generate Set 1 for Section A
POST /api/v1/exams/5/generate-variants
{ "count": 5, "strategy": "both" }

// Generate Set 2 for Section B  
POST /api/v1/exams/5/generate-variants
{ "count": 5, "strategy": "both" }
```

### Step 2: Assign & Label

```sql
-- Label which section uses which set
UPDATE variant_generation_session
SET notes = 'Section A - Morning'
WHERE generation_id = 1;

UPDATE variant_generation_session  
SET notes = 'Section B - Afternoon'
WHERE generation_id = 2;

-- Assign students to variants
INSERT INTO student_variant_assignment (exam_id, student_id, variant_id)
SELECT 5, s.student_id, ev.variant_id
FROM student s
CROSS JOIN LATERAL (
    SELECT variant_id FROM exam_variant 
    WHERE exam_id = 5 AND generation_id = 1
    ORDER BY variant_label
    LIMIT 1 OFFSET (ROW_NUMBER() OVER (ORDER BY s.student_id) - 1) % 5
) ev
WHERE s.section = 'A';
```

### Step 3: Grade & Analyze

After grading, run analytics:

**Variant Fairness**:
```sql
SELECT generation_id, AVG(percentage) as avg_score
FROM student_exam_result ser
JOIN student_variant_assignment sva ON ser.variant_id = sva.variant_id
JOIN exam_variant ev ON sva.variant_id = ev.variant_id
WHERE exam_id = 5
GROUP BY generation_id;
```

**Topic Mastery**:
```sql
SELECT topic, 
       ROUND(AVG(CASE WHEN sqr.is_correct THEN 1.0 ELSE 0 END) * 100, 1) as success_rate
FROM question q
JOIN exam_question eq ON q.question_id = eq.question_id
JOIN variant_question vq ON eq.exam_question_id = vq.exam_question_id
JOIN variant_answer_option vao ON vq.variant_question_id = vao.variant_question_id
JOIN student_question_response sqr ON vao.variant_answer_option_id = sqr.selected_variant_answer_option_id
WHERE eq.exam_id = 5
GROUP BY topic
ORDER BY success_rate ASC;
```

**Question Discrimination**:
```sql
-- See VARIANT_ANALYTICS_GUIDE.md Workflow 3 for full query
-- Identifies which questions separate high/low performers
```

### Step 4: Act on Insights

**If variant fairness shows 10%+ difference**:
→ One set was harder, adjust difficulty for next exam

**If topic has <50% success rate**:
→ Reteach that topic, add practice problems

**If question has negative discrimination**:
→ Question is confusing, remove immediately

**If distractor never selected**:
→ Rewrite to be more plausible

## Real-World Example

### Semester 1: Baseline
```
Midterm Results:
- Average Score: 68%
- Pass Rate: 62%
- Pointer Arithmetic topic: 35% success rate
```

### Actions Taken
1. Added 2 extra lectures on pointers
2. Created interactive visualizations
3. Removed 3 questions with negative discrimination
4. Revised confusing distractors

### Semester 2: After Changes
```
Midterm Results:
- Average Score: 75% (↑7%)
- Pass Rate: 77% (↑15%)  
- Pointer Arithmetic topic: 68% success rate (↑33%)
```

**Evidence**: Curriculum changes **measurably** improved learning!

## Analytics Metrics Reference

| Metric | Formula | Interpretation |
|--------|---------|----------------|
| **Variant Fairness** | \|Avg(Set1) - Avg(Set2)\| | < 5% = Fair<br>5-10% = Acceptable<br>> 10% = Unfair |
| **Discrimination Index** | P_high - P_low | > 0.4 = Excellent<br>0.3-0.4 = Good<br>0.15-0.3 = Acceptable<br>< 0.15 = Poor<br>< 0 = Remove! |
| **Difficulty Index** | Correct / Total | 0.3-0.7 = Good<br>> 0.9 = Too easy<br>< 0.2 = Too hard |
| **Point-Biserial** | Correlation(Item, Total) | > 0.3 = Good<br>< 0.2 = Poor |
| **Success Rate** | Correct / Total × 100% | 60-80% = Target<br>< 50% = Need reteaching<br>> 90% = Too easy |

## Teaching Cycle Integration

### 1️⃣ **Before Semester** (Planning)
- Review previous semester's analytics
- Identify weak topics from success rates
- Remove poor questions (low discrimination)
- Adjust difficulty distribution
- Plan curriculum emphasis

### 2️⃣ **During Semester** (Delivery)
- Generate variant sets for sections
- Assign students systematically
- Track which students get which variants
- Note any curriculum changes made

### 3️⃣ **After Exam** (Assessment)
- Run fairness analysis
- Check question quality
- Identify struggling topics
- Validate new questions

### 4️⃣ **End of Semester** (Reflection)
- Compare to previous terms
- Measure curriculum impact
- Document lessons learned
- Plan improvements

### 5️⃣ **Next Semester** (Iteration)
- Apply insights
- Test improvements
- Continue measurement
- Close feedback loop

## Advanced Use Cases

### Use Case 1: Curriculum A/B Testing
**Scenario**: Test two teaching approaches
- Section A: Traditional lectures (Set 1)
- Section B: Flipped classroom (Set 2)
- Compare performance → Data-driven decision

### Use Case 2: Question Bank Validation
**Scenario**: Validate new questions
- 80% established questions (consistent across sets)
- 20% new experimental questions (vary across sets)
- Compare discrimination → Keep or revise

### Use Case 3: Fairness Auditing
**Scenario**: Ensure equitable assessment
- Generate 3+ variant sets
- Analyze by demographics
- Identify bias indicators
- Adjust problematic items

### Use Case 4: Learning Gains Measurement
**Scenario**: Pre/post assessment
- Week 1: Diagnostic (Set 1)
- Week 14: Summative (Set 2)
- Compare same students → Quantify learning

## Future Enhancements

### Analytics Dashboard (Planned)
- [ ] Real-time fairness metrics
- [ ] Question quality scores
- [ ] Topic mastery heatmap
- [ ] Longitudinal trend charts
- [ ] Automated recommendations

### Machine Learning (Future)
- [ ] Predict question difficulty
- [ ] Auto-detect biased questions
- [ ] Recommend optimal difficulty mix
- [ ] Cluster similar questions

### Integration (Future)
- [ ] Export to LMS grade books
- [ ] Import from Bloom's taxonomy
- [ ] Connect to learning outcomes
- [ ] Link to course objectives

## Best Practices

1. **Sample Size**: Need 30+ students per variant for reliable statistics
2. **Random Assignment**: Distribute students randomly across variants
3. **Consistent Labeling**: Use clear notes fields (e.g., "Section A", "Morning slot")
4. **Regular Analysis**: Review analytics after every exam, not just end-of-semester
5. **Act on Data**: Don't just collect metrics—use them to improve
6. **Document Changes**: Track what you changed and why
7. **Long-term View**: Look for trends across multiple semesters
8. **Triangulate**: Combine quantitative metrics with student feedback

## Support & Resources

- **Documentation**: See `docs/` folder for detailed guides
- **SQL Queries**: All analytics queries in `VARIANT_ANALYTICS_GUIDE.md`
- **Database Schema**: Full schema in `infrastructure/database/init/`
- **Service Layer**: Backend code in `backend/app/services/`

## Example Workflow Commands

```bash
# 1. Generate two variant sets
curl -X POST /api/v1/exams/5/generate-variants \
  -d '{"count": 5, "strategy": "both"}'

curl -X POST /api/v1/exams/5/generate-variants \
  -d '{"count": 5, "strategy": "both"}'

# 2. Label generations
psql -c "UPDATE variant_generation_session SET notes = 'Section A' WHERE generation_id = 1"
psql -c "UPDATE variant_generation_session SET notes = 'Section B' WHERE generation_id = 2"

# 3. View all variant sets
curl /api/v1/exams/5/variant-generations

# 4. After grading, export analytics
psql -c "COPY (...variant fairness query...) TO '/tmp/fairness.csv' WITH CSV HEADER"
```

## Getting Started Checklist

- [ ] Read `MULTIPLE_VARIANT_SETS.md`
- [ ] Understand database schema
- [ ] Generate first variant set
- [ ] Assign students systematically
- [ ] Grade and run fairness analysis
- [ ] Identify one area for improvement
- [ ] Make curriculum change
- [ ] Measure impact next semester
- [ ] Iterate and improve

---

**Remember**: Analytics are tools for improvement, not judgment. The goal is better teaching and better learning, measured with evidence.

## Questions?

Contact the development team or refer to:
- Technical implementation: `backend/app/services/variant_generation.py`
- Database schema: `infrastructure/database/init/11_variant_generation_versioning.sql`
- Frontend UI: `frontend/src/components/exams/ExamVariantPanel.jsx`
