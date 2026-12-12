const AUTH_BYPASS_PREFIXES = ['/login', '/admin', '/auth', '/api', '/_next'];

/**
 * Ensures a redirect target is a safe, same-origin relative path.
 * Blocks protocol-relative URLs (//evil.com), backslashes, and absolute URLs.
 */
export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback = '/'
): string {
  if (!candidate || typeof candidate !== 'string') {
    return fallback;
  }

  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/')) {
    return fallback;
  }
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  if (trimmed.includes('://')) {
    return fallback;
  }

  return trimmed;
}

/**
 * Determines whether a pathname is a reader route that requires authentication.
 * Admin, login, OAuth callback/signout, and API routes are intentionally bypassed.
 */
export function isReaderProtectedPath(pathname: string): boolean {
  if (!pathname || !pathname.startsWith('/')) {
    return false;
  }

  for (const prefix of AUTH_BYPASS_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return false;
    }
  }

  return (
    pathname === '/' ||
    pathname === '/magazines' ||
    pathname.startsWith('/magazines/') ||
    pathname === '/magazine' ||
    pathname.startsWith('/magazine/') ||
    pathname === '/reader' ||
    pathname.startsWith('/reader/') ||
    pathname === '/department' ||
    pathname.startsWith('/department/')
  );
}
