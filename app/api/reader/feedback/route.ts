import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const {
      magazineId,
      rating,
      likedNotes,
      suggestions,
      comment,
      submissionKey,
      readingSessionKey,
    } = body as {
      magazineId?: string;
      rating?: number | null;
      likedNotes?: string | null;
      suggestions?: string | null;
      comment?: string | null;
      submissionKey?: string;
      readingSessionKey?: string | null;
    };

    if (!magazineId || !UUID_REGEX.test(magazineId)) {
      return NextResponse.json({ error: 'Valid magazineId is required' }, { status: 400 });
    }

    if (!submissionKey || typeof submissionKey !== 'string' || submissionKey.length < 8 || submissionKey.length > 128) {
      return NextResponse.json({ error: 'Valid submissionKey is required' }, { status: 400 });
    }

    const parsedRating =
      rating === null || rating === undefined
        ? null
        : Math.floor(Number(rating));
    if (parsedRating !== null && (!Number.isFinite(parsedRating) || parsedRating < 1 || parsedRating > 5)) {
      return NextResponse.json({ error: 'Rating must be between 1 and 5' }, { status: 400 });
    }

    const trimmedLiked = typeof likedNotes === 'string' ? likedNotes.trim() : '';
    const trimmedSuggestions = typeof suggestions === 'string' ? suggestions.trim() : '';
    const trimmedComment = typeof comment === 'string' ? comment.trim() : '';

    if (trimmedLiked.length > 1000) {
      return NextResponse.json({ error: '"What you liked" must be 1000 characters or fewer' }, { status: 400 });
    }
    if (trimmedSuggestions.length > 1000) {
      return NextResponse.json({ error: 'Suggestions must be 1000 characters or fewer' }, { status: 400 });
    }
    if (trimmedComment.length > 2000) {
      return NextResponse.json({ error: 'Comments must be 2000 characters or fewer' }, { status: 400 });
    }

    if (
      parsedRating === null &&
      trimmedLiked.length === 0 &&
      trimmedSuggestions.length === 0 &&
      trimmedComment.length === 0
    ) {
      return NextResponse.json(
        { error: 'Please share a rating or at least one response.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();

    // Prevent accidental duplicate submissions using (user_id, magazine_id, submission_key)
    const { data: existing } = await (supabaseAdmin.from('magazine_feedback') as any)
      .select('id, created_at')
      .eq('user_id', user.id)
      .eq('magazine_id', magazineId)
      .eq('submission_key', submissionKey)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({
        success: true,
        duplicate: true,
        feedbackId: existing.id,
        createdAt: existing.created_at,
      });
    }

    const safeSessionKey =
      typeof readingSessionKey === 'string' && readingSessionKey.length >= 8 && readingSessionKey.length <= 128
        ? readingSessionKey
        : null;

    const { data: inserted, error: insertError } = await (supabaseAdmin.from('magazine_feedback') as any)
      .insert({
        user_id: user.id,
        magazine_id: magazineId,
        rating: parsedRating,
        liked_notes: trimmedLiked.length > 0 ? trimmedLiked : null,
        suggestions: trimmedSuggestions.length > 0 ? trimmedSuggestions : null,
        comment: trimmedComment.length > 0 ? trimmedComment : null,
        reading_session_key: safeSessionKey,
        submission_key: submissionKey,
      })
      .select('id, created_at')
      .single();

    if (insertError) {
      console.error('[ReaderFeedback] Insert error:', insertError.message);
      return NextResponse.json({ error: 'Unable to save feedback right now.' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      duplicate: false,
      feedbackId: inserted.id,
      createdAt: inserted.created_at,
    });
  } catch (err) {
    console.error('[ReaderFeedback] Unexpected error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
