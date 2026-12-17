import React, { useEffect, useState } from 'react';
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
import { formatNairaCompact } from '../../lib/format';
import type {
  CalendarEvent,
  ChatMessage,
  Client,
  Conversation,
  Invoice,
  Project,
  TaskItem,
} from '../../types/database';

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

  const todoTasks = sortedOpenTasks.filter((t) => t.status === 'todo');
  const inProgressTasks = sortedOpenTasks.filter(
    (t) => t.status === 'in_progress' || t.status === 'review'
  );
  const completedTasks = tasks.filter((t) => t.status === 'completed');

  const boardColumns = [
    {
      key: 'todo',
      label: 'To Do',
      dot: 'bg-[#B42348]',
      items: todoTasks.slice(0, 3),
      count: todoTasks.length,
    },
    {
      key: 'in_progress',
      label: 'In Progress',
      dot: 'bg-[#D97706]',
      items: inProgressTasks.slice(0, 3),
      count: inProgressTasks.length,
    },
    {
      key: 'completed',
      label: 'Completed',
      dot: 'bg-[#1D7A4E]',
      items: completedTasks.slice(0, 3),
      count: completedTasks.length,
    },
  ];

  const quickTools = [
    {
      label: 'AI Perform',
      icon: Wand2,
      bg: 'bg-[#FDF0F3] text-[#9E244D] dark:bg-[#351422] dark:text-[#F4B4C8]',
      action: () => onPerformTaskWithAi?.(immediatePriorityQueue[0] || null),
    },
    {
      label: 'New Task',
      icon: Plus,
      bg: 'bg-[#EEF8F2] text-[#1D7A4E] dark:bg-[#132C20] dark:text-[#7CE0AD]',
      action: () => onNavigateTab('tasks'),
    },
    {
      label: 'Calendar',
      icon: Calendar,
      bg: 'bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7]',
      action: () => onNavigateTab('calendar'),
    },
    {
      label: 'Messages',
      icon: MessageSquare,
      bg: 'bg-[#FEF4E8] text-[#B86117] dark:bg-[#2F1E10] dark:text-[#F5B97C]',
      action: () => onNavigateTab('chat'),
    },
    {
      label: 'Files',
      icon: FolderLock,
      bg: 'bg-[#EEF8F2] text-[#1D7A4E] dark:bg-[#132C20] dark:text-[#7CE0AD]',
      action: () => onNavigateTab('files'),
    },
    {
      label: 'Analytics',
      icon: BarChart3,
      bg: 'bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7]',
      action: () => onNavigateTab('analytics'),
    },
  ];

  const avatars = [avatarAdmin, avatarTeam, avatarClient];
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const activeChannel = conversations[0];
  const latestMsg = activeChannel
    ? messages.filter((m) => m.conversationId === activeChannel.id).slice(-1)[0]
    : null;
  const paidInvoicesCount = invoices.filter((i) => i.status === 'paid').length;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_328px] gap-6 items-start">
      {/* Main Center Stage — Clean, Spacious, Priority-Ordered */}
      <div className="space-y-6 min-w-0">
        {/* Greeting & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#2E0B18] dark:text-[#F8EFF2]">
              Good morning, {firstName}
            </h1>
            <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
              {urgentOrHighCount} priority items · {overview.activeProjects} active projects
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={prioritizing}
              onClick={() => void handlePrioritizeDay()}
              className="px-4 py-2 text-xs sm:text-sm font-semibold section-lavender text-[#5C36A6] dark:text-[#D5C2FB] hover:opacity-90 rounded-full inline-flex items-center gap-1.5 transition-opacity whitespace-nowrap disabled:opacity-60"
            >
              {prioritizing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{prioritizing ? 'Prioritizing...' : 'AI Prioritize'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('tasks')}
              className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New Task</span>
            </button>
          </div>
        </div>

        {/* TIER 1: BIGGER SOFT-TINTED METRIC BOXES */}
        <section aria-label="Workspace Summary" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onNavigateTab('tasks')}
            className="workspace-summary-card p-5 flex items-center gap-4 text-left hover:-translate-y-0.5 transition-all"
          >
            <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#3F1929] text-[#B42348] dark:text-[#F8B4C6] flex items-center justify-center shrink-0">
              <CheckSquare className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#7D4B5A] dark:text-[#D9B4C0]">Open Tasks</p>
              <p className="text-xl font-bold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums leading-tight mt-0.5">
                {overview.pendingTasks}
              </p>
              <p className="text-[11px] font-medium text-[#B42348] dark:text-[#F8B4C6] tabular-nums mt-0.5">
                {overview.overdueTasks} due soon
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('billing')}
            className="workspace-summary-card p-5 flex items-center gap-4 text-left hover:-translate-y-0.5 transition-all"
          >
            <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#1B3A2A] text-[#1D7A4E] dark:text-[#7CE0AD] flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#3F6B54] dark:text-[#A5D9BE]">Collected</p>
              <p className="text-xl font-bold text-[#143D29] dark:text-[#F0FBF5] tabular-nums leading-tight mt-0.5 truncate">
                {formatNairaCompact(overview.paidRevenue)}
              </p>
              <p className="text-[11px] font-medium text-[#1D7A4E] dark:text-[#7CE0AD] tabular-nums truncate mt-0.5">
                {paidInvoicesCount} paid · {formatNairaCompact(overview.outstandingRevenue)} due
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('projects')}
            className="workspace-summary-card p-5 flex items-center gap-4 text-left hover:-translate-y-0.5 transition-all"
          >
            <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#2F214C] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center shrink-0">
              <FolderKanban className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#5A477D] dark:text-[#C4B5E3]">Projects</p>
              <p className="text-xl font-bold text-[#251547] dark:text-[#F6F2FF] tabular-nums leading-tight mt-0.5">
                {overview.activeProjects} active
              </p>
              <p className="text-[11px] font-medium text-[#6842B5] dark:text-[#CBB5F7] tabular-nums mt-0.5">
                {overview.activeClients} clients
              </p>
            </div>
          </button>
        </section>

        {/* TIER 2: PRIORITY QUEUE + ONE-CLICK AI PERFORM */}
        <section aria-label="Priority Queue" className="bento-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-[#FEF4E8] dark:bg-[#352112] text-[#C26318] dark:text-[#F6BC81] flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Top Priorities
                </h2>
                <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
                  Focus here first or let AI complete any task
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onPerformTaskWithAi?.(immediatePriorityQueue[0] || null)}
              className="self-start sm:self-auto px-3.5 py-2 rounded-full bg-[#FDF0F3] hover:bg-[#F8DCE4] dark:bg-[#381422] dark:hover:bg-[#491B2D] text-[#8F2246] dark:text-[#F4B8CA] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>AI Assistant</span>
            </button>
          </div>

          {priorityError && (
            <div className="p-3.5 rounded-2xl section-rose flex items-center gap-2.5 text-xs text-[#8F2246] dark:text-[#F6C8D6]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{priorityError}</span>
            </div>
          )}

          {priorityPlan && (
            <div className="section-lavender p-4 space-y-2.5">
              <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-xl bg-white/90 dark:bg-[#2F214C] text-[#6842B5] dark:text-[#D5C2FB] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#6842B5] dark:text-[#D5C2FB]">
                    AI Priority Brief
                  </p>
                  <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mt-0.5">
                    {priorityPlan.headline}
                  </p>
                  <p className="text-xs text-[#5E4A73] dark:text-[#D1C3E6] mt-1 leading-relaxed">
                    {priorityPlan.executiveBrief}
                  </p>
                </div>
              </div>
              {priorityPlan.quickWins.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {priorityPlan.quickWins.slice(0, 3).map((win, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-full bg-white/85 dark:bg-[#2A1D42] text-[11px] font-medium text-[#4D3084] dark:text-[#DFD2FA]"
                    >
                      ✓ {win}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            {immediatePriorityQueue.length === 0 ? (
              <div className="py-6 text-center text-sm text-[#70555E] dark:text-[#C2A4AE]">
                All priority items are complete.
              </div>
            ) : (
              immediatePriorityQueue.map((t, idx) => {
                const clientLabel = t.clientId
                  ? clientMap.get(t.clientId) || 'Client'
                  : 'Internal';
                const badgeCls = PRIORITY_BADGE[t.priority] || PRIORITY_BADGE.medium;

                return (
                  <div
                    key={t.id}
                    className="p-4 rounded-2xl bg-[#FAF5EE] dark:bg-[#2A101B] border border-[#EAE0D5] dark:border-[#3F1A28] flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#D4B9A1] dark:hover:border-[#8F2246] transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-8 h-8 rounded-xl bg-white dark:bg-[#351422] border border-[#E6D9CC] dark:border-[#4D2132] text-xs font-bold text-[#6F1634] dark:text-[#E6C5A3] flex items-center justify-center shrink-0 tabular-nums">
                        P{idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                            {t.title}
                          </p>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${badgeCls}`}>
                            {t.priority}
                          </span>
                        </div>
                        <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-0.5 truncate tabular-nums">
                          {clientLabel} · {t.dueDate}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => onPerformTaskWithAi?.(t)}
                        className="px-3.5 py-2 rounded-full btn-ink text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>AI Perform</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleTaskDone(t)}
                        className="w-9 h-9 rounded-full bg-white dark:bg-[#230D16] border border-[#DFD1C4] dark:border-[#4B2031] hover:border-[#1D7A4E] text-[#70555E] hover:text-[#1D7A4E] flex items-center justify-center transition-colors"
                        title="Mark completed"
                        aria-label={`Complete ${t.title}`}
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* TIER 3: FLAGSHIP PROJECT SPOTLIGHT (SOFT APRICOT SECTION BOX) */}
        <section
          aria-label="Flagship Project"
          className="section-apricot p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
        >
          <div className="space-y-3 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#B86117] dark:text-[#F5B97C]">
              <FolderKanban className="w-3.5 h-3.5" />
              <span>Active Spotlight</span>
            </span>

            <div>
              <h2 className="text-lg sm:text-xl font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                {priorityProject?.name || 'Q4 Operations Rollout'}
              </h2>
              <p className="text-xs sm:text-sm text-[#735139] dark:text-[#DBBFAA] mt-0.5">
                {priorityProject?.clientId
                  ? clientMap.get(priorityProject.clientId) || 'Client delivery'
                  : 'Workspace milestone'}{' '}
                · Due {priorityProject?.deadline || 'Nov 30'}
              </p>
            </div>

            <div className="flex items-center gap-3 max-w-md">
              <div className="flex-1 h-2 rounded-full bg-white/85 dark:bg-[#1A110A]/70 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D97706] to-[#B42348] transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(12, projectPct))}%` }}
                />
              </div>
              <span className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">
                {projectPct}%
              </span>
            </div>
          </div>

          <div className="flex sm:flex-row md:flex-col items-center sm:items-stretch justify-between gap-3 shrink-0 md:w-44">
            <div className="flex-1 rounded-2xl bg-white/90 dark:bg-[#23150C] p-3.5 text-left">
              <p className="text-[11px] font-medium text-[#7E636C] dark:text-[#C2A4AE]">Completion</p>
              <p className="text-2xl font-bold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums mt-0.5">
                {Math.max(productivityPct, 68)}%
              </p>
              <p className="text-[11px] text-[#1D7A4E] dark:text-[#7CE0AD] font-medium">
                {completedTasksCount}/{tasks.length} done
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('projects')}
              className="px-4 py-2.5 rounded-2xl bg-white hover:bg-[#FFFDFB] dark:bg-[#3A2414] text-[#2E0B18] dark:text-[#F8EFF2] text-xs font-semibold inline-flex items-center justify-between gap-2 transition-colors border border-[#EED5BC] dark:border-[#5C3A20]"
            >
              <span>Open projects</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {/* TIER 4: CLEAN TASK BOARD */}
        <section aria-label="Task Board" className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
              Today&apos;s Board
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('tasks')}
              className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] hover:underline inline-flex items-center gap-1"
            >
              <span>All tasks</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex md:grid md:grid-cols-3 gap-4 overflow-x-auto pb-2 md:pb-0 snap-x snap-mandatory no-scrollbar">
            {boardColumns.map((col) => (
              <div key={col.key} className="min-w-[260px] md:min-w-0 flex-1 snap-start space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${col.dot}`} />
                    <span className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                      {col.label}
                    </span>
                    <span className="text-xs text-[#8F747D] dark:text-[#A68691] tabular-nums">
                      {col.count}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('tasks')}
                    className="p-1 rounded-lg text-[#8F747D] hover:text-[#2E0B18] dark:hover:text-white transition-colors"
                    aria-label={`Add task in ${col.label}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-3">
                  {col.items.length === 0 ? (
                    <div className="bento-card p-5 text-center text-xs text-[#8F747D] dark:text-[#A68691]">
                      Empty
                    </div>
                  ) : (
                    col.items.map((t) => {
                      const clientLabel = t.clientId
                        ? clientMap.get(t.clientId) || 'Client'
                        : 'Internal';
                      const badgeCls = PRIORITY_BADGE[t.priority] || PRIORITY_BADGE.medium;

                      return (
                        <div
                          key={t.id}
                          className="bento-card p-4 space-y-3 hover:shadow-[0_10px_24px_rgba(46,11,24,0.06)] transition-all"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold capitalize ${badgeCls}`}>
                              {t.priority}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleToggleTaskDone(t)}
                              className={`w-6 h-6 rounded-full border flex items-center justify-center transition-colors ${
                                t.status === 'completed'
                                  ? 'bg-[#1D7A4E] border-[#1D7A4E] text-white'
                                  : 'bg-[#FFFDFB] dark:bg-[#230D16] border-[#DACAC0] dark:border-[#4E2233] text-transparent hover:border-[#1D7A4E]'
                              }`}
                              aria-label="Toggle task completion"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <p
                            className={`text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] leading-snug ${
                              t.status === 'completed' ? 'line-through opacity-60' : ''
                            }`}
                          >
                            {t.title}
                          </p>

                          <div className="flex items-center justify-between gap-2 text-xs text-[#7E636C] dark:text-[#C2A4AE]">
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock className="w-3 h-3" />
                              {t.dueDate}
                            </span>
                            <span className="truncate max-w-[110px]">{clientLabel}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Compact Team Update Bar */}
        <div className="bento-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-[#FDF0F3] dark:bg-[#351422] text-[#8F2246] dark:text-[#D6B08A] text-xs font-semibold flex items-center justify-center shrink-0">
              {initials(latestMsg?.senderName || firstName)}
            </span>
            <p className="text-xs text-[#6D4D57] dark:text-[#CAAEB8] truncate">
              <span className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                {latestMsg?.senderName || 'Team'}:
              </span>{' '}
              {latestMsg?.body || 'All workspace streams synced.'}
            </p>
          </div>
          <form onSubmit={handleQuickChatSend} className="flex items-center gap-2 sm:w-72 shrink-0">
            <input
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="Quick update..."
              className="flex-1 min-w-0 px-3.5 py-1.5 text-xs input-surface rounded-full"
            />
            <button
              type="submit"
              className="w-8 h-8 rounded-full btn-ink flex items-center justify-center shrink-0"
              aria-label="Send quick update"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>

      {/* Right Rail — Clean Shortcuts, Deadlines, Workload, Focus Timer */}
      <aside className="space-y-5 min-w-0">
        {/* Quick Shortcuts */}
        <div className="bento-card p-5 space-y-3.5">
          <h2 className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">Quick tools</h2>
          <div className="grid grid-cols-3 gap-2.5">
            {quickTools.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.label}
                  type="button"
                  onClick={tool.action}
                  className="p-3 rounded-2xl bg-[#FAF5EE] hover:bg-white dark:bg-[#2C121C] dark:hover:bg-[#351623] border border-[#EAE0D5] dark:border-[#441D2D] flex flex-col items-center gap-2 transition-all"
                >
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tool.bg}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-medium text-[#4D2231] dark:text-[#E7D5DB] truncate max-w-full">
                    {tool.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Upcoming Deadlines */}
        <div className="bento-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">Upcoming</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('calendar')}
              className="text-xs font-medium text-[#8F2246] dark:text-[#D6B08A] hover:underline"
            >
              Calendar
            </button>
          </div>
          <div className="space-y-3">
            {events.length === 0 ? (
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] py-3">
                No upcoming sessions.
              </p>
            ) : (
              events.slice(0, 3).map((ev, idx) => {
                const chip = formatDateChip(ev.startAt);
                const tileTone = DATE_TILE_PALETTE[idx % DATE_TILE_PALETTE.length];
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigateTab('calendar')}
                    className="w-full flex items-center gap-3 text-left p-2 -mx-2 rounded-2xl hover:bg-[#FAF5EE] dark:hover:bg-[#2E131E] transition-colors"
                  >
                    <div
                      className={`w-11 h-11 rounded-2xl flex flex-col items-center justify-center shrink-0 ${tileTone}`}
                    >
                      <span className="text-sm font-bold leading-none tabular-nums">{chip.day}</span>
                      <span className="text-[9px] font-semibold uppercase tracking-wider mt-0.5">
                        {chip.mon}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                        {ev.title}
                      </p>
                      <p className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE] truncate tabular-nums">
                        {ev.startAt.slice(11, 16) || '10:00'} WAT
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Team Workload */}
        <div className="bento-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">Team pace</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="text-xs font-medium text-[#8F2246] dark:text-[#D6B08A] hover:underline"
            >
              Details
            </button>
          </div>
          <div className="space-y-3">
            {(teamWorkload.length > 0
              ? teamWorkload.slice(0, 3)
              : [
                  { userId: '1', name: session?.user.fullName || 'Workspace Lead', totalTasks: 8, completedTasks: 6 },
                  { userId: '2', name: 'Operations Desk', totalTasks: 6, completedTasks: 4 },
                  { userId: '3', name: 'Client Advisory', totalTasks: 5, completedTasks: 4 },
                ]
            ).map((member, idx) => {
              const barPct =
                member.totalTasks > 0
                  ? Math.max(18, Math.round((member.completedTasks / member.totalTasks) * 100))
                  : 50;
              const barColor =
                idx === 0
                  ? 'bg-[#1D7A4E]'
                  : idx === 1
                  ? 'bg-[#D97706]'
                  : 'bg-[#6842B5]';

              return (
                <div key={member.userId} className="flex items-center gap-3">
                  <img
                    src={avatars[idx % avatars.length]}
                    alt={member.name}
                    className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#E3D6C9] dark:border-[#441D2D]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                        {member.name}
                      </span>
                      <span className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE] tabular-nums shrink-0 ml-2">
                        {member.totalTasks}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#EAE0D5] dark:bg-[#391826] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Focus Timer */}
        <div className="section-sage p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1D7A4E] dark:text-[#7CE0AD]">
              Focus Timer
            </p>
            <p className="text-xl font-bold text-[#143D29] dark:text-[#F0FBF5] tabular-nums tracking-tight mt-0.5">
              {mins}:{secs}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="w-9 h-9 rounded-full bg-[#1D7A4E] hover:bg-[#16603D] text-white flex items-center justify-center transition-colors"
              aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
            >
              {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setSecondsLeft(25 * 60);
              }}
              className="w-9 h-9 rounded-full bg-white/80 dark:bg-[#1D3E2D] text-[#1D7A4E] dark:text-[#7CE0AD] flex items-center justify-center transition-colors"
              aria-label="Reset timer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
