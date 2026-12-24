import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_PERMISSIONS,
  CLIENT_DEFAULT_PERMISSIONS,
  DEFAULT_PLAN_FEATURE_FLAGS,
  MEMBER_DEFAULT_PERMISSIONS,
  getDb,
  hashPassword,
  newId,
  saveDb,
  verifyPassword,
  withRequestState,
  finalizeRequestState,
  queueBackgroundTask,
  StateConflictError,
  type DatabaseState,
} from './server/db.ts';
import { createClient } from '@supabase/supabase-js';
import { appUrl, emails, isDeliverableAddress, isEmailConfigured, renderEmail, sendBatch, sendEmail, logoUrl } from './server/email.ts';
import {
  createCheckoutOrder,
  isNombaConfigured,
  nombaMode,
  verifyCheckoutOrder,
  verifyWebhookSignature,
} from './server/nomba.ts';
import type { PermissionKey, PlanFeatureFlags, PlanFeatureKey, RoleKey, SupportMessage, SupportTicket, CalendarEvent, WorkspaceFile } from './src/types/database.ts';
import {
  MAX_FILE_BYTES,
  buildStoragePath,
  confirmStoredObject,
  createUploadTarget,
  createViewUrl,
  localObjectPath,
  removeStoredObject,
  signFileToken,
  storageMode,
  verifyFileToken,
  writeLocalObject,
} from './server/fileStorage.ts';
import {
  clearSessionCookies,
  createSessionToken,
  revokeUserSessions,
  getOptionalSessionUser,
  parseCookies,
  logAudit,
  requireAuth,
  requireInternalRole,
  requirePermission,
  requireSuperAdmin,
  requireWorkspace,
  resolveMemberPermissions,
  setSessionCookie,
  type AuthedRequest,
} from './server/auth.ts';
import {
  getPublicSupabaseConfig,
  getSupabaseAdminClient,
  getSupabaseConnectionSummary,
  getSupabasePublicClient,
  isServerSupabaseAdminConfigured,
  isServerSupabaseConfigured,
  probeSupabaseConnection,
  verifySupabaseJwt,
} from './server/supabase.ts';
import {
  performWorkspaceTask,
  prioritizeWorkspaceDay,
  type AiTaskActionType,
} from './server/ai.ts';
import {
  securityHeaders,
  apiRateLimit,
  rateLimit,
  loginLockedFor,
  recordLoginFailure,
  clearLoginFailures,
  lockedResponse,
} from './server/security.ts';
import {
  GoogleReauthError,
  completeGoogleConnection,
  createOAuthState,
  deleteGoogleEvent,
  disconnectGoogle,
  getGoogleConnection,
  googleAuthUrl,
  googleMissingConfig,
  googleRedirectUri,
  isGoogleConfigured,
  readOAuthState,
  upsertGoogleEvent,
} from './server/google.ts';
import {
  BASE_CURRENCY,
  SUPPORTED_CURRENCIES,
  countryFromRequest,
  currencyForCountry,
  getRates,
  isSupportedCurrency,
  toBaseAmount,
} from './server/currency.ts';

/** Convert to NGN with a given rate table; unknown currencies are counted as-is. */
function convertToBaseSync(amount: number, currency: string | undefined, rates: Record<string, number>): number {
  const code = (currency || 'NGN').toUpperCase();
  const n = Number.isFinite(amount) ? amount : 0;
  if (code === 'NGN') return n;
  const r = rates[code];
  return r ? n / r : n;
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);
app.use('/api', apiRateLimit);
app.use(express.json({ limit: '5mb' }));

// Rate limits for sensitive public endpoints (per client IP).
const MIN = 60_000;
app.use('/api/auth/login', rateLimit('login', 20, 15 * MIN));
app.use('/api/auth/signup', rateLimit('signup', 8, 60 * MIN));
app.use('/api/auth/verify-email', rateLimit('verify', 15, 15 * MIN));
app.use('/api/auth/resend-code', rateLimit('resend', 6, 15 * MIN));
app.use('/api/auth/forgot-password', rateLimit('forgot', 6, 15 * MIN));
app.use('/api/auth/reset-password', rateLimit('reset', 12, 15 * MIN));
app.use('/api/auth/oauth-session', rateLimit('oauth', 20, 15 * MIN));
app.use('/api/contact', rateLimit('contact', 5, 60 * MIN));
app.use('/api/invites', rateLimit('invites', 30, 15 * MIN));
app.use('/api/ai', rateLimit('ai', 40, 15 * MIN));
app.use('/api/superadmin/email/send', rateLimit('broadcast', 20, 60 * MIN));
app.use('/api/payments/initialize', rateLimit('pay', 20, 15 * MIN));

// Reject malformed JSON bodies with a clean 400 instead of a stack trace.
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err) {
    const type = (err as { type?: string }).type;
    if (type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request body.' });
    if (type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
  }
  next(err);
});

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123',
  'qwertyuiop', '11111111', '00000000', 'abc12345', 'iloveyou1', 'welcome1', 'welcome123',
  'admin123', 'letmein1', 'passw0rd', 'football1', 'monkey123', 'structura', 'structura1',
  'structura123', 'nigeria123', 'changeme1',
]);

/** Returns a message describing what is wrong with a new password, or null if it is acceptable. */
function passwordProblem(password: string, email?: string): string | null {
  if (password.length < 8) return 'Choose a password of at least 8 characters.';
  if (password.length > 128) return 'Passwords can be at most 128 characters.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Use both letters and numbers in your password.';
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) return 'That password is too common. Please choose another.';
  const local = (email || '').toLowerCase().split('@')[0];
  if (local && local.length >= 4 && lower.includes(local)) {
    return 'Your password should not contain your email address.';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Per-request app state: load from Supabase (production) and persist changes
// before the response is sent, so data survives serverless restarts.
// ---------------------------------------------------------------------------
app.use('/api', (req, res, next) => {
  let settled = false;
  withRequestState(
    () =>
      new Promise<void>((resolve) => {
        const finish = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };
        const originalSend = res.send.bind(res);
        let finalizing = false;
        res.send = ((body?: unknown) => {
          if (finalizing) return originalSend(body as never);
          finalizing = true;
          finalizeRequestState()
            .then(() => originalSend(body as never))
            .catch((err) => {
              console.error('[structura] failed to persist request state:', err);
              const conflict = err instanceof StateConflictError;
              res.status(conflict ? 409 : 500).type('application/json');
              originalSend(
                JSON.stringify({
                  error: conflict
                    ? err.message
                    : 'We could not save your changes. Please try again.',
                }) as never
              );
            })
            .finally(finish);
          return res;
        }) as typeof res.send;
        res.on('close', finish);
        next();
      })
  ).catch((err) => {
    console.error('[structura] failed to load request state:', err);
    if (!res.headersSent) {
      res.status(503).json({ error: 'Service is temporarily unavailable. Please try again shortly.' });
    }
  });
});

// ---------------------------------------------------------------------------
// Shared helpers: auth clients, Super Admin emails, workspace provisioning, mail
// ---------------------------------------------------------------------------

/** A fresh Supabase client per auth call, so no user session is shared between requests. */
function freshAuthClient() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function superAdminEmails(): string[] {
  return (process.env.SUPERADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** Promote configured Super Admin emails on sign-in. */
function applyPlatformRole(user: { email: string; platformRole?: string }) {
  if (superAdminEmails().includes(user.email.toLowerCase()) && user.platformRole !== 'superadmin') {
    user.platformRole = 'superadmin';
    saveDb();
  }
}

function localPasswordsAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.STRUCTURA_ALLOW_LOCAL_PASSWORDS === 'true';
}

function randomPassword(): string {
  return crypto.randomBytes(24).toString('base64url');
}

function isoDaysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Queue an email to be sent before this response finishes (never blocks errors). */
function mail(to: string | string[] | undefined | null, message: { subject: string; html: string; replyTo?: string }) {
  const list = (Array.isArray(to) ? to : [to]).filter((x): x is string => Boolean(x && x.includes('@')));
  if (!list.length) return;
  queueBackgroundTask(
    Promise.all(list.map((addr) => sendEmail({ to: addr, ...message }))).then((results) => {
      for (const r of results) if (!r.ok && !r.skipped) console.error('[structura] email failed:', r.error);
    })
  );
}

function workspaceAdmins(db: DatabaseState, workspaceId: string) {
  const ids = new Set(
    db.workspaceMembers
      .filter((m) => m.workspaceId === workspaceId && m.roleKey === 'admin' && m.status === 'active')
      .map((m) => m.userId)
  );
  return db.profiles.filter((p) => ids.has(p.id) && p.isActive);
}

/** Create a workspace (with default roles, membership, subscription, channel) owned by a profile. */
function createWorkspaceForOwner(
  db: DatabaseState,
  ownerId: string,
  opts: {
    name: string;
    billingEmail: string;
    industry?: string;
    address?: string;
    planId?: string;
    billingCycle?: 'monthly' | 'annual';
    channelTitle?: string;
  }
) {
  const wsId = newId('ws');
  const roleAdminId = newId('role');
  const slug =
    opts.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') +
    '-' +
    Math.floor(Math.random() * 900 + 100);
  const workspace = {
    id: wsId,
    name: opts.name,
    slug,
    industry: opts.industry || 'Professional Services',
    website: '',
    billingEmail: opts.billingEmail,
    address: opts.address || '',
    currency: 'NGN',
    ownerId,
    createdAt: new Date().toISOString(),
  };
  db.workspaces.push(workspace);
  db.roles.push(
    {
      id: roleAdminId,
      workspaceId: wsId,
      name: 'Workspace Admin',
      slug: 'admin',
      description: 'Full administrative control',
      isSystem: true,
      permissions: ALL_PERMISSIONS,
    },
    {
      id: newId('role'),
      workspaceId: wsId,
      name: 'Delivery Lead',
      slug: 'member',
      description: 'Standard team delivery permissions',
      isSystem: true,
      permissions: MEMBER_DEFAULT_PERMISSIONS,
    },
    {
      id: newId('role'),
      workspaceId: wsId,
      name: 'Client Portal User',
      slug: 'client',
      description: 'Isolated client portal access',
      isSystem: true,
      permissions: CLIENT_DEFAULT_PERMISSIONS,
    }
  );
  db.workspaceMembers.push({
    id: newId('wm'),
    workspaceId: wsId,
    userId: ownerId,
    roleKey: 'admin',
    customRoleId: roleAdminId,
    status: 'active',
    joinedAt: new Date().toISOString(),
  });
  const cycle = opts.billingCycle === 'annual' ? 'annual' : 'monthly';
  db.subscriptions.push({
    id: newId('sub'),
    workspaceId: wsId,
    planId: opts.planId || 'plan_foundation',
    billingCycle: cycle,
    status: 'active',
    currentPeriodEnd: isoDaysFromNow(cycle === 'annual' ? 365 : 30),
  });
  db.conversations.push({
    id: newId('conv'),
    workspaceId: wsId,
    channelType: 'internal',
    title: opts.channelTitle || 'General Team Operations',
  });
  return workspace;
}

/** Create a profile + their own workspace for a newly verified account. */
function provisionNewAccount(
  db: DatabaseState,
  opts: { id: string; email: string; fullName: string; avatarUrl?: string; workspaceName?: string }
) {
  const user = {
    id: opts.id,
    email: opts.email,
    fullName: opts.fullName,
    avatarUrl: opts.avatarUrl || '/src/assets/images/avatar_admin_user_1795368211943.jpg',
    jobTitle: 'Workspace Owner',
    phone: '',
    timezone: 'UTC',
    platformRole: 'user' as const,
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  db.profiles.push(user);
  db.credentials.push({ userId: user.id, passwordHash: hashPassword(randomPassword()) });
  const workspace = createWorkspaceForOwner(db, user.id, {
    name: (opts.workspaceName || '').trim() || `${opts.fullName}'s Workspace`,
    billingEmail: opts.email,
  });
  saveDb();
  mail(user.email, emails.welcome(user.fullName, workspace.name));
  return user;
}

/**
 * Make sure an email has a Supabase Auth account (for invited people), and return a
 * one-time code they can use to set their password. Returns undefined when Supabase
 * admin access is unavailable.
 */
// CSRF protection for cookie-authenticated API mutations
app.use('/api', (req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }
  const hasSessionCookie = Boolean(req.headers.cookie?.includes('structura_session='));
  if (!hasSessionCookie) {
    return next();
  }
  const xRequestedWith = req.headers['x-requested-with'];
  if (xRequestedWith === 'XMLHttpRequest') {
    return next();
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        return next();
      }
    } catch {
      // Fall through to 403
    }
  }
  return res.status(403).json({ error: 'Cross-site mutation blocked' });
});

// ---------------------------------------------------------------------------
// Public Website Endpoints
// ---------------------------------------------------------------------------
// Display currency: visitor country from IP geolocation + cached exchange rates (base NGN).
app.get('/api/public/currency', async (req, res) => {
  const country = countryFromRequest(req);
  const { rates, updatedAt, live } = await getRates();
  const detected = currencyForCountry(country);
  res.json({
    country,
    detectedCurrency: rates[detected] ? detected : BASE_CURRENCY,
    baseCurrency: BASE_CURRENCY,
    supported: SUPPORTED_CURRENCIES.filter((c) => rates[c]),
    rates,
    ratesUpdatedAt: updatedAt,
    ratesLive: live,
  });
});

app.get('/api/public/config', (_req, res) => {
  res.json(getPublicSupabaseConfig());
});

app.get('/api/public/plans', (_req, res) => {
  try {
    const db = getDb();
    return res.json({ plans: db.pricingPlans.filter((p) => p.isActive) });
  } catch {
    try {
      const seed = JSON.parse(
        fs.readFileSync(path.resolve(process.cwd(), 'data/structura-db.json'), 'utf8')
      ) as { pricingPlans?: Array<{ isActive?: boolean }> };
      return res.json({
        plans: (seed.pricingPlans || []).filter((plan) => plan.isActive !== false),
      });
    } catch {
      return res.json({ plans: [] });
    }
  }
});

app.post('/api/contact', (req, res) => {
  const { name, email, company, message, website } = req.body ?? {};
  // Honeypot: real visitors never fill the hidden "website" field; bots usually do.
  if (website) return res.status(201).json({ message: 'Thank you. Your inquiry has been recorded.' });
  if (
    !name ||
    !email ||
    !message ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim()) ||
    String(name).length > 120 ||
    String(email).length > 254 ||
    String(company ?? '').length > 160 ||
    String(message).length > 5000
  ) {
    return res.status(400).json({ error: 'Please provide a valid name, email, and message (up to 5,000 characters).' });
  }
  const db = getDb();
  const inquiry = {
    id: newId('inq'),
    name: String(name).trim(),
    email: String(email).trim(),
    company: String(company ?? '').trim(),
    message: String(message).trim(),
    createdAt: new Date().toISOString(),
  };
  db.contactInquiries.unshift(inquiry);
  saveDb();
  const superAdmins = db.profiles
    .filter((p) => p.platformRole === 'superadmin' && p.isActive)
    .map((p) => p.email);
  mail(Array.from(new Set([...superAdmins, ...superAdminEmails()])), emails.contactInquiryAdmin(inquiry));
  mail(inquiry.email, emails.contactAcknowledgement(inquiry.name));
  res.status(201).json({ inquiry, message: 'Thank you. Your inquiry has been recorded.' });
});

// ---------------------------------------------------------------------------
// Authentication & Profile Endpoints
// ---------------------------------------------------------------------------
function sanitizeHexColor(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  return null;
}

function sanitizeImageUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (trimmed === '') return '';
  if (trimmed.length > 2_000_000) return null;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^https:\/\/[^\s<>"]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\/(assets|src\/assets)\/[A-Za-z0-9._/-]+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function resolveWorkspacePlanState(workspaceId: string, isSuperAdmin = false) {
  const db = getDb();
  const workspace = db.workspaces.find((w) => w.id === workspaceId);
  const activeSubscription =
    db.subscriptions.find((s) => s.workspaceId === workspaceId) || null;
  const activePlan = activeSubscription
    ? db.pricingPlans.find((p) => p.id === activeSubscription.planId) ||
      db.pricingPlans[0] ||
      null
    : db.pricingPlans[0] || null;

  const baseFlags: PlanFeatureFlags = {
    ...(DEFAULT_PLAN_FEATURE_FLAGS[activePlan?.id || 'plan_foundation'] ||
      DEFAULT_PLAN_FEATURE_FLAGS.plan_foundation),
    ...(activePlan?.featureFlags || {}),
  };

  const mergedFlags: PlanFeatureFlags = {
    ...baseFlags,
    ...(workspace?.featureOverrides || {}),
  };

  if (isSuperAdmin) {
    return {
      activeSubscription,
      activePlan,
      planFeatures: {
        aiAssistant: true,
        crmPipeline: true,
        analytics: true,
        customBranding: true,
        customRoles: true,
        proInvoicing: true,
      } as PlanFeatureFlags,
    };
  }

  // If subscription is cancelled or suspended, lock premium tiers cleanly
  if (activeSubscription && activeSubscription.status === 'cancelled') {
    return {
      activeSubscription,
      activePlan,
      planFeatures: { ...DEFAULT_PLAN_FEATURE_FLAGS.plan_foundation },
    };
  }

  return {
    activeSubscription,
    activePlan,
    planFeatures: mergedFlags,
  };
}

function requirePlanFeature(feature: PlanFeatureKey, requiredPlan: string) {
  return (req: AuthedRequest, res: express.Response, next: express.NextFunction) => {
    if (!req.tenant) return res.status(401).json({ error: 'Authentication required' });
    const isSuperAdmin = req.tenant.user.platformRole === 'superadmin';
    const { planFeatures } = resolveWorkspacePlanState(req.tenant.workspace.id, isSuperAdmin);
    if (!planFeatures[feature]) {
      return res.status(402).json({
        error: `Upgrade to the ${requiredPlan} plan to unlock this feature.`,
        code: 'PLAN_UPGRADE_REQUIRED',
        feature,
        requiredPlan,
      });
    }
    next();
  };
}

function buildSessionPayload(userId: string, preferredWorkspaceId?: string) {
  const db = getDb();
  const user = db.profiles.find((p) => p.id === userId && p.isActive);
  if (!user) return null;

  const isSuperAdmin = user.platformRole === 'superadmin';

  if (isSuperAdmin) {
    const activeWorkspace =
      (preferredWorkspaceId
        ? db.workspaces.find((w) => w.id === preferredWorkspaceId)
        : undefined) || db.workspaces[0];
    if (!activeWorkspace) return null;

    const activeMembership = {
      id: `wm_super_${activeWorkspace.id}`,
      workspaceId: activeWorkspace.id,
      userId: user.id,
      roleKey: 'admin' as const,
      status: 'active' as const,
      joinedAt: user.createdAt,
    };

    const workspaces = db.workspaces.map((ws) => ({ ...ws, roleKey: 'admin' as const }));
    const { activeSubscription, activePlan, planFeatures } = resolveWorkspacePlanState(
      activeWorkspace.id,
      true
    );

    return {
      accessToken: createSessionToken(user.id),
      isSuperAdmin: true,
      user,
      activeWorkspace,
      activeMembership,
      permissions: ALL_PERMISSIONS,
      workspaces,
      clientRecordId: null,
      activeSubscription,
      activePlan,
      planFeatures,
    };
  }

  const memberships = db.workspaceMembers.filter(
    (m) => m.userId === user.id && m.status === 'active'
  );
  if (memberships.length === 0) return null;
  const activeMembership =
    (preferredWorkspaceId
      ? memberships.find((m) => m.workspaceId === preferredWorkspaceId)
      : undefined) || memberships[0];
  const activeWorkspace = db.workspaces.find((w) => w.id === activeMembership.workspaceId);
  if (!activeWorkspace) return null;
  const workspaces = memberships
    .map((m) => {
      const ws = db.workspaces.find((w) => w.id === m.workspaceId);
      if (!ws) return null;
      return { ...ws, roleKey: m.roleKey };
    })
    .filter(Boolean);
  const permissions = resolveMemberPermissions(activeWorkspace.id, activeMembership);
  const clientRecord =
    activeMembership.roleKey === 'client'
      ? db.clients.find(
          (c) => c.workspaceId === activeWorkspace.id && c.portalUserId === user.id
        )
      : undefined;
  const { activeSubscription, activePlan, planFeatures } = resolveWorkspacePlanState(
    activeWorkspace.id,
    false
  );

  return {
    accessToken: createSessionToken(user.id),
    isSuperAdmin: false,
    user,
    activeWorkspace,
    activeMembership,
    permissions,
    workspaces,
    clientRecordId: clientRecord?.id ?? null,
    activeSubscription,
    activePlan,
    planFeatures,
  };
}

app.get('/api/auth/session', (req, res) => {
  const ctx = getOptionalSessionUser(req);
  if (!ctx) {
    return res.json({ authenticated: false, session: null });
  }
  const payload = buildSessionPayload(ctx.user.id, ctx.preferredWorkspaceId);
  if (!payload) {
    return res.json({ authenticated: false, session: null });
  }
  res.json({ authenticated: true, session: payload });
});

app.get('/api/auth/me', requireWorkspace, (req: AuthedRequest, res) => {
  const payload = buildSessionPayload(req.tenant!.user.id, req.tenant!.workspace.id);
  if (!payload) return res.status(401).json({ error: 'Session invalid' });
  res.json(payload);
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const normalizedEmail = String(email).trim().toLowerCase().slice(0, 254);
  const lockedFor = loginLockedFor(normalizedEmail);
  if (lockedFor) return lockedResponse(res, lockedFor);
  const db = getDb();
  let user = db.profiles.find((p) => p.email.toLowerCase() === normalizedEmail);

  const sb = isServerSupabaseConfigured() ? freshAuthClient() : null;
  let authenticated = false;
  if (sb) {
    const { data, error } = await sb.auth.signInWithPassword({
      email: normalizedEmail,
      password: String(password),
    });
    if (!error && data.user) {
      authenticated = true;
      if (!user) {
        const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
        user = provisionNewAccount(db, {
          id: data.user.id,
          email: normalizedEmail,
          fullName: String(meta.full_name || normalizedEmail.split('@')[0]),
          workspaceName: typeof meta.workspace_name === 'string' ? meta.workspace_name : undefined,
        });
      }
    } else if (error && /not confirmed/i.test(error.message)) {
      return res.status(403).json({
        error: 'Please verify your email first. Enter the code we sent you.',
        code: 'EMAIL_NOT_CONFIRMED',
        email: normalizedEmail,
      });
    }
  }

  if (!authenticated) {
    // Local password check is for development/demo accounts only.
    const cred = user ? db.credentials.find((c) => c.userId === user!.id) : undefined;
    if (
      !localPasswordsAllowed() ||
      !user ||
      !cred ||
      !verifyPassword(String(password), cred.passwordHash)
    ) {
      recordLoginFailure(normalizedEmail);
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }
  }
  clearLoginFailures(normalizedEmail);

  if (!user || !user.isActive) {
    return res.status(403).json({ error: 'This account is deactivated.' });
  }
  applyPlatformRole(user);
  const payload = buildSessionPayload(user.id);
  if (!payload) {
    return res.status(403).json({ error: 'No active workspace membership found.' });
  }
  setSessionCookie(res, user.id, payload.activeWorkspace.id, req);
  res.json(payload);
});

app.post('/api/auth/demo-login', (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).json({ error: 'Not found' });
  }
  const { role } = req.body ?? {};
  const emailMap: Record<string, string> = {
    superadmin: 'superadmin@structura.ng',
    admin: 'amaka@zuriadvisory.ng',
    member: 'tunde@zuriadvisory.ng',
    client: 'chidinma@payflow.ng',
  };
  const targetEmail = emailMap[String(role || 'admin')] || emailMap.admin;
  const db = getDb();
  const user = db.profiles.find((p) => p.email === targetEmail);
  if (!user) return res.status(404).json({ error: 'Demo user not found' });
  const payload = buildSessionPayload(user.id, 'ws_zuri');
  if (!payload) return res.status(500).json({ error: 'Demo workspace missing' });
  setSessionCookie(res, user.id, payload.activeWorkspace.id, req);
  res.json(payload);
});

app.post('/api/auth/signup', async (req, res) => {
  const { fullName, email, password, workspaceName } = req.body ?? {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const signupPasswordIssue = passwordProblem(String(password || ''), normalizedEmail);
  if (
    !fullName ||
    !String(fullName).trim() ||
    String(fullName).length > 120 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
    signupPasswordIssue
  ) {
    if (signupPasswordIssue && fullName && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: signupPasswordIssue });
    }
    return res.status(400).json({
      error: 'Full name, a valid email, and a password of at least 8 characters are required.',
    });
  }
  const sb = freshAuthClient();
  if (!sb) {
    return res.status(503).json({ error: 'Sign-up is temporarily unavailable. Please try again later.' });
  }
  const db = getDb();
  if (db.profiles.some((p) => p.email.toLowerCase() === normalizedEmail)) {
    return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
  }
  const { data, error } = await sb.auth.signUp({
    email: normalizedEmail,
    password: String(password),
    options: {
      data: {
        full_name: String(fullName).trim(),
        workspace_name: String(workspaceName || '').trim(),
      },
      emailRedirectTo: `${appUrl()}/login`,
    },
  });
  if (error) {
    const rateLimited = /rate limit|too many/i.test(error.message);
    return res.status(rateLimited ? 429 : 400).json({
      error: rateLimited
        ? 'Too many attempts. Please wait a minute and try again.'
        : error.message,
    });
  }
  // Supabase returns a user with no identities when the email is already registered.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
  }
  if (data.session && data.user) {
    // Email confirmation disabled on the project: sign in straight away.
    const user = provisionNewAccount(db, {
      id: data.user.id,
      email: normalizedEmail,
      fullName: String(fullName).trim(),
      workspaceName: String(workspaceName || ''),
    });
    applyPlatformRole(user);
    const payload = buildSessionPayload(user.id);
    if (payload) {
      setSessionCookie(res, user.id, payload.activeWorkspace.id, req);
      return res.status(201).json(payload);
    }
  }
  res.status(202).json({
    pendingVerification: true,
    email: normalizedEmail,
    message: `We sent a 6-digit code to ${normalizedEmail}. Enter it to verify your email.`,
  });
});

app.post('/api/auth/verify-email', async (req, res) => {
  const { email, token } = req.body ?? {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const code = String(token || '').replace(/\s+/g, '');
  if (!normalizedEmail || !/^\d{6,10}$/.test(code)) {
    return res.status(400).json({ error: 'Enter the code from your email.' });
  }
  const sb = freshAuthClient();
  if (!sb) return res.status(503).json({ error: 'Verification is temporarily unavailable.' });
  let result = await sb.auth.verifyOtp({ email: normalizedEmail, token: code, type: 'email' });
  if (result.error) {
    result = await sb.auth.verifyOtp({ email: normalizedEmail, token: code, type: 'signup' });
  }
  if (result.error || !result.data.user) {
    return res.status(400).json({ error: 'That code is invalid or has expired. Request a new one.' });
  }
  const authUser = result.data.user;
  const db = getDb();
  let user = db.profiles.find((p) => p.email.toLowerCase() === normalizedEmail);
  if (!user) {
    const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
    user = provisionNewAccount(db, {
      id: authUser.id,
      email: normalizedEmail,
      fullName: String(meta.full_name || normalizedEmail.split('@')[0]),
      workspaceName: typeof meta.workspace_name === 'string' ? meta.workspace_name : undefined,
    });
  }
  if (!user.isActive) return res.status(403).json({ error: 'This account is deactivated.' });
  applyPlatformRole(user);
  const payload = buildSessionPayload(user.id);
  if (!payload) return res.status(403).json({ error: 'No active workspace membership found.' });
  setSessionCookie(res, user.id, payload.activeWorkspace.id, req);
  res.json(payload);
});

app.post('/api/auth/resend-code', async (req, res) => {
  const { email, purpose } = req.body ?? {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail.includes('@')) return res.status(400).json({ error: 'A valid email is required.' });
  const sb = freshAuthClient();
  if (!sb) return res.status(503).json({ error: 'Email codes are temporarily unavailable.' });
  const { error } =
    purpose === 'recovery'
      ? await sb.auth.resetPasswordForEmail(normalizedEmail, { redirectTo: `${appUrl()}/forgot-password` })
      : await sb.auth.resend({ type: 'signup', email: normalizedEmail });
  if (error && /rate limit|too many|seconds/i.test(error.message)) {
    return res.status(429).json({ error: 'Please wait a minute before requesting another code.' });
  }
  res.json({ ok: true, message: `If ${normalizedEmail} needs a code, a new one is on its way.` });
});

app.post('/api/auth/oauth-session', async (req, res) => {
  const { accessToken, workspaceName } = req.body ?? {};
  if (!accessToken || typeof accessToken !== 'string') {
    return res.status(400).json({ error: 'OAuth access token is required.' });
  }
  const verified = await verifySupabaseJwt(accessToken);
  if (!verified) {
    return res.status(401).json({ error: 'Unable to verify Google OAuth session.' });
  }

  let resolvedEmail = (verified.email || '').trim().toLowerCase();
  let resolvedName = '';
  let resolvedAvatar = '/src/assets/images/avatar_admin_user_1795368211943.jpg';

  const sbPublic = getSupabasePublicClient() || getSupabaseAdminClient();
  if (sbPublic) {
    try {
      const { data: userRes } = await sbPublic.auth.getUser(accessToken);
      if (userRes?.user) {
        if (userRes.user.email) {
          resolvedEmail = userRes.user.email.trim().toLowerCase();
        }
        const meta = (userRes.user.user_metadata || {}) as Record<string, unknown>;
        if (typeof meta.full_name === 'string' && meta.full_name.trim()) {
          resolvedName = meta.full_name.trim();
        } else if (typeof meta.name === 'string' && meta.name.trim()) {
          resolvedName = meta.name.trim();
        }
        if (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) {
          resolvedAvatar = meta.avatar_url.trim();
        } else if (typeof meta.picture === 'string' && meta.picture.trim()) {
          resolvedAvatar = meta.picture.trim();
        }
      }
    } catch {
      // Proceed with verified JWT claims
    }
  }

  if (!resolvedEmail) {
    return res.status(400).json({ error: 'Google account email was not returned.' });
  }

  const db = getDb();
  let user = db.profiles.find((p) => p.email.toLowerCase() === resolvedEmail);

  if (!user) {
    user = provisionNewAccount(db, {
      id: verified.sub || newId('usr'),
      email: resolvedEmail,
      fullName: resolvedName || resolvedEmail.split('@')[0],
      avatarUrl: resolvedAvatar,
      workspaceName: typeof workspaceName === 'string' ? workspaceName : undefined,
    });
  }
  applyPlatformRole(user);

  if (!user.isActive) {
    return res.status(403).json({ error: 'This account is deactivated.' });
  }

  const payload = buildSessionPayload(user.id);
  if (!payload) {
    return res.status(403).json({ error: 'No active workspace membership found.' });
  }
  setSessionCookie(res, user.id, payload.activeWorkspace.id, req);
  return res.json(payload);
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookies(res, req);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const { email } = req.body ?? {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail.includes('@')) return res.status(400).json({ error: 'Email is required.' });
  const genericMessage = `If an account exists for ${normalizedEmail}, we've emailed a 6-digit reset code.`;
  const sb = freshAuthClient();
  if (!sb) return res.status(503).json({ error: 'Password reset is temporarily unavailable.' });

  // Accounts created before Supabase Auth: give them an auth account so the code can be sent.
  const db = getDb();
  const profile = db.profiles.find((p) => p.email.toLowerCase() === normalizedEmail);
  const admin = isServerSupabaseAdminConfigured() ? getSupabaseAdminClient() : null;
  if (profile && admin) {
    const { error: createError } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password: randomPassword(),
      email_confirm: true,
      user_metadata: { full_name: profile.fullName },
    });
    if (createError && !/already|registered|exists/i.test(createError.message)) {
      console.error('[structura] forgot-password createUser:', createError.message);
    }
  }

  const { error } = await sb.auth.resetPasswordForEmail(normalizedEmail, {
    redirectTo: `${appUrl()}/forgot-password`,
  });
  if (error && /rate limit|too many|seconds/i.test(error.message)) {
    return res.status(429).json({ error: 'Please wait a minute before requesting another code.' });
  }
  if (error) console.error('[structura] resetPasswordForEmail:', error.message);
  res.json({ ok: true, message: genericMessage });
});

app.post('/api/auth/reset-password', async (req, res) => {
  const { email, token, password } = req.body ?? {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const code = String(token || '').replace(/\s+/g, '');
  if (!normalizedEmail || !/^\d{6,10}$/.test(code)) {
    return res.status(400).json({ error: 'Enter the code from your email.' });
  }
  const resetPasswordIssue = passwordProblem(String(password || ''), String(email || ''));
  if (resetPasswordIssue) {
    return res.status(400).json({ error: resetPasswordIssue });
  }
  const sb = freshAuthClient();
  const admin = isServerSupabaseAdminConfigured() ? getSupabaseAdminClient() : null;
  if (!sb || !admin) return res.status(503).json({ error: 'Password reset is temporarily unavailable.' });
  const { data, error } = await sb.auth.verifyOtp({ email: normalizedEmail, token: code, type: 'recovery' });
  if (error || !data.user) {
    return res.status(400).json({ error: 'That code is invalid or has expired. Request a new one.' });
  }
  const { error: updateError } = await admin.auth.admin.updateUserById(data.user.id, {
    password: String(password),
  });
  if (updateError) {
    return res.status(400).json({ error: updateError.message || 'Could not update your password.' });
  }
  const db = getDb();
  const profile = db.profiles.find((p) => p.email.toLowerCase() === normalizedEmail);
  if (!profile) {
    return res.json({ ok: true, message: 'Your password has been updated. You can now sign in.' });
  }
  const cred = db.credentials.find((c) => c.userId === profile.id);
  if (cred) {
    cred.passwordHash = hashPassword(String(password));
    cred.resetToken = undefined;
    cred.resetExpiresAt = undefined;
  }
  // A password reset signs the account out on every device.
  revokeUserSessions(profile);
  saveDb();
  mail(profile.email, emails.passwordChanged(profile.fullName));
  if (!profile.isActive) {
    return res.json({ ok: true, message: 'Your password has been updated.' });
  }
  applyPlatformRole(profile);
  const payload = buildSessionPayload(profile.id);
  if (!payload) {
    return res.json({ ok: true, message: 'Your password has been updated. You can now sign in.' });
  }
  setSessionCookie(res, profile.id, payload.activeWorkspace.id, req);
  res.json({ ok: true, message: 'Your password has been updated.', session: payload });
});

app.patch('/api/auth/profile', requireWorkspace, (req: AuthedRequest, res) => {
  const { fullName, jobTitle, phone, timezone, avatarUrl, preferredCurrency } = req.body ?? {};
  const db = getDb();
  const profile = db.profiles.find((p) => p.id === req.tenant!.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  if (typeof fullName === 'string' && fullName.trim()) profile.fullName = fullName.trim();
  if (typeof jobTitle === 'string') profile.jobTitle = jobTitle.trim();
  if (typeof phone === 'string') profile.phone = phone.trim();
  if (typeof timezone === 'string') profile.timezone = timezone.trim();
  if (typeof avatarUrl === 'string' && avatarUrl.trim()) profile.avatarUrl = avatarUrl.trim();
  if (preferredCurrency === null || preferredCurrency === '') profile.preferredCurrency = undefined;
  else if (preferredCurrency !== undefined) {
    if (!isSupportedCurrency(preferredCurrency)) return res.status(400).json({ error: 'Unsupported currency.' });
    profile.preferredCurrency = preferredCurrency;
  }
  saveDb();
  logAudit(req.tenant!.workspace.id, req.tenant!.user, 'PROFILE_UPDATED', 'profile', profile.id);
  res.json({ profile });
});

// ---------------------------------------------------------------------------
// Workspaces & Multi-Tenant Switching
// ---------------------------------------------------------------------------
app.post('/api/workspaces/switch', requireAuth, (req: AuthedRequest, res) => {
  const { workspaceId } = req.body ?? {};
  const db = getDb();
  const isSuperAdmin = req.auth!.user.platformRole === 'superadmin';
  if (isSuperAdmin) {
    const wsExists = db.workspaces.some((w) => w.id === workspaceId);
    if (!wsExists) return res.status(404).json({ error: 'Target workspace not found' });
  } else {
    const membership = db.workspaceMembers.find(
      (m) =>
        m.workspaceId === workspaceId &&
        m.userId === req.auth!.user.id &&
        m.status === 'active'
    );
    if (!membership) {
      return res.status(403).json({ error: 'Access denied to target workspace' });
    }
  }
  setSessionCookie(res, req.auth!.user.id, workspaceId, req);
  const payload = buildSessionPayload(req.auth!.user.id, workspaceId);
  res.json(payload);
});

app.post('/api/workspaces', requireAuth, (req: AuthedRequest, res) => {
  const { name, industry, website } = req.body ?? {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Workspace name is required' });
  }
  const db = getDb();
  const wsId = newId('ws');
  const roleAdminId = newId('role');
  const wsName = String(name).trim();
  db.workspaces.push({
    id: wsId,
    name: wsName,
    slug: `${wsName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.floor(Math.random() * 900 + 100)}`,
    industry: String(industry || 'Business Advisory').trim(),
    website: String(website || '').trim(),
    billingEmail: req.auth!.user.email,
    address: '',
    currency: 'NGN',
    ownerId: req.auth!.user.id,
    createdAt: new Date().toISOString(),
  });
  db.roles.push({
    id: roleAdminId,
    workspaceId: wsId,
    name: 'Workspace Admin',
    slug: 'admin',
    description: 'Full administrative control',
    isSystem: true,
    permissions: ALL_PERMISSIONS,
  });
  db.workspaceMembers.push({
    id: newId('wm'),
    workspaceId: wsId,
    userId: req.auth!.user.id,
    roleKey: 'admin',
    customRoleId: roleAdminId,
    status: 'active',
    joinedAt: new Date().toISOString(),
  });
  db.subscriptions.push({
    id: newId('sub'),
    workspaceId: wsId,
    planId: 'plan_foundation',
    billingCycle: 'monthly',
    status: 'active',
    currentPeriodEnd: '2026-12-22',
  });
  db.conversations.push({
    id: newId('conv'),
    workspaceId: wsId,
    channelType: 'internal',
    title: `${wsName} Team Channel`,
  });
  saveDb();
  setSessionCookie(res, req.auth!.user.id, wsId, req);
  res.status(201).json(buildSessionPayload(req.auth!.user.id, wsId));
});

app.patch(
  '/api/workspaces/current',
  requireWorkspace,
  requirePermission('settings.manage'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const ws = db.workspaces.find((w) => w.id === req.tenant!.workspace.id);
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });

    const {
      name,
      industry,
      website,
      billingEmail,
      address,
      currency,
      brandColor,
      logoUrl,
      invoiceProfile,
    } = req.body ?? {};

    const isSuperAdmin = req.tenant!.user.platformRole === 'superadmin';
    const { planFeatures } = resolveWorkspacePlanState(ws.id, isSuperAdmin);

    if ((brandColor !== undefined || logoUrl !== undefined) && !planFeatures.customBranding) {
      return res.status(402).json({
        error: 'Custom workspace brand colors and logo require the Growth or Scale plan.',
        code: 'PLAN_UPGRADE_REQUIRED',
        feature: 'customBranding',
        requiredPlan: 'Growth',
      });
    }

    if (brandColor !== undefined) {
      if (brandColor === '' || brandColor === null) {
        ws.brandColor = undefined;
      } else {
        const cleanHex = sanitizeHexColor(brandColor);
        if (!cleanHex) {
          return res.status(400).json({ error: 'Brand color must be a valid 6-digit hex code.' });
        }
        ws.brandColor = cleanHex;
      }
    }

    if (logoUrl !== undefined) {
      const cleanLogo = sanitizeImageUrl(logoUrl);
      if (cleanLogo === null) {
        return res.status(400).json({
          error: 'Logo must be a valid PNG, JPEG, or WebP image (max 1.5MB) or HTTPS URL.',
        });
      }
      ws.logoUrl = cleanLogo || undefined;
    }

    if (invoiceProfile && typeof invoiceProfile === 'object') {
      const nextProfile = {
        bankName: String(invoiceProfile.bankName ?? ws.invoiceProfile?.bankName ?? '').trim(),
        accountName: String(
          invoiceProfile.accountName ?? ws.invoiceProfile?.accountName ?? ws.name
        ).trim(),
        accountNumber: String(
          invoiceProfile.accountNumber ?? ws.invoiceProfile?.accountNumber ?? ''
        ).trim(),
        taxId: String(invoiceProfile.taxId ?? ws.invoiceProfile?.taxId ?? '').trim(),
        phone: String(invoiceProfile.phone ?? ws.invoiceProfile?.phone ?? '').trim(),
        invoicePrefix: String(
          invoiceProfile.invoicePrefix ?? ws.invoiceProfile?.invoicePrefix ?? 'INV'
        )
          .trim()
          .toUpperCase()
          .slice(0, 8),
        defaultNotes: String(
          invoiceProfile.defaultNotes ?? ws.invoiceProfile?.defaultNotes ?? ''
        ).trim(),
        signatureName: String(
          invoiceProfile.signatureName ?? ws.invoiceProfile?.signatureName ?? ''
        ).trim(),
        logoUrl: ws.invoiceProfile?.logoUrl,
      };
      if (invoiceProfile.logoUrl !== undefined) {
        const cleanInvLogo = sanitizeImageUrl(invoiceProfile.logoUrl);
        if (cleanInvLogo === null) {
          return res.status(400).json({
            error: 'Invoice logo must be a valid PNG, JPEG, or WebP image (max 1.5MB) or HTTPS URL.',
          });
        }
        nextProfile.logoUrl = cleanInvLogo || undefined;
      }
      ws.invoiceProfile = nextProfile;
    }

    if (typeof name === 'string' && name.trim()) ws.name = name.trim();
    if (typeof industry === 'string') ws.industry = industry.trim();
    if (typeof website === 'string') ws.website = website.trim();
    if (typeof billingEmail === 'string') ws.billingEmail = billingEmail.trim();
    if (typeof address === 'string') ws.address = address.trim();
    if (typeof currency === 'string' && currency.trim()) ws.currency = currency.trim();
    saveDb();
    logAudit(ws.id, req.tenant!.user, 'WORKSPACE_UPDATED', 'workspace', ws.id);
    const session = buildSessionPayload(req.tenant!.user.id, ws.id);
    res.json({ workspace: ws, session });
  }
);

// ---------------------------------------------------------------------------
// Clients & Onboarding Endpoints
// ---------------------------------------------------------------------------
app.get('/api/clients', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let clients = db.clients.filter((c) => c.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    clients = clients.filter((c) => c.id === req.tenant!.clientIdForPortal);
  }
  const team = db.workspaceMembers
    .filter((m) => m.workspaceId === wsId && m.roleKey !== 'client' && m.status === 'active')
    .map((m) => db.profiles.find((p) => p.id === m.userId))
    .filter(Boolean);
  res.json({ clients, team });
});

app.post(
  '/api/clients',
  requireWorkspace,
  requireInternalRole,
  requirePermission('clients.write'),
  (req: AuthedRequest, res) => {
    const {
      name,
      businessName,
      email,
      phone,
      website,
      businessDescription,
      businessGoals,
      priorities,
      assignedMemberId,
      internalNotes,
    } = req.body ?? {};
    if (!name || !businessName || !email) {
      return res.status(400).json({ error: 'Client name, business name, and email are required.' });
    }
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const client = {
      id: newId('cli'),
      workspaceId: wsId,
      name: String(name).trim(),
      businessName: String(businessName).trim(),
      email: String(email).trim(),
      phone: String(phone || '').trim(),
      website: String(website || '').trim(),
      businessDescription: String(businessDescription || '').trim(),
      businessGoals: String(businessGoals || '').trim(),
      priorities: String(priorities || '').trim(),
      status: 'onboarding' as const,
      onboardingStatus: 'not_started' as const,
      assignedMemberId: assignedMemberId || req.tenant!.user.id,
      internalNotes: String(internalNotes || '').trim(),
      createdAt: new Date().toISOString(),
    };
    db.clients.unshift(client);
    db.onboardingSubmissions.unshift({
      id: newId('onb'),
      workspaceId: wsId,
      clientId: client.id,
      currentStep: 1,
      responses: {
        companyOverview: businessDescription || '',
        targetAudience: '',
        primaryGoals: businessGoals || '',
        keyDeliverables: '',
        brandGuidelinesUrl: '',
        technicalContacts: `${name} (${email})`,
      },
      uploadedFiles: [],
      status: 'draft',
      reviewerNotes: '',
    });
    db.conversations.push({
      id: newId('conv'),
      workspaceId: wsId,
      channelType: 'client',
      title: `${client.businessName} — Client Channel`,
      clientId: client.id,
    });
    saveDb();
    logAudit(wsId, req.tenant!.user, 'CLIENT_CREATED', 'client', client.id, {
      businessName: client.businessName,
    });
    res.status(201).json({ client });
  }
);

app.patch(
  '/api/clients/:id',
  requireWorkspace,
  requireInternalRole,
  requirePermission('clients.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const client = db.clients.find((c) => c.id === req.params.id && c.workspaceId === wsId);
    if (!client) return res.status(404).json({ error: 'Client not found in workspace' });
    const fields = [
      'name',
      'businessName',
      'email',
      'phone',
      'website',
      'businessDescription',
      'businessGoals',
      'priorities',
      'status',
      'assignedMemberId',
      'internalNotes',
    ] as const;
    for (const key of fields) {
      if (req.body?.[key] !== undefined) {
        (client as unknown as Record<string, unknown>)[key] = req.body[key];
      }
    }
    saveDb();
    logAudit(wsId, req.tenant!.user, 'CLIENT_UPDATED', 'client', client.id);
    res.json({ client });
  }
);

app.get('/api/onboarding', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let submissions = db.onboardingSubmissions.filter((o) => o.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    submissions = submissions.filter((o) => o.clientId === req.tenant!.clientIdForPortal);
  }
  res.json({ submissions });
});

app.put('/api/onboarding/:clientId', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const clientId = String(req.params.clientId);
  if (
    req.tenant!.membership.roleKey === 'client' &&
    req.tenant!.clientIdForPortal !== clientId
  ) {
    return res.status(403).json({ error: 'Access denied to another client onboarding record' });
  }
  const client = db.clients.find((c) => c.id === clientId && c.workspaceId === wsId);
  if (!client) return res.status(404).json({ error: 'Client not found' });

  let submission = db.onboardingSubmissions.find(
    (o) => o.clientId === clientId && o.workspaceId === wsId
  );
  if (!submission) {
    submission = {
      id: newId('onb'),
      workspaceId: wsId,
      clientId,
      currentStep: 1,
      responses: {
        companyOverview: '',
        targetAudience: '',
        primaryGoals: '',
        keyDeliverables: '',
        brandGuidelinesUrl: '',
        technicalContacts: '',
      },
      uploadedFiles: [],
      status: 'draft',
      reviewerNotes: '',
    };
    db.onboardingSubmissions.unshift(submission);
  }

  const { currentStep, responses, uploadedFiles, submitFinal } = req.body ?? {};
  if (typeof currentStep === 'number') submission.currentStep = currentStep;
  if (responses && typeof responses === 'object') {
    submission.responses = { ...submission.responses, ...responses };
  }
  if (Array.isArray(uploadedFiles)) {
    submission.uploadedFiles = uploadedFiles;
  }
  if (submitFinal) {
    submission.status = 'submitted';
    submission.submittedAt = new Date().toISOString();
    client.onboardingStatus = 'submitted';
  } else if (submission.status === 'draft') {
    client.onboardingStatus = 'in_progress';
  }
  saveDb();
  logAudit(wsId, req.tenant!.user, submitFinal ? 'ONBOARDING_SUBMITTED' : 'ONBOARDING_SAVED', 'onboarding', submission.id);
  if (submitFinal) {
    for (const admin of workspaceAdmins(db, wsId)) {
      mail(
        admin.email,
        emails.onboardingSubmitted({
          adminName: admin.fullName,
          clientName: client.businessName || client.name,
          workspaceName: req.tenant!.workspace.name,
        })
      );
    }
  }
  res.json({ submission, client });
});

app.post(
  '/api/onboarding/:id/review',
  requireWorkspace,
  requireInternalRole,
  requirePermission('clients.write'),
  (req: AuthedRequest, res) => {
    const { decision, reviewerNotes } = req.body ?? {};
    if (decision !== 'approved' && decision !== 'changes_requested') {
      return res.status(400).json({ error: 'Decision must be approved or changes_requested' });
    }
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const submission = db.onboardingSubmissions.find(
      (o) => o.id === req.params.id && o.workspaceId === wsId
    );
    if (!submission) return res.status(404).json({ error: 'Onboarding submission not found' });
    submission.status = decision;
    submission.reviewerNotes = String(reviewerNotes || '').trim();
    submission.reviewedAt = new Date().toISOString();
    const client = db.clients.find((c) => c.id === submission.clientId && c.workspaceId === wsId);
    if (client) {
      client.onboardingStatus = decision;
      if (decision === 'approved') client.status = 'active';
    }
    saveDb();
    logAudit(wsId, req.tenant!.user, `ONBOARDING_${decision.toUpperCase()}`, 'onboarding', submission.id);
    if (client?.email) {
      mail(
        client.email,
        emails.onboardingReviewed({
          name: client.name,
          workspaceName: req.tenant!.workspace.name,
          approved: decision === 'approved',
          notes: submission.reviewerNotes,
        })
      );
    }
    res.json({ submission, client });
  }
);

// ---------------------------------------------------------------------------
// Projects Endpoints
// ---------------------------------------------------------------------------
app.get('/api/projects', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let projects = db.projects.filter((p) => p.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    projects = projects.filter((p) => p.clientId === req.tenant!.clientIdForPortal && !p.isArchived);
  }
  res.json({ projects });
});

// ---------------------------------------------------------------------------
// Assignment & date-range helpers (tasks and projects)
// ---------------------------------------------------------------------------
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Active internal (non-client) member ids of a workspace. */
function internalMemberIds(db: DatabaseState, wsId: string): Set<string> {
  return new Set(
    db.workspaceMembers
      .filter((m) => m.workspaceId === wsId && m.roleKey !== 'client' && m.status === 'active')
      .map((m) => m.userId)
  );
}

/** Reads an optional start date. Returns undefined to leave unchanged, '' to clear, or a YYYY-MM-DD. */
function readStartDate(raw: unknown): string | undefined | null {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return '';
  return typeof raw === 'string' && ISO_DAY.test(raw) ? raw : null;
}

function notifyProjectMembers(
  db: DatabaseState,
  project: { id: string; workspaceId: string; name: string; deadline: string; startDate?: string },
  newMemberIds: string[],
  actor: { id: string; fullName: string },
  workspaceName: string
) {
  for (const uid of newMemberIds) {
    if (uid === actor.id) continue;
    const member = db.profiles.find((p) => p.id === uid && p.isActive);
    if (!member) continue;
    db.notifications.unshift({
      id: newId('ntf'),
      workspaceId: project.workspaceId,
      userId: uid,
      category: 'project',
      title: `You were added to ${project.name}`,
      body: `${actor.fullName} added you to this project.`,
      isRead: false,
      createdAt: new Date().toISOString(),
    });
    mail(
      member.email,
      emails.projectAssigned({
        name: member.fullName,
        projectName: project.name,
        dueDate: project.startDate ? `${project.startDate} to ${project.deadline}` : project.deadline,
        assignerName: actor.fullName,
        workspaceName,
      })
    );
  }
}

app.post(
  '/api/projects',
  requireWorkspace,
  requireInternalRole,
  requirePermission('projects.write'),
  (req: AuthedRequest, res) => {
    const { name, description, clientId, status, priority, deadline, assigneeIds } = req.body ?? {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Project name is required' });
    }
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const members = internalMemberIds(db, wsId);
    const startDate = readStartDate(req.body?.startDate);
    if (startDate === null) return res.status(400).json({ error: 'Start date must be a valid date.' });
    if (deadline !== undefined && !ISO_DAY.test(String(deadline))) {
      return res.status(400).json({ error: 'Deadline must be a valid date.' });
    }
    if (startDate && deadline && startDate > String(deadline)) {
      return res.status(400).json({ error: 'The start date must be on or before the deadline.' });
    }
    const pickedIds = Array.isArray(assigneeIds)
      ? [...new Set(assigneeIds.map(String))].filter((id) => members.has(id))
      : [];
    const project = {
      id: newId('prj'),
      workspaceId: wsId,
      clientId: clientId || undefined,
      name: String(name).trim(),
      description: String(description || '').trim(),
      status: status || 'planning',
      priority: priority || 'medium',
      progress: status === 'completed' ? 100 : 10,
      startDate: startDate || undefined,
      deadline: deadline || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      assigneeIds: pickedIds.length ? pickedIds : [req.tenant!.user.id],
      isArchived: false,
      comments: [],
      attachments: [],
      createdAt: new Date().toISOString(),
    };
    db.projects.unshift(project);
    saveDb();
    logAudit(wsId, req.tenant!.user, 'PROJECT_CREATED', 'project', project.id, {
      name: project.name,
    });
    notifyProjectMembers(db, project, project.assigneeIds, req.tenant!.user, req.tenant!.workspace.name);
    saveDb();
    res.status(201).json({ project });
  }
);

app.patch(
  '/api/projects/:id',
  requireWorkspace,
  requireInternalRole,
  requirePermission('projects.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const project = db.projects.find((p) => p.id === req.params.id && p.workspaceId === wsId);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const startDate = readStartDate(req.body?.startDate);
    if (startDate === null) return res.status(400).json({ error: 'Start date must be a valid date.' });
    if (req.body?.deadline !== undefined && !ISO_DAY.test(String(req.body.deadline))) {
      return res.status(400).json({ error: 'Deadline must be a valid date.' });
    }
    const nextDeadline = req.body?.deadline !== undefined ? String(req.body.deadline) : project.deadline;
    const nextStart = startDate !== undefined ? startDate : project.startDate || '';
    if (nextStart && nextStart > nextDeadline) {
      return res.status(400).json({ error: 'The start date must be on or before the deadline.' });
    }
    const previousMembers = new Set(project.assigneeIds || []);
    const allowed = ['name', 'description', 'clientId', 'status', 'priority', 'progress', 'deadline', 'isArchived'] as const;
    for (const k of allowed) {
      if (req.body?.[k] !== undefined) {
        (project as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    if (startDate !== undefined) project.startDate = startDate || undefined;
    let added: string[] = [];
    if (Array.isArray(req.body?.assigneeIds)) {
      const members = internalMemberIds(db, wsId);
      project.assigneeIds = [...new Set<string>(req.body.assigneeIds.map((x: unknown) => String(x)))].filter((id) => members.has(id));
      added = project.assigneeIds.filter((id) => !previousMembers.has(id));
    }
    if (req.body?.status === 'completed') project.progress = 100;
    notifyProjectMembers(db, project, added, req.tenant!.user, req.tenant!.workspace.name);
    saveDb();
    logAudit(wsId, req.tenant!.user, 'PROJECT_UPDATED', 'project', project.id);
    res.json({ project });
  }
);

app.post('/api/projects/:id/comments', requireWorkspace, (req: AuthedRequest, res) => {
  const { body } = req.body ?? {};
  if (!body || !String(body).trim()) return res.status(400).json({ error: 'Comment text required' });
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const project = db.projects.find((p) => p.id === req.params.id && p.workspaceId === wsId);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (
    req.tenant!.membership.roleKey === 'client' &&
    project.clientId !== req.tenant!.clientIdForPortal
  ) {
    return res.status(403).json({ error: 'Access denied' });
  }
  project.comments.push({
    id: newId('pc'),
    authorName: req.tenant!.user.fullName,
    body: String(body).trim(),
    createdAt: new Date().toISOString(),
  });
  saveDb();
  res.status(201).json({ project });
});

// ---------------------------------------------------------------------------
// Tasks & Recurring Workflows Endpoints
// ---------------------------------------------------------------------------
app.get('/api/tasks', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let tasks = db.tasks.filter((t) => t.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    tasks = tasks.filter(
      (t) => t.clientVisible && t.clientId === req.tenant!.clientIdForPortal
    );
  }
  res.json({ tasks });
});

function notifyTaskAssignee(
  db: DatabaseState,
  task: { assigneeId?: string; title: string; projectId?: string; dueDate?: string; priority?: string },
  actor: { id: string; fullName: string },
  workspaceName: string
) {
  if (!task.assigneeId || task.assigneeId === actor.id) return;
  const assignee = db.profiles.find((p) => p.id === task.assigneeId && p.isActive);
  if (!assignee) return;
  const project = task.projectId ? db.projects.find((pr) => pr.id === task.projectId) : undefined;
  mail(
    assignee.email,
    emails.taskAssigned({
      name: assignee.fullName,
      taskTitle: task.title,
      projectName: project?.name,
      dueDate: task.dueDate,
      priority: task.priority,
      assignerName: actor.fullName,
      workspaceName,
    })
  );
}

app.post(
  '/api/tasks',
  requireWorkspace,
  requireInternalRole,
  requirePermission('tasks.write'),
  (req: AuthedRequest, res) => {
    const { title, description, projectId, clientId, status, priority, assigneeId, dueDate, clientVisible } =
      req.body ?? {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Task title is required' });
    }
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    if (assigneeId && !internalMemberIds(db, wsId).has(String(assigneeId))) {
      return res.status(400).json({ error: 'Pick an active team member to assign this task to.' });
    }
    const startDate = readStartDate(req.body?.startDate);
    if (startDate === null) return res.status(400).json({ error: 'Start date must be a valid date.' });
    if (dueDate !== undefined && !ISO_DAY.test(String(dueDate))) {
      return res.status(400).json({ error: 'Due date must be a valid date.' });
    }
    if (startDate && dueDate && startDate > String(dueDate)) {
      return res.status(400).json({ error: 'The start date must be on or before the due date.' });
    }
    const task = {
      id: newId('tsk'),
      workspaceId: wsId,
      projectId: projectId || undefined,
      clientId: clientId || undefined,
      title: String(title).trim(),
      description: String(description || '').trim(),
      status: status || 'todo',
      priority: priority || 'medium',
      assigneeId: assigneeId ? String(assigneeId) : req.tenant!.user.id,
      startDate: startDate || undefined,
      dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      clientVisible: Boolean(clientVisible),
      comments: [],
      attachments: [],
      createdAt: new Date().toISOString(),
    };
    db.tasks.unshift(task);
    saveDb();
    logAudit(wsId, req.tenant!.user, 'TASK_CREATED', 'task', task.id, { title: task.title });
    if (task.assigneeId !== req.tenant!.user.id) {
      db.notifications.unshift({
        id: newId('ntf'),
        workspaceId: wsId,
        userId: task.assigneeId,
        category: 'task',
        title: `New task: ${task.title}`,
        body: `${req.tenant!.user.fullName} assigned this task to you.`,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
      saveDb();
    }
    notifyTaskAssignee(db, task, req.tenant!.user, req.tenant!.workspace.name);
    res.status(201).json({ task });
  }
);

app.patch(
  '/api/tasks/:id',
  requireWorkspace,
  requireInternalRole,
  requirePermission('tasks.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const task = db.tasks.find((t) => t.id === req.params.id && t.workspaceId === wsId);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (req.body?.assigneeId && !internalMemberIds(db, wsId).has(String(req.body.assigneeId))) {
      return res.status(400).json({ error: 'Pick an active team member to assign this task to.' });
    }
    const startDate = readStartDate(req.body?.startDate);
    if (startDate === null) return res.status(400).json({ error: 'Start date must be a valid date.' });
    if (req.body?.dueDate !== undefined && !ISO_DAY.test(String(req.body.dueDate))) {
      return res.status(400).json({ error: 'Due date must be a valid date.' });
    }
    const nextDue = req.body?.dueDate !== undefined ? String(req.body.dueDate) : task.dueDate;
    const nextStart = startDate !== undefined ? startDate : task.startDate || '';
    if (nextStart && nextStart > nextDue) {
      return res.status(400).json({ error: 'The start date must be on or before the due date.' });
    }
    const previousAssignee = task.assigneeId;
    const fields = ['title', 'description', 'projectId', 'clientId', 'status', 'priority', 'assigneeId', 'dueDate', 'clientVisible'] as const;
    for (const k of fields) {
      if (req.body?.[k] !== undefined) {
        (task as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    if (startDate !== undefined) task.startDate = startDate || undefined;
    if (task.assigneeId && task.assigneeId !== previousAssignee && task.assigneeId !== req.tenant!.user.id) {
      db.notifications.unshift({
        id: newId('ntf'),
        workspaceId: wsId,
        userId: task.assigneeId,
        category: 'task',
        title: `New task: ${task.title}`,
        body: `${req.tenant!.user.fullName} assigned this task to you.`,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
    }
    saveDb();
    if (task.assigneeId && task.assigneeId !== previousAssignee) {
      notifyTaskAssignee(db, task, req.tenant!.user, req.tenant!.workspace.name);
    }
    res.json({ task });
  }
);

app.delete(
  '/api/tasks/:id',
  requireWorkspace,
  requireInternalRole,
  requirePermission('tasks.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const idx = db.tasks.findIndex((t) => t.id === req.params.id && t.workspaceId === wsId);
    if (idx === -1) return res.status(404).json({ error: 'Task not found' });
    db.tasks.splice(idx, 1);
    saveDb();
    res.json({ ok: true });
  }
);

app.post('/api/tasks/:id/comments', requireWorkspace, (req: AuthedRequest, res) => {
  const { body } = req.body ?? {};
  if (!body || !String(body).trim()) return res.status(400).json({ error: 'Comment text required' });
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const task = db.tasks.find((t) => t.id === req.params.id && t.workspaceId === wsId);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  task.comments.push({
    id: newId('tc'),
    authorName: req.tenant!.user.fullName,
    body: String(body).trim(),
    createdAt: new Date().toISOString(),
  });
  saveDb();
  res.status(201).json({ task });
});

app.get('/api/recurring', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const db = getDb();
  const rules = db.recurringTasks.filter((r) => r.workspaceId === req.tenant!.workspace.id);
  res.json({ rules });
});

app.post(
  '/api/recurring',
  requireWorkspace,
  requireInternalRole,
  requirePermission('tasks.write'),
  (req: AuthedRequest, res) => {
    const { title, description, projectId, clientId, cadence, intervalDays, priority, assigneeId, nextRunAt } =
      req.body ?? {};
    if (!title) return res.status(400).json({ error: 'Template title required' });
    const db = getDb();
    const rule = {
      id: newId('rec'),
      workspaceId: req.tenant!.workspace.id,
      projectId: projectId || undefined,
      clientId: clientId || undefined,
      title: String(title).trim(),
      description: String(description || '').trim(),
      cadence: cadence || 'weekly',
      intervalDays: Number(intervalDays || 7),
      priority: priority || 'medium',
      assigneeId: assigneeId || req.tenant!.user.id,
      nextRunAt: nextRunAt || '2026-11-30',
      active: true,
    };
    db.recurringTasks.unshift(rule);
    saveDb();
    res.status(201).json({ rule });
  }
);

app.post(
  '/api/recurring/:id/trigger',
  requireWorkspace,
  requireInternalRole,
  requirePermission('tasks.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const rule = db.recurringTasks.find((r) => r.id === req.params.id && r.workspaceId === wsId);
    if (!rule) return res.status(404).json({ error: 'Recurring template not found' });
    const task = {
      id: newId('tsk'),
      workspaceId: wsId,
      projectId: rule.projectId,
      clientId: rule.clientId,
      title: rule.title,
      description: rule.description,
      status: 'todo' as const,
      priority: rule.priority,
      assigneeId: rule.assigneeId,
      dueDate: rule.nextRunAt,
      clientVisible: false,
      comments: [],
      attachments: [],
      createdAt: new Date().toISOString(),
    };
    db.tasks.unshift(task);
    rule.lastGeneratedAt = new Date().toISOString().slice(0, 10);
    const nextDate = new Date(rule.nextRunAt || Date.now());
    nextDate.setDate(nextDate.getDate() + (rule.intervalDays || 7));
    rule.nextRunAt = nextDate.toISOString().slice(0, 10);
    saveDb();
    res.status(201).json({ task, rule });
  }
);

// ---------------------------------------------------------------------------
// SOPs & File Management Endpoints
// ---------------------------------------------------------------------------
app.get('/api/sops', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let sops = db.sops.filter((s) => s.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    sops = sops.filter((s) => s.status === 'published' && s.visibility === 'client');
  }
  res.json({ sops });
});

app.post(
  '/api/sops',
  requireWorkspace,
  requireInternalRole,
  requirePermission('sops.write'),
  (req: AuthedRequest, res) => {
    const { title, category, tags, content, status, visibility } = req.body ?? {};
    if (!title) return res.status(400).json({ error: 'SOP title is required' });
    const db = getDb();
    const sop = {
      id: newId('sop'),
      workspaceId: req.tenant!.workspace.id,
      title: String(title).trim(),
      category: String(category || 'Operations').trim(),
      tags: Array.isArray(tags) ? tags : [],
      content: String(content || '').trim(),
      status: status === 'published' ? ('published' as const) : ('draft' as const),
      visibility: visibility === 'client' ? ('client' as const) : ('internal' as const),
      authorId: req.tenant!.user.id,
      updatedAt: new Date().toISOString(),
    };
    db.sops.unshift(sop);
    saveDb();
    res.status(201).json({ sop });
  }
);

app.patch(
  '/api/sops/:id',
  requireWorkspace,
  requireInternalRole,
  requirePermission('sops.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const sop = db.sops.find(
      (s) => s.id === req.params.id && s.workspaceId === req.tenant!.workspace.id
    );
    if (!sop) return res.status(404).json({ error: 'SOP not found' });
    const fields = ['title', 'category', 'tags', 'content', 'status', 'visibility'] as const;
    for (const k of fields) {
      if (req.body?.[k] !== undefined) {
        (sop as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    sop.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ sop });
  }
);

app.delete(
  '/api/sops/:id',
  requireWorkspace,
  requireInternalRole,
  requirePermission('sops.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.sops.findIndex(
      (s) => s.id === req.params.id && s.workspaceId === req.tenant!.workspace.id
    );
    if (idx === -1) return res.status(404).json({ error: 'SOP not found' });
    db.sops.splice(idx, 1);
    saveDb();
    res.json({ ok: true });
  }
);

/** Clients see only their client-visible files; chat attachments follow the chat's visibility. */
function canAccessFile(db: DatabaseState, file: WorkspaceFile, tenant: NonNullable<AuthedRequest['tenant']>): boolean {
  if (file.workspaceId !== tenant.workspace.id) return false;
  if (file.conversationId) {
    const conv = db.conversations.find((c) => c.id === file.conversationId && c.workspaceId === file.workspaceId);
    return Boolean(conv && canSeeConversation(conv, tenant));
  }
  if (tenant.membership.roleKey === 'client') {
    return file.clientVisible && file.clientId === tenant.clientIdForPortal;
  }
  return true;
}

app.get('/api/files', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const files = db.files.filter(
    (f) => !f.conversationId && f.uploadStatus !== 'pending' && canAccessFile(db, f, req.tenant!)
  );
  res.json({ files, storage: storageMode(), maxBytes: MAX_FILE_BYTES });
});

/** Step 1 of an upload: create the record and hand back where to send the bytes. */
app.post('/api/files/upload', requireWorkspace, async (req: AuthedRequest, res) => {
  const { name, mimeType, sizeBytes, category, clientId, projectId, clientVisible, conversationId } =
    req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 200) : '';
  if (!cleanName) return res.status(400).json({ error: 'File name is required' });
  const size = Number(sizeBytes);
  if (!Number.isFinite(size) || size <= 0) return res.status(400).json({ error: 'That file looks empty.' });
  if (size > MAX_FILE_BYTES) return res.status(413).json({ error: 'Files can be up to 25 MB.' });
  const db = getDb();
  const tenant = req.tenant!;
  const wsId = tenant.workspace.id;
  const isClient = tenant.membership.roleKey === 'client';
  let convId: string | undefined;
  if (conversationId) {
    const conv = db.conversations.find((c) => c.id === String(conversationId) && c.workspaceId === wsId);
    if (!conv || !canSeeConversation(conv, tenant)) {
      return res.status(403).json({ error: 'You are not part of this conversation.' });
    }
    convId = conv.id;
  } else if (!tenant.permissions.includes('files.write')) {
    return res.status(403).json({ error: 'Permission denied: requires files.write' });
  }
  // Clean old abandoned uploads (older than a day).
  const dayAgo = Date.now() - 86400000;
  for (let i = db.files.length - 1; i >= 0; i--) {
    const f = db.files[i];
    if (f.uploadStatus === 'pending' && Date.parse(f.createdAt) < dayAgo) {
      if (f.storagePath) void removeStoredObject(f.storagePath);
      db.files.splice(i, 1);
    }
  }
  const id = newId('fil');
  const storagePath = buildStoragePath(wsId, id, cleanName);
  const mime = typeof mimeType === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(mimeType) ? mimeType : 'application/octet-stream';
  const file: WorkspaceFile = {
    id,
    workspaceId: wsId,
    clientId: (isClient ? tenant.clientIdForPortal : clientId) || undefined,
    projectId: projectId || undefined,
    conversationId: convId,
    name: cleanName,
    mimeType: mime,
    sizeBytes: size,
    category: convId ? 'Chat attachment' : String(category || 'Deliverable').trim().slice(0, 60),
    clientVisible: isClient ? true : Boolean(clientVisible),
    uploadedByName: tenant.user.fullName,
    uploadedById: tenant.user.id,
    previewText: '',
    storagePath,
    uploadStatus: 'pending',
    createdAt: new Date().toISOString(),
  };
  let upload: { url: string; local: boolean };
  try {
    if (storageMode() === 'supabase') {
      const target = await createUploadTarget(storagePath);
      upload = { url: target.signedUrl, local: false };
    } else {
      upload = { url: `/api/files/${id}/content?token=${signFileToken(id, 'upload', 900)}`, local: true };
    }
  } catch (err) {
    console.error('[files] upload target failed', err);
    return res.status(503).json({ error: 'File storage is not available right now. Please try again shortly.' });
  }
  db.files.unshift(file);
  saveDb();
  res.status(201).json({ file, upload });
});

/** Local dev only: receive the bytes (hosted uploads go straight to Supabase). */
app.put(
  '/api/files/:id/content',
  express.raw({ type: () => true, limit: MAX_FILE_BYTES + 1024 }),
  (req, res) => {
    if (storageMode() !== 'local') return res.status(404).json({ error: 'Not found' });
    if (!verifyFileToken(req.params.id, 'upload', String(req.query.token || ''))) {
      return res.status(403).json({ error: 'Upload link expired. Try again.' });
    }
    const db = getDb();
    const file = db.files.find((f) => f.id === req.params.id);
    if (!file?.storagePath || file.uploadStatus !== 'pending') return res.status(404).json({ error: 'Not found' });
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!bytes.length) return res.status(400).json({ error: 'Empty upload' });
    writeLocalObject(file.storagePath, bytes);
    res.json({ ok: true });
  }
);

/** Step 2: confirm the bytes arrived. */
app.post('/api/files/:id/complete', requireWorkspace, async (req: AuthedRequest, res) => {
  const db = getDb();
  const file = db.files.find((f) => f.id === req.params.id && f.workspaceId === req.tenant!.workspace.id);
  if (!file || file.uploadedById !== req.tenant!.user.id || !file.storagePath) {
    return res.status(404).json({ error: 'File not found' });
  }
  if (file.uploadStatus === 'ready') return res.json({ file });
  const stored = await confirmStoredObject(file.storagePath);
  if (!stored) return res.status(400).json({ error: "The upload didn't finish. Please try again." });
  if (stored.size > MAX_FILE_BYTES) {
    await removeStoredObject(file.storagePath);
    db.files.splice(db.files.indexOf(file), 1);
    saveDb();
    return res.status(413).json({ error: 'Files can be up to 25 MB.' });
  }
  if (stored.size > 0) file.sizeBytes = stored.size;
  file.uploadStatus = 'ready';
  saveDb();
  logAudit(file.workspaceId, req.tenant!.user, 'FILE_UPLOADED', 'file', file.id, { name: file.name });
  res.json({ file });
});

/** A short-lived link to view or download the real file. */
app.get('/api/files/:id/open', requireWorkspace, async (req: AuthedRequest, res) => {
  const db = getDb();
  const file = db.files.find((f) => f.id === req.params.id && f.workspaceId === req.tenant!.workspace.id);
  if (!file || !canAccessFile(db, file, req.tenant!)) return res.status(404).json({ error: 'File not found' });
  if (!file.storagePath || file.uploadStatus !== 'ready') {
    return res.status(404).json({
      error: "The original file wasn't stored. Upload it again to view it.",
      code: 'FILE_NOT_STORED',
    });
  }
  const download = req.query.download === '1';
  try {
    const url =
      storageMode() === 'supabase'
        ? await createViewUrl(file.storagePath, download ? file.name : undefined)
        : `/api/files/${file.id}/content?token=${signFileToken(file.id, 'view')}${download ? '&download=1' : ''}`;
    res.json({ url, name: file.name, mimeType: file.mimeType, sizeBytes: file.sizeBytes });
  } catch (err) {
    console.error('[files] open failed', err);
    res.status(503).json({ error: 'Could not open the file right now. Please try again.' });
  }
});

/** Local dev only: serve the bytes for a signed view link. */
app.get('/api/files/:id/content', (req, res) => {
  if (storageMode() !== 'local') return res.status(404).json({ error: 'Not found' });
  if (!verifyFileToken(req.params.id, 'view', String(req.query.token || ''))) {
    return res.status(403).json({ error: 'Link expired' });
  }
  const file = getDb().files.find((f) => f.id === req.params.id);
  const full = file?.storagePath ? localObjectPath(file.storagePath) : null;
  if (!file || !full) return res.status(404).json({ error: 'Not found' });
  res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const disposition = req.query.download === '1' ? 'attachment' : 'inline';
  res.setHeader('Content-Disposition', `${disposition}; filename="${file.name.replace(/[^\w.\- ]+/g, '_')}"`);
  res.sendFile(full);
});

app.patch('/api/files/:id', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const db = getDb();
  const file = db.files.find(
    (f) => f.id === req.params.id && f.workspaceId === req.tenant!.workspace.id && !f.conversationId
  );
  if (!file) return res.status(404).json({ error: 'File not found' });
  if (typeof req.body?.name === 'string' && req.body.name.trim()) file.name = req.body.name.trim().slice(0, 200);
  if (typeof req.body?.clientVisible === 'boolean') file.clientVisible = req.body.clientVisible;
  if (typeof req.body?.category === 'string') file.category = req.body.category.slice(0, 60);
  saveDb();
  res.json({ file });
});

app.delete(
  '/api/files/:id',
  requireWorkspace,
  requireInternalRole,
  requirePermission('files.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.files.findIndex(
      (f) => f.id === req.params.id && f.workspaceId === req.tenant!.workspace.id
    );
    if (idx === -1) return res.status(404).json({ error: 'File not found' });
    const [removed] = db.files.splice(idx, 1);
    if (removed.storagePath) void removeStoredObject(removed.storagePath);
    saveDb();
    res.json({ ok: true });
  }
);

// ---------------------------------------------------------------------------
// Real-Time Ready Chat & Calendar Endpoints
// ---------------------------------------------------------------------------
/** Who can see a conversation: clients only their own client channel; direct chats only their members. */
function canSeeConversation(
  conv: { channelType: string; clientId?: string; memberIds?: string[] },
  tenant: NonNullable<AuthedRequest['tenant']>
): boolean {
  if (tenant.membership.roleKey === 'client') {
    return conv.channelType === 'client' && conv.clientId === tenant.clientIdForPortal;
  }
  if (conv.channelType === 'direct') return Boolean(conv.memberIds?.includes(tenant.user.id));
  return true;
}

app.get('/api/chat', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const conversations = db.conversations.filter(
    (c) => c.workspaceId === wsId && canSeeConversation(c, req.tenant!)
  );
  const convIds = new Set(conversations.map((c) => c.id));
  const messages = db.messages.filter(
    (m) => m.workspaceId === wsId && convIds.has(m.conversationId)
  );
  // People you can start a direct chat with (internal team only).
  const people =
    req.tenant!.membership.roleKey === 'client'
      ? []
      : [...internalMemberIds(db, wsId)]
          .map((id) => db.profiles.find((p) => p.id === id && p.isActive))
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
          .map((p) => ({ id: p.id, fullName: p.fullName, email: p.email, avatarUrl: p.avatarUrl, jobTitle: p.jobTitle }));
  res.json({ conversations, messages, people });
});

/** Open (or reuse) a private chat with one or more teammates. */
app.post('/api/chat/direct', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const me = req.tenant!.user.id;
  const members = internalMemberIds(db, wsId);
  const raw: unknown[] = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
  const others = [...new Set(raw.map((x) => String(x)))].filter((id) => id !== me && members.has(id));
  if (others.length === 0) return res.status(400).json({ error: 'Pick at least one teammate to message.' });
  if (others.length > 20) return res.status(400).json({ error: 'A private chat can have up to 20 people.' });
  const memberIds = [me, ...others].sort();
  const key = memberIds.join(',');
  const existing = db.conversations.find(
    (c) => c.workspaceId === wsId && c.channelType === 'direct' && (c.memberIds || []).slice().sort().join(',') === key
  );
  if (existing) return res.json({ conversation: existing, created: false });
  // Empty title = each member sees the other members' names.
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
  const conversation = {
    id: newId('cnv'),
    workspaceId: wsId,
    channelType: 'direct' as const,
    title,
    memberIds,
    createdBy: me,
    createdAt: new Date().toISOString(),
  };
  db.conversations.push(conversation);
  saveDb();
  res.status(201).json({ conversation, created: true });
});

app.post('/api/chat/:id/read', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const conv = db.conversations.find((c) => c.id === req.params.id && c.workspaceId === wsId);
  if (!conv || !canSeeConversation(conv, req.tenant!)) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  const me = req.tenant!.user.id;
  let changed = false;
  for (const m of db.messages) {
    if (m.conversationId === conv.id && !m.readBy.includes(me)) {
      m.readBy.push(me);
      changed = true;
    }
  }
  if (changed) saveDb();
  res.json({ ok: true });
});

app.post('/api/chat/messages', requireWorkspace, (req: AuthedRequest, res) => {
  const { conversationId, body, attachmentName, attachmentFileId } = req.body ?? {};
  const text = typeof body === 'string' ? body.trim().slice(0, 5000) : '';
  if (!conversationId || (!text && !attachmentFileId)) {
    return res.status(400).json({ error: 'Write a message first.' });
  }
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const conv = db.conversations.find(
    (c) => c.id === conversationId && c.workspaceId === wsId
  );
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });
  if (!canSeeConversation(conv, req.tenant!)) {
    return res.status(403).json({ error: 'You are not part of this conversation.' });
  }
  let attachment: { attachmentName?: string; attachmentFileId?: string } = {};
  if (attachmentFileId) {
    const file = db.files.find((f) => f.id === String(attachmentFileId) && f.workspaceId === wsId);
    if (!file) return res.status(400).json({ error: 'Attachment not found.' });
    attachment = { attachmentName: file.name, attachmentFileId: file.id };
  } else if (attachmentName) {
    attachment = { attachmentName: String(attachmentName).slice(0, 200) };
  }
  const me = req.tenant!.user;
  const msg = {
    id: newId('msg'),
    workspaceId: wsId,
    conversationId: conv.id,
    senderId: me.id,
    senderName: me.fullName,
    body: text,
    ...attachment,
    readBy: [me.id],
    createdAt: new Date().toISOString(),
  };
  db.messages.push(msg);
  // Private chats: one unread notification per conversation per person.
  if (conv.channelType === 'direct') {
    const notifTitle = `New message from ${me.fullName.split(' ')[0]}`;
    for (const uid of conv.memberIds || []) {
      if (uid === me.id) continue;
      const pending = db.notifications.find(
        (n) => n.userId === uid && n.workspaceId === wsId && !n.isRead && n.category === `chat:${conv.id}`
      );
      if (pending) {
        pending.title = notifTitle;
        pending.body = (text || `Sent ${attachment.attachmentName}`).slice(0, 160);
        pending.createdAt = msg.createdAt;
        continue;
      }
      db.notifications.unshift({
        id: newId('ntf'),
        workspaceId: wsId,
        userId: uid,
        category: `chat:${conv.id}`,
        title: notifTitle,
        body: (text || `Sent ${attachment.attachmentName}`).slice(0, 160),
        isRead: false,
        createdAt: msg.createdAt,
      });
    }
  }
  saveDb();
  res.status(201).json({ message: msg });
});

// ---------------------------------------------------------------------------
// Calendar (synced to the organization's Google Calendar when connected)
// ---------------------------------------------------------------------------
const MEET_EVENT_TYPES = new Set(['meeting', 'client_booking']);
const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function isValidTimeZone(tz?: string) {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Push one Structura event to Google. Records the outcome on the event; never throws. */
async function syncEventToGoogle(db: DatabaseState, event: CalendarEvent, actor: { timezone?: string }) {
  const ws = db.workspaces.find((w) => w.id === event.workspaceId);
  if (!ws || !isGoogleConfigured()) {
    event.syncStatus = 'not_connected';
    return;
  }
  const client = event.clientId ? db.clients.find((c) => c.id === event.clientId && c.workspaceId === ws.id) : undefined;
  const teamEmails = (event.attendeeIds || [])
    .filter((id) => db.workspaceMembers.some((m) => m.workspaceId === ws.id && m.userId === id && m.status === 'active'))
    .map((id) => db.profiles.find((p) => p.id === id)?.email)
    .filter((e): e is string => Boolean(e));
  const attendees = [...teamEmails, ...(client?.email ? [client.email] : [])].filter((e) => isDeliverableAddress(e));
  const link = /^https?:\/\//.test(event.locationOrLink) ? event.locationOrLink : '';
  const description = [
    event.notes,
    client ? `Client: ${client.businessName}` : '',
    `Scheduled in Structura · ${appUrl()}/workspace/calendar`,
  ]
    .filter(Boolean)
    .join('\n\n');
  try {
    const result = await upsertGoogleEvent(
      ws.id,
      {
        id: event.id,
        title: event.title,
        description,
        startAt: event.startAt,
        endAt: event.endAt,
        timeZone: isValidTimeZone(actor.timezone) ? actor.timezone! : 'UTC',
        location: link && link === event.meetUrl ? undefined : event.locationOrLink,
        attendees,
        withMeet: event.addMeet ?? MEET_EVENT_TYPES.has(event.eventType),
      },
      event.googleEventId
    );
    if (!result) {
      event.syncStatus = 'not_connected';
      return;
    }
    event.googleEventId = result.googleEventId;
    event.googleHtmlLink = result.htmlLink;
    if (result.meetUrl) {
      const hadPlaceholder = !link || event.locationOrLink === event.meetUrl;
      event.meetUrl = result.meetUrl;
      if (hadPlaceholder) event.locationOrLink = result.meetUrl;
    }
    event.syncStatus = 'synced';
    event.syncError = undefined;
    event.syncedAt = new Date().toISOString();
  } catch (err) {
    if (err instanceof GoogleReauthError) {
      event.syncStatus = 'needs_reauth';
      event.syncError = 'Google access expired. Reconnect Google Calendar in Settings.';
    } else {
      event.syncStatus = 'failed';
      event.syncError = err instanceof Error ? err.message.slice(0, 200) : 'Google Calendar sync failed.';
      console.error('[structura] Google Calendar sync failed:', event.syncError);
    }
  }
}

function readEventFields(body: Record<string, unknown>) {
  const out: Partial<CalendarEvent> = {};
  if (typeof body.title === 'string') out.title = body.title.trim().slice(0, 200);
  if (typeof body.startAt === 'string' && LOCAL_DATETIME.test(body.startAt)) out.startAt = body.startAt;
  if (typeof body.endAt === 'string' && LOCAL_DATETIME.test(body.endAt)) out.endAt = body.endAt;
  if (typeof body.locationOrLink === 'string') out.locationOrLink = body.locationOrLink.trim().slice(0, 500);
  if (typeof body.notes === 'string') out.notes = body.notes.trim().slice(0, 4000);
  if (typeof body.addMeet === 'boolean') out.addMeet = body.addMeet;
  if (Array.isArray(body.attendeeIds)) out.attendeeIds = body.attendeeIds.filter((v): v is string => typeof v === 'string').slice(0, 50);
  return out;
}

app.get('/api/calendar', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let events = db.calendarEvents.filter((e) => e.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    events = events.filter((e) => e.clientId === req.tenant!.clientIdForPortal);
  }
  res.json({ events });
});

app.post('/api/calendar', requireWorkspace, async (req: AuthedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const fields = readEventFields(body);
  if (!fields.title || !fields.startAt) return res.status(400).json({ error: 'Event title and start time required' });
  if (fields.endAt && fields.endAt < fields.startAt) return res.status(400).json({ error: 'The event must end after it starts.' });
  const db = getDb();
  const { workspace, membership, user } = req.tenant!;
  const isClientUser = membership.roleKey === 'client';
  const clientId = isClientUser ? req.tenant!.clientIdForPortal : typeof body.clientId === 'string' ? body.clientId : undefined;
  const validTypes = ['meeting', 'client_booking', 'task_deadline', 'project_milestone'];
  const event: CalendarEvent = {
    id: newId('evt'),
    workspaceId: workspace.id,
    title: fields.title,
    eventType: isClientUser
      ? 'client_booking'
      : validTypes.includes(String(body.eventType))
        ? (body.eventType as CalendarEvent['eventType'])
        : 'meeting',
    startAt: fields.startAt,
    endAt: fields.endAt || fields.startAt,
    clientId: clientId && db.clients.some((c) => c.id === clientId && c.workspaceId === workspace.id) ? clientId : undefined,
    projectId: typeof body.projectId === 'string' ? body.projectId : undefined,
    locationOrLink: fields.locationOrLink || '',
    notes: fields.notes || '',
    attendeeIds: isClientUser ? [] : fields.attendeeIds,
    addMeet: fields.addMeet,
  };
  await syncEventToGoogle(db, event, user);
  db.calendarEvents.unshift(event);
  saveDb();
  res.status(201).json({ event });
});

app.patch('/api/calendar/:id', requireWorkspace, requireInternalRole, async (req: AuthedRequest, res) => {
  const db = getDb();
  const event = db.calendarEvents.find((e) => e.id === req.params.id && e.workspaceId === req.tenant!.workspace.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });
  const body = (req.body ?? {}) as Record<string, unknown>;
  const fields = readEventFields(body);
  if (body.title !== undefined && !fields.title) return res.status(400).json({ error: 'Event title is required.' });
  Object.assign(event, fields);
  if (typeof body.clientId === 'string') {
    event.clientId = db.clients.some((c) => c.id === body.clientId && c.workspaceId === event.workspaceId)
      ? body.clientId
      : undefined;
  }
  if (event.endAt < event.startAt) return res.status(400).json({ error: 'The event must end after it starts.' });
  await syncEventToGoogle(db, event, req.tenant!.user);
  saveDb();
  res.json({ event });
});

app.post('/api/calendar/:id/sync', requireWorkspace, requireInternalRole, async (req: AuthedRequest, res) => {
  const db = getDb();
  const event = db.calendarEvents.find((e) => e.id === req.params.id && e.workspaceId === req.tenant!.workspace.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });
  await syncEventToGoogle(db, event, req.tenant!.user);
  saveDb();
  res.json({ event });
});

app.delete('/api/calendar/:id', requireWorkspace, requireInternalRole, async (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.calendarEvents.findIndex(
    (e) => e.id === req.params.id && e.workspaceId === req.tenant!.workspace.id
  );
  if (idx === -1) return res.status(404).json({ error: 'Event not found' });
  const event = db.calendarEvents[idx];
  let googleWarning: string | undefined;
  if (event.googleEventId && isGoogleConfigured()) {
    try {
      await deleteGoogleEvent(event.workspaceId, event.googleEventId);
    } catch (err) {
      googleWarning =
        err instanceof GoogleReauthError
          ? 'Removed from Structura. Reconnect Google to remove it from Google Calendar too.'
          : 'Removed from Structura, but Google Calendar could not be updated. Delete it there manually.';
    }
  }
  db.calendarEvents.splice(idx, 1);
  saveDb();
  res.json({ ok: true, warning: googleWarning });
});

// ---------------------------------------------------------------------------
// Google Calendar connection (per organization)
// ---------------------------------------------------------------------------
const GOOGLE_NONCE_COOKIE = 'structura_google_nonce';

function canManageGoogle(req: AuthedRequest) {
  return req.tenant!.membership.roleKey === 'admin' || req.tenant!.user.platformRole === 'superadmin';
}

app.get('/api/integrations/google', requireWorkspace, requireInternalRole, async (req: AuthedRequest, res) => {
  const ws = req.tenant!.workspace;
  const canManage = canManageGoogle(req);
  const configured = isGoogleConfigured();
  let connection = null;
  let lookupError: string | undefined;
  if (configured) {
    try {
      connection = await getGoogleConnection(ws.id);
    } catch (err) {
      lookupError = err instanceof Error ? err.message : 'Could not check the Google connection.';
    }
  }
  const reminder = ws.googleReminder || {};
  const createdMs = Date.parse(ws.createdAt);
  const showReminder =
    canManage &&
    configured &&
    !connection &&
    !lookupError &&
    !reminder.dismissedAt &&
    !(reminder.snoozedUntil && Date.parse(reminder.snoozedUntil) > Date.now()) &&
    Number.isFinite(createdMs) &&
    Date.now() - createdMs >= 24 * 60 * 60_000;
  res.json({
    configured,
    canManage,
    ...(canManage && !configured ? { missing: googleMissingConfig(), redirectUri: googleRedirectUri() } : {}),
    connection: connection
      ? { email: connection.googleEmail, status: connection.status, connectedAt: connection.connectedAt }
      : null,
    showReminder,
    error: lookupError,
  });
});

app.post('/api/integrations/google/connect', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  if (!canManageGoogle(req)) return res.status(403).json({ error: 'Only workspace admins can connect Google Calendar.' });
  if (!isGoogleConfigured()) {
    return res.status(503).json({ error: 'Google Calendar is not set up on this server yet.', code: 'GOOGLE_NOT_CONFIGURED' });
  }
  const nonce = crypto.randomBytes(16).toString('base64url');
  const secure = String(req.headers['x-forwarded-proto'] || req.protocol).includes('https');
  res.cookie(GOOGLE_NONCE_COOKIE, nonce, { httpOnly: true, sameSite: 'lax', secure, path: '/api/integrations/google', maxAge: 10 * 60_000 });
  const state = createOAuthState({ workspaceId: req.tenant!.workspace.id, userId: req.tenant!.user.id, nonce });
  res.json({ url: googleAuthUrl(state, req.tenant!.user.email) });
});

app.get('/api/integrations/google/callback', async (req, res) => {
  const back = (result: string, reason?: string) =>
    res.redirect(`/workspace/settings?google=${result}${reason ? `&reason=${encodeURIComponent(reason)}` : ''}`);
  if (req.query.error) return back('cancelled', String(req.query.error));
  const state = readOAuthState(String(req.query.state || ''));
  const nonce = parseCookies(req)[GOOGLE_NONCE_COOKIE];
  res.clearCookie(GOOGLE_NONCE_COOKIE, { path: '/api/integrations/google' });
  if (!state || !nonce || nonce !== state.nonce) return back('error', 'This sign-in link expired. Please try again.');
  const db = getDb();
  const user = db.profiles.find((p) => p.id === state.userId && p.isActive);
  const isAdmin =
    user?.platformRole === 'superadmin' ||
    db.workspaceMembers.some(
      (m) => m.workspaceId === state.workspaceId && m.userId === state.userId && m.status === 'active' && m.roleKey === 'admin'
    );
  if (!user || !isAdmin) return back('error', 'Only workspace admins can connect Google Calendar.');
  try {
    const { email } = await completeGoogleConnection({ code: String(req.query.code || ''), workspaceId: state.workspaceId, userId: user.id });
    const ws = db.workspaces.find((w) => w.id === state.workspaceId);
    if (ws) logAudit(ws.id, user, 'GOOGLE_CALENDAR_CONNECTED', 'workspace', ws.id, { googleEmail: email });
    saveDb();
    return back('connected');
  } catch (err) {
    console.error('[structura] Google connect failed:', err instanceof Error ? err.message : err);
    return back('error', err instanceof Error ? err.message.slice(0, 160) : 'Google sign-in failed.');
  }
});

app.post('/api/integrations/google/disconnect', requireWorkspace, requireInternalRole, async (req: AuthedRequest, res) => {
  if (!canManageGoogle(req)) return res.status(403).json({ error: 'Only workspace admins can disconnect Google Calendar.' });
  try {
    await disconnectGoogle(req.tenant!.workspace.id);
  } catch (err) {
    return res.status(502).json({ error: err instanceof Error ? err.message : 'Could not disconnect Google.' });
  }
  logAudit(req.tenant!.workspace.id, req.tenant!.user, 'GOOGLE_CALENDAR_DISCONNECTED', 'workspace', req.tenant!.workspace.id);
  saveDb();
  res.json({ ok: true });
});

app.post('/api/integrations/google/reminder', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  if (!canManageGoogle(req)) return res.status(403).json({ error: 'Only workspace admins can change this.' });
  const db = getDb();
  const ws = db.workspaces.find((w) => w.id === req.tenant!.workspace.id);
  if (!ws) return res.status(404).json({ error: 'Workspace not found.' });
  const action = req.body?.action;
  ws.googleReminder = ws.googleReminder || {};
  if (action === 'dismiss') ws.googleReminder.dismissedAt = new Date().toISOString();
  else if (action === 'snooze') ws.googleReminder.snoozedUntil = new Date(Date.now() + 3 * 86_400_000).toISOString();
  else return res.status(400).json({ error: 'Unknown action.' });
  saveDb();
  res.json({ ok: true, googleReminder: ws.googleReminder });
});

// ---------------------------------------------------------------------------
// Staff seats & Time Attendance
// ---------------------------------------------------------------------------

/** Staff = admins and team members. Clients never use a seat. */
function isStaffRole(roleKey: string) {
  return roleKey === 'admin' || roleKey === 'member';
}

function workspaceSeatLimit(workspaceId: string): { limit: number | null; planName: string | null } {
  const { activePlan } = resolveWorkspacePlanState(workspaceId);
  const limit = Number(activePlan?.seatLimit);
  return {
    limit: Number.isFinite(limit) && limit > 0 ? limit : null,
    planName: activePlan?.name || null,
  };
}

/** Staff memberships that hold a seat (everything except deactivated), oldest first, owner first. */
function seatHoldingStaff(workspaceId: string) {
  const db = getDb();
  const ownerId = db.workspaces.find((w) => w.id === workspaceId)?.ownerId;
  return db.workspaceMembers
    .filter((m) => m.workspaceId === workspaceId && isStaffRole(m.roleKey) && m.status !== 'deactivated')
    .sort((a, b) => {
      if (a.userId === ownerId) return -1;
      if (b.userId === ownerId) return 1;
      return a.joinedAt.localeCompare(b.joinedAt);
    });
}

function seatLimitError(workspaceId: string): string | null {
  const { limit, planName } = workspaceSeatLimit(workspaceId);
  if (limit === null) return null;
  if (seatHoldingStaff(workspaceId).length >= limit) {
    return `Your ${planName || 'current'} plan includes ${limit} staff seat${limit === 1 ? '' : 's'} and all are in use. Deactivate a team member or upgrade your plan to add more staff.`;
  }
  return null;
}

/**
 * Staff allowed to clock in: active staff within the plan's seat limit.
 * If a workspace has more staff than seats (e.g. after a downgrade), the
 * owner and the earliest-joined staff keep access.
 */
function attendanceEligibleUserIds(workspaceId: string): Set<string> {
  const { limit } = workspaceSeatLimit(workspaceId);
  const active = seatHoldingStaff(workspaceId).filter((m) => m.status === 'active');
  return new Set((limit === null ? active : active.slice(0, limit)).map((m) => m.userId));
}

function attendanceRecords() {
  const db = getDb();
  if (!Array.isArray(db.attendanceRecords)) db.attendanceRecords = [];
  return db.attendanceRecords;
}

function recordMinutes(rec: { clockInAt: string; clockOutAt?: string }, from?: number, to?: number) {
  let start = Date.parse(rec.clockInAt);
  let end = rec.clockOutAt ? Date.parse(rec.clockOutAt) : Date.now();
  if (from !== undefined) start = Math.max(start, from);
  if (to !== undefined) end = Math.min(end, to);
  return end > start ? Math.round((end - start) / 60000) : 0;
}

function parseRangeParam(value: unknown, fallback: number) {
  const t = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(t) ? t : fallback;
}

function canManageAttendance(req: AuthedRequest) {
  return req.tenant!.permissions.includes('users.manage');
}

function cleanNote(value: unknown) {
  return String(value ?? '').trim().slice(0, 280) || undefined;
}

function attendanceIneligibleReason(req: AuthedRequest): string | null {
  const { user, workspace, membership } = req.tenant!;
  if (user.platformRole === 'superadmin' && membership.id.startsWith('wm_super_')) {
    return 'Super Admin accounts do not clock in to company workspaces.';
  }
  if (!isStaffRole(membership.roleKey)) return 'Only staff can clock in.';
  if (!attendanceEligibleUserIds(workspace.id).has(user.id)) {
    const { limit } = workspaceSeatLimit(workspace.id);
    return `Your company's plan covers ${limit ?? 0} staff seats and they are all in use. Ask your admin to free a seat or upgrade the plan.`;
  }
  return null;
}

app.get('/api/attendance', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const userId = req.tenant!.user.id;
  const canManage = canManageAttendance(req);
  const now = Date.now();
  const to = parseRangeParam(req.query.to, now + 60_000);
  const from = parseRangeParam(req.query.from, now - 7 * 86_400_000);
  const todayStart = parseRangeParam(req.query.todayStart, now - 86_400_000);
  const weekStart = parseRangeParam(req.query.weekStart, now - 7 * 86_400_000);

  const all = attendanceRecords().filter((r) => r.workspaceId === wsId);
  const overlaps = (r: { clockInAt: string; clockOutAt?: string }) =>
    Date.parse(r.clockInAt) < to && (r.clockOutAt ? Date.parse(r.clockOutAt) : now) > from;

  const mine = all.filter((r) => r.userId === userId);
  const myOpen = mine.find((r) => !r.clockOutAt) || null;
  const reason = attendanceIneligibleReason(req);

  const inRange = all
    .filter((r) => (canManage || r.userId === userId) && overlaps(r))
    .sort((a, b) => b.clockInAt.localeCompare(a.clockInAt))
    .slice(0, 1000);

  const eligible = attendanceEligibleUserIds(wsId);
  const staff = canManage
    ? seatHoldingStaff(wsId)
        .filter((m) => m.status === 'active')
        .map((m) => {
          const profile = db.profiles.find((p) => p.id === m.userId);
          const records = all.filter((r) => r.userId === m.userId);
          return {
            userId: m.userId,
            memberId: m.id,
            fullName: profile?.fullName || 'Team member',
            email: profile?.email || '',
            jobTitle: profile?.jobTitle || '',
            roleKey: m.roleKey,
            canClock: eligible.has(m.userId),
            openRecord: records.find((r) => !r.clockOutAt) || null,
            minutesInRange: records.reduce((sum, r) => sum + recordMinutes(r, from, to), 0),
          };
        })
    : [];

  const { limit, planName } = workspaceSeatLimit(wsId);
  res.json({
    canManage,
    seats: { used: seatHoldingStaff(wsId).length, limit, planName },
    me: {
      eligible: !reason,
      reason: reason || undefined,
      openRecord: myOpen,
      todayMinutes: mine.reduce((s, r) => s + recordMinutes(r, todayStart, now), 0),
      weekMinutes: mine.reduce((s, r) => s + recordMinutes(r, weekStart, now), 0),
    },
    records: inRange,
    staff,
  });
});

app.post('/api/attendance/clock-in', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const reason = attendanceIneligibleReason(req);
  if (reason) return res.status(403).json({ error: reason, code: 'ATTENDANCE_NOT_ELIGIBLE' });
  const wsId = req.tenant!.workspace.id;
  const userId = req.tenant!.user.id;
  const records = attendanceRecords();
  const open = records.find((r) => r.workspaceId === wsId && r.userId === userId && !r.clockOutAt);
  if (open) return res.status(409).json({ error: 'You are already clocked in.', record: open });
  const record = {
    id: newId('att'),
    workspaceId: wsId,
    userId,
    clockInAt: new Date().toISOString(),
    clockInNote: cleanNote(req.body?.note),
  };
  records.push(record);
  saveDb();
  res.status(201).json({ record });
});

app.post('/api/attendance/clock-out', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const wsId = req.tenant!.workspace.id;
  const userId = req.tenant!.user.id;
  const record = attendanceRecords().find(
    (r) => r.workspaceId === wsId && r.userId === userId && !r.clockOutAt
  );
  if (!record) return res.status(409).json({ error: 'You are not clocked in.' });
  record.clockOutAt = new Date().toISOString();
  record.clockOutNote = cleanNote(req.body?.note);
  saveDb();
  res.json({ record });
});

app.patch(
  '/api/attendance/:id',
  requireWorkspace,
  requirePermission('users.manage'),
  (req: AuthedRequest, res) => {
    const wsId = req.tenant!.workspace.id;
    const record = attendanceRecords().find((r) => r.id === req.params.id && r.workspaceId === wsId);
    if (!record) return res.status(404).json({ error: 'Attendance entry not found' });
    const { clockInAt, clockOutAt, editNote } = req.body ?? {};
    const nextIn = clockInAt !== undefined ? Date.parse(String(clockInAt)) : Date.parse(record.clockInAt);
    const nextOut =
      clockOutAt === undefined
        ? record.clockOutAt
          ? Date.parse(record.clockOutAt)
          : null
        : clockOutAt === null || clockOutAt === ''
          ? null
          : Date.parse(String(clockOutAt));
    if (!Number.isFinite(nextIn) || (nextOut !== null && !Number.isFinite(nextOut))) {
      return res.status(400).json({ error: 'Enter valid clock-in and clock-out times.' });
    }
    if (nextIn > Date.now() + 60_000 || (nextOut !== null && nextOut > Date.now() + 60_000)) {
      return res.status(400).json({ error: 'Times cannot be in the future.' });
    }
    if (nextOut !== null && nextOut <= nextIn) {
      return res.status(400).json({ error: 'Clock-out must be after clock-in.' });
    }
    if (nextOut === null) {
      const otherOpen = attendanceRecords().find(
        (r) => r.id !== record.id && r.workspaceId === wsId && r.userId === record.userId && !r.clockOutAt
      );
      if (otherOpen) return res.status(409).json({ error: 'This person already has an open entry.' });
    }
    const before = { clockInAt: record.clockInAt, clockOutAt: record.clockOutAt || '' };
    record.clockInAt = new Date(nextIn).toISOString();
    record.clockOutAt = nextOut === null ? undefined : new Date(nextOut).toISOString();
    record.editedById = req.tenant!.user.id;
    record.editedAt = new Date().toISOString();
    record.editNote = cleanNote(editNote) || record.editNote;
    saveDb();
    logAudit(wsId, req.tenant!.user, 'ATTENDANCE_EDITED', 'attendance', record.id, {
      userId: record.userId,
      fromClockIn: before.clockInAt,
      fromClockOut: before.clockOutAt,
      toClockIn: record.clockInAt,
      toClockOut: record.clockOutAt || '',
    });
    res.json({ record });
  }
);

app.delete(
  '/api/attendance/:id',
  requireWorkspace,
  requirePermission('users.manage'),
  (req: AuthedRequest, res) => {
    const wsId = req.tenant!.workspace.id;
    const records = attendanceRecords();
    const idx = records.findIndex((r) => r.id === req.params.id && r.workspaceId === wsId);
    if (idx === -1) return res.status(404).json({ error: 'Attendance entry not found' });
    const [removed] = records.splice(idx, 1);
    saveDb();
    logAudit(wsId, req.tenant!.user, 'ATTENDANCE_DELETED', 'attendance', removed.id, {
      userId: removed.userId,
      clockInAt: removed.clockInAt,
      clockOutAt: removed.clockOutAt || '',
    });
    res.json({ ok: true });
  }
);

// ---------------------------------------------------------------------------
// Team invitations (link-based: the invitee creates their own login)
// ---------------------------------------------------------------------------

const INVITE_TTL_DAYS = 7;

const PERMISSION_AREAS: Record<string, string> = {
  clients: 'clients',
  projects: 'projects',
  tasks: 'tasks',
  files: 'files',
  sops: 'SOPs',
  chat: 'team messages',
  crm: 'the sales pipeline',
  billing: 'billing',
  invoices: 'invoices',
};

/** Plain-English summary of a permission list, for emails and the accept page. */
function describePermissions(perms: PermissionKey[]): string[] {
  const set = new Set(perms);
  const lines: string[] = [];
  for (const [area, label] of Object.entries(PERMISSION_AREAS)) {
    if (set.has(`${area}.write` as PermissionKey)) lines.push(`View and manage ${label}`);
    else if (set.has(`${area}.read` as PermissionKey)) lines.push(`View ${label}`);
  }
  if (set.has('analytics.read') || set.has('reports.read')) lines.push('See analytics and reports');
  if (set.has('users.manage')) lines.push('Invite and manage team members');
  if (set.has('settings.manage')) lines.push('Change company settings');
  if (set.has('audit.read')) lines.push('View the activity log');
  return lines;
}

function hashInviteToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function memberInvites() {
  const db = getDb();
  if (!Array.isArray(db.memberInvites)) db.memberInvites = [];
  return db.memberInvites;
}

function roleLabelForMember(member: { workspaceId: string; roleKey: string; customRoleId?: string }) {
  const db = getDb();
  if (member.customRoleId) {
    const role = db.roles.find((r) => r.id === member.customRoleId && r.workspaceId === member.workspaceId);
    if (role && !role.isSystem) return role.name;
  }
  return member.roleKey === 'admin' ? 'Admin' : member.roleKey === 'client' ? 'Client' : 'Team Member';
}

/**
 * Turns the role chosen in the invite form into a membership role.
 * System roles map to their role key; custom roles are staff roles with their own permissions.
 */
function resolveRoleChoice(
  workspaceId: string,
  body: { roleId?: unknown; roleKey?: unknown }
): { roleKey: RoleKey; customRoleId?: string } | { error: string } {
  const db = getDb();
  if (body.roleId) {
    const role = db.roles.find((r) => r.id === String(body.roleId) && r.workspaceId === workspaceId);
    if (!role) return { error: 'That role no longer exists. Refresh and try again.' };
    if (role.isSystem && ['admin', 'member', 'client'].includes(role.slug)) {
      return { roleKey: role.slug as RoleKey };
    }
    return { roleKey: 'member', customRoleId: role.id };
  }
  const key = String(body.roleKey || 'member');
  if (!['admin', 'member', 'client'].includes(key)) return { error: 'Choose a valid role.' };
  return { roleKey: key as RoleKey };
}

/** Admins can only hand out permissions they hold themselves. */
function permissionEscalationError(req: AuthedRequest, workspaceId: string, choice: { roleKey: RoleKey; customRoleId?: string }) {
  const granted = resolveMemberPermissions(workspaceId, {
    id: 'preview',
    workspaceId,
    userId: 'preview',
    roleKey: choice.roleKey,
    customRoleId: choice.customRoleId,
    status: 'active',
    joinedAt: '',
  });
  const own = new Set(req.tenant?.permissions || []);
  const missing = granted.filter((p) => !own.has(p));
  return missing.length
    ? 'You can only give people access you have yourself. Ask the workspace owner to assign this role.'
    : null;
}

/** Creates (or replaces) the pending invite for a membership and returns the raw token. */
function issueInvite(memberId: string, invitedById: string, newAccount: boolean): string {
  const db = getDb();
  const member = db.workspaceMembers.find((m) => m.id === memberId)!;
  const invites = memberInvites();
  for (let i = invites.length - 1; i >= 0; i--) {
    if (invites[i].memberId === memberId) invites.splice(i, 1);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  invites.push({
    id: newId('inv'),
    workspaceId: member.workspaceId,
    memberId,
    userId: member.userId,
    tokenHash: hashInviteToken(token),
    invitedById,
    newAccount,
    createdAt: new Date().toISOString(),
    expiresAt: isoDaysFromNow(INVITE_TTL_DAYS),
  });
  member.status = 'invited';
  saveDb();
  return token;
}

function sendInviteEmail(memberId: string, token: string, inviterName: string) {
  const db = getDb();
  const member = db.workspaceMembers.find((m) => m.id === memberId);
  const invite = memberInvites().find((i) => i.memberId === memberId);
  const profile = member && db.profiles.find((p) => p.id === member.userId);
  const workspace = member && db.workspaces.find((w) => w.id === member.workspaceId);
  if (!member || !invite || !profile || !workspace) return;
  if (!isEmailConfigured() && process.env.NODE_ENV !== 'production') {
    console.log(`[structura] invite link for ${profile.email}: ${appUrl()}/invite/${token}`);
  }
  mail(
    profile.email,
    emails.accountInvite({
      name: profile.fullName,
      inviterName,
      workspaceName: workspace.name,
      roleLabel: roleLabelForMember(member),
      email: profile.email,
      inviteUrl: `${appUrl()}/invite/${token}`,
      newAccount: invite.newAccount,
      accessSummary:
        member.roleKey === 'admin' && !member.customRoleId
          ? ['Full access to everything in the workspace']
          : describePermissions(resolveMemberPermissions(workspace.id, member)),
      expiresInDays: INVITE_TTL_DAYS,
    })
  );
}

/** Whether this profile already has a login they have used (so they sign in instead of creating one). */
function profileHasUsableLogin(userId: string) {
  const db = getDb();
  const profile = db.profiles.find((p) => p.id === userId);
  if (!profile) return false;
  if (profile.platformRole === 'superadmin') return true;
  return db.workspaceMembers.some((m) => m.userId === userId && m.status === 'active');
}

function findInviteByToken(token: string) {
  const db = getDb();
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  const hash = hashInviteToken(token);
  const invite = memberInvites().find((i) => i.tokenHash === hash);
  if (!invite) return null;
  const member = db.workspaceMembers.find((m) => m.id === invite.memberId);
  const profile = db.profiles.find((p) => p.id === invite.userId);
  const workspace = db.workspaces.find((w) => w.id === invite.workspaceId);
  if (!member || !profile || !workspace || member.status !== 'invited') return null;
  return { invite, member, profile, workspace, expired: Date.parse(invite.expiresAt) < Date.now() };
}

/** Sets the Supabase Auth password for an invited person, creating their auth user if needed. */
async function setInviteePassword(email: string, password: string, fullName: string): Promise<string | null> {
  const admin = isServerSupabaseAdminConfigured() ? getSupabaseAdminClient() : null;
  if (!admin) return null; // local development uses the local credential store only
  const { error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (!error) return null;
  if (!/already|registered|exists/i.test(error.message)) return error.message;
  const { data, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (linkError || !data?.user) return linkError?.message || 'Could not find your account.';
  const { error: updateError } = await admin.auth.admin.updateUserById(data.user.id, {
    password,
    email_confirm: true,
    user_metadata: { ...(data.user.user_metadata || {}), full_name: fullName },
  });
  return updateError ? updateError.message : null;
}

app.get('/api/invites/:token', (req, res) => {
  const found = findInviteByToken(String(req.params.token));
  if (!found) {
    return res.status(404).json({
      error: 'This invitation link is not valid. It may have been used already or cancelled.',
      code: 'INVITE_NOT_FOUND',
    });
  }
  if (found.expired) {
    return res.status(410).json({
      error: 'This invitation has expired. Ask your admin to send a new one.',
      code: 'INVITE_EXPIRED',
    });
  }
  const db = getDb();
  const inviter = db.profiles.find((p) => p.id === found.invite.invitedById);
  const permissions = resolveMemberPermissions(found.workspace.id, found.member);
  res.json({
    email: found.profile.email,
    fullName: found.profile.fullName,
    workspaceName: found.workspace.name,
    workspaceLogoUrl: found.workspace.logoUrl,
    roleLabel: roleLabelForMember(found.member),
    roleKey: found.member.roleKey,
    inviterName: inviter?.fullName || 'Your admin',
    newAccount: found.invite.newAccount && !profileHasUsableLogin(found.profile.id),
    expiresAt: found.invite.expiresAt,
    permissions,
    access:
      found.member.roleKey === 'admin' && !found.member.customRoleId
        ? ['Full access to everything in the workspace']
        : describePermissions(permissions),
  });
});

app.post('/api/invites/:token/accept', async (req, res) => {
  const found = findInviteByToken(String(req.params.token));
  if (!found) {
    return res.status(404).json({ error: 'This invitation link is not valid. It may have been used already.' });
  }
  if (found.expired) {
    return res.status(410).json({ error: 'This invitation has expired. Ask your admin to send a new one.' });
  }
  const db = getDb();
  const { invite, member, profile, workspace } = found;
  const password = String(req.body?.password || '');
  const creatingLogin = invite.newAccount && !profileHasUsableLogin(profile.id);

  if (creatingLogin) {
    const fullName = String(req.body?.fullName || profile.fullName).trim().slice(0, 120);
    if (!fullName) return res.status(400).json({ error: 'Enter your full name.' });
    const invitePasswordIssue = passwordProblem(password, profile.email);
    if (invitePasswordIssue) return res.status(400).json({ error: invitePasswordIssue });
    const authError = await setInviteePassword(profile.email, password, fullName);
    if (authError) {
      console.error('[structura] invite accept: could not set password:', authError);
      return res.status(400).json({ error: /password/i.test(authError) ? authError : 'We could not create your login. Please try again.' });
    }
    profile.fullName = fullName;
    const jobTitle = String(req.body?.jobTitle || '').trim().slice(0, 120);
    if (jobTitle) profile.jobTitle = jobTitle;
    const cred = db.credentials.find((c) => c.userId === profile.id);
    if (cred) cred.passwordHash = hashPassword(password);
    else db.credentials.push({ userId: profile.id, passwordHash: hashPassword(password) });
    // Any other pending invites for this person no longer need a new login.
    for (const other of memberInvites()) if (other.userId === profile.id) other.newAccount = false;
  } else {
    if (!password) return res.status(400).json({ error: 'Enter your Structura password to accept.' });
    let ok = false;
    const sb = isServerSupabaseConfigured() ? freshAuthClient() : null;
    if (sb) {
      const { data, error } = await sb.auth.signInWithPassword({
        email: profile.email,
        password,
      });
      ok = !error && Boolean(data.user);
    }
    if (!ok && localPasswordsAllowed()) {
      const cred = db.credentials.find((c) => c.userId === profile.id);
      ok = Boolean(cred && verifyPassword(password, cred.passwordHash));
    }
    if (!ok) return res.status(401).json({ error: 'Incorrect password. Use “Forgot password” on the sign-in page if you need to reset it.' });
  }

  if (!profile.isActive) profile.isActive = true;
  member.status = 'active';
  member.joinedAt = new Date().toISOString();
  const invites = memberInvites();
  invites.splice(invites.indexOf(invite), 1);
  saveDb();
  logAudit(workspace.id, profile, 'MEMBER_JOINED', 'workspace_member', member.id, {
    email: profile.email,
    roleKey: member.roleKey,
  });

  const inviter = db.profiles.find((p) => p.id === invite.invitedById);
  if (inviter && inviter.id !== profile.id) {
    mail(
      inviter.email,
      emails.inviteAccepted({
        inviterName: inviter.fullName,
        memberName: profile.fullName,
        memberEmail: profile.email,
        workspaceName: workspace.name,
        roleLabel: roleLabelForMember(member),
      })
    );
  }

  const payload = buildSessionPayload(profile.id, workspace.id);
  if (!payload) return res.status(500).json({ error: 'Your access is ready. Please sign in.' });
  setSessionCookie(res, profile.id, workspace.id, req);
  res.json(payload);
});

app.post(
  '/api/admin/members/:id/resend-invite',
  requireWorkspace,
  requirePermission('users.manage'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const member = db.workspaceMembers.find((m) => m.id === req.params.id && m.workspaceId === wsId);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    if (member.status !== 'invited') return res.status(409).json({ error: 'This person has already joined.' });
    const previous = memberInvites().find((i) => i.memberId === member.id);
    const newAccount = previous ? previous.newAccount : !profileHasUsableLogin(member.userId);
    const token = issueInvite(member.id, req.tenant!.user.id, newAccount);
    sendInviteEmail(member.id, token, req.tenant!.user.fullName);
    logAudit(wsId, req.tenant!.user, 'MEMBER_INVITE_RESENT', 'workspace_member', member.id, {});
    res.json({ ok: true, expiresAt: memberInvites().find((i) => i.memberId === member.id)?.expiresAt });
  }
);

app.delete(
  '/api/admin/members/:id/invite',
  requireWorkspace,
  requirePermission('users.manage'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const idx = db.workspaceMembers.findIndex((m) => m.id === req.params.id && m.workspaceId === wsId);
    if (idx === -1) return res.status(404).json({ error: 'Member not found' });
    const member = db.workspaceMembers[idx];
    if (member.status !== 'invited') {
      return res.status(409).json({ error: 'This person has already joined. Deactivate them instead.' });
    }
    db.workspaceMembers.splice(idx, 1);
    const invites = memberInvites();
    for (let i = invites.length - 1; i >= 0; i--) if (invites[i].memberId === member.id) invites.splice(i, 1);
    saveDb();
    logAudit(wsId, req.tenant!.user, 'MEMBER_INVITE_CANCELLED', 'workspace_member', member.id, {});
    res.json({ ok: true });
  }
);

// ---------------------------------------------------------------------------
// CRM & Sales Pipeline Endpoints
// ---------------------------------------------------------------------------
app.get(
  '/api/crm/leads',
  requireWorkspace,
  requireInternalRole,
  requirePermission('crm.read'),
  requirePlanFeature('crmPipeline', 'Growth'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const leads = db.leads.filter((l) => l.workspaceId === req.tenant!.workspace.id);
    res.json({ leads });
  }
);

app.post(
  '/api/crm/leads',
  requireWorkspace,
  requireInternalRole,
  requirePermission('crm.write'),
  requirePlanFeature('crmPipeline', 'Growth'),
  (req: AuthedRequest, res) => {
    const { contactName, companyName, email, dealValue, stage, followUpDate, notes } =
      req.body ?? {};
    if (!contactName || !companyName || !email) {
      return res.status(400).json({ error: 'Contact, company, and email are required' });
    }
    const db = getDb();
    const lead = {
      id: newId('lead'),
      workspaceId: req.tenant!.workspace.id,
      contactName: String(contactName).trim(),
      companyName: String(companyName).trim(),
      email: String(email).trim(),
      dealValue: Number(dealValue || 0),
      stage: stage || 'new_lead',
      ownerId: req.tenant!.user.id,
      followUpDate: followUpDate || '2026-11-30',
      notes: String(notes || '').trim(),
      createdAt: new Date().toISOString(),
    };
    db.leads.unshift(lead);
    saveDb();
    logAudit(req.tenant!.workspace.id, req.tenant!.user, 'LEAD_CREATED', 'lead', lead.id);
    res.status(201).json({ lead });
  }
);

app.patch(
  '/api/crm/leads/:id',
  requireWorkspace,
  requireInternalRole,
  requirePermission('crm.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const lead = db.leads.find(
      (l) => l.id === req.params.id && l.workspaceId === req.tenant!.workspace.id
    );
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    const fields = ['contactName', 'companyName', 'email', 'dealValue', 'stage', 'followUpDate', 'notes'] as const;
    for (const k of fields) {
      if (req.body?.[k] !== undefined) {
        (lead as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    saveDb();
    res.json({ lead });
  }
);

app.post(
  '/api/crm/leads/:id/convert',
  requireWorkspace,
  requireInternalRole,
  requirePermission('clients.write'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const lead = db.leads.find((l) => l.id === req.params.id && l.workspaceId === wsId);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    if (lead.convertedClientId) {
      return res.status(409).json({ error: 'Lead already converted to a client' });
    }
    const client = {
      id: newId('cli'),
      workspaceId: wsId,
      name: lead.contactName,
      businessName: lead.companyName,
      email: lead.email,
      phone: '',
      website: '',
      businessDescription: lead.notes || 'Converted from CRM sales pipeline.',
      businessGoals: 'Complete onboarding and kickoff milestone.',
      priorities: 'Onboarding setup',
      status: 'onboarding' as const,
      onboardingStatus: 'not_started' as const,
      assignedMemberId: lead.ownerId || req.tenant!.user.id,
      internalNotes: `Converted from CRM deal (₦${lead.dealValue.toLocaleString('en-NG')}).`,
      createdAt: new Date().toISOString(),
    };
    db.clients.unshift(client);
    db.onboardingSubmissions.unshift({
      id: newId('onb'),
      workspaceId: wsId,
      clientId: client.id,
      currentStep: 1,
      responses: {
        companyOverview: client.businessDescription,
        targetAudience: '',
        primaryGoals: '',
        keyDeliverables: '',
        brandGuidelinesUrl: '',
        technicalContacts: `${client.name} (${client.email})`,
      },
      uploadedFiles: [],
      status: 'draft',
      reviewerNotes: '',
    });
    db.conversations.push({
      id: newId('conv'),
      workspaceId: wsId,
      channelType: 'client',
      title: `${client.businessName} — Client Channel`,
      clientId: client.id,
    });
    lead.stage = 'won';
    lead.convertedClientId = client.id;
    saveDb();
    logAudit(wsId, req.tenant!.user, 'LEAD_CONVERTED', 'lead', lead.id, { clientId: client.id });
    res.status(201).json({ client, lead });
  }
);

// ---------------------------------------------------------------------------
// Billing, Subscriptions & Invoicing Endpoints
// ---------------------------------------------------------------------------
app.get('/api/invoices', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let invoices = db.invoices.filter((i) => i.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    invoices = invoices.filter((i) => i.clientId === req.tenant!.clientIdForPortal);
  }
  res.json({ invoices });
});

app.post(
  '/api/invoices',
  requireWorkspace,
  requireInternalRole,
  requirePermission('invoices.write'),
  (req: AuthedRequest, res) => {
    const {
      clientId,
      issueDate,
      dueDate,
      currency,
      items,
      taxRate,
      discountAmount,
      notes,
      templateStyle,
    } = req.body ?? {};
    if (!clientId || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Client and at least one line item are required' });
    }
    const invoiceCurrency = typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase() : 'NGN';
    if (!isSupportedCurrency(invoiceCurrency)) {
      return res.status(400).json({ error: 'That currency is not supported.' });
    }
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const prefix = req.tenant!.workspace.invoiceProfile?.invoicePrefix || 'STR';
    const subtotal = items.reduce(
      (sum: number, item: { quantity: number; unitPrice: number }) =>
        sum + Number(item.quantity || 1) * Number(item.unitPrice || 0),
      0
    );
    const tax = subtotal * (Number(taxRate || 0) / 100);
    const totalAmount = Math.max(0, Math.round(subtotal + tax - Number(discountAmount || 0)));
    const invoice = {
      id: newId('inv'),
      workspaceId: wsId,
      clientId: String(clientId),
      invoiceNumber: `${prefix}-2026-${Math.floor(200 + Math.random() * 799)}`,
      issueDate: issueDate || new Date().toISOString().slice(0, 10),
      dueDate: dueDate || '2026-12-15',
      currency: invoiceCurrency,
      items: items.map((it: { description: string; quantity: number; unitPrice: number }) => ({
        id: newId('ii'),
        description: String(it.description || 'Consulting Services'),
        quantity: Math.max(1, Number(it.quantity || 1)),
        unitPrice: Math.max(0, Number(it.unitPrice || 0)),
      })),
      taxRate: Math.max(0, Number(taxRate || 0)),
      discountAmount: Math.max(0, Number(discountAmount || 0)),
      totalAmount,
      status: 'draft' as const,
      notes: String(notes ?? req.tenant!.workspace.invoiceProfile?.defaultNotes ?? '').trim(),
      templateStyle: (['executive', 'classic', 'modern'].includes(templateStyle)
        ? templateStyle
        : 'executive') as 'executive' | 'classic' | 'modern',
      createdAt: new Date().toISOString(),
    };
    db.invoices.unshift(invoice);
    saveDb();
    logAudit(wsId, req.tenant!.user, 'INVOICE_CREATED', 'invoice', invoice.id, {
      totalAmount,
    });
    res.status(201).json({ invoice });
  }
);

app.patch(
  '/api/invoices/:id/status',
  requireWorkspace,
  requirePermission('invoices.read'),
  (req: AuthedRequest, res) => {
    const { status } = req.body ?? {};
    if (!['draft', 'sent', 'paid', 'overdue', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid invoice status' });
    }
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const invoice = db.invoices.find((i) => i.id === req.params.id && i.workspaceId === wsId);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    if (
      req.tenant!.membership.roleKey === 'client' &&
      !(status === 'paid' && invoice.clientId === req.tenant!.clientIdForPortal)
    ) {
      return res.status(403).json({ error: 'Insufficient permission to modify invoice status' });
    }
    const previousStatus = invoice.status;
    invoice.status = status;
    saveDb();
    logAudit(wsId, req.tenant!.user, `INVOICE_${status.toUpperCase()}`, 'invoice', invoice.id);
    if (status === 'sent' && previousStatus !== 'sent') {
      const client = db.clients.find((c) => c.id === invoice.clientId && c.workspaceId === wsId);
      if (client?.email) {
        mail(
          client.email,
          emails.invoiceIssued({
            clientName: client.name,
            workspaceName: req.tenant!.workspace.name,
            invoiceNumber: invoice.invoiceNumber,
            amount: invoice.totalAmount,
            currency: invoice.currency,
            dueDate: invoice.dueDate,
          })
        );
      }
    }
    res.json({ invoice });
  }
);

app.get('/api/billing', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const subscription = db.subscriptions.find((s) => s.workspaceId === wsId) || null;
  const transactions = db.paymentTransactions
    .filter((tx) => tx.workspaceId === wsId)
    .slice(0, 25);
  res.json({
    plans: db.pricingPlans,
    subscription,
    transactions,
    paymentProvider: 'nomba',
    paymentsConfigured: isNombaConfigured(),
    paymentMode: nombaMode() === 'live' ? 'live' : 'test',
  });
});

// ---------------------------------------------------------------------------
// Nomba Payments (hosted checkout → verify with Nomba API → apply)
// ---------------------------------------------------------------------------
function applySuccessfulPayment(db: DatabaseState, tx: (typeof db.paymentTransactions)[number]) {
  if (tx.status === 'success') return { subscription: null, invoice: null, alreadyApplied: true };
  tx.status = 'success';
  tx.verifiedAt = new Date().toISOString();
  const ws = db.workspaces.find((w) => w.id === tx.workspaceId);
  const actor =
    db.profiles.find((p) => p.id === tx.payerUserId) ||
    db.profiles.find((p) => p.email.toLowerCase() === tx.payerEmail.toLowerCase()) ||
    ({ id: 'system', email: tx.payerEmail, fullName: 'Customer' } as (typeof db.profiles)[number]);
  let subscription = null;
  let invoice = null;

  if (tx.purpose === 'subscription_upgrade') {
    const [planId, cycleRaw] = tx.targetId.split('|');
    const cycle = cycleRaw === 'annual' ? 'annual' : 'monthly';
    const periodEnd = isoDaysFromNow(cycle === 'annual' ? 365 : 30);
    let sub = db.subscriptions.find((s) => s.workspaceId === tx.workspaceId);
    if (!sub) {
      sub = {
        id: newId('sub'),
        workspaceId: tx.workspaceId,
        planId: planId || 'plan_operations',
        billingCycle: cycle,
        status: 'active',
        currentPeriodEnd: periodEnd,
      };
      db.subscriptions.push(sub);
    } else {
      // Renewing the same active plan early adds the new period on top of the time left.
      const remainingEnd = Date.parse(sub.currentPeriodEnd);
      const extendFrom =
        sub.planId === planId && sub.status === 'active' && remainingEnd > Date.now() ? remainingEnd : Date.now();
      sub.planId = planId || sub.planId;
      sub.billingCycle = cycle;
      sub.status = 'active';
      sub.currentPeriodEnd = new Date(extendFrom + (cycle === 'annual' ? 365 : 30) * 86_400_000)
        .toISOString()
        .slice(0, 10);
    }
    subscription = sub;
    logAudit(tx.workspaceId, actor, 'NOMBA_SUBSCRIPTION_UPGRADED', 'subscription', sub.id, {
      reference: tx.reference,
      planId: sub.planId,
      amountNgn: tx.amountNgn,
    });
  } else if (tx.purpose === 'invoice_payment') {
    const inv = db.invoices.find((i) => i.id === tx.targetId && i.workspaceId === tx.workspaceId);
    if (inv) {
      inv.status = 'paid';
      inv.paymentReference = tx.reference;
      invoice = inv;
      logAudit(tx.workspaceId, actor, 'NOMBA_INVOICE_PAID', 'invoice', inv.id, {
        reference: tx.reference,
        amountNgn: tx.amountNgn,
      });
    }
  }
  saveDb();

  // Receipt to the payer, and a "you've been paid" note to the workspace admins for invoices.
  mail(
    tx.payerEmail,
    emails.paymentReceipt({
      name: actor.fullName || 'there',
      description: tx.targetLabel,
      amount: tx.amountNgn,
      reference: tx.reference,
      workspaceName: tx.workspaceName,
    })
  );
  if (tx.purpose === 'subscription_upgrade' && tx.mode === 'live') {
    const platformAdmins = new Set([
      ...db.profiles.filter((p) => p.platformRole === 'superadmin' && p.isActive).map((p) => p.email),
      ...superAdminEmails(),
    ]);
    for (const email of platformAdmins) {
      mail(
        email,
        emails.paymentReceivedOwner({
          ownerName: 'Structura team',
          payerEmail: `${tx.payerEmail} (${tx.workspaceName})`,
          description: tx.targetLabel,
          amount: tx.amountNgn,
          reference: tx.reference,
        })
      );
    }
  }
  if (tx.purpose === 'invoice_payment' && ws) {
    for (const admin of workspaceAdmins(db, ws.id)) {
      if (admin.email.toLowerCase() === tx.payerEmail.toLowerCase()) continue;
      mail(
        admin.email,
        emails.paymentReceivedOwner({
          ownerName: admin.fullName,
          payerEmail: tx.payerEmail,
          description: tx.targetLabel,
          amount: tx.amountNgn,
          reference: tx.reference,
        })
      );
    }
  }
  return { subscription, invoice, alreadyApplied: false };
}

/** Ask Nomba about a pending transaction and apply it if paid. */
const ABANDONED_AFTER_MS = 24 * 60 * 60_000;

async function settleTransaction(db: DatabaseState, tx: (typeof db.paymentTransactions)[number]) {
  if (tx.status === 'success') return { paid: true, subscription: null, invoice: null };
  const currentMode = nombaMode() === 'live' ? 'live' : 'test';
  if (tx.mode !== currentMode) {
    // A test payment can only be checked against Nomba's sandbox, and a live one against live.
    return { paid: false, subscription: null, invoice: null, status: 'MODE_MISMATCH' };
  }
  const result = await verifyCheckoutOrder(tx.reference);
  tx.nombaStatus = result.status;
  tx.lastCheckedAt = new Date().toISOString();
  if (result.paid) {
    if (result.amountNgn != null && result.amountNgn + 0.01 < tx.amountNgn) {
      tx.status = 'failed';
      tx.failureReason = `Amount mismatch: paid ₦${result.amountNgn}, expected ₦${tx.amountNgn}`;
      saveDb();
      console.error(`[structura] Nomba amount mismatch for ${tx.reference}: paid ${result.amountNgn}, expected ${tx.amountNgn}`);
      return { paid: false, subscription: null, invoice: null, status: 'AMOUNT_MISMATCH' };
    }
    const applied = applySuccessfulPayment(db, tx);
    return { paid: true, subscription: applied.subscription, invoice: applied.invoice };
  }
  if (/FAIL|DECLIN|CANCEL|REVERS/.test(result.status)) {
    tx.status = 'failed';
    tx.failureReason = `Nomba reported ${result.status.toLowerCase()}`;
  } else if (
    result.status === 'NOT_FOUND' &&
    Date.now() - Date.parse(tx.createdAt) > ABANDONED_AFTER_MS
  ) {
    tx.status = 'failed';
    tx.failureReason = 'Checkout abandoned (no payment after 24 hours)';
  }
  saveDb();
  return { paid: false, subscription: null, invoice: null, status: result.status };
}

app.post('/api/payments/initialize', requireWorkspace, async (req: AuthedRequest, res) => {
  const { purpose, planId, billingCycle, invoiceId, returnPath } = req.body ?? {};
  const db = getDb();
  const ws = req.tenant!.workspace;
  const user = req.tenant!.user;

  let amountNgn = 0;
  let targetId = '';
  let targetLabel = '';

  if (purpose === 'subscription_upgrade') {
    if (!req.tenant!.permissions.includes('billing.write')) {
      return res.status(403).json({ error: 'Only workspace admins can change the plan.' });
    }
    const plan = db.pricingPlans.find((p) => p.id === planId && p.isActive);
    if (!plan) return res.status(404).json({ error: 'Selected plan not found.' });
    const cycle = billingCycle === 'annual' ? 'annual' : 'monthly';
    amountNgn = cycle === 'annual' ? plan.annualPrice * 12 : plan.monthlyPrice;
    targetId = `${plan.id}|${cycle}`;
    targetLabel = `${plan.name} Plan (${cycle === 'annual' ? 'Annual' : 'Monthly'})`;
  } else if (purpose === 'invoice_payment') {
    const inv = db.invoices.find((i) => i.id === invoiceId && i.workspaceId === ws.id);
    if (!inv) return res.status(404).json({ error: 'Invoice not found in workspace.' });
    if (inv.status === 'paid') return res.status(409).json({ error: 'This invoice is already paid.' });
    if (
      req.tenant!.membership.roleKey === 'client' &&
      inv.clientId !== req.tenant!.clientIdForPortal
    ) {
      return res.status(403).json({ error: 'Access denied to this invoice.' });
    }
    const converted = await toBaseAmount(inv.totalAmount, inv.currency);
    if (converted === null) {
      return res.status(503).json({ error: `Online payment for ${inv.currency} invoices is unavailable right now. Please try again later.` });
    }
    amountNgn = Math.max(100, Math.round(converted));
    targetId = inv.id;
    targetLabel = `Invoice ${inv.invoiceNumber}`;
  } else {
    return res.status(400).json({ error: 'Invalid payment purpose.' });
  }
  if (!(amountNgn > 0)) return res.status(400).json({ error: 'Invalid payment amount.' });

  if (!isNombaConfigured()) {
    return res.status(503).json({ error: 'Online payments are not available right now. Please try again later.' });
  }

  const mode = nombaMode() === 'live' ? 'live' : 'test';
  const reference = `STR${mode === 'live' ? 'L' : 'T'}${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
  const payerEmail = user.email || ws.billingEmail;
  const safeReturn =
    typeof returnPath === 'string' && /^\/(workspace|portal)\/[a-z-]+$/.test(returnPath)
      ? returnPath
      : req.tenant!.membership.roleKey === 'client'
        ? '/portal/billing'
        : '/workspace/billing';
  const origin = (() => {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    return host ? `${proto}://${host}` : appUrl();
  })();
  const callbackUrl = `${origin}${safeReturn}?payment=nomba&ref=${encodeURIComponent(reference)}`;

  let checkout;
  try {
    checkout = await createCheckoutOrder({
      orderReference: reference,
      amountNgn,
      customerEmail: payerEmail,
      callbackUrl,
      customerId: user.id,
      metadata: { workspaceId: ws.id, purpose: String(purpose), targetId },
    });
  } catch (err) {
    console.error('[structura] Nomba checkout error:', err);
    return res.status(502).json({ error: 'Could not start the payment with Nomba. Please try again.' });
  }

  const tx = {
    id: newId('pay'),
    reference,
    workspaceId: ws.id,
    workspaceName: ws.name,
    payerEmail,
    payerUserId: user.id,
    purpose: purpose as 'subscription_upgrade' | 'invoice_payment',
    targetId,
    targetLabel,
    amountNgn,
    channel: 'card' as const,
    mode: mode as 'test' | 'live',
    status: 'pending' as const,
    provider: 'nomba' as const,
    checkoutUrl: checkout.checkoutLink,
    nombaOrderId: checkout.nombaOrderId,
    createdAt: new Date().toISOString(),
  };
  db.paymentTransactions.unshift(tx);
  saveDb();

  res.status(201).json({ transaction: tx, checkoutUrl: checkout.checkoutLink, mode });
});

app.post('/api/payments/verify', requireWorkspace, async (req: AuthedRequest, res) => {
  const { reference } = req.body ?? {};
  if (!reference || typeof reference !== 'string') {
    return res.status(400).json({ error: 'Payment reference is required.' });
  }
  const db = getDb();
  const ws = req.tenant!.workspace;
  const tx = db.paymentTransactions.find((t) => t.reference === reference && t.workspaceId === ws.id);
  if (!tx) return res.status(404).json({ error: 'Payment not found.' });
  if (!isNombaConfigured()) {
    return res.status(503).json({ error: 'Payment verification is not available right now.' });
  }
  let result;
  try {
    result = await settleTransaction(db, tx);
  } catch (err) {
    console.error('[structura] Nomba verify error:', err);
    return res.status(502).json({ error: 'Could not reach Nomba to confirm the payment. Please try again.' });
  }
  const session = buildSessionPayload(req.tenant!.user.id, ws.id);
  res.status(result.paid ? 200 : 202).json({
    paid: result.paid,
    status: result.paid ? 'success' : tx.status,
    message: result.paid
      ? 'Payment confirmed.'
      : tx.status === 'failed'
        ? 'The payment was not successful.'
        : 'We have not received confirmation from Nomba yet. If you completed the payment, check again in a moment.',
    transaction: tx,
    subscription: result.subscription,
    invoice: result.invoice,
    session,
  });
});

// Nomba webhook: Dashboard → Developer → Webhook URL = https://<your-domain>/api/payments/webhook
app.post('/api/payments/webhook', async (req, res) => {
  const payload = (req.body ?? {}) as Record<string, any>;
  if (!verifyWebhookSignature(payload, req.headers as Record<string, string>)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }
  if (payload.event_type !== 'payment_success') return res.json({ ok: true, ignored: true });
  const reference = String(payload?.data?.order?.orderReference || '');
  if (!reference) return res.json({ ok: true, ignored: true });
  const db = getDb();
  const tx = db.paymentTransactions.find((t) => t.reference === reference);
  if (!tx) return res.json({ ok: true, ignored: true });
  try {
    // Never trust the webhook body alone: confirm with Nomba's API.
    await settleTransaction(db, tx);
  } catch (err) {
    console.error('[structura] Nomba webhook verify error:', err);
    return res.status(502).json({ error: 'Verification failed; please retry.' });
  }
  res.json({ ok: true });
});

app.post(
  '/api/billing/subscription',
  requireWorkspace,
  requirePermission('billing.write'),
  (req: AuthedRequest, res) => {
    // Plans change only through a verified payment, or by the platform Super Admin.
    if (req.tenant!.user.platformRole !== 'superadmin') {
      return res.status(403).json({ error: 'Plan changes go through checkout. Choose a plan on the Billing page.' });
    }
    const { planId, billingCycle, status } = req.body ?? {};
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    let sub = db.subscriptions.find((s) => s.workspaceId === wsId);
    if (!sub) {
      sub = {
        id: newId('sub'),
        workspaceId: wsId,
        planId: planId || 'plan_operations',
        billingCycle: billingCycle || 'monthly',
        status: 'active',
        currentPeriodEnd: '2026-12-22',
      };
      db.subscriptions.push(sub);
    } else {
      if (planId) sub.planId = planId;
      if (billingCycle) sub.billingCycle = billingCycle;
      if (status) sub.status = status;
    }
    saveDb();
    logAudit(wsId, req.tenant!.user, 'SUBSCRIPTION_UPDATED', 'subscription', sub.id, {
      planId: sub.planId,
      billingCycle: sub.billingCycle,
      status: sub.status,
    });
    const session = buildSessionPayload(req.tenant!.user.id, wsId);
    res.json({ subscription: sub, session });
  }
);

app.patch(
  '/api/billing/plans/:id',
  requireWorkspace,
  requirePermission('billing.write'),
  (req: AuthedRequest, res) => {
    if (req.tenant!.user.platformRole !== 'superadmin') {
      return res.status(403).json({ error: 'Only the platform Super Admin can edit pricing plans.' });
    }
    const db = getDb();
    const plan = db.pricingPlans.find((p) => p.id === req.params.id);
    if (!plan) return res.status(404).json({ error: 'Plan not found' });
    const fields = ['name', 'audience', 'monthlyPrice', 'annualPrice', 'clientLimit', 'seatLimit', 'isActive', 'features'] as const;
    for (const k of fields) {
      if (req.body?.[k] !== undefined) {
        (plan as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    saveDb();
    res.json({ plan });
  }
);

// ---------------------------------------------------------------------------
// Analytics, Reports, Admin, Search & Notifications
// ---------------------------------------------------------------------------
app.get('/api/analytics', requireWorkspace, requireInternalRole, async (req: AuthedRequest, res) => {
  if (req.query.scope === 'full') {
    const isSuperAdmin = req.tenant!.user.platformRole === 'superadmin';
    const { planFeatures } = resolveWorkspacePlanState(req.tenant!.workspace.id, isSuperAdmin);
    if (!planFeatures.analytics) {
      return res.status(402).json({
        error: 'Full analytics & executive reporting require the Growth or Scale plan.',
        code: 'PLAN_UPGRADE_REQUIRED',
        feature: 'analytics',
        requiredPlan: 'Growth',
      });
    }
  }
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const clients = db.clients.filter((c) => c.workspaceId === wsId);
  const projects = db.projects.filter((p) => p.workspaceId === wsId && !p.isArchived);
  const tasks = db.tasks.filter((t) => t.workspaceId === wsId);
  const invoices = db.invoices.filter((i) => i.workspaceId === wsId);
  const leads = db.leads.filter((l) => l.workspaceId === wsId);
  const today = new Date().toISOString().slice(0, 10);
  // Totals are reported in NGN (the base); the app converts them to each viewer's currency.
  const { rates: fxRates } = await getRates();
  const invoiceNgn = (i: { totalAmount: number; currency?: string }) =>
    convertToBaseSync(i.totalAmount, i.currency, fxRates);

  const paidRevenue = invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + invoiceNgn(i), 0);
  const outstandingRevenue = invoices
    .filter((i) => i.status === 'sent' || i.status === 'overdue')
    .reduce((sum, i) => sum + invoiceNgn(i), 0);
  const pipelineValue = leads
    .filter((l) => l.stage !== 'lost')
    .reduce((sum, l) => sum + l.dealValue, 0);

  const members = db.workspaceMembers
    .filter((m) => m.workspaceId === wsId && m.roleKey !== 'client' && m.status === 'active')
    .map((m) => {
      const profile = db.profiles.find((p) => p.id === m.userId);
      const assignedTasks = tasks.filter((t) => t.assigneeId === m.userId);
      const completed = assignedTasks.filter((t) => t.status === 'completed').length;
      return {
        userId: m.userId,
        name: profile?.fullName || 'Team Member',
        totalTasks: assignedTasks.length,
        completedTasks: completed,
      };
    });

  res.json({
    overview: {
      totalClients: clients.length,
      activeClients: clients.filter((c) => c.status === 'active').length,
      onboardingClients: clients.filter((c) => c.status === 'onboarding').length,
      activeProjects: projects.filter((p) => p.status !== 'completed').length,
      completedProjects: projects.filter((p) => p.status === 'completed').length,
      pendingTasks: tasks.filter((t) => t.status !== 'completed').length,
      overdueTasks: tasks.filter((t) => t.status !== 'completed' && t.dueDate < today).length,
      paidRevenue,
      outstandingRevenue,
      pipelineValue,
    },
    teamWorkload: members,
    projectsByStatus: {
      planning: projects.filter((p) => p.status === 'planning').length,
      in_progress: projects.filter((p) => p.status === 'in_progress').length,
      in_review: projects.filter((p) => p.status === 'in_review').length,
      completed: projects.filter((p) => p.status === 'completed').length,
    },
    tasksByPriority: {
      urgent: tasks.filter((t) => t.priority === 'urgent').length,
      high: tasks.filter((t) => t.priority === 'high').length,
      medium: tasks.filter((t) => t.priority === 'medium').length,
      low: tasks.filter((t) => t.priority === 'low').length,
    },
  });
});

app.get(
  '/api/reports/csv',
  requireWorkspace,
  requireInternalRole,
  requirePlanFeature('analytics', 'Growth'),
  (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const type = String(req.query.type || 'invoices');
  let csv = '';
  if (type === 'invoices') {
    csv = 'InvoiceNumber,ClientID,IssueDate,DueDate,Status,Currency,TotalAmount\n';
    for (const inv of db.invoices.filter((i) => i.workspaceId === wsId)) {
      csv += `"${inv.invoiceNumber}","${inv.clientId}","${inv.issueDate}","${inv.dueDate}","${inv.status}","${inv.currency || 'NGN'}",${inv.totalAmount}\n`;
    }
  } else if (type === 'projects') {
    csv = 'ProjectName,Status,Priority,Progress,Deadline\n';
    for (const prj of db.projects.filter((p) => p.workspaceId === wsId)) {
      csv += `"${prj.name.replace(/"/g, '""')}","${prj.status}","${prj.priority}",${prj.progress},"${prj.deadline}"\n`;
    }
  } else {
    csv = 'BusinessName,Contact,Email,Status,OnboardingStatus\n';
    for (const cli of db.clients.filter((c) => c.workspaceId === wsId)) {
      csv += `"${cli.businessName.replace(/"/g, '""')}","${cli.name}","${cli.email}","${cli.status}","${cli.onboardingStatus}"\n`;
    }
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="structura-${type}-report.csv"`);
  res.send(csv);
});

app.get('/api/admin/overview', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const members = db.workspaceMembers
    .filter((m) => m.workspaceId === wsId)
    .map((m) => ({
      ...m,
      profile: db.profiles.find((p) => p.id === m.userId),
      roleLabel: roleLabelForMember(m),
      isOwner: m.userId === req.tenant!.workspace.ownerId,
      inviteExpiresAt: memberInvites().find((i) => i.memberId === m.id)?.expiresAt,
    }));
  const roles = db.roles.filter((r) => r.workspaceId === wsId);
  const auditLogs =
    req.tenant!.membership.roleKey === 'admin'
      ? db.auditLogs.filter((a) => a.workspaceId === wsId).slice(0, 50)
      : [];
  res.json({
    members,
    roles,
    auditLogs,
    supabase: getSupabaseConnectionSummary(),
  });
});

app.post(
  '/api/admin/members',
  requireWorkspace,
  requirePermission('users.manage'),
  async (req: AuthedRequest, res) => {
    const { fullName, email, jobTitle } = req.body ?? {};
    if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
      return res.status(400).json({ error: 'Enter the person’s name and a valid email address.' });
    }
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const normalizedEmail = String(email).trim().toLowerCase();
    const choice = resolveRoleChoice(wsId, req.body ?? {});
    if ('error' in choice) return res.status(400).json({ error: choice.error });
    const escalation = permissionEscalationError(req, wsId, choice);
    if (escalation) return res.status(403).json({ error: escalation });
    if (isStaffRole(choice.roleKey)) {
      const seatError = seatLimitError(wsId);
      if (seatError) return res.status(403).json({ error: seatError, code: 'SEAT_LIMIT_REACHED' });
    }
    let profile = db.profiles.find((p) => p.email.toLowerCase() === normalizedEmail);
    if (profile) {
      const existing = db.workspaceMembers.find((m) => m.workspaceId === wsId && m.userId === profile!.id);
      if (existing) {
        return res.status(409).json({
          error:
            existing.status === 'invited'
              ? 'This person already has a pending invitation. Use “Resend invite” instead.'
              : existing.status === 'deactivated'
                ? 'This person was deactivated. Reactivate them from the team list instead.'
                : 'This person is already a member of this workspace.',
        });
      }
    } else {
      profile = {
        id: newId('usr'),
        email: normalizedEmail,
        fullName: String(fullName).trim().slice(0, 120),
        avatarUrl: '',
        jobTitle: String(jobTitle || '').trim().slice(0, 120),
        phone: '',
        timezone: 'UTC',
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      db.profiles.push(profile);
    }
    const newAccount = !profileHasUsableLogin(profile.id);
    const member = {
      id: newId('wm'),
      workspaceId: wsId,
      userId: profile.id,
      roleKey: choice.roleKey,
      customRoleId: choice.customRoleId,
      status: 'invited' as const,
      joinedAt: new Date().toISOString(),
    };
    db.workspaceMembers.push(member);
    const token = issueInvite(member.id, req.tenant!.user.id, newAccount);
    logAudit(wsId, req.tenant!.user, 'MEMBER_INVITED', 'workspace_member', member.id, {
      email: normalizedEmail,
      roleKey: member.roleKey,
      role: roleLabelForMember(member),
    });
    sendInviteEmail(member.id, token, req.tenant!.user.fullName);
    res.status(201).json({
      member: { ...member, profile, roleLabel: roleLabelForMember(member) },
      emailConfigured: isEmailConfigured(),
    });
  }
);

app.patch(
  '/api/admin/members/:id',
  requireWorkspace,
  requirePermission('users.manage'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const member = db.workspaceMembers.find(
      (m) => m.id === req.params.id && m.workspaceId === wsId
    );
    if (!member) return res.status(404).json({ error: 'Member not found' });
    if (member.userId === req.tenant!.workspace.ownerId) {
      return res.status(403).json({ error: 'The workspace owner’s access can’t be changed.' });
    }
    if (member.userId === req.tenant!.user.id) {
      return res.status(403).json({ error: 'You can’t change your own access.' });
    }
    // Changing someone's role requires holding every permission involved (old and new).
    let choice: { roleKey: RoleKey; customRoleId?: string } = {
      roleKey: member.roleKey,
      customRoleId: member.customRoleId,
    };
    if (req.body?.roleId || req.body?.roleKey) {
      const resolved = resolveRoleChoice(wsId, req.body);
      if ('error' in resolved) return res.status(400).json({ error: resolved.error });
      const escalation =
        permissionEscalationError(req, wsId, resolved) || permissionEscalationError(req, wsId, choice);
      if (escalation) return res.status(403).json({ error: escalation });
      choice = resolved;
    }
    const requestedStatus = req.body?.status;
    if (requestedStatus !== undefined && !['active', 'deactivated'].includes(String(requestedStatus))) {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    if (requestedStatus === 'active' && member.status === 'invited') {
      return res.status(409).json({ error: 'This person hasn’t accepted their invitation yet.' });
    }
    const nextStatus = String(requestedStatus || member.status);
    const holdsSeatNow = isStaffRole(member.roleKey) && member.status !== 'deactivated';
    const holdsSeatAfter = isStaffRole(choice.roleKey) && nextStatus !== 'deactivated';
    if (!holdsSeatNow && holdsSeatAfter) {
      const seatError = seatLimitError(wsId);
      if (seatError) return res.status(403).json({ error: seatError, code: 'SEAT_LIMIT_REACHED' });
    }
    member.roleKey = choice.roleKey;
    member.customRoleId = choice.customRoleId;
    if (requestedStatus) member.status = requestedStatus;
    saveDb();
    logAudit(wsId, req.tenant!.user, 'MEMBER_UPDATED', 'workspace_member', member.id, {
      status: member.status,
      roleKey: member.roleKey,
    });
    res.json({ member });
  }
);

app.post(
  '/api/admin/roles',
  requireWorkspace,
  requirePermission('users.manage'),
  requirePlanFeature('customRoles', 'Scale'),
  (req: AuthedRequest, res) => {
    const { name, description, permissions } = req.body ?? {};
    if (!name) return res.status(400).json({ error: 'Role name is required' });
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const role = {
      id: newId('role'),
      workspaceId: wsId,
      name: String(name).trim(),
      slug: String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: String(description || '').trim(),
      isSystem: false,
      permissions: Array.isArray(permissions) ? permissions : MEMBER_DEFAULT_PERMISSIONS,
    };
    db.roles.push(role);
    saveDb();
    logAudit(wsId, req.tenant!.user, 'ROLE_CREATED', 'role', role.id, { name: role.name });
    res.status(201).json({ role });
  }
);

app.get('/api/admin/migrations', requireWorkspace, requireInternalRole, (_req, res) => {
  const migDir = path.resolve(process.cwd(), 'supabase', 'migrations');
  const files = fs.existsSync(migDir)
    ? fs
        .readdirSync(migDir)
        .filter((f) => f.endsWith('.sql'))
        .sort()
        .map((filename) => ({
          filename,
          sql: fs.readFileSync(path.join(migDir, filename), 'utf-8'),
        }))
    : [];
  res.json({ migrations: files });
});

app.get('/api/admin/supabase-status', requireWorkspace, requireInternalRole, async (_req, res) => {
  const probe = await probeSupabaseConnection();
  res.json(probe);
});

app.get('/api/notifications', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const userId = req.tenant!.user.id;
  const items = db.notifications.filter(
    (n) => n.workspaceId === wsId && n.userId === userId
  );
  res.json({ notifications: items });
});

app.post('/api/notifications/read-all', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  for (const n of db.notifications) {
    if (n.workspaceId === req.tenant!.workspace.id && n.userId === req.tenant!.user.id) {
      n.isRead = true;
    }
  }
  saveDb();
  res.json({ ok: true });
});

app.patch('/api/notifications/:id/read', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const item = db.notifications.find(
    (n) =>
      n.id === req.params.id &&
      n.workspaceId === req.tenant!.workspace.id &&
      n.userId === req.tenant!.user.id
  );
  if (item) {
    item.isRead = true;
    saveDb();
  }
  res.json({ ok: true });
});

app.get('/api/search', requireWorkspace, (req: AuthedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) return res.json({ results: [] });
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const isClient = req.tenant!.membership.roleKey === 'client';
  const portalClientId = req.tenant!.clientIdForPortal;

  const results: { type: string; id: string; title: string; subtitle: string; route: string }[] = [];

  if (!isClient) {
    for (const c of db.clients.filter((x) => x.workspaceId === wsId)) {
      if (c.businessName.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) {
        results.push({ type: 'Client', id: c.id, title: c.businessName, subtitle: c.name, route: 'clients' });
      }
    }
    for (const l of db.leads.filter((x) => x.workspaceId === wsId)) {
      if (l.companyName.toLowerCase().includes(q) || l.contactName.toLowerCase().includes(q)) {
        results.push({ type: 'Lead', id: l.id, title: l.companyName, subtitle: `₦${l.dealValue.toLocaleString('en-NG')} · ${l.stage}`, route: 'crm' });
      }
    }
  }

  for (const p of db.projects.filter((x) => x.workspaceId === wsId && (!isClient || x.clientId === portalClientId))) {
    if (p.name.toLowerCase().includes(q)) {
      results.push({ type: 'Project', id: p.id, title: p.name, subtitle: p.status.replace('_', ' '), route: 'projects' });
    }
  }

  for (const t of db.tasks.filter((x) => x.workspaceId === wsId && (!isClient || (x.clientVisible && x.clientId === portalClientId)))) {
    if (t.title.toLowerCase().includes(q)) {
      results.push({ type: 'Task', id: t.id, title: t.title, subtitle: `${t.priority} · Due ${t.dueDate}`, route: 'tasks' });
    }
  }

  for (const s of db.sops.filter((x) => x.workspaceId === wsId && (!isClient || (x.status === 'published' && x.visibility === 'client')))) {
    if (s.title.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)) {
      results.push({ type: 'SOP', id: s.id, title: s.title, subtitle: s.category, route: 'sops' });
    }
  }

  for (const f of db.files.filter((x) => x.workspaceId === wsId && (!isClient || (x.clientVisible && x.clientId === portalClientId)))) {
    if (f.name.toLowerCase().includes(q)) {
      results.push({ type: 'File', id: f.id, title: f.name, subtitle: f.category, route: 'files' });
    }
  }

  for (const inv of db.invoices.filter((x) => x.workspaceId === wsId && (!isClient || x.clientId === portalClientId))) {
    if (inv.invoiceNumber.toLowerCase().includes(q)) {
      results.push({ type: 'Invoice', id: inv.id, title: inv.invoiceNumber, subtitle: `${inv.currency || 'NGN'} ${inv.totalAmount.toLocaleString('en-US')} · ${inv.status}`, route: 'billing' });
    }
  }

  res.json({ results: results.slice(0, 15) });
});

// ---------------------------------------------------------------------------
// Platform SuperAdmin SaaS Control Endpoints
// ---------------------------------------------------------------------------
app.get('/api/superadmin/overview', requireSuperAdmin, async (_req: AuthedRequest, res) => {
  const { rates: fxRates } = await getRates();
  const invoiceNgn = (i: { totalAmount: number; currency?: string }) =>
    convertToBaseSync(i.totalAmount, i.currency, fxRates);
  const db = getDb();
  const tenants = db.workspaces.map((workspace) => {
    const owner = db.profiles.find((p) => p.id === workspace.ownerId) || null;
    const subscription = db.subscriptions.find((s) => s.workspaceId === workspace.id) || null;
    const plan = subscription
      ? db.pricingPlans.find((p) => p.id === subscription.planId) || null
      : null;
    const members = db.workspaceMembers.filter(
      (m) => m.workspaceId === workspace.id && m.status === 'active'
    );
    const clients = db.clients.filter((c) => c.workspaceId === workspace.id);
    const projects = db.projects.filter((p) => p.workspaceId === workspace.id && !p.isArchived);
    const invoices = db.invoices.filter((i) => i.workspaceId === workspace.id);
    const paidRevenue = invoices
      .filter((i) => i.status === 'paid')
      .reduce((sum, i) => sum + invoiceNgn(i), 0);
    const outstandingRevenue = invoices
      .filter((i) => i.status === 'sent' || i.status === 'overdue')
      .reduce((sum, i) => sum + invoiceNgn(i), 0);

    return {
      workspace,
      owner,
      subscription,
      plan,
      memberCount: members.length,
      clientCount: clients.length,
      projectCount: projects.length,
      paidRevenue,
      outstandingRevenue,
    };
  });

  const platformMrr = tenants.reduce((sum, t) => {
    if (!t.subscription || t.subscription.status !== 'active' || !t.plan) return sum;
    const price =
      t.subscription.billingCycle === 'annual' ? t.plan.annualPrice : t.plan.monthlyPrice;
    return sum + price;
  }, 0);

  const totalUsers = db.profiles.filter((p) => p.platformRole !== 'superadmin').length;
  const totalClients = db.clients.length;
  const totalTenantRevenue = tenants.reduce((sum, t) => sum + t.paidRevenue, 0);

  res.json({
    metrics: {
      totalCompanies: db.workspaces.length,
      activeSubscriptions: tenants.filter((t) => t.subscription?.status === 'active').length,
      platformMrr,
      totalUsers,
      totalClients,
      totalTenantRevenue,
      pendingInquiries: db.contactInquiries.length,
    },
    tenants,
    plans: db.pricingPlans,
    inquiries: db.contactInquiries,
    transactions: db.paymentTransactions.slice(0, 40),
    recentAuditLogs: db.auditLogs.slice(0, 25),
  });
});

app.post('/api/superadmin/workspaces', requireSuperAdmin, async (req: AuthedRequest, res) => {
  const { companyName, industry, address, ownerName, ownerEmail, planId, billingCycle } =
    req.body ?? {};
  if (!companyName || !ownerName || !ownerEmail) {
    return res.status(400).json({ error: 'Company name, owner name, and owner email are required.' });
  }
  const db = getDb();
  const normalizedEmail = String(ownerEmail).trim().toLowerCase();
  let owner = db.profiles.find((p) => p.email.toLowerCase() === normalizedEmail);
  if (!owner) {
    owner = {
      id: newId('usr'),
      email: normalizedEmail,
      fullName: String(ownerName).trim(),
      avatarUrl: '/src/assets/images/avatar_admin_user_1795368211943.jpg',
      jobTitle: `Managing Director, ${String(companyName).trim()}`,
      phone: '',
      timezone: 'UTC',
      platformRole: 'user',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    db.profiles.push(owner);
    db.credentials.push({
      userId: owner.id,
      passwordHash: hashPassword(randomPassword()),
    });
  }

  const wsId = newId('ws');
  const wsName = String(companyName).trim();
  const roleAdminId = newId('role');
  const roleMemberId = newId('role');
  const roleClientId = newId('role');

  const workspace = {
    id: wsId,
    name: wsName,
    slug: `${wsName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.floor(Math.random() * 900 + 100)}`,
    industry: String(industry || 'Business Advisory').trim(),
    website: '',
    billingEmail: normalizedEmail,
    address: String(address || '').trim(),
    currency: 'NGN',
    ownerId: owner.id,
    createdAt: new Date().toISOString(),
  };
  db.workspaces.unshift(workspace);
  db.roles.push(
    {
      id: roleAdminId,
      workspaceId: wsId,
      name: 'Workspace Admin',
      slug: 'admin',
      description: 'Full administrative control',
      isSystem: true,
      permissions: ALL_PERMISSIONS,
    },
    {
      id: roleMemberId,
      workspaceId: wsId,
      name: 'Delivery Lead',
      slug: 'member',
      description: 'Standard team delivery permissions',
      isSystem: true,
      permissions: MEMBER_DEFAULT_PERMISSIONS,
    },
    {
      id: roleClientId,
      workspaceId: wsId,
      name: 'Client Portal User',
      slug: 'client',
      description: 'Isolated client portal access',
      isSystem: true,
      permissions: CLIENT_DEFAULT_PERMISSIONS,
    }
  );
  db.workspaceMembers.push({
    id: newId('wm'),
    workspaceId: wsId,
    userId: owner.id,
    roleKey: 'admin',
    customRoleId: roleAdminId,
    status: 'active',
    joinedAt: new Date().toISOString(),
  });
  db.subscriptions.push({
    id: newId('sub'),
    workspaceId: wsId,
    planId: planId || 'plan_operations',
    billingCycle: billingCycle === 'annual' ? 'annual' : 'monthly',
    status: 'active',
    currentPeriodEnd: '2026-12-22',
  });
  db.conversations.push({
    id: newId('conv'),
    workspaceId: wsId,
    channelType: 'internal',
    title: `${wsName} Team Operations`,
  });
  saveDb();
  logAudit(wsId, req.auth!.user, 'SUPERADMIN_PROVISIONED_COMPANY', 'workspace', wsId, {
    companyName: wsName,
    ownerEmail: normalizedEmail,
  });
  const ownerMember = db.workspaceMembers.find((m) => m.workspaceId === wsId && m.userId === owner.id)!;
  const ownerToken = issueInvite(ownerMember.id, req.auth!.user.id, !profileHasUsableLogin(owner.id));
  sendInviteEmail(ownerMember.id, ownerToken, 'The Structura team');
  res.status(201).json({ workspace, owner });
});

app.patch(
  '/api/superadmin/workspaces/:id/subscription',
  requireSuperAdmin,
  (req: AuthedRequest, res) => {
    const { planId, billingCycle, status } = req.body ?? {};
    const db = getDb();
    const ws = db.workspaces.find((w) => w.id === req.params.id);
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });
    let sub = db.subscriptions.find((s) => s.workspaceId === ws.id);
    if (!sub) {
      sub = {
        id: newId('sub'),
        workspaceId: ws.id,
        planId: planId || 'plan_foundation',
        billingCycle: billingCycle === 'annual' ? 'annual' : 'monthly',
        status: status || 'active',
        currentPeriodEnd: '2026-12-22',
      };
      db.subscriptions.push(sub);
    } else {
      if (planId) sub.planId = planId;
      if (billingCycle) sub.billingCycle = billingCycle;
      if (status) sub.status = status;
    }
    saveDb();
    logAudit(ws.id, req.auth!.user, 'SUPERADMIN_SUBSCRIPTION_UPDATED', 'subscription', sub.id, {
      planId: sub.planId,
      status: sub.status,
    });
    res.json({ subscription: sub });
  }
);

app.patch('/api/superadmin/workspaces/:id', requireSuperAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const ws = db.workspaces.find((w) => w.id === req.params.id);
  if (!ws) return res.status(404).json({ error: 'Workspace not found' });

  const {
    name,
    industry,
    website,
    address,
    billingEmail,
    brandColor,
    logoUrl,
    featureOverrides,
    planId,
    billingCycle,
    subscriptionStatus,
  } = req.body ?? {};

  if (typeof name === 'string' && name.trim()) ws.name = name.trim();
  if (typeof industry === 'string') ws.industry = industry.trim();
  if (typeof website === 'string') ws.website = website.trim();
  if (typeof address === 'string') ws.address = address.trim();
  if (typeof billingEmail === 'string') ws.billingEmail = billingEmail.trim();

  if (brandColor !== undefined) {
    if (!brandColor) {
      ws.brandColor = undefined;
    } else {
      const cleanHex = sanitizeHexColor(brandColor);
      if (!cleanHex) return res.status(400).json({ error: 'Invalid hex color code.' });
      ws.brandColor = cleanHex;
    }
  }

  if (logoUrl !== undefined) {
    const cleanLogo = sanitizeImageUrl(logoUrl);
    if (cleanLogo === null) {
      return res.status(400).json({ error: 'Invalid logo image or URL.' });
    }
    ws.logoUrl = cleanLogo || undefined;
  }

  if (featureOverrides && typeof featureOverrides === 'object') {
    const allowedKeys: PlanFeatureKey[] = [
      'aiAssistant',
      'crmPipeline',
      'analytics',
      'customBranding',
      'customRoles',
      'proInvoicing',
    ];
    const cleanOverrides: Partial<PlanFeatureFlags> = {};
    for (const key of allowedKeys) {
      if (typeof featureOverrides[key] === 'boolean') {
        cleanOverrides[key] = featureOverrides[key];
      }
    }
    ws.featureOverrides = Object.keys(cleanOverrides).length > 0 ? cleanOverrides : undefined;
  }

  let sub = db.subscriptions.find((s) => s.workspaceId === ws.id);
  if (planId || billingCycle || subscriptionStatus) {
    if (!sub) {
      sub = {
        id: newId('sub'),
        workspaceId: ws.id,
        planId: planId || 'plan_foundation',
        billingCycle: billingCycle === 'annual' ? 'annual' : 'monthly',
        status: subscriptionStatus || 'active',
        currentPeriodEnd: '2026-12-22',
      };
      db.subscriptions.push(sub);
    } else {
      if (planId) sub.planId = planId;
      if (billingCycle) sub.billingCycle = billingCycle;
      if (subscriptionStatus) sub.status = subscriptionStatus;
    }
  }

  saveDb();
  logAudit(ws.id, req.auth!.user, 'SUPERADMIN_WORKSPACE_UPDATED', 'workspace', ws.id, {
    name: ws.name,
    planId: sub?.planId || '',
    status: sub?.status || '',
  });
  res.json({ workspace: ws, subscription: sub || null });
});

app.patch(
  '/api/superadmin/pricing-plans/:id',
  requireSuperAdmin,
  (req: AuthedRequest, res) => {
    const db = getDb();
    const plan = db.pricingPlans.find((p) => p.id === req.params.id);
    if (!plan) return res.status(404).json({ error: 'Plan not found' });
    const fields = [
      'name',
      'audience',
      'monthlyPrice',
      'annualPrice',
      'clientLimit',
      'seatLimit',
      'isActive',
      'features',
      'featureFlags',
    ] as const;
    for (const k of fields) {
      if (req.body?.[k] !== undefined) {
        (plan as unknown as Record<string, unknown>)[k] =
          k === 'monthlyPrice' || k === 'annualPrice' || k === 'clientLimit' || k === 'seatLimit'
            ? Number(req.body[k])
            : req.body[k];
      }
    }
    saveDb();
    logAudit(db.workspaces[0]?.id || 'platform', req.auth!.user, 'SUPERADMIN_PLAN_UPDATED', 'plan', plan.id, {
      name: plan.name,
      monthlyPrice: plan.monthlyPrice,
    });
    res.json({ plan });
  }
);

app.delete('/api/superadmin/inquiries/:id', requireSuperAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.contactInquiries.findIndex((i) => i.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Inquiry not found' });
  db.contactInquiries.splice(idx, 1);
  saveDb();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Super Admin: email broadcasts (one user, selected users, owners, or everyone)
// ---------------------------------------------------------------------------
function isSafeHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === 'localhost');
  } catch {
    return false;
  }
}

function broadcastRecipients(
  db: DatabaseState,
  audience: string,
  recipientIds: unknown
): Array<{ email: string; fullName: string }> {
  const active = db.profiles.filter((p) => p.isActive && p.email.includes('@') && isDeliverableAddress(p.email));
  let list = active;
  if (audience === 'workspace_owners') {
    const ownerIds = new Set(db.workspaces.map((w) => w.ownerId));
    list = active.filter((p) => ownerIds.has(p.id));
  } else if (audience === 'selected') {
    const ids = new Set(Array.isArray(recipientIds) ? recipientIds.map(String) : []);
    list = active.filter((p) => ids.has(p.id));
  }
  const seen = new Set<string>();
  return list.filter((p) => {
    const key = p.email.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function readBroadcastBody(body: Record<string, unknown>) {
  const subject = String(body.subject || '').trim();
  const headline = String(body.headline || '').trim();
  const text = String(body.body || '').trim();
  const preheader = String(body.preheader || '').trim();
  const heroImageUrl = isSafeHttpsUrl(body.heroImageUrl) ? String(body.heroImageUrl).trim() : '';
  const ctaLabel = String(body.ctaLabel || '').trim();
  const ctaUrl = isSafeHttpsUrl(body.ctaUrl) ? String(body.ctaUrl).trim() : '';
  return { subject, headline, body: text, preheader, heroImageUrl, ctaLabel, ctaUrl };
}

// ---------------------------------------------------------------------------
// Support: one ticket store shared by workspace users, website visitors and the Super Admin
// ---------------------------------------------------------------------------
const SUPPORT_SUBJECT_MAX = 140;
const SUPPORT_BODY_MAX = 5000;

function supportTickets(db: DatabaseState) {
  return (db.supportTickets ??= []);
}
function supportMessages(db: DatabaseState) {
  return (db.supportMessages ??= []);
}
function hashSupportToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
function cleanSupportText(value: unknown, max: number) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
}
/** Ticket as sent to clients: never includes visitor token hashes. */
function publicTicket(t: SupportTicket) {
  const { visitorTokenHashes: _hidden, ...rest } = t;
  return rest;
}
function ticketThread(db: DatabaseState, ticketId: string) {
  return supportMessages(db)
    .filter((m) => m.ticketId === ticketId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
function nextTicketNumber(db: DatabaseState) {
  return supportTickets(db).reduce((max, t) => Math.max(max, t.number), 1000) + 1;
}
function supportThreadUrl(ticket: SupportTicket, visitorToken?: string) {
  if (ticket.source === 'workspace') return `${appUrl()}/workspace/support`;
  return visitorToken ? `${appUrl()}/?support=${encodeURIComponent(visitorToken)}` : appUrl();
}
function platformAdminEmails(db: DatabaseState) {
  return Array.from(
    new Set([
      ...db.profiles.filter((p) => p.platformRole === 'superadmin' && p.isActive).map((p) => p.email),
      ...superAdminEmails(),
    ])
  );
}

function addSupportMessage(
  db: DatabaseState,
  ticket: SupportTicket,
  author: 'requester' | 'staff',
  authorName: string,
  body: string
) {
  const now = new Date().toISOString();
  const message: SupportMessage = { id: newId('smsg'), ticketId: ticket.id, author, authorName, body, createdAt: now };
  supportMessages(db).push(message);
  const staffHadRead = !ticket.unreadByStaff;
  ticket.lastMessageAt = now;
  ticket.updatedAt = now;
  ticket.lastMessageBy = author;
  ticket.messageCount = (ticket.messageCount || 0) + 1;
  if (author === 'requester') {
    ticket.unreadByStaff = true;
    if (ticket.status === 'resolved') ticket.status = 'open';
  } else {
    ticket.unreadByRequester = true;
  }
  return { message, staffHadRead };
}

/** Email the Structura team about a requester message (always for new tickets; otherwise once per unread burst). */
function alertSupportTeam(db: DatabaseState, ticket: SupportTicket, body: string, isNewTicket: boolean, staffHadRead: boolean) {
  if (!isNewTicket && !staffHadRead) return;
  const to = platformAdminEmails(db);
  if (!to.length) return;
  mail(
    to,
    emails.supportNewMessageAdmin({
      ticketNumber: ticket.number,
      subject: ticket.subject,
      fromName: ticket.requesterName,
      fromEmail: ticket.requesterEmail,
      organization: ticket.workspaceName,
      message: body,
      isNewTicket,
    })
  );
}

function canSeeAllWorkspaceTickets(req: AuthedRequest) {
  return req.tenant!.permissions.includes('users.manage');
}
function findWorkspaceTicket(req: AuthedRequest, id: string) {
  const db = getDb();
  const ticket = supportTickets(db).find((t) => t.id === id && t.workspaceId === req.tenant!.workspace.id);
  if (!ticket) return null;
  if (!canSeeAllWorkspaceTickets(req) && ticket.requesterUserId !== req.tenant!.user.id) return null;
  return ticket;
}

// --- Workspace users -------------------------------------------------------
app.get('/api/support/tickets', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const all = canSeeAllWorkspaceTickets(req);
  const tickets = supportTickets(db)
    .filter((t) => t.workspaceId === wsId && (all || t.requesterUserId === req.tenant!.user.id))
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
    .map(publicTicket);
  res.json({ tickets, unread: tickets.filter((t) => t.unreadByRequester).length });
});

app.post('/api/support/tickets', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const subject = cleanSupportText(req.body?.subject, SUPPORT_SUBJECT_MAX);
  const body = cleanSupportText(req.body?.message, SUPPORT_BODY_MAX);
  if (!subject || !body) return res.status(400).json({ error: 'Add a subject and a message.' });
  const db = getDb();
  const { user, workspace } = req.tenant!;
  const now = new Date().toISOString();
  const ticket: SupportTicket = {
    id: newId('tkt'),
    number: nextTicketNumber(db),
    subject,
    status: 'open',
    source: 'workspace',
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    requesterUserId: user.id,
    requesterName: user.fullName,
    requesterEmail: user.email,
    createdAt: now,
    updatedAt: now,
    lastMessageAt: now,
    lastMessageBy: 'requester',
    unreadByStaff: true,
    unreadByRequester: false,
    messageCount: 0,
  };
  supportTickets(db).push(ticket);
  addSupportMessage(db, ticket, 'requester', user.fullName, body);
  saveDb();
  logAudit(workspace.id, user, 'SUPPORT_TICKET_CREATED', 'support_ticket', ticket.id, { number: ticket.number });
  alertSupportTeam(db, ticket, body, true, true);
  mail(user.email, emails.supportReceived({ name: user.fullName, ticketNumber: ticket.number, subject, threadUrl: supportThreadUrl(ticket) }));
  res.status(201).json({ ticket: publicTicket(ticket), messages: ticketThread(db, ticket.id) });
});

app.get('/api/support/tickets/:id', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const ticket = findWorkspaceTicket(req, req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Support request not found.' });
  const db = getDb();
  if (ticket.unreadByRequester && ticket.requesterUserId === req.tenant!.user.id) {
    ticket.unreadByRequester = false;
    saveDb();
  }
  res.json({ ticket: publicTicket(ticket), messages: ticketThread(db, ticket.id) });
});

app.post('/api/support/tickets/:id/messages', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const ticket = findWorkspaceTicket(req, req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Support request not found.' });
  const body = cleanSupportText(req.body?.message, SUPPORT_BODY_MAX);
  if (!body) return res.status(400).json({ error: 'Write a message first.' });
  const db = getDb();
  const { staffHadRead } = addSupportMessage(db, ticket, 'requester', req.tenant!.user.fullName, body);
  saveDb();
  alertSupportTeam(db, ticket, body, false, staffHadRead);
  res.status(201).json({ ticket: publicTicket(ticket), messages: ticketThread(db, ticket.id) });
});

// --- Website visitors (token-based, no account) ----------------------------
app.use('/api/public/support/start', rateLimit('support-start', 5, 60 * MIN));
app.use('/api/public/support/resume', rateLimit('support-resume', 5, 60 * MIN));
app.use('/api/public/support', rateLimit('support', 120, 15 * MIN));

function visitorTicket(req: express.Request) {
  const token = String(req.headers['x-support-token'] || '').trim();
  if (!token || token.length < 20 || token.length > 200) return null;
  const hash = hashSupportToken(token);
  const db = getDb();
  return supportTickets(db).find((t) => t.source === 'website' && t.visitorTokenHashes?.includes(hash)) || null;
}
function issueVisitorToken(ticket: SupportTicket) {
  const token = crypto.randomBytes(24).toString('base64url');
  ticket.visitorTokenHashes = [hashSupportToken(token), ...(ticket.visitorTokenHashes || [])].slice(0, 5);
  return token;
}

app.post('/api/public/support/start', (req, res) => {
  if (req.body?.website) return res.status(201).json({ ok: true }); // bot trap
  const name = cleanSupportText(req.body?.name, 120);
  const email = cleanSupportText(req.body?.email, 254).toLowerCase();
  const body = cleanSupportText(req.body?.message, SUPPORT_BODY_MAX);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !body) {
    return res.status(400).json({ error: 'Enter your name, a valid email and a message.' });
  }
  const db = getDb();
  const now = new Date().toISOString();
  const subject = body.split('\n')[0].slice(0, 80) || 'Website enquiry';
  const ticket: SupportTicket = {
    id: newId('tkt'),
    number: nextTicketNumber(db),
    subject,
    status: 'open',
    source: 'website',
    requesterName: name,
    requesterEmail: email,
    createdAt: now,
    updatedAt: now,
    lastMessageAt: now,
    lastMessageBy: 'requester',
    unreadByStaff: true,
    unreadByRequester: false,
    messageCount: 0,
  };
  const token = issueVisitorToken(ticket);
  supportTickets(db).push(ticket);
  addSupportMessage(db, ticket, 'requester', name, body);
  saveDb();
  alertSupportTeam(db, ticket, body, true, true);
  mail(email, emails.supportReceived({ name, ticketNumber: ticket.number, subject, threadUrl: supportThreadUrl(ticket, token) }));
  res.status(201).json({ token, ticket: publicTicket(ticket), messages: ticketThread(db, ticket.id) });
});

app.get('/api/public/support/thread', (req, res) => {
  const ticket = visitorTicket(req);
  if (!ticket) return res.status(404).json({ error: 'Conversation not found.', code: 'SUPPORT_TOKEN_INVALID' });
  const db = getDb();
  // ?peek=1 checks for replies without marking them read (chat bubble closed).
  if (ticket.unreadByRequester && req.query.peek !== '1') {
    ticket.unreadByRequester = false;
    saveDb();
  }
  res.json({ ticket: publicTicket(ticket), messages: ticketThread(db, ticket.id) });
});

app.post('/api/public/support/messages', (req, res) => {
  const ticket = visitorTicket(req);
  if (!ticket) return res.status(404).json({ error: 'Conversation not found.', code: 'SUPPORT_TOKEN_INVALID' });
  const body = cleanSupportText(req.body?.message, SUPPORT_BODY_MAX);
  if (!body) return res.status(400).json({ error: 'Write a message first.' });
  const db = getDb();
  const { staffHadRead } = addSupportMessage(db, ticket, 'requester', ticket.requesterName, body);
  saveDb();
  alertSupportTeam(db, ticket, body, false, staffHadRead);
  res.status(201).json({ ticket: publicTicket(ticket), messages: ticketThread(db, ticket.id) });
});

/** Email fresh links to a visitor's recent conversations. Always answers the same way (no email enumeration). */
app.post('/api/public/support/resume', (req, res) => {
  const email = cleanSupportText(req.body?.email, 254).toLowerCase();
  const generic = { ok: true, message: 'If we have conversations for that email, we just sent you links to them.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.json(generic);
  const db = getDb();
  const mine = supportTickets(db)
    .filter((t) => t.source === 'website' && t.requesterEmail === email)
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
    .slice(0, 5);
  if (mine.length) {
    const links = mine.map((t) => ({
      label: `#${t.number} · ${t.subject} (${t.status.replace('_', ' ')})`,
      url: supportThreadUrl(t, issueVisitorToken(t)),
    }));
    saveDb();
    mail(email, emails.supportResumeLinks({ name: mine[0].requesterName, links }));
  }
  res.json(generic);
});

// --- Super Admin -----------------------------------------------------------
app.get('/api/superadmin/support', requireSuperAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const status = String(req.query.status || '');
  const q = String(req.query.q || '').trim().toLowerCase();
  const all = supportTickets(db);
  const tickets = all
    .filter(
      (t) =>
        (!status || t.status === status) &&
        (!q ||
          t.subject.toLowerCase().includes(q) ||
          t.requesterName.toLowerCase().includes(q) ||
          t.requesterEmail.toLowerCase().includes(q) ||
          (t.workspaceName || '').toLowerCase().includes(q) ||
          String(t.number).includes(q))
    )
    .sort((a, b) => Number(b.unreadByStaff) - Number(a.unreadByStaff) || b.lastMessageAt.localeCompare(a.lastMessageAt))
    .map(publicTicket);
  res.json({
    tickets,
    counts: {
      open: all.filter((t) => t.status === 'open').length,
      in_progress: all.filter((t) => t.status === 'in_progress').length,
      resolved: all.filter((t) => t.status === 'resolved').length,
      unread: all.filter((t) => t.unreadByStaff).length,
    },
  });
});

app.get('/api/superadmin/support/:id', requireSuperAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const ticket = supportTickets(db).find((t) => t.id === req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Support request not found.' });
  if (ticket.unreadByStaff) {
    ticket.unreadByStaff = false;
    saveDb();
  }
  const workspace = ticket.workspaceId ? db.workspaces.find((w) => w.id === ticket.workspaceId) : undefined;
  const sub = workspace ? db.subscriptions.find((s) => s.workspaceId === workspace.id) : undefined;
  const plan = sub ? db.pricingPlans.find((p) => p.id === sub.planId) : undefined;
  res.json({
    ticket: publicTicket(ticket),
    messages: ticketThread(db, ticket.id),
    organization: workspace
      ? { id: workspace.id, name: workspace.name, billingEmail: workspace.billingEmail, plan: plan?.name || null, status: sub?.status || null }
      : null,
  });
});

app.post('/api/superadmin/support/:id/messages', requireSuperAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const ticket = supportTickets(db).find((t) => t.id === req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Support request not found.' });
  const body = cleanSupportText(req.body?.message, SUPPORT_BODY_MAX);
  if (!body) return res.status(400).json({ error: 'Write a reply first.' });
  const staffName = `${req.auth!.user.fullName.split(' ')[0]} from Structura`;
  addSupportMessage(db, ticket, 'staff', staffName, body);
  ticket.unreadByStaff = false;
  if (ticket.status === 'open') ticket.status = 'in_progress';
  let threadUrl = supportThreadUrl(ticket);
  if (ticket.source === 'website') threadUrl = supportThreadUrl(ticket, issueVisitorToken(ticket));
  if (ticket.source === 'workspace' && ticket.workspaceId && ticket.requesterUserId) {
    db.notifications.unshift({
      id: newId('ntf'),
      workspaceId: ticket.workspaceId,
      userId: ticket.requesterUserId,
      category: 'support',
      title: `Structura support replied (#${ticket.number})`,
      body: body.slice(0, 160),
      isRead: false,
      createdAt: new Date().toISOString(),
    });
  }
  saveDb();
  mail(
    ticket.requesterEmail,
    emails.supportReply({ name: ticket.requesterName, ticketNumber: ticket.number, subject: ticket.subject, reply: body, threadUrl })
  );
  res.status(201).json({ ticket: publicTicket(ticket), messages: ticketThread(db, ticket.id) });
});

app.patch('/api/superadmin/support/:id', requireSuperAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const ticket = supportTickets(db).find((t) => t.id === req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Support request not found.' });
  const status = req.body?.status;
  if (!['open', 'in_progress', 'resolved'].includes(status)) {
    return res.status(400).json({ error: 'Status must be open, in progress or resolved.' });
  }
  ticket.status = status;
  ticket.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ ticket: publicTicket(ticket) });
});

// ---------------------------------------------------------------------------
// Super Admin: payments ledger
// ---------------------------------------------------------------------------
app.get('/api/superadmin/payments', requireSuperAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const status = String(req.query.status || '');
  const mode = String(req.query.mode || '');
  const q = String(req.query.q || '').trim().toLowerCase();
  const all = db.paymentTransactions;
  const rows = all.filter(
    (t) =>
      (!status || t.status === status) &&
      (!mode || t.mode === mode) &&
      (!q ||
        t.reference.toLowerCase().includes(q) ||
        t.workspaceName.toLowerCase().includes(q) ||
        t.payerEmail.toLowerCase().includes(q) ||
        t.targetLabel.toLowerCase().includes(q))
  );
  const sum = (list: typeof all) => list.reduce((s, t) => s + t.amountNgn, 0);
  const live = all.filter((t) => t.mode === 'live');
  res.json({
    gatewayMode: nombaMode(),
    gatewayConfigured: isNombaConfigured(),
    totals: {
      liveCollectedNgn: sum(live.filter((t) => t.status === 'success')),
      liveSuccessCount: live.filter((t) => t.status === 'success').length,
      pendingCount: all.filter((t) => t.status === 'pending').length,
      failedCount: all.filter((t) => t.status === 'failed').length,
      testCount: all.filter((t) => t.mode === 'test').length,
    },
    transactions: rows.slice(0, 500),
  });
});

app.post('/api/superadmin/payments/:id/verify', requireSuperAdmin, async (req: AuthedRequest, res) => {
  const db = getDb();
  const tx = db.paymentTransactions.find((t) => t.id === req.params.id);
  if (!tx) return res.status(404).json({ error: 'Payment not found.' });
  if (!isNombaConfigured()) return res.status(503).json({ error: 'Nomba is not configured.' });
  try {
    const result = await settleTransaction(db, tx);
    if (result.status === 'MODE_MISMATCH') {
      return res.status(409).json({
        error: `This is a ${tx.mode} payment, but the gateway is in ${nombaMode()} mode, so it can't be re-checked now.`,
        transaction: tx,
      });
    }
    res.json({ paid: result.paid, status: tx.status, nombaStatus: tx.nombaStatus, transaction: tx });
  } catch (err) {
    console.error('[structura] Super Admin payment verify error:', err);
    res.status(502).json({ error: 'Could not reach Nomba. Please try again.' });
  }
});

app.get('/api/superadmin/email/status', requireSuperAdmin, (_req, res) => {
  res.json({
    configured: isEmailConfigured(),
    from: (process.env.EMAIL_FROM || 'info@structurahq.com').trim(),
    logoUrl: logoUrl(),
    appUrl: appUrl(),
  });
});

app.get('/api/superadmin/email/recipients', requireSuperAdmin, (_req, res) => {
  const db = getDb();
  const ownerIds = new Set(db.workspaces.map((w) => w.ownerId));
  const recipients = db.profiles
    .filter((p) => p.isActive && isDeliverableAddress(p.email))
    .map((p) => {
      const wsIds = db.workspaceMembers.filter((m) => m.userId === p.id).map((m) => m.workspaceId);
      return {
        id: p.id,
        fullName: p.fullName,
        email: p.email,
        isOwner: ownerIds.has(p.id),
        workspaces: db.workspaces.filter((w) => wsIds.includes(w.id)).map((w) => w.name),
      };
    });
  res.json({ recipients, broadcasts: (db.emailBroadcasts || []).slice(0, 25) });
});

app.post('/api/superadmin/email/upload-image', requireSuperAdmin, async (req: AuthedRequest, res) => {
  const { dataUrl, fileName } = req.body ?? {};
  const match = typeof dataUrl === 'string' ? dataUrl.match(/^data:(image\/(png|jpeg|webp|gif));base64,(.+)$/) : null;
  if (!match) return res.status(400).json({ error: 'Upload a PNG, JPG, WebP or GIF image.' });
  const bytes = Buffer.from(match[3], 'base64');
  if (bytes.length > 3 * 1024 * 1024) {
    return res.status(413).json({ error: 'Image is too large. Keep it under 3 MB.' });
  }
  const admin = isServerSupabaseAdminConfigured() ? getSupabaseAdminClient() : null;
  if (!admin) return res.status(503).json({ error: 'Image storage is not configured.' });
  const ext = match[2] === 'jpeg' ? 'jpg' : match[2];
  const safeName = String(fileName || 'hero')
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40) || 'hero';
  const objectPath = `broadcasts/${Date.now()}-${safeName}.${ext}`;
  const { error } = await admin.storage
    .from('email-assets')
    .upload(objectPath, bytes, { contentType: match[1], upsert: false, cacheControl: '31536000' });
  if (error) return res.status(500).json({ error: `Upload failed: ${error.message}` });
  const { data } = admin.storage.from('email-assets').getPublicUrl(objectPath);
  res.status(201).json({ url: data.publicUrl });
});

app.post('/api/superadmin/email/preview', requireSuperAdmin, (req: AuthedRequest, res) => {
  const b = readBroadcastBody(req.body ?? {});
  const message = emails.broadcast({
    ...b,
    subject: b.subject || 'Preview',
    headline: b.headline || 'Your headline goes here',
    body: b.body || 'Your message goes here.',
    recipientName: req.auth!.user.fullName,
  });
  res.json({ html: message.html, subject: message.subject });
});

app.post('/api/superadmin/email/send', requireSuperAdmin, async (req: AuthedRequest, res) => {
  const { audience, recipientIds, testOnly } = req.body ?? {};
  const b = readBroadcastBody(req.body ?? {});
  if (!b.subject || !b.headline || !b.body) {
    return res.status(400).json({ error: 'Subject, headline and message are required.' });
  }
  if ((b.ctaLabel && !b.ctaUrl) || (!b.ctaLabel && req.body?.ctaUrl)) {
    return res.status(400).json({ error: 'A button needs both a label and a valid https:// link.' });
  }
  if (!isEmailConfigured()) {
    return res.status(503).json({ error: 'Email sending is not configured (RESEND_API_KEY missing).' });
  }
  const db = getDb();
  const me = req.auth!.user;
  const recipients = testOnly
    ? [{ email: me.email, fullName: me.fullName }]
    : broadcastRecipients(db, String(audience || ''), recipientIds);
  if (!['all', 'workspace_owners', 'selected'].includes(String(audience)) && !testOnly) {
    return res.status(400).json({ error: 'Choose who should receive this email.' });
  }
  if (!recipients.length) return res.status(400).json({ error: 'No recipients match that selection.' });

  const messages = recipients.map((r) => ({
    to: r.email,
    ...emails.broadcast({ ...b, subject: testOnly ? `[Test] ${b.subject}` : b.subject, recipientName: r.fullName }),
  }));
  const result = await sendBatch(messages);

  if (!testOnly) {
    db.emailBroadcasts = db.emailBroadcasts || [];
    db.emailBroadcasts.unshift({
      id: newId('eml'),
      subject: b.subject,
      headline: b.headline,
      audience: audience as 'all' | 'workspace_owners' | 'selected',
      recipientCount: recipients.length,
      sentCount: result.sent,
      failedCount: result.failed,
      heroImageUrl: b.heroImageUrl || undefined,
      sentByEmail: me.email,
      createdAt: new Date().toISOString(),
    });
    db.emailBroadcasts = db.emailBroadcasts.slice(0, 200);
    saveDb();
  }
  if (result.sent === 0) {
    return res.status(502).json({ error: result.errors[0] || 'Email could not be sent.', ...result });
  }
  res.json({
    ok: true,
    sent: result.sent,
    failed: result.failed,
    errors: result.errors,
    message: testOnly
      ? `Test email sent to ${me.email}.`
      : `Sent to ${result.sent} of ${recipients.length} recipient${recipients.length === 1 ? '' : 's'}.`,
    broadcasts: (db.emailBroadcasts || []).slice(0, 25),
  });
});

// ---------------------------------------------------------------------------
// AI Operations Assistant (Server-Side Gemini 4 Hydrogen)
// ---------------------------------------------------------------------------
app.post(
  '/api/ai/perform-task',
  requireWorkspace,
  requirePlanFeature('aiAssistant', 'Growth'),
  async (req: AuthedRequest, res) => {
  try {
    const db = getDb();
    const ws = req.tenant!.workspace;
    const user = req.tenant!.user;
    const {
      taskId,
      title,
      description,
      priority,
      dueDate,
      actionType,
      customInstruction,
    } = req.body ?? {};

    const task = taskId
      ? db.tasks.find((t) => t.id === taskId && t.workspaceId === ws.id)
      : undefined;

    if (
      task &&
      req.tenant!.membership.roleKey === 'client' &&
      (!task.clientVisible || task.clientId !== req.tenant!.clientIdForPortal)
    ) {
      return res.status(403).json({ error: 'Access denied to this task.' });
    }

    const resolvedTitle = String(title || task?.title || '').trim();
    if (!resolvedTitle) {
      return res.status(400).json({ error: 'A task title is required for AI execution.' });
    }

    const allowedActions: AiTaskActionType[] = [
      'execute',
      'subtasks',
      'client_update',
      'sop_draft',
      'custom',
    ];
    const safeAction: AiTaskActionType = allowedActions.includes(actionType)
      ? actionType
      : 'execute';

    const client = task?.clientId
      ? db.clients.find((c) => c.id === task.clientId && c.workspaceId === ws.id)
      : undefined;
    const project = task?.projectId
      ? db.projects.find((p) => p.id === task.projectId && p.workspaceId === ws.id)
      : undefined;

    const result = await performWorkspaceTask({
      workspaceName: ws.name,
      workspaceIndustry: ws.industry,
      userFullName: user.fullName,
      userRole: user.jobTitle || req.tenant!.membership.roleKey,
      taskTitle: resolvedTitle,
      taskDescription: String(description ?? task?.description ?? '').trim(),
      priority: String(priority || task?.priority || 'medium'),
      dueDate: String(dueDate || task?.dueDate || 'Upcoming'),
      clientName: client?.businessName,
      projectName: project?.name,
      actionType: safeAction,
      customInstruction: customInstruction ? String(customInstruction).trim() : undefined,
    });

    logAudit(ws.id, user, 'AI_TASK_PERFORMED', 'task', task?.id || 'adhoc', {
      actionType: safeAction,
      title: resolvedTitle,
    });

    return res.json({ result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI task execution failed.';
    console.error('[structura] AI error:', message);
    if (/GEMINI_API_KEY/i.test(message)) {
      return res.status(503).json({
        error: 'AI is not switched on yet. The platform owner needs to add an AI key before this works.',
        code: 'AI_NOT_CONFIGURED',
      });
    }
    return res.status(502).json({ error: 'The AI assistant could not finish that request. Please try again in a moment.' });
  }
});

app.post(
  '/api/ai/prioritize-day',
  requireWorkspace,
  requirePlanFeature('aiAssistant', 'Growth'),
  async (req: AuthedRequest, res) => {
  try {
    const db = getDb();
    const ws = req.tenant!.workspace;
    const user = req.tenant!.user;

    let openTasks = db.tasks.filter(
      (t) => t.workspaceId === ws.id && t.status !== 'completed'
    );
    if (req.tenant!.membership.roleKey === 'client') {
      openTasks = openTasks.filter(
        (t) => t.clientVisible && t.clientId === req.tenant!.clientIdForPortal
      );
    }

    const clientMap = new Map(
      db.clients.filter((c) => c.workspaceId === ws.id).map((c) => [c.id, c.businessName])
    );

    const activeProjects = db.projects
      .filter((p) => p.workspaceId === ws.id && !p.isArchived && p.status !== 'completed')
      .map((p) => ({
        name: p.name,
        priority: p.priority,
        progress: p.progress,
        deadline: p.deadline,
      }));

    const plan = await prioritizeWorkspaceDay({
      workspaceName: ws.name,
      userFullName: user.fullName,
      tasks: openTasks.map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        status: t.status,
        dueDate: t.dueDate,
        clientName: t.clientId ? clientMap.get(t.clientId) : undefined,
      })),
      projects: activeProjects,
    });

    logAudit(ws.id, user, 'AI_DAY_PRIORITIZED', 'workspace', ws.id);
    return res.json({ plan });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI priority briefing failed.';
    console.error('[structura] AI error:', message);
    if (/GEMINI_API_KEY/i.test(message)) {
      return res.status(503).json({
        error: 'AI is not switched on yet. The platform owner needs to add an AI key before this works.',
        code: 'AI_NOT_CONFIGURED',
      });
    }
    return res.status(502).json({ error: 'The AI assistant could not finish that request. Please try again in a moment.' });
  }
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Serving on Port 3000
// ---------------------------------------------------------------------------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 still injects /@vite/client even when hmr/ws are false; serve a
    // clean no-WebSocket shim with all expected exports so CSS & modules load
    // cleanly without attempting a failing WebSocket connection.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
export class ErrorOverlay extends HTMLElement {}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function updateStyle(id, content) {
  let style = document.querySelector(\`style[data-vite-dev-id="\${CSS.escape(id)}"]\`);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = document.querySelector(\`style[data-vite-dev-id="\${CSS.escape(id)}"]\`);
  if (style) style.remove();
}
export function injectQuery(url) {
  return url;
}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`STRUCTURA server listening on http://0.0.0.0:${PORT}`);
  });
}

export default app;

if (process.env.VERCEL !== '1') {
  void startServer();
}
