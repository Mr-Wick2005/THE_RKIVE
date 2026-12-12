'use client';

import React from 'react';
import { MessageSquare, X, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface FeedbackInvitationProps {
  isOpen: boolean;
  reason: 'last_page' | 'exit' | null;
  onGiveFeedback: () => void;
  onDismiss: () => void;
  onConfirmExit?: () => void;
}

/**
 * Small, non-intrusive editorial invitation shown once per reading session
 * when a reader reaches the last page or explicitly clicks "Exit Reader".
 */
export function FeedbackInvitation({
  isOpen,
  reason,
  onGiveFeedback,
  onDismiss,
  onConfirmExit,
}: FeedbackInvitationProps) {
  if (!isOpen) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 right-4 left-4 sm:left-auto sm:right-6 sm:max-w-sm z-40 bg-[#FAF7F2] border-2 border-[#1A1A1A] shadow-[6px_6px_0px_#1A1A1A] p-4 space-y-3 animate-in slide-in-from-bottom-3 duration-200"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 shrink-0 bg-[#1A1A1A] text-[#FAF7F2] flex items-center justify-center">
            <MessageSquare className="w-4 h-4 text-[#B58A55]" />
          </div>
          <div>
            <p className="font-serif text-sm font-bold text-[#1A1A1A] leading-snug">
              Enjoyed reading this edition?
            </p>
            <p className="text-xs text-[#706B62] mt-0.5 leading-relaxed">
              We&apos;d love your feedback! It only takes a few seconds.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss feedback invitation"
          className="p-1 text-[#706B62] hover:text-[#1A1A1A] transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="primary"
          onClick={onGiveFeedback}
          className="flex-1 bg-[#1A1A1A] hover:bg-[#1B44B8] text-[#FAF7F2] text-xs py-2"
        >
          Give Feedback
        </Button>

        {reason === 'exit' && onConfirmExit ? (
          <Button
            type="button"
            variant="outline"
            onClick={onConfirmExit}
            className="text-xs py-2 inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Exit</span>
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={onDismiss}
            className="text-xs py-2"
          >
            Later
          </Button>
        )}
      </div>
    </div>
  );
}
