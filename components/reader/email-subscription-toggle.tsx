'use client';

import React, { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2 } from 'lucide-react';

interface EmailSubscriptionToggleProps {
  source?: string;
}

/**
 * Explicit opt-in control for magazine announcements & college notices.
 * Readers are NEVER automatically subscribed on sign-in.
 */
export function EmailSubscriptionToggle({ source = 'reader_modal' }: EmailSubscriptionToggleProps) {
  const [status, setStatus] = useState<'subscribed' | 'unsubscribed'>('unsubscribed');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [available, setAvailable] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/reader/subscription')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setStatus(data.status === 'subscribed' ? 'subscribed' : 'unsubscribed');
        setAvailable(data.available !== false);
      })
      .catch(() => {
        if (active) setAvailable(false);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (isLoading || !available) {
    return null;
  }

  const nextStatus = status === 'subscribed' ? 'unsubscribed' : 'subscribed';

  const handleToggle = async () => {
    setIsSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/reader/subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, source }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatus(data.status === 'subscribed' ? 'subscribed' : 'unsubscribed');
        setMessage(
          data.status === 'subscribed'
            ? 'Subscribed to magazine announcements.'
            : 'Unsubscribed from email notifications.'
        );
      } else {
        setMessage(data?.error || 'Could not update preference.');
      }
    } catch {
      setMessage('Network error. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="pt-3 border-t border-[#1A1A1A]/15 space-y-1.5">
      <button
        type="button"
        onClick={handleToggle}
        disabled={isSaving}
        className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-mono uppercase tracking-wider border transition-colors ${
          status === 'subscribed'
            ? 'border-emerald-700 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
            : 'border-[#1A1A1A]/30 bg-white text-[#2E2B26] hover:bg-[#EAE3D7]'
        } disabled:opacity-50`}
      >
        {isSaving ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : status === 'subscribed' ? (
          <Bell className="w-3.5 h-3.5" />
        ) : (
          <BellOff className="w-3.5 h-3.5" />
        )}
        <span>
          {status === 'subscribed'
            ? 'Email Notices: Subscribed (Unsubscribe)'
            : 'Notify Me of New Magazine Issues'}
        </span>
      </button>
      {message && (
        <p className="text-[11px] font-mono text-center text-[#706B62]">{message}</p>
      )}
    </div>
  );
}
