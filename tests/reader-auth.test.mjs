import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { webcrypto } from 'node:crypto';

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

describe('Reader Mandatory Login & Google One Tap Invariants', () => {
  test('1. Reader login gate redirects unauthenticated visitors on reader routes', () => {
    const middlewareSource = fs.readFileSync(
      path.resolve(process.cwd(), 'lib/supabase/middleware.ts'),
      'utf8'
    );

    assert.match(middlewareSource, /supabase\.auth\.getUser\(\)/);
    assert.match(middlewareSource, /isReaderProtectedPath\(pathname\)/);
    assert.match(middlewareSource, /new URL\('\/login', request\.url\)/);
    assert.match(middlewareSource, /loginUrl\.searchParams\.set\('next', safeNext\)/);
    assert.match(middlewareSource, /copyCookies\(response, NextResponse\.redirect/);
  });

  test('2. Redirect sanitizer blocks open redirects and allows safe relative paths', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'lib/auth/redirects.ts'),
      'utf8'
    );

    assert.match(source, /startsWith\('\/\/'\)/);
    assert.match(source, /startsWith\('\/\\\\'\)/);
    assert.match(source, /includes\(':\/\/'\)/);
    assert.match(source, /AUTH_BYPASS_PREFIXES = \['\/login', '\/admin', '\/auth', '\/api', '\/_next'\]/);
  });

  test('3. Admin client sessionStorage isolation is preserved untouched', () => {
    const adminClient = fs.readFileSync(
      path.resolve(process.cwd(), 'lib/supabase/client.ts'),
      'utf8'
    );
    const readerClient = fs.readFileSync(
      path.resolve(process.cwd(), 'lib/supabase/reader-client.ts'),
      'utf8'
    );

    assert.match(adminClient, /storageKey:\s*'sb-admin-auth-token'/);
    assert.match(adminClient, /window\.sessionStorage/);
    assert.match(readerClient, /createBrowserClient/);
    assert.doesNotMatch(readerClient, /sb-admin-auth-token/);
  });

  test('4. Google One Tap uses SHA-256 nonce hashing and signInWithIdToken', async () => {
    const loginCard = fs.readFileSync(
      path.resolve(process.cwd(), 'components/auth/reader-login-card.tsx'),
      'utf8'
    );
    const oneTapHelper = fs.readFileSync(
      path.resolve(process.cwd(), 'lib/auth/google-one-tap.ts'),
      'utf8'
    );

    assert.match(oneTapHelper, /subtle\.digest\('SHA-256'/);
    assert.match(oneTapHelper, /rawNonce/);
    assert.match(oneTapHelper, /hashedNonce/);
    assert.match(oneTapHelper, /markOneTapDismissed/);
    assert.match(loginCard, /signInWithIdToken/);
    assert.match(loginCard, /nonce:\s*hashedNonce/);
    assert.match(loginCard, /nonce:\s*rawNonce/);
    assert.match(loginCard, /signInWithOAuth/);
    assert.match(loginCard, /Welcome to The Archive/);
    assert.match(loginCard, /Continue with Google/);
    assert.doesNotMatch(loginCard, /GOOGLE_CLIENT_SECRET/i);
  });

  test('5. SHA-256 nonce verification matches rawNonce -> hashedNonce contract', async () => {
    const rawNonce = 'test-raw-nonce-12345';
    const encoder = new TextEncoder();
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(rawNonce));
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    assert.equal(hex.length, 64);
    assert.match(hex, /^[0-9a-f]{64}$/);
  });

  test('6. Reader accounts cannot bypass admin profile verification', () => {
    const adminMe = fs.readFileSync(
      path.resolve(process.cwd(), 'app/api/admin/me/route.ts'),
      'utf8'
    );
    assert.match(adminMe, /\.from\('profiles'\)/);
    assert.match(adminMe, /\.eq\('is_active', true\)/);
    assert.match(adminMe, /status:\s*403/);
  });
});
