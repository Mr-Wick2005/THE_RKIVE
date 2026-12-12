import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

describe('Reader Management & Analytics Invariants', () => {
  test('1. Additive SQL migration preserves single Super Admin lock, fixes reader trigger safely, and enables RLS', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261213_reader_management.sql'),
      'utf8'
    );

    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.reader_sessions/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.magazine_feedback/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.email_subscriptions/);

    // Trigger safety: allows normal readers without admin metadata, keeps single SUPER_ADMIN lock
    assert.match(sql, /Creating additional SUPER_ADMIN accounts is not permitted/);
    assert.match(sql, /IF v_role_meta IS NULL AND v_department_text IS NULL THEN\s+RETURN NEW;/);
    assert.match(sql, /Department Admin provisioning requires an active department/);
    assert.doesNotMatch(sql, /DROP TRIGGER.*on_auth_user_created/i);

    // RLS enabled and anon revoked on all new tables
    assert.match(sql, /ALTER TABLE public\.reader_sessions ENABLE ROW LEVEL SECURITY;/);
    assert.match(sql, /ALTER TABLE public\.magazine_feedback ENABLE ROW LEVEL SECURITY;/);
    assert.match(sql, /ALTER TABLE public\.email_subscriptions ENABLE ROW LEVEL SECURITY;/);
    assert.match(sql, /public\.is_super_admin\(auth\.uid\(\)\)/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.reader_sessions FROM anon;/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.magazine_feedback FROM anon;/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.email_subscriptions FROM anon;/);
  });

  test('2. Super Admin readers API enforces SUPER_ADMIN authorization and paginates auth.users', () => {
    const api = fs.readFileSync(
      path.resolve(process.cwd(), 'app/api/admin/readers/route.ts'),
      'utf8'
    );

    assert.match(api, /getCurrentProfile\(token\)/);
    assert.match(api, /profile\.role !== 'SUPER_ADMIN'/);
    assert.match(api, /status:\s*403/);
    assert.match(api, /listAllAuthUsers/);
    assert.match(api, /auth\.admin\.listUsers\(\{/);
    assert.match(api, /for \(let page = 1; page <= MAX_AUTH_PAGES; page\+\+\)/);
  });

  test('3. Reading activity API blocks unauthenticated callers and deduplicates sessions', () => {
    const api = fs.readFileSync(
      path.resolve(process.cwd(), 'app/api/reader/activity/route.ts'),
      'utf8'
    );

    assert.match(api, /getCurrentUser\(\)/);
    assert.match(api, /status:\s*401/);
    assert.match(api, /client_session_key/);
    assert.match(api, /onConflict:\s*'user_id,magazine_id,client_session_key'/);
  });

  test('4. Feedback API requires auth and prevents accidental duplicate submissions', () => {
    const api = fs.readFileSync(
      path.resolve(process.cwd(), 'app/api/reader/feedback/route.ts'),
      'utf8'
    );

    assert.match(api, /getCurrentUser\(\)/);
    assert.match(api, /status:\s*401/);
    assert.match(api, /submission_key/);
    assert.match(api, /duplicate:\s*true/);
  });

  test('5. Email subscriptions enforce explicit opt-in and unsubscribe', () => {
    const api = fs.readFileSync(
      path.resolve(process.cwd(), 'app/api/reader/subscription/route.ts'),
      'utf8'
    );
    const toggle = fs.readFileSync(
      path.resolve(process.cwd(), 'components/reader/email-subscription-toggle.tsx'),
      'utf8'
    );

    assert.match(api, /desiredStatus !== 'subscribed' && desiredStatus !== 'unsubscribed'/);
    assert.match(api, /getCurrentUser\(\)/);
    assert.match(toggle, /useState<'subscribed' \| 'unsubscribed'>\('unsubscribed'\)/);
  });

  test('6. Admin header includes Reader Management link in Manage menu', () => {
    const header = fs.readFileSync(
      path.resolve(process.cwd(), 'components/layout/admin-header.tsx'),
      'utf8'
    );

    assert.match(header, /\/admin\/readers/);
    assert.match(header, /Reader Management/);
  });
});

describe('Magazine Reading Feedback System Invariants', () => {
  test('7. Feedback invitation triggers on last page and explicit Exit Reader once per session', () => {
    const reader = fs.readFileSync(
      path.resolve(process.cwd(), 'components/reader/digital-magazine-reader.tsx'),
      'utf8'
    );
    const invitation = fs.readFileSync(
      path.resolve(process.cwd(), 'components/reader/feedback-invitation.tsx'),
      'utf8'
    );

    assert.match(reader, /FeedbackInvitation/);
    assert.match(reader, /currentPage >= totalPages/);
    assert.match(reader, /handleExitReader/);
    assert.match(reader, /the_archive_feedback_invited_/);
    assert.match(invitation, /Enjoyed reading this edition\?/);
    assert.match(invitation, /Give Feedback/);
  });

  test('8. Structured feedback fields exist in migration, modal, API, and admin view', () => {
    const migration = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261213_magazine_feedback_fields.sql'),
      'utf8'
    );
    const modal = fs.readFileSync(
      path.resolve(process.cwd(), 'components/reader/reader-feedback-modal.tsx'),
      'utf8'
    );
    const api = fs.readFileSync(
      path.resolve(process.cwd(), 'app/api/reader/feedback/route.ts'),
      'utf8'
    );

    assert.match(migration, /liked_notes/);
    assert.match(migration, /suggestions/);
    assert.match(modal, /What did you like about this edition\?/);
    assert.match(modal, /Any suggestions for improvement\?/);
    assert.match(api, /liked_notes/);
    assert.match(api, /suggestions/);
    assert.match(api, /reading_session_key/);
  });
});
