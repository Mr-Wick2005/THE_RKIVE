import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { Database } from '@/types/database.types';
import { isReaderProtectedPath, sanitizeRedirectPath } from '@/lib/auth/redirects';

function copyCookies(source: NextResponse, target: NextResponse) {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
  return target;
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Graceful fallback if credentials are not configured yet
  if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes('placeholder-project')) {
    return response;
  }

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      get(name: string) {
        return request.cookies.get(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        request.cookies.set({
          name,
          value,
          ...options,
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        response.cookies.set({
          name,
          value,
          ...options,
        });
      },
      remove(name: string, options: CookieOptions) {
        request.cookies.set({
          name,
          value: '',
          ...options,
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        response.cookies.set({
          name,
          value: '',
          ...options,
        });
      },
    },
  });

  const { pathname, search } = request.nextUrl;

  // Refresh and verify session only for reader-gated routes and /login
  // to avoid unnecessary network calls on API webhooks or admin routes.
  const needsSessionCheck = isReaderProtectedPath(pathname) || pathname === '/login';
  if (!needsSessionCheck) {
    return response;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (pathname === '/login') {
    if (user) {
      const nextParam = sanitizeRedirectPath(request.nextUrl.searchParams.get('next'), '/');
      const redirectUrl = new URL(nextParam, request.url);
      return copyCookies(response, NextResponse.redirect(redirectUrl));
    }
    return response;
  }

  if (!user && isReaderProtectedPath(pathname)) {
    const requestedPath = `${pathname}${search}`;
    const safeNext = sanitizeRedirectPath(requestedPath, '/');
    const loginUrl = new URL('/login', request.url);
    if (safeNext && safeNext !== '/') {
      loginUrl.searchParams.set('next', safeNext);
    }
    return copyCookies(response, NextResponse.redirect(loginUrl));
  }

  return response;
}
