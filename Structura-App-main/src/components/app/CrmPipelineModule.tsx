import React, { useEffect, useState } from 'react';
import {
  ArrowRightCircle,
  Award,
  Layers,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { useCurrency } from '../../context/CurrencyContext';
import type { Lead, PipelineStage } from '../../types/database';
import {
  OptionPills,
  SegmentedTabs,
  SlideOverDrawer,
} from '../ui/StructuraMark';

const STAGES: { key: PipelineStage; label: string; tint: string; badge: string }[] = [
  { key: 'new_lead', label: 'New Lead', tint: 'section-lavender', badge: 'text-[#6842B5] dark:text-[#CBB5F7]' },
  { key: 'contacted', label: 'Contacted', tint: 'section-cream', badge: 'text-[#6E4B3A] dark:text-[#E5CEBE]' },
  { key: 'qualified', label: 'Qualified', tint: 'section-apricot', badge: 'text-[#B86117] dark:text-[#F5B97C]' },
  { key: 'proposal', label: 'Proposal', tint: 'section-rose', badge: 'text-[#9E244D] dark:text-[#F4B4C8]' },
  { key: 'negotiation', label: 'Negotiation', tint: 'section-lavender', badge: 'text-[#6842B5] dark:text-[#CBB5F7]' },
  { key: 'won', label: 'Won', tint: 'section-sage', badge: 'text-[#1D7A4E] dark:text-[#7CE0AD]' },
  { key: 'lost', label: 'Lost', tint: 'section-cream', badge: 'text-[#70555E] dark:text-[#C2A4AE]' },
];

/** Round to two significant figures so presets read as clean numbers in any currency. */
function niceRound(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

export function CrmPipelineModule() {
  const { formatMoney, formatIn, convert, currency: displayCurrency } = useCurrency();
  const money = (n: number, from = 'NGN') => formatMoney(n, from, { compact: true });
  const moneyFull = (n: number, from = 'NGN') => formatMoney(n, from);
  const { session, can } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [leads, setLeads] = useState<Lead[]>([]);
  const [view, setView] = useState<'kanban' | 'cards'>('kanban');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({
    contactName: '',
    companyName: '',
    email: '',
    dealValue: '',
    stage: 'new_lead' as PipelineStage,
    followUpDate: '2026-11-29',
    notes: '',
  });

  const load = async () => {
    if (!wsId) return;
    const data = await apiRequest<{ leads: Lead[] }>('/api/crm/leads', {}, wsId);
    setLeads(data.leads);
    setSelectedLead((prev) => (prev ? data.leads.find((l) => l.id === prev.id) || null : null));
  };

  useEffect(() => {
    void load();
  }, [wsId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    const created = await apiRequest<{ lead: Lead }>(
      '/api/crm/leads',
      {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          // Typed in the viewer's currency; stored in the base currency.
          dealValue: Math.round(convert(Number(form.dealValue || 0), displayCurrency, 'NGN')),
        }),
      },
      wsId
    );
    setShowCreate(false);
    setForm({
      contactName: '',
      companyName: '',
      email: '',
      dealValue: '',
      stage: 'new_lead',
      followUpDate: '2026-11-29',
      notes: '',
    });
    if (created?.lead) setSelectedLead(created.lead);
    await load();
  };

  const handleStageChange = async (leadId: string, stage: PipelineStage) => {
    if (!wsId) return;
    const res = await apiRequest<{ lead: Lead }>(
      `/api/crm/leads/${leadId}`,
      { method: 'PATCH', body: JSON.stringify({ stage }) },
      wsId
    );
    if (selectedLead?.id === leadId && res?.lead) setSelectedLead(res.lead);
    await load();
  };

  const handleConvertToClient = async (lead: Lead) => {
    if (!wsId) return;
    await apiRequest(`/api/crm/leads/${lead.id}/convert`, { method: 'POST' }, wsId);
    setNotice(`${lead.companyName} converted to an active client.`);
    await load();
  };

  const activeLeads = leads.filter((l) => l.stage !== 'lost');
  const totalPipeline = activeLeads.reduce((sum, l) => sum + l.dealValue, 0);
  const lateStageValue = leads
    .filter((l) => l.stage === 'proposal' || l.stage === 'negotiation')
    .reduce((sum, l) => sum + l.dealValue, 0);
  const wonLeads = leads.filter((l) => l.stage === 'won');
  const wonValue = wonLeads.reduce((sum, l) => sum + l.dealValue, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Sales Pipeline
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
            {activeLeads.length} active deals · {money(totalPipeline)} total value
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs
            value={view}
            onChange={setView}
            items={[
              { value: 'kanban', label: 'Stages', tone: 'lavender' },
              { value: 'cards', label: 'All Deals', tone: 'sage' },
            ]}
          />
          {can('crm.write') && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New Deal</span>
            </button>
          )}
        </div>
      </div>

      {/* Bigger Pastel KPI Boxes */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="section-lavender p-5 flex items-center gap-4">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#2F214C] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#5A477D] dark:text-[#C4B5E3]">Active Pipeline</p>
            <p className="text-xl font-bold text-[#251547] dark:text-[#F6F2FF] tabular-nums truncate">
              {money(totalPipeline)}
            </p>
          </div>
        </div>
        <div className="section-apricot p-5 flex items-center gap-4">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#3A2414] text-[#B86117] dark:text-[#F5B97C] flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#7A4B22] dark:text-[#E2BA94]">Late Stage</p>
            <p className="text-xl font-bold text-[#472509] dark:text-[#FFF4E8] tabular-nums truncate">
              {money(lateStageValue)}
            </p>
          </div>
        </div>
        <div className="section-sage p-5 flex items-center gap-4">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#1B3A2A] text-[#1D7A4E] dark:text-[#7CE0AD] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#3F6B54] dark:text-[#A5D9BE]">Won Value</p>
            <p className="text-xl font-bold text-[#143D29] dark:text-[#F0FBF5] tabular-nums truncate">
              {money(wonValue)}
            </p>
          </div>
        </div>
      </div>

      {notice && (
        <div className="px-5 py-3.5 section-sage text-[#143D29] dark:text-[#F0FBF5] text-sm font-medium flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {view === 'kanban' ? (
        <div className="flex lg:grid lg:grid-cols-3 gap-4 overflow-x-auto snap-x snap-mandatory pb-2 no-scrollbar">
          {STAGES.filter((s) => s.key !== 'lost').map((st) => {
            const items = leads.filter((l) => l.stage === st.key);
            const stageSum = items.reduce((s, x) => s + x.dealValue, 0);
            return (
              <div
                key={st.key}
                className={`${st.tint} p-4 flex flex-col min-h-[240px] min-w-[270px] lg:min-w-0 snap-start shrink-0 lg:shrink`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                    {st.label}
                  </span>
                  <span className={`font-mono text-xs font-bold bg-white/85 dark:bg-black/25 px-2.5 py-0.5 rounded-full tabular-nums ${st.badge}`}>
                    {items.length}
                  </span>
                </div>
                <p className="font-mono text-xs text-[#70555E] dark:text-[#C2A4AE] mb-3.5 tabular-nums">
                  {money(stageSum)}
                </p>
                <div className="space-y-3 flex-1">
                  {items.map((lead) => (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => setSelectedLead(lead)}
                      className="w-full text-left bg-white/95 dark:bg-[#230D16] border border-white dark:border-[#3E1A28] rounded-2xl p-4 shadow-xs hover:-translate-y-0.5 transition-all"
                    >
                      <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                        {lead.companyName}
                      </p>
                      <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate mt-0.5">
                        {lead.contactName}
                      </p>
                      <p className={`mt-2.5 text-sm font-bold tabular-nums ${st.badge}`}>
                        {moneyFull(lead.dealValue)}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {leads.map((l) => {
            const st = STAGES.find((s) => s.key === l.stage) || STAGES[0];
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelectedLead(l)}
                className={`${st.tint} p-6 text-left flex flex-col justify-between gap-4 hover:-translate-y-0.5 transition-all min-h-[168px]`}
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                      {l.companyName}
                    </h3>
                    <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">
                      {l.contactName}
                    </p>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full bg-white/85 dark:bg-black/25 text-[11px] font-semibold shrink-0 ${st.badge}`}>
                    {st.label}
                  </span>
                </div>
                <div className="flex items-center justify-between w-full pt-2 border-t border-black/5 dark:border-white/10">
                  <span className={`font-mono text-base font-bold tabular-nums ${st.badge}`}>
                    {moneyFull(l.dealValue)}
                  </span>
                  <span className="text-xs text-[#70555E] dark:text-[#C2A4AE] font-mono">
                    {l.followUpDate}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Click-to-Inspect Deal SlideOverDrawer */}
      <SlideOverDrawer
        open={Boolean(selectedLead)}
        onClose={() => setSelectedLead(null)}
        title={selectedLead?.companyName || 'Deal Details'}
        subtitle={selectedLead ? `${selectedLead.contactName} · ${selectedLead.email}` : ''}
        icon={TrendingUp}
        tone="lavender"
        footer={
          selectedLead && !selectedLead.convertedClientId && can('clients.write') ? (
            <button
              type="button"
              onClick={() => void handleConvertToClient(selectedLead)}
              className="w-full py-2.5 text-sm font-semibold btn-ink rounded-full inline-flex items-center justify-center gap-2"
            >
              <ArrowRightCircle className="w-4 h-4" />
              <span>Convert to Active Client</span>
            </button>
          ) : undefined
        }
      >
        {selectedLead && (
          <div className="space-y-5">
            <div className="section-sage p-5">
              <p className="text-xs font-semibold text-[#3F6B54] dark:text-[#A5D9BE]">
                Deal Value
              </p>
              <p className="font-mono text-2xl font-bold text-[#143D29] dark:text-[#F0FBF5] tabular-nums mt-1">
                {moneyFull(selectedLead.dealValue)}
              </p>
              <p className="text-xs text-[#3F6B54] dark:text-[#A5D9BE] mt-1 font-mono">
                Follow-up: {selectedLead.followUpDate}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Pipeline Stage
              </label>
              <select
                value={selectedLead.stage}
                onChange={(e) => void handleStageChange(selectedLead.id, e.target.value as PipelineStage)}
                className="w-full px-3.5 py-2.5 text-sm font-semibold input-surface rounded-xl"
              >
                {STAGES.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="bento-soft p-4 text-sm space-y-1">
              <p className="text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE]">Notes</p>
              <p className="text-[#2E0B18] dark:text-[#E7D5DB]">
                {selectedLead.notes || 'No notes recorded.'}
              </p>
            </div>

            {selectedLead.convertedClientId && (
              <div className="section-sage p-3.5 text-center text-sm font-semibold text-[#1D7A4E] dark:text-[#7CE0AD]">
                Converted to Active Client Account
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>

      {/* New Deal Drawer */}
      <SlideOverDrawer
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="New Deal"
        subtitle="Add an opportunity to your pipeline"
        icon={TrendingUp}
        tone="sand"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-sm font-semibold bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-lead-form"
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full"
            >
              Add Deal
            </button>
          </div>
        }
      >
        <form id="create-lead-form" onSubmit={handleCreate} className="space-y-4">
          <div className="section-apricot p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[#7A4B22] dark:text-[#E2BA94]">Deal Size</p>
              <p className="text-xl font-bold text-[#472509] dark:text-[#FFF4E8] tabular-nums">
                {formatIn(Number(form.dealValue || 0), displayCurrency)}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 justify-end">
              {[500000, 1500000, 3500000, 7500000].map((ngn) => niceRound(convert(ngn, 'NGN', displayCurrency))).map(String).map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setForm({ ...form, dealValue: amt })}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-full transition-colors ${
                    form.dealValue === amt
                      ? 'bg-[#C26318] text-white'
                      : 'bg-white/85 dark:bg-[#3A2414] text-[#7A4B22] dark:text-[#F5B97C]'
                  }`}
                >
                  {formatIn(Number(amt), displayCurrency, { compact: true })}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Company
              </label>
              <input
                required
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                placeholder="Northwind Energy Partners"
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Contact
              </label>
              <input
                required
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                placeholder="Ngozi Okafor"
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
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="alex@northwind.com"
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
                Deal Value ({displayCurrency})
              </label>
              <input
                type="number"
                required
                value={form.dealValue}
                onChange={(e) => setForm({ ...form, dealValue: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Stage
            </label>
            <OptionPills
              columns={3}
              value={form.stage}
              onChange={(stage) => setForm({ ...form, stage })}
              items={[
                { value: 'new_lead', label: 'New Lead', tone: 'lavender' },
                { value: 'contacted', label: 'Contacted', tone: 'sky' },
                { value: 'qualified', label: 'Qualified', tone: 'sand' },
                { value: 'proposal', label: 'Proposal', tone: 'rose' },
                { value: 'negotiation', label: 'Negotiation', tone: 'rose' },
                { value: 'won', label: 'Won', tone: 'sage' },
              ]}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Follow-up Date
            </label>
            <input
              type="date"
              value={form.followUpDate}
              onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Notes
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
