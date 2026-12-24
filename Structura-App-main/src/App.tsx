/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { AppShell } from './components/app/AppShell';
import { PublicSite } from './components/public/PublicSite';
import { InviteAcceptPage, inviteTokenFromPath } from './components/public/InviteAcceptPage';
import { OfflineIndicator } from './components/ui/PWAControls';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { ThemeProvider } from './context/ThemeContext';
import {
  appPathForTab,
  appRouteFromPath,
  publicPathForRoute,
  publicRouteFromPath,
  type PublicRoute,
} from './lib/routes';
import { applyAppSeo, applyPublicSeo } from './lib/seo';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('STRUCTURA UI boundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F1E9E0] dark:bg-[#15070C] text-[#2E0B18] dark:text-[#F8EFF2]">
          <div className="max-w-md w-full rounded-2xl border border-[#E3D6C9] dark:border-[#441D2D] bg-[#FFFDFB] dark:bg-[#230D16] p-6 shadow-lg space-y-4">
            <h1 className="text-lg font-semibold">Something went wrong</h1>
            <p className="text-sm opacity-80">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-[#6F1634] text-white hover:bg-[#4B0C23] transition-colors cursor-pointer"
            >
              Reload STRUCTURA
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/** Same welcome screen as the HTML preloader in index.html (styles live there too). */
function Preloader() {
  return (
    <div className="sx-pre" role="status" aria-live="polite">
      <div className="sx-pre__card">
        <div className="sx-pre__mark">
          <span className="sx-pre__ring" />
          <img src="/assets/aistudio/bcb9004a6_Structuralogoicon_01cfa997.png" alt="" />
        </div>
        <p className="sx-pre__eyebrow">Welcome to</p>
        <h1 className="sx-pre__title">
          Structura<span>HQ</span>
        </h1>
        <p className="sx-pre__sub">Getting your workspace ready…</p>
        <div className="sx-pre__bar" aria-hidden="true">
          <i />
        </div>
      </div>
    </div>
  );
}

function StructuraRoot() {
  const { session, loading, oauthPendingEnter, clearOAuthPendingEnter } = useAuth();
  const [mode, setMode] = useState<'public' | 'app'>(() =>
    appRouteFromPath(window.location.pathname) ? 'app' : 'public'
  );
  const [inviteToken] = useState(() => inviteTokenFromPath(window.location.pathname));
  const [publicRoute, setPublicRoute] = useState<PublicRoute>(
    () => publicRouteFromPath(window.location.pathname) ?? 'home'
  );

  useEffect(() => {
    if (mode === 'app') {
      const area = window.location.pathname.split('/')[1];
      applyAppSeo(area === 'portal' || area === 'superadmin' ? area : 'workspace');
    } else {
      applyPublicSeo(publicRoute);
    }
  }, [mode, publicRoute]);

  useEffect(() => {
    try {
      registerSW({ immediate: true });
    } catch {
      // Service worker registration skipped in unsupported environments
    }
  }, []);

  useEffect(() => {
    if (loading || inviteToken) return;
    const legacyTab = new URLSearchParams(window.location.search).get('tab');
    const validTabs = [
      'overview',
      'tasks',
      'projects',
      'calendar',
      'chat',
      'crm',
      'clients',
      'sops',
      'files',
      'billing',
      'analytics',
      'admin',
      'sa_overview',
      'sa_companies',
      'sa_plans',
      'sa_inquiries',
    ];
    if (session && legacyTab && validTabs.includes(legacyTab)) {
      const area = legacyTab.startsWith('sa_')
        ? 'superadmin'
        : session.activeMembership.roleKey === 'client'
          ? 'portal'
          : 'workspace';
      window.history.replaceState(null, '', appPathForTab(area, legacyTab));
      setMode('app');
      return;
    }

    const appRoute = appRouteFromPath(window.location.pathname);
    if (appRoute) {
      if (session) {
        setMode('app');
        return;
      }
      const loginRoute =
        appRoute.area === 'portal'
          ? 'portalLogin'
          : appRoute.area === 'superadmin'
            ? 'superadminLogin'
            : 'login';
      const path = publicPathForRoute(loginRoute);
      window.history.replaceState(null, '', path);
      setPublicRoute(loginRoute);
      setMode('public');
      return;
    }

    const route = publicRouteFromPath(window.location.pathname);
    if (route) {
      setPublicRoute(route);
      setMode('public');
      return;
    }
    window.history.replaceState(null, '', '/');
    setPublicRoute('home');
    setMode('public');
  }, [loading, session, inviteToken]);

  useEffect(() => {
    const syncRoute = () => {
      const appRoute = appRouteFromPath(window.location.pathname);
      if (appRoute && session) {
        setMode('app');
        return;
      }
      const route = publicRouteFromPath(window.location.pathname);
      if (route) {
        setPublicRoute(route);
        setMode('public');
      }
    };
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, [session]);

  useEffect(() => {
    if (oauthPendingEnter && session) {
      setMode('app');
      clearOAuthPendingEnter();
    }
  }, [oauthPendingEnter, session, clearOAuthPendingEnter]);

  if (inviteToken) {
    return <InviteAcceptPage token={inviteToken} />;
  }

  if (loading) {
    return <Preloader />;
  }

  const navigatePublic = (route: PublicRoute) => {
    const path = publicPathForRoute(route);
    if (window.location.pathname !== path || window.location.search || window.location.hash) {
      window.history.pushState(null, '', path);
    }
    setPublicRoute(route);
    setMode('public');
  };
  const enterApp = () => {
    const loginRoute = publicRouteFromPath(window.location.pathname);
    const area = loginRoute === 'portalLogin'
      ? 'portal'
      : loginRoute === 'superadminLogin'
        ? 'superadmin'
        : session?.isSuperAdmin
          ? 'superadmin'
          : session?.activeMembership.roleKey === 'client'
            ? 'portal'
            : 'workspace';
    const tab = area === 'superadmin' ? 'sa_overview' : 'overview';
    const path = appPathForTab(area, tab);
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
    setMode('app');
  };
  const exitToPublic = () => navigatePublic('home');

  return (
    <>
      <OfflineIndicator />
      {mode === 'app' && session ? (
        <AppShell onExitToPublic={exitToPublic} />
      ) : (
        <PublicSite
          route={publicRoute}
          onNavigate={navigatePublic}
          onEnterApp={enterApp}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <CurrencyProvider>
            <StructuraRoot />
          </CurrencyProvider>
        </AuthProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}
