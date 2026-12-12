import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DURATION_SECONDS = 86400; // 24 hours cap per single reading visit
const MAX_PAGES_ARRAY = 5000;

export async function POST(request: Request) {
  try {
    // Only record reading activity for authenticated readers
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ recorded: false, reason: 'unauthenticated' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const {
      magazineId,
      clientSessionKey,
      pagesVisited,
      lastPageReached,
      totalPages,
      durationSeconds,
      ended,
    } = body as {
      magazineId?: string;
      clientSessionKey?: string;
      pagesVisited?: unknown;
      lastPageReached?: number;
      totalPages?: number;
      durationSeconds?: number;
      ended?: boolean;
    };

    if (!magazineId || !UUID_REGEX.test(magazineId)) {
      return NextResponse.json({ error: 'Valid magazineId is required' }, { status: 400 });
    }
    if (!clientSessionKey || typeof clientSessionKey !== 'string' || clientSessionKey.length < 8 || clientSessionKey.length > 128) {
      return NextResponse.json({ error: 'Valid clientSessionKey is required' }, { status: 400 });
    }

    const safeTotalPages = Math.max(1, Math.min(10000, Math.floor(Number(totalPages) || 1)));
    const safeLastPage = Math.max(1, Math.min(safeTotalPages, Math.floor(Number(lastPageReached) || 1)));
    const safeDuration = Math.max(0, Math.min(MAX_DURATION_SECONDS, Math.floor(Number(durationSeconds) || 0)));

    const incomingPages = Array.isArray(pagesVisited)
      ? pagesVisited
          .map((p) => Math.floor(Number(p)))
          .filter((p) => Number.isFinite(p) && p >= 1 && p <= safeTotalPages)
      : [safeLastPage];

    const supabaseAdmin = createAdminClient();
    const nowIso = new Date().toISOString();

    // Check for existing session with this (user_id, magazine_id, client_session_key)
    const { data: existing, error: fetchError } = await (supabaseAdmin.from('reader_sessions') as any)
      .select('id, pages_visited, last_page_reached, duration_seconds, is_completed')
      .eq('user_id', user.id)
      .eq('magazine_id', magazineId)
      .eq('client_session_key', clientSessionKey)
      .maybeSingle();

    if (fetchError) {
      console.warn('[ReaderActivity] Lookup error:', fetchError.message);
      return NextResponse.json({ recorded: false, error: 'Activity tracking unavailable' }, { status: 503 });
    }

    if (existing) {
      const mergedPagesSet = new Set<number>([...(existing.pages_visited || []), ...incomingPages]);
      const mergedPages = Array.from(mergedPagesSet)
        .sort((a, b) => a - b)
        .slice(0, MAX_PAGES_ARRAY);
      const nextLastPage = Math.max(existing.last_page_reached || 1, safeLastPage);
      const nextDuration = Math.max(existing.duration_seconds || 0, safeDuration);
      const nextCompleted = Boolean(existing.is_completed) || nextLastPage >= safeTotalPages;

      const updatePayload: Record<string, unknown> = {
        pages_visited: mergedPages,
        last_page_reached: nextLastPage,
        total_pages: safeTotalPages,
        duration_seconds: nextDuration,
        is_completed: nextCompleted,
        last_heartbeat_at: nowIso,
      };
      if (ended) {
        updatePayload.ended_at = nowIso;
      }

      const { error: updateError } = await (supabaseAdmin.from('reader_sessions') as any)
        .update(updatePayload)
        .eq('id', existing.id)
        .eq('user_id', user.id);

      if (updateError) {
        console.warn('[ReaderActivity] Update error:', updateError.message);
        return NextResponse.json({ recorded: false, error: 'Failed to update reading session' }, { status: 500 });
      }

      return NextResponse.json({ recorded: true, sessionId: existing.id, isCompleted: nextCompleted });
    }

    const uniquePages = Array.from(new Set(incomingPages))
      .sort((a, b) => a - b)
      .slice(0, MAX_PAGES_ARRAY);
    const isCompleted = safeLastPage >= safeTotalPages;

    const { data: inserted, error: insertError } = await (supabaseAdmin.from('reader_sessions') as any)
      .upsert(
        {
          user_id: user.id,
          magazine_id: magazineId,
          client_session_key: clientSessionKey,
          started_at: nowIso,
          ended_at: ended ? nowIso : null,
          last_heartbeat_at: nowIso,
          pages_visited: uniquePages.length > 0 ? uniquePages : [safeLastPage],
          last_page_reached: safeLastPage,
          total_pages: safeTotalPages,
          duration_seconds: safeDuration,
          is_completed: isCompleted,
        },
        { onConflict: 'user_id,magazine_id,client_session_key', ignoreDuplicates: true }
      )
      .select('id')
      .maybeSingle();

    if (insertError) {
      console.warn('[ReaderActivity] Insert error:', insertError.message);
      return NextResponse.json({ recorded: false, error: 'Failed to create reading session' }, { status: 500 });
    }

    return NextResponse.json({
      recorded: true,
      sessionId: inserted?.id || null,
      isCompleted,
    });
  } catch (err) {
    console.error('[ReaderActivity] Unexpected error:', err);
    return NextResponse.json({ recorded: false, error: 'Internal server error' }, { status: 500 });
  }
}
