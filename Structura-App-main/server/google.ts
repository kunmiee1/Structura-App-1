import crypto from 'node:crypto';
import { appUrl } from './email.ts';
import { getSupabaseAdminClient, isServerSupabaseAdminConfigured } from './supabase.ts';

/**
 * Google Calendar + Meet integration (one Google account per organization).
 *
 * Needs: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (Google Cloud OAuth client, Calendar API enabled)
 *        TOKEN_ENCRYPTION_KEY (32 random bytes, base64) to encrypt OAuth tokens at rest.
 * Tokens live in the `google_connections` Supabase table (server-only, RLS with no policies).
 */

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
];

export function googleRedirectUri() {
  return `${appUrl()}/api/integrations/google/callback`;
}

function clientCreds() {
  return {
    id: (process.env.GOOGLE_CLIENT_ID || '').trim(),
    secret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  };
}

function encryptionKey(): Buffer | null {
  const raw = (process.env.TOKEN_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  return key.length === 32 ? key : null;
}

/** What is missing before Google can be connected (empty when ready). */
export function googleMissingConfig(): string[] {
  const missing: string[] = [];
  const c = clientCreds();
  if (!c.id) missing.push('GOOGLE_CLIENT_ID');
  if (!c.secret) missing.push('GOOGLE_CLIENT_SECRET');
  if (!encryptionKey()) missing.push('TOKEN_ENCRYPTION_KEY');
  return missing;
}

export function isGoogleConfigured() {
  return googleMissingConfig().length === 0;
}

// ---------------------------------------------------------------------------
// Encryption (AES-256-GCM): base64url(iv).base64url(tag).base64url(ciphertext)
// ---------------------------------------------------------------------------
function encrypt(plain: string): string {
  const key = encryptionKey();
  if (!key) throw new Error('TOKEN_ENCRYPTION_KEY is not configured.');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map((b) => b.toString('base64url')).join('.');
}

function decrypt(value: string): string {
  const key = encryptionKey();
  if (!key) throw new Error('TOKEN_ENCRYPTION_KEY is not configured.');
  const [iv, tag, enc] = value.split('.').map((p) => Buffer.from(p, 'base64url'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
export interface GoogleConnection {
  workspaceId: string;
  googleEmail: string;
  status: 'connected' | 'needs_reauth';
  connectedBy: string;
  connectedAt: string;
  scope: string;
}

interface StoredRow {
  workspace_id: string;
  google_email: string;
  refresh_token_enc: string;
  access_token_enc: string | null;
  access_expires_at: string | null;
  scope: string;
  status: 'connected' | 'needs_reauth';
  connected_by: string;
  connected_at: string;
  updated_at: string;
}

/** Local development without Supabase keeps connections in memory only (never on disk). */
const memoryRows = new Map<string, StoredRow>();
const useSupabase = () => isServerSupabaseAdminConfigured();
function adminClient() {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error('Supabase admin access is not configured.');
  return client;
}

async function readRow(workspaceId: string): Promise<StoredRow | null> {
  if (!useSupabase()) return memoryRows.get(workspaceId) || null;
  const { data, error } = await adminClient()
    .from('google_connections')
    .select('*')
    .eq('workspace_id', workspaceId)
    .maybeSingle();
  if (error) throw new Error(`Could not read Google connection: ${error.message}`);
  return (data as StoredRow) || null;
}

async function writeRow(row: StoredRow) {
  if (!useSupabase()) {
    memoryRows.set(row.workspace_id, row);
    return;
  }
  const { error } = await adminClient().from('google_connections').upsert(row);
  if (error) throw new Error(`Could not save Google connection: ${error.message}`);
}

async function patchRow(workspaceId: string, patch: Partial<StoredRow>) {
  const now = new Date().toISOString();
  if (!useSupabase()) {
    const row = memoryRows.get(workspaceId);
    if (row) memoryRows.set(workspaceId, { ...row, ...patch, updated_at: now });
    return;
  }
  const { error } = await adminClient()
    .from('google_connections')
    .update({ ...patch, updated_at: now })
    .eq('workspace_id', workspaceId);
  if (error) throw new Error(`Could not update Google connection: ${error.message}`);
}

async function deleteRow(workspaceId: string) {
  if (!useSupabase()) {
    memoryRows.delete(workspaceId);
    return;
  }
  const { error } = await adminClient().from('google_connections').delete().eq('workspace_id', workspaceId);
  if (error) throw new Error(`Could not remove Google connection: ${error.message}`);
}

export async function getGoogleConnection(workspaceId: string): Promise<GoogleConnection | null> {
  const row = await readRow(workspaceId);
  if (!row) return null;
  return {
    workspaceId: row.workspace_id,
    googleEmail: row.google_email,
    status: row.status,
    connectedBy: row.connected_by,
    connectedAt: row.connected_at,
    scope: row.scope,
  };
}

// ---------------------------------------------------------------------------
// OAuth
// ---------------------------------------------------------------------------
function stateSecret() {
  return process.env.SESSION_SECRET || process.env.TOKEN_ENCRYPTION_KEY || 'structura-dev-state';
}

/** Signed, expiring OAuth state that ties the callback to a workspace, user and browser nonce. */
export function createOAuthState(payload: { workspaceId: string; userId: string; nonce: string }) {
  const data = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 10 * 60_000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', stateSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function readOAuthState(state: string): { workspaceId: string; userId: string; nonce: string } | null {
  const [data, sig] = String(state || '').split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', stateSecret()).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed.workspaceId || !parsed.userId || !parsed.nonce || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function googleAuthUrl(state: string, loginHint?: string) {
  const params = new URLSearchParams({
    client_id: clientCreds().id,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  if (loginHint) params.set('login_hint', loginHint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(10_000),
  });
  return (await res.json().catch(() => ({}))) as TokenResponse;
}

function emailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'));
    return typeof payload.email === 'string' ? payload.email : null;
  } catch {
    return null;
  }
}

/** Exchange the authorization code and store the encrypted tokens for this workspace. */
export async function completeGoogleConnection(opts: { code: string; workspaceId: string; userId: string }) {
  const c = clientCreds();
  const tokens = await tokenRequest({
    code: opts.code,
    client_id: c.id,
    client_secret: c.secret,
    redirect_uri: googleRedirectUri(),
    grant_type: 'authorization_code',
  });
  if (!tokens.access_token) {
    throw new Error(tokens.error_description || tokens.error || 'Google did not return an access token.');
  }
  if (!String(tokens.scope || '').includes('calendar.events')) {
    throw new Error('Calendar permission was not granted. Please allow access to your calendar and try again.');
  }
  const existing = await readRow(opts.workspaceId);
  const refresh = tokens.refresh_token
    ? encrypt(tokens.refresh_token)
    : existing?.refresh_token_enc;
  if (!refresh) throw new Error('Google did not return a refresh token. Remove Structura from your Google account access and try again.');
  const now = new Date().toISOString();
  const email = emailFromIdToken(tokens.id_token) || existing?.google_email || 'Google account';
  await writeRow({
    workspace_id: opts.workspaceId,
    google_email: email,
    refresh_token_enc: refresh,
    access_token_enc: encrypt(tokens.access_token),
    access_expires_at: new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString(),
    scope: tokens.scope || '',
    status: 'connected',
    connected_by: opts.userId,
    connected_at: now,
    updated_at: now,
  });
  return { email };
}

export class GoogleReauthError extends Error {
  constructor(message = 'Google access has expired. Reconnect Google Calendar in Settings.') {
    super(message);
    this.name = 'GoogleReauthError';
  }
}

async function accessTokenFor(workspaceId: string): Promise<string | null> {
  const row = await readRow(workspaceId);
  if (!row) return null;
  if (row.status === 'needs_reauth') throw new GoogleReauthError();
  if (row.access_token_enc && row.access_expires_at && Date.parse(row.access_expires_at) - Date.now() > 60_000) {
    return decrypt(row.access_token_enc);
  }
  const c = clientCreds();
  const tokens = await tokenRequest({
    client_id: c.id,
    client_secret: c.secret,
    refresh_token: decrypt(row.refresh_token_enc),
    grant_type: 'refresh_token',
  });
  if (!tokens.access_token) {
    if (tokens.error === 'invalid_grant' || tokens.error === 'unauthorized_client') {
      await patchRow(workspaceId, { status: 'needs_reauth', access_token_enc: null, access_expires_at: null });
      throw new GoogleReauthError();
    }
    throw new Error(tokens.error_description || tokens.error || 'Could not refresh Google access.');
  }
  await patchRow(workspaceId, {
    access_token_enc: encrypt(tokens.access_token),
    access_expires_at: new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString(),
  });
  return tokens.access_token;
}

export async function disconnectGoogle(workspaceId: string) {
  const row = await readRow(workspaceId);
  if (!row) return;
  try {
    // Revoking the refresh token also removes Structura from the Google account's access list.
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(row.refresh_token_enc))}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    /* best effort; the stored tokens are deleted either way */
  }
  await deleteRow(workspaceId);
}

// ---------------------------------------------------------------------------
// Calendar API
// ---------------------------------------------------------------------------
export interface CalendarSyncInput {
  id: string;
  title: string;
  description: string;
  startAt: string; // local "YYYY-MM-DDTHH:mm"
  endAt: string;
  timeZone: string;
  location?: string;
  attendees: string[];
  withMeet: boolean;
}

export interface CalendarSyncResult {
  googleEventId: string;
  meetUrl?: string;
  htmlLink?: string;
}

function toGoogleTime(local: string, timeZone: string) {
  const value = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ? `${local}:00` : local;
  return { dateTime: value, timeZone };
}

async function calendarFetch(workspaceId: string, path: string, init: RequestInit & { query?: Record<string, string> } = {}) {
  const token = await accessTokenFor(workspaceId);
  if (!token) return null;
  const qs = init.query ? `?${new URLSearchParams(init.query)}` : '';
  const res = await fetch(`https://www.googleapis.com/calendar/v3${path}${qs}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401) {
    await patchRow(workspaceId, { status: 'needs_reauth', access_token_enc: null, access_expires_at: null });
    throw new GoogleReauthError();
  }
  return res;
}

function eventBody(e: CalendarSyncInput, includeConference: boolean) {
  const end = e.endAt && e.endAt > e.startAt ? e.endAt : e.startAt;
  return {
    summary: e.title,
    description: e.description,
    location: e.location && !/^https?:\/\/meet\.google\.com/.test(e.location) ? e.location : undefined,
    start: toGoogleTime(e.startAt, e.timeZone),
    end: toGoogleTime(end === e.startAt ? addMinutes(e.startAt, 30) : end, e.timeZone),
    attendees: Array.from(new Set(e.attendees.map((a) => a.toLowerCase()))).map((email) => ({ email })),
    // Lets us find (and never duplicate) the Google copy of a Structura event.
    extendedProperties: { private: { structuraEventId: e.id } },
    ...(includeConference
      ? { conferenceData: { createRequest: { requestId: `structura-${e.id}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } } }
      : {}),
  };
}

function addMinutes(local: string, minutes: number) {
  const d = new Date(`${local}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  return d.toISOString().slice(0, 16);
}

function parseEvent(json: Record<string, any>): CalendarSyncResult {
  const meet =
    json.hangoutLink ||
    json.conferenceData?.entryPoints?.find((p: { entryPointType?: string }) => p.entryPointType === 'video')?.uri;
  return { googleEventId: String(json.id), meetUrl: meet || undefined, htmlLink: json.htmlLink };
}

async function findByStructuraId(workspaceId: string, structuraId: string) {
  const res = await calendarFetch(workspaceId, '/calendars/primary/events', {
    query: { privateExtendedProperty: `structuraEventId=${structuraId}`, maxResults: '1', showDeleted: 'false' },
  });
  if (!res || !res.ok) return null;
  const json = (await res.json()) as { items?: Record<string, any>[] };
  return json.items?.[0] || null;
}

/**
 * Create or update the Google copy of a Structura event. Returns null when the workspace has
 * no Google connection. Never creates duplicates: reuses the stored id, or finds the event by
 * its private Structura id before creating a new one.
 */
export async function upsertGoogleEvent(
  workspaceId: string,
  input: CalendarSyncInput,
  existingGoogleId?: string
): Promise<CalendarSyncResult | null> {
  if (!(await readRow(workspaceId))) return null;
  let googleId = existingGoogleId;
  if (!googleId) {
    const found = await findByStructuraId(workspaceId, input.id);
    if (found?.id) googleId = String(found.id);
  }
  const query = { conferenceDataVersion: '1', sendUpdates: 'all' };
  if (googleId) {
    const current = await calendarFetch(workspaceId, `/calendars/primary/events/${encodeURIComponent(googleId)}`);
    const hasMeet = current && current.ok ? Boolean(((await current.json()) as Record<string, any>).hangoutLink) : false;
    const res = await calendarFetch(workspaceId, `/calendars/primary/events/${encodeURIComponent(googleId)}`, {
      method: 'PATCH',
      query,
      body: JSON.stringify(eventBody(input, input.withMeet && !hasMeet)),
    });
    if (res && res.ok) return parseEvent((await res.json()) as Record<string, any>);
    if (res && res.status !== 404 && res.status !== 410) {
      throw new Error(`Google Calendar update failed (${res.status}).`);
    }
    // The Google copy was deleted on Google's side: create a fresh one below.
  }
  const res = await calendarFetch(workspaceId, '/calendars/primary/events', {
    method: 'POST',
    query,
    body: JSON.stringify(eventBody(input, input.withMeet)),
  });
  if (!res) return null;
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(`Google Calendar rejected the event: ${detail.error?.message || res.status}`);
  }
  return parseEvent((await res.json()) as Record<string, any>);
}

export async function deleteGoogleEvent(workspaceId: string, googleEventId: string) {
  const res = await calendarFetch(workspaceId, `/calendars/primary/events/${encodeURIComponent(googleEventId)}`, {
    method: 'DELETE',
    query: { sendUpdates: 'all' },
  });
  if (res && !res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Google Calendar delete failed (${res.status}).`);
  }
}
