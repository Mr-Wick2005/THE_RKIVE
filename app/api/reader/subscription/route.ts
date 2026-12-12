import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const supabaseAdmin = createAdminClient();
    const { data, error } = await (supabaseAdmin.from('email_subscriptions') as any)
      .select('status, subscribed_at, unsubscribed_at, updated_at')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      console.warn('[ReaderSubscription] Fetch error:', error.message);
      return NextResponse.json({ status: 'unsubscribed', subscribedAt: null, available: false });
    }

    return NextResponse.json({
      status: data?.status || 'unsubscribed',
      subscribedAt: data?.subscribed_at || null,
      unsubscribedAt: data?.unsubscribed_at || null,
      available: true,
    });
  } catch (err) {
    console.error('[ReaderSubscription] Unexpected GET error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (!user.email) {
      return NextResponse.json({ error: 'No email address associated with this account.' }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const desiredStatus = body?.status;
    if (desiredStatus !== 'subscribed' && desiredStatus !== 'unsubscribed') {
      return NextResponse.json(
        { error: 'status must be "subscribed" or "unsubscribed"' },
        { status: 400 }
      );
    }

    const source =
      typeof body?.source === 'string' && body.source.trim().length > 0
        ? body.source.trim().slice(0, 64)
        : 'archive_opt_in';

    const nowIso = new Date().toISOString();
    const supabaseAdmin = createAdminClient();

    const payload: Record<string, unknown> = {
      user_id: user.id,
      email: user.email,
      status: desiredStatus,
      source,
      updated_at: nowIso,
    };

    if (desiredStatus === 'subscribed') {
      payload.subscribed_at = nowIso;
    } else {
      payload.unsubscribed_at = nowIso;
    }

    const { data, error } = await (supabaseAdmin.from('email_subscriptions') as any)
      .upsert(payload, { onConflict: 'user_id' })
      .select('status, subscribed_at, unsubscribed_at, updated_at')
      .single();

    if (error) {
      console.error('[ReaderSubscription] Upsert error:', error.message);
      return NextResponse.json({ error: 'Failed to update subscription preference.' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      status: data.status,
      subscribedAt: data.subscribed_at,
      unsubscribedAt: data.unsubscribed_at,
    });
  } catch (err) {
    console.error('[ReaderSubscription] Unexpected POST error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
