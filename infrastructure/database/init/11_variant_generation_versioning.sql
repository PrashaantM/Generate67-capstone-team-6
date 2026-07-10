-- =============================================================================
-- Issue #4: Variant Generation History Preservation
-- Sub-task 4.1: Database Schema Updates for Variant Versioning
-- =============================================================================
--
-- Purpose: Add versioning support to preserve variant generation history
-- instead of deleting variants on regeneration.
--
-- Requirements:
--   UR2.7  - Must be able to manage exam variant from a course
--   UR2.13 - Must track which student receives which variant
--   UR2.14 - Must be able to validate answer keys per variant
--   FR1.4  - User activity must be logged for auditing
--
-- Changes:
--   1. Create variant_generation_session table to track generation events
--   2. Alter exam_variant to add generation_id foreign key
--   3. Add indexes for performance
--   4. Add constraint to ensure only one active generation per exam
-- =============================================================================

-- Create variant generation session table for tracking generation history
CREATE TABLE IF NOT EXISTS variant_generation_session (
    generation_id SERIAL PRIMARY KEY,
    exam_id INTEGER NOT NULL REFERENCES exam(exam_id) ON DELETE CASCADE,
    count INTEGER NOT NULL CHECK (count > 0),
    strategy VARCHAR(20) NOT NULL CHECK (strategy IN ('both', 'questions', 'answers')),
    generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    generated_by_user_id INTEGER NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    notes TEXT
);

-- Add generation_id to exam_variant table
-- Note: This allows NULL for existing variants (backward compatibility)
-- New variants will have generation_id populated by the service layer
ALTER TABLE exam_variant 
ADD COLUMN IF NOT EXISTS generation_id INTEGER REFERENCES variant_generation_session(generation_id) ON DELETE CASCADE;

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_generation_session_exam_active 
    ON variant_generation_session(exam_id, is_active);

CREATE INDEX IF NOT EXISTS idx_generation_session_generated_by 
    ON variant_generation_session(generated_by_user_id);

CREATE INDEX IF NOT EXISTS idx_generation_session_generated_at 
    ON variant_generation_session(generated_at DESC);

CREATE INDEX IF NOT EXISTS idx_exam_variant_generation_id 
    ON exam_variant(generation_id);

-- Create unique constraint to ensure only one active generation per exam
-- This prevents multiple generations from being marked as active simultaneously
CREATE UNIQUE INDEX IF NOT EXISTS idx_generation_session_exam_active_unique
    ON variant_generation_session(exam_id) 
    WHERE is_active = TRUE;

-- Add comment to document the purpose of the table
COMMENT ON TABLE variant_generation_session IS 
'Tracks variant generation sessions for exam history preservation (Issue #4). Each session represents a single generation event with its parameters and active status.';

COMMENT ON COLUMN variant_generation_session.is_active IS 
'Only one generation per exam can be active at a time. Active generation variants are shown in the main UI.';

COMMENT ON COLUMN variant_generation_session.strategy IS 
'Shuffle strategy used: both (questions+answers), questions (only), or answers (only). Maps to FR4.1 randomization requirement.';

COMMENT ON COLUMN exam_variant.generation_id IS 
'Links variant to its generation session. NULL for legacy variants created before Issue #4 implementation.';
