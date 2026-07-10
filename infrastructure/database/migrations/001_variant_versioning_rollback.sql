-- =============================================================================
-- Rollback Script for Issue #4: Variant Generation History Preservation
-- =============================================================================
--
-- Purpose: Rollback database changes from 11_variant_generation_versioning.sql
-- 
-- WARNING: This will drop the variant_generation_session table and remove
-- the generation_id column from exam_variant. Only use if migration fails
-- or needs to be reverted.
--
-- =============================================================================

-- Drop indexes first
DROP INDEX IF EXISTS idx_generation_session_exam_active_unique;
DROP INDEX IF EXISTS idx_exam_variant_generation_id;
DROP INDEX IF EXISTS idx_generation_session_generated_at;
DROP INDEX IF EXISTS idx_generation_session_generated_by;
DROP INDEX IF EXISTS idx_generation_session_exam_active;

-- Remove generation_id column from exam_variant
ALTER TABLE exam_variant 
DROP COLUMN IF EXISTS generation_id;

-- Drop variant_generation_session table
DROP TABLE IF EXISTS variant_generation_session;

-- Note: Existing variants will remain intact, just without generation tracking
