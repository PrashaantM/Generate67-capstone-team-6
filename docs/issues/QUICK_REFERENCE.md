# Quick Reference - All 4 Assigned Issues

**Project:** Exam Management System - Capstone Team 6  
**Last Updated:** July 9, 2026  
**Total Effort:** 11-16 days

---

## Issue 4: History Preservation of Variants
**Effort:** 3-5 days | **Priority:** High | **Requirements:** UR2.7, UR2.13, UR2.14, UR2.16

### What
Preserve variant generation history instead of deleting on regeneration.

### Why
- Maintain student-variant tracking (UR2.13)
- Preserve answer keys (UR2.14)
- Enable audit trail (FR1.4)
- Support academic integrity investigations

### Sub-Tasks
1. Database schema (generation session table) - 0.5 days
2. Service layer (archive instead of delete) - 1 day
3. API endpoints (history, activate, delete) - 1 day
4. Frontend UI (history timeline, restore) - 1.5-2 days

### Success Criteria
✓ Previous variants preserved  
✓ Student assignments maintained  
✓ Answer keys accessible  
✓ Audit logs working

---

## Issue 5: Parametric Exam Generation
**Effort:** 5-7 days | **Priority:** High | **Requirements:** UR2.9, FR4.1, UR2.21

### What
Automatic question selection from pools based on configured parameters (difficulty distribution, question count).

### Why
- UR2.9 config exists but unused
- FR4.1 "pool substitution" not implemented
- Manual selection doesn't scale

### Sub-Tasks
1. Question pool schema enhancement - 0.5 days
2. Selection algorithm (core logic) - 1.5 days
3. API endpoints (auto-generate, preview) - 1 day
4. Configuration UI (parameters, preview) - 2 days
5. Validation & error handling - 0.5 days
6. Testing & documentation - 1 day

### Success Criteria
✓ Configure parameters via UI  
✓ Auto-selection from pools  
✓ Preview before generation  
✓ Templates save/load  
✓ Performance < 1s

---

## Issue 10: Parameter Controls
**Effort:** 2-3 days | **Priority:** Medium | **Requirements:** UR2.9, UR2.10, FR4.1

### What
Add UI controls for randomization (seed), editing (modify params), and management (presets, history).

### Why
- Parameters exist but lack intuitive controls
- No seed management for reproducibility
- No parameter change history
- No quick presets

### Sub-Tasks
1. Randomization controls (seed management) - 0.5 days
2. Parameter edit UI (modal editor) - 1 day
3. Management dashboard (history, presets) - 0.5-1 day
4. Backend endpoints (PATCH, history) - 0.5 days

### Success Criteria
✓ Generate/set random seeds  
✓ Edit parameters after setup  
✓ View change history  
✓ Save/load presets

---

## Issue 14: Export Page Break
**Effort:** 0.5-1 day | **Priority:** Low | **Requirements:** UR2.11, FR4.2, FR4.3

### What
Add automatic page break between questions and answer key in DOCX/PDF exports.

### Why
- Answer key may appear on same page as questions
- Not truly "print-ready" (UR2.11)
- Can't easily print separate copies

### Sub-Tasks
1. DOCX page break - 0.25 days (2 hours)
2. PDF page break - 0.25 days (2 hours)
3. Export options (include/exclude) - 0.25 days (2 hours)
4. Testing & edge cases - 0.25 days (2 hours)

### Success Criteria
✓ Page break in both formats  
✓ Works 1-100 questions  
✓ Separate file option  
✓ Print preview correct

---

## Implementation Strategy

### Option 1: Quick Wins First (Recommended)
```
Day 1:        Issue 14 (0.5-1 day)      ← Fastest value
Days 2-6:     Issue 4 (3-5 days)        ← High priority
Days 7-9:     Issue 10 (2-3 days)       ← Enhances UI
Days 10-16:   Issue 5 (5-7 days)        ← Most complex
```
**Total:** 11-16 days sequential

### Option 2: Parallel (2 developers)
```
Developer 1: Issue 4 (3-5 days) → Issue 5 (5-7 days) = 8-12 days
Developer 2: Issue 14 (1 day) → Issue 10 (2-3 days) = 3-4 days
```
**Total:** 8-12 days parallel

### Option 3: Maximum Parallelization (3 developers)
```
Dev 1: Issue 4 (3-5 days)
Dev 2: Issue 10 (2-3 days) → Issue 14 (1 day)
Dev 3: Issue 5 (5-7 days)
```
**Total:** 5-7 days parallel (with dependencies)

---

## Dependencies

**Independent (can parallelize):**
- Issue 4 ↔ Issue 14 ✓
- Issue 4 ↔ Issue 10 ✓
- Issue 14 ↔ Issue 10 ✓

**Sequential (must be ordered):**
- Issue 10 → Issue 5 (Parameter UI enhances auto-generation UI)

---

## Requirements Coverage

### UR2.9 (Configure Parameters)
- Issue 5: Full implementation ★★★
- Issue 10: UI enhancement ★★

### FR4.1 (Pool Substitution / Randomization)
- Issue 5: Core implementation ★★★
- Issue 10: Seed controls ★

### UR2.7 (Manage Variants)
- Issue 4: Full implementation ★★★

### UR2.13 (Track Student-Variant)
- Issue 4: Preservation ★★★

### UR2.11 (Export Print-Ready)
- Issue 14: Formatting fix ★★

### FR1.4 (Audit Logging)
- Issue 4: Variant history ★★
- Issue 10: Parameter history ★★

---

## Risk Assessment

| Issue | Risk Level | Main Risks | Mitigation |
|-------|-----------|-----------|------------|
| 4 | Medium | Data migration, student assignments | Thorough testing, rollback plan |
| 5 | High | Algorithm complexity, pool availability | Extensive validation, preview |
| 10 | Low | UI complexity | Incremental implementation |
| 14 | Very Low | Formatting compatibility | Cross-platform testing |

---

## Testing Priorities

### Must Test
- Issue 4: Student assignment preservation
- Issue 5: Algorithm correctness, distribution matching
- Issue 10: Seed reproducibility
- Issue 14: Cross-platform rendering

### Performance Tests
- Issue 5: 1000+ question pools < 1s
- Issue 4: History queries with 50+ generations

### Integration Tests
- Issue 5 → Variant Generation (UR2.10)
- Issue 10 → Issue 5 (Parameter flow)
- Issue 4 → Results Upload (FR6.2)

---

## Documentation Deliverables

Each issue includes:
- ✅ Requirements mapping (UR/FR references)
- ✅ Sub-task breakdown with acceptance criteria
- ✅ Implementation details with code examples
- ✅ Testing strategy and checklist
- ✅ API documentation
- ✅ User guide sections

**Location:** `docs/issues/` folder

---

## Quick Copy - Short Descriptions

### Issue 4
Implement versioning to preserve variant generations instead of deleting. Maintain student-variant tracking (UR2.13), answer keys (UR2.14), and audit trail (FR1.4). Add UI for history management.

### Issue 5
Implement automatic question selection from pools using UR2.9 parameters (difficulty distribution, question count). System performs FR4.1 "pool substitution" instead of manual selection. Include templates (UR2.21).

### Issue 10
Add UI controls for seed management (reproducibility), parameter editing (modify after setup), and management (presets, history). Enhance UR2.9 parameter workflow with better controls.

### Issue 14
Insert automatic page break between questions and answer key in DOCX/PDF exports (FR4.2, UR2.11). Add options for combined or separate files. Ensure truly print-ready.

---

## Success Metrics

**After Implementation:**
- [ ] 4 requirements fully compliant (UR2.7, UR2.13, UR2.14, UR2.16)
- [ ] 4 requirements newly compliant (UR2.9, FR4.1, UR2.21, FR4.2)
- [ ] 2 requirements enhanced (UR2.10, UR2.11)
- [ ] 0 breaking changes
- [ ] 100% test coverage for new code
- [ ] All documentation complete

---

## Next Actions

1. **Review** all 4 issue documents in `docs/issues/`
2. **Decide** implementation order (quick wins vs priority)
3. **Estimate** refined effort based on team capacity
4. **Assign** issues to developers
5. **Schedule** sprint milestones
6. **Start** with Issue 14 for quick win
