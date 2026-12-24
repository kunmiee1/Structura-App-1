import React, { useEffect, useState } from 'react';
import { GoogleConnectReminder } from './GoogleCalendarIntegration';
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Flame,
  FolderKanban,
  FolderLock,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Receipt,
  RotateCcw,
  Send,
  Sparkles,
  Wand2,
} from 'lucide-react';
import avatarAdmin from '../../assets/images/avatar_admin_user_1795368211943.jpg';
import avatarClient from '../../assets/images/avatar_client_exec_1795368212225.jpg';
import avatarTeam from '../../assets/images/avatar_team_member_1795368211947.jpg';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { useCurrency } from '../../context/CurrencyContext';
import type {
  CalendarEvent,
  ChatMessage,
  Client,
  Conversation,
  Invoice,
  Project,
  TaskItem,
} from '../../types/database';
import { formatDateRange } from './WorkFields';

interface AnalyticsOverview {
  totalClients: number;
  activeClients: number;
  onboardingClients: number;
  activeProjects: number;
  completedProjects: number;
  pendingTasks: number;
  overdueTasks: number;
  paidRevenue: number;
  outstandingRevenue: number;
  pipelineValue: number;
}

interface AiPriorityPlan {
  headline: string;
  executiveBrief: string;
  topPriorityTaskId: string;
  priorityOrder: {
    taskId: string;
    title: string;
    whyNow: string;
    recommendedAction: string;
  }[];
  quickWins: string[];
}

const PRIORITY_WEIGHT: Record<string, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const DATE_TILE_PALETTE = [
  'bg-[#FDF0F3] text-[#9E244D] dark:bg-[#351422] dark:text-[#F4B4C8]',
  'bg-[#EEF8F2] text-[#1D7A4E] dark:bg-[#132C20] dark:text-[#7CE0AD]',
  'bg-[#FEF4E8] text-[#B86117] dark:bg-[#2F1E10] dark:text-[#F5B97C]',
  'bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7]',
];

const PRIORITY_BADGE: Record<string, string> = {
  urgent: 'bg-[#FDE8EC] text-[#B42348] dark:bg-[#3E1624] dark:text-[#F8B4C6]',
  high: 'bg-[#FEF1E1] text-[#B85D19] dark:bg-[#382111] dark:text-[#F5BE84]',
  medium: 'bg-[#F2ECFC] text-[#663EB4] dark:bg-[#281942] dark:text-[#D0BAFA]',
  low: 'bg-[#E9F7EF] text-[#1C7A4C] dark:bg-[#132E20] dark:text-[#7EE0AF]',
};

function formatDateChip(iso: string): { day: string; mon: string } {
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return { day: '25', mon: 'NOV' };
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  return { day: parts[2], mon: months[monthIdx] || 'NOV' };
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'ST'
  );
}

export function OverviewModule({
  onNavigateTab,
  onPerformTaskWithAi,
}: {
  onNavigateTab: (tab: string) => void;
  onPerformTaskWithAi?: (task?: TaskItem | null) => void;
}) {
  const { formatMoney, formatIn, convert, currency: displayCurrency } = useCurrency();
  const money = (n: number, from = 'NGN') => formatMoney(n, from, { compact: true });
  const moneyFull = (n: number, from = 'NGN') => formatMoney(n, from);
  const { session, demoLogin } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [teamWorkload, setTeamWorkload] = useState<
    { userId: string; name: string; totalTasks: number; completedTasks: number }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chatDraft, setChatDraft] = useState('');

  const [prioritizing, setPrioritizing] = useState(false);
  const [priorityPlan, setPriorityPlan] = useState<AiPriorityPlan | null>(null);
  const [priorityError, setPriorityError] = useState<string | null>(null);

  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const loadAll = async (allowRecovery = true) => {
    if (!wsId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const results = await Promise.allSettled([
        apiRequest<{
          overview: AnalyticsOverview;
          teamWorkload?: { userId: string; name: string; totalTasks: number; completedTasks: number }[];
        }>('/api/analytics', {}, wsId),
        apiRequest<{ projects: Project[] }>('/api/projects', {}, wsId),
        apiRequest<{ tasks: TaskItem[] }>('/api/tasks', {}, wsId),
        apiRequest<{ clients: Client[] }>('/api/clients', {}, wsId),
        apiRequest<{ events: CalendarEvent[] }>('/api/calendar', {}, wsId),
        apiRequest<{ invoices: Invoice[] }>('/api/invoices', {}, wsId),
        apiRequest<{ conversations: Conversation[]; messages: ChatMessage[] }>('/api/chat', {}, wsId),
      ]);

      const [aRes, pRes, tRes, cRes, eRes, iRes, chRes] = results;

      if (aRes.status === 'rejected') {
        const msg = aRes.reason instanceof Error ? aRes.reason.message : 'Unable to load dashboard';
        if (allowRecovery && /auth|session|expired/i.test(msg)) {
          const email = session?.user.email;
          if (email === 'superadmin@structura.ng') {
            await demoLogin('superadmin');
            await loadAll(false);
            return;
          }
          if (email === 'amaka@zuriadvisory.ng' || email === 'tunde@zuriadvisory.ng') {
            await demoLogin(email === 'tunde@zuriadvisory.ng' ? 'member' : 'admin');
            await loadAll(false);
            return;
          }
        }
        throw new Error(msg);
      }

      setOverview(aRes.value.overview);
      setTeamWorkload(aRes.value.teamWorkload || []);
      setProjects(pRes.status === 'fulfilled' ? pRes.value.projects.filter((x) => !x.isArchived) : []);
      setTasks(tRes.status === 'fulfilled' ? tRes.value.tasks : []);
      setClients(cRes.status === 'fulfilled' ? cRes.value.clients : []);
      setEvents(eRes.status === 'fulfilled' ? eRes.value.events : []);
      setInvoices(iRes.status === 'fulfilled' ? iRes.value.invoices : []);
      if (chRes.status === 'fulfilled') {
        setConversations(chRes.value.conversations);
        setMessages(chRes.value.messages);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll(true);
  }, [wsId]);

  const handleToggleTaskDone = async (task: TaskItem) => {
    if (!wsId) return;
    const nextStatus = task.status === 'completed' ? 'todo' : 'completed';
    await apiRequest(
      `/api/tasks/${task.id}`,
      { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
      wsId
    );
    await loadAll(false);
  };

  const handlePrioritizeDay = async () => {
    if (!wsId) return;
    setPrioritizing(true);
    setPriorityError(null);
    try {
      const data = await apiRequest<{ plan: AiPriorityPlan }>(
        '/api/ai/prioritize-day',
        { method: 'POST' },
        wsId
      );
      setPriorityPlan(data.plan);
    } catch (err) {
      setPriorityError(err instanceof Error ? err.message : 'Upgrade plan to unlock AI prioritization.');
    } finally {
      setPrioritizing(false);
    }
  };

  const handleQuickChatSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId || !chatDraft.trim() || conversations.length === 0) return;
    await apiRequest(
      '/api/chat/messages',
      { method: 'POST', body: JSON.stringify({ conversationId: conversations[0].id, body: chatDraft }) },
      wsId
    );
    setChatDraft('');
    await loadAll(false);
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-6">
        <div className="space-y-5">
          <div className="h-44 bento-card animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 bento-card animate-pulse" />
            ))}
          </div>
          <div className="h-72 bento-card animate-pulse" />
        </div>
        <div className="space-y-5">
          <div className="h-56 bento-card animate-pulse" />
          <div className="h-56 bento-card animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError || !overview) {
    return (
      <div className="bento-card p-8 text-center space-y-4 max-w-md mx-auto my-8">
        <h2 className="text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">Session Interrupted</h2>
        <p className="text-sm text-[#70555E] dark:text-[#C2A4AE]">
          {loadError || 'Workspace data could not be loaded.'}
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void loadAll(true)}
            className="px-4 py-2 text-sm font-medium bento-soft rounded-full"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => void demoLogin('admin').then(() => loadAll(false))}
            className="px-4 py-2 text-sm font-semibold btn-ink rounded-full"
          >
            Reload Workspace
          </button>
        </div>
      </div>
    );
  }

  const clientMap = new Map(clients.map((c) => [c.id, c.businessName]));
  const firstName = session?.user.fullName.split(' ')[0] || 'Team';

  const sortedOpenTasks = tasks
    .filter((t) => t.status !== 'completed')
    .sort((a, b) => {
      const wDiff = (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
      if (wDiff !== 0) return wDiff;
      return a.dueDate.localeCompare(b.dueDate);
    });

  const immediatePriorityQueue = sortedOpenTasks.slice(0, 3);
  const urgentOrHighCount = sortedOpenTasks.filter(
    (t) => t.priority === 'urgent' || t.priority === 'high'
  ).length;

  const priorityProject =
    [...projects]
      .filter((p) => p.status !== 'completed')
      .sort((a, b) => (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0))[0] ||
    projects[0] ||
    null;

  const completedTasksCount = tasks.filter((t) => t.status === 'completed').length;
  const totalTasksCount = Math.max(1, tasks.length);
  const productivityPct = Math.round((completedTasksCount / totalTasksCount) * 100);
  const projectPct = priorityProject
    ? priorityProject.progress || Math.max(42, productivityPct)
    : 68;

  // ---- Derived dashboard data -------------------------------------------------
  const avatars = [avatarAdmin, avatarTeam, avatarClient];
  const activeChannel = conversations[0];
  const latestMsg = activeChannel
    ? messages.filter((m) => m.conversationId === activeChannel.id).slice(-1)[0]
    : null;

  const projectBuckets = {
    inProgress: projects.filter((p) => p.status === 'in_progress' || p.status === 'in_review').length,
    completed: projects.filter((p) => p.status === 'completed').length,
    notStarted: projects.filter((p) => ['planning', 'not_started', 'on_hold'].includes(p.status)).length,
  };
  const projectTotal = Math.max(1, projects.length);

  const invoiceRows = [
    {
      key: 'overdue',
      label: 'Overdue',
      color: '#B42348',
      items: invoices.filter((i) => i.status === 'overdue'),
    },
    {
      key: 'sent',
      label: 'Awaiting payment',
      color: '#D97706',
      items: invoices.filter((i) => i.status === 'sent'),
    },
    {
      key: 'paid',
      label: 'Paid',
      color: '#1D7A4E',
      items: invoices.filter((i) => i.status === 'paid'),
    },
    {
      key: 'draft',
      label: 'Draft',
      color: '#8B8592',
      items: invoices.filter((i) => i.status === 'draft'),
    },
  ].map((row) => ({ ...row, total: row.items.reduce((s, i) => s + convert(i.totalAmount || 0, i.currency, 'NGN'), 0) }));
  const invoiceMax = Math.max(1, ...invoiceRows.map((r) => r.total));

  const upcomingEvents = [...events].sort((a, b) => a.startAt.localeCompare(b.startAt)).slice(0, 3);
  const spotlightClient = priorityProject?.clientId ? clientMap.get(priorityProject.clientId) : undefined;
  const stages = ['Planning', 'In progress', 'Review', 'Delivered'];
  const stageIndex = priorityProject
    ? priorityProject.status === 'completed'
      ? 3
      : priorityProject.status === 'in_review'
        ? 2
        : priorityProject.status === 'in_progress'
          ? 1
          : 0
    : 0;

  const TASK_TINTS: Record<string, string> = {
    urgent: 'bg-[#FDF1F4] border-[#F6DCE4] dark:bg-[#2E121C] dark:border-[#4A1D2E]',
    high: 'bg-[#FEF6EC] border-[#F6E3CB] dark:bg-[#2B1C10] dark:border-[#4A3119]',
    medium: 'bg-[#F5F2FD] border-[#E4DCF8] dark:bg-[#1F1730] dark:border-[#352850]',
    low: 'bg-[#F0F8F3] border-[#D6EDDF] dark:bg-[#12261B] dark:border-[#21402F]',
  };

  const stats = [
    {
      label: 'Open tasks',
      value: String(sortedOpenTasks.length),
      note: `${urgentOrHighCount} high priority`,
      noteTone: urgentOrHighCount ? 'text-[#B42348] dark:text-[#F4B4C8]' : 'text-[#6B6470] dark:text-[#C2A4AE]',
      icon: CheckSquare,
      tile: 'bg-[#FDF0F3] text-[#A5264F] dark:bg-[#351422] dark:text-[#F4B4C8]',
      tab: 'tasks',
    },
    {
      label: 'Active projects',
      value: String(overview.activeProjects),
      note: `${overview.completedProjects} completed`,
      noteTone: 'text-[#6B6470] dark:text-[#C2A4AE]',
      icon: FolderKanban,
      tile: 'bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7]',
      tab: 'projects',
    },
    {
      label: 'Collected',
      value: money(overview.paidRevenue),
      note: `${invoiceRows[2].items.length} invoice${invoiceRows[2].items.length === 1 ? '' : 's'} paid`,
      noteTone: 'text-[#1D7A4E] dark:text-[#7CE0AD]',
      icon: Receipt,
      tile: 'bg-[#EEF8F2] text-[#1D7A4E] dark:bg-[#132C20] dark:text-[#7CE0AD]',
      tab: 'billing',
    },
    {
      label: 'Outstanding',
      value: money(overview.outstandingRevenue),
      note: `${overview.totalClients} clients · ${overview.onboardingClients} onboarding`,
      noteTone: 'text-[#B86117] dark:text-[#F5B97C]',
      icon: AlertCircle,
      tile: 'bg-[#FEF4E8] text-[#B86117] dark:bg-[#2F1E10] dark:text-[#F5B97C]',
      tab: 'billing',
    },
  ];

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const cardTitle = 'text-[15px] font-semibold text-[#1F0A12] dark:text-[#F8EFF2]';
  const muted = 'text-[#6B6470] dark:text-[#C2A4AE]';
  const iconBtn =
    'w-9 h-9 rounded-full border border-[#ECECF1] dark:border-[#3E1A28] flex items-center justify-center text-[#1F0A12] dark:text-[#F8EFF2] hover:bg-[#F5F5F8] dark:hover:bg-white/5 transition-colors shrink-0';

  // Donut geometry
  const R = 42;
  const C = 2 * Math.PI * R;
  const segs = [
    { value: projectBuckets.inProgress, color: '#A5264F' },
    { value: projectBuckets.completed, color: '#1D7A4E' },
    { value: projectBuckets.notStarted, color: '#E3DDE6' },
  ];
  let offsetAcc = 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className={`text-sm ${muted}`}>{session?.activeWorkspace.name}</p>
          <h1 className="mt-0.5 text-[26px] sm:text-[32px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2] leading-tight">
            {greeting}, {firstName}
          </h1>
          <p className={`text-sm mt-1 ${muted}`}>
            You have{' '}
            <span className="font-semibold text-[#B42348] dark:text-[#F4B4C8]">{sortedOpenTasks.length} open tasks</span>
            {urgentOrHighCount > 0 && (
              <>
                , <span className="font-semibold text-[#1D7A4E] dark:text-[#7CE0AD]">{urgentOrHighCount} need attention first</span>
              </>
            )}
            .
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={prioritizing}
            onClick={() => void handlePrioritizeDay()}
            className="px-4 py-2.5 text-sm font-semibold rounded-full bg-white dark:bg-[#230D16] border border-[#ECECF1] dark:border-[#3E1A28] text-[#1F0A12] dark:text-[#F8EFF2] inline-flex items-center gap-2 hover:shadow-sm transition-shadow disabled:opacity-60"
          >
            {prioritizing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-[#6842B5]" />}
            {prioritizing ? 'Thinking…' : 'Plan my day'}
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('tasks')}
            className="px-4 py-2.5 text-sm font-semibold rounded-full btn-burgundy inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> New task
          </button>
        </div>
      </div>

      <GoogleConnectReminder />

      {/* Stat row */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map((st) => {
          const Icon = st.icon;
          return (
            <button
              key={st.label}
              type="button"
              onClick={() => onNavigateTab(st.tab)}
              className="bento-card p-4 sm:p-5 text-left hover:-translate-y-0.5 transition-transform"
            >
              <div className="flex items-center gap-2.5">
                <span className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${st.tile}`}>
                  <Icon className="w-[18px] h-[18px]" />
                </span>
                <span className={`text-xs sm:text-sm font-medium leading-tight ${muted}`}>{st.label}</span>
              </div>
              <p className="mt-3 sm:mt-4 text-[22px] sm:text-[30px] font-semibold tracking-tight tabular-nums text-[#1F0A12] dark:text-[#F8EFF2] leading-none">
                {st.value}
              </p>
              <p className={`mt-2 text-xs font-medium ${st.noteTone}`}>{st.note}</p>
            </button>
          );
        })}
      </div>

      {/* Bento grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,1fr)] gap-5 items-start">
        {/* ---------- Column 1: My tasks + cash ---------- */}
        <div className="space-y-5 min-w-0 md:row-span-2 lg:row-span-1">
        <div className="bento-card p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className={cardTitle}>My tasks</h2>
            <button type="button" onClick={() => onNavigateTab('tasks')} className={iconBtn} aria-label="Open tasks">
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#1F0A12] text-white dark:bg-white dark:text-[#1F0A12]">
              {sortedOpenTasks.length} open
            </span>
            <span className={`px-3 py-1 rounded-full text-xs font-semibold border border-[#ECECF1] dark:border-[#3E1A28] ${muted}`}>
              {completedTasksCount} done
            </span>
          </div>
          <div className="mt-4 space-y-3">
            {sortedOpenTasks.slice(0, 5).map((task) => (
              <div
                key={task.id}
                className={`group rounded-2xl border p-3.5 ${TASK_TINTS[task.priority] || TASK_TINTS.medium}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[#1F0A12] dark:text-[#F8EFF2] leading-snug line-clamp-2">
                    {task.title}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleToggleTaskDone(task)}
                    className="w-6 h-6 rounded-full border border-[#CFCBD3] dark:border-[#5A3040] flex items-center justify-center shrink-0 hover:bg-[#1D7A4E] hover:border-[#1D7A4E] hover:text-white text-transparent transition-colors"
                    aria-label={`Mark "${task.title}" done`}
                    title="Mark done"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className={`mt-1 text-xs ${muted} truncate`}>
                  {(task.clientId && clientMap.get(task.clientId)) || 'Internal'} · due {formatDateRange(task.startDate, task.dueDate)}
                </p>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${PRIORITY_BADGE[task.priority] || ''}`}>
                    {task.priority}
                  </span>
                  {onPerformTaskWithAi && (
                    <button
                      type="button"
                      onClick={() => onPerformTaskWithAi(task)}
                      className="text-[11px] font-semibold text-[#6842B5] dark:text-[#CBB5F7] inline-flex items-center gap-1 opacity-80 group-hover:opacity-100"
                    >
                      <Wand2 className="w-3 h-3" /> AI perform
                    </button>
                  )}
                </div>
              </div>
            ))}
            {sortedOpenTasks.length === 0 && (
              <div className="rounded-2xl bg-[#F0F8F3] dark:bg-[#12261B] p-5 text-center">
                <p className="text-sm font-semibold text-[#1D7A4E] dark:text-[#7CE0AD]">All caught up</p>
                <p className={`text-xs mt-1 ${muted}`}>No open tasks right now.</p>
              </div>
            )}
          </div>
          {sortedOpenTasks.length > 5 && (
            <button
              type="button"
              onClick={() => onNavigateTab('tasks')}
              className={`mt-4 w-full py-2.5 rounded-full text-xs font-semibold bg-[#F5F5F8] dark:bg-white/5 ${muted} hover:text-[#1F0A12]`}
            >
              See all {sortedOpenTasks.length} tasks
            </button>
          )}
        </div>

            {/* Revenue split */}
            <div className="bento-card p-5 sm:p-6 flex flex-col">
              <div className="flex items-center justify-between">
                <h2 className={cardTitle}>Cash position</h2>
                <button type="button" onClick={() => onNavigateTab('billing')} className={iconBtn} aria-label="Open billing">
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-5 space-y-4 flex-1">
                {[
                  { label: 'Collected', value: overview.paidRevenue, color: '#1D7A4E' },
                  { label: 'Outstanding', value: overview.outstandingRevenue, color: '#D97706' },
                  { label: 'Pipeline', value: overview.pipelineValue, color: '#6842B5' },
                ].map((row) => {
                  const max = Math.max(1, overview.paidRevenue, overview.outstandingRevenue, overview.pipelineValue);
                  return (
                    <div key={row.label}>
                      <div className="flex items-center justify-between text-xs">
                        <span className={muted}>{row.label}</span>
                        <span className="font-semibold tabular-nums text-[#1F0A12] dark:text-[#F8EFF2]">
                          {money(row.value)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 rounded-full bg-[#F1EFF3] dark:bg-[#2C121C] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(4, (row.value / max) * 100)}%`, backgroundColor: row.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className={`mt-4 text-xs ${muted}`}>
                {overview.activeClients} active clients · {overview.onboardingClients} onboarding
              </p>
            </div>
        </div>

        {/* ---------- Column 2: Overviews ---------- */}
        <div className="space-y-5 min-w-0">
          <div>
            {/* Projects donut */}
            <div className="bento-card p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className={cardTitle}>Projects overview</h2>
                <button type="button" onClick={() => onNavigateTab('projects')} className={iconBtn} aria-label="Open projects">
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-4 flex flex-col sm:flex-row items-center gap-6">
                <svg viewBox="0 0 110 110" className="w-36 h-36 -rotate-90 shrink-0">
                  <circle cx="55" cy="55" r={R} fill="none" stroke="#F1EFF3" strokeWidth="14" className="dark:stroke-[#2C121C]" />
                  {segs.map((sg, i) => {
                    const len = (sg.value / projectTotal) * C;
                    const el = (
                      <circle
                        key={i}
                        cx="55"
                        cy="55"
                        r={R}
                        fill="none"
                        stroke={sg.color}
                        strokeWidth="14"
                        strokeDasharray={`${Math.max(0, len - (len > 4 ? 3 : 0))} ${C}`}
                        strokeDashoffset={-offsetAcc}
                        strokeLinecap="butt"
                      />
                    );
                    offsetAcc += len;
                    return el;
                  })}
                </svg>
              <div className="flex-1 w-full grid grid-cols-3 sm:grid-cols-1 gap-2.5 text-xs">
                <span className={`flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#F7F7FA] dark:bg-white/5 px-3 py-2 ${muted}`}>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#A5264F]" /> In progress: <b className="text-[#1F0A12] dark:text-white">{projectBuckets.inProgress}</b>
                </span>
                <span className={`flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#F7F7FA] dark:bg-white/5 px-3 py-2 ${muted}`}>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1D7A4E]" /> Done: <b className="text-[#1F0A12] dark:text-white">{projectBuckets.completed}</b>
                </span>
                <span className={`flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#F7F7FA] dark:bg-white/5 px-3 py-2 ${muted}`}>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#E3DDE6]" /> Not started: <b className="text-[#1F0A12] dark:text-white">{projectBuckets.notStarted}</b>
                </span>
              </div>
              </div>
            </div>

          </div>

          {/* Invoice overview */}
          <div className="bento-card p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className={cardTitle}>Invoice overview</h2>
              <button type="button" onClick={() => onNavigateTab('billing')} className={iconBtn} aria-label="Open invoices">
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 space-y-4">
              {invoiceRows.map((row) => (
                <div key={row.key}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-[#1F0A12] dark:text-[#F8EFF2]">{row.label}</span>
                    <span className={`text-xs tabular-nums ${muted}`}>
                      {row.items.length} <span className="mx-1.5 opacity-40">|</span>
                      <span className="font-semibold text-[#1F0A12] dark:text-[#F8EFF2]">{money(row.total)}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-4 rounded-full bg-[#F1EFF3] dark:bg-[#2C121C] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${row.total ? Math.max(6, (row.total / invoiceMax) * 100) : 0}%`,
                        backgroundColor: row.color,
                        backgroundImage:
                          'repeating-linear-gradient(90deg, rgba(255,255,255,0.18) 0 2px, transparent 2px 7px)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Project spotlight */}
          {priorityProject && (
            <div className="rounded-[1.5rem] p-6 sm:p-7 text-white bg-[radial-gradient(70%_90%_at_0%_0%,#A5264F_0%,transparent_70%),linear-gradient(140deg,#3A0A1C_0%,#5A1230_55%,#2A0815_100%)] shadow-[0_24px_48px_-24px_rgba(42,8,21,0.55)]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-white/60">Project spotlight</p>
                  <h2 className="mt-1 text-lg sm:text-xl font-semibold leading-snug">{priorityProject.name}</h2>
                  <p className="mt-1 text-sm text-white/70 line-clamp-2">
                    {spotlightClient ? `${spotlightClient} · ` : ''}
                    {priorityProject.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('projects')}
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
                  aria-label="Open project"
                >
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-6 grid grid-cols-4 text-[11px] font-semibold uppercase tracking-wide">
                {stages.map((st, i) => (
                  <span key={st} className={i <= stageIndex ? 'text-[#F6D6E0]' : 'text-white/40'}>
                    {st}
                  </span>
                ))}
              </div>
              <div className="mt-2 h-10 rounded-2xl bg-white/10 overflow-hidden relative">
                <div
                  className="h-full rounded-2xl bg-gradient-to-r from-[#F6D6E0] to-[#FFFFFF] flex items-center justify-end pr-3"
                  style={{ width: `${Math.max(12, Math.min(100, projectPct))}%` }}
                >
                  <span className="text-xs font-bold text-[#5A1230] tabular-nums">{Math.round(projectPct)}%</span>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="flex items-center -space-x-2">
                  {avatars.map((src, i) => (
                    <img key={i} src={src} alt="" className="w-8 h-8 rounded-full object-cover ring-2 ring-[#4A0F27]" />
                  ))}
                </div>
                <div className="flex gap-3">
                  <span className="px-3 py-1.5 rounded-xl bg-white/10 text-xs">
                    <span className="text-white/60">Priority</span> <b className="capitalize">{priorityProject.priority}</b>
                  </span>
                  <span className="px-3 py-1.5 rounded-xl bg-white/10 text-xs">
                    <span className="text-white/60">Due</span> <b>{priorityProject.deadline ? formatDateRange(priorityProject.startDate, priorityProject.deadline) : '—'}</b>
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ---------- Column 3: Assistant & schedule ---------- */}
        <div className="min-w-0 md:col-span-2 lg:col-span-1 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-5 content-start">
          {/* AI card */}
          <div className="rounded-[1.5rem] p-5 bg-[#1F0A12] dark:bg-[#2C121C] text-white">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white/70">
              <Sparkles className="w-3.5 h-3.5 text-[#D7C4FA]" /> AI suggestions
            </p>
            {priorityPlan ? (
              <>
                <p className="mt-2 text-sm font-semibold leading-snug">{priorityPlan.headline}</p>
                <p className="mt-1.5 text-xs text-white/70 leading-relaxed">{priorityPlan.executiveBrief}</p>
                {priorityPlan.quickWins.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {priorityPlan.quickWins.slice(0, 3).map((w, i) => (
                      <li key={i} className="text-xs text-white/85 flex gap-2">
                        <Check className="w-3.5 h-3.5 mt-0.5 text-[#9BE2BC] shrink-0" /> {w}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <>
                <p className="mt-2 text-sm leading-snug text-white/90">
                  {immediatePriorityQueue[0]
                    ? `Start with “${immediatePriorityQueue[0].title}”. Want me to plan the rest of your day?`
                    : 'Your queue is clear. Want a plan for tomorrow?'}
                </p>
                {priorityError && <p className="mt-2 text-xs text-[#F4B4C8]">{priorityError}</p>}
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={prioritizing}
                    onClick={() => void handlePrioritizeDay()}
                    className="px-3 py-1.5 rounded-full bg-white text-[#1F0A12] text-xs font-semibold disabled:opacity-60"
                  >
                    {prioritizing ? 'Planning…' : 'Yes, plan it'}
                  </button>
                  {immediatePriorityQueue[0] && onPerformTaskWithAi && (
                    <button
                      type="button"
                      onClick={() => onPerformTaskWithAi(immediatePriorityQueue[0])}
                      className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold"
                    >
                      Do it with AI
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Schedule */}
          <div className="bento-card p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className={cardTitle}>Upcoming</h2>
              <button type="button" onClick={() => onNavigateTab('calendar')} className={iconBtn} aria-label="Open calendar">
                <Calendar className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              {upcomingEvents.length === 0 && <p className={`text-sm ${muted}`}>Nothing scheduled yet.</p>}
              {upcomingEvents.map((ev, idx) => {
                const chip = formatDateChip(ev.startAt);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigateTab('calendar')}
                    className="w-full flex items-center gap-3 p-3 rounded-2xl border border-[#F1F1F5] dark:border-[#3E1A28] hover:bg-[#F7F7FA] dark:hover:bg-white/5 text-left transition-colors"
                  >
                    <span className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 ${DATE_TILE_PALETTE[idx % DATE_TILE_PALETTE.length]}`}>
                      <span className="text-sm font-bold leading-none">{chip.day}</span>
                      <span className="text-[9px] font-bold mt-0.5">{chip.mon}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-[#1F0A12] dark:text-[#F8EFF2] truncate">{ev.title}</span>
                      <span className={`block text-xs ${muted} truncate`}>
                        {ev.startAt.slice(11, 16)} · {(ev.clientId && clientMap.get(ev.clientId)) || 'Internal'}
                      </span>
                    </span>
                    <ArrowUpRight className={`w-4 h-4 ${muted}`} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Team pace */}
          {teamWorkload.length > 0 && (
            <div className="bento-card p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className={cardTitle}>Team pace</h2>
                <Clock className={`w-4 h-4 ${muted}`} />
              </div>
              <div className="mt-4 space-y-3.5">
                {teamWorkload.slice(0, 4).map((m) => {
                  const pct = m.totalTasks ? Math.round((m.completedTasks / m.totalTasks) * 100) : 0;
                  return (
                    <div key={m.userId} className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-full bg-[#F4F0FD] dark:bg-[#24183B] text-[#6842B5] dark:text-[#CBB5F7] text-[11px] font-bold flex items-center justify-center shrink-0">
                        {initials(m.name)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-[#1F0A12] dark:text-[#F8EFF2] truncate">{m.name}</span>
                          <span className={`tabular-nums ${muted}`}>
                            {m.completedTasks}/{m.totalTasks}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-[#F1EFF3] dark:bg-[#2C121C] overflow-hidden">
                          <div className="h-full rounded-full bg-[#A5264F]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick message */}
          {activeChannel && (
            <div className="bento-card p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className={cardTitle}>Team chat</h2>
                <button type="button" onClick={() => onNavigateTab('chat')} className={iconBtn} aria-label="Open messages">
                  <MessageSquare className="w-4 h-4" />
                </button>
              </div>
              {latestMsg && (
                <div className="mt-4 rounded-2xl bg-[#F7F7FA] dark:bg-white/5 p-3.5">
                  <p className="text-xs font-semibold text-[#1F0A12] dark:text-[#F8EFF2]">{latestMsg.senderName}</p>
                  <p className={`mt-1 text-xs ${muted} line-clamp-3`}>{latestMsg.body}</p>
                </div>
              )}
              <form onSubmit={handleQuickChatSend} className="mt-3 flex items-center gap-2">
                <input
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder={`Message ${activeChannel.title}`}
                  className="flex-1 min-w-0 px-4 py-2.5 text-sm rounded-full input-surface"
                />
                <button type="submit" className="w-10 h-10 rounded-full btn-burgundy flex items-center justify-center shrink-0" aria-label="Send">
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
