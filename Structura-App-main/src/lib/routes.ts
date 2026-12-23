export type PublicRoute =
  | 'home'
  | 'features'
  | 'pricing'
  | 'contact'
  | 'login'
  | 'portalLogin'
  | 'superadminLogin'
  | 'signup'
  | 'forgot';

export type AppArea = 'workspace' | 'portal' | 'superadmin';

const publicPaths: Record<PublicRoute, string> = {
  home: '/',
  features: '/features',
  pricing: '/pricing',
  contact: '/contact',
  login: '/login',
  portalLogin: '/portal/login',
  superadminLogin: '/superadmin/login',
  signup: '/signup',
  forgot: '/forgot-password',
};

const workspaceSlugs: Record<string, string> = {
  overview: 'dashboard',
  tasks: 'tasks',
  projects: 'projects',
  calendar: 'calendar',
  attendance: 'attendance',
  support: 'support',
  chat: 'messages',
  crm: 'pipeline',
  clients: 'clients',
  sops: 'sops',
  files: 'files',
  billing: 'billing',
  analytics: 'analytics',
  admin: 'settings',
};

const superadminSlugs: Record<string, string> = {
  sa_overview: 'overview',
  sa_companies: 'companies',
  sa_plans: 'plans',
  sa_payments: 'payments',
  sa_support: 'support',
  sa_inquiries: 'inquiries',
  sa_emails: 'emails',
};

export function publicPathForRoute(route: PublicRoute): string {
  return publicPaths[route];
}

export function publicRouteFromPath(pathname: string): PublicRoute | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  return (Object.entries(publicPaths).find(([, routePath]) => routePath === path)?.[0] ??
    null) as PublicRoute | null;
}

export function appPathForTab(area: AppArea, tab: string): string {
  const slugs = area === 'superadmin' ? superadminSlugs : workspaceSlugs;
  const slug = slugs[tab];
  if (!slug) {
    throw new Error(`Unknown ${area} page: ${tab}`);
  }
  return `/${area}/${slug}`;
}

export function appRouteFromPath(
  pathname: string
): { area: AppArea; tab: string } | null {
  const match = pathname.replace(/\/+$/, '').match(/^\/(workspace|portal|superadmin)\/([^/]+)$/);
  if (!match) return null;

  const [, area, slug] = match;
  const slugs = area === 'superadmin' ? superadminSlugs : workspaceSlugs;
  const tab = Object.entries(slugs).find(([, routeSlug]) => routeSlug === slug)?.[0];
  return tab ? { area: area as AppArea, tab } : null;
}
