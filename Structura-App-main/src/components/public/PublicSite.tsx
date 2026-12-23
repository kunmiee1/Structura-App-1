import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  FileText,
  FolderKanban,
  Layers,
  LayoutDashboard,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Receipt,
  Rocket,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import heroWorkspaceImg from '../../assets/images/hero_structura_hq_1795390973106.jpg';
import commandCentreImg from '../../assets/images/command_centre_editorial_1795390972110.jpg';
import teamCollabImg from '../../assets/images/team_collaboration_studio_1795390972256.jpg';
import authBackdropImg from '../../assets/images/auth_workspace_backdrop_1795390971417.jpg';
import authAvatarA from '../../assets/images/avatar_admin_user_1795368211943.jpg';
import authAvatarB from '../../assets/images/avatar_team_member_1795368211947.jpg';
import authAvatarC from '../../assets/images/avatar_client_exec_1795368212225.jpg';
import studioWorkspaceImg from '../../assets/images/hero_structura_studio_1795368212230.jpg';
import { useAuth } from '../../context/AuthContext';
import { ApiError, apiRequest } from '../../lib/api';
import { formatNaira, formatNairaCompact } from '../../lib/format';
import { ChargedInNairaNote, CurrencySwitcher, useCurrency } from '../../context/CurrencyContext';
import { SupportWidget } from './SupportWidget';
import type { PublicRoute } from '../../lib/routes';
import type { PricingPlan } from '../../types/database';
import { PWAInstallButton } from '../ui/PWAControls';
import { SegmentedTabs, StructuraMark, StructuraWordmark, ThemeTogglePill } from '../ui/StructuraMark';

type PortalLoginType = 'company' | 'superadmin' | 'client';

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.24 1.25-.98 2.31-2.08 3.02l3.36 2.61c1.96-1.81 3.09-4.47 3.09-7.64 0-.74-.07-1.45-.19-2.13H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.8 0 5.15-.93 6.87-2.51l-3.36-2.61c-.93.62-2.12.99-3.51.99-2.7 0-4.98-1.82-5.8-4.27H2.73v2.69A10.01 10.01 0 0 0 12 22z"
      />
      <path
        fill="#4A90E2"
        d="M6.2 13.6A5.99 5.99 0 0 1 5.88 12c0-.56.1-1.1.32-1.6V7.71H2.73A10.01 10.01 0 0 0 2 12c0 1.61.39 3.14 1.08 4.49l3.12-2.89z"
      />
      <path
        fill="#FBBC05"
        d="M12 6.13c1.52 0 2.89.52 3.96 1.55l2.97-2.97C17.14 3.04 14.8 2 12 2A10.01 10.01 0 0 0 2.73 7.71l3.47 2.69C7.02 7.95 9.3 6.13 12 6.13z"
      />
    </svg>
  );
}

const TICKER_ITEMS = [
  'Project Management',
  'Task Tracking & Priorities',
  'Team Collaboration',
  'Business Documents',
  'Workflow Automation',
  'Executive Dashboards',
  'Shared Calendar & Scheduling',
  'AI Reports & Insights',
  'Naira Invoicing (₦)',
  'Client Portal Access',
];

const CORE_MODULES = [
  {
    num: '01',
    title: 'Project Management',
    desc: 'Plan projects, assign tasks, set deadlines and track progress. Give everyone a clear view of what needs to be done and who is responsible.',
    icon: FolderKanban,
    accent: '#A5264F',
    wide: true,
    photo: studioWorkspaceImg,
    darkCard: false,
  },
  {
    num: '02',
    title: 'Task Management',
    desc: 'Create tasks, set priorities, assign team members and monitor deadlines. Keep daily work organised and prevent important tasks from being overlooked.',
    icon: CheckSquare,
    accent: '#D6B08A',
    wide: false,
    darkCard: true,
  },
  {
    num: '03',
    title: 'Team Collaboration',
    desc: 'Keep your team connected with shared workspaces, task discussions, updates and clear responsibilities.',
    icon: MessageSquare,
    accent: '#6F1634',
    wide: false,
    darkCard: false,
  },
  {
    num: '04',
    title: 'Business Documents',
    desc: 'Store, organise and access important business files, records, notes and documents without searching through multiple platforms.',
    icon: FileText,
    accent: '#A5264F',
    wide: false,
    darkCard: false,
  },
  {
    num: '05',
    title: 'Workflow Management',
    desc: 'Create repeatable processes, organise recurring work and build a more consistent way of getting things done.',
    icon: Workflow,
    accent: '#D6B08A',
    wide: false,
    darkCard: true,
  },
  {
    num: '06',
    title: 'Business Dashboards',
    desc: 'See your projects, tasks, team activity and business progress from one dashboard. Understand what is on track and what needs your attention.',
    icon: LayoutDashboard,
    accent: '#4B0C23',
    wide: false,
    darkCard: false,
  },
  {
    num: '07',
    title: 'Calendar and Scheduling',
    desc: 'Keep track of meetings, deadlines, important dates and upcoming activities in one shared calendar.',
    icon: Calendar,
    accent: '#A5264F',
    wide: false,
    darkCard: false,
  },
  {
    num: '08',
    title: 'Reports and Insights',
    desc: 'Turn everyday business activity into useful reports. Understand progress, review team performance and make better decisions with clearer information.',
    icon: BarChart3,
    accent: '#D6B08A',
    wide: true,
    photo: teamCollabImg,
    darkCard: false,
  },
];

const COMMAND_STRENGTHS = [
  {
    title: 'Live Activity Visibility',
    desc: 'See every project update, client deliverable, and team milestone across departments without chasing status calls.',
    icon: Layers,
    accent: '#A5264F',
  },
  {
    title: 'Project Progress Tracking',
    desc: 'Monitor milestones, completion percentages, and upcoming deadlines before small delays turn into missed targets.',
    icon: FolderKanban,
    accent: '#6F1634',
  },
  {
    title: 'Pending Task Alerts',
    desc: 'Surface overdue tasks, owner workload, and priority assignments so your team always knows what comes next.',
    icon: Clock,
    accent: '#D6B08A',
  },
  {
    title: 'Executive Naira Billing',
    desc: 'Issue professional NGN invoices, track settled retainers, and keep client accounts reconciled in one system.',
    icon: Receipt,
    accent: '#4B0C23',
  },
];

const AI_BARS = [
  {
    value: '4.5 hrs',
    label: 'Saved per team member weekly',
    note: 'Automated summaries & recurring checklists',
    height: '42%',
  },
  {
    value: '2.4x',
    label: 'Faster client reporting',
    note: 'Instant progress briefs from live activity',
    height: '58%',
  },
  {
    value: '100%',
    label: 'Actionable meeting notes',
    note: 'Convert transcripts into assigned tasks',
    height: '76%',
  },
  {
    value: '5 Seats',
    label: 'Included in every plan',
    note: 'Built for Nigerian teams from day one',
    height: '92%',
  },
];

const AI_WORKFLOW_POINTS = [
  'Create summaries and business reports.',
  'Turn meeting notes into clear action points.',
  'Organise information and business documents.',
  'Generate content scripts and business drafts.',
  'Get useful insights from project and task activity.',
  'Save time on repetitive work.',
];

const AUDIENCE_SEGMENTS = [
  {
    title: 'For founders and business owners',
    desc: 'Keep track of daily operations, projects, business activities and team responsibilities.',
    icon: Briefcase,
  },
  {
    title: 'For growing teams',
    desc: 'Organise tasks, share updates, manage deadlines and work towards shared goals.',
    icon: Users,
  },
  {
    title: 'For agencies and consultants',
    desc: 'Manage multiple clients, projects, deliverables and internal workflows without losing track of details.',
    icon: Building2,
  },
  {
    title: 'For startups',
    desc: 'Build organised ways of working from the beginning and give your team room to grow.',
    icon: Rocket,
  },
  {
    title: 'For service-based businesses',
    desc: 'Manage bookings, client requests, project timelines, service delivery and business records in one place.',
    icon: UserCheck,
  },
];

const INTEGRATIONS_ROW_1 = [
  'Google Workspace',
  'Google Calendar',
  'Nomba Payments',
  'Slack Channels',
  'WhatsApp Business',
  'Google Drive',
  'Zoom Meetings',
];

const INTEGRATIONS_ROW_2 = [
  'Flutterwave Payments',
  'Microsoft 365',
  'Notion Import',
  'QuickBooks Sync',
  'Zapier Workflows',
  'Gmail Sync',
  'Dedicated Client Portal',
];

const FALLBACK_PLANS: Array<{
  id: string;
  name: string;
  monthlyPrice: number;
  annualPrice: number;
  audience: string;
  leadIn?: string;
  features: string[];
  cta: string;
  featured: boolean;
}> = [
  {
    id: 'plan_foundation',
    name: 'Standard',
    monthlyPrice: 6000,
    annualPrice: 4800,
    audience: 'For individuals and small teams who want to bring their work into one organised space.',
    features: [
      'Shared business workspace',
      'Task and project management',
      'Team collaboration',
      'Document organisation',
      'Calendar and deadlines',
      'Essential dashboards',
      'Basic AI tools',
      'Up to 5 users',
    ],
    cta: 'Get Started',
    featured: false,
  },
  {
    id: 'plan_operations',
    name: 'Growth',
    monthlyPrice: 11000,
    annualPrice: 8800,
    audience: 'For growing businesses that need better visibility, stronger workflows and more control over team activities.',
    leadIn: 'Everything in Standard, plus:',
    features: [
      'Advanced project management',
      'Workflow and process management',
      'Expanded business dashboards',
      'AI-powered reports and summaries',
      'More automation options',
      'Additional integrations',
      'Team activity and progress tracking',
      'Up to 5 users',
    ],
    cta: 'Choose Growth',
    featured: true,
  },
  {
    id: 'plan_enterprise',
    name: 'Scale',
    monthlyPrice: 60000,
    annualPrice: 48000,
    audience: 'For established teams managing more complex projects, workflows and business operations.',
    leadIn: 'Everything in Growth, plus:',
    features: [
      'Advanced business reporting',
      'Expanded AI capabilities',
      'Advanced automation options',
      'Cross-department visibility',
      'Advanced workflow management',
      'Enhanced performance insights',
      'Priority support',
      'Up to 5 users',
    ],
    cta: 'Choose Scale',
    featured: false,
  },
];

const FAQS = [
  {
    q: 'What is StructuraHQ?',
    a: 'StructuraHQ is a business operating system that helps businesses manage projects, tasks, teams, documents, workflows and everyday operations in one workspace.',
  },
  {
    q: 'Who can use StructuraHQ?',
    a: 'StructuraHQ is designed for founders, small businesses, agencies, startups, consultants, service providers and growing organisations across different industries.',
  },
  {
    q: 'How many people can use one subscription?',
    a: 'Each subscription includes up to five users.',
  },
  {
    q: 'Can I manage different projects and departments?',
    a: 'Yes. You can organise projects, tasks and workflows around the way your business operates.',
  },
  {
    q: 'How do I get started?',
    a: 'Choose your plan, create your workspace and begin organising your business with StructuraHQ.',
  },
];

export function PublicSite({
  route,
  onNavigate,
  onEnterApp,
}: {
  route: PublicRoute;
  onNavigate: (r: PublicRoute) => void;
  onEnterApp: () => void;
}) {
  const { session, login, demoLogin, signup, signInWithGoogle, verifyEmail, resendCode, resetPassword } =
    useAuth();
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const { formatPrice } = useCurrency();
  const [showcaseMode, setShowcaseMode] = useState<'overview' | 'tasks' | 'billing'>('overview');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const [contactForm, setContactForm] = useState({ name: '', email: '', company: '', message: '' });
  const [contactStatus, setContactStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [contactBusy, setContactBusy] = useState(false);

  const [portalMode, setPortalMode] = useState<PortalLoginType>(() =>
    route === 'portalLogin' ? 'client' : route === 'superadminLogin' ? 'superadmin' : 'company'
  );
  const [loginEmail, setLoginEmail] = useState(
    import.meta.env.DEV ? 'amaka@zuriadvisory.ng' : ''
  );
  const [loginPassword, setLoginPassword] = useState(
    import.meta.env.DEV ? 'Structura2026!' : ''
  );
  const [showPassword, setShowPassword] = useState(false);
  const [signupForm, setSignupForm] = useState({
    fullName: '',
    email: '',
    password: '',
    workspaceName: '',
  });
  const [forgotEmail, setForgotEmail] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  // Email-code steps
  const [signupStep, setSignupStep] = useState<'form' | 'code'>('form');
  const [verifyEmailAddress, setVerifyEmailAddress] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [forgotStep, setForgotStep] = useState<'email' | 'code'>('email');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  // Invite / reset links: /forgot-password?email=...&step=code
  useEffect(() => {
    if (route !== 'forgot') return;
    const params = new URLSearchParams(window.location.search);
    const email = params.get('email');
    if (email) setForgotEmail(email);
    if (email && params.get('step') === 'code') {
      setForgotStep('code');
      setAuthInfo(`Enter the code we emailed to ${email} and choose a password.`);
    }
  }, [route]);

  useEffect(() => {
    if (route !== 'login' && route !== 'portalLogin' && route !== 'superadminLogin') return;
    const mode: PortalLoginType =
      route === 'portalLogin' ? 'client' : route === 'superadminLogin' ? 'superadmin' : 'company';
    setPortalMode(mode);
    setLoginEmail(
      import.meta.env.DEV
        ? mode === 'superadmin'
          ? 'superadmin@structura.ng'
          : mode === 'client'
            ? 'chidinma@payflow.ng'
            : 'amaka@zuriadvisory.ng'
        : ''
    );
    setLoginPassword(import.meta.env.DEV ? 'Structura2026!' : '');
  }, [route]);

  useEffect(() => {
    apiRequest<{ plans: PricingPlan[] }>('/api/public/plans')
      .then((d) => setPlans(d.plans))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const scrollToHash = () => {
      if (route !== 'home' || !window.location.hash) return;
      const sectionId = decodeURIComponent(window.location.hash.slice(1));
      window.requestAnimationFrame(() =>
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' })
      );
    };
    scrollToHash();
    window.addEventListener('hashchange', scrollToHash);
    window.addEventListener('popstate', scrollToHash);
    return () => {
      window.removeEventListener('hashchange', scrollToHash);
      window.removeEventListener('popstate', scrollToHash);
    };
  }, [route]);

  const switchPortalMode = (mode: PortalLoginType) => {
    setPortalMode(mode);
    setAuthError(null);
    onNavigate(
      mode === 'company' ? 'login' : mode === 'client' ? 'portalLogin' : 'superadminLogin'
    );
    setLoginEmail(
      import.meta.env.DEV
        ? mode === 'superadmin'
          ? 'superadmin@structura.ng'
          : mode === 'client'
            ? 'chidinma@payflow.ng'
            : 'amaka@zuriadvisory.ng'
        : ''
    );
    setLoginPassword(import.meta.env.DEV ? 'Structura2026!' : '');
  };

  const handleDemo = async (role: 'superadmin' | 'admin' | 'member' | 'client') => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await demoLogin(role);
      onEnterApp();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleAuth = async (workspaceName?: string) => {
    setAuthError(null);
    setGoogleBusy(true);
    try {
      await signInWithGoogle(workspaceName);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to start Google Sign-In.');
      setGoogleBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      await login(loginEmail, loginPassword);
      onEnterApp();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_CONFIRMED') {
        const email = loginEmail.trim().toLowerCase();
        setVerifyEmailAddress(email);
        setVerifyCode('');
        setSignupStep('code');
        navigateAndScrollTop('signup');
        try {
          await resendCode(email, 'signup');
          setResendCooldown(60);
          setAuthInfo(`Your email isn't verified yet. We sent a new code to ${email}.`);
        } catch (resendErr) {
          setAuthError(resendErr instanceof Error ? resendErr.message : err.message);
        }
        return;
      }
      setAuthError(err instanceof Error ? err.message : 'Invalid credentials');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const outcome = await signup(signupForm);
      if (outcome === 'verify') {
        setVerifyEmailAddress(signupForm.email.trim().toLowerCase());
        setVerifyCode('');
        setSignupStep('code');
        setResendCooldown(60);
        setAuthInfo(`We sent a 6-digit code to ${signupForm.email.trim()}. It may take a minute to arrive.`);
        return;
      }
      onEnterApp();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Signup failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      await verifyEmail(verifyEmailAddress, verifyCode);
      setSignupStep('form');
      setAuthInfo(null);
      onEnterApp();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResend = async (purpose: 'signup' | 'recovery') => {
    const email = purpose === 'signup' ? verifyEmailAddress : forgotEmail.trim();
    if (!email || resendCooldown > 0) return;
    setAuthError(null);
    try {
      const message = await resendCode(email, purpose);
      setAuthInfo(message);
      setResendCooldown(60);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not resend the code');
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      const signedIn = await resetPassword(forgotEmail.trim(), resetCode, newPassword);
      setResetCode('');
      setNewPassword('');
      setForgotStep('email');
      if (signedIn) {
        onEnterApp();
      } else {
        navigateAndScrollTop('login');
        setAuthInfo('Your password has been updated. You can now sign in.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not reset your password');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setAuthInfo(res.message);
      setForgotStep('code');
      setResendCooldown(60);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to process request');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus(null);
    setContactBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          ...contactForm,
          website: (document.getElementById('contact-website') as HTMLInputElement | null)?.value || '',
        }),
      });
      setContactStatus({ type: 'ok', text: res.message });
      setContactForm({ name: '', email: '', company: '', message: '' });
    } catch (err) {
      setContactStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to send inquiry',
      });
    } finally {
      setContactBusy(false);
    }
  };

  const resolvedPlans = FALLBACK_PLANS.map((fallback, idx) => {
    const apiMatch = plans[idx];
    if (!apiMatch) return fallback;
    return {
      ...fallback,
      id: apiMatch.id,
      name: apiMatch.name || fallback.name,
      monthlyPrice: apiMatch.monthlyPrice ?? fallback.monthlyPrice,
      annualPrice: apiMatch.annualPrice ?? fallback.annualPrice,
      audience: apiMatch.audience || fallback.audience,
      features: apiMatch.features?.length ? apiMatch.features : fallback.features,
    };
  });

  const navigateAndScrollTop = (nextRoute: PublicRoute) => {
    setAuthError(null);
    setAuthInfo(null);
    onNavigate(nextRoute);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** "Book a demo": open the contact page and bring the form into view. */
  const goToDemoForm = () => {
    setMobileMenuOpen(false);
    if (route !== 'contact') onNavigate('contact');
    window.setTimeout(() => {
      const form = document.getElementById('contact-form');
      if (form) {
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        form.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
      }
    }, route === 'contact' ? 0 : 120);
  };

  const navigateToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    const scrollAndSetHash = () => {
      const path = `/#${sectionId}`;
      if (window.location.pathname + window.location.hash !== path) {
        window.history.pushState(null, '', path);
      }
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    };
    if (route !== 'home') {
      onNavigate('home');
      window.setTimeout(scrollAndSetHash, 60);
    } else {
      scrollAndSetHash();
    }
  };

  const isLoginRoute =
    route === 'login' || route === 'portalLogin' || route === 'superadminLogin';
  const isAuthRoute = isLoginRoute || route === 'signup' || route === 'forgot';
  const navigationRoute = isLoginRoute ? 'login' : route;
  const isOverPhoto = route === 'home' && !scrolled && !mobileMenuOpen;

  const renderPricingCards = () => (
    <div className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
      {resolvedPlans.map((plan) => {
        const displayPrice = billingCycle === 'monthly' ? plan.monthlyPrice : plan.annualPrice;
        return (
          <div
            key={plan.id}
            className={`relative rounded-2xl flex flex-col justify-between overflow-hidden transition-shadow ${
              plan.featured
                ? 'bg-white dark:bg-[#220812] border-2 border-[#A5264F] dark:border-[#D6B08A] shadow-[0_24px_56px_-18px_rgba(75,12,35,0.28)]'
                : 'bento-card'
            }`}
          >
            {plan.featured && (
              <div className="bg-gradient-to-r from-[#4B0C23] via-[#6F1634] to-[#A5264F] px-6 py-2.5 flex items-center justify-between text-white">
                <span className="text-xs font-semibold tracking-wider uppercase">Most Popular</span>
                <span className="text-xs font-medium text-[#F5DCE4]">Up to 5 users</span>
              </div>
            )}

            <div className="p-6 sm:p-8 flex flex-col justify-between flex-1">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                    {plan.name}
                  </h3>
                  {!plan.featured && (
                    <span className="text-xs font-semibold text-[#664954] dark:text-[#C9A9B4]">
                      Up to 5 users
                    </span>
                  )}
                </div>

                <p className="mt-2.5 text-sm text-[#664954] dark:text-[#C9A9B4] leading-relaxed min-h-[3.5rem]">
                  {plan.audience}
                </p>

                <div className="mt-6 pb-6 border-b border-[#EFE3E7] dark:border-[#341120] flex items-baseline gap-1.5">
                  <span className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#2A0815] dark:text-[#F9EFF2] tabular-nums">
                    {formatPrice(displayPrice)}
                  </span>
                  <span className="text-sm font-medium text-[#664954] dark:text-[#C9A9B4]">
                    / month
                  </span>
                </div>

                {billingCycle === 'annual' && (
                  <p className="mt-2 text-xs font-semibold text-[#A5264F] dark:text-[#D6B08A] tabular-nums">
                    Billed annually ({formatPrice(displayPrice * 12)} / year)
                  </p>
                )}

                {plan.leadIn && (
                  <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-[#A5264F] dark:text-[#D6B08A]">
                    {plan.leadIn}
                  </p>
                )}

                <ul className="mt-4 space-y-2.5 text-sm text-[#2A0815] dark:text-[#F5DCE4]">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#A5264F] dark:text-[#D6B08A] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => (session ? onEnterApp() : navigateAndScrollTop('signup'))}
                className={`mt-8 w-full py-3.5 px-5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                  plan.featured
                    ? 'btn-burgundy'
                    : 'bg-[#F5EEF0] hover:bg-[#4B0C23] text-[#2A0815] hover:text-white dark:bg-[#2F0D1B] dark:text-[#F9EFF2] dark:hover:bg-[#A5264F]'
                }`}
              >
                <span>{plan.cta}</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  /* =========================================================================
     50/50 GTI SPLIT AUTH LAYOUT (Login / Signup / Forgot Password)
     ========================================================================= */
  if (isAuthRoute) {
    return (
      <div className="auth-shell min-h-screen grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] bg-[#F4F4F6] dark:bg-[#12040A] text-[#1F0A12] dark:text-[#F9EFF2]">
        {/* Form panel */}
        <section className="flex flex-col min-h-screen lg:order-1">
          <div className="flex items-center justify-between gap-4 px-5 sm:px-10 pt-5 pb-3">
            <button
              type="button"
              onClick={() => navigateAndScrollTop('home')}
              className="text-left"
            >
              <StructuraWordmark tone="auto" heightClass="h-6" />
            </button>
            <div className="flex items-center gap-3">
              <ThemeTogglePill />
              <button
                type="button"
                onClick={() => navigateAndScrollTop('home')}
                className="text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] hover:text-[#2A0815] dark:hover:text-white whitespace-nowrap"
              >
                ← Back to site
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center px-5 sm:px-10 py-8">
            <div className="w-full max-w-[440px]">
              {isLoginRoute && (
                <>
                  <h1 className="font-display text-3xl sm:text-[34px] font-bold tracking-tight text-[#1F0A12] dark:text-[#F9EFF2]">
                    Sign in
                  </h1>
                  <p className="mt-1.5 text-sm text-[#664954] dark:text-[#C9A9B4]">
                    Welcome back. Use your work email to continue.
                  </p>

                  {authError && (
                    <div className="mt-6 -mb-2 p-3 rounded-xl bg-[#FBEAEF] dark:bg-[#421324] border border-[#F1C7D4] dark:border-[#752742] text-xs sm:text-sm text-[#6F1634] dark:text-[#FAD6E2]">
                      {authError}
                    </div>
                  )}
                  {authInfo && !authError && (
                    <div className="mt-6 -mb-2 p-3 rounded-xl bg-[#E9F7F0] dark:bg-[#103022] border border-[#C2E5D4] dark:border-[#216144] text-xs sm:text-sm text-[#135438] dark:text-[#BFEFD7]">
                      {authInfo}
                    </div>
                  )}

                  <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                        Work Email
                      </label>
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="you@company.ng"
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4]">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => navigateAndScrollTop('forgot')}
                          className="text-xs font-semibold text-[#A5264F] dark:text-[#D6B08A] hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-4 pr-11 py-2.5 rounded-xl text-sm input-surface"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#664954] dark:text-[#C9A9B4] hover:text-[#2A0815] dark:hover:text-white"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full py-3 px-5 rounded-full text-sm font-semibold btn-burgundy inline-flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      <span>{authBusy ? 'Signing in...' : 'Sign In to Workspace'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  {import.meta.env.DEV && (
                    <div className="mt-6 pt-5 border-t border-[#EFE3E7] dark:border-[#341120]">
                    <p className="text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-2.5">
                      Instant Live Demo Access
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['admin', 'Company Admin', 'Zuri & Co Advisory'],
                          ['member', 'Team Member', 'Operations Delivery'],
                          ['client', 'Client Portal', 'PayFlow Nigeria'],
                          ['superadmin', 'SuperAdmin', 'Platform Console'],
                        ] as const
                      ).map(([roleKey, title, hint]) => (
                        <button
                          key={roleKey}
                          type="button"
                          onClick={() => handleDemo(roleKey)}
                          disabled={authBusy}
                          className="text-left px-3 py-2.5 rounded-xl border border-[#E4D6DA] dark:border-[#43182A] bg-[#FAF6F7] dark:bg-[#220812] hover:border-[#A5264F] dark:hover:border-[#D6B08A] transition-colors"
                        >
                          <p className="text-xs font-bold text-[#2A0815] dark:text-[#F9EFF2] truncate">
                            {title}
                          </p>
                          <p className="text-[11px] text-[#664954] dark:text-[#C9A9B4] truncate">
                            {hint}
                          </p>
                        </button>
                      ))}
                    </div>
                    </div>
                  )}

                  <p className="mt-6 text-center text-sm text-[#664954] dark:text-[#C9A9B4]">
                    New to StructuraHQ?{' '}
                    <button
                      type="button"
                      onClick={() => navigateAndScrollTop('signup')}
                      className="font-semibold text-[#A5264F] dark:text-[#D6B08A] hover:underline"
                    >
                      Create your workspace
                    </button>
                  </p>
                </>
              )}

              {route === 'signup' && signupStep === 'code' && (
                <>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                    Verify your email
                  </p>
                  <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#2A0815] dark:text-[#F9EFF2]">
                    Enter your 6-digit code
                  </h1>
                  <p className="mt-1.5 text-sm text-[#664954] dark:text-[#C9A9B4]">
                    We sent it to <span className="font-semibold">{verifyEmailAddress}</span>. Check your spam
                    folder if you don&apos;t see it.
                  </p>
                  {authError && (
                    <div className="mt-5 p-3 rounded-xl bg-[#FBEAEF] dark:bg-[#421324] border border-[#F1C7D4] dark:border-[#752742] text-sm text-[#6F1634] dark:text-[#FAD6E2]">
                      {authError}
                    </div>
                  )}
                  {authInfo && !authError && (
                    <div className="mt-5 p-3 rounded-xl bg-[#E9F7F0] dark:bg-[#103022] border border-[#C2E5D4] dark:border-[#216144] text-sm text-[#135438] dark:text-[#BFEFD7]">
                      {authInfo}
                    </div>
                  )}
                  <form onSubmit={handleVerifySubmit} className="mt-6 space-y-4">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      autoFocus
                      maxLength={8}
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••••"
                      aria-label="Verification code"
                      className="w-full px-4 py-3.5 rounded-xl input-surface text-center text-2xl font-semibold tracking-[0.5em]"
                    />
                    <button
                      type="submit"
                      disabled={authBusy || verifyCode.length < 6}
                      className="w-full py-3 px-5 rounded-full text-sm font-semibold btn-burgundy disabled:opacity-60"
                    >
                      {authBusy ? 'Verifying...' : 'Verify & open workspace'}
                    </button>
                  </form>
                  <div className="mt-6 flex items-center justify-between text-sm text-[#664954] dark:text-[#C9A9B4]">
                    <button
                      type="button"
                      onClick={() => {
                        setSignupStep('form');
                        setAuthError(null);
                        setAuthInfo(null);
                      }}
                      className="font-semibold hover:underline"
                    >
                      ← Change email
                    </button>
                    <button
                      type="button"
                      disabled={resendCooldown > 0}
                      onClick={() => void handleResend('signup')}
                      className="font-semibold text-[#A5264F] dark:text-[#D6B08A] hover:underline disabled:opacity-50 disabled:no-underline"
                    >
                      {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
                    </button>
                  </div>
                </>
              )}

              {route === 'signup' && signupStep === 'form' && (
                <>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                    Get Started
                  </p>
                  <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#2A0815] dark:text-[#F9EFF2]">
                    Create your workspace
                  </h1>
                  <p className="mt-1.5 text-sm text-[#664954] dark:text-[#C9A9B4]">
                    Bring your team, clients, and projects into one organised space.
                  </p>

                  <button
                    type="button"
                    onClick={() => handleGoogleAuth(signupForm.workspaceName || undefined)}
                    disabled={googleBusy || authBusy}
                    className="mt-6 w-full py-3 px-4 rounded-full border border-[#DFCED3] dark:border-[#4D1D30] bg-white dark:bg-[#220812] hover:bg-[#FAF6F7] dark:hover:bg-[#2D0C19] text-sm font-semibold text-[#2A0815] dark:text-[#F9EFF2] inline-flex items-center justify-center gap-2.5 transition-colors shadow-xs disabled:opacity-60"
                  >
                    <GoogleGlyph />
                    <span>{googleBusy ? 'Connecting to Google...' : 'Sign up with Google'}</span>
                  </button>

                  <div className="my-5 flex items-center gap-3 text-xs text-[#8C6D77] dark:text-[#A98391]">
                    <span className="h-px flex-1 bg-[#EFE3E7] dark:bg-[#341120]" />
                    <span>or register with work email</span>
                    <span className="h-px flex-1 bg-[#EFE3E7] dark:bg-[#341120]" />
                  </div>

                  {authError && (
                    <div className="mb-4 p-3 rounded-xl bg-[#FBEAEF] dark:bg-[#421324] border border-[#F1C7D4] dark:border-[#752742] text-xs sm:text-sm text-[#6F1634] dark:text-[#FAD6E2]">
                      {authError}
                    </div>
                  )}

                  <form onSubmit={handleSignupSubmit} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={signupForm.fullName}
                        onChange={(e) => setSignupForm({ ...signupForm, fullName: e.target.value })}
                        placeholder="Chinedu Okafor"
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1">
                        Company / Workspace Name
                      </label>
                      <input
                        type="text"
                        required
                        value={signupForm.workspaceName}
                        onChange={(e) =>
                          setSignupForm({ ...signupForm, workspaceName: e.target.value })
                        }
                        placeholder="Eko Capital Partners Ltd"
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1">
                        Work Email
                      </label>
                      <input
                        type="email"
                        required
                        value={signupForm.email}
                        onChange={(e) => setSignupForm({ ...signupForm, email: e.target.value })}
                        placeholder="chinedu@ekocapital.ng"
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={signupForm.password}
                        onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })}
                        placeholder="8+ characters, letters & numbers"
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={authBusy}
                      className="mt-2 w-full py-3 px-5 rounded-full text-sm font-semibold btn-burgundy inline-flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      <span>{authBusy ? 'Creating workspace...' : 'Create Workspace'}</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                  </form>

                  <p className="mt-6 text-center text-sm text-[#664954] dark:text-[#C9A9B4]">
                    Already have a workspace?{' '}
                    <button
                      type="button"
                      onClick={() => navigateAndScrollTop('login')}
                      className="font-semibold text-[#A5264F] dark:text-[#D6B08A] hover:underline"
                    >
                      Sign in
                    </button>
                  </p>
                </>
              )}

              {route === 'forgot' && (
                <>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                    Account Recovery
                  </p>
                  <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#2A0815] dark:text-[#F9EFF2]">
                    Reset your password
                  </h1>
                  <p className="mt-1.5 text-sm text-[#664954] dark:text-[#C9A9B4]">
                    Enter your email and we&apos;ll send you a 6-digit code to set a new password.
                  </p>

                  {authError && (
                    <div className="mt-5 p-3 rounded-xl bg-[#FBEAEF] dark:bg-[#421324] border border-[#F1C7D4] dark:border-[#752742] text-sm text-[#6F1634] dark:text-[#FAD6E2]">
                      {authError}
                    </div>
                  )}
                  {authInfo && (
                    <div className="mt-5 p-3 rounded-xl bg-[#E9F7F0] dark:bg-[#103022] border border-[#C2E5D4] dark:border-[#216144] text-sm text-[#135438] dark:text-[#BFEFD7]">
                      {authInfo}
                    </div>
                  )}

                  {forgotStep === 'code' ? (
                    <form onSubmit={handleResetSubmit} className="mt-6 space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                          6-digit code sent to {forgotEmail}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          required
                          maxLength={8}
                          value={resetCode}
                          onChange={(e) => setResetCode(e.target.value.replace(/\D/g, ''))}
                          placeholder="••••••"
                          className="w-full px-4 py-3 rounded-xl input-surface text-center text-xl font-semibold tracking-[0.5em]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                          New password
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="8+ characters, letters & numbers"
                          className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={authBusy || resetCode.length < 6 || newPassword.length < 8}
                        className="w-full py-3 px-5 rounded-full text-sm font-semibold btn-burgundy disabled:opacity-60"
                      >
                        {authBusy ? 'Saving...' : 'Set new password'}
                      </button>
                      <div className="flex items-center justify-between text-sm text-[#664954] dark:text-[#C9A9B4]">
                        <button
                          type="button"
                          onClick={() => {
                            setForgotStep('email');
                            setAuthInfo(null);
                            setAuthError(null);
                          }}
                          className="font-semibold hover:underline"
                        >
                          ← Use another email
                        </button>
                        <button
                          type="button"
                          disabled={resendCooldown > 0}
                          onClick={() => void handleResend('recovery')}
                          className="font-semibold text-[#A5264F] dark:text-[#D6B08A] hover:underline disabled:opacity-50 disabled:no-underline"
                        >
                          {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                        </button>
                      </div>
                    </form>
                  ) : (
                  <form onSubmit={handleForgotSubmit} className="mt-6 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                        Work Email
                      </label>
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="you@company.ng"
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full py-3 px-5 rounded-full text-sm font-semibold btn-burgundy disabled:opacity-60"
                    >
                      {authBusy ? 'Sending code...' : 'Email me a reset code'}
                    </button>
                  </form>
                  )}

                  <p className="mt-6 text-center text-sm text-[#664954] dark:text-[#C9A9B4]">
                    Remembered your password?{' '}
                    <button
                      type="button"
                      onClick={() => navigateAndScrollTop('login')}
                      className="font-semibold text-[#A5264F] dark:text-[#D6B08A] hover:underline"
                    >
                      Back to sign in
                    </button>
                  </p>
                </>
              )}
            </div>
          </div>
        </section>
        {/* Right brand card (desktop) */}
        <aside className="hidden lg:flex lg:order-2 p-5 xl:p-7 lg:sticky lg:top-0 lg:h-screen">
          <div className="relative flex-1 rounded-[36px] overflow-hidden bg-[#0E0407] text-white flex flex-col justify-between gap-8 p-10 xl:p-14 shadow-[0_40px_90px_-40px_rgba(14,4,7,0.65)]">
            {/* Light streaks & glow */}
            <div className="pointer-events-none absolute inset-0">
              <div className="absolute -top-24 -right-24 w-[520px] h-[520px] rounded-full bg-[#A5264F]/25 blur-[120px]" />
              <div className="absolute bottom-[-180px] left-[-120px] w-[420px] h-[420px] rounded-full bg-[#D6B08A]/10 blur-[110px]" />
              <div className="absolute top-[-10%] right-[6%] w-[3px] h-[75%] rotate-[38deg] origin-top bg-gradient-to-b from-white/0 via-white/35 to-white/0" />
              <div className="absolute top-[-10%] right-[12%] w-[14px] h-[60%] rotate-[38deg] origin-top bg-gradient-to-b from-[#D6B08A]/0 via-[#D6B08A]/25 to-[#D6B08A]/0 blur-[2px]" />
              <div className="absolute bottom-[18%] left-[4%] w-[2px] h-[28%] rotate-[38deg] origin-bottom bg-gradient-to-t from-white/0 via-white/25 to-white/0" />
              <span className="absolute top-[22%] left-[18%] w-1 h-1 rounded-full bg-white/60" />
              <span className="absolute top-[12%] left-[64%] w-0.5 h-0.5 rounded-full bg-white/70" />
              <span className="absolute top-[48%] right-[14%] w-1 h-1 rounded-full bg-[#F6D6E0]/70" />
            </div>

            {/* Big mark */}
            <div className="relative flex-1 min-h-[180px] flex items-center justify-center">
              <div className="absolute w-64 h-64 rounded-full bg-[#A5264F]/35 blur-[70px]" />
              <StructuraMark className="relative w-32 h-32 xl:w-40 xl:h-40 opacity-90 drop-shadow-[0_30px_40px_rgba(0,0,0,0.6)]" tone="light" />
            </div>

            <div className="relative z-10">
              <button
                type="button"
                onClick={() => navigateAndScrollTop('home')}
                className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded-lg"
              >
                <StructuraWordmark tone="light" heightClass="h-6" />
              </button>
              <h2 className="mt-6 font-display text-3xl xl:text-[40px] font-bold tracking-tight leading-tight">
                Welcome to StructuraHQ
              </h2>
              <p className="mt-3 max-w-md text-sm text-white/65 leading-relaxed">
                Tasks, clients, invoices, attendance and your team, organised in one calm workspace built for Nigerian businesses.
              </p>
              <p className="mt-4 text-sm text-white/85">Your whole operation, one sign-in away.</p>

              {/* Floating notch card */}
              <div className="relative mt-8 max-w-[460px]">
                <div className="rounded-[28px] bg-[#2B2326]/90 backdrop-blur-sm border border-white/5 p-7">
                  <p className="font-display text-xl font-semibold leading-snug">
                    Run your company, not your spreadsheets
                  </p>
                  <div className="mt-4 flex items-end justify-between gap-6">
                    <p className="text-sm text-white/70 leading-relaxed max-w-[240px]">
                      Invite your team, set their access and get paid in Naira with Nomba.
                    </p>
                    <div className="flex items-center -space-x-2.5 shrink-0">
                      {[authAvatarA, authAvatarB, authAvatarC].map((src, i) => (
                        <img key={i} src={src} alt="" className="w-9 h-9 rounded-full object-cover ring-2 ring-[#2B2326]" />
                      ))}
                      <span className="w-9 h-9 rounded-full bg-[#3A3134] ring-2 ring-[#2B2326] text-[11px] font-semibold flex items-center justify-center">
                        +2
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    );
  }

  /* =========================================================================
     MAIN MARKETING SHELL — GTI FLOATING PILL HEADER + FULL-BLEED EDITORIAL SECTIONS
     ========================================================================= */
  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-[#13040A] text-[#2A0815] dark:text-[#F9EFF2]">
      {/* GTI Floating Pill Header (.over-photo transitions cleanly on scroll) */}
      <header className="fixed top-0 inset-x-0 z-40 px-3 sm:px-6 pt-3 sm:pt-4 pointer-events-none">
        <div
          className={`max-w-[1260px] mx-auto h-14 sm:h-16 px-4 sm:px-6 rounded-full flex items-center justify-between gap-4 pointer-events-auto transition-all duration-300 ${
            isOverPhoto
              ? 'bg-[#1D050E]/40 border border-white/22 text-white backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.22)]'
              : 'bg-white/92 dark:bg-[#1C060F]/92 border border-[#E4D6DA] dark:border-[#43182A] text-[#2A0815] dark:text-[#F9EFF2] backdrop-blur-md shadow-[0_14px_34px_-12px_rgba(42,8,21,0.18)]'
          }`}
        >
          <button
            type="button"
            onClick={() => navigateAndScrollTop('home')}
            className="text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A5264F] rounded-lg"
          >
            <StructuraWordmark tone={isOverPhoto ? 'light' : 'auto'} heightClass="h-6 sm:h-7" />
          </button>

          <nav
            className={`hidden md:flex items-center gap-7 text-sm font-medium ${
              isOverPhoto ? 'text-white/85' : 'text-[#664954] dark:text-[#C9A9B4]'
            }`}
          >
            {(
              [
                ['home', 'Overview'],
                ['features', 'Features'],
                ['pricing', 'Pricing'],
                ['contact', 'Contact'],
                ['login', 'Sign In'],
              ] as [PublicRoute, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => navigateAndScrollTop(key)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                  isOverPhoto
                    ? navigationRoute === key
                      ? 'text-white font-semibold'
                      : 'hover:text-white'
                    : navigationRoute === key
                    ? 'text-[#2A0815] dark:text-white font-semibold'
                    : 'hover:text-[#2A0815] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <PWAInstallButton variant="pill" className="hidden lg:inline-flex" />
            <ThemeTogglePill />
            {session ? (
              <button
                type="button"
                onClick={onEnterApp}
                className={`hidden sm:inline-flex px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold rounded-full whitespace-nowrap shrink-0 items-center gap-1.5 transition-all ${
                  isOverPhoto
                    ? 'bg-white text-[#2A0815] hover:bg-[#F7F1E8]'
                    : 'btn-burgundy'
                }`}
              >
                <span>Open Dashboard</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateAndScrollTop('signup')}
                className={`hidden sm:inline-flex px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold rounded-full whitespace-nowrap shrink-0 items-center gap-1.5 transition-all ${
                  isOverPhoto
                    ? 'bg-white text-[#2A0815] hover:bg-[#F7F1E8]'
                    : 'btn-burgundy'
                }`}
              >
                <span>Get Started</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className={`md:hidden p-2 rounded-full transition-colors ${
                isOverPhoto
                  ? 'bg-white/15 text-white'
                  : 'bento-soft text-[#4B0C23] dark:text-[#F9EFF2]'
              }`}
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Floating Dropdown */}
        {mobileMenuOpen && (
          <div className="md:hidden max-w-[1260px] mx-auto mt-2 rounded-2xl border border-[#E4D6DA] dark:border-[#43182A] px-4 py-3 space-y-1.5 drawer-surface shadow-2xl pointer-events-auto">
            <div className="pb-1.5">
              <PWAInstallButton variant="sidebar" />
            </div>
            {(
              [
                ['home', 'Overview'],
                ['features', 'Features'],
                ['pricing', 'Pricing'],
                ['contact', 'Contact'],
                ['login', 'Sign In'],
              ] as [PublicRoute, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => navigateAndScrollTop(key)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  navigationRoute === key
                    ? 'bg-[#FBEAEF] text-[#6F1634] dark:bg-[#3C1122] dark:text-[#FAD6E2]'
                    : 'text-[#664954] dark:text-[#C9A9B4]'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (session) onEnterApp();
                else navigateAndScrollTop('signup');
              }}
              className="w-full mt-1.5 py-2.5 text-sm font-semibold btn-burgundy rounded-full"
            >
              {session ? 'Open Dashboard' : 'Get Started'}
            </button>
          </div>
        )}
      </header>

      <main className="flex-1">
        {route === 'home' && (
          <>
            {/* ==============================================================
                1. GTI FULL-BLEED PHOTOGRAPHIC HERO (section.hero.on-photo.left)
                ============================================================== */}
            <section className="relative min-h-[680px] lg:min-h-[92vh] flex items-center text-white overflow-hidden">
              <img
                src={heroWorkspaceImg}
                alt="StructuraHQ executive workspace overlooking the Lagos skyline at golden twilight"
                referrerPolicy="no-referrer"
                className="gti-hero-img absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-0 gti-hero-scrim" />

              <div className="relative z-10 max-w-[1260px] w-full mx-auto px-5 sm:px-8 pt-28 pb-16 sm:pt-32 sm:pb-20">
                <div className="max-w-[740px]">
                  <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.16em] text-[#D6B08A]">
                    STRUCTURAHQ · ONE ORGANISED WORKSPACE
                  </p>
                  <h1
                    className="mt-3.5 font-display font-semibold tracking-[-0.035em] leading-[1.05] text-white max-w-[15ch]"
                    style={{ fontSize: 'clamp(2.55rem, 5.2vw, 5rem)', textWrap: 'balance' }}
                  >
                    Your business. One organised workspace.
                  </h1>
                  <p className="mt-5 text-base sm:text-xl font-medium text-white/92 max-w-[46ch] leading-snug">
                    Run your business, manage your team and keep every project moving from one place.
                  </p>
                  <p className="mt-3 text-sm sm:text-base text-white/78 max-w-[56ch] leading-relaxed">
                    StructuraHQ brings your tasks, projects, people, documents, workflows and business activities together, so you always know what is happening, what needs attention and what comes next.
                  </p>

                  {/* GTI Dual Pill CTAs */}
                  <div className="mt-8 flex flex-wrap items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => (session ? onEnterApp() : navigateAndScrollTop('signup'))}
                      className="px-7 py-3.5 rounded-full bg-white hover:bg-[#F7F1E8] text-[#2A0815] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 shadow-xl"
                    >
                      <span>{session ? 'Open Workspace' : 'Get Started'}</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById('features-section');
                        if (el) el.scrollIntoView({ behavior: 'smooth' });
                        else navigateAndScrollTop('features');
                      }}
                      className="px-7 py-3.5 rounded-full bg-white/14 hover:bg-white/22 border border-white/30 text-white backdrop-blur-md text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Explore Features</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* GTI Bottom Ticks + Live Portal Switcher */}
                  <div className="mt-10 pt-6 border-t border-white/20 space-y-3">
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm font-medium text-white/85">
                      <span className="inline-flex items-center gap-2">
                        <Check className="w-4 h-4 text-[#D6B08A]" />
                        <span>Less switching between tools</span>
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <Check className="w-4 h-4 text-[#D6B08A]" />
                        <span>Built for Nigerian teams (₦)</span>
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <Check className="w-4 h-4 text-[#D6B08A]" />
                        <span>Up to 5 users per subscription</span>
                      </span>
                    </div>

                    {import.meta.env.DEV && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs sm:text-sm text-white/75">
                      <span className="text-white/60">Try live workspace:</span>
                      <button
                        type="button"
                        onClick={() => handleDemo('admin')}
                        disabled={authBusy}
                        className="font-semibold text-white hover:text-[#D6B08A] underline underline-offset-4 transition-colors"
                      >
                        Company Admin
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => handleDemo('member')}
                        disabled={authBusy}
                        className="font-semibold text-white hover:text-[#D6B08A] underline underline-offset-4 transition-colors"
                      >
                        Team Member
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => handleDemo('client')}
                        disabled={authBusy}
                        className="font-semibold text-white hover:text-[#D6B08A] underline underline-offset-4 transition-colors"
                      >
                        Client Portal
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => handleDemo('superadmin')}
                        disabled={authBusy}
                        className="font-semibold text-[#D6B08A] hover:text-white underline underline-offset-4 transition-colors"
                      >
                        SuperAdmin
                      </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* ==============================================================
                2. GTI LIVE TICKER STRIP (.ticker)
                ============================================================== */}
            <section className="bg-white dark:bg-[#1C060F] border-b border-[#E4D6DA] dark:border-[#43182A] py-5">
              <div className="max-w-[1260px] mx-auto px-5 sm:px-8 flex items-center gap-6 overflow-hidden">
                <span className="hidden sm:inline-block text-xs font-bold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A] whitespace-nowrap shrink-0">
                  All In One System
                </span>
                <div className="flex-1 overflow-hidden gti-mask-fade gti-ticker-wrap">
                  <div className="gti-ticker-track">
                    {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
                      <span
                        key={`${item}-${idx}`}
                        className="inline-flex items-center gap-3 text-sm font-semibold text-[#2A0815] dark:text-[#F5DCE4] whitespace-nowrap"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#A5264F] dark:bg-[#D6B08A]" />
                        <span>{item}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* ==============================================================
                3. GTI 2-COLUMN EDITORIAL STATEMENT (.statement)
                ============================================================== */}
            <section id="about-section" className="max-w-[1260px] mx-auto px-5 sm:px-8 py-20 sm:py-24">
              <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-8 lg:gap-12 items-start">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A] lg:pt-3">
                  Why StructuraHQ
                </p>

                <div>
                  <h2
                    className="font-display font-semibold tracking-[-0.03em] leading-[1.1] text-[#2A0815] dark:text-[#F9EFF2]"
                    style={{ fontSize: 'clamp(1.95rem, 3.6vw, 3.35rem)', textWrap: 'balance' }}
                  >
                    Everything your business needs to stay organised
                  </h2>

                  <div className="mt-7 grid grid-cols-1 md:grid-cols-2 gap-6 text-sm sm:text-base text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                    <p>
                      Running a business means keeping track of many moving parts. Projects, people, deadlines, meetings, documents and daily tasks can quickly become difficult to manage when everything is spread across different tools.
                    </p>
                    <p>
                      StructuraHQ gives your business one central place to bring it all together — replacing fragmented spreadsheets, chats, and folders with calm operational clarity.
                    </p>
                  </div>

                  <div className="mt-10 pt-8 border-t border-[#E4D6DA] dark:border-[#43182A] grid grid-cols-1 sm:grid-cols-3 gap-6">
                    {[
                      { num: '01', text: 'Less switching between tools.' },
                      { num: '02', text: 'Better visibility.' },
                      { num: '03', text: 'More control over your work.' },
                    ].map((pillar) => (
                      <div key={pillar.num} className="flex items-baseline gap-3">
                        <span className="font-mono text-xs font-bold text-[#A5264F] dark:text-[#D6B08A]">
                          {pillar.num}
                        </span>
                        <p className="text-base font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                          {pillar.text}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* ==============================================================
                4. GTI 2-COL VISUAL MODULE CARDS (.co-grid) WITH CIRCULAR ↗ BUTTONS
                ============================================================== */}
            <section id="features-section" className="max-w-[1260px] mx-auto px-5 sm:px-8 pb-20 sm:pb-24">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                    Core Modules
                  </p>
                  <h2
                    className="mt-2 font-display font-semibold tracking-[-0.03em] leading-[1.1] text-[#2A0815] dark:text-[#F9EFF2]"
                    style={{ fontSize: 'clamp(1.85rem, 3.2vw, 2.85rem)', textWrap: 'balance' }}
                  >
                    One workspace. Every part of your business.
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigateAndScrollTop('features')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#A5264F] dark:text-[#D6B08A] hover:underline self-start md:self-auto whitespace-nowrap shrink-0"
                >
                  <span>Inspect all 8 modules</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {CORE_MODULES.map((mod) => {
                  const Icon = mod.icon;

                  if (mod.wide && mod.photo) {
                    return (
                      <div
                        key={mod.num}
                        onClick={() => (session ? onEnterApp() : navigateAndScrollTop('signup'))}
                        className="md:col-span-2 group relative rounded-2xl overflow-hidden min-h-[300px] sm:min-h-[340px] flex items-end cursor-pointer shadow-lg"
                      >
                        <img
                          src={mod.photo}
                          alt={mod.title}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                        <div className="absolute inset-0 gti-photo-scrim" />
                        <div className="relative z-10 w-full p-6 sm:p-9 flex flex-col sm:flex-row sm:items-end justify-between gap-6 text-white">
                          <div className="max-w-xl">
                            <span className="font-mono text-xs font-semibold tracking-wider text-[#D6B08A]">
                              {mod.num} · MODULE
                            </span>
                            <h3 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                              {mod.title}
                            </h3>
                            <p className="mt-2.5 text-sm sm:text-base text-white/85 leading-relaxed">
                              {mod.desc}
                            </p>
                          </div>
                          <span
                            aria-hidden="true"
                            className="w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-white text-[#2A0815] flex items-center justify-center shrink-0 shadow-lg transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                          >
                            <ArrowUpRight className="w-5 h-5" />
                          </span>
                        </div>
                      </div>
                    );
                  }

                  if (mod.darkCard) {
                    return (
                      <div
                        key={mod.num}
                        onClick={() => (session ? onEnterApp() : navigateAndScrollTop('signup'))}
                        className="group bento-burgundy p-6 sm:p-8 min-h-[250px] flex flex-col justify-between gap-6 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="w-10 h-10 rounded-xl bg-white/12 border border-white/15 text-[#D6B08A] flex items-center justify-center">
                            <Icon className="w-5 h-5" />
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#D6B08A]">
                            {mod.num}
                          </span>
                        </div>

                        <div className="flex items-end justify-between gap-4">
                          <div className="max-w-md">
                            <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
                              {mod.title}
                            </h3>
                            <p className="mt-2 text-sm text-white/80 leading-relaxed">{mod.desc}</p>
                          </div>
                          <span
                            aria-hidden="true"
                            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white text-[#2A0815] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                          >
                            <ArrowUpRight className="w-5 h-5" />
                          </span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={mod.num}
                      onClick={() => (session ? onEnterApp() : navigateAndScrollTop('signup'))}
                      style={{ borderTopColor: mod.accent }}
                      className="group bento-card border-t-4 p-6 sm:p-8 min-h-[250px] flex flex-col justify-between gap-6 cursor-pointer hover:border-x-[#A5264F]/40 hover:border-b-[#A5264F]/40 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="w-10 h-10 rounded-xl bg-[#FBEAEF] dark:bg-[#3C1122] text-[#A5264F] dark:text-[#FAD6E2] flex items-center justify-center">
                          <Icon className="w-5 h-5" />
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#664954] dark:text-[#C9A9B4]">
                          {mod.num}
                        </span>
                      </div>

                      <div className="flex items-end justify-between gap-4">
                        <div className="max-w-md">
                          <h3 className="font-display text-xl sm:text-2xl font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                            {mod.title}
                          </h3>
                          <p className="mt-2 text-sm text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                            {mod.desc}
                          </p>
                        </div>
                        <span
                          aria-hidden="true"
                          className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#F5EEF0] dark:bg-[#2F0D1B] group-hover:bg-[#4B0C23] dark:group-hover:bg-[#A5264F] text-[#2A0815] dark:text-[#F9EFF2] group-hover:text-white flex items-center justify-center shrink-0 transition-colors"
                        >
                          <ArrowUpRight className="w-5 h-5" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* ==============================================================
                5. GTI .STRENGTHS ON .GTI-MIST (Command Centre + Frosted Glass Photo + Live Preview)
                ============================================================== */}
            <section className="gti-mist border-y border-[#E4D6DA] dark:border-[#43182A] py-20 sm:py-24">
              <div className="max-w-[1260px] mx-auto px-5 sm:px-8">
                <div className="max-w-3xl">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                    Business Command Centre
                  </p>
                  <h2
                    className="mt-2 font-display font-semibold tracking-[-0.03em] leading-[1.1] text-[#2A0815] dark:text-[#F9EFF2]"
                    style={{ fontSize: 'clamp(1.9rem, 3.4vw, 3rem)', textWrap: 'balance' }}
                  >
                    Meet your new business command centre
                  </h2>
                  <p className="mt-4 text-sm sm:text-base text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                    StructuraHQ is more than a place to list tasks. It gives you a clearer picture of how your business works. From your dashboard, you can see the work happening across your business, follow project progress, monitor pending tasks and understand where attention is needed.
                  </p>
                  <p className="mt-2 text-sm sm:text-base font-semibold text-[#2A0815] dark:text-[#F9EFF2]">
                    Know what is happening. Know what needs to happen next.
                  </p>
                </div>

                {/* GTI 3-Column .strengths Grid (Col 1 tall 2-row photo + frosted glass card) */}
                <div className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-5">
                  <div className="lg:row-span-2 relative rounded-2xl overflow-hidden min-h-[440px] lg:min-h-[520px] flex items-end p-5 shadow-lg">
                    <img
                      src={commandCentreImg}
                      alt="Sunlit executive operations studio using StructuraHQ"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1E040E]/75 via-[#1E040E]/15 to-transparent" />
                    <div className="relative z-10 w-full rounded-2xl bg-white/86 dark:bg-[#1C060F]/86 backdrop-blur-md border border-white/60 dark:border-white/15 p-5 shadow-xl">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#A5264F] dark:text-[#D6B08A]">
                        Live Workspace Snapshot
                      </p>
                      <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#2A0815] dark:text-[#F9EFF2] tabular-nums">
                        {formatNairaCompact(9550000)}
                      </p>
                      <p className="mt-1 text-xs sm:text-sm text-[#664954] dark:text-[#C9A9B4]">
                        Monthly retainer billings tracked with 85% collection clarity across 18 active clients.
                      </p>
                      {import.meta.env.DEV && <button
                        type="button"
                        onClick={() => handleDemo('admin')}
                        disabled={authBusy}
                        className="mt-4 w-full py-2.5 px-4 rounded-full btn-burgundy text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <span>Launch Live Workspace</span>
                        <ArrowUpRight className="w-4 h-4" />
                      </button>}
                    </div>
                  </div>

                  {COMMAND_STRENGTHS.map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.title}
                        style={{ borderTopColor: card.accent }}
                        className="bento-card border-t-4 p-6 flex flex-col justify-between gap-5"
                      >
                        <span className="w-10 h-10 rounded-xl bg-[#FBEAEF] dark:bg-[#3C1122] text-[#A5264F] dark:text-[#FAD6E2] flex items-center justify-center">
                          <Icon className="w-5 h-5" />
                        </span>
                        <div>
                          <h3 className="font-display text-lg font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                            {card.title}
                          </h3>
                          <p className="mt-2 text-sm text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                            {card.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Interactive Live Command Centre Preview (GTI Dashboard Style) */}
                <div className="mt-8 bento-card p-5 sm:p-7">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#EFE3E7] dark:border-[#341120]">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#A5264F] dark:text-[#D6B08A]">
                        Interactive Workspace Preview
                      </p>
                      <h3 className="mt-0.5 font-display text-lg font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                        Zuri &amp; Co Advisory · Lagos Workspace
                      </h3>
                    </div>
                    <SegmentedTabs
                      value={showcaseMode}
                      onChange={setShowcaseMode}
                      items={[
                        { value: 'overview', label: 'Overview', tone: 'rose' },
                        { value: 'tasks', label: 'Tasks & Calendar', tone: 'lavender' },
                        { value: 'billing', label: 'Naira Invoices', tone: 'sage' },
                      ]}
                    />
                  </div>

                  {showcaseMode === 'overview' && (
                    <div className="mt-5 space-y-5">
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        {[
                          { label: 'Monthly Revenue', val: formatNairaCompact(9550000), sub: '₦7.15M settled', accent: '#A5264F' },
                          { label: 'Active Clients', val: '18', sub: '3 onboarding', accent: '#6F1634' },
                          { label: 'Open Projects', val: '12', sub: '8 on schedule', accent: '#D6B08A' },
                          { label: 'Pending Tasks', val: '34', sub: '6 due today', accent: '#4B0C23' },
                        ].map((k) => (
                          <div
                            key={k.label}
                            style={{ borderTopColor: k.accent }}
                            className="bento-soft border-t-4 p-4"
                          >
                            <p className="text-xs font-medium text-[#664954] dark:text-[#C9A9B4]">
                              {k.label}
                            </p>
                            <p className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-[#2A0815] dark:text-[#F9EFF2] tabular-nums">
                              {k.val}
                            </p>
                            <p className="mt-1 text-xs text-[#664954] dark:text-[#C9A9B4]">{k.sub}</p>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-6 pt-2">
                        <div>
                          <div className="flex items-center justify-between mb-3">
                            <h4 className="font-display text-sm font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                              Priority Deliverables
                            </h4>
                            <span className="text-xs font-semibold text-[#A5264F] dark:text-[#D6B08A]">
                              Due Today
                            </span>
                          </div>
                          <div className="divide-y divide-[#EFE3E7] dark:divide-[#341120] border-t border-[#EFE3E7] dark:border-[#341120]">
                            {[
                              { title: 'Finalize PayFlow CBN KYC Rules', client: 'PayFlow Nigeria Ltd', status: 'In Review' },
                              { title: 'Review Kora Customs Portal SOP', client: 'Kora Freight & Maritime', status: 'In Progress' },
                              { title: 'Publish Eko Care Readiness Audit', client: 'Eko Care Diagnostics', status: 'Ready' },
                            ].map((row) => (
                              <div
                                key={row.title}
                                className="py-3 flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-[#2A0815] dark:text-[#F9EFF2] truncate">
                                    {row.title}
                                  </p>
                                  <p className="text-xs text-[#664954] dark:text-[#C9A9B4] truncate">
                                    {row.client}
                                  </p>
                                </div>
                                <span className="text-xs font-semibold text-[#6F1634] dark:text-[#D6B08A] whitespace-nowrap shrink-0">
                                  {row.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-3">
                            <h4 className="font-display text-sm font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                              Upcoming Schedule (WAT)
                            </h4>
                            <span className="text-xs text-[#664954] dark:text-[#C9A9B4]">Victoria Island</span>
                          </div>
                          <div className="divide-y divide-[#EFE3E7] dark:divide-[#341120] border-t border-[#EFE3E7] dark:border-[#341120]">
                            {[
                              { time: '10:00 WAT', title: 'PayFlow Steering Review', place: 'Boardroom A' },
                              { time: '14:00 WAT', title: 'Kora Customs Milestone Sync', place: 'Google Meet' },
                              { time: '16:30 WAT', title: 'Weekly Naira Cashflow Brief', place: 'Finance Desk' },
                            ].map((ev) => (
                              <div key={ev.title} className="py-3 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-[#2A0815] dark:text-[#F9EFF2] truncate">
                                    {ev.title}
                                  </p>
                                  <p className="text-xs text-[#664954] dark:text-[#C9A9B4]">{ev.place}</p>
                                </div>
                                <span className="font-mono text-xs font-semibold text-[#A5264F] dark:text-[#D6B08A] shrink-0">
                                  {ev.time}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {showcaseMode === 'tasks' && (
                    <div className="mt-5 divide-y divide-[#EFE3E7] dark:divide-[#341120]">
                      {[
                        {
                          tag: 'Urgent · Due Nov 25',
                          title: 'Finalize PayFlow CBN KYC SLA Rules',
                          desc: 'Configure automated 24h escalation rules for merchant onboarding.',
                          meta: '10 comments · 2 files',
                        },
                        {
                          tag: 'In Review · Due Nov 26',
                          title: 'Publish Eko Care Readiness SOP v2.4',
                          desc: 'Share standardized diagnostic lab checklist directly to client portal.',
                          meta: '4 comments · 1 file',
                        },
                        {
                          tag: 'Recurring · Every 7 Days',
                          title: 'Executive Retainer Health Brief',
                          desc: 'Compile weekly deal velocity, overdue items, and NGN billing status.',
                          meta: 'Automated workflow',
                        },
                      ].map((t) => (
                        <div
                          key={t.title}
                          className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-xs font-semibold text-[#A5264F] dark:text-[#D6B08A]">
                              {t.tag}
                            </p>
                            <h4 className="mt-0.5 font-display text-base font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                              {t.title}
                            </h4>
                            <p className="mt-1 text-sm text-[#664954] dark:text-[#C9A9B4]">{t.desc}</p>
                          </div>
                          <span className="text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] whitespace-nowrap shrink-0">
                            {t.meta}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {showcaseMode === 'billing' && (
                    <div className="mt-5 space-y-4">
                      {[
                        { label: 'Fully Paid Invoices', count: 2, amt: formatNaira(7150000), pct: '76%', bar: 'bg-gradient-to-r from-[#4B0C23] to-[#A5264F]' },
                        { label: 'Sent / Pending', count: 1, amt: formatNaira(1450000), pct: '38%', bar: 'bg-[#D6B08A]' },
                        { label: 'Overdue Follow-Up', count: 1, amt: formatNaira(950000), pct: '22%', bar: 'bg-[#A5264F]' },
                      ].map((row) => (
                        <div key={row.label} className="space-y-1.5">
                          <div className="flex justify-between text-sm">
                            <span className="font-semibold text-[#2A0815] dark:text-[#F9EFF2]">
                              {row.label}
                            </span>
                            <span className="font-mono font-semibold text-[#664954] dark:text-[#C9A9B4] tabular-nums">
                              {row.count} · {row.amt}
                            </span>
                          </div>
                          <div className="h-2.5 rounded-full bg-[#EFE3E7] dark:bg-[#341120] overflow-hidden">
                            <div className={`h-full rounded-full ${row.bar}`} style={{ width: row.pct }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* ==============================================================
                6. GTI DARK VERTICAL RISING-BARS BAND (.gti-dark-band — Work smarter)
                ============================================================== */}
            <section className="gti-dark-band py-20 sm:py-24">
              <div className="max-w-[1260px] mx-auto px-5 sm:px-8">
                <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.1fr] gap-8 items-end">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D6B08A] inline-flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Work Smarter</span>
                    </p>
                    <h2
                      className="mt-2 font-display font-semibold tracking-[-0.03em] leading-[1.08] text-white"
                      style={{ fontSize: 'clamp(1.95rem, 3.6vw, 3.25rem)', textWrap: 'balance' }}
                    >
                      Your workspace should do more than store information.
                    </h2>
                  </div>
                  <p className="text-sm sm:text-base text-white/78 leading-relaxed">
                    It should help you make better use of it. StructuraHQ brings AI-powered tools into your everyday workflow so your team spends less time formatting updates and more time shipping client work.
                  </p>
                </div>

                {/* GTI 4-Column Vertical Rising Bars (.bars-band) */}
                <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-white/16 border-b-8 border-b-white/12 rounded-2xl overflow-hidden">
                  {AI_BARS.map((bar) => (
                    <div
                      key={bar.label}
                      className="relative min-h-[240px] sm:min-h-[300px] lg:min-h-[360px] p-6 flex flex-col justify-between border-b sm:border-b-0 sm:border-r last:border-r-0 border-white/14 overflow-hidden"
                    >
                      <div
                        className="absolute inset-x-0 bottom-0 bg-white/[0.06] border-t-[3px] border-[#D6B08A] pointer-events-none"
                        style={{ height: bar.height }}
                      />
                      <div className="relative z-10">
                        <p className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white tabular-nums">
                          {bar.value}
                        </p>
                        <p className="mt-2 text-sm font-semibold text-white/92">{bar.label}</p>
                      </div>
                      <p className="relative z-10 text-xs text-white/72 leading-relaxed max-w-[26ch]">
                        {bar.note}
                      </p>
                    </div>
                  ))}
                </div>

                {/* 6 Exact StructuraHQ AI Workflow Bullets */}
                <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4 pt-8 border-t border-white/14">
                  {AI_WORKFLOW_POINTS.map((point) => (
                    <div key={point} className="flex items-start gap-3 text-sm text-white/88">
                      <Check className="w-4 h-4 text-[#D6B08A] shrink-0 mt-0.5" />
                      <span>{point}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* ==============================================================
                7. GTI SPLIT STORY + 5 AUDIENCES + DUAL-ROW INTEGRATIONS MARQUEE
                ============================================================== */}
            <section className="max-w-[1260px] mx-auto px-5 sm:px-8 py-20 sm:py-24">
              <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-10 lg:gap-14 items-center">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                    Built For Modern Businesses
                  </p>
                  <h2
                    className="mt-2 font-display font-semibold tracking-[-0.03em] leading-[1.1] text-[#2A0815] dark:text-[#F9EFF2]"
                    style={{ fontSize: 'clamp(1.85rem, 3.2vw, 2.85rem)', textWrap: 'balance' }}
                  >
                    Built for the way modern businesses work
                  </h2>

                  <blockquote className="mt-6 pl-5 border-l-4 border-[#A5264F] dark:border-[#D6B08A] text-base sm:text-lg font-medium text-[#2A0815] dark:text-[#F5DCE4] leading-relaxed">
                    “StructuraHQ replaced four disconnected tools for our Victoria Island advisory firm — projects, client onboarding, and Naira retainers now move in lockstep.”
                  </blockquote>
                  <p className="mt-3 text-xs sm:text-sm font-semibold text-[#664954] dark:text-[#C9A9B4]">
                    Amaka Okonkwo · Managing Partner, Zuri &amp; Co Advisory
                  </p>

                  <div className="mt-8 divide-y divide-[#E4D6DA] dark:divide-[#43182A] border-t border-[#E4D6DA] dark:border-[#43182A]">
                    {AUDIENCE_SEGMENTS.map((seg) => {
                      const Icon = seg.icon;
                      return (
                        <div key={seg.title} className="py-4 flex items-start gap-3.5">
                          <span className="w-8 h-8 rounded-lg bg-[#FBEAEF] dark:bg-[#3C1122] text-[#A5264F] dark:text-[#FAD6E2] flex items-center justify-center shrink-0 mt-0.5">
                            <Icon className="w-4 h-4" />
                          </span>
                          <div>
                            <h3 className="text-sm sm:text-base font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                              {seg.title}
                            </h3>
                            <p className="mt-0.5 text-xs sm:text-sm text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                              {seg.desc}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <figure className="space-y-3">
                  <div className="rounded-2xl overflow-hidden shadow-2xl border border-[#E4D6DA] dark:border-[#43182A]">
                    <img
                      src={teamCollabImg}
                      alt="Nigerian operations team collaborating together with StructuraHQ"
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/4.3] object-cover"
                    />
                  </div>
                  <figcaption className="flex items-center justify-between text-xs text-[#664954] dark:text-[#C9A9B4] px-1">
                    <span>Shared workspaces for founders, agencies &amp; service teams</span>
                    <span className="font-semibold text-[#A5264F] dark:text-[#D6B08A]">Lagos · Abuja · Remote</span>
                  </figcaption>
                </figure>
              </div>
            </section>

            {/* Dual-Row Counter-Scrolling Integrations Marquee (.marquee) */}
            <section className="gti-mist border-y border-[#E4D6DA] dark:border-[#43182A] py-16 sm:py-20 overflow-hidden">
              <div className="max-w-[1260px] mx-auto px-5 sm:px-8 text-center mb-10">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                  Connected Ecosystem
                </p>
                <h2
                  className="mt-2 font-display font-bold tracking-[-0.03em] text-[#2A0815] dark:text-[#F9EFF2]"
                  style={{ fontSize: 'clamp(1.65rem, 2.8vw, 2.4rem)', textWrap: 'balance' }}
                >
                  Connect the tools you already use
                </h2>
                <p className="mt-2.5 text-sm sm:text-base text-[#664954] dark:text-[#C9A9B4] max-w-2xl mx-auto">
                  Keep your communication, cloud documents, calendars, and Nigerian payment channels flowing directly into one workspace.
                </p>
              </div>

              <div className="space-y-3.5 gti-mask-fade">
                <div className="gti-marquee-row">
                  {[...INTEGRATIONS_ROW_1, ...INTEGRATIONS_ROW_1].map((tool, i) => (
                    <div
                      key={`r1-${tool}-${i}`}
                      className="px-5 py-3 rounded-full bg-white dark:bg-[#220812] border border-[#E4D6DA] dark:border-[#43182A] text-sm font-semibold text-[#2A0815] dark:text-[#F9EFF2] whitespace-nowrap shadow-xs"
                    >
                      {tool}
                    </div>
                  ))}
                </div>
                <div className="gti-marquee-row rev">
                  {[...INTEGRATIONS_ROW_2, ...INTEGRATIONS_ROW_2].map((tool, i) => (
                    <div
                      key={`r2-${tool}-${i}`}
                      className="px-5 py-3 rounded-full bg-white dark:bg-[#220812] border border-[#E4D6DA] dark:border-[#43182A] text-sm font-semibold text-[#2A0815] dark:text-[#F9EFF2] whitespace-nowrap shadow-xs"
                    >
                      {tool}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* ==============================================================
                8. GTI PRICING SECTION (.plans) — NGN STANDARD / GROWTH / SCALE
                ============================================================== */}
            <section className="max-w-[1260px] mx-auto px-5 sm:px-8 py-20 sm:py-24">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                    Pricing in Nigerian Naira (₦)
                  </p>
                  <h2
                    className="mt-2 font-display font-semibold tracking-[-0.03em] leading-[1.1] text-[#2A0815] dark:text-[#F9EFF2]"
                    style={{ fontSize: 'clamp(1.85rem, 3.2vw, 2.85rem)', textWrap: 'balance' }}
                  >
                    Simple plans built to scale with your team
                  </h2>
                  <p className="mt-2.5 text-sm sm:text-base text-[#664954] dark:text-[#C9A9B4]">
                    Every subscription includes up to 5 users with full Naira billing support.
                  </p>
                </div>

                <div className="flex flex-col items-start sm:items-end gap-2.5">
                  <SegmentedTabs
                    value={billingCycle}
                    onChange={setBillingCycle}
                    items={[
                      { value: 'monthly', label: 'Monthly', tone: 'rose' },
                      { value: 'annual', label: 'Annual (Save 20%)', tone: 'sand' },
                    ]}
                  />
                  <CurrencySwitcher />
                </div>
              </div>

              {renderPricingCards()}
              <ChargedInNairaNote className="mt-4 text-center" />
            </section>

            {/* ==============================================================
                9. GTI SPLIT FAQ (.faq-split) — HAIRLINE ACCORDION
                ============================================================== */}
            <section id="faq-section" className="gti-mist border-t border-[#E4D6DA] dark:border-[#43182A] py-20 sm:py-24">
              <div className="max-w-[1260px] mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-[0.78fr_1.22fr] gap-10 lg:gap-16 items-start">
                <div className="lg:sticky lg:top-28">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                    Questions
                  </p>
                  <h2
                    className="mt-2 font-display font-semibold tracking-[-0.03em] leading-[1.1] text-[#2A0815] dark:text-[#F9EFF2]"
                    style={{ fontSize: 'clamp(1.8rem, 3vw, 2.65rem)', textWrap: 'balance' }}
                  >
                    Frequently asked questions
                  </h2>
                  <p className="mt-3 text-sm sm:text-base text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                    Need help structuring departments, client portals, or migrating from spreadsheets?
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateAndScrollTop('contact')}
                    className="mt-6 px-6 py-3 rounded-full btn-burgundy text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <span>Talk to our team</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="border-t border-[#DFCED3] dark:border-[#43182A] divide-y divide-[#DFCED3] dark:divide-[#43182A]">
                  {FAQS.map((item, idx) => {
                    const isOpen = openFaq === idx;
                    return (
                      <div key={item.q} className="py-5">
                        <button
                          type="button"
                          onClick={() => setOpenFaq(isOpen ? null : idx)}
                          aria-expanded={isOpen}
                          className="w-full flex items-center justify-between gap-4 text-left"
                        >
                          <span className="font-display text-base sm:text-lg font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                            {item.q}
                          </span>
                          <ChevronDown
                            className={`w-5 h-5 text-[#A5264F] dark:text-[#D6B08A] shrink-0 transition-transform duration-200 ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <p className="mt-3 pr-8 text-sm sm:text-base text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                            {item.a}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* ==============================================================
                10. GTI FULL-BLEED PHOTO CTA BANNER (.cta)
                ============================================================== */}
            <section className="max-w-[1260px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
              <div className="relative rounded-3xl overflow-hidden min-h-[340px] sm:min-h-[380px] flex items-center text-white shadow-2xl">
                <img
                  src={authBackdropImg}
                  alt="Organise your business with StructuraHQ"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 gti-cta-scrim" />

                <div className="relative z-10 p-8 sm:p-14 max-w-2xl">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D6B08A]">
                    Start Today
                  </p>
                  <h2
                    className="mt-2.5 font-display font-bold tracking-[-0.035em] leading-[1.06] text-white"
                    style={{ fontSize: 'clamp(1.95rem, 3.6vw, 3.1rem)', textWrap: 'balance' }}
                  >
                    Your business deserves better organisation.
                  </h2>
                  <p className="mt-4 text-sm sm:text-base text-white/82 leading-relaxed">
                    Create your StructuraHQ workspace in minutes and bring your projects, people, documents, and Naira billing together.
                  </p>
                  <div className="mt-7 flex flex-wrap items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => (session ? onEnterApp() : navigateAndScrollTop('signup'))}
                      className="px-7 py-3.5 rounded-full bg-white hover:bg-[#F7F1E8] text-[#2A0815] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>{session ? 'Open Workspace' : 'Get Started'}</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={goToDemoForm}
                      className="px-7 py-3.5 rounded-full bg-white/14 hover:bg-white/22 border border-white/30 text-white backdrop-blur-md text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Book a Demo</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ==============================================================
            FEATURES PAGE (GTI Architectural Layout)
            ============================================================== */}
        {route === 'features' && (
          <section className="max-w-[1260px] mx-auto px-5 sm:px-8 pt-28 pb-20 sm:pt-32 sm:pb-24">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                Platform Capabilities
              </p>
              <h1
                className="mt-2 font-display font-bold tracking-[-0.035em] leading-[1.06] text-[#2A0815] dark:text-[#F9EFF2]"
                style={{ fontSize: 'clamp(2.1rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                One workspace. Every part of your business.
              </h1>
              <p className="mt-4 text-sm sm:text-base text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                Explore every operational module included in StructuraHQ — from client projects and recurring workflows to Naira billing and AI-assisted executive reporting.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-5">
              {CORE_MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.num}
                    style={{ borderTopColor: mod.accent }}
                    className="bento-card border-t-4 p-6 sm:p-8 flex flex-col justify-between gap-6"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="w-10 h-10 rounded-xl bg-[#FBEAEF] dark:bg-[#3C1122] text-[#A5264F] dark:text-[#FAD6E2] flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#664954] dark:text-[#C9A9B4]">
                        {mod.num}
                      </span>
                    </div>
                    <div>
                      <h2 className="font-display text-xl font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                        {mod.title}
                      </h2>
                      <p className="mt-2 text-sm text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                        {mod.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-12 gti-dark-band rounded-3xl p-8 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="max-w-xl">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  Experience every module in the live workspace
                </h2>
                <p className="mt-2 text-sm sm:text-base text-white/80">
                  Test Company Admin, Team Member, Client Portal, or SuperAdmin instantly.
                </p>
              </div>
              {import.meta.env.DEV && <button
                type="button"
                onClick={() => handleDemo('admin')}
                className="px-7 py-3.5 rounded-full bg-white text-[#2A0815] hover:bg-[#F7F1E8] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start md:self-auto"
              >
                <span>Open Live Demo</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>}
            </div>
          </section>
        )}

        {/* ==============================================================
            PRICING PAGE (GTI Architectural Layout)
            ============================================================== */}
        {route === 'pricing' && (
          <section className="max-w-[1260px] mx-auto px-5 sm:px-8 pt-28 pb-20 sm:pt-32 sm:pb-24">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                  Transparent NGN Subscriptions
                </p>
                <h1
                  className="mt-2 font-display font-bold tracking-[-0.035em] leading-[1.06] text-[#2A0815] dark:text-[#F9EFF2]"
                  style={{ fontSize: 'clamp(2.1rem, 4vw, 3.5rem)', textWrap: 'balance' }}
                >
                  Choose the right plan for your business
                </h1>
                <p className="mt-3 text-sm sm:text-base text-[#664954] dark:text-[#C9A9B4]">
                  Each subscription includes up to five users, Naira invoicing, and role-based workspaces.
                </p>
              </div>

              <div className="flex flex-col items-start sm:items-end gap-2.5">
                <SegmentedTabs
                  value={billingCycle}
                  onChange={setBillingCycle}
                  items={[
                    { value: 'monthly', label: 'Monthly', tone: 'rose' },
                    { value: 'annual', label: 'Annual (Save 20%)', tone: 'sand' },
                  ]}
                />
                <CurrencySwitcher />
              </div>
            </div>

            {renderPricingCards()}
              <ChargedInNairaNote className="mt-4 text-center" />
          </section>
        )}

        {/* ==============================================================
            CONTACT PAGE (GTI Split Layout)
            ============================================================== */}
        {route === 'contact' && (
          <section className="max-w-[1260px] mx-auto px-5 sm:px-8 pt-28 pb-20 sm:pt-32 sm:pb-24">
            <div className="grid grid-cols-1 lg:grid-cols-[0.9fr_1.1fr] gap-12 items-start">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                  Contact StructuraHQ
                </p>
                <h1
                  className="mt-2 font-display font-bold tracking-[-0.035em] leading-[1.06] text-[#2A0815] dark:text-[#F9EFF2]"
                  style={{ fontSize: 'clamp(2rem, 3.8vw, 3.25rem)', textWrap: 'balance' }}
                >
                  Book a guided walkthrough with our Lagos team
                </h1>
                <p className="mt-4 text-sm sm:text-base text-[#664954] dark:text-[#C9A9B4] leading-relaxed">
                  Tell us about your team size, client volume, and current workflow tools. We will help configure your StructuraHQ workspace for a smooth rollout.
                </p>

                <div className="mt-8 space-y-4 pt-6 border-t border-[#E4D6DA] dark:border-[#43182A] text-sm">
                  <div className="flex items-start gap-3">
                    <MapPin className="w-4 h-4 text-[#A5264F] dark:text-[#D6B08A] mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold text-[#2A0815] dark:text-[#F9EFF2]">Lagos Headquarters</p>
                      <p className="text-[#664954] dark:text-[#C9A9B4]">
                        14 Adeola Odeku Street, Victoria Island, Lagos, Nigeria
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Mail className="w-4 h-4 text-[#A5264F] dark:text-[#D6B08A] mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold text-[#2A0815] dark:text-[#F9EFF2]">Sales &amp; Onboarding</p>
                      <p className="text-[#664954] dark:text-[#C9A9B4]">hello@structura.ng</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="w-4 h-4 text-[#A5264F] dark:text-[#D6B08A] mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold text-[#2A0815] dark:text-[#F9EFF2]">Dedicated Enterprise Setup</p>
                      <p className="text-[#664954] dark:text-[#C9A9B4]">
                        Custom onboarding &amp; multi-department permissions
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bento-card p-6 sm:p-8">
                <h2 className="font-display text-xl font-bold text-[#2A0815] dark:text-[#F9EFF2]">
                  Send an inquiry
                </h2>
                <p className="mt-1 text-sm text-[#664954] dark:text-[#C9A9B4]">
                  Every submission goes straight to the StructuraHQ SuperAdmin console.
                </p>

                {contactStatus && (
                  <div
                    className={`mt-4 p-3.5 rounded-xl text-sm ${
                      contactStatus.type === 'ok'
                        ? 'bg-[#E9F7F0] text-[#135438] dark:bg-[#103022] dark:text-[#BFEFD7]'
                        : 'bg-[#FBEAEF] text-[#6F1634] dark:bg-[#421324] dark:text-[#FAD6E2]'
                    }`}
                  >
                    {contactStatus.text}
                  </div>
                )}

                <form id="contact-form" onSubmit={handleContactSubmit} className="mt-5 space-y-4 scroll-mt-28">
                  <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden">
                    <label htmlFor="contact-website">Website</label>
                    <input id="contact-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={contactForm.name}
                        onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                        placeholder="Tunde Adebayo"
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                        Work Email
                      </label>
                      <input
                        type="email"
                        required
                        value={contactForm.email}
                        onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                        placeholder="tunde@company.ng"
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                      Company Name
                    </label>
                    <input
                      type="text"
                      required
                      value={contactForm.company}
                      onChange={(e) => setContactForm({ ...contactForm, company: e.target.value })}
                      placeholder="Vanguard Logistics Nigeria"
                      className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                      How can we help?
                    </label>
                    <textarea
                      required
                      rows={4}
                      value={contactForm.message}
                      onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                      placeholder="Share your team size, projects, or billing needs..."
                      className="w-full px-4 py-2.5 rounded-xl text-sm input-surface resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={contactBusy}
                    className="w-full py-3.5 px-6 rounded-full btn-burgundy text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <span>{contactBusy ? 'Submitting...' : 'Submit Inquiry'}</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* ==============================================================
          STRUCTURAHQ SIGNATURE BURGUNDY FOOTER
          ============================================================== */}
      <footer
        className="text-white overflow-hidden"
        style={{
          background: 'linear-gradient(90deg, #320816 0%, #4E0E23 48%, #6D1633 100%)',
        }}
      >
        <div className="max-w-[1260px] mx-auto px-5 sm:px-8">
          {/* Top Bar: White Wordmark + Outlined Pill Navigation */}
          <div className="pt-7 pb-6 border-b border-white/15 flex flex-wrap items-center justify-between gap-5">
            <button
              type="button"
              onClick={() => navigateAndScrollTop('home')}
              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-lg"
            >
              <StructuraWordmark tone="light" heightClass="h-7" />
            </button>

            <nav aria-label="Footer quick navigation" className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigateAndScrollTop('features')}
                className="px-4 py-1.5 rounded-full border border-white/25 hover:border-white/60 hover:bg-white/10 text-xs sm:text-[13px] font-medium text-white/90 transition-colors whitespace-nowrap"
              >
                Features
              </button>
              <button
                type="button"
                onClick={() => navigateAndScrollTop('pricing')}
                className="px-4 py-1.5 rounded-full border border-white/25 hover:border-white/60 hover:bg-white/10 text-xs sm:text-[13px] font-medium text-white/90 transition-colors whitespace-nowrap"
              >
                Pricing
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('about-section')}
                className="px-4 py-1.5 rounded-full border border-white/25 hover:border-white/60 hover:bg-white/10 text-xs sm:text-[13px] font-medium text-white/90 transition-colors whitespace-nowrap"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('faq-section')}
                className="px-4 py-1.5 rounded-full border border-white/25 hover:border-white/60 hover:bg-white/10 text-xs sm:text-[13px] font-medium text-white/90 transition-colors whitespace-nowrap"
              >
                FAQ
              </button>
              <button
                type="button"
                onClick={() => navigateAndScrollTop('contact')}
                className="px-4 py-1.5 rounded-full border border-white/25 hover:border-white/60 hover:bg-white/10 text-xs sm:text-[13px] font-medium text-white/90 transition-colors whitespace-nowrap"
              >
                Contact
              </button>
            </nav>
          </div>

          {/* Middle 4-Column Content Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1.55fr_1.15fr_0.65fr_0.75fr] gap-10 lg:gap-12 pt-14 pb-10">
            {/* Column 1: Statement + White Pill CTA */}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/75">
                ONE WORKSPACE. MORE CLARITY.
              </p>
              <h2 className="mt-4 font-display text-2xl sm:text-3xl lg:text-[2.15rem] font-bold tracking-tight leading-[1.14] text-white max-w-[14ch]">
                Get your business moving in one direction.
              </h2>
              <p className="mt-4 text-sm text-white/72 leading-relaxed max-w-[34ch]">
                StructuraHQ brings your tasks, projects, people, documents, workflows and business activities together in one organised workspace.
              </p>
              <button
                type="button"
                onClick={() => (session ? onEnterApp() : navigateAndScrollTop('signup'))}
                className="mt-7 inline-flex items-center justify-center px-6 py-2.5 rounded-full bg-white hover:bg-[#F7F1E8] text-[#2A0815] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shadow-sm"
              >
                Get Started
              </button>
            </div>

            {/* Column 2: Talk to our team */}
            <div>
              <p className="text-sm font-bold text-white">Talk to our team</p>
              <p className="mt-4 text-sm text-white/72 leading-relaxed max-w-[27ch]">
                Questions about StructuraHQ or choosing a plan? We&apos;re happy to help.
              </p>
              <a
                href="mailto:info@structurahq.com"
                className="mt-4 inline-block text-sm font-semibold text-white underline underline-offset-4 decoration-white/65 hover:decoration-white"
              >
                info@structurahq.com
              </a>
              <div>
                <button
                  type="button"
                  onClick={goToDemoForm}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-[#F7F1E8] transition-colors"
                >
                  <span>Book a demo</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Column 3: Product */}
            <div>
              <p className="text-sm font-bold text-white">Product</p>
              <ul className="mt-4 space-y-3 text-sm text-white/75">
                <li>
                  <button
                    type="button"
                    onClick={() => navigateAndScrollTop('features')}
                    className="hover:text-white transition-colors"
                  >
                    Features
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigateAndScrollTop('pricing')}
                    className="hover:text-white transition-colors"
                  >
                    Pricing
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigateToSection('faq-section')}
                    className="hover:text-white transition-colors"
                  >
                    FAQ
                  </button>
                </li>
              </ul>
            </div>

            {/* Column 4: Company */}
            <div>
              <p className="text-sm font-bold text-white">Company</p>
              <ul className="mt-4 space-y-3 text-sm text-white/75">
                <li>
                  <button
                    type="button"
                    onClick={() => navigateToSection('about-section')}
                    className="hover:text-white transition-colors"
                  >
                    About
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => navigateAndScrollTop('contact')}
                    className="hover:text-white transition-colors"
                  >
                    Contact
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={goToDemoForm}
                    className="hover:text-white transition-colors"
                  >
                    Book a Demo
                  </button>
                </li>
              </ul>
            </div>
          </div>

          {/* Massive Full-Width Display Wordmark */}
          <div className="pt-4 pb-2 select-none" aria-hidden="true">
            <p
              className="font-display font-bold tracking-[-0.045em] leading-[0.88] whitespace-nowrap"
              style={{ fontSize: 'clamp(3rem, 12.1vw, 10.5rem)' }}
            >
              <span className="text-white">Structura</span>
              <span className="text-white/50">HQ</span>
            </p>
          </div>

          {/* Bottom Bar: Copyright & Back to Top */}
          <div className="pt-4 pb-7 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-[13px] text-white/65">
            <p>© 2026 StructuraHQ. All rights reserved.</p>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1.5 text-white/70 hover:text-white transition-colors self-start sm:self-auto"
            >
              <span>Back to top</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </footer>
      <SupportWidget />
    </div>
  );
}
