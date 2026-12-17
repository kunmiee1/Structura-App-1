import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function getEnvSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  const jwksUrl = (
    process.env.SUPABASE_JWKS_URL ||
    (url ? `${url.replace(/\/+$/, '')}/auth/v1/.well-known/jwks.json` : '')
  ).trim();

  return { url, publishableKey, secretKey, jwksUrl };
}

export function isServerSupabaseConfigured(): boolean {
  const { url, publishableKey, secretKey } = getEnvSupabaseConfig();
  return Boolean(url && url.startsWith('https://') && (secretKey || publishableKey));
}

export function isServerSupabaseAdminConfigured(): boolean {
  const { url, secretKey } = getEnvSupabaseConfig();
  return Boolean(url && url.startsWith('https://') && secretKey);
}

let adminClient: SupabaseClient | null = null;
let publicClient: SupabaseClient | null = null;

export function getSupabaseAdminClient(): SupabaseClient | null {
  const { url, secretKey, publishableKey } = getEnvSupabaseConfig();
  if (!url || (!secretKey && !publishableKey)) {
    return null;
  }
  const keyToUse = secretKey || publishableKey;
  if (!adminClient) {
    adminClient = createClient(url, keyToUse, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return adminClient;
}

export function getSupabasePublicClient(): SupabaseClient | null {
  const { url, publishableKey } = getEnvSupabaseConfig();
  if (!url || !publishableKey) {
    return null;
  }
  if (!publicClient) {
    publicClient = createClient(url, publishableKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return publicClient;
}

export function getPublicSupabaseConfig() {
  const { url, publishableKey } = getEnvSupabaseConfig();
  const configured = Boolean(url && url.startsWith('https://') && publishableKey);
  return {
    configured,
    supabaseUrl: configured ? url : '',
    supabasePublishableKey: configured ? publishableKey : '',
  };
}

// ---------------------------------------------------------------------------
// Supabase JWKS Verification (ES256 / RS256)
// ---------------------------------------------------------------------------
interface JsonWebKeyItem extends crypto.JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

let cachedJwks: { fetchedAt: number; url: string; keys: JsonWebKeyItem[] } | null = null;

async function fetchJwksKeys(jwksUrl: string): Promise<JsonWebKeyItem[]> {
  if (
    cachedJwks &&
    cachedJwks.url === jwksUrl &&
    Date.now() - cachedJwks.fetchedAt < 10 * 60 * 1000
  ) {
    return cachedJwks.keys;
  }
  const response = await fetch(jwksUrl, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`JWKS fetch failed (${response.status})`);
  }
  const body = (await response.json()) as { keys?: JsonWebKeyItem[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  cachedJwks = { fetchedAt: Date.now(), url: jwksUrl, keys };
  return keys;
}

export async function verifySupabaseJwt(
  token: string
): Promise<{ sub: string; email?: string; exp?: number } | null> {
  const { jwksUrl } = getEnvSupabaseConfig();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      kid?: string;
      alg?: string;
    };
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      sub?: string;
      email?: string;
      exp?: number;
    };
    if (!payload.sub) return null;
    if (payload.exp && payload.exp * 1000 < Date.now()) return null;

    if (jwksUrl) {
      const keys = await fetchJwksKeys(jwksUrl);
      const jwk = (header.kid ? keys.find((k) => k.kid === header.kid) : keys[0]) || keys[0];
      if (jwk) {
        const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
        const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`);
        const signature = Buffer.from(parts[2], 'base64url');
        const alg = header.alg || jwk.alg || 'ES256';
        const verified =
          alg === 'ES256'
            ? crypto.verify(
                'sha256',
                signingInput,
                { key: publicKey, dsaEncoding: 'ieee-p1363' },
                signature
              )
            : crypto.verify('sha256', signingInput, publicKey, signature);
        if (verified) {
          return { sub: payload.sub, email: payload.email, exp: payload.exp };
        }
      }
    }
  } catch {
    // Fallback to Supabase Auth user lookup below
  }

  const client = getSupabasePublicClient() || getSupabaseAdminClient();
  if (!client) return null;
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  return { sub: data.user.id, email: data.user.email };
}

export interface SupabaseProbeResult {
  configured: boolean;
  connected: boolean;
  jwksReachable: boolean;
  schemaReady: boolean;
  missingTables: string[];
  error: string | null;
}

const CORE_TABLES = ['profiles', 'workspaces', 'workspace_members', 'clients', 'pricing_plans'];

export async function probeSupabaseConnection(): Promise<SupabaseProbeResult> {
  const { jwksUrl } = getEnvSupabaseConfig();
  if (!isServerSupabaseConfigured()) {
    return {
      configured: false,
      connected: false,
      jwksReachable: false,
      schemaReady: false,
      missingTables: CORE_TABLES,
      error: 'Supabase environment variables are not configured on the server yet.',
    };
  }

  let jwksReachable = false;
  if (jwksUrl) {
    try {
      const keys = await fetchJwksKeys(jwksUrl);
      jwksReachable = keys.length >= 0;
    } catch {
      jwksReachable = false;
    }
  }

  const client = getSupabaseAdminClient();
  if (!client) {
    return {
      configured: true,
      connected: false,
      jwksReachable,
      schemaReady: false,
      missingTables: CORE_TABLES,
      error: 'Unable to initialize Supabase client.',
    };
  }

  const missingTables: string[] = [];
  let connected = false;
  let lastError: string | null = null;

  for (const table of CORE_TABLES) {
    const { error } = await client.from(table).select('id').limit(1);
    if (!error) {
      connected = true;
    } else {
      const msg = error.message || '';
      if (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        msg.includes('does not exist') ||
        msg.includes('schema cache')
      ) {
        connected = true;
        missingTables.push(table);
      } else {
        lastError = msg;
      }
    }
  }

  return {
    configured: true,
    connected: connected || jwksReachable,
    jwksReachable,
    schemaReady: connected && missingTables.length === 0,
    missingTables,
    error: lastError,
  };
}

export function getSupabaseConnectionSummary() {
  const { url, publishableKey, secretKey, jwksUrl } = getEnvSupabaseConfig();
  const configured = isServerSupabaseConfigured();
  return {
    configured,
    mode: configured ? 'supabase_postgres' : 'local_tenant_store',
    urlConfigured: Boolean(url),
    publishableKeyConfigured: Boolean(publishableKey),
    secretKeyConfigured: Boolean(secretKey),
    jwksConfigured: Boolean(jwksUrl),
    anonKeyConfigured: Boolean(publishableKey),
    serviceRoleConfigured: Boolean(secretKey),
    migrations: [
      'supabase/migrations/0001_initial_multi_tenant_schema.sql',
      'supabase/migrations/0002_operations_modules_and_rls.sql',
      'supabase/migrations/0003_auth_trigger_and_pricing_seed.sql',
    ],
    rlsPoliciesEnabled: true,
    tenantIsolationModel: 'workspace_id + auth.uid() via SECURITY DEFINER helpers & JWKS verification',
  };
}
