import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CheckSquare,
  ChevronDown,
  Clock,
  CreditCard,
  LifeBuoy,
  ExternalLink,
  FolderKanban,
  FolderLock,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import avatarAdmin from '../../assets/images/avatar_admin_user_1795368211943.jpg';
import avatarClient from '../../assets/images/avatar_client_exec_1795368212225.jpg';
import avatarTeam from '../../assets/images/avatar_team_member_1795368211947.jpg';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { appPathForTab, appRouteFromPath, type AppArea } from '../../lib/routes';
import type { PlanFeatureKey, TaskItem } from '../../types/database';
import { PlanUpgradeGate } from '../ui/PlanUpgradeGate';
import { PWAInstallButton } from '../ui/PWAControls';
import {
  Modal,
  OptionPills,
  SlideOverDrawer,
  StructuraMark,
  StructuraWordmark,
  ThemeTogglePill,
} from '../ui/StructuraMark';
import { AdminSettingsModule } from './AdminSettingsModule';
import { AiTaskAssistantDrawer } from './AiTaskAssistantDrawer';
import { AnalyticsReportsModule } from './AnalyticsReportsModule';
import { AttendanceModule } from './AttendanceModule';
import { BillingModule } from './BillingModule';
import { ClientPortalOverview } from './ClientPortalModule';
import { ClientsModule } from './ClientsModule';
import { CalendarModule, ChatModule } from './CollaborationModule';
import { CrmPipelineModule } from './CrmPipelineModule';
import { OverviewModule } from './OverviewModule';
import { ProjectsModule, TasksModule } from './ProjectsTasksModule';
import { FilesModule, SopsModule } from './SopsFilesModule';
import { SuperAdminModule } from './SuperAdminModule';
import { SuperAdminEmailCenter } from './SuperAdminEmailCenter';
import { SuperAdminPayments } from './SuperAdminPayments';
import { SuperAdminSupport } from './SuperAdminSupport';
import { SupportModule } from './SupportModule';
import { NombaPaymentReturn } from './NombaCheckoutModal';
import { CurrencySwitcher } from '../../context/CurrencyContext';

interface NavItem {
  id: string;
  label: string;
  group: 'core' | 'operations' | 'system';
  icon: React.ComponentType<{ className?: string }>;
  internalOnly?: boolean;
  requiredFeature?: PlanFeatureKey;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Dashboard', group: 'core', icon: LayoutDashboard },
  { id: 'tasks', label: 'Tasks', group: 'core', icon: CheckSquare },
  { id: 'projects', label: 'Projects', group: 'core', icon: FolderKanban },
  { id: 'calendar', label: 'Calendar', group: 'core', icon: Calendar },
  { id: 'attendance', label: 'Attendance', group: 'core', icon: Clock, internalOnly: true },
  { id: 'chat', label: 'Messages', group: 'core', icon: MessageSquare },
  {
    id: 'crm',
    label: 'Pipeline',
    group: 'operations',
    icon: TrendingUp,
    internalOnly: true,
    requiredFeature: 'crmPipeline',
  },
  { id: 'clients', label: 'Clients', group: 'operations', icon: Users, internalOnly: true },
  { id: 'sops', label: 'SOPs', group: 'operations', icon: BookOpen },
  { id: 'files', label: 'Files', group: 'operations', icon: FolderLock },
  { id: 'billing', label: 'Invoices & Billing', group: 'operations', icon: CreditCard },
  {
    id: 'analytics',
    label: 'Analytics',
    group: 'operations',
    icon: BarChart3,
    internalOnly: true,
    requiredFeature: 'analytics',
  },
  { id: 'support', label: 'Support', group: 'system', icon: LifeBuoy, internalOnly: true },
  { id: 'admin', label: 'Settings', group: 'system', icon: Settings, internalOnly: true },
];

type SaTabId = 'sa_overview' | 'sa_companies' | 'sa_plans' | 'sa_payments' | 'sa_support' | 'sa_inquiries' | 'sa_emails';

const SUPERADMIN_NAV: {
  id: SaTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'sa_overview', label: 'Overview', icon: ShieldCheck },
  { id: 'sa_companies', label: 'Companies', icon: Building2 },
  { id: 'sa_plans', label: 'Plans', icon: Layers },
  { id: 'sa_payments', label: 'Payments', icon: CreditCard },
  { id: 'sa_support', label: 'Support', icon: LifeBuoy },
  { id: 'sa_inquiries', label: 'Inquiries', icon: Mail },
  { id: 'sa_emails', label: 'Email Center', icon: Send },
];

const COMPACT_SIDEBAR_TABS = new Set(['tasks', 'projects', 'crm', 'calendar', 'chat', 'analytics']);

const NAV_GROUPS: { key: NavItem['group']; label: string }[] = [
  { key: 'core', label: 'Workspace' },
  { key: 'operations', label: 'Operations' },
  { key: 'system', label: 'System' },
];

export function AppShell({ onExitToPublic }: { onExitToPublic: () => void }) {
  const {
    session,
    notifications,
    unreadCount,
    hasFeature,
    logout,
    switchWorkspace,
    createWorkspace,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAuth();

  const isSuperAdmin = Boolean(session?.isSuperAdmin);
  const [shellMode, setShellMode] = useState<'superadmin' | 'workspace'>(
    isSuperAdmin ? 'superadmin' : 'workspace'
  );
  const [supportUnread, setSupportUnread] = useState(0);
  useEffect(() => {
    if (!isSuperAdmin) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      apiRequest<{ counts: { unread: number } }>('/api/superadmin/support')
        .then((r) => setSupportUnread(r.counts.unread))
        .catch(() => {});
    };
    check();
    const id = window.setInterval(check, 30000);
    return () => window.clearInterval(id);
  }, [isSuperAdmin]);
  const [saTab, setSaTab] = useState<
    SaTabId
  >(() => {
    const tab = appRouteFromPath(window.location.pathname)?.tab;
    return SUPERADMIN_NAV.find((item) => item.id === tab)?.id ?? 'sa_overview';
  });
  const [activeTab, setActiveTab] = useState(() => {
    const route = appRouteFromPath(window.location.pathname);
    if (route && route.area !== 'superadmin') return route.tab;
    const param = new URLSearchParams(window.location.search).get('tab');
    return param && NAV_ITEMS.some((i) => i.id === param) ? param : 'overview';
  });
  // null = automatic (icon rail on wide working pages); true/false = user override for this page
  const [sidebarOverride, setSidebarCollapsed] = useState<boolean | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);

  // New accounts start on UTC: save this device's real time zone once.
  useEffect(() => {
    if (!session) return;
    const tz = session.user.timezone;
    if (tz && tz !== 'UTC') return;
    let local = '';
    try {
      local = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return;
    }
    if (!local || local === 'UTC') return;
    session.user.timezone = local;
    void apiRequest(
      '/api/auth/profile',
      { method: 'PATCH', body: JSON.stringify({ timezone: local }) },
      session.activeWorkspace.id
    ).catch(() => undefined);
  }, [session?.user.id]);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    { type: string; id: string; title: string; subtitle: string; route: string }[]
  >([]);

  // Global AI Task Performer & upgrade modal state
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiUpgradeModalOpen, setAiUpgradeModalOpen] = useState(false);
  const [aiTargetTask, setAiTargetTask] = useState<TaskItem | null>(null);
  const [workspaceTasks, setWorkspaceTasks] = useState<TaskItem[]>([]);
  const [workspaceRefreshTick, setWorkspaceRefreshTick] = useState(0);

  const [showNewWs, setShowNewWs] = useState(false);
  const [newWsForm, setNewWsForm] = useState({ name: '', industry: '', website: '' });

  useEffect(() => {
    const route = appRouteFromPath(window.location.pathname);
    if (session?.isSuperAdmin) {
      setShellMode('superadmin');
      const tab = SUPERADMIN_NAV.find((item) => item.id === route?.tab)?.id;
      if (route?.area === 'superadmin' && tab) {
        setSaTab(tab);
      } else {
        setSaTab('sa_overview');
        window.history.replaceState(null, '', appPathForTab('superadmin', 'sa_overview'));
      }
      return;
    }

    setShellMode('workspace');
    const area = session?.activeMembership.roleKey === 'client' ? 'portal' : 'workspace';
    const routeTab =
      route &&
      NAV_ITEMS.find(
        (item) =>
          item.id === route.tab &&
          !(session?.activeMembership.roleKey === 'client' && item.internalOnly)
      );
    if (route && route.area === area && routeTab) {
      setActiveTab(route.tab);
    } else {
      const tab =
        route && route.area !== 'superadmin' && routeTab
          ? route.tab
          : 'overview';
      setActiveTab(tab);
      window.history.replaceState(null, '', appPathForTab(area, tab));
    }
  }, [session?.activeMembership.roleKey, session?.user.id, session?.isSuperAdmin]);

  useEffect(() => {
    const syncAppRoute = () => {
      const route = appRouteFromPath(window.location.pathname);
      if (!route) return;
      if (route.area === 'superadmin') {
        const tab = SUPERADMIN_NAV.find((item) => item.id === route.tab)?.id;
        if (tab) {
          setShellMode('superadmin');
          setSaTab(tab);
        }
        return;
      }
      setShellMode('workspace');
      setActiveTab(route.tab);
    };
    window.addEventListener('popstate', syncAppRoute);
    return () => window.removeEventListener('popstate', syncAppRoute);
  }, []);

  useEffect(() => {
    if (!session || shellMode !== 'workspace') return;
    apiRequest<{ tasks: TaskItem[] }>('/api/tasks', {}, session.activeWorkspace.id)
      .then((d) => setWorkspaceTasks(d.tasks))
      .catch(() => setWorkspaceTasks([]));
  }, [session?.activeWorkspace.id, shellMode, workspaceRefreshTick]);

  const sidebarCollapsed =
    sidebarOverride ?? (shellMode === 'workspace' && COMPACT_SIDEBAR_TABS.has(activeTab));
  useEffect(() => {
    setSidebarCollapsed(null);
  }, [activeTab, saTab, shellMode]);

  const isClient = session?.activeMembership.roleKey === 'client';
  const visibleNav = NAV_ITEMS.filter((item) => !(isClient && item.internalOnly));
  const navigateToTab = (tab: string, area: AppArea = isClient ? 'portal' : 'workspace') => {
    setActiveTab(tab);
    const path = appPathForTab(area, tab);
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
  };
  const navigateToSuperadminTab = (
    tab: SaTabId
  ) => {
    setSaTab(tab);
    setShellMode('superadmin');
    const path = appPathForTab('superadmin', tab);
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!showSearch || !session) return;
    const timer = setTimeout(() => {
      if (!searchQuery.trim()) {
        setSearchResults([]);
        return;
      }
      apiRequest<{
        results: { type: string; id: string; title: string; subtitle: string; route: string }[];
      }>(`/api/search?q=${encodeURIComponent(searchQuery)}`, {}, session.activeWorkspace.id)
        .then((d) => setSearchResults(d.results))
        .catch(() => setSearchResults([]));
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery, showSearch, session]);

  if (!session) return null;

  const customLogo =
    shellMode === 'workspace' && hasFeature('customBranding')
      ? session.activeWorkspace.logoUrl
      : undefined;

  const openAiAssistant = (task?: TaskItem | null) => {
    if (!hasFeature('aiAssistant')) {
      setAiTargetTask(task ?? null);
      setAiUpgradeModalOpen(true);
      return;
    }
    setAiTargetTask(task ?? null);
    setAiDrawerOpen(true);
  };

  const handleInspectWorkspace = async (workspaceId: string) => {
    await switchWorkspace(workspaceId);
    setShellMode('workspace');
    navigateToTab('overview', 'workspace');
  };

  const handleCreateWs = async (e: React.FormEvent) => {
    e.preventDefault();
    await createWorkspace(newWsForm);
    setShowNewWs(false);
    setNewWsForm({ name: '', industry: '', website: '' });
    setShellMode('workspace');
    navigateToTab('overview', 'workspace');
  };

  const handleLogout = async () => {
    await logout();
    onExitToPublic();
  };

  const activeNavLabel =
    shellMode === 'superadmin'
      ? SUPERADMIN_NAV.find((n) => n.id === saTab)?.label || 'Platform Overview'
      : visibleNav.find((n) => n.id === activeTab)?.label || 'Dashboard';

  const desktopOffsetClass = sidebarCollapsed ? 'lg:pl-[80px]' : 'lg:pl-[260px]';
  const desktopWidthClass = sidebarCollapsed ? 'lg:w-[80px]' : 'lg:w-[260px]';

  const renderBrandHeader = (compact: boolean) => {
    if (customLogo) {
      return (
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={customLogo}
            alt={session.activeWorkspace.name}
            className="w-8 h-8 rounded-xl object-contain bg-white border border-[#E8E8EE] p-0.5 shrink-0"
          />
          {!compact && (
            <span className="font-display text-sm font-bold sidebar-ink truncate">
              {session.activeWorkspace.name}
            </span>
          )}
        </div>
      );
    }
    return compact ? (
      <StructuraMark className="w-7 h-7" tone="auto" />
    ) : (
      <StructuraWordmark tone="auto" heightClass="h-5" />
    );
  };

  return (
    <div className="min-h-screen flex overflow-x-hidden workspace-surface bg-[#F5F6F8] dark:bg-[#15070C] text-[#2E0B18] dark:text-[#F8EFF2]">
      {/* Persistent Desktop Sidebar */}
      <aside
        className={`hidden lg:flex ${desktopWidthClass} lg:flex-col lg:fixed lg:inset-y-0 sidebar-surface border-r border-[#E8E8EE] dark:border-[#3A1826] transition-[width] duration-200 z-30`}
      >
        {/* Brand Header */}
        <div
          className={`h-16 flex items-center border-b border-[#E8E8EE] dark:border-[#3A1826] shrink-0 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-5'
          }`}
        >
          <button
            type="button"
            onClick={onExitToPublic}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8F2246] rounded-xl py-1 flex items-center gap-2 min-w-0"
            title="Return to StructuraHQ home"
          >
            {renderBrandHeader(sidebarCollapsed)}
          </button>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="p-1.5 rounded-lg sidebar-muted hover:bg-[#F4F4F7] dark:hover:bg-white/5 transition-colors shrink-0"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Workspace Switcher Block */}
        <div
          className={`border-b border-[#E8E8EE] dark:border-[#3A1826] shrink-0 ${
            sidebarCollapsed ? 'p-3' : 'px-4 py-3.5'
          }`}
        >
          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="w-10 h-10 rounded-xl nav-pill-active flex items-center justify-center"
                title="Expand sidebar"
              >
                {shellMode === 'superadmin' ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : (
                  <Building2 className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="p-1.5 rounded-lg sidebar-muted hover:text-[#1F0A12] dark:hover:text-white transition-colors"
                aria-label="Expand sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          ) : shellMode === 'superadmin' ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl nav-pill-active flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-display text-sm font-semibold sidebar-ink truncate">
                    StructuraHQ
                  </p>
                  <p className="text-xs sidebar-muted">SuperAdmin</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShellMode('workspace');
                  navigateToTab('overview', 'workspace');
                }}
                className="w-full py-2 px-3 text-xs font-semibold bg-[#FFFFFF] hover:bg-[#F5F5F8] dark:bg-[#2D121D] dark:hover:bg-[#351623] text-[#2E0B18] dark:text-[#F8EFF2] border border-[#E8E8EE] dark:border-[#441D2D] rounded-xl transition-colors text-center"
              >
                Inspect Workspace →
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="w-9 h-9 rounded-xl bg-[#FFFFFF] dark:bg-[#2B101B] border border-[#E8E8EE] dark:border-[#441D2D] text-[#6F1634] dark:text-[#E6C5A3] flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <div className="relative flex-1 min-w-0">
                    <select
                      aria-label="Active workspace"
                      value={session.activeWorkspace.id}
                      onChange={(e) => {
                        void switchWorkspace(e.target.value);
                        navigateToTab('overview');
                      }}
                      className="w-full pr-5 text-sm font-display font-semibold sidebar-ink bg-transparent appearance-none truncate focus:outline-none cursor-pointer"
                    >
                      {session.workspaces.map((ws) => (
                        <option key={ws.id} value={ws.id} className="text-[#2E0B18] bg-[#FFFFFF]">
                          {ws.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 sidebar-muted absolute right-0 top-1 pointer-events-none" />
                    <p className="text-[11px] sidebar-muted truncate">
                      {session.activePlan?.name || 'Standard'} Plan
                    </p>
                  </div>
                </div>
                {!isClient && (
                  <button
                    type="button"
                    onClick={() => setShowNewWs(true)}
                    className="p-1.5 rounded-xl bg-[#FFFFFF] dark:bg-[#2D121D] border border-[#E8E8EE] dark:border-[#441D2D] hover:border-[#8F2246] text-[#2E0B18] dark:text-[#F8EFF2] shrink-0 transition-colors"
                    title="Create new workspace"
                    aria-label="Create new workspace"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => navigateToSuperadminTab('sa_overview')}
                  className="w-full py-1.5 px-2.5 text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] bg-[#F8EBEE] hover:bg-[#EEDAE0] dark:bg-[#351422] dark:hover:bg-[#441A2C] rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>SuperAdmin Console</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Grouped Navigation — Clean Normal Icons & Burgundy Gradient Active Tab */}
        <nav
          aria-label="Primary workspace navigation"
          className="flex-1 px-3 py-4 overflow-y-auto space-y-5 no-scrollbar"
        >
          {/* AI Task Performer Shortcut */}
          {shellMode === 'workspace' && (
            <button
              type="button"
              onClick={() => openAiAssistant(null)}
              className={`w-full rounded-xl transition-all flex items-center ${
                sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between gap-2.5 px-3 py-2.5'
              } section-lavender hover:shadow-sm text-left`}
              title="AI Task Performer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#EAE2FB] dark:bg-[#2C1D4A] text-[#6D28D9] dark:text-[#D7C4FA] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                {!sidebarCollapsed && (
                  <span className="text-xs font-semibold text-[#3C1F78] dark:text-[#E2D6FD] truncate">
                    AI Task Performer
                  </span>
                )}
              </span>
              {!sidebarCollapsed && !hasFeature('aiAssistant') && (
                <Lock className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#D7C4FA] shrink-0" />
              )}
            </button>
          )}

          {shellMode === 'superadmin' ? (
            <div>
              {!sidebarCollapsed && (
                <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider sidebar-muted">
                  Platform
                </p>
              )}
              <div className="space-y-1">
                {SUPERADMIN_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = saTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => navigateToSuperadminTab(item.id)}
                      title={item.label}
                      className={`flex items-center ${
                        sidebarCollapsed
                          ? 'w-11 h-11 mx-auto justify-center rounded-full'
                          : 'w-full gap-3 px-3.5 py-2.5 rounded-xl'
                      } text-sm font-medium transition-all whitespace-nowrap ${
                        active
                          ? 'nav-pill-active'
                          : 'sidebar-link'
                      }`}
                    >
                      <span className="relative shrink-0">
                        <Icon className="w-[18px] h-[18px]" />
                        {item.id === 'sa_support' && supportUnread > 0 && sidebarCollapsed && (
                          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#E0446A]" />
                        )}
                      </span>
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      {!sidebarCollapsed && item.id === 'sa_support' && supportUnread > 0 && (
                        <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-[#E0446A] text-white text-[11px] font-bold inline-flex items-center justify-center">
                          {supportUnread}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              {NAV_GROUPS.map((grp) => {
                const items = visibleNav.filter((item) => item.group === grp.key);
                if (items.length === 0) return null;
                return (
                  <div key={grp.key}>
                    {!sidebarCollapsed && (
                      <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider sidebar-muted">
                        {grp.label}
                      </p>
                    )}
                    <div className="space-y-1">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const active = activeTab === item.id;
                        const locked = Boolean(item.requiredFeature && !hasFeature(item.requiredFeature));
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-current={active ? 'page' : undefined}
                            onClick={() => navigateToTab(item.id)}
                            title={item.label}
                            className={`flex items-center ${
                              sidebarCollapsed
                                ? 'w-11 h-11 mx-auto justify-center rounded-full'
                                : 'w-full justify-between gap-2 px-3.5 py-2.5 rounded-xl'
                            } text-sm font-medium transition-all whitespace-nowrap ${
                              active
                                ? 'nav-pill-active'
                                : 'sidebar-link'
                            }`}
                          >
                            <span className="inline-flex items-center gap-3 min-w-0">
                              <Icon className="w-[18px] h-[18px] shrink-0" />
                              {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                            </span>
                            {!sidebarCollapsed && locked && (
                              <Lock
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  active ? 'sidebar-muted' : 'sidebar-muted'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Install PWA Sidebar Card */}
              {!sidebarCollapsed && <PWAInstallButton variant="sidebar" />}

              {/* Compact Team Online Pill */}
              {!sidebarCollapsed && (
                <div className="mx-0.5 p-3.5 rounded-2xl section-sage space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#1D6B44] dark:text-[#9BE2BC]">
                      Team online
                    </span>
                    <span className="text-[11px] font-semibold text-[#1D6B44] dark:text-[#9BE2BC] tabular-nums">
                      5/6
                    </span>
                  </div>
                  <div className="flex items-center -space-x-2">
                    <img
                      src={avatarAdmin}
                      alt="Team lead"
                      className="w-7 h-7 rounded-full object-cover ring-2 ring-[#EEF8F2] dark:ring-[#13251C]"
                    />
                    <img
                      src={avatarTeam}
                      alt="Operations manager"
                      className="w-7 h-7 rounded-full object-cover ring-2 ring-[#EEF8F2] dark:ring-[#13251C]"
                    />
                    <img
                      src={avatarClient}
                      alt="Client advisor"
                      className="w-7 h-7 rounded-full object-cover ring-2 ring-[#EEF8F2] dark:ring-[#13251C]"
                    />
                    <span className="w-7 h-7 rounded-full bg-[#DCF3E6] dark:bg-[#1E4431] text-[#1D6B44] dark:text-[#9BE2BC] text-[11px] font-bold flex items-center justify-center ring-2 ring-[#EEF8F2] dark:ring-[#13251C]">
                      +2
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </nav>

        {/* User Footer */}
        <div
          className={`p-3.5 border-t border-[#E8E8EE] dark:border-[#3A1826] flex items-center ${
            sidebarCollapsed ? 'flex-col gap-2' : 'justify-between gap-2'
          } shrink-0`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={session.user.avatarUrl}
              alt={session.user.fullName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-[#E8E8EE] dark:border-[#441D2D] shrink-0"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="text-sm font-semibold sidebar-ink truncate">
                  {session.user.fullName}
                </p>
                <p className="text-xs sidebar-muted truncate">
                  {session.user.jobTitle || session.activeMembership.roleKey}
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="p-2 sidebar-muted hover:bg-[#F4F4F7] dark:hover:bg-white/5 rounded-xl transition-colors"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Workspace Viewport */}
      <div className={`flex-1 ${desktopOffsetClass} flex flex-col min-w-0 transition-[padding] duration-200`}>
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-20 pt-safe header-surface backdrop-blur-md border-b border-[#E8E8EE] dark:border-[#3A1826]">
          <div className="h-14 sm:h-16 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
            {/* Left: Mobile Brand / Desktop Breadcrumb */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden flex items-center gap-2 min-w-0"
                aria-label="Open workspace menu"
              >
                {customLogo ? (
                  <img
                    src={customLogo}
                    alt={session.activeWorkspace.name}
                    className="w-8 h-8 rounded-xl object-contain bg-white border border-[#E8E8EE] p-0.5 shrink-0"
                  />
                ) : (
                  <StructuraMark className="w-7 h-7" tone="auto" />
                )}
                <div className="text-left min-w-0">
                  <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] leading-tight truncate max-w-[130px] sm:max-w-[180px]">
                    {activeNavLabel}
                  </p>
                  <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE] truncate max-w-[130px] sm:max-w-[180px]">
                    {shellMode === 'superadmin' ? 'SuperAdmin' : session.activeWorkspace.name}
                  </p>
                </div>
              </button>

              <div className="hidden lg:flex items-center gap-2 text-sm text-[#70555E] dark:text-[#C2A4AE] min-w-0">
                <span className="truncate max-w-[180px]">
                  {shellMode === 'superadmin' ? 'SuperAdmin' : session.activeWorkspace.name}
                </span>
                <span aria-hidden="true" className="text-[#CBBBA9] dark:text-[#663A4B]">
                  /
                </span>
                <span className="font-display font-semibold text-[#2E0B18] dark:text-[#F8EFF2] whitespace-nowrap">
                  {activeNavLabel}
                </span>
              </div>
            </div>

            {/* Center Search */}
            <button
              type="button"
              onClick={() => setShowSearch(true)}
              className="hidden md:flex flex-1 min-w-0 max-w-sm px-4 py-2 text-sm text-[#70555E] dark:text-[#C2A4AE] bg-[#FFFFFF] dark:bg-[#230D16] hover:bg-[#FAF4ED] dark:hover:bg-[#2E131E] border border-[#E8E8EE] dark:border-[#441D2D] rounded-full items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-4 h-4 text-[#8F747D] dark:text-[#A68691] shrink-0" />
                <span className="truncate">Search workspace...</span>
              </span>
              <span className="text-[11px] font-medium text-[#70555E] dark:text-[#C2A4AE] bg-[#F0F0F4] dark:bg-[#351623] px-2 py-0.5 rounded-md border border-[#E8E8EE] dark:border-[#4B2031] shrink-0">
                ⌘K
              </span>
            </button>

            {/* Right Utility Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSearch(true)}
                className="md:hidden w-9 h-9 rounded-full border border-[#E8E8EE] dark:border-[#441D2D] bg-[#FFFFFF] dark:bg-[#230D16] flex items-center justify-center text-[#2E0B18] dark:text-[#F8EFF2]"
                aria-label="Search workspace"
              >
                <Search className="w-4 h-4" />
              </button>

              {shellMode === 'workspace' && (
                <button
                  type="button"
                  onClick={() => openAiAssistant(null)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold btn-burgundy whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Perform</span>
                </button>
              )}

              <PWAInstallButton variant="pill" className="hidden sm:inline-flex" />

              {isSuperAdmin && shellMode === 'workspace' && (
                <button
                  type="button"
                  onClick={() => navigateToSuperadminTab('sa_overview')}
                  className="hidden xl:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#2E0B18] text-white dark:bg-[#E8D5C3] dark:text-[#2A0815] hover:opacity-90 rounded-full whitespace-nowrap transition-opacity"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>SuperAdmin</span>
                </button>
              )}

              <CurrencySwitcher compact className="hidden md:inline-flex" />

              <ThemeTogglePill />

              <button
                type="button"
                onClick={onExitToPublic}
                className="hidden 2xl:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#4D2231] dark:text-[#E7D5DB] border border-[#E8E8EE] dark:border-[#441D2D] bg-[#FFFFFF] dark:bg-[#230D16] hover:bg-[#F0F0F4] dark:hover:bg-[#321420] rounded-full transition-colors whitespace-nowrap"
              >
                <span>Site</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifs((v) => !v)}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-[#E8E8EE] dark:border-[#441D2D] bg-[#FFFFFF] dark:bg-[#230D16] hover:bg-[#F0F0F4] dark:hover:bg-[#321420] flex items-center justify-center text-[#2E0B18] dark:text-[#F8EFF2] relative transition-colors"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 px-1.5 min-w-[18px] h-[18px] rounded-full bg-[#A5264F] text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {showNotifs && (
                  <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-xs sm:w-80 bento-card shadow-xl z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#E8E8EE] dark:border-[#3E1A28] flex items-center justify-between bg-[#F5F5F8] dark:bg-[#280F19]">
                      <span className="font-display text-sm font-semibold">Notifications</span>
                      <button
                        type="button"
                        onClick={() => void markAllNotificationsRead()}
                        className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] hover:underline"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826] max-h-72 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-sm text-[#70555E] dark:text-[#C2A4AE]">No notifications.</p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              void markNotificationRead(n.id);
                              if (shellMode !== 'workspace') return;
                              const cat = n.category || '';
                              let tab = '';
                              if (cat.startsWith('chat:')) {
                                sessionStorage.setItem('structura_open_chat', cat.slice(5));
                                window.dispatchEvent(new Event('structura:open-chat'));
                                tab = 'chat';
                              } else if (cat === 'task') tab = 'tasks';
                              else if (cat === 'project') tab = 'projects';
                              else if (cat === 'support') tab = 'support';
                              if (tab) {
                                setShowNotifs(false);
                                navigateToTab(tab);
                              }
                            }}
                            className={`w-full text-left p-3.5 hover:bg-[#F5F5F8] dark:hover:bg-[#321420] transition-colors ${
                              n.isRead ? 'opacity-65' : 'bg-[#FDF0F3]/80 dark:bg-[#321320]'
                            }`}
                          >
                            <p className="text-sm font-semibold">{n.title}</p>
                            <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-0.5">{n.body}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (shellMode === 'workspace' && !isClient) navigateToTab('admin');
                }}
                className="hidden sm:flex items-center gap-2 pl-1.5 pr-3.5 py-1 rounded-full border border-[#E8E8EE] dark:border-[#441D2D] bg-[#FFFFFF] dark:bg-[#230D16] hover:bg-[#F0F0F4] dark:hover:bg-[#321420] transition-colors"
              >
                <img
                  src={session.user.avatarUrl}
                  alt={session.user.fullName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover"
                />
                <span className="text-sm font-medium whitespace-nowrap">
                  {session.user.fullName.split(' ')[0]}
                </span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 px-3.5 pt-4 pb-28 sm:px-6 sm:pt-6 lg:px-8 lg:py-7 max-w-[1520px] w-full mx-auto min-w-0">
          {shellMode === 'superadmin' ? (
            saTab === 'sa_emails' ? (
              <SuperAdminEmailCenter />
            ) : saTab === 'sa_payments' ? (
              <SuperAdminPayments />
            ) : saTab === 'sa_support' ? (
              <SuperAdminSupport />
            ) : (
              <SuperAdminModule
                activeSection={saTab}
                onInspectWorkspace={handleInspectWorkspace}
              />
            )
          ) : (
            <>
              {activeTab === 'overview' &&
                (isClient ? (
                  <ClientPortalOverview onNavigateTab={setActiveTab} />
                ) : (
                  <OverviewModule
                    key={`ov-${workspaceRefreshTick}`}
                    onNavigateTab={setActiveTab}
                    onPerformTaskWithAi={openAiAssistant}
                  />
                ))}
              {activeTab === 'crm' &&
                !isClient &&
                (hasFeature('crmPipeline') ? (
                  <CrmPipelineModule />
                ) : (
                  <PlanUpgradeGate
                    featureTitle="CRM Deal Pipeline"
                    featureSummary="Track leads, stage values, and win forecasts across your team."
                    requiredPlanName="Growth"
                    highlights={[
                      'Visual multi-stage deal pipeline',
                      'Instant lead-to-client conversion',
                      'Expected revenue tracking in your currency',
                      'Full AI & Analytics access included',
                    ]}
                  />
                ))}
              {activeTab === 'clients' && !isClient && <ClientsModule />}
              {activeTab === 'projects' && <ProjectsModule />}
              {activeTab === 'tasks' && (
                <TasksModule
                  key={`tsk-${workspaceRefreshTick}`}
                  onPerformTaskWithAi={openAiAssistant}
                />
              )}
              {activeTab === 'sops' && <SopsModule key={`sop-${workspaceRefreshTick}`} />}
              {activeTab === 'files' && <FilesModule />}
              {activeTab === 'chat' && <ChatModule />}
              {activeTab === 'calendar' && <CalendarModule />}
              {activeTab === 'attendance' && !isClient && <AttendanceModule />}
              {activeTab === 'support' && !isClient && <SupportModule />}
              {activeTab === 'billing' && <BillingModule />}
              {activeTab === 'analytics' &&
                !isClient &&
                (hasFeature('analytics') ? (
                  <AnalyticsReportsModule />
                ) : (
                  <PlanUpgradeGate
                    featureTitle="Executive Analytics & Exports"
                    featureSummary="Unlock revenue charts, delivery health metrics, and CSV reports."
                    requiredPlanName="Growth"
                    highlights={[
                      'Revenue & invoicing performance',
                      'Task completion velocity',
                      'CSV export for leadership',
                      'Custom brand color & logo included',
                    ]}
                  />
                ))}
              {activeTab === 'admin' && !isClient && <AdminSettingsModule />}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Dock — Clean Normal Icons */}
      <nav
        aria-label="Mobile app navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 mobile-app-dock border-t border-[#E8E8EE]/90 dark:border-[#3E1A28] pb-safe px-2 pt-1.5"
      >
        {shellMode === 'superadmin' ? (
          <div className="grid grid-cols-5 items-center max-w-lg mx-auto">
            {SUPERADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = saTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToSuperadminTab(item.id)}
                  className="flex flex-col items-center justify-center gap-1 py-1.5 min-h-[50px]"
                >
                  <span
                    className={`w-9 h-7 rounded-full flex items-center justify-center transition-all ${
                      active ? 'nav-pill-active' : 'text-[#70555E] dark:text-[#C2A4AE]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span
                    className={`text-[11px] font-semibold truncate ${
                      active
                        ? 'text-[#6F1634] dark:text-[#F4C2D1]'
                        : 'text-[#70555E] dark:text-[#C2A4AE]'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="flex flex-col items-center justify-center gap-1 py-1.5 min-h-[50px]"
            >
              <span className="w-9 h-7 rounded-full flex items-center justify-center text-[#70555E] dark:text-[#C2A4AE]">
                <Menu className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-semibold text-[#70555E] dark:text-[#C2A4AE]">
                Menu
              </span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-5 items-center max-w-lg mx-auto">
            {[
              { id: 'overview', label: 'Home', icon: LayoutDashboard },
              { id: 'tasks', label: 'Tasks', icon: CheckSquare },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToTab(item.id)}
                  className="flex flex-col items-center justify-center gap-1 py-1.5 min-h-[52px]"
                >
                  <span
                    className={`w-9 h-7 rounded-full flex items-center justify-center transition-all ${
                      active ? 'nav-pill-active' : 'text-[#70555E] dark:text-[#C2A4AE]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      active
                        ? 'text-[#6F1634] dark:text-[#F4C2D1]'
                        : 'text-[#70555E] dark:text-[#C2A4AE]'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => openAiAssistant(null)}
              className="flex flex-col items-center justify-center gap-1 py-1.5 min-h-[52px]"
              aria-label="Open AI Task Performer"
            >
              <span className="w-10 h-8 rounded-full btn-burgundy flex items-center justify-center shadow-md">
                <Sparkles className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-semibold text-[#6F1634] dark:text-[#F4C2D1]">
                AI Task
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateToTab('calendar')}
              className="flex flex-col items-center justify-center gap-1 py-1.5 min-h-[52px]"
            >
              <span
                className={`w-9 h-7 rounded-full flex items-center justify-center transition-all ${
                  activeTab === 'calendar' ? 'nav-pill-active' : 'text-[#70555E] dark:text-[#C2A4AE]'
                }`}
              >
                <Calendar className="w-4 h-4" />
              </span>
              <span
                className={`text-[11px] font-semibold ${
                  activeTab === 'calendar'
                    ? 'text-[#6F1634] dark:text-[#F4C2D1]'
                    : 'text-[#70555E] dark:text-[#C2A4AE]'
                }`}
              >
                Calendar
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="flex flex-col items-center justify-center gap-1 py-1.5 min-h-[52px]"
            >
              <span
                className={`w-9 h-7 rounded-full flex items-center justify-center ${
                  mobileNavOpen ? 'nav-pill-active' : 'text-[#70555E] dark:text-[#C2A4AE]'
                }`}
              >
                <Menu className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-semibold text-[#70555E] dark:text-[#C2A4AE]">
                More
              </span>
            </button>
          </div>
        )}
      </nav>

      {/* Mobile Full App Menu Sheet */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1F050E]/55 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative w-80 max-w-[88vw] sidebar-surface h-full flex flex-col border-r border-[#E8E8EE] dark:border-[#3A1826] z-10 pt-safe">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#E8E8EE] dark:border-[#3A1826]">
              <div className="min-w-0">{renderBrandHeader(false)}</div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-2 sidebar-muted hover:text-[#1F0A12] dark:hover:text-white rounded-xl"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {shellMode === 'workspace' && (
              <div className="px-4 py-3 border-b border-[#E8E8EE] dark:border-[#3A1826] space-y-2.5">
                <select
                  aria-label="Active workspace mobile"
                  value={session.activeWorkspace.id}
                  onChange={(e) => {
                    void switchWorkspace(e.target.value);
                    navigateToTab('overview');
                    setMobileNavOpen(false);
                  }}
                  className="w-full px-3 py-2.5 text-sm font-semibold input-surface rounded-xl"
                >
                  {session.workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}
                    </option>
                  ))}
                </select>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      navigateToSuperadminTab('sa_overview');
                      setMobileNavOpen(false);
                    }}
                    className="w-full py-2 text-xs font-semibold btn-burgundy rounded-xl"
                  >
                    ← SuperAdmin Console
                  </button>
                )}
              </div>
            )}

            <nav className="flex-1 p-3.5 space-y-4 overflow-y-auto no-scrollbar">
              <PWAInstallButton variant="sidebar" />

              {shellMode === 'superadmin'
                ? SUPERADMIN_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = saTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          navigateToSuperadminTab(item.id);
                          setMobileNavOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-xl ${
                          active
                            ? 'nav-pill-active'
                            : 'sidebar-link'
                        }`}
                      >
                        <Icon className="w-[18px] h-[18px]" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })
                : NAV_GROUPS.map((grp) => {
                    const items = visibleNav.filter((item) => item.group === grp.key);
                    if (items.length === 0) return null;
                    return (
                      <div key={grp.key}>
                        <p className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider sidebar-muted">
                          {grp.label}
                        </p>
                        <div className="space-y-1">
                          {items.map((item) => {
                            const Icon = item.icon;
                            const active = activeTab === item.id;
                            const locked = Boolean(
                              item.requiredFeature && !hasFeature(item.requiredFeature)
                            );
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  navigateToTab(item.id);
                                  setMobileNavOpen(false);
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium rounded-xl ${
                                  active
                                    ? 'nav-pill-active'
                                    : 'sidebar-link'
                                }`}
                              >
                                <span className="inline-flex items-center gap-3">
                                  <Icon className="w-[18px] h-[18px]" />
                                  <span>{item.label}</span>
                                </span>
                                {locked && <Lock className="w-3.5 h-3.5 opacity-75" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
            </nav>

            <div className="p-4 border-t border-[#E8E8EE] dark:border-[#3A1826] pb-safe flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onExitToPublic}
                className="flex-1 py-2.5 text-sm font-medium text-[#2E0B18] dark:text-[#F8EFF2] bg-[#FFFFFF] dark:bg-[#230D16] border border-[#E8E8EE] dark:border-[#441D2D] rounded-xl"
              >
                Public Site
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 py-2.5 text-sm font-semibold btn-burgundy rounded-xl"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global AI Task Performer Drawer */}
      <AiTaskAssistantDrawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        task={aiTargetTask}
        availableTasks={workspaceTasks}
        onTaskUpdated={() => setWorkspaceRefreshTick((n) => n + 1)}
      />

      <NombaPaymentReturn />

      {/* AI Upgrade Modal when on Standard plan */}
      <Modal
        open={aiUpgradeModalOpen}
        onClose={() => setAiUpgradeModalOpen(false)}
        title="Upgrade to Unlock AI"
        maxWidth="max-w-2xl"
      >
        <PlanUpgradeGate
          featureTitle="AI Task Performer"
          featureSummary="Let AI draft deliverables, checklists, client emails, and SOP playbooks directly inside your workspace."
          requiredPlanName="Growth"
          highlights={[
            'Perform tasks with live AI',
            'Auto-save outputs to tasks & SOPs',
            'CRM Pipeline & Analytics included',
            'Custom brand color & logo included',
          ]}
          onUpgraded={() => {
            setAiUpgradeModalOpen(false);
            setAiDrawerOpen(true);
          }}
        />
      </Modal>

      {/* Global Search Modal */}
      <Modal
        open={showSearch}
        onClose={() => setShowSearch(false)}
        title="Search Workspace"
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          <input
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search clients, projects, tasks, SOPs, files, invoices..."
            className="w-full px-4 py-3 text-sm input-surface rounded-xl"
          />
          <div className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826] max-h-72 overflow-y-auto">
            {searchQuery && searchResults.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#70555E] dark:text-[#C2A4AE]">
                No matching records found.
              </p>
            ) : (
              searchResults.map((r) => (
                <button
                  key={`${r.type}-${r.id}`}
                  type="button"
                  onClick={() => {
                    setShellMode('workspace');
                    navigateToTab(r.route);
                    setShowSearch(false);
                  }}
                  className="w-full text-left py-3 px-3 hover:bg-[#F5EDE4] dark:hover:bg-[#2E131E] flex items-center justify-between gap-3 rounded-xl"
                >
                  <div>
                    <p className="text-sm font-semibold">{r.title}</p>
                    <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">{r.subtitle}</p>
                  </div>
                  <span className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A]">
                    {r.type}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Create Workspace SlideOverDrawer */}
      <SlideOverDrawer
        open={showNewWs}
        onClose={() => setShowNewWs(false)}
        title="New Workspace"
        subtitle="Create an isolated company workspace"
        icon={Building2}
        tone="lavender"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewWs(false)}
              className="px-4 py-2 text-sm font-medium bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-ws-form"
              className="px-5 py-2 text-sm font-semibold btn-burgundy rounded-full"
            >
              Create
            </button>
          </div>
        }
      >
        <form id="new-ws-form" onSubmit={handleCreateWs} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Company Name</label>
            <input
              required
              value={newWsForm.name}
              onChange={(e) => setNewWsForm({ ...newWsForm, name: e.target.value })}
              placeholder="Apex Legal Advisory"
              className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Sector</label>
            <OptionPills
              columns={2}
              value={newWsForm.industry || 'Advisory & Consulting'}
              onChange={(v) => setNewWsForm({ ...newWsForm, industry: v })}
              items={[
                { value: 'Advisory & Consulting', label: 'Advisory', tone: 'lavender' },
                { value: 'Technology & Fintech', label: 'Tech / Fintech', tone: 'sage' },
                { value: 'Logistics & Maritime', label: 'Logistics', tone: 'sand' },
                { value: 'Healthcare & Ops', label: 'Healthcare', tone: 'rose' },
              ]}
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
