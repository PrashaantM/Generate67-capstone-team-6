-- =============================================================================
-- Data Migration Script for Issue #4: Variant Generation History
-- =============================================================================
--
-- Purpose: Migrate existing exam_variant records to use the new versioning system
-- 
-- This script should be run AFTER 11_variant_generation_versioning.sql
-- 
-- Process:
--   1. For each exam with existing variants, create a default generation session
--   2. Assign all existing variants to that generation session
--   3. Mark the generation session as active
--
-- Note: This is a one-time migration. Run only once after schema update.
-- =============================================================================

-- Create default generation sessions for exams with existing variants
INSERT INTO variant_generation_session (
    exam_id,
    count,
    strategy,
    generated_at,
    generated_by_user_id,
    is_active,
    notes
)
SELECT 
    ev.exam_id,
    COUNT(DISTINCT ev.variant_id) as count,
    'both' as strategy,  -- Default strategy (shuffle both questions and answers)
    MIN(ev.generated_at) as generated_at,  -- Use earliest variant timestamp
    e.created_by_user_id as generated_by_user_id,  -- Use exam creator
    TRUE as is_active,  -- Mark as active generation
    'Migrated from existing variants (pre-Issue #4)' as notes
FROM exam_variant ev
JOIN exam e ON e.exam_id = ev.exam_id
WHERE ev.generation_id IS NULL  -- Only migrate variants without generation_id
GROUP BY ev.exam_id, e.created_by_user_id;

-- Update existing variants to reference their generation session
UPDATE exam_variant ev
SET generation_id = vgs.generation_id
FROM variant_generation_session vgs
WHERE ev.exam_id = vgs.exam_id
  AND ev.generation_id IS NULL  -- Only update variants that haven't been assigned yet
  AND vgs.notes = 'Migrated from existing variants (pre-Issue #4)';

-- Verify migration completed successfully
DO $$
DECLARE
    unmigrated_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO unmigrated_count
    FROM exam_variant
    WHERE generation_id IS NULL;
    
    IF unmigrated_count > 0 THEN
        RAISE NOTICE 'Warning: % variants still have NULL generation_id', unmigrated_count;
    ELSE
        RAISE NOTICE 'Success: All existing variants migrated to generation sessions';
    END IF;
END $$;
