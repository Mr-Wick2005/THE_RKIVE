import { createClient } from '@/lib/supabase/server';
import { sanitizeRedirectPath } from '@/lib/auth/redirects';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const next = sanitizeRedirectPath(
    requestUrl.searchParams.get('next'),
    '/admin/dashboard'
  );
  const isReaderRedirect = !next.startsWith('/admin');

  if (code) {
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        throw error;
      }
    } catch (err) {
      console.error('Error exchanging auth code:', err);
      const failureUrl = new URL(
        isReaderRedirect ? '/login' : '/admin/login',
        requestUrl.origin
      );
      failureUrl.searchParams.set('error', 'auth_callback_failed');
      if (isReaderRedirect && next !== '/') {
        failureUrl.searchParams.set('next', next);
      }
      return NextResponse.redirect(failureUrl);
    }
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}
