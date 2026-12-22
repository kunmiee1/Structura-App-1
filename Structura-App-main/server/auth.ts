import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { PermissionKey, Profile, RoleKey, Workspace, WorkspaceMember } from '../src/types/database.ts';
import {
  ALL_PERMISSIONS,
  CLIENT_DEFAULT_PERMISSIONS,
  MEMBER_DEFAULT_PERMISSIONS,
  getDb,
  newId,
  saveDb,
} from './db.ts';

const SESSION_COOKIE = 'structura_session';
const WORKSPACE_COOKIE = 'structura_workspace';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET && process.env.NODE_ENV === 'production') {
  console.warn(
    '[structura] SESSION_SECRET is not set: sessions will break across serverless instances. Set it in your hosting environment.'
  );
}

export interface AuthenticatedContext {
  user: Profile;
  workspace: Workspace;
  membership: WorkspaceMember;
  permissions: PermissionKey[];
  clientIdForPortal?: string;
}

export interface AuthedRequest extends Request {
  auth?: {
    user: Profile;
  };
  tenant?: AuthenticatedContext;
}

type TokenPayload = { userId: string; exp: number; sv?: number };

/** Current session version for a user: bumping it signs the user out on every device. */
function sessionVersionOf(userId: string): number {
  const user = getDb().profiles.find((p) => p.id === userId);
  return user?.sessionVersion ?? 0;
}

/** Invalidate every existing session for this user (e.g. after a password change). */
export function revokeUserSessions(user: Profile) {
  user.sessionVersion = (user.sessionVersion ?? 0) + 1;
}

function signToken(payload: TokenPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function createSessionToken(userId: string): string {
  return signToken({ userId, exp: Date.now() + 1000 * 60 * 60 * 24 * 7, sv: sessionVersionOf(userId) });
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as TokenPayload;
    if (!parsed.userId || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    if ((parsed.sv ?? 0) !== sessionVersionOf(parsed.userId)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const raw = part.slice(idx + 1).trim();
    let val = raw;
    try {
      val = decodeURIComponent(raw);
    } catch {
      /* malformed cookie value: keep it raw */
    }
    result[key] = val;
  }
  return result;
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return process.env.NODE_ENV === 'production';
  const xfProto = String(req.headers['x-forwarded-proto'] || '');
  return req.secure || xfProto.includes('https');
}

export function setSessionCookie(
  res: Response,
  userId: string,
  workspaceId?: string,
  req?: Request
) {
  const token = signToken({ userId, exp: Date.now() + 1000 * 60 * 60 * 24 * 7, sv: sessionVersionOf(userId) });
  const isHttps = isHttpsRequest(req);
  if (isHttps) clearLegacyCookies(res);
  const cookieBase = {
    sameSite: 'lax' as const,
    secure: isHttps,
    path: '/',
  };
  res.cookie(SESSION_COOKIE, token, {
    ...cookieBase,
    httpOnly: true,
    maxAge: 1000 * 60 * 60 * 24 * 7,
  });
  if (workspaceId) {
    res.cookie(WORKSPACE_COOKIE, workspaceId, {
      ...cookieBase,
      httpOnly: false,
      maxAge: 1000 * 60 * 60 * 24 * 30,
    });
  }
}

/** Older builds set SameSite=None; Partitioned cookies. Remove those copies too. */
function clearLegacyCookies(res: Response) {
  const legacy = { sameSite: 'none' as const, secure: true, path: '/', partitioned: true };
  res.clearCookie(SESSION_COOKIE, legacy);
  res.clearCookie(WORKSPACE_COOKIE, legacy);
}

export function clearSessionCookies(res: Response, req?: Request) {
  const isHttps = isHttpsRequest(req);
  const clearOpts = { sameSite: 'lax' as const, secure: isHttps, path: '/' };
  res.clearCookie(SESSION_COOKIE, clearOpts);
  res.clearCookie(WORKSPACE_COOKIE, clearOpts);
  if (isHttps) clearLegacyCookies(res);
}

export function resolveMemberPermissions(
  workspaceId: string,
  membership: WorkspaceMember
): PermissionKey[] {
  const db = getDb();
  if (membership.customRoleId) {
    const role = db.roles.find(
      (r) => r.id === membership.customRoleId && r.workspaceId === workspaceId
    );
    if (role) return role.permissions;
  }
  if (membership.roleKey === 'admin') return ALL_PERMISSIONS;
  if (membership.roleKey === 'member') return MEMBER_DEFAULT_PERMISSIONS;
  return CLIENT_DEFAULT_PERMISSIONS;
}

function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req);
  return cookies[SESSION_COOKIE] || null;
}

export function getOptionalSessionUser(req: Request): {
  user: Profile;
  preferredWorkspaceId?: string;
} | null {
  const token = extractSessionToken(req);
  if (!token) return null;
  const verified = verifyToken(token);
  if (!verified) return null;
  const db = getDb();
  const user = db.profiles.find((p) => p.id === verified.userId && p.isActive);
  if (!user) return null;
  const cookies = parseCookies(req);
  const preferredWorkspaceId =
    (req.headers['x-workspace-id'] as string | undefined) || cookies[WORKSPACE_COOKIE];
  return { user, preferredWorkspaceId };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractSessionToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const verified = verifyToken(token);
  if (!verified) {
    return res.status(401).json({ error: 'Session expired or invalid' });
  }
  const db = getDb();
  const user = db.profiles.find((p) => p.id === verified.userId && p.isActive);
  if (!user) {
    return res.status(401).json({ error: 'Account unavailable or deactivated' });
  }
  req.auth = { user };
  next();
}

export function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.auth!.user.platformRole !== 'superadmin') {
      return res.status(403).json({ error: 'Platform SuperAdmin access required' });
    }
    next();
  });
}

export function requireWorkspace(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    const user = req.auth!.user;
    const db = getDb();
    const cookies = parseCookies(req);
    const requestedWorkspaceId =
      (req.headers['x-workspace-id'] as string | undefined) ||
      cookies[WORKSPACE_COOKIE];

    if (user.platformRole === 'superadmin') {
      const workspace =
        (requestedWorkspaceId
          ? db.workspaces.find((w) => w.id === requestedWorkspaceId)
          : undefined) || db.workspaces[0];
      if (!workspace) {
        return res.status(404).json({ error: 'No tenant workspaces exist' });
      }
      const syntheticMembership: WorkspaceMember = {
        id: `wm_super_${workspace.id}`,
        workspaceId: workspace.id,
        userId: user.id,
        roleKey: 'admin',
        status: 'active',
        joinedAt: user.createdAt,
      };
      req.tenant = {
        user,
        workspace,
        membership: syntheticMembership,
        permissions: ALL_PERMISSIONS,
      };
      return next();
    }

    const userMemberships = db.workspaceMembers.filter(
      (m) => m.userId === user.id && m.status === 'active'
    );
    if (userMemberships.length === 0) {
      return res.status(403).json({ error: 'No active workspace membership found' });
    }

    const membership =
      (requestedWorkspaceId
        ? userMemberships.find((m) => m.workspaceId === requestedWorkspaceId)
        : undefined) || userMemberships[0];

    if (requestedWorkspaceId && membership.workspaceId !== requestedWorkspaceId) {
      return res.status(403).json({ error: 'Tenant isolation violation: access denied to requested workspace' });
    }

    const workspace = db.workspaces.find((w) => w.id === membership.workspaceId);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found' });
    }

    const permissions = resolveMemberPermissions(workspace.id, membership);
    const clientRecord =
      membership.roleKey === 'client'
        ? db.clients.find(
            (c) => c.workspaceId === workspace.id && c.portalUserId === user.id
          )
        : undefined;

    req.tenant = {
      user,
      workspace,
      membership,
      permissions,
      clientIdForPortal: clientRecord?.id,
    };
    next();
  });
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.tenant) {
      return res.status(401).json({ error: 'Tenant context missing' });
    }
    if (!req.tenant.permissions.includes(permission)) {
      return res.status(403).json({ error: `Permission denied: requires ${permission}` });
    }
    next();
  };
}

export function requireInternalRole(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.tenant) {
    return res.status(401).json({ error: 'Tenant context missing' });
  }
  const role: RoleKey = req.tenant.membership.roleKey;
  if (role !== 'admin' && role !== 'member') {
    return res.status(403).json({ error: 'Internal team access required' });
  }
  next();
}

export function logAudit(
  workspaceId: string,
  actor: Profile,
  action: string,
  resourceType: string,
  resourceId: string,
  metadata: Record<string, string | number | boolean> = {}
) {
  const db = getDb();
  db.auditLogs.unshift({
    id: newId('aud'),
    workspaceId,
    actorId: actor.id,
    actorEmail: actor.email,
    action,
    resourceType,
    resourceId,
    metadata,
    createdAt: new Date().toISOString(),
  });
  saveDb();
}
