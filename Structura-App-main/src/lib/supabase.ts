import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const envKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY
) as string | undefined;

export const isSupabaseConfigured = Boolean(
  envUrl && envKey && envUrl.startsWith('https://') && envKey.length > 16
);

let browserClient: SupabaseClient | null = null;
let runtimePromise: Promise<SupabaseClient | null> | null = null;

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !envUrl || !envKey) {
    return browserClient;
  }
  if (!browserClient) {
    browserClient = createClient(envUrl, envKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return browserClient;
}

export async function initSupabaseBrowserClient(): Promise<SupabaseClient | null> {
  if (browserClient) return browserClient;
  if (isSupabaseConfigured) return getSupabaseBrowserClient();
  if (!runtimePromise) {
    runtimePromise = (async () => {
      try {
        const res = await fetch('/api/public/config', { credentials: 'include' });
        if (!res.ok) return null;
        const cfg = (await res.json()) as {
          configured?: boolean;
          supabaseUrl?: string;
          supabasePublishableKey?: string;
        };
        if (cfg.configured && cfg.supabaseUrl && cfg.supabasePublishableKey) {
          browserClient = createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
            auth: {
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: true,
            },
          });
          return browserClient;
        }
      } catch {
        // Fallback cleanly if config endpoint unavailable
      }
      return null;
    })();
  }
  return runtimePromise;
}
