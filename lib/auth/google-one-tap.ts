const ONE_TAP_DISMISSED_KEY = 'the_archive_one_tap_dismissed_at';
const DISMISSAL_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface NoncePair {
  rawNonce: string;
  hashedNonce: string;
}

/**
 * Generates a cryptographically secure random raw nonce and its SHA-256 hex digest.
 * Google Identity Services receives the SHA-256 hashed nonce while Supabase's
 * signInWithIdToken receives the raw unhashed nonce for server-side verification.
 */
export async function generateNoncePair(byteLength = 32): Promise<NoncePair> {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  const rawNonce = btoa(String.fromCharCode(...Array.from(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const encoder = new TextEncoder();
  const encoded = encoder.encode(rawNonce);
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  const hashedNonce = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return { rawNonce, hashedNonce };
}

/**
 * Checks whether Google One Tap was dismissed recently in this browser session.
 */
export function isOneTapDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(ONE_TAP_DISMISSED_KEY);
    if (!raw) return false;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt)) return false;
    return Date.now() - dismissedAt < DISMISSAL_COOLDOWN_MS;
  } catch {
    return false;
  }
}

/**
 * Records that the user dismissed or skipped Google One Tap so we do not
 * repeatedly force the prompt on them.
 */
export function markOneTapDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ONE_TAP_DISMISSED_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

/**
 * Clears the One Tap dismissal flag (e.g. after explicit sign-out).
 */
export function clearOneTapDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ONE_TAP_DISMISSED_KEY);
  } catch {
    // Ignore storage quota/privacy errors
  }
}
