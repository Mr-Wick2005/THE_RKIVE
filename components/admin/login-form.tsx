'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAdminAuth } from '@/components/admin/admin-auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AlertCircle } from 'lucide-react';

function mapAuthError(errorCode: string | null, errorDescription: string | null): string | null {
  if (errorCode === 'unauthorized_profile') {
    return 'Your account does not have an active administrative profile.';
  }
  if (errorCode === 'forbidden_super_admin_required') {
    return 'Access restricted: College Super Administrator privileges required.';
  }
  if (errorCode === 'auth_callback_failed') {
    return 'Google sign-in could not be completed. Please try again.';
  }
  if (errorDescription) {
    return errorDescription;
  }
  if (errorCode) {
    return 'Authentication failed. Please try again.';
  }
  return null;
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const errorQuery = searchParams.get('error');
  const errorDescriptionQuery = searchParams.get('error_description');
  const codeQuery = searchParams.get('code');
  const { profile, isLoading: isAuthLoading } = useAdminAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    mapAuthError(errorQuery, errorDescriptionQuery)
  );
  const handledCodeRef = useRef<string | null>(null);

  useEffect(() => {
    const mapped = mapAuthError(errorQuery, errorDescriptionQuery);
    if (mapped) {
      setErrorMessage(mapped);
      setIsGoogleLoading(false);
    }
  }, [errorQuery, errorDescriptionQuery]);

  // Handle OAuth PKCE callback on the existing browser Supabase client (sessionStorage)
  useEffect(() => {
    if (!codeQuery || handledCodeRef.current === codeQuery) return;
    handledCodeRef.current = codeQuery;

    let isMounted = true;
    const exchangeCode = async () => {
      setIsGoogleLoading(true);
      setErrorMessage(null);

      try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.exchangeCodeForSession(codeQuery);

        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', '/admin/login');
        }

        if (!isMounted) return;

        if (error || !data.session) {
          setErrorMessage(error?.message || 'Google sign-in could not be completed.');
          setIsGoogleLoading(false);
        }
      } catch (err: any) {
        if (!isMounted) return;
        console.error('Google OAuth callback error:', err);
        setErrorMessage(err?.message || 'An unexpected error occurred during Google sign-in.');
        setIsGoogleLoading(false);
      }
    };

    exchangeCode();

    return () => {
      isMounted = false;
    };
  }, [codeQuery]);

  // Automatically redirect if already authenticated via the authoritative AdminAuthProvider
  useEffect(() => {
    if (isAuthLoading) return;
    if (profile?.is_active) {
      if (profile.role === 'SUPER_ADMIN') {
        router.replace('/admin/dashboard');
      } else {
        router.replace('/admin/magazines');
      }
    }
  }, [profile, isAuthLoading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const supabase = createClient();

      // 1. Authenticate with Supabase Auth
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (authError || !authData.user) {
        setErrorMessage(authError?.message || 'Invalid email or password.');
        setIsLoading(false);
        return;
      }

      // 2. Query the profile from public.profiles
      const { data: profile, error: profileError } = await (supabase.from('profiles') as any)
        .select('*')
        .eq('id', authData.user.id)
        .single();

      if (profileError || !profile) {
        await supabase.auth.signOut();
        setErrorMessage('Your account does not have an active administrative profile.');
        setIsLoading(false);
        return;
      }

      // 3. Verify account is active
      if (!profile.is_active) {
        setErrorMessage('Your administrative account has been deactivated. Please contact the College Super Admin.');
        await supabase.auth.signOut();
        setIsLoading(false);
        return;
      }

      // 4. Role-based Redirection
      if (profile.role === 'SUPER_ADMIN') {
        router.push('/admin/dashboard');
      } else {
        router.push('/admin/magazines');
      }

      router.refresh();
    } catch (err: any) {
      console.error('Login error:', err);
      setErrorMessage(err.message || 'An unexpected error occurred during authentication.');
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    setErrorMessage(null);

    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/admin/login`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
        },
      });

      if (error) {
        setErrorMessage(error.message || 'Unable to start Google sign-in.');
        setIsGoogleLoading(false);
      }
    } catch (err: any) {
      console.error('Google login error:', err);
      setErrorMessage(err?.message || 'An unexpected error occurred during Google sign-in.');
      setIsGoogleLoading(false);
    }
  };

  const isAnyLoading = isLoading || isGoogleLoading;

  return (
    <div className="cutout-card cutout-card-tape shadow-[8px_8px_0px_#1A1A1A] border-2 border-[#1A1A1A] p-8 sm:p-10 space-y-6">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="w-12 h-12 bg-[#1A1A1A] text-[#FAF7F2] border-2 border-[#1A1A1A] flex items-center justify-center mx-auto mb-3 font-serif text-xl font-bold shadow-[2px_2px_0px_#1A1A1A]">
          M
        </div>
        <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-[#1A1A1A]">
          Editorial Portal
        </h1>
        <p className="text-sm text-[#706B62] leading-relaxed">
          Sign in to access your administrative workspace. Super Admins and Department Admins are routed automatically.
        </p>
      </div>

      {/* Error Message */}
      {errorMessage && (
        <div className="p-3.5 bg-rose-50 border-2 border-rose-800 text-rose-900 text-sm flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 text-rose-800 flex-shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Academic Email"
          type="email"
          required
          autoComplete="email"
          placeholder="admin@college.edu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isAnyLoading}
        />

        <Input
          label="Password"
          type="password"
          required
          autoComplete="current-password"
          placeholder="••••••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={isAnyLoading}
        />

        <Button
          type="submit"
          variant="primary"
          className="w-full mt-3 bg-[#1A1A1A] hover:bg-[#1B44B8] border-2 border-[#1A1A1A] hover:border-[#1B44B8] shadow-[3px_3px_0px_#1A1A1A] hover:shadow-[5px_5px_0px_#1B44B8] text-white py-3"
          isLoading={isLoading}
          disabled={isAnyLoading}
        >
          Sign In to Editorial Desk
        </Button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[#1A1A1A]/15" />
        <span className="mx-3 text-xs font-mono uppercase tracking-wider text-[#706B62]">
          or
        </span>
        <div className="flex-grow border-t border-[#1A1A1A]/15" />
      </div>

      <Button
        type="button"
        variant="outline"
        onClick={handleGoogleSignIn}
        isLoading={isGoogleLoading}
        disabled={isAnyLoading}
        className="w-full border-2 border-[#1A1A1A] bg-[#FAF7F2] hover:bg-[#EAE3D7] text-[#1A1A1A] hover:text-[#1A1A1A] shadow-[3px_3px_0px_#1A1A1A] hover:shadow-[5px_5px_0px_#1B44B8] hover:border-[#1B44B8] py-3"
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>Continue with Google</span>
      </Button>

      <div className="pt-4 border-t border-[#1A1A1A]/15 space-y-2 text-xs text-[#706B62]">
        <div className="flex items-center justify-between">
          <span>First-time institutional setup?</span>
          <a
            href="/admin/setup"
            className="font-semibold text-[#1A1A1A] hover:text-[#1B44B8] underline"
          >
            Provision Super Admin &rarr;
          </a>
        </div>
        <p className="leading-relaxed text-[11px] opacity-80">
          Access is strictly restricted to assigned <strong>Super Admins</strong> and <strong>Department Admins</strong> governed by PostgreSQL Row Level Security.
        </p>
      </div>
    </div>
  );
}
