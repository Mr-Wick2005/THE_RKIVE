import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database.types';

type ReaderSupabaseClient = ReturnType<typeof createBrowserClient<Database>>;

let readerBrowserClient: ReaderSupabaseClient | null = null;

/**
 * Dedicated cookie-backed Supabase browser client for reader authentication.
 *
 * Uses @supabase/ssr so reader sessions persist in cookies and are readable
 * by Next.js middleware and Server Components — preventing any flash of
 * protected content while staying completely isolated from the admin
 * tab-scoped sessionStorage client in lib/supabase/client.ts.
 */
export function createReaderClient(): ReaderSupabaseClient {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'placeholder-key';

  if (typeof window === 'undefined') {
    return createBrowserClient<Database>(supabaseUrl, supabaseAnonKey);
  }

  if (!readerBrowserClient) {
    readerBrowserClient = createBrowserClient<Database>(supabaseUrl, supabaseAnonKey);
  }

  return readerBrowserClient;
}
