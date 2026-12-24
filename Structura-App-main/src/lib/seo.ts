import type { PublicRoute } from './routes';

export const SITE_URL = 'https://www.structurahq.com';
const SITE_NAME = 'StructuraHQ';

interface PageSeo {
  title: string;
  description: string;
  path: string;
  index: boolean;
}

const DEFAULT_DESCRIPTION =
  'StructuraHQ is the business operating system for growing teams: projects, tasks, clients, files, messaging, time attendance, invoices and a client portal in one organised workspace.';

const PUBLIC_PAGES: Record<PublicRoute, PageSeo> = {
  home: {
    title: 'StructuraHQ — Business Operating System for Growing Teams',
    description: DEFAULT_DESCRIPTION,
    path: '/',
    index: true,
  },
  features: {
    title: 'Features — Projects, Tasks, CRM, Client Portal & More | StructuraHQ',
    description:
      'See everything StructuraHQ does: project and task management, CRM pipeline, client onboarding and portal, SOPs, file sharing, team chat, time attendance, invoicing and AI help.',
    path: '/features',
    index: true,
  },
  pricing: {
    title: 'Pricing — Simple Plans for Teams | StructuraHQ',
    description:
      'Simple StructuraHQ plans with every core tool included. Start free, then upgrade as your team grows. Prices shown in your local currency.',
    path: '/pricing',
    index: true,
  },
  contact: {
    title: 'Contact Us | StructuraHQ',
    description: 'Talk to the StructuraHQ team about demos, pricing, onboarding or support.',
    path: '/contact',
    index: true,
  },
  signup: {
    title: 'Create Your Workspace | StructuraHQ',
    description: 'Create your StructuraHQ workspace in minutes and bring your projects, team and clients together.',
    path: '/signup',
    index: true,
  },
  login: { title: 'Sign In | StructuraHQ', description: DEFAULT_DESCRIPTION, path: '/login', index: false },
  portalLogin: {
    title: 'Client Portal Sign In | StructuraHQ',
    description: DEFAULT_DESCRIPTION,
    path: '/portal/login',
    index: false,
  },
  superadminLogin: {
    title: 'Admin Sign In | StructuraHQ',
    description: DEFAULT_DESCRIPTION,
    path: '/superadmin/login',
    index: false,
  },
  forgot: { title: 'Reset Password | StructuraHQ', description: DEFAULT_DESCRIPTION, path: '/forgot-password', index: false },
};

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.rel = 'canonical';
    document.head.appendChild(el);
  }
  el.href = href;
}

function apply(page: PageSeo) {
  document.title = page.title;
  const url = `${SITE_URL}${page.path === '/' ? '/' : page.path}`;
  setMeta('name', 'description', page.description);
  setMeta('name', 'robots', page.index ? 'index, follow, max-image-preview:large' : 'noindex, nofollow');
  setMeta('property', 'og:title', page.title);
  setMeta('property', 'og:description', page.description);
  setMeta('property', 'og:url', url);
  setMeta('name', 'twitter:title', page.title);
  setMeta('name', 'twitter:description', page.description);
  setCanonical(url);
}

/** Title, description, canonical link and robots rule for a public page. */
export function applyPublicSeo(route: PublicRoute) {
  apply(PUBLIC_PAGES[route] || PUBLIC_PAGES.home);
}

/** Signed-in areas are private: keep them out of search results. */
export function applyAppSeo(area: 'workspace' | 'portal' | 'superadmin' = 'workspace') {
  apply({
    title: area === 'portal' ? `Client Portal | ${SITE_NAME}` : area === 'superadmin' ? `Admin | ${SITE_NAME}` : SITE_NAME,
    description: DEFAULT_DESCRIPTION,
    path: `/${area}`,
    index: false,
  });
}
