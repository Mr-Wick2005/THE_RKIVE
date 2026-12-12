'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAdminAuth } from '@/components/admin/admin-auth-context';
import { AdminHeader } from '@/components/layout/admin-header';
import { ReaderManagementView } from '@/components/admin/readers/reader-management-view';

export default function AdminReadersPage() {
  const router = useRouter();
  const { profile, token, isLoading } = useAdminAuth();

  useEffect(() => {
    if (isLoading) return;
    if (!profile) {
      router.replace('/admin/login');
      return;
    }
    if (profile.role !== 'SUPER_ADMIN') {
      router.replace('/admin/dashboard');
    }
  }, [profile, isLoading, router]);

  if (isLoading || !profile || !token || profile.role !== 'SUPER_ADMIN') {
    return (
      <div className="min-h-screen bg-[#F8F6F1] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 rounded-sm bg-[#171717] text-[#F8F6F1] flex items-center justify-center mx-auto font-serif text-base font-semibold animate-pulse">
            M
          </div>
          <p className="text-xs font-mono uppercase tracking-wider text-[#55524D]">
            Verifying Super Admin Access...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F6F1] flex flex-col">
      <AdminHeader profile={profile} />
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-8">
        <ReaderManagementView token={token} />
      </main>
    </div>
  );
}
