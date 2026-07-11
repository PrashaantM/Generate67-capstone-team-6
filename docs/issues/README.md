# Project Issues - Official Requirements Mapping

This folder contains detailed task breakdowns for **4 assigned issues** with official requirements mapping from **Project #2 - Requirements S2026.pdf**.

## Quick Reference Table

| # | Issue | Priority | Effort | Status |
|---|-------|----------|--------|--------|
| 4 | History Preservation of Variants | High | 3-5 days | Ready for Implementation |
| 5 | Parametric Exam Generation | High | 5-7 days | Ready for Implementation |
| 10 | Randomize, Edit, and Manage Parameters | Medium | 2-3 days | Ready for Implementation |
| 14 | Page Break in Exam Export | Low | 0.5-1 day | Ready for Implementation |

**Total Estimated Effort:** 11-16 days

## All Issues Overview

### Issue 4: History Preservation of Previously Generated Variants
**Status:** Ready for Implementation  
**Priority:** High  
**Estimated Effort:** 3-5 days  
**Document:** [issue-4-variant-history-requirements.md](./issue-4-variant-history-requirements.md)

**Official Requirements:**
- **UR2.7**: Must be able to add/edit/manage exam variant from a course
- **UR2.13**: Must track which student receives which variant to match answers to the correct key
- **UR2.14**: Must be able to define, edit, and validate answer keys per variant
- **UR2.16**: Instructors can track which students receive which version for scoring alignment
- **FR1.4**: User activity must be logged for auditing
- **FR4.3**: Each exam version is exportable (with version codes)
- **FR6.2**: The system must match responses to the correct variant and answer key

**Problem:**
Currently, regenerating variants deletes previous generations, violating UR2.13 (student tracking), UR2.14 (answer key preservation), and UR2.16 (version tracking).

**Solution:**
Implement versioning system to archive previous generations instead of deleting them.

**Sub-Tasks:**
1. Database Schema Updates (UR2.7, FR1.4)
2. Update Variant Generation Service Logic (UR2.7, UR2.14)
3. Create API Endpoints for Variant History Management (UR2.7, FR1.4)
4. Build Frontend UI for Variant History (UR2.7)

---

### Issue 5: Ability to Generate Exam by Configuring Parameters
**Status:** Ready for Implementation  
**Priority:** High  
**Estimated Effort:** 5-7 days  
**Document:** [issue-5-parametric-generation-requirements.md](./issue-5-parametric-generation-requirements.md)

**Official Requirements:**
- **UR2.9**: Must be able to configure exam parameters (number of versions, questions per exam, mandatory questions, difficulty distribution) ← **PRIMARY REQUIREMENT**
- **FR4.1**: The system can generate randomized variants via optional substitution from question pools ← **PRIMARY REQUIREMENT**
- **UR2.21**: Must be able to create reusable exam templates (question selection rules)
- **UR2.6**: Must be able to add questions/question bank to an exam
- **FR5.1**: Custom marking schemes, including per-question weighting
- **FR3.1**: Questions tracked for coverage frequency

**Problem:**
UR2.9 configuration exists but isn't used. FR4.1 "optional substitution from question pools" is not implemented. All question selection is manual.

**Solution:**
Implement automatic question selection from pools based on configured parameters (difficulty distribution, question count, mandatory questions).

**Sub-Tasks:**
1. Question Pool Schema Validation and Enhancement (UR2.6, UR2.4, FR4.1)
2. Implement Automatic Question Selection Algorithm (FR4.1, UR2.9)
3. Create REST API Endpoints for Auto-Generation (UR2.9, FR4.1)
4. Build Configuration UI for Auto-Generation (UR2.9, FR4.1)
5. Implement Validation and Error Handling (UR2.9, FR4.1)
6. Testing and Documentation (All requirements)

---

### Issue 10: Add Randomize, Edit, and Manage-Parameter Controls
**Status:** Ready for Implementation  
**Priority:** Medium  
**Estimated Effort:** 2-3 days  
**Document:** [issue-10-parameter-controls.md](./issue-10-parameter-controls.md)

**Official Requirements:**
- **UR2.9**: Must be able to configure exam parameters
- **UR2.10**: Must generate single or multiple randomized variants
- **FR4.1**: Generate randomized variants via shuffled question/answer order
- **FR1.4**: User activity must be logged for auditing

**Problem:**
Exam parameters exist but lack intuitive controls for randomization (seed management), editing (modify after setup), and management (presets, history).

**Solution:**
Add UI controls for seed generation/management, parameter editing interface, parameter change history, and preset configurations.

**Sub-Tasks:**
1. Add Randomization Controls (UR2.10, FR4.1) - Seed management
2. Parameter Edit UI (UR2.9) - Modal for editing parameters
3. Parameter Management Dashboard (UR2.9, UR2.21, FR1.4) - History, presets
4. Backend Parameter Management Endpoints (UR2.9, FR1.4)

---

### Issue 14: Page Break in Exam Export Between Questions and Answer Key
**Status:** Ready for Implementation  
**Priority:** Low  
**Estimated Effort:** 0.5-1 day  
**Document:** [issue-14-export-page-break.md](./issue-14-export-page-break.md)

**Official Requirements:**
- **UR2.11**: Must export exam docx and PDFs (print-ready)
- **FR4.2**: Generate printable exam documents and corresponding answer keys
- **FR4.3**: Each exam version is exportable as docx and PDF

**Problem:**
Answer key may appear immediately after questions on same page, making it difficult to print separate student copies and answer keys. Not truly "print-ready."

**Solution:**
Add automatic page break before answer key section in both DOCX and PDF exports. Add export options for including/excluding answer key and generating separate files.

**Sub-Tasks:**
1. Update DOCX Export Generator - Add page break
2. Update PDF Export Generator - Add page break
3. Add Export Options - Include/exclude, separate files
4. Testing and Edge Cases - Comprehensive testing

---

## Implementation Priority

### Recommended Order

**Quick Win First Approach:**

**Day 1:** Issue 14 (Page Break) - 0.5-1 day
- Fastest implementation
- Immediate visible value
- Low risk, high impact
- No dependencies

**Days 2-6:** Issue 4 (Variant History) - 3-5 days
- High priority requirement
- Foundation for audit compliance
- Critical for student tracking

**Days 7-9:** Issue 10 (Parameter Controls) - 2-3 days
- Enhances existing features
- Improves user experience
- Prepares for Issue 5

**Days 10-16:** Issue 5 (Parametric Generation) - 5-7 days
- Most complex implementation
- Builds on Issue 10
- Highest technical value

### Dependencies

**Independent (can parallelize):**
- Issue 4 and Issue 14 (no overlap)
- Issue 4 and Issue 10 (no overlap)

**Sequential (must be done in order):**
- Issue 10 should be completed before Issue 5 (Parameter UI enhances auto-generation UI)

**Total Time:**
- Sequential: 11-16 days
- Parallel (2 developers): 8-12 days
- Parallel (3 developers): 6-9 days

---

## Requirements Compliance Summary

### Issue 4 Compliance Table

| Requirement | Type | Description | Status |
|------------|------|-------------|--------|
| UR2.7 | User | Manage exam variants | **Non-compliant** - No history management |
| UR2.13 | User | Track student-variant assignment | **At risk** - Breaks on regeneration |
| UR2.14 | User | Define/validate answer keys | **At risk** - Lost on regeneration |
| UR2.16 | User | Track versions for scoring | **At risk** - Lost on regeneration |
| FR1.4 | Functional | Audit logging | **Partial** - No variant history logs |
| FR4.3 | Functional | Export with version codes | **At risk** - Codes invalid after regen |
| FR6.2 | Functional | Match responses to variant | **At risk** - Breaks if variant deleted |

### Issue 5 Compliance Table

| Requirement | Type | Description | Status |
|------------|------|-------------|--------|
| UR2.9 | User | Configure exam parameters | **Non-compliant** - Config unused |
| FR4.1 | Functional | Substitution from question pools | **Non-compliant** - Not implemented |
| UR2.21 | User | Reusable exam templates | **Non-compliant** - No templates |
| UR2.6 | User | Add question banks to exam | **Partial** - Manual only |
| FR5.1 | Functional | Custom marking schemes | **Partial** - Manual marks only |
| FR3.1 | Functional | Track question usage | **Non-compliant** - No tracking |

### Issue 10 Compliance Table

| Requirement | Type | Description | Status |
|------------|------|-------------|--------|
| UR2.9 | User | Configure exam parameters | **Partial** - Lacks UI controls |
| UR2.10 | User | Generate randomized variants | **Partial** - No seed management |
| FR4.1 | Functional | Randomized variants | **Partial** - No strategy controls |
| UR2.21 | User | Reusable exam templates | **Partial** - No presets |
| FR1.4 | Functional | Audit logging | **Partial** - No parameter history |

### Issue 14 Compliance Table

| Requirement | Type | Description | Status |
|------------|------|-------------|--------|
| UR2.11 | User | Export print-ready exams | **Partial** - Formatting issue |
| FR4.2 | Functional | Printable documents + answer keys | **Partial** - No separation |
| FR4.3 | Functional | Export as docx and PDF | **Compliant** - Both formats work |

---

## Quick Reference: Sub-Task Summary

### Issue 4 Sub-Tasks (Variant History)

| ID | Sub-Task | Effort | Requirements |
|----|----------|--------|--------------|
| 4.1 | Database Schema Updates | 0.5 days | UR2.7, FR1.4 |
| 4.2 | Update Variant Generation Service | 1 day | UR2.7, UR2.14 |
| 4.3 | Create API Endpoints | 1 day | UR2.7, FR1.4 |
| 4.4 | Build Frontend UI | 1.5-2 days | UR2.7 |

**Total:** 3-5 days

### Issue 5 Sub-Tasks (Parametric Generation)

| ID | Sub-Task | Effort | Requirements |
|----|----------|--------|--------------|
| 5.1 | Question Pool Schema | 0.5 days | UR2.6, UR2.4, FR4.1 |
| 5.2 | Selection Algorithm | 1.5 days | FR4.1, UR2.9 |
| 5.3 | API Endpoints | 1 day | UR2.9, FR4.1 |
| 5.4 | Configuration UI | 2 days | UR2.9, FR4.1 |
| 5.5 | Validation & Error Handling | 0.5 days | UR2.9, FR4.1 |
| 5.6 | Testing & Documentation | 1 day | All |

**Total:** 5-7 days

### Issue 10 Sub-Tasks (Parameter Controls)

| ID | Sub-Task | Effort | Requirements |
|----|----------|--------|--------------|
| 10.1 | Add Randomization Controls | 0.5 days | UR2.10, FR4.1 |
| 10.2 | Parameter Edit UI | 1 day | UR2.9 |
| 10.3 | Parameter Management Dashboard | 0.5-1 day | UR2.9, UR2.21, FR1.4 |
| 10.4 | Backend Parameter Management | 0.5 days | UR2.9, FR1.4 |

**Total:** 2.5-3 days

### Issue 14 Sub-Tasks (Export Page Break)

| ID | Sub-Task | Effort | Requirements |
|----|----------|--------|--------------|
| 14.1 | Update DOCX Export Generator | 0.25 days | FR4.3, UR2.11 |
| 14.2 | Update PDF Export Generator | 0.25 days | FR4.3, UR2.11 |
| 14.3 | Add Export Options | 0.25 days | FR4.2 |
| 14.4 | Testing & Edge Cases | 0.25 days | All |

**Total:** 1 day (can be done faster)

---

## Testing Strategy

### Issue 4 Testing
- Database migration tests
- Service layer archiving tests
- API endpoint tests (history, activation, deletion)
- UI component tests
- Integration tests (full workflow)
- Student assignment preservation tests

### Issue 5 Testing
- Algorithm correctness tests (FR4.1)
- Parameter validation tests (UR2.9)
- Pool availability tests
- UI configuration tests
- Template save/load tests (UR2.21)
- Integration tests (auto-generate → finalize → variants)
- Performance tests (large pools)

### Issue 10 Testing
- Seed reproducibility tests
- Parameter validation tests
- Preset save/load tests
- Audit log verification tests
- UI component tests
- Cross-browser compatibility tests

### Issue 14 Testing
- DOCX page break rendering tests
- PDF page break rendering tests
- Export options functionality tests
- Separate file generation tests
- Cross-platform compatibility tests (MS Word, LibreOffice, Google Docs)
- Print preview verification tests

---

## Documentation Deliverables

### Issue 4
- Database schema documentation
- API endpoint documentation
- User guide (variant history management)
- Developer guide (architecture)

### Issue 5
- Algorithm documentation (FR4.1 pool substitution)
- API endpoint documentation
- User guide (auto-generation workflow)
- Developer guide (extending selection criteria)
- Requirements compliance documentation

---

## Success Criteria

### Issue 4 Success Metrics
- [ ] Previous variants preserved on regeneration
- [ ] Instructors can view generation history
- [ ] Student-variant associations maintained (UR2.13)
- [ ] Answer keys accessible for all generations (UR2.14)
- [ ] Audit logs capture all variant management actions (FR1.4)
- [ ] Zero breaking changes to existing functionality

### Issue 5 Success Metrics
- [ ] Instructors can configure UR2.9 parameters via UI
- [ ] System performs FR4.1 pool substitution automatically
- [ ] Preview shows accurate selection before generation
- [ ] Templates can be saved and reused (UR2.21)
- [ ] Clear error messages for insufficient questions
- [ ] Performance < 1s for pools with 1000+ questions
- [ ] Manual selection still works (backward compatibility)

### Issue 10 Success Metrics
- [ ] Seed generation produces valid, reproducible seeds
- [ ] Same seed + parameters = identical variants (UR2.10)
- [ ] All UR2.9 parameters editable through intuitive UI
- [ ] Parameter change history displays all modifications (FR1.4)
- [ ] Presets save and load correctly (UR2.21)
- [ ] Real-time validation prevents invalid configurations
- [ ] Changes only allowed in draft status (safety)

### Issue 14 Success Metrics
- [ ] Page break automatically inserted before answer key
- [ ] Works in both DOCX and PDF formats (FR4.3)
- [ ] Export options allow include/exclude answer key
- [ ] Separate file export generates ZIP with 2 files
- [ ] Print preview shows page break correctly
- [ ] Works with 1-100 question exams
- [ ] Cross-platform compatibility verified (UR2.11)

---

## Risk Assessment

### Issue 4 Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| Database migration breaks existing data | Medium | Comprehensive migration testing, rollback script |
| Student assignments lost during implementation | High | Test with production-like data first |
| Performance impact on variant queries | Low | Proper indexing, query optimization |

### Issue 5 Risks

| Risk | Severity | Mitigation |
|------|----------|------------|
| Algorithm doesn't meet UR2.9 distribution exactly | High | Comprehensive unit tests, validation |
| Insufficient questions in pools (FR4.1) | Medium | Clear error messages, preview functionality |
| Template incompatibility across terms (UR2.21) | Medium | Version templates, validate on apply |
| Performance issues with large pools | Low | Algorithm optimization, database indexes |

---

## Next Steps

1. **Review**: Team review of both requirement documents
2. **Estimate**: Refine effort estimates based on team discussion
3. **Assign**: Assign sub-tasks to team members
4. **Schedule**: Create sprint plan with milestones
5. **Implement**: Begin with Issue 4 (simpler, faster value)
6. **Test**: Continuous testing during implementation
7. **Document**: Update docs as implementation progresses
8. **Demo**: Prepare demo showing requirements compliance

---

## Questions for Team Discussion

1. Should all 4 issues be implemented sequentially or in parallel?
2. What is the optimal implementation order for fastest value delivery?
3. Are there any additional edge cases to consider?
4. Should we prioritize Issue 14 first as a quick win?
5. How should we handle the database migrations in production?
6. What testing data do we need to create for Issues 5 and 10?

---

## Documents in This Folder

1. **[README.md](./README.md)** - This file (overview of all 4 issues)
2. **[issue-4-variant-history-requirements.md](./issue-4-variant-history-requirements.md)** - Full details for Issue 4
3. **[issue-5-parametric-generation-requirements.md](./issue-5-parametric-generation-requirements.md)** - Full details for Issue 5
4. **[issue-10-parameter-controls.md](./issue-10-parameter-controls.md)** - Full details for Issue 10
5. **[issue-14-export-page-break.md](./issue-14-export-page-break.md)** - Full details for Issue 14
6. **[all-assigned-issues-summary.md](./all-assigned-issues-summary.md)** - Comprehensive summary of all issues

---

## Contact

For questions about these issues or requirements mapping, contact the assigned team member.

**All Issues Assigned To:** [Your Name]  
**Project:** Exam Management System - Capstone Team 6  
**Last Updated:** July 9, 2026  
**Requirements Source:** Project #2 - Requirements S2026.pdf
