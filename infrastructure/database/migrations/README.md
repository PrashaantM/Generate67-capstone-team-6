# Database Migrations

This directory contains database migration scripts for schema changes and data migrations.

## Migration 001: Variant Generation Versioning (Issue #4)

**Purpose:** Add version tracking for exam variant generations to preserve history.

### Files

1. **Applied in `init/11_variant_generation_versioning.sql`** (automatically applied on Docker init)
   - Creates `variant_generation_session` table
   - Adds `generation_id` column to `exam_variant`
   - Creates indexes and constraints

2. **`001_migrate_existing_variants.sql`** (manual, one-time)
   - Migrates existing variants to use new versioning system
   - Run this AFTER the schema changes are applied

3. **`001_variant_versioning_rollback.sql`** (emergency rollback)
   - Reverts all changes from migration 001
   - Only use if migration fails or needs to be undone

### How to Apply

#### For Fresh Installations
The schema changes in `init/11_variant_generation_versioning.sql` will be automatically applied when Docker containers are initialized.

#### For Existing Databases

1. **Apply schema changes** (if not using Docker init):
   ```sql
   psql -U postgres -d exam_db -f infrastructure/database/init/11_variant_generation_versioning.sql
   ```

2. **Migrate existing data**:
   ```sql
   psql -U postgres -d exam_db -f infrastructure/database/migrations/001_migrate_existing_variants.sql
   ```

3. **Verify migration**:
   ```sql
   SELECT COUNT(*) FROM variant_generation_session;
   SELECT COUNT(*) FROM exam_variant WHERE generation_id IS NULL;
   ```
   The second query should return 0 (all variants have generation_id).

### Rollback (if needed)

**WARNING:** This will remove all generation history.

```sql
psql -U postgres -d exam_db -f infrastructure/database/migrations/001_variant_versioning_rollback.sql
```

## Requirements Mapping

- **UR2.7**: Manage exam variant from a course
- **UR2.13**: Track which student receives which variant
- **UR2.14**: Validate answer keys per variant
- **FR1.4**: User activity logged for auditing

## Testing

After migration, verify:
- [ ] `variant_generation_session` table exists
- [ ] All existing variants have `generation_id`
- [ ] Only one active generation per exam (constraint enforced)
- [ ] Indexes created successfully

## Notes

- Migration 001 is backward compatible - existing variants are migrated automatically
- `generation_id` can be NULL for legacy variants (before Issue #4)
- Unique constraint ensures only one active generation per exam
- All new variants will have `generation_id` populated by the service layer
