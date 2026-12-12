import { createClient } from '@/lib/supabase/server';
import { sanitizeRedirectPath } from '@/lib/auth/redirects';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const supabase = createClient();
    await supabase.auth.signOut();
  } catch (err) {
    console.error('Error signing out:', err);
  }

  const requestUrl = new URL(request.url);
  const next = sanitizeRedirectPath(requestUrl.searchParams.get('next'), '/admin/login');
  return NextResponse.redirect(new URL(next, requestUrl.origin), {
    status: 302,
  });
}
