# Variant Generation Service Changes (Issue #4, Sub-task 4.2)

## Overview

This document describes the service layer changes for variant generation history preservation. The service now creates generation sessions and archives instead of deletes, maintaining student-variant tracking and answer keys per UR2.13, UR2.14, and FR1.4.

## Changes Made

### New Functions

#### 1. `create_generation_session()`

Creates a new variant generation session to track history.

```python
async def create_generation_session(
    db: asyncpg.Connection,
    exam_id: int,
    count: int,
    strategy: VariantStrategy,
    user_id: int,
) -> int
```

**Purpose**: Track each generation event with metadata for audit trail (FR1.4)

**Returns**: `generation_id` for linking variants

**Database Impact**: Inserts row into `variant_generation_session` with `is_active=TRUE`

---

#### 2. `archive_active_generation()`

Archives the currently active generation instead of deleting.

```python
async def archive_active_generation(
    db: asyncpg.Connection,
    exam_id: int,
) -> None
```

**Purpose**: Preserve generation history per UR2.7, UR2.13, UR2.14

**Database Impact**: Updates `is_active=FALSE` for current active generation

**Critical**: Does NOT delete variants, preserving student-variant associations and answer keys

---

#### 3. `get_active_generation_id()`

Retrieves the active generation ID for an exam.

```python
async def get_active_generation_id(
    db: asyncpg.Connection,
    exam_id: int,
) -> int | None
```

**Purpose**: Check if active generation exists before creating new one

**Returns**: `generation_id` or `None`

---

#### 4. `count_variants_in_generation()`

Counts variants in a specific generation.

```python
async def count_variants_in_generation(
    db: asyncpg.Connection,
    generation_id: int,
) -> int
```

**Purpose**: Verification and reporting

---

### Modified Functions

#### `_persist_plans()`

**Before:**
```python
async def _persist_plans(
    db: asyncpg.Connection,
    exam_id: int,
    plans: list[GeneratedVariantPlan],
) -> list[VariantResponse]
```

**After:**
```python
async def _persist_plans(
    db: asyncpg.Connection,
    exam_id: int,
    plans: list[GeneratedVariantPlan],
    generation_id: int,  # ← NEW PARAMETER
) -> list[VariantResponse]
```

**Change**: Now links all variants to their generation session via `generation_id` FK.

**SQL Impact**: 
```sql
-- Before
INSERT INTO exam_variant (exam_id, variant_label, status)
VALUES ($1, $2, 'generated')

-- After
INSERT INTO exam_variant (exam_id, variant_label, status, generation_id)
VALUES ($1, $2, 'generated', $3)
```

---

#### `generate_variants_for_exam()`

**New Parameter**: `user_id: int | None = None`

**Key Changes**:

1. **Creates generation session** before persisting variants
2. **Archives instead of deletes** when `replace_existing=True`
3. **Links variants to generation** via `generation_id`

**Before (replace_existing=True):**
```python
await db.execute("DELETE FROM exam_variant WHERE exam_id = $1", exam_id)
```

**After (replace_existing=True):**
```python
# Archive the current active generation (preserves variants)
await archive_active_generation(db, exam_id)

# Create new generation session
generation_id = await create_generation_session(
    db, exam_id, count, strategy, user_id
)
```

**Critical Difference**: 
- ❌ **Before**: Deleted all variants → Lost history, broke student assignments
- ✅ **After**: Archives generation → Preserves history, maintains student assignments

---

## Requirements Mapping

| Requirement | Implementation | Test |
|------------|----------------|------|
| **UR2.7** - Manage variants | Archive/restore generations | `test_regenerate_archives_instead_of_deletes` |
| **UR2.13** - Track student-variant | Preserve variant records | `test_variants_linked_to_generation` |
| **UR2.14** - Validate answer keys | Preserve answer key mappings | (Covered by preserving variants) |
| **FR1.4** - Audit logging | Generation session tracking | `test_create_generation_session_*` |

---

## Backward Compatibility

### Legacy Variants

Variants created before Issue #4 will have `generation_id = NULL`. This is handled by:

1. **Migration script**: `001_migrate_existing_variants.sql` assigns legacy variants to default generation
2. **Query filters**: `WHERE generation_id IS NULL OR is_active = TRUE` includes legacy variants

### API Compatibility

- ✅ **No breaking changes** to existing API endpoints
- ✅ `user_id` parameter is optional (defaults to exam creator)
- ✅ Existing tests continue to work with minimal updates

---

## Testing

### Unit Tests

Location: `backend/tests/test_variant_history.py`

Tests cover:
- ✅ Generation session creation
- ✅ Archive functionality
- ✅ Active generation queries
- ✅ Variant counting
- ✅ Full regeneration workflow
- ✅ Verify DELETE is NOT called

### Integration Tests

Location: `backend/tests/integration/test_variant_generation.py`

Existing tests updated to:
- Pass `user_id` parameter
- Verify generation sessions created
- Verify archive instead of delete

---

## Database Queries

### List Active Variants

**Before:**
```sql
SELECT * FROM exam_variant WHERE exam_id = $1
```

**After:**
```sql
SELECT ev.*
FROM exam_variant ev
LEFT JOIN variant_generation_session vgs ON vgs.generation_id = ev.generation_id
WHERE ev.exam_id = $1
  AND (vgs.is_active = TRUE OR ev.generation_id IS NULL)
```

This ensures only active generation variants are shown by default.

---

## Impact on Related Features

### Student Variant Assignment (UR2.13)

- ✅ **Before Issue #4**: Assignments broke when variants regenerated
- ✅ **After Issue #4**: Assignments preserved, linked to archived generation

### Result Upload (FR6.2)

- ✅ **Before Issue #4**: Results couldn't match if variants deleted
- ✅ **After Issue #4**: Results always match to preserved variants

### Answer Key Export (UR2.14)

- ✅ **Before Issue #4**: Answer keys lost on regeneration
- ✅ **After Issue #4**: Answer keys preserved with archived generation

---

## Next Steps (Sub-task 4.3)

API endpoints to be added:
- `GET /exams/{exam_id}/variant-generations` - List history
- `GET /exams/{exam_id}/variants?generation_id={id}` - View specific generation
- `POST /exams/{exam_id}/variant-generations/{id}/activate` - Restore generation
- `DELETE /exams/{exam_id}/variant-generations/{id}` - Delete archived generation

---

## Performance Considerations

### Indexes

Ensure these indexes exist (from Sub-task 4.1):
- `idx_generation_session_exam_active` - Fast active generation lookup
- `idx_exam_variant_generation_id` - Fast variant filtering

### Query Performance

- **Active generation lookup**: O(1) with index
- **Variant listing**: No performance degradation (filtered at DB level)
- **Archive operation**: Single UPDATE, very fast

### Storage

- Archived generations increase storage usage
- Consider periodic cleanup policy for very old archived generations
- Recommendation: Keep 6 months of history, then archive to separate storage

---

## Migration Guide

For deployments:

1. ✅ Apply database schema (Sub-task 4.1)
2. ✅ Deploy service layer changes (Sub-task 4.2) ← **Current**
3. Run migration script if existing variants exist
4. Verify tests pass
5. Deploy API endpoints (Sub-task 4.3)
6. Deploy frontend UI (Sub-task 4.4)

---

## Rollback Plan

If issues arise:

1. Revert router changes (remove `user_id` parameter)
2. Revert service changes (use old `generate_variants_for_exam`)
3. Run rollback script: `001_variant_versioning_rollback.sql`
4. No data loss - variants remain in database

---

## Questions & Answers

**Q: What happens to existing student assignments when regenerating?**

A: They remain valid! The old generation is archived with `is_active=FALSE`, but all variants and their assignments persist in the database.

**Q: Can instructors access archived variants?**

A: Yes, via the history API endpoints (Sub-task 4.3) and frontend UI (Sub-task 4.4).

**Q: Does this impact performance?**

A: No measurable impact. Indexes ensure fast queries. Storage increases slightly.

**Q: What if I need to delete a generation permanently?**

A: Sub-task 4.3 adds a DELETE endpoint with safety checks (no student assignments, no results).

---

## Code Review Checklist

- [x] All functions documented with docstrings
- [x] Requirements (UR/FR) referenced in code
- [x] No DELETE statements for variants
- [x] Generation session created for all new variants
- [x] `user_id` parameter added where needed
- [x] Tests added for new functionality
- [x] Backward compatibility maintained
- [x] Performance impact assessed (minimal)
- [x] Error handling for edge cases
- [x] SQL queries use parameterized inputs
