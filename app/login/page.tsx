import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Shield } from 'lucide-react';
import { ReaderLoginCard } from '@/components/auth/reader-login-card';

export const metadata: Metadata = {
  title: 'Sign In',
  description: 'Sign in to access The Archive digital magazine collection.',
};

export default function ReaderLoginPage() {
  return (
    <div className="min-h-screen bg-[#EAE3D7] paper-texture flex flex-col justify-between p-6">
      {/* Top Bar */}
      <div className="max-w-7xl mx-auto w-full flex items-center justify-between gap-4">
        <span className="text-xs sm:text-sm font-mono font-bold text-[#55524D] uppercase tracking-wider">
          THE ARCHIVE &bull; READER ACCESS
        </span>
        <Link
          href="/admin/login"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#2E2B26] hover:text-[#1B44B8] transition-colors"
        >
          <Shield className="w-4 h-4 text-[#C24A26]" />
          <span>Editorial Desk</span>
        </Link>
      </div>

      {/* Main Login Card */}
      <main className="max-w-md w-full mx-auto my-10">
        <Suspense
          fallback={
            <div className="cutout-card shadow-[8px_8px_0px_#1A1A1A] border-2 border-[#1A1A1A] p-10 text-center text-sm font-mono uppercase tracking-wider text-[#706B62]">
              Loading sign-in portal...
            </div>
          }
        >
          <ReaderLoginCard />
        </Suspense>
      </main>

      {/* Footer */}
      <footer className="text-center text-xs sm:text-sm font-mono text-[#55524D]">
        THE RKIVE &bull; College Digital Magazine Archive
      </footer>
    </div>
  );
}
