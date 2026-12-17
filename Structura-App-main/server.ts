import 'dotenv/config';
import express from 'express';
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
} from './server/db.ts';
import type { PlanFeatureFlags, PlanFeatureKey } from './src/types/database.ts';
import {
  clearSessionCookies,
  createSessionToken,
  getOptionalSessionUser,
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

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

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
  const { name, email, company, message } = req.body ?? {};
  if (!name || !email || !message || !String(email).includes('@')) {
    return res.status(400).json({ error: 'Please provide a valid name, email, and message.' });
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
  const normalizedEmail = String(email).trim().toLowerCase();
  const db = getDb();
  let user = db.profiles.find(
    (p) => p.email.toLowerCase() === normalizedEmail
  );

  // If Supabase Auth is configured and user is not in local cache or authenticates via Supabase
  if (isServerSupabaseConfigured()) {
    const publicClient = getSupabasePublicClient();
    if (publicClient) {
      const { data: sbAuth, error: sbErr } = await publicClient.auth.signInWithPassword({
        email: normalizedEmail,
        password: String(password),
      });
      if (!sbErr && sbAuth.user) {
        if (!user) {
          user = {
            id: sbAuth.user.id,
            email: normalizedEmail,
            fullName:
              String(sbAuth.user.user_metadata?.full_name || normalizedEmail.split('@')[0]),
            avatarUrl: '/src/assets/images/avatar_admin_user_1795368211943.jpg',
            jobTitle: 'Workspace Member',
            phone: '',
            timezone: 'America/Los_Angeles',
            isActive: true,
            createdAt: new Date().toISOString(),
          };
          db.profiles.push(user);
          db.credentials.push({ userId: user.id, passwordHash: hashPassword(String(password)) });
          saveDb();
        }
        const payload = buildSessionPayload(user.id);
        if (payload) {
          setSessionCookie(res, user.id, payload.activeWorkspace.id, req);
          return res.json(payload);
        }
      }
    }
  }

  if (!user || !user.isActive) {
    return res.status(401).json({ error: 'Invalid credentials or deactivated account.' });
  }
  const cred = db.credentials.find((c) => c.userId === user.id);
  if (!cred || !verifyPassword(String(password), cred.passwordHash)) {
    return res.status(401).json({ error: 'Invalid credentials.' });
  }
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
  if (!fullName || !email || !password || String(password).length < 6) {
    return res.status(400).json({
      error: 'Full name, valid email, and password (min 6 characters) are required.',
    });
  }
  const db = getDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  if (db.profiles.some((p) => p.email.toLowerCase() === normalizedEmail)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  let userId = newId('usr');
  // Optionally create real Supabase Auth user & sync workspace when configured
  if (isServerSupabaseAdminConfigured()) {
    const admin = getSupabaseAdminClient();
    if (admin) {
      const { data: sbUser, error: sbCreateErr } = await admin.auth.admin.createUser({
        email: normalizedEmail,
        password: String(password),
        email_confirm: true,
        user_metadata: { full_name: String(fullName).trim() },
      });
      if (!sbCreateErr && sbUser.user) {
        userId = sbUser.user.id;
      }
    }
  }

  const wsId = newId('ws');
  const roleAdminId = newId('role');
  const roleMemberId = newId('role');
  const roleClientId = newId('role');
  const wsName = String(workspaceName || `${fullName}'s Workspace`).trim();
  const slug =
    wsName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') +
    '-' +
    Math.floor(Math.random() * 900 + 100);

  db.profiles.push({
    id: userId,
    email: normalizedEmail,
    fullName: String(fullName).trim(),
    avatarUrl: '/src/assets/images/avatar_admin_user_1795368211943.jpg',
    jobTitle: 'Workspace Owner',
    phone: '',
    timezone: 'Africa/Lagos',
    platformRole: 'user',
    isActive: true,
    createdAt: new Date().toISOString(),
  });
  db.credentials.push({ userId, passwordHash: hashPassword(String(password)) });
  db.workspaces.push({
    id: wsId,
    name: wsName,
    slug,
    industry: 'Professional Services',
    website: '',
    billingEmail: normalizedEmail,
    address: 'Lagos, Nigeria',
    currency: 'NGN',
    ownerId: userId,
    createdAt: new Date().toISOString(),
  });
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
    userId,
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
    title: 'General Team Operations',
  });
  saveDb();

  const payload = buildSessionPayload(userId, wsId);
  setSessionCookie(res, userId, wsId, req);
  res.status(201).json(payload);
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
    const userId = verified.sub || newId('usr');
    const displayName = resolvedName || resolvedEmail.split('@')[0];
    const wsId = newId('ws');
    const roleAdminId = newId('role');
    const roleMemberId = newId('role');
    const roleClientId = newId('role');
    const wsName = String(workspaceName || `${displayName}'s Workspace`).trim();
    const slug =
      wsName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') +
      '-' +
      Math.floor(Math.random() * 900 + 100);

    user = {
      id: userId,
      email: resolvedEmail,
      fullName: displayName,
      avatarUrl: resolvedAvatar,
      jobTitle: 'Workspace Owner',
      phone: '',
      timezone: 'Africa/Lagos',
      platformRole: 'user',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    db.profiles.push(user);
    db.workspaces.push({
      id: wsId,
      name: wsName,
      slug,
      industry: 'Professional Services',
      website: '',
      billingEmail: resolvedEmail,
      address: 'Lagos, Nigeria',
      currency: 'NGN',
      ownerId: userId,
      createdAt: new Date().toISOString(),
    });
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
      userId,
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
      title: 'General Team Operations',
    });
    saveDb();
  }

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

app.post('/api/auth/forgot-password', (req, res) => {
  const { email } = req.body ?? {};
  if (!email) return res.status(400).json({ error: 'Email is required.' });
  const db = getDb();
  const user = db.profiles.find(
    (p) => p.email.toLowerCase() === String(email).trim().toLowerCase()
  );
  if (user) {
    const cred = db.credentials.find((c) => c.userId === user.id);
    if (cred) {
      cred.resetToken = newId('rst');
      cred.resetExpiresAt = new Date(Date.now() + 1000 * 60 * 30).toISOString();
      saveDb();
    }
  }
  res.json({
    ok: true,
    message: 'If an account matches that email, password reset instructions have been issued.',
  });
});

app.patch('/api/auth/profile', requireWorkspace, (req: AuthedRequest, res) => {
  const { fullName, jobTitle, phone, timezone, avatarUrl } = req.body ?? {};
  const db = getDb();
  const profile = db.profiles.find((p) => p.id === req.tenant!.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  if (typeof fullName === 'string' && fullName.trim()) profile.fullName = fullName.trim();
  if (typeof jobTitle === 'string') profile.jobTitle = jobTitle.trim();
  if (typeof phone === 'string') profile.phone = phone.trim();
  if (typeof timezone === 'string') profile.timezone = timezone.trim();
  if (typeof avatarUrl === 'string' && avatarUrl.trim()) profile.avatarUrl = avatarUrl.trim();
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
    address: 'Lagos, Nigeria',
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
    const project = {
      id: newId('prj'),
      workspaceId: wsId,
      clientId: clientId || undefined,
      name: String(name).trim(),
      description: String(description || '').trim(),
      status: status || 'planning',
      priority: priority || 'medium',
      progress: status === 'completed' ? 100 : 10,
      deadline: deadline || '2026-12-30',
      assigneeIds: Array.isArray(assigneeIds) ? assigneeIds : [req.tenant!.user.id],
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
    const allowed = ['name', 'description', 'clientId', 'status', 'priority', 'progress', 'deadline', 'assigneeIds', 'isArchived'] as const;
    for (const k of allowed) {
      if (req.body?.[k] !== undefined) {
        (project as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    if (req.body?.status === 'completed') project.progress = 100;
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
    const task = {
      id: newId('tsk'),
      workspaceId: wsId,
      projectId: projectId || undefined,
      clientId: clientId || undefined,
      title: String(title).trim(),
      description: String(description || '').trim(),
      status: status || 'todo',
      priority: priority || 'medium',
      assigneeId: assigneeId || req.tenant!.user.id,
      dueDate: dueDate || '2026-11-30',
      clientVisible: Boolean(clientVisible),
      comments: [],
      attachments: [],
      createdAt: new Date().toISOString(),
    };
    db.tasks.unshift(task);
    saveDb();
    logAudit(wsId, req.tenant!.user, 'TASK_CREATED', 'task', task.id, { title: task.title });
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
    const fields = ['title', 'description', 'projectId', 'clientId', 'status', 'priority', 'assigneeId', 'dueDate', 'clientVisible'] as const;
    for (const k of fields) {
      if (req.body?.[k] !== undefined) {
        (task as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    saveDb();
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

app.get('/api/files', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let files = db.files.filter((f) => f.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    files = files.filter(
      (f) => f.clientVisible && f.clientId === req.tenant!.clientIdForPortal
    );
  }
  res.json({ files });
});

app.post(
  '/api/files',
  requireWorkspace,
  requirePermission('files.write'),
  (req: AuthedRequest, res) => {
    const { name, mimeType, sizeBytes, category, clientId, projectId, clientVisible, previewText } =
      req.body ?? {};
    if (!name) return res.status(400).json({ error: 'File name is required' });
    const db = getDb();
    const effectiveClientId =
      req.tenant!.membership.roleKey === 'client' ? req.tenant!.clientIdForPortal : clientId;
    const file = {
      id: newId('fil'),
      workspaceId: req.tenant!.workspace.id,
      clientId: effectiveClientId || undefined,
      projectId: projectId || undefined,
      name: String(name).trim(),
      mimeType: String(mimeType || 'application/pdf'),
      sizeBytes: Number(sizeBytes || 128000),
      category: String(category || 'Deliverable').trim(),
      clientVisible:
        req.tenant!.membership.roleKey === 'client' ? true : Boolean(clientVisible),
      uploadedByName: req.tenant!.user.fullName,
      previewText: String(previewText || `Uploaded by ${req.tenant!.user.fullName}`).trim(),
      createdAt: new Date().toISOString(),
    };
    db.files.unshift(file);
    saveDb();
    res.status(201).json({ file });
  }
);

app.patch('/api/files/:id', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const db = getDb();
  const file = db.files.find(
    (f) => f.id === req.params.id && f.workspaceId === req.tenant!.workspace.id
  );
  if (!file) return res.status(404).json({ error: 'File not found' });
  if (typeof req.body?.name === 'string' && req.body.name.trim()) file.name = req.body.name.trim();
  if (typeof req.body?.clientVisible === 'boolean') file.clientVisible = req.body.clientVisible;
  if (typeof req.body?.category === 'string') file.category = req.body.category;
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
    db.files.splice(idx, 1);
    saveDb();
    res.json({ ok: true });
  }
);

// ---------------------------------------------------------------------------
// Real-Time Ready Chat & Calendar Endpoints
// ---------------------------------------------------------------------------
app.get('/api/chat', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let conversations = db.conversations.filter((c) => c.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    conversations = conversations.filter(
      (c) => c.channelType === 'client' && c.clientId === req.tenant!.clientIdForPortal
    );
  }
  const convIds = new Set(conversations.map((c) => c.id));
  const messages = db.messages.filter(
    (m) => m.workspaceId === wsId && convIds.has(m.conversationId)
  );
  res.json({ conversations, messages });
});

app.post('/api/chat/messages', requireWorkspace, (req: AuthedRequest, res) => {
  const { conversationId, body, attachmentName } = req.body ?? {};
  if (!conversationId || !body || !String(body).trim()) {
    return res.status(400).json({ error: 'Conversation and message body required' });
  }
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const conv = db.conversations.find(
    (c) => c.id === conversationId && c.workspaceId === wsId
  );
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });
  if (
    req.tenant!.membership.roleKey === 'client' &&
    (conv.channelType !== 'client' || conv.clientId !== req.tenant!.clientIdForPortal)
  ) {
    return res.status(403).json({ error: 'Client isolation: cannot post to internal channel' });
  }
  const msg = {
    id: newId('msg'),
    workspaceId: wsId,
    conversationId: conv.id,
    senderId: req.tenant!.user.id,
    senderName: req.tenant!.user.fullName,
    body: String(body).trim(),
    attachmentName: attachmentName ? String(attachmentName) : undefined,
    readBy: [req.tenant!.user.id],
    createdAt: new Date().toISOString(),
  };
  db.messages.push(msg);
  saveDb();
  res.status(201).json({ message: msg });
});

app.get('/api/calendar', requireWorkspace, (req: AuthedRequest, res) => {
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  let events = db.calendarEvents.filter((e) => e.workspaceId === wsId);
  if (req.tenant!.membership.roleKey === 'client') {
    events = events.filter((e) => e.clientId === req.tenant!.clientIdForPortal);
  }
  res.json({ events });
});

app.post('/api/calendar', requireWorkspace, (req: AuthedRequest, res) => {
  const { title, eventType, startAt, endAt, clientId, projectId, locationOrLink, notes } =
    req.body ?? {};
  if (!title || !startAt) return res.status(400).json({ error: 'Event title and start time required' });
  const db = getDb();
  const wsId = req.tenant!.workspace.id;
  const effectiveClientId =
    req.tenant!.membership.roleKey === 'client' ? req.tenant!.clientIdForPortal : clientId;
  const event = {
    id: newId('evt'),
    workspaceId: wsId,
    title: String(title).trim(),
    eventType:
      req.tenant!.membership.roleKey === 'client'
        ? ('client_booking' as const)
        : eventType || 'meeting',
    startAt: String(startAt),
    endAt: String(endAt || startAt),
    clientId: effectiveClientId || undefined,
    projectId: projectId || undefined,
    locationOrLink: String(locationOrLink || 'Video Bridge').trim(),
    notes: String(notes || '').trim(),
  };
  db.calendarEvents.unshift(event);
  saveDb();
  res.status(201).json({ event });
});

app.delete('/api/calendar/:id', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.calendarEvents.findIndex(
    (e) => e.id === req.params.id && e.workspaceId === req.tenant!.workspace.id
  );
  if (idx === -1) return res.status(404).json({ error: 'Event not found' });
  db.calendarEvents.splice(idx, 1);
  saveDb();
  res.json({ ok: true });
});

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
      currency: currency || 'NGN',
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
    invoice.status = status;
    saveDb();
    logAudit(wsId, req.tenant!.user, `INVOICE_${status.toUpperCase()}`, 'invoice', invoice.id);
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
    paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
    paystackMode: process.env.PAYSTACK_SECRET_KEY?.startsWith('sk_live_') ? 'live' : 'test',
  });
});

// ---------------------------------------------------------------------------
// Paystack Payment Initialization & Verification (Test Mode + Live API Ready)
// ---------------------------------------------------------------------------
app.post('/api/paystack/initialize', requireWorkspace, async (req: AuthedRequest, res) => {
  const { purpose, planId, billingCycle, invoiceId, channel } = req.body ?? {};
  const db = getDb();
  const ws = req.tenant!.workspace;
  const user = req.tenant!.user;

  let amountNgn = 0;
  let targetId = '';
  let targetLabel = '';
  const safeChannel: 'card' | 'bank_transfer' | 'ussd' =
    channel === 'bank_transfer' || channel === 'ussd' ? channel : 'card';

  if (purpose === 'subscription_upgrade') {
    const plan = db.pricingPlans.find((p) => p.id === planId && p.isActive);
    if (!plan) return res.status(404).json({ error: 'Selected plan not found.' });
    const cycle = billingCycle === 'annual' ? 'annual' : 'monthly';
    amountNgn = cycle === 'annual' ? plan.annualPrice * 12 : plan.monthlyPrice;
    targetId = `${plan.id}|${cycle}`;
    targetLabel = `${plan.name} Plan (${cycle === 'annual' ? 'Annual' : 'Monthly'})`;
  } else if (purpose === 'invoice_payment') {
    const inv = db.invoices.find((i) => i.id === invoiceId && i.workspaceId === ws.id);
    if (!inv) return res.status(404).json({ error: 'Invoice not found in workspace.' });
    if (
      req.tenant!.membership.roleKey === 'client' &&
      inv.clientId !== req.tenant!.clientIdForPortal
    ) {
      return res.status(403).json({ error: 'Access denied to this invoice.' });
    }
    amountNgn = Math.max(100, Math.round(inv.totalAmount));
    targetId = inv.id;
    targetLabel = `Invoice ${inv.invoiceNumber}`;
  } else {
    return res.status(400).json({ error: 'Invalid Paystack payment purpose.' });
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  const isLive = Boolean(secretKey?.startsWith('sk_live_'));
  const reference = `PSTK_${isLive ? 'LIVE' : 'TEST'}_${Date.now()}_${Math.floor(
    1000 + Math.random() * 9000
  )}`;
  let authorizationUrl: string | undefined;

  if (secretKey) {
    try {
      const initRes = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: ws.billingEmail || user.email,
          amount: amountNgn * 100,
          currency: 'NGN',
          reference,
          metadata: {
            workspaceId: ws.id,
            purpose,
            targetId,
          },
        }),
      });
      const initJson = (await initRes.json()) as {
        status?: boolean;
        data?: { authorization_url?: string };
      };
      if (initJson.status && initJson.data?.authorization_url) {
        authorizationUrl = initJson.data.authorization_url;
      }
    } catch {
      // Fall back cleanly to built-in test simulation when network/key is unavailable
    }
  }

  const tx = {
    id: newId('pay'),
    reference,
    workspaceId: ws.id,
    workspaceName: ws.name,
    payerEmail: ws.billingEmail || user.email,
    purpose: purpose as 'subscription_upgrade' | 'invoice_payment',
    targetId,
    targetLabel,
    amountNgn,
    channel: safeChannel,
    mode: (isLive ? 'live' : 'test') as 'test' | 'live',
    status: 'pending' as const,
    createdAt: new Date().toISOString(),
  };

  db.paymentTransactions.unshift(tx);
  saveDb();

  res.status(201).json({
    transaction: tx,
    authorizationUrl,
    mode: tx.mode,
    paystackConfigured: Boolean(secretKey),
  });
});

app.post('/api/paystack/verify', requireWorkspace, async (req: AuthedRequest, res) => {
  const { reference, channel } = req.body ?? {};
  if (!reference || typeof reference !== 'string') {
    return res.status(400).json({ error: 'Paystack transaction reference is required.' });
  }
  const db = getDb();
  const ws = req.tenant!.workspace;
  const tx = db.paymentTransactions.find(
    (t) => t.reference === reference && t.workspaceId === ws.id
  );
  if (!tx) return res.status(404).json({ error: 'Payment transaction not found.' });

  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (secretKey && tx.mode === 'live') {
    try {
      const verifyRes = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        { headers: { Authorization: `Bearer ${secretKey}` } }
      );
      const verifyJson = (await verifyRes.json()) as {
        status?: boolean;
        data?: { status?: string };
      };
      if (!verifyJson.status || verifyJson.data?.status !== 'success') {
        tx.status = 'failed';
        saveDb();
        return res.status(402).json({ error: 'Paystack verification did not confirm payment.' });
      }
    } catch {
      return res.status(502).json({ error: 'Unable to reach Paystack verification endpoint.' });
    }
  }

  if (channel === 'card' || channel === 'bank_transfer' || channel === 'ussd') {
    tx.channel = channel;
  }
  tx.status = 'success';
  tx.verifiedAt = new Date().toISOString();

  let updatedSubscription = null;
  let updatedInvoice = null;

  if (tx.purpose === 'subscription_upgrade') {
    const [planId, cycleRaw] = tx.targetId.split('|');
    const cycle = cycleRaw === 'annual' ? 'annual' : 'monthly';
    const nextEnd = new Date();
    nextEnd.setDate(nextEnd.getDate() + (cycle === 'annual' ? 365 : 30));
    const periodEnd = nextEnd.toISOString().slice(0, 10);

    let sub = db.subscriptions.find((s) => s.workspaceId === ws.id);
    if (!sub) {
      sub = {
        id: newId('sub'),
        workspaceId: ws.id,
        planId: planId || 'plan_operations',
        billingCycle: cycle,
        status: 'active',
        currentPeriodEnd: periodEnd,
      };
      db.subscriptions.push(sub);
    } else {
      sub.planId = planId || sub.planId;
      sub.billingCycle = cycle;
      sub.status = 'active';
      sub.currentPeriodEnd = periodEnd;
    }
    updatedSubscription = sub;
    logAudit(ws.id, req.tenant!.user, 'PAYSTACK_SUBSCRIPTION_UPGRADED', 'subscription', sub.id, {
      reference: tx.reference,
      planId: sub.planId,
      amountNgn: tx.amountNgn,
    });
  } else if (tx.purpose === 'invoice_payment') {
    const inv = db.invoices.find((i) => i.id === tx.targetId && i.workspaceId === ws.id);
    if (inv) {
      inv.status = 'paid';
      inv.paymentReference = tx.reference;
      updatedInvoice = inv;
      logAudit(ws.id, req.tenant!.user, 'PAYSTACK_INVOICE_PAID', 'invoice', inv.id, {
        reference: tx.reference,
        amountNgn: tx.amountNgn,
      });
    }
  }

  saveDb();
  const session = buildSessionPayload(req.tenant!.user.id, ws.id);
  res.json({
    transaction: tx,
    subscription: updatedSubscription,
    invoice: updatedInvoice,
    session,
  });
});

app.post(
  '/api/billing/subscription',
  requireWorkspace,
  requirePermission('billing.write'),
  (req: AuthedRequest, res) => {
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
app.get('/api/analytics', requireWorkspace, requireInternalRole, (req: AuthedRequest, res) => {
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

  const paidRevenue = invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + i.totalAmount, 0);
  const outstandingRevenue = invoices
    .filter((i) => i.status === 'sent' || i.status === 'overdue')
    .reduce((sum, i) => sum + i.totalAmount, 0);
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
  (req: AuthedRequest, res) => {
    const { fullName, email, roleKey, jobTitle } = req.body ?? {};
    if (!fullName || !email) {
      return res.status(400).json({ error: 'Name and email required' });
    }
    const db = getDb();
    const wsId = req.tenant!.workspace.id;
    const normalizedEmail = String(email).trim().toLowerCase();
    let profile = db.profiles.find((p) => p.email.toLowerCase() === normalizedEmail);
    if (!profile) {
      profile = {
        id: newId('usr'),
        email: normalizedEmail,
        fullName: String(fullName).trim(),
        avatarUrl: '/src/assets/images/avatar_team_member_1795368211947.jpg',
        jobTitle: String(jobTitle || 'Operations Specialist').trim(),
        phone: '',
        timezone: 'America/Los_Angeles',
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      db.profiles.push(profile);
      db.credentials.push({
        userId: profile.id,
        passwordHash: hashPassword('Structura2026!'),
      });
    }
    const exists = db.workspaceMembers.find(
      (m) => m.workspaceId === wsId && m.userId === profile!.id
    );
    if (exists) {
      return res.status(409).json({ error: 'User is already a member of this workspace' });
    }
    const member = {
      id: newId('wm'),
      workspaceId: wsId,
      userId: profile.id,
      roleKey: (roleKey || 'member') as 'admin' | 'member' | 'client',
      status: 'active' as const,
      joinedAt: new Date().toISOString(),
    };
    db.workspaceMembers.push(member);
    saveDb();
    logAudit(wsId, req.tenant!.user, 'MEMBER_INVITED', 'workspace_member', member.id, {
      email: normalizedEmail,
      roleKey: member.roleKey,
    });
    res.status(201).json({ member: { ...member, profile } });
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
    if (req.body?.roleKey) member.roleKey = req.body.roleKey;
    if (req.body?.status) member.status = req.body.status;
    if (req.body?.customRoleId !== undefined) member.customRoleId = req.body.customRoleId || undefined;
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
      results.push({ type: 'Invoice', id: inv.id, title: inv.invoiceNumber, subtitle: `₦${inv.totalAmount.toLocaleString('en-NG')} · ${inv.status}`, route: 'billing' });
    }
  }

  res.json({ results: results.slice(0, 15) });
});

// ---------------------------------------------------------------------------
// Platform SuperAdmin SaaS Control Endpoints
// ---------------------------------------------------------------------------
app.get('/api/superadmin/overview', requireSuperAdmin, (_req: AuthedRequest, res) => {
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
      .reduce((sum, i) => sum + i.totalAmount, 0);
    const outstandingRevenue = invoices
      .filter((i) => i.status === 'sent' || i.status === 'overdue')
      .reduce((sum, i) => sum + i.totalAmount, 0);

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

app.post('/api/superadmin/workspaces', requireSuperAdmin, (req: AuthedRequest, res) => {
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
      timezone: 'Africa/Lagos',
      platformRole: 'user',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    db.profiles.push(owner);
    db.credentials.push({
      userId: owner.id,
      passwordHash: hashPassword('Structura2026!'),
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
    address: String(address || 'Victoria Island, Lagos, Nigeria').trim(),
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
    const status = /GEMINI_API_KEY/i.test(message) ? 503 : 502;
    return res.status(status).json({ error: message });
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
    const status = /GEMINI_API_KEY/i.test(message) ? 503 : 502;
    return res.status(status).json({ error: message });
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
