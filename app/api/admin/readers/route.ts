import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';
import type {
  FeedbackRecord,
  ReaderManagementResponse,
  ReaderManagementTab,
  ReadingActivityRecord,
  RegisteredReaderRecord,
  SubscriberRecord,
} from '@/types/reader-management';

export const dynamic = 'force-dynamic';

const AUTH_USERS_PAGE_SIZE = 200;
const MAX_AUTH_PAGES = 50; // Supports up to 10,000 registered readers safely

interface AuthUserSummary {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: string;
  createdAt: string;
  lastSignInAt: string | null;
}

function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    Boolean(err.message && /does not exist|schema cache/i.test(err.message))
  );
}

/**
 * Fully paginates through Supabase Auth users (auth.users) so existing
 * Google-authenticated users and older accounts are never truncated at page 1.
 */
async function listAllAuthUsers(supabaseAdmin: ReturnType<typeof createAdminClient>): Promise<AuthUserSummary[]> {
  const allUsers: AuthUserSummary[] = [];

  for (let page = 1; page <= MAX_AUTH_PAGES; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: AUTH_USERS_PAGE_SIZE,
    });

    if (error) {
      throw new Error(`Failed to list Supabase Auth users: ${error.message}`);
    }

    const batch = data?.users || [];
    for (const u of batch) {
      const meta = (u.user_metadata || {}) as Record<string, unknown>;
      const appMeta = (u.app_metadata || {}) as Record<string, unknown>;
      const fullName =
        (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
        (typeof meta.name === 'string' && meta.name.trim()) ||
        (u.email ? u.email.split('@')[0] : 'Reader');
      const avatarUrl =
        (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
        (typeof meta.picture === 'string' && meta.picture) ||
        null;
      const provider =
        (typeof appMeta.provider === 'string' && appMeta.provider) ||
        (Array.isArray(u.identities) && u.identities[0]?.provider) ||
        'email';

      allUsers.push({
        id: u.id,
        email: u.email || '',
        name: fullName,
        avatarUrl,
        provider: provider.toLowerCase(),
        createdAt: u.created_at,
        lastSignInAt: u.last_sign_in_at || null,
      });
    }

    if (batch.length < AUTH_USERS_PAGE_SIZE) {
      break;
    }
  }

  return allUsers;
}

function parseDateBoundary(value: string | null, endOfDay: boolean): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(`${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function inDateRange(isoDate: string | null, fromMs: number | null, toMs: number | null): boolean {
  if (fromMs === null && toMs === null) return true;
  if (!isoDate) return false;
  const ms = new Date(isoDate).getTime();
  if (!Number.isFinite(ms)) return false;
  if (fromMs !== null && ms < fromMs) return false;
  if (toMs !== null && ms > toMs) return false;
  return true;
}

function paginate<T>(items: T[], page: number, pageSize: number) {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.max(1, Math.min(totalPages, page));
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    pagination: {
      page: safePage,
      pageSize,
      totalItems,
      totalPages,
    },
  };
}

export async function GET(request: Request) {
  try {
    // Strict server-side Super Admin verification via Bearer JWT + active profiles table
    const authHeader = request.headers.get('Authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null;
    if (!token) {
      return NextResponse.json({ error: 'Missing authorization token' }, { status: 401 });
    }

    const profile = await getCurrentProfile(token);
    if (!profile || !profile.is_active) {
      return NextResponse.json({ error: 'Unauthorized profile' }, { status: 403 });
    }
    if (profile.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Super Admin privileges required' }, { status: 403 });
    }

    const url = new URL(request.url);
    const rawTab = url.searchParams.get('tab') || 'readers';
    const tab: ReaderManagementTab =
      rawTab === 'activity' || rawTab === 'feedback' || rawTab === 'subscribers'
        ? rawTab
        : 'readers';

    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const providerFilter = (url.searchParams.get('provider') || 'all').trim().toLowerCase();
    const subscriptionFilter = (url.searchParams.get('subscriptionStatus') || 'all').trim().toLowerCase();
    const magazineFilter = (url.searchParams.get('magazineId') || 'all').trim();
    const ratingFilter = url.searchParams.get('rating') || 'all';
    const fromMs = parseDateBoundary(url.searchParams.get('dateFrom'), false);
    const toMs = parseDateBoundary(url.searchParams.get('dateTo'), true);
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.max(5, Math.min(100, parseInt(url.searchParams.get('pageSize') || '20', 10) || 20));

    const supabaseAdmin = createAdminClient();
    const warnings: string[] = [];

    const [authUsers, magazinesRes, sessionsRes, feedbackRes, subscriptionsRes] = await Promise.all([
      listAllAuthUsers(supabaseAdmin),
      (supabaseAdmin.from('magazines') as any).select('id, title, slug').order('title', { ascending: true }),
      (supabaseAdmin.from('reader_sessions') as any)
        .select('id, user_id, magazine_id, started_at, ended_at, pages_visited, last_page_reached, total_pages, duration_seconds, is_completed')
        .order('started_at', { ascending: false }),
      (supabaseAdmin.from('magazine_feedback') as any)
        .select('id, user_id, magazine_id, rating, liked_notes, suggestions, comment, created_at')
        .order('created_at', { ascending: false }),
      (supabaseAdmin.from('email_subscriptions') as any)
        .select('id, user_id, email, status, subscribed_at, unsubscribed_at, source, updated_at')
        .order('updated_at', { ascending: false }),
    ]);

    const userMap = new Map<string, AuthUserSummary>();
    for (const u of authUsers) {
      userMap.set(u.id, u);
    }

    const magazineList: { id: string; title: string; slug: string | null }[] = magazinesRes?.data || [];
    const magazineMap = new Map<string, { id: string; title: string; slug: string | null }>();
    for (const m of magazineList) {
      magazineMap.set(m.id, m);
    }

    const sessions = isMissingRelationError(sessionsRes?.error) ? [] : (sessionsRes?.data || []);
    if (isMissingRelationError(sessionsRes?.error)) {
      warnings.push('reader_sessions table is not yet created. Apply the reader management migration to enable reading analytics.');
    }

    const feedbackRows = isMissingRelationError(feedbackRes?.error) ? [] : (feedbackRes?.data || []);
    if (isMissingRelationError(feedbackRes?.error)) {
      warnings.push('magazine_feedback table is not yet created. Apply the reader management migration to enable feedback records.');
    }

    const subscriptionRows = isMissingRelationError(subscriptionsRes?.error) ? [] : (subscriptionsRes?.data || []);
    if (isMissingRelationError(subscriptionsRes?.error)) {
      warnings.push('email_subscriptions table is not yet created. Apply the reader management migration to enable subscriber tracking.');
    }

    // Build quick lookup maps
    const subscriptionByUser = new Map<string, any>();
    let totalEmailSubscribers = 0;
    let totalUnsubscribed = 0;
    for (const sub of subscriptionRows) {
      subscriptionByUser.set(sub.user_id, sub);
      if (sub.status === 'subscribed') totalEmailSubscribers++;
      else totalUnsubscribed++;
    }

    const sessionCountByUser = new Map<string, number>();
    const active7dSet = new Set<string>();
    const active30dSet = new Set<string>();
    const now = Date.now();
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
    let totalMagazineReads = 0;

    for (const s of sessions) {
      sessionCountByUser.set(s.user_id, (sessionCountByUser.get(s.user_id) || 0) + 1);
      if (s.is_completed || (Array.isArray(s.pages_visited) && s.pages_visited.length > 0)) {
        totalMagazineReads++;
      }
      const startedMs = new Date(s.started_at).getTime();
      if (startedMs >= sevenDaysAgo) active7dSet.add(s.user_id);
      if (startedMs >= thirtyDaysAgo) active30dSet.add(s.user_id);
    }

    // Also include users whose last_sign_in_at falls in the 7d / 30d window
    for (const u of authUsers) {
      if (!u.lastSignInAt) continue;
      const signInMs = new Date(u.lastSignInAt).getTime();
      if (signInMs >= sevenDaysAgo) active7dSet.add(u.id);
      if (signInMs >= thirtyDaysAgo) active30dSet.add(u.id);
    }

    const feedbackCountByUser = new Map<string, number>();
    let ratingSum = 0;
    let ratingCount = 0;
    for (const f of feedbackRows) {
      feedbackCountByUser.set(f.user_id, (feedbackCountByUser.get(f.user_id) || 0) + 1);
      if (typeof f.rating === 'number') {
        ratingSum += f.rating;
        ratingCount++;
      }
    }

    const availableProviders = Array.from(new Set(authUsers.map((u) => u.provider))).sort();

    const stats = {
      totalRegisteredReaders: authUsers.length,
      activeReaders7d: active7dSet.size,
      activeReaders30d: active30dSet.size,
      totalReadingSessions: sessions.length,
      totalMagazineReads,
      totalFeedbackResponses: feedbackRows.length,
      averageRating: ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null,
      totalEmailSubscribers,
      totalUnsubscribed,
    };

    const baseResponse: Omit<ReaderManagementResponse, 'pagination'> = {
      stats,
      tab,
      availableProviders,
      availableMagazines: magazineList.map((m) => ({ id: m.id, title: m.title })),
      warnings: warnings.length > 0 ? warnings : undefined,
    };

    if (tab === 'readers') {
      const enriched: RegisteredReaderRecord[] = authUsers
        .map((u) => {
          const sub = subscriptionByUser.get(u.id);
          return {
            id: u.id,
            email: u.email,
            name: u.name,
            avatarUrl: u.avatarUrl,
            provider: u.provider,
            createdAt: u.createdAt,
            lastSignInAt: u.lastSignInAt,
            subscriptionStatus: (sub?.status === 'subscribed' ? 'subscribed' : sub?.status === 'unsubscribed' ? 'unsubscribed' : 'none') as RegisteredReaderRecord['subscriptionStatus'],
            sessionCount: sessionCountByUser.get(u.id) || 0,
            feedbackCount: feedbackCountByUser.get(u.id) || 0,
          };
        })
        .filter((r) => {
          if (providerFilter !== 'all' && r.provider !== providerFilter) return false;
          if (subscriptionFilter !== 'all' && r.subscriptionStatus !== subscriptionFilter) return false;
          if (!inDateRange(r.createdAt, fromMs, toMs)) return false;
          if (search) {
            const hay = `${r.name} ${r.email} ${r.id} ${r.provider}`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          return true;
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const { items, pagination } = paginate(enriched, page, pageSize);
      return NextResponse.json({ ...baseResponse, readers: items, pagination });
    }

    if (tab === 'activity') {
      const enriched: ReadingActivityRecord[] = sessions
        .map((s: any) => {
          const u = userMap.get(s.user_id);
          const m = magazineMap.get(s.magazine_id);
          return {
            id: s.id,
            userId: s.user_id,
            readerEmail: u?.email || 'Unknown',
            readerName: u?.name || 'Deleted / Unknown Reader',
            magazineId: s.magazine_id,
            magazineTitle: m?.title || 'Unknown Magazine',
            magazineSlug: m?.slug || null,
            startedAt: s.started_at,
            endedAt: s.ended_at || null,
            pagesVisitedCount: Array.isArray(s.pages_visited) ? s.pages_visited.length : 0,
            lastPageReached: s.last_page_reached || 1,
            totalPages: s.total_pages || 1,
            durationSeconds: s.duration_seconds || 0,
            isCompleted: Boolean(s.is_completed),
          };
        })
        .filter((a: ReadingActivityRecord) => {
          if (magazineFilter !== 'all' && a.magazineId !== magazineFilter) return false;
          if (!inDateRange(a.startedAt, fromMs, toMs)) return false;
          if (search) {
            const hay = `${a.readerName} ${a.readerEmail} ${a.magazineTitle}`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          return true;
        });

      const { items, pagination } = paginate(enriched, page, pageSize);
      return NextResponse.json({ ...baseResponse, activity: items, pagination });
    }

    if (tab === 'feedback') {
      const enriched: FeedbackRecord[] = feedbackRows
        .map((f: any) => {
          const u = userMap.get(f.user_id);
          const m = magazineMap.get(f.magazine_id);
          return {
            id: f.id,
            userId: f.user_id,
            readerEmail: u?.email || 'Unknown',
            readerName: u?.name || 'Deleted / Unknown Reader',
            magazineId: f.magazine_id,
            magazineTitle: m?.title || 'Unknown Magazine',
            rating: f.rating ?? null,
            likedNotes: f.liked_notes ?? null,
            suggestions: f.suggestions ?? null,
            comment: f.comment ?? null,
            createdAt: f.created_at,
          };
        })
        .filter((f: FeedbackRecord) => {
          if (magazineFilter !== 'all' && f.magazineId !== magazineFilter) return false;
          if (ratingFilter !== 'all' && String(f.rating ?? '') !== ratingFilter) return false;
          if (!inDateRange(f.createdAt, fromMs, toMs)) return false;
          if (search) {
            const hay = `${f.readerName} ${f.readerEmail} ${f.magazineTitle} ${f.comment || ''}`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          return true;
        });

      const { items, pagination } = paginate(enriched, page, pageSize);
      return NextResponse.json({ ...baseResponse, feedback: items, pagination });
    }

    // tab === 'subscribers'
    const enriched: SubscriberRecord[] = subscriptionRows
      .map((s: any) => {
        const u = userMap.get(s.user_id);
        return {
          id: s.id,
          userId: s.user_id,
          email: s.email || u?.email || '',
          readerName: u?.name || 'Reader',
          status: s.status === 'subscribed' ? 'subscribed' : 'unsubscribed',
          subscribedAt: s.subscribed_at || null,
          unsubscribedAt: s.unsubscribed_at || null,
          source: s.source || 'archive_opt_in',
          updatedAt: s.updated_at,
        };
      })
      .filter((s: SubscriberRecord) => {
        if (subscriptionFilter !== 'all' && s.status !== subscriptionFilter) return false;
        if (!inDateRange(s.updatedAt, fromMs, toMs)) return false;
        if (search) {
          const hay = `${s.readerName} ${s.email} ${s.source}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

    const { items, pagination } = paginate(enriched, page, pageSize);
    return NextResponse.json({ ...baseResponse, subscribers: items, pagination });
  } catch (err: any) {
    console.error('[AdminReaders] Error:', err);
    return NextResponse.json({ error: err?.message || 'Internal server error' }, { status: 500 });
  }
}
