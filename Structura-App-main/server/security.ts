import type { Request, Response, NextFunction, RequestHandler } from 'express';

/**
 * Security hardening shared by the Express server (local + Vercel function).
 *
 * - Security headers on every response (clickjacking, MIME sniffing, HSTS, CSP...)
 * - In-memory rate limiting for sensitive endpoints (login, sign-up, codes, invites)
 * - Per-email lockout after repeated failed sign-ins
 *
 * Rate limits are kept in memory per server instance. On serverless hosting a
 * determined attacker spread across many cold instances could exceed them, but
 * they stop the common brute-force and spam scripts that hit one warm instance,
 * and Supabase Auth applies its own limits on top.
 */

const isProd = () => process.env.NODE_ENV === 'production';

/** Content Security Policy for the web app (HTML pages). */
export function contentSecurityPolicy(): string {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  let supabaseOrigin = 'https://*.supabase.co';
  try {
    if (supabaseUrl) supabaseOrigin = new URL(supabaseUrl).origin;
  } catch {
    /* keep wildcard */
  }
  const supabaseWs = supabaseOrigin.replace(/^https:/, 'wss:');
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    `connect-src 'self' ${supabaseOrigin} ${supabaseWs}`,
    `frame-src 'self' blob: ${supabaseOrigin}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self' data: blob: https:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isProd() ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

export const securityHeaders: RequestHandler = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  if (isProd()) {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  if (req.path.startsWith('/api/')) {
    // API responses are data, never pages: lock them down completely and never cache.
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('Cache-Control', 'no-store');
  } else if (isProd()) {
    // In development Vite injects inline helpers, so the page CSP is production only.
    res.setHeader('Content-Security-Policy', contentSecurityPolicy());
  }
  next();
};

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, b] of buckets) if (b.resetAt <= now) buckets.delete(key);
}

/** Count one hit for `key`; returns seconds to wait when over the limit, else 0. */
export function hit(key: string, max: number, windowMs: number): number {
  const now = Date.now();
  sweep(now);
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return 0;
  }
  b.count += 1;
  return b.count > max ? Math.ceil((b.resetAt - now) / 1000) : 0;
}

/** True when `key` is already over the limit (without counting a new hit). */
export function isBlocked(key: string, max: number): number {
  const b = buckets.get(key);
  const now = Date.now();
  if (!b || b.resetAt <= now || b.count < max) return 0;
  return Math.ceil((b.resetAt - now) / 1000);
}

export function clearKey(key: string) {
  buckets.delete(key);
}

export function clientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
}

function tooMany(res: Response, retryAfter: number) {
  res.setHeader('Retry-After', String(retryAfter));
  const minutes = Math.max(1, Math.ceil(retryAfter / 60));
  return res.status(429).json({
    error: `Too many attempts. Please wait ${minutes} minute${minutes === 1 ? '' : 's'} and try again.`,
    code: 'RATE_LIMITED',
  });
}

/** Express middleware limiting requests per client IP for one named action. */
export function rateLimit(name: string, max: number, windowMs: number): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const wait = hit(`${name}:ip:${clientIp(req)}`, max, windowMs);
    if (wait) return tooMany(res, wait);
    next();
  };
}

/** Global safety net for all API traffic per IP (stops floods and scrapers). */
export const apiRateLimit = rateLimit('api', 600, 60_000);

// ---------------------------------------------------------------------------
// Failed sign-in lockout (per email, across IPs)
// ---------------------------------------------------------------------------

const LOGIN_FAIL_MAX = 8;
const LOGIN_FAIL_WINDOW = 15 * 60_000;

export function loginLockedFor(email: string): number {
  return isBlocked(`login-fail:${email}`, LOGIN_FAIL_MAX);
}

export function recordLoginFailure(email: string) {
  hit(`login-fail:${email}`, LOGIN_FAIL_MAX, LOGIN_FAIL_WINDOW);
}

export function clearLoginFailures(email: string) {
  clearKey(`login-fail:${email}`);
}

export function lockedResponse(res: Response, retryAfter: number) {
  res.setHeader('Retry-After', String(retryAfter));
  const minutes = Math.max(1, Math.ceil(retryAfter / 60));
  return res.status(429).json({
    error: `Too many failed sign-in attempts for this account. Try again in ${minutes} minute${
      minutes === 1 ? '' : 's'
    }, or reset your password.`,
    code: 'ACCOUNT_LOCKED',
  });
}
