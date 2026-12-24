import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  Plus,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { useCurrency } from '../../context/CurrencyContext';
import type {
  Client,
  Invoice,
  OnboardingSubmission,
  Profile,
  Project,
  TaskItem,
} from '../../types/database';
import {
  EmptyState,
  SegmentedTabs,
  SlideOverDrawer,
  StatusText,
} from '../ui/StructuraMark';

const CLIENT_CARD_TINTS = [
  { box: 'section-sage', avatar: 'bg-[#1D7A4E] text-white', accent: 'text-[#1D7A4E] dark:text-[#7CE0AD]' },
  { box: 'section-lavender', avatar: 'bg-[#6842B5] text-white', accent: 'text-[#6842B5] dark:text-[#CBB5F7]' },
  { box: 'section-apricot', avatar: 'bg-[#C26318] text-white', accent: 'text-[#B86117] dark:text-[#F5B97C]' },
  { box: 'section-rose', avatar: 'bg-[#A5264F] text-white', accent: 'text-[#9E244D] dark:text-[#F4B4C8]' },
];

export function ClientsModule() {
  const { formatMoney, formatIn, convert, currency: displayCurrency } = useCurrency();
  const money = (n: number, from = 'NGN') => formatMoney(n, from, { compact: true });
  const moneyFull = (n: number, from = 'NGN') => formatMoney(n, from);
  const { session, can } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [clients, setClients] = useState<Client[]>([]);
  const [team, setTeam] = useState<Profile[]>([]);
  const [submissions, setSubmissions] = useState<OnboardingSubmission[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  const [subTab, setSubTab] = useState<'directory' | 'onboarding'>('directory');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);

  const [editingOnboarding, setEditingOnboarding] = useState<OnboardingSubmission | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [newForm, setNewForm] = useState({
    name: '',
    businessName: '',
    email: '',
    phone: '',
    website: '',
    businessDescription: '',
    businessGoals: '',
    priorities: '',
  });

  const loadAll = async () => {
    if (!wsId) return;
    const [cRes, oRes, pRes, tRes, iRes] = await Promise.all([
      apiRequest<{ clients: Client[]; team: Profile[] }>('/api/clients', {}, wsId),
      apiRequest<{ submissions: OnboardingSubmission[] }>('/api/onboarding', {}, wsId),
      apiRequest<{ projects: Project[] }>('/api/projects', {}, wsId),
      apiRequest<{ tasks: TaskItem[] }>('/api/tasks', {}, wsId),
      apiRequest<{ invoices: Invoice[] }>('/api/invoices', {}, wsId),
    ]);
    setClients(cRes.clients);
    setTeam(cRes.team);
    setSubmissions(oRes.submissions);
    setProjects(pRes.projects);
    setTasks(tRes.tasks);
    setInvoices(iRes.invoices);
    setSelectedClient((prev) =>
      prev ? cRes.clients.find((c) => c.id === prev.id) || null : null
    );
  };

  useEffect(() => {
    void loadAll();
  }, [wsId]);

  const filteredClients = clients.filter((c) => {
    const matchesSearch =
      c.businessName.toLowerCase().includes(search.toLowerCase()) ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.email.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    await apiRequest('/api/clients', { method: 'POST', body: JSON.stringify(newForm) }, wsId);
    setShowNewModal(false);
    setNewForm({
      name: '',
      businessName: '',
      email: '',
      phone: '',
      website: '',
      businessDescription: '',
      businessGoals: '',
      priorities: '',
    });
    await loadAll();
  };

  const handleArchiveToggle = async (client: Client) => {
    if (!wsId) return;
    const nextStatus = client.status === 'archived' ? 'active' : 'archived';
    await apiRequest(
      `/api/clients/${client.id}`,
      { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
      wsId
    );
    await loadAll();
  };

  const handleSaveOnboarding = async (submitFinal: boolean) => {
    if (!wsId || !editingOnboarding) return;
    await apiRequest(
      `/api/onboarding/${editingOnboarding.clientId}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          currentStep: editingOnboarding.currentStep,
          responses: editingOnboarding.responses,
          uploadedFiles: editingOnboarding.uploadedFiles,
          submitFinal,
        }),
      },
      wsId
    );
    setFeedback(submitFinal ? 'Submitted for review.' : 'Progress saved.');
    await loadAll();
  };

  const handleReviewDecision = async (
    submissionId: string,
    decision: 'approved' | 'changes_requested'
  ) => {
    if (!wsId) return;
    await apiRequest(
      `/api/onboarding/${submissionId}/review`,
      { method: 'POST', body: JSON.stringify({ decision, reviewerNotes: reviewNotes }) },
      wsId
    );
    setReviewNotes('');
    setEditingOnboarding(null);
    await loadAll();
  };

  const teamName = (id?: string) => team.find((m) => m.id === id)?.fullName || 'Unassigned';

  const activeCount = clients.filter((c) => c.status === 'active').length;
  const onboardingCount = clients.filter((c) => c.status === 'onboarding').length;
  const approvedPackets = submissions.filter((s) => s.status === 'approved').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Clients
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
            {activeCount} active · {onboardingCount} onboarding · {approvedPackets} verified
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs
            value={subTab}
            onChange={setSubTab}
            items={[
              { value: 'directory', label: 'Accounts', count: clients.length, tone: 'sage' },
              { value: 'onboarding', label: 'Onboarding', count: submissions.length, tone: 'lavender' },
            ]}
          />
          {can('clients.write') && (
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Client</span>
            </button>
          )}
        </div>
      </div>

      {/* Bigger Pastel Summary Boxes */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="section-sage p-5 flex items-center gap-4">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#1B3A2A] text-[#1D7A4E] dark:text-[#7CE0AD] flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-[#3F6B54] dark:text-[#A5D9BE]">Active Clients</p>
            <p className="text-2xl font-bold text-[#143D29] dark:text-[#F0FBF5] tabular-nums">
              {activeCount}
            </p>
          </div>
        </div>
        <div className="section-apricot p-5 flex items-center gap-4">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#3A2414] text-[#B86117] dark:text-[#F5B97C] flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-[#7A4B22] dark:text-[#E2BA94]">Onboarding</p>
            <p className="text-2xl font-bold text-[#472509] dark:text-[#FFF4E8] tabular-nums">
              {onboardingCount}
            </p>
          </div>
        </div>
        <div className="section-lavender p-5 flex items-center gap-4">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#2F214C] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-[#5A477D] dark:text-[#C4B5E3]">Verified Packets</p>
            <p className="text-2xl font-bold text-[#251547] dark:text-[#F6F2FF] tabular-nums">
              {approvedPackets}/{submissions.length}
            </p>
          </div>
        </div>
      </div>

      {subTab === 'directory' && (
        <>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#8B5E6E] absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search clients..."
                className="w-full pl-10 pr-4 py-2 text-sm input-surface rounded-full"
              />
            </div>
            <SegmentedTabs
              value={statusFilter}
              onChange={setStatusFilter}
              items={[
                { value: 'all', label: 'All', tone: 'rose' },
                { value: 'active', label: 'Active', tone: 'sage' },
                { value: 'onboarding', label: 'Onboarding', tone: 'sand' },
                { value: 'archived', label: 'Archived', tone: 'lavender' },
              ]}
            />
          </div>

          {filteredClients.length === 0 ? (
            <EmptyState
              title="No matching clients"
              description="Try another filter or add a client account."
              actionLabel={can('clients.write') ? 'Add Client' : undefined}
              onAction={() => setShowNewModal(true)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredClients.map((c, idx) => {
                const tint = CLIENT_CARD_TINTS[idx % CLIENT_CARD_TINTS.length];
                const projCount = projects.filter((p) => p.clientId === c.id).length;
                const taskCount = tasks.filter((t) => t.clientId === c.id).length;

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClient(c)}
                    className={`${tint.box} p-6 text-left flex flex-col justify-between gap-5 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(46,11,24,0.07)] transition-all min-h-[182px]`}
                  >
                    <div className="flex items-start justify-between gap-3 w-full">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-11 h-11 rounded-2xl font-display font-bold text-sm flex items-center justify-center shrink-0 ${tint.avatar}`}
                        >
                          {c.businessName.slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                            {c.businessName}
                          </h3>
                          <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">
                            {c.name}
                          </p>
                        </div>
                      </div>
                      <StatusText
                        label={c.status}
                        tone={
                          c.status === 'active'
                            ? 'success'
                            : c.status === 'onboarding'
                            ? 'warning'
                            : 'neutral'
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs pt-2 border-t border-black/5 dark:border-white/10 w-full">
                      <span className={`font-semibold tabular-nums ${tint.accent}`}>
                        {projCount} projects · {taskCount} tasks
                      </span>
                      <span className="text-[#70555E] dark:text-[#C2A4AE] font-medium">
                        View profile →
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {subTab === 'onboarding' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {submissions.map((sub) => {
            const client = clients.find((c) => c.id === sub.clientId);
            const pct = Math.round((sub.currentStep / 4) * 100);
            const boxClass =
              sub.status === 'approved'
                ? 'section-sage'
                : sub.status === 'submitted'
                ? 'section-lavender'
                : 'section-apricot';
            return (
              <div key={sub.id} className={`${boxClass} p-6 flex flex-col justify-between gap-4`}>
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono font-semibold text-[#70555E] dark:text-[#C2A4AE]">
                        Step {sub.currentStep}/4 · {sub.uploadedFiles.length} docs
                      </p>
                      <h3 className="mt-1 font-display text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                        {client?.businessName || 'Client'}
                      </h3>
                    </div>
                    <StatusText
                      label={sub.status.replace('_', ' ')}
                      tone={
                        sub.status === 'approved'
                          ? 'success'
                          : sub.status === 'submitted'
                          ? 'info'
                          : 'warning'
                      }
                    />
                  </div>
                  <div className="h-2 bg-white/80 dark:bg-black/25 rounded-full overflow-hidden">
                    <div className="h-full bg-[#6F1634] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setEditingOnboarding(JSON.parse(JSON.stringify(sub)));
                      setReviewNotes(sub.reviewerNotes || '');
                    }}
                    className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full whitespace-nowrap"
                  >
                    Open Packet
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Click-to-Inspect Client 360° Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedClient)}
        onClose={() => setSelectedClient(null)}
        title={selectedClient?.businessName || 'Client Profile'}
        subtitle={selectedClient ? `${selectedClient.name} · ${selectedClient.email}` : ''}
        icon={Users}
        tone="sage"
        maxWidth="sm:max-w-lg"
        footer={
          selectedClient && can('clients.write') ? (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleArchiveToggle(selectedClient)}
                className="px-4 py-2 text-xs sm:text-sm font-semibold bento-soft rounded-full text-[#8F2246] dark:text-[#D6B08A]"
              >
                {selectedClient.status === 'archived' ? 'Restore Client' : 'Archive Client'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="px-5 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full"
              >
                Done
              </button>
            </div>
          ) : undefined
        }
      >
        {selectedClient && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="section-lavender p-4">
                <p className="text-xs text-[#5A477D] dark:text-[#C4B5E3]">Projects</p>
                <p className="font-mono text-2xl font-bold text-[#251547] dark:text-[#F6F2FF] tabular-nums mt-0.5">
                  {projects.filter((p) => p.clientId === selectedClient.id).length}
                </p>
              </div>
              <div className="section-apricot p-4">
                <p className="text-xs text-[#7A4B22] dark:text-[#E2BA94]">Tasks</p>
                <p className="font-mono text-2xl font-bold text-[#472509] dark:text-[#FFF4E8] tabular-nums mt-0.5">
                  {tasks.filter((t) => t.clientId === selectedClient.id).length}
                </p>
              </div>
            </div>

            <div className="section-cream p-4 space-y-1.5 text-sm">
              <p className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A]">Account Lead</p>
              <p className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                {teamName(selectedClient.assignedMemberId)}
              </p>
              {selectedClient.website && (
                <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">{selectedClient.website}</p>
              )}
            </div>

            <div className="bento-soft p-4 space-y-1.5">
              <p className="text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE]">Business Goals</p>
              <p className="text-sm text-[#2E0B18] dark:text-[#E7D5DB] leading-relaxed">
                {selectedClient.businessGoals || 'No goals recorded.'}
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE] mb-2">
                Invoices ({displayCurrency})
              </p>
              <div className="space-y-2">
                {invoices.filter((i) => i.clientId === selectedClient.id).length === 0 ? (
                  <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">No invoices yet.</p>
                ) : (
                  invoices
                    .filter((i) => i.clientId === selectedClient.id)
                    .map((i) => (
                      <div
                        key={i.id}
                        className="bento-soft px-3.5 py-2.5 flex items-center justify-between text-xs font-mono"
                      >
                        <span className="font-bold text-[#2E0B18] dark:text-[#F8EFF2]">
                          {i.invoiceNumber}
                        </span>
                        <span className="font-bold text-[#1D7A4E] dark:text-[#7CE0AD] tabular-nums">
                          {moneyFull(i.totalAmount, i.currency)} · {i.status}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* Multi-Step Onboarding Drawer */}
      <SlideOverDrawer
        open={Boolean(editingOnboarding)}
        onClose={() => setEditingOnboarding(null)}
        title="Onboarding Packet"
        subtitle="4-Step intake & partner sign-off"
        icon={ClipboardCheck}
        tone="lavender"
        maxWidth="sm:max-w-xl"
        footer={
          editingOnboarding && (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => void handleSaveOnboarding(false)}
                className="px-4 py-2 text-xs sm:text-sm font-semibold bento-soft rounded-full"
              >
                Save Progress
              </button>
              <button
                type="button"
                onClick={() => void handleSaveOnboarding(true)}
                className="px-5 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full"
              >
                Submit
              </button>
            </div>
          )
        }
      >
        {editingOnboarding && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { step: 1, label: '1. Overview' },
                { step: 2, label: '2. Goals' },
                { step: 3, label: '3. Assets' },
                { step: 4, label: '4. Review' },
              ].map((s) => {
                const active = editingOnboarding.currentStep === s.step;
                return (
                  <button
                    key={s.step}
                    type="button"
                    onClick={() => setEditingOnboarding({ ...editingOnboarding, currentStep: s.step })}
                    className={`py-2 px-3 text-xs sm:text-sm font-semibold rounded-xl border text-center transition-colors ${
                      active
                        ? 'bg-[#F4F0FD] text-[#6842B5] border-[#DFD5F6] dark:bg-[#24183B] dark:text-[#D5C2FB]'
                        : 'input-surface'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>

            {editingOnboarding.currentStep === 1 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                    Company Overview
                  </label>
                  <textarea
                    rows={3}
                    value={editingOnboarding.responses.companyOverview}
                    onChange={(e) =>
                      setEditingOnboarding({
                        ...editingOnboarding,
                        responses: { ...editingOnboarding.responses, companyOverview: e.target.value },
                      })
                    }
                    className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                    Target Market
                  </label>
                  <input
                    value={editingOnboarding.responses.targetAudience}
                    onChange={(e) =>
                      setEditingOnboarding({
                        ...editingOnboarding,
                        responses: { ...editingOnboarding.responses, targetAudience: e.target.value },
                      })
                    }
                    className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
                  />
                </div>
              </div>
            )}

            {editingOnboarding.currentStep === 2 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                    Primary Goals
                  </label>
                  <textarea
                    rows={3}
                    value={editingOnboarding.responses.primaryGoals}
                    onChange={(e) =>
                      setEditingOnboarding({
                        ...editingOnboarding,
                        responses: { ...editingOnboarding.responses, primaryGoals: e.target.value },
                      })
                    }
                    className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                    Key Deliverables
                  </label>
                  <input
                    value={editingOnboarding.responses.keyDeliverables}
                    onChange={(e) =>
                      setEditingOnboarding({
                        ...editingOnboarding,
                        responses: { ...editingOnboarding.responses, keyDeliverables: e.target.value },
                      })
                    }
                    className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
                  />
                </div>
              </div>
            )}

            {editingOnboarding.currentStep === 3 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                    Stakeholders
                  </label>
                  <input
                    value={editingOnboarding.responses.technicalContacts}
                    onChange={(e) =>
                      setEditingOnboarding({
                        ...editingOnboarding,
                        responses: { ...editingOnboarding.responses, technicalContacts: e.target.value },
                      })
                    }
                    className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                    Brand Assets URL
                  </label>
                  <input
                    value={editingOnboarding.responses.brandGuidelinesUrl}
                    onChange={(e) =>
                      setEditingOnboarding({
                        ...editingOnboarding,
                        responses: { ...editingOnboarding.responses, brandGuidelinesUrl: e.target.value },
                      })
                    }
                    className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
                  />
                </div>
                <div className="pt-2">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                      Documents
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingOnboarding({
                          ...editingOnboarding,
                          uploadedFiles: [
                            ...editingOnboarding.uploadedFiles,
                            {
                              name: `Appendix_${editingOnboarding.uploadedFiles.length + 1}.pdf`,
                              sizeLabel: '1.1 MB',
                              uploadedAt: new Date().toISOString().slice(0, 10),
                            },
                          ],
                        })
                      }
                      className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] inline-flex items-center gap-1"
                    >
                      <FileUp className="w-4 h-4" />
                      <span>Attach</span>
                    </button>
                  </div>
                  <ul className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826] bento-soft text-xs">
                    {editingOnboarding.uploadedFiles.map((f, idx) => (
                      <li key={idx} className="px-3.5 py-2.5 flex items-center justify-between">
                        <span className="font-mono text-[#2E0B18] dark:text-[#F8EFF2] truncate pr-2">
                          {f.name}
                        </span>
                        <span className="text-[#70555E] dark:text-[#C2A4AE] shrink-0">{f.sizeLabel}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {editingOnboarding.currentStep === 4 && (
              <div className="space-y-4">
                <div className="bento-soft p-4 text-sm space-y-2">
                  <p>
                    <strong className="text-[#2E0B18] dark:text-[#F8EFF2]">Status:</strong>{' '}
                    <span className="capitalize">{editingOnboarding.status.replace('_', ' ')}</span>
                  </p>
                  <p>
                    <strong className="text-[#2E0B18] dark:text-[#F8EFF2]">Goals:</strong>{' '}
                    {editingOnboarding.responses.primaryGoals || '—'}
                  </p>
                </div>

                {can('clients.write') && (
                  <div className="pt-2 border-t border-[#E8E8EE] dark:border-[#3E1A28] space-y-3">
                    <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                      Review Notes
                    </label>
                    <textarea
                      rows={2}
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleReviewDecision(editingOnboarding.id, 'approved')}
                        className="px-4 py-2 text-xs sm:text-sm font-semibold bg-[#1D7A4E] hover:bg-[#16603D] text-white rounded-full inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleReviewDecision(editingOnboarding.id, 'changes_requested')
                        }
                        className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full"
                      >
                        Request Info
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {feedback && (
              <p className="text-sm font-semibold text-[#1D7A4E] dark:text-[#7CE0AD]">{feedback}</p>
            )}
          </div>
        )}
      </SlideOverDrawer>

      {/* Add New Client Drawer */}
      <SlideOverDrawer
        open={showNewModal}
        onClose={() => setShowNewModal(false)}
        title="Add Client"
        subtitle="Create account and start onboarding"
        icon={Users}
        tone="rose"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewModal(false)}
              className="px-4 py-2 text-sm font-semibold bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-client-form"
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full"
            >
              Create Client
            </button>
          </div>
        }
      >
        <form id="new-client-form" onSubmit={handleCreateClient} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Business Name
              </label>
              <input
                required
                value={newForm.businessName}
                onChange={(e) => setNewForm({ ...newForm, businessName: e.target.value })}
                placeholder="PayFlow Ltd"
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Primary Contact
              </label>
              <input
                required
                value={newForm.name}
                onChange={(e) => setNewForm({ ...newForm, name: e.target.value })}
                placeholder="Chidinma Eze"
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Email
              </label>
              <input
                type="email"
                required
                value={newForm.email}
                onChange={(e) => setNewForm({ ...newForm, email: e.target.value })}
                placeholder="ops@company.ng"
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Website
              </label>
              <input
                value={newForm.website}
                onChange={(e) => setNewForm({ ...newForm, website: e.target.value })}
                placeholder="https://company.ng"
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Goals
            </label>
            <textarea
              rows={3}
              value={newForm.businessGoals}
              onChange={(e) => setNewForm({ ...newForm, businessGoals: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
