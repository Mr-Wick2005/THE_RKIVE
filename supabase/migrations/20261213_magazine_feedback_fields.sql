-- ==============================================================================
-- THE ARCHIVE — MAGAZINE FEEDBACK FIELDS (ADDITIVE ENHANCEMENT)
-- Extends public.magazine_feedback with structured editorial feedback fields.
-- ==============================================================================

ALTER TABLE public.magazine_feedback
  ADD COLUMN IF NOT EXISTS liked_notes TEXT CHECK (liked_notes IS NULL OR char_length(liked_notes) <= 1000),
  ADD COLUMN IF NOT EXISTS suggestions TEXT CHECK (suggestions IS NULL OR char_length(suggestions) <= 1000),
  ADD COLUMN IF NOT EXISTS reading_session_key TEXT;

-- Relax and expand content check constraint to accept any of the feedback fields
ALTER TABLE public.magazine_feedback
  DROP CONSTRAINT IF EXISTS chk_feedback_has_content;

ALTER TABLE public.magazine_feedback
  ADD CONSTRAINT chk_feedback_has_content CHECK (
    rating IS NOT NULL
    OR (liked_notes IS NOT NULL AND char_length(trim(liked_notes)) > 0)
    OR (suggestions IS NOT NULL AND char_length(trim(suggestions)) > 0)
    OR (comment IS NOT NULL AND char_length(trim(comment)) > 0)
  );
