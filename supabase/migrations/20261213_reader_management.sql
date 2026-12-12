-- ==============================================================================
-- THE ARCHIVE — READER MANAGEMENT & ANALYTICS (ADDITIVE MIGRATION)
-- Tables: reader_sessions, magazine_feedback, email_subscriptions
-- Trigger fix: allow non-admin Google/reader sign-ups without creating profiles
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. SAFE TRIGGER UPDATE: allow normal reader sign-ups without admin metadata
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role_meta TEXT := nullif(trim(coalesce(NEW.raw_app_meta_data ->> 'role', '')), '');
  v_department_text TEXT := nullif(trim(coalesce(NEW.raw_app_meta_data ->> 'department_id', '')), '');
  v_role public.user_role := 'DEPARTMENT_ADMIN';
  v_department_id UUID;
BEGIN
  -- Keep single SUPER_ADMIN enforcement intact
  IF v_role_meta = 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Creating additional SUPER_ADMIN accounts is not permitted';
  END IF;

  -- Normal reader accounts (Google OAuth / One Tap / standard reader signup):
  -- do not create a public.profiles row or grant any admin privileges.
  IF v_role_meta IS NULL AND v_department_text IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_role_meta IS NOT NULL AND v_role_meta <> 'DEPARTMENT_ADMIN' THEN
    RAISE EXCEPTION 'Unsupported administrative role provisioning request: %', v_role_meta;
  END IF;

  IF v_department_text IS NOT NULL
     AND v_department_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND EXISTS (SELECT 1 FROM public.departments WHERE id = v_department_text::uuid AND is_active) THEN
    v_department_id := v_department_text::uuid;
  ELSE
    RAISE EXCEPTION 'Department Admin provisioning requires an active department';
  END IF;

  INSERT INTO public.profiles (id, full_name, email, role, department_id, is_active)
  VALUES (
    NEW.id,
    coalesce(nullif(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), NEW.email, 'College Administrator'),
    coalesce(NEW.email, ''),
    v_role,
    v_department_id,
    true
  );

  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. READING ACTIVITY SESSIONS
--    One row per authenticated reading visit; client_session_key prevents duplicates.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reader_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  magazine_id UUID NOT NULL REFERENCES public.magazines(id) ON DELETE CASCADE,
  client_session_key TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  pages_visited INTEGER[] NOT NULL DEFAULT '{}'::INTEGER[],
  last_page_reached INTEGER NOT NULL DEFAULT 1 CHECK (last_page_reached >= 1),
  total_pages INTEGER NOT NULL DEFAULT 1 CHECK (total_pages >= 1),
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0 AND duration_seconds <= 86400),
  is_completed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_reader_sessions_client_key UNIQUE (user_id, magazine_id, client_session_key)
);

CREATE INDEX IF NOT EXISTS idx_reader_sessions_user_started
  ON public.reader_sessions (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_reader_sessions_magazine_started
  ON public.reader_sessions (magazine_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_reader_sessions_started_at
  ON public.reader_sessions (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_reader_sessions_completed
  ON public.reader_sessions (is_completed) WHERE is_completed = true;

DROP TRIGGER IF EXISTS set_reader_sessions_updated_at ON public.reader_sessions;
CREATE TRIGGER set_reader_sessions_updated_at
  BEFORE UPDATE ON public.reader_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 3. MAGAZINE FEEDBACK & RATINGS
--    submission_key prevents accidental duplicate submits while allowing new ones.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.magazine_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  magazine_id UUID NOT NULL REFERENCES public.magazines(id) ON DELETE CASCADE,
  rating SMALLINT CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  comment TEXT CHECK (comment IS NULL OR char_length(comment) <= 2000),
  submission_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_feedback_has_content CHECK (
    rating IS NOT NULL OR (comment IS NOT NULL AND char_length(trim(comment)) > 0)
  ),
  CONSTRAINT uq_magazine_feedback_submission_key UNIQUE (user_id, magazine_id, submission_key)
);

CREATE INDEX IF NOT EXISTS idx_magazine_feedback_magazine_created
  ON public.magazine_feedback (magazine_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_magazine_feedback_user_created
  ON public.magazine_feedback (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_magazine_feedback_created_at
  ON public.magazine_feedback (created_at DESC);

DROP TRIGGER IF EXISTS set_magazine_feedback_updated_at ON public.magazine_feedback;
CREATE TRIGGER set_magazine_feedback_updated_at
  BEFORE UPDATE ON public.magazine_feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 4. EXPLICIT EMAIL NOTIFICATION SUBSCRIPTIONS
--    No automatic opt-in on login; readers explicitly opt in or unsubscribe.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.email_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unsubscribed' CHECK (status IN ('subscribed', 'unsubscribed')),
  subscribed_at TIMESTAMPTZ,
  unsubscribed_at TIMESTAMPTZ,
  source TEXT NOT NULL DEFAULT 'archive_opt_in',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_subscriptions_status
  ON public.email_subscriptions (status);
CREATE INDEX IF NOT EXISTS idx_email_subscriptions_updated_at
  ON public.email_subscriptions (updated_at DESC);

DROP TRIGGER IF EXISTS set_email_subscriptions_updated_at ON public.email_subscriptions;
CREATE TRIGGER set_email_subscriptions_updated_at
  BEFORE UPDATE ON public.email_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY POLICIES
--    Reuses public.is_super_admin(auth.uid()); auth.users is never exposed.
-- ------------------------------------------------------------------------------
ALTER TABLE public.reader_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.magazine_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_subscriptions ENABLE ROW LEVEL SECURITY;

-- reader_sessions
DROP POLICY IF EXISTS "Readers can view own sessions" ON public.reader_sessions;
CREATE POLICY "Readers can view own sessions"
  ON public.reader_sessions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Readers can insert own sessions" ON public.reader_sessions;
CREATE POLICY "Readers can insert own sessions"
  ON public.reader_sessions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Readers can update own sessions" ON public.reader_sessions;
CREATE POLICY "Readers can update own sessions"
  ON public.reader_sessions FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Super admins can view all reader sessions" ON public.reader_sessions;
CREATE POLICY "Super admins can view all reader sessions"
  ON public.reader_sessions FOR SELECT
  TO authenticated
  USING (public.is_super_admin(auth.uid()));

-- magazine_feedback
DROP POLICY IF EXISTS "Readers can view own feedback" ON public.magazine_feedback;
CREATE POLICY "Readers can view own feedback"
  ON public.magazine_feedback FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Readers can insert own feedback" ON public.magazine_feedback;
CREATE POLICY "Readers can insert own feedback"
  ON public.magazine_feedback FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Super admins can view all feedback" ON public.magazine_feedback;
CREATE POLICY "Super admins can view all feedback"
  ON public.magazine_feedback FOR SELECT
  TO authenticated
  USING (public.is_super_admin(auth.uid()));

-- email_subscriptions
DROP POLICY IF EXISTS "Readers can view own subscription" ON public.email_subscriptions;
CREATE POLICY "Readers can view own subscription"
  ON public.email_subscriptions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Readers can insert own subscription" ON public.email_subscriptions;
CREATE POLICY "Readers can insert own subscription"
  ON public.email_subscriptions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Readers can update own subscription" ON public.email_subscriptions;
CREATE POLICY "Readers can update own subscription"
  ON public.email_subscriptions FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Super admins can view all subscriptions" ON public.email_subscriptions;
CREATE POLICY "Super admins can view all subscriptions"
  ON public.email_subscriptions FOR SELECT
  TO authenticated
  USING (public.is_super_admin(auth.uid()));

-- Least-privilege table grants
REVOKE ALL ON TABLE public.reader_sessions FROM anon;
REVOKE ALL ON TABLE public.magazine_feedback FROM anon;
REVOKE ALL ON TABLE public.email_subscriptions FROM anon;

GRANT SELECT, INSERT, UPDATE ON TABLE public.reader_sessions TO authenticated;
GRANT SELECT, INSERT ON TABLE public.magazine_feedback TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.email_subscriptions TO authenticated;

GRANT ALL ON TABLE public.reader_sessions TO service_role;
GRANT ALL ON TABLE public.magazine_feedback TO service_role;
GRANT ALL ON TABLE public.email_subscriptions TO service_role;
