/**
 * Copies the "Zuri & Co Advisory" demo company from data/structura-db.json
 * into the live Supabase app state, owned by an existing live account.
 *
 *   npx tsx --env-file=.env scripts/import-zuri-demo.ts <owner-email> [--apply]
 *
 * Without --apply it only prints what would be added.
 * Other demo people keep their names but get unreachable `.invalid` emails
 * and no login, so the app never emails or authenticates them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const DEMO_WS = 'ws_zuri';
const DEMO_OWNER = 'usr_admin_amaka';
const ownerEmail = (process.argv[2] || '').trim().toLowerCase();
const apply = process.argv.includes('--apply');
const rowId = process.env.STRUCTURA_STATE_ROW_ID || 'main';

if (!ownerEmail.includes('@')) {
  console.error('Usage: scripts/import-zuri-demo.ts <owner-email> [--apply]');
  process.exit(1);
}

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const local: Json = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'data/structura-db.json'), 'utf8')
);
const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: row, error } = await supabase
  .from('app_state')
  .select('data, version')
  .eq('id', rowId)
  .single();
if (error || !row) throw new Error(`Could not read live state: ${error?.message}`);
const live: Json = row.data;

if (live.workspaces.some((w: Json) => w.id === DEMO_WS)) {
  console.log('Zuri demo workspace is already on the live site. Nothing to do.');
  process.exit(0);
}
const owner = live.profiles.find((p: Json) => String(p.email).toLowerCase() === ownerEmail);
if (!owner) throw new Error(`${ownerEmail} has no live account yet. Sign up first.`);

const localOwner = local.profiles.find((p: Json) => p.id === DEMO_OWNER);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function transform(value: Json): Json {
  if (typeof value === 'string') {
    if (value === DEMO_OWNER) return owner.id;
    if (localOwner && value === localOwner.email) return owner.email;
    if (localOwner && value === localOwner.fullName) return owner.fullName;
    if (EMAIL_RE.test(value) && !value.endsWith('.invalid')) return `${value}.invalid`;
    return value;
  }
  if (Array.isArray(value)) return value.map(transform);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, transform(v)]));
  }
  return value;
}

const added: Record<string, number> = {};
const push = (key: string, items: Json[], front = false) => {
  if (!items.length) return;
  if (!Array.isArray(live[key])) live[key] = [];
  live[key] = front ? [...items, ...live[key]] : [...live[key], ...items];
  added[key] = (added[key] || 0) + items.length;
};

// Workspace itself
const ws = local.workspaces.find((w: Json) => w.id === DEMO_WS);
push('workspaces', [transform(ws)]);

// Every collection scoped to the workspace
for (const [key, value] of Object.entries(local)) {
  if (!Array.isArray(value) || ['workspaces', 'profiles', 'credentials', 'pricingPlans'].includes(key)) continue;
  const items = (value as Json[]).filter((x) => x && x.workspaceId === DEMO_WS);
  if (!items.length) continue;
  const existingIds = new Set((live[key] || []).map((x: Json) => x.id));
  const fresh = items.map(transform).filter((x: Json) => !existingIds.has(x.id));
  // Owner's membership goes first so the demo opens by default.
  push(key, fresh, key === 'workspaceMembers');
}

// Profiles for the other demo people (no credentials => they cannot log in)
const memberIds = new Set(
  local.workspaceMembers.filter((m: Json) => m.workspaceId === DEMO_WS).map((m: Json) => m.userId)
);
const liveProfileIds = new Set(live.profiles.map((p: Json) => p.id));
push(
  'profiles',
  local.profiles
    .filter((p: Json) => memberIds.has(p.id) && p.id !== DEMO_OWNER && !liveProfileIds.has(p.id))
    .map((p: Json) => ({ ...transform(p), platformRole: 'user' }))
);

console.log(`Owner: ${owner.fullName} <${owner.email}> (${owner.id})`);
console.log('Would add:', added);
if (!apply) {
  console.log('Dry run only. Re-run with --apply to write to the live site.');
  process.exit(0);
}

const { data: updated, error: writeError } = await supabase
  .from('app_state')
  .update({ data: live, version: row.version + 1, updated_at: new Date().toISOString() })
  .eq('id', rowId)
  .eq('version', row.version)
  .select('version');
if (writeError) throw new Error(writeError.message);
if (!updated?.length) throw new Error('Live data changed while importing. Run it again.');
console.log(`Imported. Live state is now version ${updated[0].version}.`);
