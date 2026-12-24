import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  Clock,
  FolderKanban,
  Info,
  ListTodo,
  MessageSquare,
  Paperclip,
  Play,
  Plus,
  Repeat,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import avatarAdmin from '../../assets/images/avatar_admin_user_1795368211943.jpg';
import avatarClient from '../../assets/images/avatar_client_exec_1795368212225.jpg';
import avatarTeam from '../../assets/images/avatar_team_member_1795368211947.jpg';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import type {
  Client,
  PriorityLevel,
  Profile,
  Project,
  ProjectStatus,
  RecurringTask,
  TaskItem,
  TaskStatus,
} from '../../types/database';
import {
  OptionPills,
  SegmentedTabs,
  SlideOverDrawer,
  StatusText,
  ToggleSwitch,
} from '../ui/StructuraMark';
import { AssigneeSelect, DateRangeField, MemberChips, formatDateRange, offsetIsoDate } from './WorkFields';

const PROJECT_STATUSES: ProjectStatus[] = [
  'planning',
  'not_started',
  'in_progress',
  'in_review',
  'completed',
  'on_hold',
];

const TASK_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'review', 'completed'];

const PROJECT_CARD_TINTS = [
  {
    box: 'section-sage',
    bar: 'bg-[#1D7A4E]',
    accent: 'text-[#1D7A4E] dark:text-[#7CE0AD]',
    badge: 'bg-white/85 dark:bg-[#1B3A2A] text-[#1D7A4E] dark:text-[#7CE0AD]',
  },
  {
    box: 'section-lavender',
    bar: 'bg-[#6842B5]',
    accent: 'text-[#6842B5] dark:text-[#CBB5F7]',
    badge: 'bg-white/85 dark:bg-[#2F214C] text-[#6842B5] dark:text-[#CBB5F7]',
  },
  {
    box: 'section-apricot',
    bar: 'bg-[#C26318]',
    accent: 'text-[#B86117] dark:text-[#F5B97C]',
    badge: 'bg-white/85 dark:bg-[#3A2414] text-[#B86117] dark:text-[#F5B97C]',
  },
  {
    box: 'section-rose',
    bar: 'bg-[#A5264F]',
    accent: 'text-[#9E244D] dark:text-[#F4B4C8]',
    badge: 'bg-white/85 dark:bg-[#3F1929] text-[#9E244D] dark:text-[#F4B4C8]',
  },
];

const TASK_CARD_THEMES = [
  {
    card: 'bg-[#EEF8F2] hover:bg-[#E4F4EB] dark:bg-[#13251C] dark:hover:bg-[#183024] border border-[#CFE8D9] dark:border-[#244735]',
    ring: 'ring-[#1D7A4E]/45',
    title: 'text-[#14472F] dark:text-[#A4EBC6]',
    sub: 'text-[#3F6B54] dark:text-[#86C4A3]',
    capsule: 'bg-white/80 text-[#1D7A4E] dark:bg-[#1D3B2B] dark:text-[#8EE5B8]',
  },
  {
    card: 'bg-[#FEF4E8] hover:bg-[#FBEAD6] dark:bg-[#291B11] dark:hover:bg-[#332216] border border-[#F3DAC0] dark:border-[#4D321E]',
    ring: 'ring-[#C26318]/45',
    title: 'text-[#7A3B0E] dark:text-[#F8C894]',
    sub: 'text-[#94582C] dark:text-[#DBA672]',
    capsule: 'bg-white/80 text-[#B86117] dark:bg-[#3E2716] dark:text-[#F8C894]',
  },
  {
    card: 'bg-[#F4F0FD] hover:bg-[#EBE4FA] dark:bg-[#1F1532] dark:hover:bg-[#281B40] border border-[#DFD5F6] dark:border-[#3C2A5D]',
    ring: 'ring-[#6842B5]/45',
    title: 'text-[#3D2275] dark:text-[#D5C2FB]',
    sub: 'text-[#664D99] dark:text-[#B49DE3]',
    capsule: 'bg-white/80 text-[#6842B5] dark:bg-[#312152] dark:text-[#D5C2FB]',
  },
  {
    card: 'bg-[#FDF0F3] hover:bg-[#F9E3E9] dark:bg-[#2D121D] dark:hover:bg-[#381725] border border-[#F1D0DA] dark:border-[#532236]',
    ring: 'ring-[#A5264F]/45',
    title: 'text-[#6F1634] dark:text-[#F7BDD0]',
    sub: 'text-[#8C455C] dark:text-[#D89AB0]',
    capsule: 'bg-white/80 text-[#9E244D] dark:bg-[#431A2A] dark:text-[#F7BDD0]',
  },
];

export function ProjectsModule() {
  const { session, can } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [team, setTeam] = useState<Profile[]>([]);
  const [saveError, setSaveError] = useState('');
  const [view, setView] = useState<'cards' | 'kanban' | 'timeline'>('cards');
  const [selected, setSelected] = useState<Project | null>(null);
  const [commentText, setCommentText] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const emptyProjectForm = () => ({
    name: '',
    description: '',
    clientId: '',
    priority: 'medium' as PriorityLevel,
    startDate: '',
    deadline: offsetIsoDate(30),
    assigneeIds: session?.user.id ? [session.user.id] : ([] as string[]),
  });
  const [form, setForm] = useState(emptyProjectForm);

  const load = async () => {
    if (!wsId) return;
    const [p, c] = await Promise.all([
      apiRequest<{ projects: Project[] }>('/api/projects', {}, wsId),
      apiRequest<{ clients: Client[]; team: Profile[] }>('/api/clients', {}, wsId),
    ]);
    const active = p.projects.filter((x) => !x.isArchived);
    setProjects(active);
    setClients(c.clients);
    setTeam(c.team || []);
    setSelected((prev) => (prev ? active.find((x) => x.id === prev.id) || null : null));
  };

  useEffect(() => {
    void load();
  }, [wsId]);

  const clientName = (id?: string) => clients.find((c) => c.id === id)?.businessName || 'Internal';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    setSaveError('');
    try {
      const res = await apiRequest<{ project: Project }>(
        '/api/projects',
        { method: 'POST', body: JSON.stringify(form) },
        wsId
      );
      setShowCreate(false);
      setForm(emptyProjectForm());
      setSelected(res.project);
      await load();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not create the project.');
    }
  };

  const handleUpdateProject = async (id: string, patch: Partial<Project>) => {
    if (!wsId) return;
    setSaveError('');
    try {
      const res = await apiRequest<{ project: Project }>(
        `/api/projects/${id}`,
        { method: 'PATCH', body: JSON.stringify(patch) },
        wsId
      );
      if (selected?.id === id) setSelected(res.project);
      await load();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the change.');
    }
  };

  const memberNames = (ids: string[] = []) => {
    const names = ids.map((id) => team.find((m) => m.id === id)?.fullName).filter(Boolean) as string[];
    if (names.length === 0) return 'No one assigned';
    if (names.length <= 2) return names.join(', ');
    return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId || !selected || !commentText.trim()) return;
    const res = await apiRequest<{ project: Project }>(
      `/api/projects/${selected.id}/comments`,
      { method: 'POST', body: JSON.stringify({ body: commentText }) },
      wsId
    );
    setSelected(res.project);
    setCommentText('');
    await load();
  };

  const inProgressCount = projects.filter(
    (p) => p.status === 'in_progress' || p.status === 'in_review'
  ).length;
  const completedCount = projects.filter((p) => p.status === 'completed').length;
  const avgProgress =
    projects.length > 0
      ? Math.round(projects.reduce((s, p) => s + p.progress, 0) / projects.length)
      : 0;
  const urgentCount = projects.filter((p) => p.priority === 'urgent' || p.priority === 'high').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Projects
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
            {projects.length} total · {inProgressCount} active · {avgProgress}% average progress
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs
            value={view}
            onChange={setView}
            items={[
              { value: 'cards', label: 'Cards', tone: 'lavender' },
              { value: 'kanban', label: 'Board', tone: 'sage' },
              { value: 'timeline', label: 'Timeline', tone: 'sand' },
            ]}
          />
          {can('projects.write') && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Project</span>
            </button>
          )}
        </div>
      </div>

      {/* Bigger Pastel Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="section-lavender p-5 flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-2xl bg-white/85 dark:bg-[#2F214C] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center shrink-0">
            <FolderKanban className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-[#5A477D] dark:text-[#C4B5E3]">Active</p>
            <p className="text-xl font-bold text-[#251547] dark:text-[#F6F2FF] tabular-nums">
              {inProgressCount}
            </p>
          </div>
        </div>
        <div className="section-sage p-5 flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-2xl bg-white/85 dark:bg-[#1B3A2A] text-[#1D7A4E] dark:text-[#7CE0AD] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-[#3F6B54] dark:text-[#A5D9BE]">Completed</p>
            <p className="text-xl font-bold text-[#143D29] dark:text-[#F0FBF5] tabular-nums">
              {completedCount}
            </p>
          </div>
        </div>
        <div className="section-apricot p-5 flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-2xl bg-white/85 dark:bg-[#3A2414] text-[#B86117] dark:text-[#F5B97C] flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-[#7A4B22] dark:text-[#E2BA94]">Avg Progress</p>
            <p className="text-xl font-bold text-[#472509] dark:text-[#FFF4E8] tabular-nums">
              {avgProgress}%
            </p>
          </div>
        </div>
        <div className="section-rose p-5 flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-2xl bg-white/85 dark:bg-[#3F1929] text-[#B42348] dark:text-[#F8B4C6] flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-[#7D4B5A] dark:text-[#D9B4C0]">High Priority</p>
            <p className="text-xl font-bold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">
              {urgentCount}
            </p>
          </div>
        </div>
      </div>

      {/* Spacious Card Grid — Click any card to inspect full controls & updates */}
      {view === 'cards' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {projects.map((p, idx) => {
            const tint = PROJECT_CARD_TINTS[idx % PROJECT_CARD_TINTS.length];
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelected(p)}
                className={`${tint.box} p-6 text-left flex flex-col justify-between gap-5 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(46,11,24,0.07)] transition-all min-h-[196px]`}
              >
                <div className="flex items-start justify-between gap-3 w-full">
                  <div className="min-w-0">
                    <p className={`text-xs font-semibold truncate ${tint.accent}`}>
                      {clientName(p.clientId)}
                    </p>
                    <h3 className="text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mt-1 leading-snug">
                      {p.name}
                    </h3>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize shrink-0 ${tint.badge}`}>
                    {p.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="space-y-3 w-full">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-[#70555E] dark:text-[#C2A4AE]">Progress</span>
                      <span className="text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">{p.progress}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/80 dark:bg-black/25 overflow-hidden">
                      <div className={`h-full rounded-full ${tint.bar}`} style={{ width: `${p.progress}%` }} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#70555E] dark:text-[#C2A4AE] pt-1">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <CalendarIcon className="w-3.5 h-3.5" />
                      {formatDateRange(p.startDate, p.deadline)}
                    </span>
                    <span className="capitalize font-medium">{p.priority} priority</span>
                  </div>
                  <div className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">
                    {memberNames(p.assigneeIds)}
                  </div>
                </div>
              </button>
            );
          })}

          {can('projects.write') && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="rounded-3xl p-6 min-h-[196px] border-2 border-dashed border-[#D8D8E0] dark:border-[#4B2031] hover:border-[#8F2246] bg-white/60 dark:bg-[#1C0A11] flex flex-col items-center justify-center gap-2 text-[#70555E] hover:text-[#8F2246] transition-colors"
            >
              <span className="w-10 h-10 rounded-2xl bg-[#FAF0F3] dark:bg-[#321420] flex items-center justify-center">
                <Plus className="w-5 h-5" />
              </span>
              <span className="text-sm font-semibold">Add Project</span>
            </button>
          )}
        </div>
      )}

      {view === 'kanban' && (
        <div className="flex lg:grid lg:grid-cols-3 overflow-x-auto snap-x snap-mandatory gap-4 pb-2 no-scrollbar">
          {PROJECT_STATUSES.map((st) => {
            const list = projects.filter((p) => p.status === st);
            return (
              <div
                key={st}
                className="bento-soft p-4 min-h-[220px] min-w-[270px] lg:min-w-0 snap-start shrink-0 lg:shrink"
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs sm:text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] capitalize">
                    {st.replace('_', ' ')}
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] bento-card px-2.5 py-0.5 rounded-full">
                    {list.length}
                  </span>
                </div>
                <div className="space-y-3">
                  {list.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelected(p)}
                      className="w-full text-left bento-card p-4 hover:border-[#8F2246] transition-all"
                    >
                      <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                        {p.name}
                      </p>
                      <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1">
                        {clientName(p.clientId)}
                      </p>
                      <div className="mt-3 h-1.5 bg-[#ECECF1] dark:bg-[#391826] rounded-full overflow-hidden">
                        <div className="h-full bg-[#6F1634] rounded-full" style={{ width: `${p.progress}%` }} />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs font-mono text-[#70555E] dark:text-[#C2A4AE]">
                        <span>{formatDateRange(p.startDate, p.deadline)}</span>
                        <span className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                          {p.progress}%
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {view === 'timeline' && (
        <div className="bento-card divide-y divide-[#EFEFF3] dark:divide-[#3B1826]">
          {[...projects]
            .sort((a, b) => a.deadline.localeCompare(b.deadline))
            .map((p, idx) => {
              const tint = PROJECT_CARD_TINTS[idx % PROJECT_CARD_TINTS.length];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelected(p)}
                  className="w-full text-left p-5 flex items-center justify-between gap-4 hover:bg-[#F7F7FA] dark:hover:bg-[#2E131E] transition-colors"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${tint.box} ${tint.accent}`}>
                      <CalendarIcon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <span className="font-mono text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] tabular-nums">
                        {formatDateRange(p.startDate, p.deadline)}
                      </span>
                      <p className="font-semibold text-base text-[#2E0B18] dark:text-[#F8EFF2] truncate mt-0.5">
                        {p.name}
                      </p>
                      <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
                        {clientName(p.clientId)} · {p.progress}% complete
                      </p>
                    </div>
                  </div>
                  <StatusText
                    label={p.status.replace('_', ' ')}
                    tone={p.status === 'completed' ? 'success' : 'info'}
                  />
                </button>
              );
            })}
        </div>
      )}

      {/* Click-to-Inspect Project SlideOverDrawer */}
      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || 'Project Details'}
        subtitle={selected ? `${clientName(selected.clientId)} · Due ${formatDateRange(selected.startDate, selected.deadline)}` : ''}
        icon={FolderKanban}
        tone="lavender"
        maxWidth="sm:max-w-lg"
      >
        {selected && (
          <div className="space-y-5">
            <div className="section-cream p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[#8F2246] dark:text-[#D6B08A] uppercase tracking-wider">
                  {selected.priority} priority
                </span>
                <span className="text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">
                  {selected.progress}% complete
                </span>
              </div>
              <p className="text-sm text-[#4B2735] dark:text-[#E5D2D9] leading-relaxed">
                {selected.description || 'Structured delivery roadmap with milestone tracking.'}
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE] mb-1">
                  Status
                </label>
                <select
                  disabled={!can('projects.write')}
                  value={selected.status}
                  onChange={(e) =>
                    void handleUpdateProject(selected.id, { status: e.target.value as ProjectStatus })
                  }
                  className="w-full px-3.5 py-2.5 text-sm font-medium rounded-xl input-surface"
                >
                  {PROJECT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE] mb-1">
                  Progress (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!can('projects.write')}
                  value={selected.progress}
                  onChange={(e) =>
                    void handleUpdateProject(selected.id, { progress: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface font-mono"
                />
              </div>
              <DateRangeField
                idPrefix="project-detail"
                label="Deadline"
                presets={[7, 14, 30]}
                disabled={!can('projects.write')}
                start={selected.startDate || ''}
                end={selected.deadline}
                onChange={({ start, end }) => {
                  if (!end) return;
                  void handleUpdateProject(selected.id, { startDate: start, deadline: end });
                }}
              />
              <MemberChips
                team={team}
                label="Team members"
                disabled={!can('projects.write')}
                value={selected.assigneeIds || []}
                onChange={(assigneeIds) => void handleUpdateProject(selected.id, { assigneeIds })}
                hint="New members get an email and a notification."
              />
              {saveError && (
                <p role="alert" className="text-xs font-medium text-[#B42318]">
                  {saveError}
                </p>
              )}
            </div>

            <div className="pt-4 border-t border-[#E8E8EE] dark:border-[#3E1A28] space-y-3">
              <p className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-[#8F2246] dark:text-[#D6B08A]" />
                <span>Team Updates ({selected.comments.length})</span>
              </p>
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {selected.comments.length === 0 ? (
                  <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">No updates yet.</p>
                ) : (
                  selected.comments.map((c) => (
                    <div key={c.id} className="bento-soft p-3 text-xs sm:text-sm">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                          {c.authorName}
                        </span>
                        <span className="text-[#7E636C] dark:text-[#C2A4AE] font-mono">
                          {c.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="mt-1 text-[#583340] dark:text-[#DEC8CF]">{c.body}</p>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleAddComment} className="flex gap-2">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Add a note..."
                  className="flex-1 min-w-0 px-3.5 py-2 text-xs sm:text-sm rounded-full input-surface"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}
      </SlideOverDrawer>

      <SlideOverDrawer
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="New Project"
        subtitle="Create a client or internal project"
        icon={FolderKanban}
        tone="lavender"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-sm font-medium bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-project-form"
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full"
            >
              Create Project
            </button>
          </div>
        }
      >
        <form id="new-project-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              Project Name
            </label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. PayFlow Q4 Rollout"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Priority
            </label>
            <OptionPills
              value={form.priority}
              onChange={(priority) => setForm({ ...form, priority })}
              columns={4}
              items={[
                { value: 'low', label: 'Low', tone: 'sage' },
                { value: 'medium', label: 'Medium', tone: 'sand' },
                { value: 'high', label: 'High', tone: 'lavender' },
                { value: 'urgent', label: 'Urgent', tone: 'rose' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Client
              </label>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              >
                <option value="">Internal Project</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.businessName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DateRangeField
            idPrefix="project-new"
            label="Deadline"
            presets={[7, 14, 30]}
            start={form.startDate}
            end={form.deadline}
            onChange={({ start, end }) => setForm({ ...form, startDate: start, deadline: end })}
          />

          <MemberChips
            team={team}
            label="Assign team members"
            value={form.assigneeIds}
            onChange={(assigneeIds) => setForm({ ...form, assigneeIds })}
            hint="Everyone you pick gets an email and a notification."
          />

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              Scope
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Key deliverables and targets..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>
          {saveError && showCreate && (
            <p role="alert" className="text-xs font-medium text-[#B42318]">
              {saveError}
            </p>
          )}
        </form>
      </SlideOverDrawer>
    </div>
  );
}

export function TasksModule({
  onPerformTaskWithAi,
}: {
  onPerformTaskWithAi?: (task?: TaskItem | null) => void;
} = {}) {
  const { session, can } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [rules, setRules] = useState<RecurringTask[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [team, setTeam] = useState<Profile[]>([]);

  const [scope, setScope] = useState<'all' | 'mine' | 'recurring'>('all');
  const [layout, setLayout] = useState<'cards' | 'list' | 'kanban'>('cards');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [showNewTask, setShowNewTask] = useState(false);
  const [showNewRule, setShowNewRule] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    projectId: '',
    clientId: '',
    priority: 'medium' as PriorityLevel,
    startDate: '',
    dueDate: offsetIsoDate(7),
    assigneeId: session?.user.id || '',
    clientVisible: false,
  });
  const [taskError, setTaskError] = useState('');
  const [ruleForm, setRuleForm] = useState({
    title: '',
    description: '',
    cadence: 'weekly' as 'daily' | 'weekly' | 'monthly' | 'custom',
    intervalDays: 7,
    nextRunAt: '2026-11-30',
  });

  const load = async () => {
    if (!wsId) return;
    const isInternal = session?.activeMembership.roleKey !== 'client';
    const [tRes, pRes, cRes, rRes] = await Promise.all([
      apiRequest<{ tasks: TaskItem[] }>('/api/tasks', {}, wsId),
      apiRequest<{ projects: Project[] }>('/api/projects', {}, wsId),
      apiRequest<{ clients: Client[]; team: Profile[] }>('/api/clients', {}, wsId),
      isInternal
        ? apiRequest<{ rules: RecurringTask[] }>('/api/recurring', {}, wsId)
        : Promise.resolve({ rules: [] }),
    ]);
    setTasks(tRes.tasks);
    setProjects(pRes.projects);
    setClients(cRes.clients);
    setTeam(cRes.team);
    setRules(rRes.rules);
    setSelectedTaskId((prev) => {
      if (prev && tRes.tasks.some((x) => x.id === prev)) return prev;
      return tRes.tasks[0]?.id || null;
    });
  };

  useEffect(() => {
    void load();
  }, [wsId]);

  const visibleTasks =
    scope === 'mine'
      ? tasks.filter((t) => t.assigneeId === session?.user.id)
      : tasks;

  const selectedTask =
    visibleTasks.find((t) => t.id === selectedTaskId) || visibleTasks[0] || null;

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    setTaskError('');
    try {
      const res = await apiRequest<{ task: TaskItem }>(
        '/api/tasks',
        { method: 'POST', body: JSON.stringify(taskForm) },
        wsId
      );
      setShowNewTask(false);
      setTaskForm({
        title: '',
        description: '',
        projectId: '',
        clientId: '',
        priority: 'medium',
        startDate: '',
        dueDate: offsetIsoDate(7),
        assigneeId: session?.user.id || '',
        clientVisible: false,
      });
      setSelectedTaskId(res.task.id);
      await load();
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : 'Could not create the task.');
    }
  };

  const handleUpdateTask = async (id: string, patch: Partial<TaskItem>) => {
    if (!wsId) return;
    setTaskError('');
    try {
      await apiRequest(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }, wsId);
      await load();
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : 'Could not save the change.');
    }
  };

  const handleStatusChange = async (id: string, status: TaskStatus) => {
    if (!wsId) return;
    await apiRequest(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }, wsId);
    await load();
  };

  const handleDeleteTask = async (id: string) => {
    if (!wsId) return;
    await apiRequest(`/api/tasks/${id}`, { method: 'DELETE' }, wsId);
    await load();
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    await apiRequest('/api/recurring', { method: 'POST', body: JSON.stringify(ruleForm) }, wsId);
    setShowNewRule(false);
    setRuleForm({ title: '', description: '', cadence: 'weekly', intervalDays: 7, nextRunAt: '2026-11-30' });
    await load();
  };

  const handleTriggerRule = async (id: string) => {
    if (!wsId) return;
    await apiRequest(`/api/recurring/${id}/trigger`, { method: 'POST' }, wsId);
    await load();
  };

  const memberName = (id?: string) => team.find((m) => m.id === id)?.fullName || 'Workspace Team';
  const clientName = (id?: string) => clients.find((c) => c.id === id)?.businessName || 'Internal';

  const activeCards = visibleTasks.filter((t) => t.status !== 'completed');
  const completedCards = visibleTasks.filter((t) => t.status === 'completed');
  const avatars = [avatarAdmin, avatarTeam, avatarClient];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Today&apos;s Task
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
            {activeCards.length} active · {completedCards.length} completed
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs
            value={scope}
            onChange={setScope}
            items={[
              { value: 'all', label: 'All Tasks', tone: 'lavender' },
              { value: 'mine', label: 'My Tasks', tone: 'sky' },
              ...(session?.activeMembership.roleKey !== 'client'
                ? [{ value: 'recurring' as const, label: 'Recurring', count: rules.length, tone: 'sage' as const }]
                : []),
            ]}
          />
          {scope !== 'recurring' && (
            <SegmentedTabs
              value={layout}
              onChange={setLayout}
              items={[
                { value: 'cards', label: 'Cards', tone: 'sage' },
                { value: 'list', label: 'List', tone: 'sand' },
                { value: 'kanban', label: 'Kanban', tone: 'lavender' },
              ]}
            />
          )}
          {can('tasks.write') && (
            <button
              type="button"
              onClick={() => (scope === 'recurring' ? setShowNewRule(true) : setShowNewTask(true))}
              className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{scope === 'recurring' ? 'New Template' : 'New Task'}</span>
            </button>
          )}
        </div>
      </div>

      {scope === 'recurring' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rules.map((r) => (
            <div key={r.id} className="section-sage p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-mono font-semibold text-[#1D7A4E] dark:text-[#7CE0AD] uppercase">
                  {r.cadence} · Every {r.intervalDays}d
                </p>
                <p className="font-display text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mt-1">
                  {r.title}
                </p>
                <p className="text-sm text-[#3F6B54] dark:text-[#A5D9BE] mt-1">{r.description}</p>
                <p className="text-xs text-[#3F6B54] dark:text-[#A5D9BE] mt-2">
                  Next Run:{' '}
                  <span className="font-mono font-semibold text-[#143D29] dark:text-[#F0FBF5] tabular-nums">
                    {r.nextRunAt}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleTriggerRule(r.id)}
                className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center justify-center gap-2 self-start"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Generate Task</span>
              </button>
            </div>
          ))}
        </div>
      ) : layout === 'cards' ? (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">
          {/* Left 2x2 Pastel Task Cards */}
          <div className="space-y-6 min-w-0">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeCards.map((t, idx) => {
                const theme = TASK_CARD_THEMES[idx % TASK_CARD_THEMES.length];
                const isSelected = selectedTask?.id === t.id;
                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTaskId(t.id)}
                    className={`rounded-3xl p-5 flex flex-col justify-between gap-5 cursor-pointer transition-all min-h-[168px] ${theme.card} ${
                      isSelected ? `ring-2 ${theme.ring}` : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className={`text-base font-semibold leading-snug ${theme.title}`}>
                          {t.title}
                        </h3>
                        <p className={`text-xs mt-1 tabular-nums ${theme.sub}`}>
                          Due {formatDateRange(t.startDate, t.dueDate)} · {clientName(t.clientId)}
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/80 dark:bg-black/25 text-[11px] font-semibold capitalize text-[#583340] dark:text-[#DEC8CF] shrink-0">
                        {t.priority}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center -space-x-2">
                        <img
                          src={avatars[idx % avatars.length]}
                          alt={memberName(t.assigneeId)}
                          className="w-8 h-8 rounded-full object-cover ring-2 ring-white dark:ring-[#230D16]"
                        />
                        <img
                          src={avatars[(idx + 1) % avatars.length]}
                          alt="Collaborator"
                          className="w-8 h-8 rounded-full object-cover ring-2 ring-white dark:ring-[#230D16]"
                        />
                        <img
                          src={avatars[(idx + 2) % avatars.length]}
                          alt="Reviewer"
                          className="w-8 h-8 rounded-full object-cover ring-2 ring-white dark:ring-[#230D16]"
                        />
                      </div>

                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onPerformTaskWithAi?.(t)}
                          className="px-2.5 py-1.5 rounded-xl btn-ink text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          title="Have AI help perform this task"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>AI</span>
                        </button>
                        <div className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded-xl ${theme.capsule}`}>
                          {can('tasks.write') && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleStatusChange(
                                t.id,
                                t.status === 'completed' ? 'todo' : 'completed'
                              )
                            }
                            className="p-1.5 rounded-lg hover:bg-white/60 dark:hover:bg-black/20 transition-colors"
                            title="Mark complete"
                            aria-label="Mark task complete"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          )}
                          {can('tasks.write') && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteTask(t.id)}
                              className="p-1.5 rounded-lg hover:bg-white/60 dark:hover:bg-black/20 transition-colors"
                              title="Delete task"
                              aria-label="Delete task"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {can('tasks.write') && (
                <button
                  type="button"
                  onClick={() => setShowNewTask(true)}
                  className="rounded-3xl p-5 min-h-[168px] border-2 border-dashed border-[#D8D8E0] dark:border-[#4B2031] hover:border-[#8F2246] bg-white/70 dark:bg-[#1C0A11] flex flex-col items-center justify-center gap-2 text-[#70555E] hover:text-[#8F2246] transition-colors"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#FAF0F3] dark:bg-[#321420] flex items-center justify-center">
                    <Plus className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-semibold">Add New Task</span>
                </button>
              )}
            </div>

            {completedCards.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Completed ({completedCards.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {completedCards.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => setSelectedTaskId(t.id)}
                      className={`bento-card p-4 flex items-center justify-between gap-3 cursor-pointer opacity-80 hover:opacity-100 transition-all ${
                        selectedTask?.id === t.id ? 'ring-2 ring-[#1D7A4E]/40' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] line-through truncate">
                          {t.title}
                        </p>
                        <p className="text-xs text-[#7E636C] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
                          {memberName(t.assigneeId)} · {formatDateRange(t.startDate, t.dueDate)}
                        </p>
                      </div>
                      {can('tasks.write') ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleStatusChange(t.id, 'todo');
                          }}
                          className="px-2.5 py-1 rounded-full bg-[#EEF8F2] dark:bg-[#132C20] text-[#1D7A4E] dark:text-[#7CE0AD] text-[11px] font-semibold shrink-0"
                          title="Reopen task"
                        >
                          Done
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-[#EEF8F2] dark:bg-[#132C20] text-[#1D7A4E] dark:text-[#7CE0AD] text-[11px] font-semibold shrink-0">
                          Done
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Task Overview Inspector (Clean Normal Icons) */}
          <aside className="bento-card p-5 sm:p-6 space-y-6 xl:sticky xl:top-24 min-w-0">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#8F747D] dark:text-[#A68691]">
                Task Overview
              </p>
              <div className="flex items-center justify-between mt-3">
                <h2 className="text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Team
                </h2>
                <span className="px-2.5 py-1 rounded-xl bg-[#F4F0FD] dark:bg-[#24183B] text-xs font-semibold text-[#6842B5] dark:text-[#CBB5F7] tabular-nums">
                  {Math.max(3, team.length)}
                </span>
              </div>

              <div className="mt-4 space-y-3">
                {(team.length > 0
                  ? team.slice(0, 4)
                  : [
                      { id: '1', fullName: session?.user.fullName || 'Workspace Lead', jobTitle: 'Operations Lead' },
                      { id: '2', fullName: 'Tunde Balogun', jobTitle: 'Delivery Manager' },
                      { id: '3', fullName: 'Zainab Musa', jobTitle: 'Client Advisory' },
                    ]
                ).map((member, idx) => (
                  <div key={member.id} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={avatars[idx % avatars.length]}
                        alt={member.fullName}
                        className="w-9 h-9 rounded-full object-cover shrink-0 border border-[#E8E8EE] dark:border-[#441D2D]"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                          {member.fullName}
                        </p>
                        <p className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE] truncate">
                          {'jobTitle' in member && member.jobTitle ? member.jobTitle : 'Team Member'}
                        </p>
                      </div>
                    </div>
                    <span className="w-2 h-2 rounded-full bg-[#1D7A4E] shrink-0" />
                  </div>
                ))}
              </div>
            </div>

            {selectedTask ? (
              <div className="pt-5 border-t border-[#E8E8EE] dark:border-[#3E1A28] space-y-4">
                <div>
                  <h3 className="text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2] leading-snug">
                    {selectedTask.title}
                  </h3>
                  {can('tasks.write') && (
                    <div className="mt-2.5">
                      <select
                        value={selectedTask.status}
                        onChange={(e) =>
                          void handleStatusChange(selectedTask.id, e.target.value as TaskStatus)
                        }
                        className="w-full px-3 py-2 text-xs font-semibold rounded-xl input-surface capitalize"
                      >
                        {TASK_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            Status: {s.replace('_', ' ')}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onPerformTaskWithAi?.(selectedTask)}
                  className="w-full py-2.5 px-4 rounded-2xl btn-ink text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Perform with AI</span>
                </button>

                <div className="space-y-3.5">
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#FEF4E8] dark:bg-[#2F1E10] text-[#B86117] dark:text-[#F5B97C] flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">
                        {formatDateRange(selectedTask.startDate, selectedTask.dueDate)}
                      </p>
                      <p className="text-xs text-[#7E636C] dark:text-[#C2A4AE]">
                        {memberName(selectedTask.assigneeId)}
                      </p>
                    </div>
                  </div>

                  {can('tasks.write') && session?.activeMembership.roleKey !== 'client' && (
                    <div className="bento-soft p-3 space-y-3">
                      <AssigneeSelect
                        id={`task-assignee-${selectedTask.id}`}
                        label="Assigned to"
                        team={team}
                        value={selectedTask.assigneeId || ''}
                        onChange={(assigneeId) => void handleUpdateTask(selectedTask.id, { assigneeId })}
                      />
                      <DateRangeField
                        key={selectedTask.id}
                        idPrefix={`task-detail-${selectedTask.id}`}
                        label="Due"
                        start={selectedTask.startDate || ''}
                        end={selectedTask.dueDate}
                        onChange={({ start, end }) => {
                          if (!end) return;
                          void handleUpdateTask(selectedTask.id, { startDate: start, dueDate: end });
                        }}
                      />
                      {taskError && !showNewTask && (
                        <p role="alert" className="text-xs font-medium text-[#B42318]">
                          {taskError}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#FDF0F3] dark:bg-[#351422] text-[#B42348] dark:text-[#F8B4C6] flex items-center justify-center shrink-0">
                      <AlertCircle className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                        Priority
                      </p>
                      <p className="text-xs font-semibold capitalize text-[#B42348] dark:text-[#F8B4C6]">
                        {selectedTask.priority}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#F4F0FD] dark:bg-[#24183B] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center shrink-0">
                      <Info className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                        Notes
                      </p>
                      <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] leading-relaxed">
                        {selectedTask.description || 'Deliverable tracked inside your workspace.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#EEF8F2] dark:bg-[#132C20] text-[#1D7A4E] dark:text-[#7CE0AD] flex items-center justify-center shrink-0">
                      <Paperclip className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                        Scope
                      </p>
                      <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
                        {clientName(selectedTask.clientId)} ·{' '}
                        {selectedTask.clientVisible ? 'Client portal' : 'Internal'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#7E636C] dark:text-[#C2A4AE]">
                Select any task card to view details.
              </p>
            )}
          </aside>
        </div>
      ) : layout === 'list' ? (
        <div className="bento-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="table-head-surface border-b text-left text-xs text-[#70555E] dark:text-[#C2A4AE]">
                <tr>
                  <th className="py-3 px-4 sm:px-5 font-semibold">Task</th>
                  <th className="hidden md:table-cell py-3 px-4 sm:px-5 font-semibold">Assignee</th>
                  <th className="hidden sm:table-cell py-3 px-4 sm:px-5 font-semibold">Priority</th>
                  <th className="py-3 px-4 sm:px-5 font-semibold">Status</th>
                  <th className="hidden md:table-cell py-3 px-4 sm:px-5 font-semibold">Due</th>
                  <th className="py-3 px-4 sm:px-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826]">
                {visibleTasks.map((t) => (
                  <tr
                    key={t.id}
                    className="hover:bg-[#F7F7FA] dark:hover:bg-[#2E131E] transition-colors"
                  >
                    <td className="py-3.5 px-4 sm:px-5 min-w-0">
                      <p className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate max-w-[180px] sm:max-w-none">
                        {t.title}
                      </p>
                      <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-0.5">
                        {t.clientVisible ? 'Client portal' : 'Internal'}
                      </p>
                    </td>
                    <td className="hidden md:table-cell py-3.5 px-4 sm:px-5 text-sm text-[#2E0B18] dark:text-[#F8EFF2]">
                      {memberName(t.assigneeId)}
                    </td>
                    <td className="hidden sm:table-cell py-3.5 px-4 sm:px-5">
                      <StatusText
                        label={t.priority}
                        tone={
                          t.priority === 'urgent'
                            ? 'danger'
                            : t.priority === 'high'
                            ? 'warning'
                            : 'neutral'
                        }
                      />
                    </td>
                    <td className="py-3.5 px-4 sm:px-5">
                      <select
                        disabled={!can('tasks.write')}
                        value={t.status}
                        onChange={(e) => void handleStatusChange(t.id, e.target.value as TaskStatus)}
                        className="text-xs font-medium rounded-xl px-2.5 py-1.5 input-surface"
                      >
                        {TASK_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s.replace('_', ' ')}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="hidden md:table-cell py-3.5 px-4 sm:px-5 font-mono text-xs text-[#70555E] dark:text-[#C2A4AE] tabular-nums whitespace-nowrap">
                      {formatDateRange(t.startDate, t.dueDate)}
                    </td>
                    <td className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onPerformTaskWithAi?.(t)}
                          className="px-2.5 py-1.5 rounded-full bg-[#F4F0FD] hover:bg-[#EAE1FB] dark:bg-[#24183B] text-[#6842B5] dark:text-[#CBB5F7] text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">AI</span>
                        </button>
                        {can('tasks.write') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteTask(t.id)}
                            className="p-2 text-[#7E636C] hover:text-[#B42348]"
                            aria-label="Delete task"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="flex md:grid md:grid-cols-4 overflow-x-auto snap-x snap-mandatory gap-3.5 pb-2 no-scrollbar">
          {TASK_STATUSES.map((st) => {
            const list = visibleTasks.filter((t) => t.status === st);
            return (
              <div
                key={st}
                className="bento-soft p-3.5 min-h-[240px] min-w-[250px] md:min-w-0 snap-start shrink-0 md:shrink"
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs sm:text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] capitalize">
                    {st.replace('_', ' ')}
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] bento-card px-2.5 py-0.5 rounded-full">
                    {list.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {list.map((t) => (
                    <div key={t.id} className="bento-card p-3.5">
                      <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                        {t.title}
                      </p>
                      <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1.5">
                        {memberName(t.assigneeId)} · <span className="font-mono">{formatDateRange(t.startDate, t.dueDate)}</span>
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SlideOverDrawer
        open={showNewTask}
        onClose={() => setShowNewTask(false)}
        title="New Task"
        subtitle="Assign deliverable, priority, and due date"
        icon={ListTodo}
        tone="lavender"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewTask(false)}
              className="px-4 py-2 text-sm font-medium bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-task-form"
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full"
            >
              Create Task
            </button>
          </div>
        }
      >
        <form id="new-task-form" onSubmit={handleCreateTask} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              Task Title
            </label>
            <input
              required
              value={taskForm.title}
              onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
              placeholder="e.g. Finalize PayFlow Checklist"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Priority
            </label>
            <OptionPills
              value={taskForm.priority}
              onChange={(priority) => setTaskForm({ ...taskForm, priority })}
              columns={4}
              items={[
                { value: 'low', label: 'Low', tone: 'sage' },
                { value: 'medium', label: 'Medium', tone: 'sand' },
                { value: 'high', label: 'High', tone: 'lavender' },
                { value: 'urgent', label: 'Urgent', tone: 'rose' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Project
              </label>
              <select
                value={taskForm.projectId}
                onChange={(e) => setTaskForm({ ...taskForm, projectId: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              >
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Client
              </label>
              <select
                value={taskForm.clientId}
                onChange={(e) => setTaskForm({ ...taskForm, clientId: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              >
                <option value="">Internal</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.businessName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <AssigneeSelect
            id="new-task-assignee"
            team={team}
            value={taskForm.assigneeId}
            onChange={(assigneeId) => setTaskForm({ ...taskForm, assigneeId })}
          />

          <DateRangeField
            idPrefix="task-new"
            label="Due Date"
            start={taskForm.startDate}
            end={taskForm.dueDate}
            onChange={({ start, end }) => setTaskForm({ ...taskForm, startDate: start, dueDate: end })}
          />

          <ToggleSwitch
            checked={taskForm.clientVisible}
            onChange={(clientVisible) => setTaskForm({ ...taskForm, clientVisible })}
            label="Visible in Client Portal"
            hint="Clients can track updates on this task"
          />
          {taskError && showNewTask && (
            <p role="alert" className="text-xs font-medium text-[#B42318]">
              {taskError}
            </p>
          )}
        </form>
      </SlideOverDrawer>

      <SlideOverDrawer
        open={showNewRule}
        onClose={() => setShowNewRule(false)}
        title="New Recurring Workflow"
        subtitle="Automatically generate repeatable tasks"
        icon={Repeat}
        tone="sage"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewRule(false)}
              className="px-4 py-2 text-sm font-medium bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-rule-form"
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full"
            >
              Save Template
            </button>
          </div>
        }
      >
        <form id="new-rule-form" onSubmit={handleCreateRule} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              Workflow Title
            </label>
            <input
              required
              value={ruleForm.title}
              onChange={(e) => setRuleForm({ ...ruleForm, title: e.target.value })}
              placeholder="e.g. Monthly Retainer Review"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Cadence
            </label>
            <OptionPills
              value={ruleForm.cadence}
              onChange={(cadence) => {
                const days =
                  cadence === 'daily'
                    ? 1
                    : cadence === 'weekly'
                    ? 7
                    : cadence === 'monthly'
                    ? 30
                    : ruleForm.intervalDays;
                setRuleForm({ ...ruleForm, cadence, intervalDays: days });
              }}
              columns={2}
              items={[
                { value: 'daily', label: 'Daily', hint: 'Every 1 day', tone: 'sky' },
                { value: 'weekly', label: 'Weekly', hint: 'Every 7 days', tone: 'sage' },
                { value: 'monthly', label: 'Monthly', hint: 'Every 30 days', tone: 'lavender' },
                { value: 'custom', label: 'Custom', hint: 'Custom days', tone: 'sand' },
              ]}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Interval (Days)
              </label>
              <input
                type="number"
                min={1}
                value={ruleForm.intervalDays}
                onChange={(e) => setRuleForm({ ...ruleForm, intervalDays: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Next Run
              </label>
              <input
                type="date"
                value={ruleForm.nextRunAt}
                onChange={(e) => setRuleForm({ ...ruleForm, nextRunAt: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={ruleForm.description}
              onChange={(e) => setRuleForm({ ...ruleForm, description: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
