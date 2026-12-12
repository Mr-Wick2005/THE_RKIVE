'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, Loader2, Shield } from 'lucide-react';
import { createReaderClient } from '@/lib/supabase/reader-client';
import { sanitizeRedirectPath } from '@/lib/auth/redirects';
import {
  generateNoncePair,
  isOneTapDismissed,
  markOneTapDismissed,
} from '@/lib/auth/google-one-tap';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
}

interface GooglePromptMomentNotification {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
  getNotDisplayedReason?: () => string;
  getSkippedReason?: () => string;
  getDismissedReason?: () => string;
}

interface GoogleIdentityAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    nonce?: string;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    use_fedcm_for_prompt?: boolean;
  }) => void;
  prompt: (momentListener?: (notification: GooglePromptMomentNotification) => void) => void;
  cancel: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdentityAccountsId;
      };
    };
  }
}

const GSI_SCRIPT_ID = 'google-identity-services-script';
const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

function mapReaderAuthError(errorCode: string | null, errorDescription: string | null): string | null {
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

function loadGoogleIdentityScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      resolve();
      return;
    }
    if (window.google?.accounts?.id) {
      resolve();
      return;
    }

    const existing = document.getElementById(GSI_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Identity Services')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.id = GSI_SCRIPT_ID;
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => reject(new Error('Failed to load Google Identity Services'));
    document.head.appendChild(script);
  });
}

export function ReaderLoginCard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = useMemo(
    () => sanitizeRedirectPath(searchParams.get('next'), '/'),
    [searchParams]
  );
  const errorQuery = searchParams.get('error');
  const errorDescriptionQuery = searchParams.get('error_description');

  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isEmailLoading, setIsEmailLoading] = useState(false);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(
    mapReaderAuthError(errorQuery, errorDescriptionQuery)
  );
  const [oneTapStatus, setOneTapStatus] = useState<'idle' | 'active' | 'unavailable'>('idle');

  const oneTapInitializedRef = useRef(false);
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  useEffect(() => {
    const mapped = mapReaderAuthError(errorQuery, errorDescriptionQuery);
    if (mapped) {
      setErrorMessage(mapped);
      setIsGoogleLoading(false);
    }
  }, [errorQuery, errorDescriptionQuery]);

  const navigateAfterLogin = useCallback(() => {
    router.replace(nextPath);
    router.refresh();
  }, [nextPath, router]);

  // Verify whether an existing reader session is already active
  useEffect(() => {
    let isMounted = true;
    const checkSession = async () => {
      try {
        const supabase = createReaderClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!isMounted) return;
        if (session?.user) {
          navigateAfterLogin();
          return;
        }
      } catch (err) {
        console.error('[ReaderAuth] Session check error:', err);
      } finally {
        if (isMounted) {
          setIsCheckingSession(false);
        }
      }
    };

    checkSession();
    return () => {
      isMounted = false;
    };
  }, [navigateAfterLogin]);

  // Initialize Google One Tap (with SHA-256 hashed nonce for Google, raw nonce for Supabase)
  useEffect(() => {
    if (isCheckingSession || oneTapInitializedRef.current) return;
    if (!googleClientId || isOneTapDismissed()) {
      setOneTapStatus('unavailable');
      return;
    }

    let isCancelled = false;
    oneTapInitializedRef.current = true;

    const initOneTap = async () => {
      try {
        const [{ rawNonce, hashedNonce }] = await Promise.all([
          generateNoncePair(),
          loadGoogleIdentityScript(),
        ]);

        if (isCancelled || !window.google?.accounts?.id) return;

        const supabase = createReaderClient();

        window.google.accounts.id.initialize({
          client_id: googleClientId,
          nonce: hashedNonce,
          auto_select: false,
          cancel_on_tap_outside: true,
          use_fedcm_for_prompt: true,
          callback: async (response: GoogleCredentialResponse) => {
            if (!response?.credential) {
              setErrorMessage('Google sign-in did not return a credential. Please use the button below.');
              setOneTapStatus('unavailable');
              return;
            }

            setIsGoogleLoading(true);
            setErrorMessage(null);

            try {
              const { data, error } = await supabase.auth.signInWithIdToken({
                provider: 'google',
                token: response.credential,
                nonce: rawNonce,
              });

              if (error || !data?.session) {
                throw error || new Error('Could not establish a session with Google.');
              }

              navigateAfterLogin();
            } catch (err: any) {
              console.error('[ReaderAuth] One Tap sign-in failed:', err);
              setErrorMessage(
                err?.message || 'Google One Tap sign-in failed. Please try "Continue with Google".'
              );
              setIsGoogleLoading(false);
              setOneTapStatus('unavailable');
            }
          },
        });

        setOneTapStatus('active');

        window.google.accounts.id.prompt((notification) => {
          if (isCancelled) return;
          if (notification.isDismissedMoment?.()) {
            markOneTapDismissed();
            setOneTapStatus('unavailable');
          } else if (notification.isNotDisplayed?.() || notification.isSkippedMoment?.()) {
            setOneTapStatus('unavailable');
          }
        });
      } catch (err) {
        console.warn('[ReaderAuth] Google One Tap unavailable:', err);
        if (!isCancelled) {
          setOneTapStatus('unavailable');
        }
      }
    };

    initOneTap();

    return () => {
      isCancelled = true;
      try {
        window.google?.accounts?.id?.cancel();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [googleClientId, isCheckingSession, navigateAfterLogin]);

  const handleGoogleOAuthSignIn = async (selectAccount = false) => {
    setIsGoogleLoading(true);
    setErrorMessage(null);

    try {
      const supabase = createReaderClient();
      const callbackUrl = new URL('/auth/callback', window.location.origin);
      callbackUrl.searchParams.set('next', nextPath);

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callbackUrl.toString(),
          queryParams: selectAccount ? { prompt: 'select_account' } : undefined,
        },
      });

      if (error) {
        setErrorMessage(error.message || 'Unable to start Google sign-in.');
        setIsGoogleLoading(false);
      }
    } catch (err: any) {
      console.error('[ReaderAuth] Google OAuth error:', err);
      setErrorMessage(err?.message || 'An unexpected error occurred during Google sign-in.');
      setIsGoogleLoading(false);
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsEmailLoading(true);
    setErrorMessage(null);

    try {
      const supabase = createReaderClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error || !data.session) {
        setErrorMessage(error?.message || 'Invalid email or password.');
        setIsEmailLoading(false);
        return;
      }

      navigateAfterLogin();
    } catch (err: any) {
      console.error('[ReaderAuth] Email sign-in error:', err);
      setErrorMessage(err?.message || 'An unexpected error occurred during sign-in.');
      setIsEmailLoading(false);
    }
  };

  if (isCheckingSession) {
    return (
      <div className="cutout-card shadow-[8px_8px_0px_#1A1A1A] border-2 border-[#1A1A1A] p-10 text-center space-y-4">
        <Loader2 className="w-7 h-7 animate-spin mx-auto text-[#1B44B8]" />
        <p className="text-sm font-mono uppercase tracking-wider text-[#706B62]">
          Checking your session...
        </p>
      </div>
    );
  }

  const isAnyLoading = isGoogleLoading || isEmailLoading;

  return (
    <div className="cutout-card cutout-card-tape shadow-[8px_8px_0px_#1A1A1A] border-2 border-[#1A1A1A] p-8 sm:p-10 space-y-6">
      {/* Masthead Logo & Welcome */}
      <div className="text-center space-y-3">
        <div className="relative h-14 sm:h-16 w-48 sm:w-56 mx-auto">
          <Image
            src="/images/the-rkive-logo.png"
            alt="THE RKIVE — The Archive"
            fill
            priority
            sizes="(max-width: 640px) 192px, 224px"
            className="object-contain"
          />
        </div>
        <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-[#1A1A1A]">
          Welcome to The Archive
        </h1>
        <p className="text-sm text-[#706B62] leading-relaxed">
          Sign in to explore collegiate digital magazines, departmental journals, and curated capstone issues.
        </p>
      </div>

      {/* Error Message */}
      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 bg-rose-50 border-2 border-rose-800 text-rose-900 text-sm flex items-start gap-2.5"
        >
          <AlertCircle className="w-5 h-5 text-rose-800 flex-shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Primary Google Action */}
      <div className="space-y-2.5">
        <Button
          type="button"
          variant="primary"
          onClick={() => handleGoogleOAuthSignIn(false)}
          isLoading={isGoogleLoading}
          disabled={isAnyLoading}
          className="w-full border-2 border-[#1A1A1A] bg-[#1A1A1A] hover:bg-[#1B44B8] hover:border-[#1B44B8] text-[#FAF7F2] shadow-[3px_3px_0px_#1A1A1A] hover:shadow-[5px_5px_0px_#1B44B8] py-3.5"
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

        <button
          type="button"
          onClick={() => handleGoogleOAuthSignIn(true)}
          disabled={isAnyLoading}
          className="w-full text-center text-xs font-medium text-[#706B62] hover:text-[#1B44B8] underline underline-offset-4 transition-colors py-1 disabled:opacity-50"
        >
          Use another Google account
        </button>

        {oneTapStatus === 'active' && (
          <p className="text-[11px] font-mono text-center text-[#706B62]">
            Google One Tap prompt ready — or click the button above.
          </p>
        )}
      </div>

      {/* Alternative Email Sign-In */}
      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[#1A1A1A]/15" />
        <span className="mx-3 text-xs font-mono uppercase tracking-wider text-[#706B62]">
          or
        </span>
        <div className="flex-grow border-t border-[#1A1A1A]/15" />
      </div>

      {!showEmailForm ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => setShowEmailForm(true)}
          disabled={isAnyLoading}
          className="w-full border-2 border-[#1A1A1A] bg-[#FAF7F2] hover:bg-[#EAE3D7] text-[#1A1A1A] shadow-[3px_3px_0px_#1A1A1A] hover:shadow-[5px_5px_0px_#1B44B8] hover:border-[#1B44B8] py-2.5"
        >
          Sign in with Email &amp; Password
        </Button>
      ) : (
        <form onSubmit={handleEmailSignIn} className="space-y-4">
          <Input
            label="Email Address"
            type="email"
            required
            autoComplete="email"
            placeholder="reader@college.edu"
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
            variant="outline"
            isLoading={isEmailLoading}
            disabled={isAnyLoading}
            className="w-full border-2 border-[#1A1A1A] bg-[#FAF7F2] hover:bg-[#EAE3D7] text-[#1A1A1A] shadow-[3px_3px_0px_#1A1A1A] hover:shadow-[5px_5px_0px_#1B44B8] hover:border-[#1B44B8] py-2.5"
          >
            Sign In
          </Button>
        </form>
      )}

      {/* Footer link to Admin Editorial Desk */}
      <div className="pt-4 border-t border-[#1A1A1A]/15 flex items-center justify-between gap-3 text-xs text-[#706B62]">
        <span className="inline-flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-[#C24A26]" />
          Editor or Administrator?
        </span>
        <Link
          href="/admin/login"
          className="font-semibold text-[#1A1A1A] hover:text-[#1B44B8] underline underline-offset-2 whitespace-nowrap"
        >
          Editorial Desk Login &rarr;
        </Link>
      </div>
    </div>
  );
}
