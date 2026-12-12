'use client';

import React, { useState, useRef } from 'react';
import { X, Star, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmailSubscriptionToggle } from '@/components/reader/email-subscription-toggle';

interface ReaderFeedbackModalProps {
  magazineId: string;
  magazineTitle: string;
  isOpen: boolean;
  onClose: () => void;
  readingSessionKey?: string;
  onSubmitted?: () => void;
}

function createSubmissionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fb-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function ReaderFeedbackModal({
  magazineId,
  magazineTitle,
  isOpen,
  onClose,
  readingSessionKey,
  onSubmitted,
}: ReaderFeedbackModalProps) {
  const [rating, setRating] = useState<number | null>(null);
  const [hoveredRating, setHoveredRating] = useState<number | null>(null);
  const [likedNotes, setLikedNotes] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  // Stable key per intentional submission so accidental double-clicks deduplicate
  const submissionKeyRef = useRef<string>(readingSessionKey || createSubmissionKey());

  if (!isOpen) return null;

  const handleClose = () => {
    setErrorMessage(null);
    if (submitted) {
      setSubmitted(false);
      setRating(null);
      setLikedNotes('');
      setSuggestions('');
      setComment('');
      submissionKeyRef.current = createSubmissionKey();
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (
      rating === null &&
      likedNotes.trim().length === 0 &&
      suggestions.trim().length === 0 &&
      comment.trim().length === 0
    ) {
      setErrorMessage('Please select a star rating or share a quick response.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/reader/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          magazineId,
          rating,
          likedNotes: likedNotes.trim() || null,
          suggestions: suggestions.trim() || null,
          comment: comment.trim() || null,
          submissionKey: submissionKeyRef.current,
          readingSessionKey: readingSessionKey || null,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || 'Could not submit feedback. Please try again.');
        setIsSubmitting(false);
        return;
      }

      setSubmitted(true);
      submissionKeyRef.current = createSubmissionKey();
      onSubmitted?.();
    } catch {
      setErrorMessage('Network error. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayRating = hoveredRating ?? rating ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-feedback-title"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md bg-[#FAF7F2] border-2 border-[#1A1A1A] shadow-[8px_8px_0px_#1A1A1A] p-6 space-y-5 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="reader-feedback-title"
              className="font-serif text-xl font-bold text-[#1A1A1A]"
            >
              Share Feedback
            </h2>
            <p className="text-xs font-mono text-[#706B62] mt-1 truncate max-w-[300px]">
              {magazineTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close feedback modal"
            className="p-1.5 text-[#55524D] hover:text-[#1A1A1A] hover:bg-black/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="py-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
            <p className="font-serif text-lg font-semibold text-[#1A1A1A]">
              Thank you for your feedback
            </p>
            <p className="text-sm text-[#706B62]">
              Your response has been shared with the editorial desk.
            </p>
            <div className="pt-2">
              <Button
                type="button"
                variant="primary"
                onClick={handleClose}
                className="bg-[#1A1A1A] hover:bg-[#1B44B8] text-white"
              >
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="p-3 bg-rose-50 border border-rose-700 text-rose-900 text-xs flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[#55524D] mb-2">
                Overall Rating (1–5)
              </label>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    onMouseEnter={() => setHoveredRating(value)}
                    onMouseLeave={() => setHoveredRating(null)}
                    aria-label={`Rate ${value} out of 5`}
                    className="p-1 transition-transform hover:scale-110"
                  >
                    <Star
                      className={`w-6 h-6 ${
                        value <= displayRating
                          ? 'fill-[#B58A55] text-[#B58A55]'
                          : 'text-[#C8C2B8]'
                      }`}
                    />
                  </button>
                ))}
                {rating !== null && (
                  <button
                    type="button"
                    onClick={() => setRating(null)}
                    className="ml-2 text-xs text-[#706B62] hover:text-[#1A1A1A] underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="reader-feedback-liked"
                className="block text-xs font-mono uppercase tracking-wider text-[#55524D] mb-1.5"
              >
                What did you like about this edition?
              </label>
              <textarea
                id="reader-feedback-liked"
                rows={2}
                maxLength={1000}
                value={likedNotes}
                onChange={(e) => setLikedNotes(e.target.value)}
                placeholder="Favorite articles, layout, photography..."
                disabled={isSubmitting}
                className="w-full px-3 py-2 bg-white border border-[#1A1A1A]/30 text-sm text-[#1A1A1A] placeholder:text-[#9A948A] focus:outline-none focus:border-[#1B44B8] resize-none"
              />
            </div>

            <div>
              <label
                htmlFor="reader-feedback-suggestions"
                className="block text-xs font-mono uppercase tracking-wider text-[#55524D] mb-1.5"
              >
                Any suggestions for improvement?
              </label>
              <textarea
                id="reader-feedback-suggestions"
                rows={2}
                maxLength={1000}
                value={suggestions}
                onChange={(e) => setSuggestions(e.target.value)}
                placeholder="Topics to cover, pacing, readability..."
                disabled={isSubmitting}
                className="w-full px-3 py-2 bg-white border border-[#1A1A1A]/30 text-sm text-[#1A1A1A] placeholder:text-[#9A948A] focus:outline-none focus:border-[#1B44B8] resize-none"
              />
            </div>

            <div>
              <label
                htmlFor="reader-feedback-comment"
                className="block text-xs font-mono uppercase tracking-wider text-[#55524D] mb-1.5"
              >
                Additional Comments (optional)
              </label>
              <textarea
                id="reader-feedback-comment"
                rows={2}
                maxLength={2000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Anything else you'd like to share?"
                disabled={isSubmitting}
                className="w-full px-3 py-2 bg-white border border-[#1A1A1A]/30 text-sm text-[#1A1A1A] placeholder:text-[#9A948A] focus:outline-none focus:border-[#1B44B8] resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                disabled={isSubmitting}
                className="bg-[#1A1A1A] hover:bg-[#1B44B8] text-white"
              >
                Submit Feedback
              </Button>
            </div>
          </form>
        )}

        <EmailSubscriptionToggle source="reader_feedback_modal" />
      </div>
    </div>
  );
}
