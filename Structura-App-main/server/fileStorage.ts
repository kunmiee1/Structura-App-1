import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseAdminClient, isServerSupabaseAdminConfigured } from './supabase.ts';

/**
 * Workspace file storage.
 * - Hosted: a private Supabase Storage bucket. The browser uploads straight to Supabase
 *   with a one-time signed upload URL (so big files skip the 4.5 MB serverless body limit),
 *   and views/downloads through short-lived signed URLs.
 * - Local dev (no Supabase): files are written under data/uploads and streamed by the API.
 */

export const FILE_BUCKET = 'workspace-files';
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

const LOCAL_DIR = path.join(process.cwd(), 'data', 'uploads');

export function storageMode(): 'supabase' | 'local' {
  return isServerSupabaseAdminConfigured() ? 'supabase' : 'local';
}

function admin() {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error('File storage is not configured.');
  return client;
}

/** Safe object key: <workspace>/<file id>/<clean name>. */
export function buildStoragePath(workspaceId: string, fileId: string, name: string): string {
  const ext = (name.match(/\.([a-z0-9]{1,8})$/i)?.[1] || '').toLowerCase();
  const base =
    name
      .replace(/\.[a-z0-9]{1,8}$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'file';
  return `${workspaceId}/${fileId}/${base}${ext ? `.${ext}` : ''}`;
}

/** Hosted mode: a signed URL the browser PUTs the bytes to. */
export async function createUploadTarget(storagePath: string): Promise<{ signedUrl: string }> {
  const { data, error } = await admin().storage.from(FILE_BUCKET).createSignedUploadUrl(storagePath);
  if (error || !data) throw new Error(error?.message || 'Could not prepare the upload.');
  return { signedUrl: data.signedUrl };
}

/** Confirms the object exists and returns its real size. */
export async function confirmStoredObject(storagePath: string): Promise<{ size: number } | null> {
  if (storageMode() === 'local') {
    const full = localPath(storagePath);
    return fs.existsSync(full) ? { size: fs.statSync(full).size } : null;
  }
  const dir = storagePath.split('/').slice(0, -1).join('/');
  const name = storagePath.split('/').pop()!;
  const { data, error } = await admin().storage.from(FILE_BUCKET).list(dir, { search: name, limit: 10 });
  if (error || !data) return null;
  const obj = data.find((o) => o.name === name);
  if (!obj) return null;
  const size = Number((obj.metadata as { size?: number } | null)?.size ?? 0);
  return { size };
}

/** Hosted mode: short-lived link to view or download. */
export async function createViewUrl(storagePath: string, downloadName?: string): Promise<string> {
  const { data, error } = await admin()
    .storage.from(FILE_BUCKET)
    .createSignedUrl(storagePath, 300, downloadName ? { download: downloadName } : undefined);
  if (error || !data) throw new Error(error?.message || 'Could not open the file.');
  return data.signedUrl;
}

export async function removeStoredObject(storagePath: string): Promise<void> {
  try {
    if (storageMode() === 'local') {
      fs.rmSync(path.dirname(localPath(storagePath)), { recursive: true, force: true });
      return;
    }
    await admin().storage.from(FILE_BUCKET).remove([storagePath]);
  } catch {
    // Best effort: the record is already gone.
  }
}

// ---- Local dev storage ------------------------------------------------------

function localPath(storagePath: string): string {
  const full = path.resolve(LOCAL_DIR, storagePath);
  if (!full.startsWith(LOCAL_DIR + path.sep)) throw new Error('Bad path');
  return full;
}

export function writeLocalObject(storagePath: string, bytes: Buffer): void {
  const full = localPath(storagePath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, bytes);
}

export function localObjectPath(storagePath: string): string | null {
  const full = localPath(storagePath);
  return fs.existsSync(full) ? full : null;
}

// ---- Short-lived tokens for local upload/view links -----------------------

function secret(): string {
  return process.env.SESSION_SECRET || 'structura-dev-secret';
}

export function signFileToken(fileId: string, purpose: 'upload' | 'view', ttlSeconds = 300): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${fileId}.${purpose}.${exp}`;
  const sig = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  return `${exp}.${sig}`;
}

export function verifyFileToken(fileId: string, purpose: 'upload' | 'view', token: string): boolean {
  const [expStr, sig] = String(token || '').split('.');
  const exp = Number(expStr);
  if (!exp || !sig || exp < Date.now() / 1000) return false;
  const expected = crypto
    .createHmac('sha256', secret())
    .update(`${fileId}.${purpose}.${exp}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
