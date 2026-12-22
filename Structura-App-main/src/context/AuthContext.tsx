import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import { initSupabaseBrowserClient } from '../lib/supabase';
import type {
  NotificationItem,
  PermissionKey,
  PlanFeatureFlags,
  PlanFeatureKey,
  PricingPlan,
  Profile,
  Subscription,
  Workspace,
  WorkspaceMember,
} from '../types/database';

export interface WorkspaceSummary extends Workspace {
  roleKey: 'admin' | 'member' | 'client';
}

export interface SessionState {
  accessToken?: string;
  isSuperAdmin?: boolean;
  user: Profile;
  activeWorkspace: Workspace;
  activeMembership: WorkspaceMember;
  permissions: PermissionKey[];
  workspaces: WorkspaceSummary[];
  clientRecordId: string | null;
  activeSubscription?: Subscription | null;
  activePlan?: PricingPlan | null;
  planFeatures?: PlanFeatureFlags;
}

interface AuthContextValue {
  session: SessionState | null;
  loading: boolean;
  oauthPendingEnter: boolean;
  clearOAuthPendingEnter: () => void;
  notifications: NotificationItem[];
  unreadCount: number;
  can: (perm: PermissionKey) => boolean;
  hasFeature: (feature: PlanFeatureKey) => boolean;
  refreshSession: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  demoLogin: (role: 'superadmin' | 'admin' | 'member' | 'client') => Promise<void>;
  /** Returns 'verify' when an email code must be entered, 'signedIn' otherwise. */
  signup: (payload: {
    fullName: string;
    email: string;
    password: string;
    workspaceName: string;
  }) => Promise<'verify' | 'signedIn'>;
  verifyEmail: (email: string, token: string) => Promise<void>;
  resendCode: (email: string, purpose: 'signup' | 'recovery') => Promise<string>;
  resetPassword: (email: string, token: string, password: string) => Promise<boolean>;
  signInWithGoogle: (workspaceName?: string) => Promise<void>;
  logout: () => Promise<void>;
  switchWorkspace: (workspaceId: string) => Promise<void>;
  createWorkspace: (payload: {
    name: string;
    industry: string;
    website: string;
  }) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const PENDING_WS_STORAGE_KEY = 'structura_pending_oauth_ws';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [oauthPendingEnter, setOauthPendingEnter] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const exchangingTokenRef = useRef<string | null>(null);

  const applySession = useCallback((next: SessionState | null) => {
    setAuthToken(next?.accessToken ?? null);
    setSession(next);
  }, []);

  const refreshNotifications = useCallback(async (wsId?: string) => {
    try {
      const data = await apiRequest<{ notifications: NotificationItem[] }>(
        '/api/notifications',
        {},
        wsId
      );
      setNotifications(data.notifications);
    } catch {
      setNotifications([]);
    }
  }, []);

  const exchangeSupabaseToken = useCallback(
    async (accessToken: string) => {
      if (exchangingTokenRef.current === accessToken) return;
      exchangingTokenRef.current = accessToken;
      try {
        let pendingWorkspace = '';
        try {
          pendingWorkspace = window.sessionStorage.getItem(PENDING_WS_STORAGE_KEY) || '';
          window.sessionStorage.removeItem(PENDING_WS_STORAGE_KEY);
        } catch {
          // Ignore storage access restriction
        }
        const data = await apiRequest<SessionState>('/api/auth/oauth-session', {
          method: 'POST',
          body: JSON.stringify({
            accessToken,
            workspaceName: pendingWorkspace || undefined,
          }),
        });
        applySession(data);
        setOauthPendingEnter(true);
        await refreshNotifications(data.activeWorkspace.id);
      } catch {
        // Keep current session state if OAuth exchange fails
      } finally {
        exchangingTokenRef.current = null;
      }
    },
    [applySession, refreshNotifications]
  );

  const refreshSession = useCallback(async () => {
    try {
      const res = await apiRequest<{ authenticated: boolean; session: SessionState | null }>(
        '/api/auth/session'
      );
      if (res.authenticated && res.session) {
        applySession(res.session);
        await refreshNotifications(res.session.activeWorkspace.id);
      } else {
        applySession(null);
        setNotifications([]);
      }
    } catch {
      applySession(null);
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [applySession, refreshNotifications]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    void (async () => {
      const sb = await initSupabaseBrowserClient();
      if (!active || !sb) return;

      const isOAuthReturn =
        window.location.hash.includes('access_token=') ||
        window.location.search.includes('code=');

      const { data: initial } = await sb.auth.getSession();
      if (active && initial.session?.access_token && isOAuthReturn) {
        await exchangeSupabaseToken(initial.session.access_token);
        if (window.location.hash || window.location.search.includes('code=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      }

      const { data: listener } = sb.auth.onAuthStateChange((event, sbSession) => {
        if (!active) return;
        if (event === 'SIGNED_IN' && sbSession?.access_token) {
          void exchangeSupabaseToken(sbSession.access_token);
        }
      });
      subscription = listener.subscription;
    })();

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [exchangeSupabaseToken]);

  const can = useCallback(
    (perm: PermissionKey) => {
      if (!session) return false;
      return session.permissions.includes(perm);
    },
    [session]
  );

  const hasFeature = useCallback(
    (feature: PlanFeatureKey) => {
      if (!session) return false;
      if (session.isSuperAdmin) return true;
      return Boolean(session.planFeatures?.[feature]);
    },
    [session]
  );

  // Apply workspace custom brand color CSS variables cleanly when permitted by plan
  useEffect(() => {
    const root = document.documentElement;
    const rawHex = session?.activeWorkspace?.brandColor;
    const allowed = Boolean(session?.isSuperAdmin || session?.planFeatures?.customBranding);
    if (allowed && rawHex && /^#[0-9A-Fa-f]{6}$/.test(rawHex)) {
      const hex = rawHex.toUpperCase();
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      const darken = (factor: number) =>
        `rgb(${Math.max(0, Math.round(r * factor))}, ${Math.max(
          0,
          Math.round(g * factor)
        )}, ${Math.max(0, Math.round(b * factor))})`;
      const lighten = (factor: number) =>
        `rgb(${Math.min(255, Math.round(r + (255 - r) * factor))}, ${Math.min(
          255,
          Math.round(g + (255 - g) * factor)
        )}, ${Math.min(255, Math.round(b + (255 - b) * factor))})`;
      root.style.setProperty('--ws-brand-primary', hex);
      root.style.setProperty('--ws-brand-deep', darken(0.68));
      root.style.setProperty(
        '--ws-brand-gradient',
        `linear-gradient(95deg, ${darken(0.64)} 0%, ${hex} 56%, ${lighten(0.22)} 100%)`
      );
      root.style.setProperty('--ws-brand-shadow', `rgba(${r}, ${g}, ${b}, 0.36)`);
    } else {
      root.style.removeProperty('--ws-brand-primary');
      root.style.removeProperty('--ws-brand-deep');
      root.style.removeProperty('--ws-brand-gradient');
      root.style.removeProperty('--ws-brand-shadow');
    }
  }, [session?.activeWorkspace?.brandColor, session?.isSuperAdmin, session?.planFeatures?.customBranding]);

  const login = async (email: string, password: string) => {
    const data = await apiRequest<SessionState>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    applySession(data);
    await refreshNotifications(data.activeWorkspace.id);
  };

  const demoLogin = async (role: 'superadmin' | 'admin' | 'member' | 'client') => {
    const data = await apiRequest<SessionState>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    applySession(data);
    await refreshNotifications(data.activeWorkspace.id);
  };

  const signup = async (payload: {
    fullName: string;
    email: string;
    password: string;
    workspaceName: string;
  }) => {
    const data = await apiRequest<SessionState & { pendingVerification?: boolean }>(
      '/api/auth/signup',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    if (data.pendingVerification) return 'verify';
    applySession(data);
    await refreshNotifications(data.activeWorkspace.id);
    return 'signedIn';
  };

  const verifyEmail = async (email: string, token: string) => {
    const data = await apiRequest<SessionState>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ email, token }),
    });
    applySession(data);
    await refreshNotifications(data.activeWorkspace.id);
  };

  const resendCode = async (email: string, purpose: 'signup' | 'recovery') => {
    const data = await apiRequest<{ message: string }>('/api/auth/resend-code', {
      method: 'POST',
      body: JSON.stringify({ email, purpose }),
    });
    return data.message;
  };

  const resetPassword = async (email: string, token: string, password: string) => {
    const data = await apiRequest<{ ok: boolean; session?: SessionState }>(
      '/api/auth/reset-password',
      {
        method: 'POST',
        body: JSON.stringify({ email, token, password }),
      }
    );
    if (data.session) {
      applySession(data.session);
      await refreshNotifications(data.session.activeWorkspace.id);
      return true;
    }
    return false;
  };

  const signInWithGoogle = async (workspaceName?: string) => {
    const sb = await initSupabaseBrowserClient();
    if (!sb) {
      throw new Error(
        'Google Sign-In requires SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in AI Studio Secrets with Google enabled under Supabase Auth → Providers.'
      );
    }
    try {
      if (workspaceName?.trim()) {
        window.sessionStorage.setItem(PENDING_WS_STORAGE_KEY, workspaceName.trim());
      } else {
        window.sessionStorage.removeItem(PENDING_WS_STORAGE_KEY);
      }
    } catch {
      // Ignore storage error
    }
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) {
      throw new Error(error.message || 'Unable to start Google Sign-In.');
    }
  };

  const logout = async () => {
    try {
      const sb = await initSupabaseBrowserClient();
      if (sb) {
        await sb.auth.signOut();
      }
    } catch {
      // Ignore Supabase signout error
    }
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session state even if network request fails
    }
    setOauthPendingEnter(false);
    applySession(null);
    setNotifications([]);
  };

  const switchWorkspace = async (workspaceId: string) => {
    const data = await apiRequest<SessionState>('/api/workspaces/switch', {
      method: 'POST',
      body: JSON.stringify({ workspaceId }),
    });
    applySession(data);
    await refreshNotifications(data.activeWorkspace.id);
  };

  const createWorkspace = async (payload: {
    name: string;
    industry: string;
    website: string;
  }) => {
    const data = await apiRequest<SessionState>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    applySession(data);
    await refreshNotifications(data.activeWorkspace.id);
  };

  const markNotificationRead = async (id: string) => {
    if (!session) return;
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' }, session.activeWorkspace.id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
  };

  const markAllNotificationsRead = async () => {
    if (!session) return;
    await apiRequest('/api/notifications/read-all', { method: 'POST' }, session.activeWorkspace.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        oauthPendingEnter,
        clearOAuthPendingEnter: () => setOauthPendingEnter(false),
        notifications,
        unreadCount,
        can,
        hasFeature,
        refreshSession,
        refreshNotifications: () => refreshNotifications(session?.activeWorkspace.id),
        login,
        demoLogin,
        verifyEmail,
        resendCode,
        resetPassword,
        signup,
        signInWithGoogle,
        logout,
        switchWorkspace,
        createWorkspace,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
