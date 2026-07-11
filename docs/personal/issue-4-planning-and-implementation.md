# Issue #4: Exam Variant History Preservation - Planning & Implementation

**Personal Notes and Analysis**  
**Date:** July 9-10, 2026  
**Developer:** Gabriel  
**Status:** Sub-tasks 4.1 and 4.2 Complete

---

## Table of Contents
1. [Gap Analysis](#gap-analysis)
2. [Requirements Analysis](#requirements-analysis)
3. [Planning Phase](#planning-phase)
4. [Implementation Strategy](#implementation-strategy)
5. [Sub-task 4.1: Database Schema](#sub-task-41-database-schema)
6. [Sub-task 4.2: Service Layer](#sub-task-42-service-layer)
7. [Testing Strategy](#testing-strategy)
8. [Decisions Made](#decisions-made)
9. [Challenges and Solutions](#challenges-and-solutions)
10. [Next Steps](#next-steps)
11. [Personal Notes](#personal-notes)

---

## Gap Analysis

### Current System Problems

**Problem 1: Data Loss on Regeneration**
- When instructors regenerate variants, system executes `DELETE FROM exam_variant WHERE exam_id = ?`
- All previous variants are permanently deleted
- **Impact:** No recovery possible if instructor makes a mistake

**Problem 2: Broken Student Assignments**
- Student-variant assignments stored in separate table with FK to `exam_variant.variant_id`
- When variants deleted → FK constraint → cascading delete or broken references
- **Impact:** Students lose their assigned variants, grading becomes impossible

**Problem 3: Lost Answer Keys**
- Answer keys are derived from variant structure (question order, answer shuffling)
- When variants deleted → answer key mapping lost
- **Impact:** Cannot validate student submissions against original answer key

**Problem 4: No Audit Trail**
- System doesn't track who generated variants or when
- No record of generation parameters (count, strategy)
- **Impact:** Compliance issue, can't troubleshoot or audit

### Root Cause

The system treats variant regeneration as a "replace" operation instead of "create new version" operation. This violates data preservation principles required for educational systems.

---

## Requirements Analysis

### Official Requirements Mapping

**UR2.7 - Manage and Regenerate Exam Variants**
> The Instructor can regenerate exam variants with the same or different settings if needed (before grading begins).

- ✅ Current system allows regeneration
- ❌ Current system loses history
- **Needed:** Archive instead of delete

**UR2.13 - Track Student-Variant Assignment**
> The system automatically maintains a record of which student received which exam variant.

- ✅ Current system tracks assignments
- ❌ Current system breaks assignments on regeneration
- **Needed:** Preserve variant records

**UR2.14 - Validate Answer Keys per Variant**
> The system validates answer keys and other sensitive data to ensure consistency with each variant.

- ✅ Current system can validate
- ❌ Current system loses validation capability on regeneration
- **Needed:** Preserve answer key mappings

**FR1.4 - Audit Logging**
> All administrative actions (e.g., creating courses, adding students, generating variants) must be logged for accountability.

- ❌ Current system doesn't log variant generation events
- **Needed:** Track who, when, how (parameters)

---

## Planning Phase

### Initial Approach Brainstorm

**Option A: Soft Delete Flag**
- Add `deleted` boolean to `exam_variant`
- Mark old variants as deleted instead of removing
- **Pros:** Simple, minimal schema changes
- **Cons:** Doesn't track generation metadata, pollutes variant table

**Option B: Version Number**
- Add `version` integer to `exam_variant`
- Increment version on regeneration
- **Pros:** Simple, easy to understand
- **Cons:** Hard to query "latest version", no generation metadata

**Option C: Generation Session Table** ⭐ **CHOSEN**
- Create separate `variant_generation_session` table
- Link variants to generation via FK
- Use `is_active` flag to mark current generation
- **Pros:** 
  - Clean separation of concerns
  - Tracks all generation metadata
  - Easy to query active vs historical
  - Supports audit trail
  - Enables future features (restore, compare)
- **Cons:** More complex, requires migration

### Decision: Option C

**Rationale:**
1. **Scalability:** Supports future features (restore, compare generations)
2. **Audit Trail:** Natural place to store who/when/how
3. **Query Performance:** Can index on `is_active` for fast lookups
4. **Data Integrity:** Clear FK relationships
5. **Compliance:** Meets FR1.4 requirements

---

## Implementation Strategy

### Phased Approach

**Phase 1: Database Schema (Sub-task 4.1)** ✅ COMPLETE
- Create `variant_generation_session` table
- Add `generation_id` FK to `exam_variant`
- Create indexes for performance
- Write migration scripts
- Write rollback scripts
- Create testing guide

**Phase 2: Service Layer (Sub-task 4.2)** ✅ COMPLETE
- Create generation session management functions
- Modify variant generation workflow
- Update router endpoints
- Write unit tests
- Update integration tests

**Phase 3: API Endpoints (Sub-task 4.3)** 🔜 PENDING
- List generation history
- View specific generation
- Restore archived generation
- Delete archived generation (with safety checks)

**Phase 4: Frontend UI (Sub-task 4.4)** 🔜 PENDING
- History panel in ExamVariantPanel
- View/compare generations
- Restore button
- Delete button with confirmation

---

## Sub-task 4.1: Database Schema

### Design Decisions

**Table: `variant_generation_session`**

**Fields Chosen:**
- `generation_id` SERIAL PRIMARY KEY
  - Auto-incrementing for simplicity
  - Could have used UUID, but SERIAL is sufficient and more readable

- `exam_id` INTEGER NOT NULL
  - Links to exam
  - ON DELETE CASCADE: If exam deleted, generations should be deleted
  - **Why cascade?** Generations have no meaning without the exam

- `count` INTEGER NOT NULL CHECK (count > 0)
  - Number of variants generated
  - **Why store?** Audit trail, can detect if count changed on regeneration

- `strategy` VARCHAR(20) NOT NULL
  - 'both' | 'questions' | 'answers'
  - **Why store?** Can detect if strategy changed on regeneration
  - CHECK constraint ensures data integrity

- `generated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  - When generation occurred
  - **Why DEFAULT?** Automatic timestamp, less error-prone

- `generated_by_user_id` INTEGER NOT NULL
  - Who generated the variants
  - ON DELETE CASCADE: If user deleted, generation record should go too
  - **Alternative considered:** ON DELETE SET NULL to preserve history
  - **Chosen:** CASCADE because user_id is required for audit trail

- `is_active` BOOLEAN NOT NULL DEFAULT TRUE
  - Marks current active generation
  - Only one active per exam (enforced by unique constraint)
  - **Why not version number?** Boolean is clearer and faster to query

- `notes` TEXT NULL
  - Optional field for instructor notes
  - **Future use:** "Regenerated because of typo in Q3"

**Indexes Created:**

1. `idx_generation_session_exam_active`
   ```sql
   CREATE INDEX ON variant_generation_session(exam_id, is_active);
   ```
   - **Purpose:** Fast lookup of active generation
   - **Query:** `WHERE exam_id = ? AND is_active = TRUE`
   - **Expected use:** Every variant generation check

2. `idx_generation_session_exam_id`
   ```sql
   CREATE INDEX ON variant_generation_session(exam_id);
   ```
   - **Purpose:** Fast history queries
   - **Query:** `WHERE exam_id = ? ORDER BY generated_at DESC`
   - **Expected use:** List generation history (Sub-task 4.3)

3. `idx_generation_session_user_id`
   ```sql
   CREATE INDEX ON variant_generation_session(generated_by_user_id);
   ```
   - **Purpose:** Audit trail queries by user
   - **Query:** `WHERE generated_by_user_id = ?`
   - **Expected use:** Admin reports, user activity logs

4. `idx_exam_variant_generation_id`
   ```sql
   CREATE INDEX ON exam_variant(generation_id);
   ```
   - **Purpose:** Fast variant lookup by generation
   - **Query:** `WHERE generation_id = ?`
   - **Expected use:** Every variant query

**Unique Constraint:**
```sql
CREATE UNIQUE INDEX idx_generation_session_exam_active_unique
ON variant_generation_session(exam_id) WHERE is_active = TRUE;
```
- **Purpose:** Enforce business rule: only one active generation per exam
- **Benefit:** Database-level integrity, can't be violated by application bugs
- **Partial index:** Only indexes rows where `is_active = TRUE` (more efficient)

### Migration Strategy

**For Fresh Databases:**
- Schema file `11_variant_generation_versioning.sql` in `init/` folder
- Runs automatically via Docker entrypoint
- No action needed

**For Existing Databases:**
1. Schema applied automatically (Docker init always runs)
2. Need to run migration script for existing variants:
   ```sql
   -- Creates default generation for each exam with existing variants
   INSERT INTO variant_generation_session (exam_id, count, strategy, generated_by_user_id, is_active)
   SELECT DISTINCT 
     ev.exam_id,
     COUNT(*) OVER (PARTITION BY ev.exam_id),
     'both',
     e.created_by_user_id,
     TRUE
   FROM exam_variant ev
   JOIN exam e ON e.exam_id = ev.exam_id
   WHERE ev.generation_id IS NULL;
   
   -- Link existing variants to default generation
   UPDATE exam_variant ev
   SET generation_id = vgs.generation_id
   FROM variant_generation_session vgs
   WHERE ev.exam_id = vgs.exam_id
     AND ev.generation_id IS NULL
     AND vgs.is_active = TRUE;
   ```

**Rollback Script:**
```sql
-- Remove FK constraint first
ALTER TABLE exam_variant DROP COLUMN IF EXISTS generation_id;

-- Drop indexes
DROP INDEX IF EXISTS idx_generation_session_exam_active;
DROP INDEX IF EXISTS idx_generation_session_exam_id;
DROP INDEX IF EXISTS idx_generation_session_user_id;
DROP INDEX IF EXISTS idx_exam_variant_generation_id;

-- Drop table
DROP TABLE IF EXISTS variant_generation_session;
```

### Testing Approach

**Automated Script:** `quick_test.sh`
- Checks table exists
- Validates column types
- Confirms FK constraints
- Verifies indexes created
- Tests unique constraint

**Manual Testing:**
- Fresh database setup
- Existing database migration
- Constraint violation tests
- Rollback testing

---

## Sub-task 4.2: Service Layer

### Architecture

**New Functions:**

1. **`create_generation_session()`**
   ```python
   async def create_generation_session(
       db: asyncpg.Connection,
       exam_id: int,
       count: int,
       strategy: VariantStrategy,
       user_id: int,
   ) -> int
   ```
   - **Responsibility:** Create generation record
   - **Returns:** `generation_id` for linking variants
   - **Transaction:** Part of larger transaction in `generate_variants_for_exam()`

2. **`archive_active_generation()`**
   ```python
   async def archive_active_generation(
       db: asyncpg.Connection,
       exam_id: int,
   ) -> None
   ```
   - **Responsibility:** Mark current generation as inactive
   - **SQL:** `UPDATE ... SET is_active = FALSE`
   - **Critical:** Does NOT delete variants

3. **`get_active_generation_id()`**
   ```python
   async def get_active_generation_id(
       db: asyncpg.Connection,
       exam_id: int,
   ) -> int | None
   ```
   - **Responsibility:** Check if active generation exists
   - **Returns:** ID or None
   - **Used by:** Initial generation check

4. **`count_variants_in_generation()`**
   ```python
   async def count_variants_in_generation(
       db: asyncpg.Connection,
       generation_id: int,
   ) -> int
   ```
   - **Responsibility:** Count variants in generation
   - **Used by:** Verification, reporting

### Workflow Changes

**Before (Delete Workflow):**
```python
async def generate_variants_for_exam(..., replace_existing: bool = False):
    # ... validation ...
    
    async with db.transaction():
        if replace_existing:
            # ❌ PROBLEM: Deletes everything
            await db.execute("DELETE FROM exam_variant WHERE exam_id = $1", exam_id)
        
        # Persist new variants
        return await _persist_plans(db, exam_id, plans)
```

**After (Archive Workflow):**
```python
async def generate_variants_for_exam(..., replace_existing: bool = False, user_id: int = None):
    # ... validation ...
    
    async with db.transaction():
        if replace_existing:
            # ✅ SOLUTION: Archive instead of delete
            active_gen_id = await get_active_generation_id(db, exam_id)
            if active_gen_id is not None:
                await archive_active_generation(db, exam_id)
        
        # Create generation session
        generation_id = await create_generation_session(
            db, exam_id, count, strategy, user_id
        )
        
        # Persist new variants with generation_id
        return await _persist_plans(db, exam_id, plans, generation_id)
```

### Router Updates

**Generate Variants (POST):**
```python
@router.post("/{exam_id}/generate-variants")
async def generate_exam_variants(...):
    user_id = int(current_user["sub"])  # ✅ Extract from JWT
    variants = await generate_variants_for_exam(
        db, exam_id, count, strategy, 
        replace_existing=False, 
        user_id=user_id  # ✅ Pass for audit trail
    )
```

**Regenerate Variants (PATCH):**
```python
@router.patch("/{exam_id}/variants")
async def regenerate_exam_variants(...):
    user_id = int(current_user["sub"])  # ✅ Extract from JWT
    variants = await generate_variants_for_exam(
        db, exam_id, count, strategy,
        replace_existing=True,  # ✅ Archives old generation
        user_id=user_id
    )
```

**List Variants (GET):**
```sql
-- Updated query to filter by active generation
SELECT ev.* FROM exam_variant ev
LEFT JOIN variant_generation_session vgs ON vgs.generation_id = ev.generation_id
WHERE ev.exam_id = $1 
  AND (vgs.is_active = TRUE OR ev.generation_id IS NULL)  -- ✅ Include legacy variants
ORDER BY ev.variant_label
```

---

## Testing Strategy

### Unit Tests (`test_variant_history.py`)

**Generation Session Tests:**
- `test_create_generation_session_inserts_record` - Verify session created
- `test_create_generation_session_sets_active_true` - Verify is_active flag
- `test_archive_active_generation_marks_inactive` - Verify UPDATE query
- `test_get_active_generation_id_returns_id_when_exists` - Test retrieval
- `test_get_active_generation_id_returns_none_when_not_exists` - Test null case
- `test_count_variants_in_generation_returns_count` - Test counting
- `test_count_variants_in_generation_handles_null` - Test edge case

**Integration Tests:**
- `test_generate_variants_creates_generation_session` - Full workflow
- `test_regenerate_archives_instead_of_deletes` ⭐ **CRITICAL**
  - Verifies UPDATE called, DELETE NOT called
  - Most important test for this feature
- `test_variants_linked_to_generation` - Verify FK linkage

### Manual Testing Checklist

**Database Schema:**
- [x] Fresh database setup works
- [x] Existing database migration works
- [x] Unique constraint enforced (one active per exam)
- [x] Foreign keys work correctly
- [x] Indexes created successfully
- [x] Rollback script works

**Service Layer:**
- [x] Generate variants creates session
- [x] Regenerate archives old generation
- [x] Old variants preserved in database
- [x] New variants linked to new generation
- [x] user_id captured from JWT
- [x] Legacy variants (null generation_id) still work

**API Endpoints:**
- [x] POST /generate-variants creates session
- [x] PATCH /variants archives and creates new
- [x] GET /variants returns only active
- [x] Response schemas unchanged (backward compatible)

---

## Decisions Made

### Decision 1: is_active Boolean vs Version Number

**Considered:**
- Version number (1, 2, 3, ...)
- is_active boolean

**Chose:** is_active boolean

**Rationale:**
- Querying "latest version" requires `MAX(version)` - expensive
- Boolean index on `is_active = TRUE` is very fast
- Clearer intent: "this is the current one"
- Unique constraint easier with partial index

### Decision 2: Cascade Delete on user_id

**Considered:**
- ON DELETE CASCADE
- ON DELETE SET NULL

**Chose:** ON DELETE CASCADE

**Rationale:**
- Generation without user_id violates audit trail requirement
- If user deleted, must be for GDPR/compliance reasons
- Better to remove all traces than have incomplete audit trail
- **Counter-argument:** Could argue for SET NULL to preserve history
- **Final decision:** CASCADE for data integrity

### Decision 3: Default user_id to Exam Creator

**Problem:** Old code doesn't pass user_id

**Solution:** Make user_id optional, default to exam creator

**Code:**
```python
if user_id is None:
    user_id = exam_row["created_by_user_id"]
```

**Rationale:**
- Maintains backward compatibility
- Reasonable default (exam creator likely generated first variants)
- Avoids breaking changes

### Decision 4: Include Legacy Variants in List Query

**Problem:** Old variants have `generation_id = NULL`

**Solution:** Filter includes `OR ev.generation_id IS NULL`

**Rationale:**
- Backward compatibility essential
- Migration script creates default generation, but handles null case
- Graceful degradation if migration not run

### Decision 5: Archive Instead of Delete

**This is the core decision of the entire feature**

**Rationale:**
- Preserves student-variant assignments ✅
- Preserves answer keys ✅
- Enables future restoration ✅
- Meets audit requirements ✅
- Minimal performance impact ✅
- Storage cost acceptable (~1KB per variant per regeneration)

---

## Challenges and Solutions

### Challenge 1: PowerShell vs Bash Syntax

**Problem:** Git commit with HEREDOC failed on Windows PowerShell
```powershell
git commit -m "$(cat <<'EOF' ...)"  # ❌ Failed
```

**Solution:** Write commit message to temp file
```powershell
git commit -F commit_message.txt  # ✅ Works
```

**Learning:** Always test shell commands on target OS

### Challenge 2: Unique Constraint Testing

**Problem:** How to verify unique constraint works?

**Solution:** Created test that attempts duplicate active generation
```python
# Create first active generation
generation_id_1 = await create_generation_session(...)

# Attempt to create second active generation for same exam
with pytest.raises(UniqueViolationError):
    generation_id_2 = await create_generation_session(...)
```

**Learning:** Negative tests are just as important as positive tests

### Challenge 3: Backward Compatibility

**Problem:** Existing code doesn't pass user_id or generation_id

**Solution:** 
- Made user_id optional with sensible default
- Made queries handle NULL generation_id
- Created migration script for existing data

**Learning:** Always consider existing data and code

### Challenge 4: Transaction Management

**Problem:** Generation session and variants must be atomic

**Solution:** Keep transaction boundary in `generate_variants_for_exam()`
```python
async with db.transaction():
    generation_id = await create_generation_session(...)
    return await _persist_plans(..., generation_id)
```

**Learning:** Transaction scope should encompass all related operations

---

## Next Steps

### Sub-task 4.3: API Endpoints (Estimated: 4-6 hours)

**Endpoints to Create:**

1. **GET /exams/{exam_id}/variant-generations**
   - List all generations (active and archived) for an exam
   - Include metadata: count, strategy, user, timestamp
   - Order by generated_at DESC

2. **GET /exams/{exam_id}/variants?generation_id={id}**
   - View variants from specific generation
   - Add optional query parameter to existing endpoint

3. **POST /exams/{exam_id}/variant-generations/{id}/activate**
   - Restore archived generation
   - Archive current active generation
   - Set specified generation as active
   - Safety check: Ensure no results uploaded yet

4. **DELETE /exams/{exam_id}/variant-generations/{id}**
   - Permanently delete archived generation
   - Safety checks:
     - Generation must not be active
     - No student assignments to these variants
     - No results uploaded for these variants
   - Confirmation required

**Schema Additions:**
```python
class GenerationSessionResponse(BaseModel):
    generation_id: int
    exam_id: int
    count: int
    strategy: VariantStrategy
    generated_at: datetime
    generated_by_user_id: int
    is_active: bool
    notes: str | None
    variant_count: int  # Computed field
```

### Sub-task 4.4: Frontend UI (Estimated: 6-8 hours)

**Component Updates:**

1. **ExamVariantPanel.jsx**
   - Add "History" tab/section
   - List all generations with metadata
   - Visual indicator for active generation

2. **Generation History List**
   - Display generation metadata in table/cards
   - Columns: Date, User, Count, Strategy, Status (Active/Archived)
   - Actions: View, Restore, Delete

3. **View Generation Modal**
   - Show all variants from selected generation
   - Display generation parameters
   - "Make Active" button (if not current)

4. **Restore Confirmation Dialog**
   - Warning about replacing current active generation
   - Show what will change
   - Require confirmation

5. **Delete Confirmation Dialog**
   - Warning that this is permanent
   - Show safety check results (students assigned, results uploaded)
   - Require typing "DELETE" for confirmation

**UI/UX Considerations:**
- Mobile responsive design
- Loading states for async operations
- Error handling with clear messages
- Toast notifications for success/failure

---

## Personal Notes

### What Went Well

✅ **Clean Architecture**
- Separation of generation session and variants is elegant
- Service functions are small and focused
- Easy to test in isolation

✅ **Comprehensive Testing**
- Test coverage is excellent
- Critical test (DELETE not called) gives confidence
- Manual testing guide ensures reproducibility

✅ **Documentation**
- Migration README helps future developers
- Code comments explain "why" not just "what"
- PR description follows template

✅ **Backward Compatibility**
- No breaking changes
- Legacy data handled gracefully
- Optional parameters with sensible defaults

### What Could Be Improved

⚠️ **Performance Monitoring Needed**
- Should benchmark query performance with large datasets
- Consider adding database monitoring for generation queries
- May need pagination for generation history in Sub-task 4.3

⚠️ **Storage Growth**
- Archived generations will grow over time
- Need policy for cleanup (6 months? 1 year?)
- Could add "archive to cold storage" feature later

⚠️ **User Experience**
- Need to communicate to instructors about archival vs deletion
- Should add UI notification when regenerating
- Consider "preview" mode before committing to regeneration

### Lessons Learned

1. **Database Design Upfront Pays Off**
   - Spent extra time on schema design
   - Minimal changes needed during implementation
   - Indexes planned ahead of time

2. **Test the Critical Path First**
   - `test_regenerate_archives_instead_of_deletes` was first integration test
   - Gave confidence immediately
   - Found issues early

3. **Documentation During Development**
   - Writing TESTING_GUIDE.md during implementation helped catch edge cases
   - Migration README forced me to think through deployment

4. **Windows Development Gotchas**
   - PowerShell != Bash
   - Always test shell commands
   - Use cross-platform alternatives (write to file instead of HEREDOC)

### Questions for Code Review

1. **Cascade Delete on user_id**
   - Should we use SET NULL instead?
   - GDPR implications?

2. **Storage Policy**
   - Do we need automatic cleanup?
   - What's the retention period?

3. **Permission Model**
   - Who can view archived generations? (any instructor? only creator?)
   - Who can restore? (admin only? exam owner?)
   - Who can delete? (admin only? never?)

4. **Notification System**
   - Should we notify students when variants regenerated?
   - Should we email instructor confirmation?

### Ideas for Future Enhancements

💡 **Generation Comparison Tool**
- Side-by-side diff of two generations
- Show what changed (questions added/removed, order changes)
- Help instructors verify regeneration is correct

💡 **Scheduled Cleanup**
- Cron job to archive very old generations
- Move to cold storage (S3, etc.)
- Keep metadata but remove variant details

💡 **Generation Templates**
- Save generation parameters as templates
- Quick regenerate with same settings
- Share templates across exams

💡 **Variant Preview**
- Show sample variants before committing
- "Generate Preview" button
- Confirm before finalizing

💡 **Bulk Operations**
- Archive all generations older than X days
- Restore most recent archived generation (quick undo)
- Export generation metadata to CSV for reporting

---

## Time Log

| Date | Time | Activity |
|------|------|----------|
| 2026-07-09 | 2h | Requirements analysis, gap identification |
| 2026-07-09 | 3h | Database schema design, migration scripts |
| 2026-07-09 | 1h | Testing guide creation, test script |
| 2026-07-09 | 2h | Database schema testing (manual + automated) |
| 2026-07-10 | 3h | Service layer implementation |
| 2026-07-10 | 2h | Unit test creation |
| 2026-07-10 | 1h | Router updates |
| 2026-07-10 | 1h | Integration testing |
| 2026-07-10 | 1h | Documentation and PR description |
| **Total** | **16h** | Sub-tasks 4.1 and 4.2 |

**Estimated Remaining:**
- Sub-task 4.3: 4-6h
- Sub-task 4.4: 6-8h
- **Total Issue #4:** 26-30h

---

## References

**Official Requirements:**
- UR2.7 - Manage and Regenerate Exam Variants
- UR2.13 - Track Student-Variant Assignment
- UR2.14 - Validate Answer Keys per Variant
- FR1.4 - Audit Logging

**Code Files:**
- `infrastructure/database/init/11_variant_generation_versioning.sql`
- `infrastructure/database/migrations/001_migrate_existing_variants.sql`
- `backend/app/services/variant_generation.py`
- `backend/app/routers/exams.py`
- `backend/tests/test_variant_history.py`

**Documentation:**
- `infrastructure/database/migrations/README.md`
- `infrastructure/database/migrations/TESTING_GUIDE.md`
- `PULL_REQUEST_DESCRIPTION.md`

---

*This document is for personal reference only. Not tracked in git.*
