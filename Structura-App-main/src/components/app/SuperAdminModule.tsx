import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Check,
  CreditCard,
  Mail,
  Palette,
  Plus,
  Receipt,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { useCurrency } from '../../context/CurrencyContext';
import type {
  AuditLog,
  ContactInquiry,
  PaymentTransaction,
  PlanFeatureFlags,
  PlanFeatureKey,
  PricingPlan,
  SuperAdminTenantSummary,
} from '../../types/database';
import {
  OptionPills,
  SlideOverDrawer,
  StatusText,
  ToggleSwitch,
} from '../ui/StructuraMark';

interface SuperAdminOverviewResponse {
  metrics: {
    totalCompanies: number;
    activeSubscriptions: number;
    platformMrr: number;
    totalUsers: number;
    totalClients: number;
    totalTenantRevenue: number;
    pendingInquiries: number;
  };
  tenants: SuperAdminTenantSummary[];
  plans: PricingPlan[];
  inquiries: ContactInquiry[];
  transactions?: PaymentTransaction[];
  recentAuditLogs: AuditLog[];
}

const FEATURE_META: { key: PlanFeatureKey; label: string; hint: string }[] = [
  { key: 'aiAssistant', label: 'AI Task Assistant', hint: 'Gemini execution & day prioritization' },
  { key: 'crmPipeline', label: 'CRM Sales Pipeline', hint: 'Lead stages & deal conversion' },
  { key: 'analytics', label: 'Analytics & CSV Exports', hint: 'Executive dashboards & reports' },
  { key: 'proInvoicing', label: 'Pro Custom Invoicing', hint: 'Custom PNG/PDF templates & bank info' },
  { key: 'customBranding', label: 'Custom Brand & Logo', hint: 'Workspace theme color & custom logo' },
  { key: 'customRoles', label: 'Custom Team Roles', hint: 'Granular RBAC permissions' },
];

const BRAND_SWATCHES = ['#6F1634', '#1D7A4E', '#C26318', '#5B39A8', '#1E5B88', '#33333D'];

interface CompanyEditState {
  workspaceId: string;
  name: string;
  industry: string;
  address: string;
  website: string;
  billingEmail: string;
  brandColor: string;
  logoUrl: string;
  planId: string;
  billingCycle: 'monthly' | 'annual';
  subscriptionStatus: 'active' | 'past_due' | 'cancelled';
  featureOverrides: Partial<PlanFeatureFlags>;
}

export function SuperAdminModule({
  activeSection,
  onInspectWorkspace,
}: {
  activeSection: 'sa_overview' | 'sa_companies' | 'sa_plans' | 'sa_payments' | 'sa_support' | 'sa_inquiries';
  onInspectWorkspace: (workspaceId: string) => Promise<void>;
}) {
  const { formatMoney, formatIn, convert, currency: displayCurrency } = useCurrency();
  const money = (n: number, from = 'NGN') => formatMoney(n, from, { compact: true });
  const moneyFull = (n: number, from = 'NGN') => formatMoney(n, from);
  const { refreshSession } = useAuth();
  const [data, setData] = useState<SuperAdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showProvision, setShowProvision] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PricingPlan | null>(null);
  const [editingCompany, setEditingCompany] = useState<CompanyEditState | null>(null);
  const [savingCompany, setSavingCompany] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [companyForm, setCompanyForm] = useState({
    companyName: '',
    industry: 'Management & Strategy Consulting',
    address: '',
    ownerName: '',
    ownerEmail: '',
    planId: 'plan_operations',
    billingCycle: 'annual' as 'monthly' | 'annual',
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<SuperAdminOverviewResponse>('/api/superadmin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleProvisionCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/superadmin/workspaces', {
      method: 'POST',
      body: JSON.stringify(companyForm),
    });
    setShowProvision(false);
    setNotice(`Provisioned ${companyForm.companyName} cleanly.`);
    setCompanyForm({
      companyName: '',
      industry: 'Management & Strategy Consulting',
      address: '',
      ownerName: '',
      ownerEmail: '',
      planId: 'plan_operations',
      billingCycle: 'annual',
    });
    await Promise.all([load(), refreshSession()]);
  };

  const openCompanyManager = (t: SuperAdminTenantSummary) => {
    setEditingCompany({
      workspaceId: t.workspace.id,
      name: t.workspace.name,
      industry: t.workspace.industry || '',
      address: t.workspace.address || '',
      website: t.workspace.website || '',
      billingEmail: t.workspace.billingEmail || '',
      brandColor: t.workspace.brandColor || '',
      logoUrl: t.workspace.logoUrl || '',
      planId: t.subscription?.planId || 'plan_foundation',
      billingCycle: t.subscription?.billingCycle || 'monthly',
      subscriptionStatus: t.subscription?.status || 'active',
      featureOverrides: { ...(t.workspace.featureOverrides || {}) },
    });
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCompany) return;
    setSavingCompany(true);
    try {
      await apiRequest(`/api/superadmin/workspaces/${editingCompany.workspaceId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingCompany.name,
          industry: editingCompany.industry,
          address: editingCompany.address,
          website: editingCompany.website,
          billingEmail: editingCompany.billingEmail,
          brandColor: editingCompany.brandColor || '',
          logoUrl: editingCompany.logoUrl || '',
          planId: editingCompany.planId,
          billingCycle: editingCompany.billingCycle,
          subscriptionStatus: editingCompany.subscriptionStatus,
          featureOverrides: editingCompany.featureOverrides,
        }),
      });
      setNotice(`Saved all settings, plan & overrides for ${editingCompany.name}.`);
      setEditingCompany(null);
      await Promise.all([load(), refreshSession()]);
    } finally {
      setSavingCompany(false);
    }
  };

  const handleUpdateSubscription = async (
    workspaceId: string,
    patch: { planId?: string; status?: 'active' | 'past_due' | 'cancelled' }
  ) => {
    await apiRequest(`/api/superadmin/workspaces/${workspaceId}/subscription`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setNotice('Company subscription updated.');
    await Promise.all([load(), refreshSession()]);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    await apiRequest(`/api/superadmin/pricing-plans/${editingPlan.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: editingPlan.name,
        audience: editingPlan.audience,
        monthlyPrice: Number(editingPlan.monthlyPrice),
        annualPrice: Number(editingPlan.annualPrice),
        clientLimit: Number(editingPlan.clientLimit),
        seatLimit: Number(editingPlan.seatLimit),
        featureFlags: editingPlan.featureFlags,
      }),
    });
    setEditingPlan(null);
    setNotice('Pricing tier & feature entitlements updated globally.');
    await Promise.all([load(), refreshSession()]);
  };

  const handleDismissInquiry = async (id: string) => {
    await apiRequest(`/api/superadmin/inquiries/${id}`, { method: 'DELETE' });
    setNotice('Inquiry marked resolved.');
    await load();
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bento-card p-6 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bento-card p-8 text-center max-w-lg mx-auto my-8 space-y-4">
        <h2 className="font-display text-xl font-bold text-[#2E0B18] dark:text-[#F8EFF2]">
          SuperAdmin Access Required
        </h2>
        <p className="text-sm text-[#70555E] dark:text-[#C2A4AE]">
          {error || 'Platform metrics could not be loaded.'}
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="px-5 py-2.5 text-sm font-semibold btn-ink rounded-full"
        >
          Retry
        </button>
      </div>
    );
  }

  const filteredTenants = data.tenants.filter(
    (t) =>
      t.workspace.name.toLowerCase().includes(search.toLowerCase()) ||
      t.workspace.industry.toLowerCase().includes(search.toLowerCase()) ||
      (t.owner?.fullName || '').toLowerCase().includes(search.toLowerCase()) ||
      (t.owner?.email || '').toLowerCase().includes(search.toLowerCase())
  );

  const transactions = data.transactions || [];
  const planTints = ['section-cream', 'section-lavender', 'section-sage'];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            {activeSection === 'sa_overview' && 'Platform Control'}
            {activeSection === 'sa_companies' && 'Companies'}
            {activeSection === 'sa_plans' && 'Plans & Entitlements'}
            {activeSection === 'sa_inquiries' && 'Payments, Inquiries & Audit'}
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5 tabular-nums">
            {data.metrics.totalCompanies} companies · {moneyFull(data.metrics.platformMrr)}/mo SaaS MRR
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowProvision(true)}
          className="px-4 py-2.5 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-2 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Company</span>
        </button>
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

      {/* Bigger Pastel KPI Boxes */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="section-sage p-5 flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#1B3A2A] text-[#1D7A4E] dark:text-[#7CE0AD] flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#3F6B54] dark:text-[#A5D9BE]">SaaS MRR</p>
            <p className="text-lg sm:text-xl font-bold text-[#143D29] dark:text-[#F0FBF5] tabular-nums truncate">
              {moneyFull(data.metrics.platformMrr)}
            </p>
          </div>
        </div>
        <div className="section-lavender p-5 flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#2F214C] text-[#6842B5] dark:text-[#CBB5F7] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#5A477D] dark:text-[#C4B5E3]">Companies</p>
            <p className="text-lg sm:text-xl font-bold text-[#251547] dark:text-[#F6F2FF] tabular-nums">
              {data.metrics.activeSubscriptions}/{data.metrics.totalCompanies}
            </p>
          </div>
        </div>
        <div className="section-apricot p-5 flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#3A2414] text-[#B86117] dark:text-[#F5B97C] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#7A4B22] dark:text-[#E2BA94]">Users &amp; Clients</p>
            <p className="text-lg sm:text-xl font-bold text-[#472509] dark:text-[#FFF4E8] tabular-nums">
              {data.metrics.totalUsers + data.metrics.totalClients}
            </p>
          </div>
        </div>
        <div className="section-rose p-5 flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-white/85 dark:bg-[#3F1929] text-[#B42348] dark:text-[#F8B4C6] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#7D4B5A] dark:text-[#D9B4C0]">Tenant GMV</p>
            <p className="text-lg sm:text-xl font-bold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums truncate">
              {money(data.metrics.totalTenantRevenue)}
            </p>
          </div>
        </div>
      </div>

      {/* Companies Management */}
      {(activeSection === 'sa_overview' || activeSection === 'sa_companies') && (
        <div className="bento-card p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
              Subscribed Companies ({filteredTenants.length})
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#8B5E6E] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company or owner..."
                className="w-full pl-10 pr-4 py-2 text-sm input-surface rounded-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {filteredTenants.map((t) => {
              const planPrice =
                t.subscription && t.plan
                  ? t.subscription.billingCycle === 'annual'
                    ? t.plan.annualPrice
                    : t.plan.monthlyPrice
                  : 0;
              const overrideCount = Object.keys(t.workspace.featureOverrides || {}).length;
              return (
                <div
                  key={t.workspace.id}
                  className="section-cream p-5 flex flex-col justify-between gap-4 hover:border-[#8F2246] transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {t.workspace.logoUrl ? (
                        <img
                          src={t.workspace.logoUrl}
                          alt={t.workspace.name}
                          className="w-11 h-11 rounded-2xl object-contain bg-white p-1 border border-[#E8E8EE] shrink-0"
                        />
                      ) : (
                        <span
                          className="w-11 h-11 rounded-2xl text-white font-bold text-sm flex items-center justify-center shrink-0"
                          style={{ backgroundColor: t.workspace.brandColor || '#6F1634' }}
                        >
                          {t.workspace.name.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                          {t.workspace.name}
                        </h3>
                        <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">
                          {t.owner?.fullName || '—'} · {t.workspace.industry}
                        </p>
                      </div>
                    </div>
                    <StatusText
                      label={t.subscription?.status || 'active'}
                      tone={t.subscription?.status === 'active' ? 'success' : 'danger'}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3 bg-white/85 dark:bg-[#230D16] rounded-2xl p-3.5">
                    <div>
                      <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE]">Plan</p>
                      <p className="font-mono text-xs sm:text-sm font-bold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums mt-0.5 truncate">
                        {t.plan?.name || 'Starter'} · {money(planPrice)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE]">Seats · Clients</p>
                      <p className="font-mono text-xs sm:text-sm font-bold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums mt-0.5">
                        {t.memberCount} · {t.clientCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE]">Paid GMV</p>
                      <p className="font-mono text-xs sm:text-sm font-bold text-[#1D7A4E] dark:text-[#7CE0AD] tabular-nums mt-0.5">
                        {money(t.paidRevenue)}
                      </p>
                    </div>
                  </div>

                  {/* Quick Inline Plan/Status + Manage & Inspect */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Plan for ${t.workspace.name}`}
                        value={t.subscription?.planId || 'plan_foundation'}
                        onChange={(e) =>
                          void handleUpdateSubscription(t.workspace.id, { planId: e.target.value })
                        }
                        className="px-2.5 py-1.5 text-xs font-medium input-surface rounded-xl"
                      >
                        {data.plans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`Status for ${t.workspace.name}`}
                        value={t.subscription?.status || 'active'}
                        onChange={(e) =>
                          void handleUpdateSubscription(t.workspace.id, {
                            status: e.target.value as 'active' | 'past_due' | 'cancelled',
                          })
                        }
                        className="px-2.5 py-1.5 text-xs font-medium input-surface rounded-xl"
                      >
                        <option value="active">Active</option>
                        <option value="past_due">Past Due</option>
                        <option value="cancelled">Suspended</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openCompanyManager(t)}
                        className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#2F131E] border border-[#DEDEE6] dark:border-[#4B2031] text-[#2E0B18] dark:text-[#F8EFF2] hover:border-[#8F2246] rounded-full inline-flex items-center gap-1.5"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Manage{overrideCount > 0 ? ` (${overrideCount})` : ''}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onInspectWorkspace(t.workspace.id)}
                        className="px-3.5 py-2 text-xs font-semibold btn-ink rounded-full inline-flex items-center gap-1"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pricing Plans & Feature Entitlements */}
      {(activeSection === 'sa_overview' || activeSection === 'sa_plans') && (
        <div className="bento-card p-6 space-y-5">
          <h2 className="text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
            Pricing Plans &amp; Feature Gates
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {data.plans.map((plan, idx) => (
              <div
                key={plan.id}
                className={`${planTints[idx % planTints.length]} p-6 flex flex-col justify-between gap-5`}
              >
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#70555E] dark:text-[#C2A4AE]">
                    {plan.audience}
                  </p>
                  <h3 className="mt-1 font-display text-xl font-bold text-[#2E0B18] dark:text-[#F8EFF2]">
                    {plan.name}
                  </h3>
                  <div className="mt-3 font-mono tabular-nums">
                    <p className="text-2xl font-bold text-[#2E0B18] dark:text-[#F8EFF2]">
                      {moneyFull(plan.monthlyPrice)}
                      <span className="text-xs font-sans font-normal text-[#70555E]"> / mo</span>
                    </p>
                    <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-0.5">
                      Annual: {moneyFull(plan.annualPrice)} / mo · {plan.clientLimit} clients · {plan.seatLimit} seats
                    </p>
                  </div>

                  {/* Active Feature Flags Badges */}
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {FEATURE_META.map((fm) => {
                      const on = Boolean(plan.featureFlags?.[fm.key]);
                      return (
                        <span
                          key={fm.key}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                            on
                              ? 'bg-white/90 dark:bg-black/30 text-[#1D7A4E] dark:text-[#7CE0AD]'
                              : 'bg-black/5 dark:bg-white/5 text-[#8F747D] line-through opacity-60'
                          }`}
                        >
                          {fm.label}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingPlan(JSON.parse(JSON.stringify(plan)))}
                  className="w-full py-2.5 text-xs sm:text-sm font-semibold btn-ink rounded-full"
                >
                  Edit Plan &amp; Features
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payments Ledger + Inquiries & Audit */}
      {(activeSection === 'sa_overview' || activeSection === 'sa_inquiries') && (
        <div className="space-y-5">
          {/* Payment Transactions Ledger */}
          <div className="bento-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Nomba Payments ({transactions.length})
                </h2>
                <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
                  Latest subscription and invoice payments · open Payments for the full ledger
                </p>
              </div>
              <Receipt className="w-5 h-5 text-[#1D7A4E] dark:text-[#7CE0AD]" />
            </div>

            {transactions.length === 0 ? (
              <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] py-4">
                No payments recorded yet. Plan upgrades and invoice payments will appear here.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {transactions.slice(0, 8).map((tx) => (
                  <div
                    key={tx.id}
                    className="section-sage p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#143D29] dark:text-[#F0FBF5] truncate">
                        {tx.targetLabel} · {tx.workspaceName}
                      </p>
                      <p className="text-xs font-mono text-[#3F6B54] dark:text-[#A5D9BE] truncate mt-0.5">
                        {tx.reference} · {tx.channel} · {tx.createdAt.slice(0, 10)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-bold text-[#143D29] dark:text-[#F0FBF5] tabular-nums">
                        {moneyFull(tx.amountNgn)}
                      </p>
                      <StatusText
                        label={`${tx.status}${tx.mode === 'test' ? ' · test' : ''}`}
                        tone={tx.status === 'success' ? 'success' : 'warning'}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bento-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Sales Inquiries ({data.inquiries.length})
                </h2>
                <Mail className="w-5 h-5 text-[#8F2246] dark:text-[#D6B08A]" />
              </div>
              <div className="space-y-3">
                {data.inquiries.length === 0 ? (
                  <p className="text-sm text-[#70555E] dark:text-[#C2A4AE]">No pending inquiries.</p>
                ) : (
                  data.inquiries.map((inq) => (
                    <div key={inq.id} className="section-apricot p-4 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                          {inq.name} — {inq.company || 'Independent'}
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleDismissInquiry(inq.id)}
                          className="p-1 text-[#7A4B22] hover:text-[#B42348]"
                          title="Mark resolved"
                          aria-label="Resolve inquiry"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-xs font-medium text-[#B86117] dark:text-[#F5B97C]">
                        {inq.email}
                      </p>
                      <p className="text-xs text-[#472509]/90 dark:text-[#FFF4E8]/90 leading-relaxed">
                        {inq.message}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bento-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base sm:text-lg font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Platform Audit Log
                </h2>
                <ShieldCheck className="w-5 h-5 text-[#6842B5] dark:text-[#CBB5F7]" />
              </div>
              <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                {data.recentAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="bento-soft px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                        {log.action}
                      </p>
                      <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">
                        {log.actorEmail}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-[#70555E] dark:text-[#C2A4AE] shrink-0 tabular-nums">
                      {log.createdAt.slice(0, 10)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full SuperAdmin Manage Company SlideOverDrawer */}
      <SlideOverDrawer
        open={Boolean(editingCompany)}
        onClose={() => setEditingCompany(null)}
        title={editingCompany ? `Manage ${editingCompany.name}` : 'Manage Company'}
        subtitle="Full control over profile, plan, branding & feature overrides"
        icon={Settings2}
        tone="lavender"
        maxWidth="sm:max-w-xl"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setEditingCompany(null)}
              className="px-4 py-2 text-sm font-semibold bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="manage-company-form"
              disabled={savingCompany}
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full disabled:opacity-60"
            >
              {savingCompany ? 'Saving...' : 'Save All Changes'}
            </button>
          </div>
        }
      >
        {editingCompany && (
          <form id="manage-company-form" onSubmit={handleSaveCompany} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                  Company Name
                </label>
                <input
                  required
                  value={editingCompany.name}
                  onChange={(e) => setEditingCompany({ ...editingCompany, name: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm input-surface rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                  Industry
                </label>
                <input
                  value={editingCompany.industry}
                  onChange={(e) => setEditingCompany({ ...editingCompany, industry: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm input-surface rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                  Billing Email
                </label>
                <input
                  type="email"
                  value={editingCompany.billingEmail}
                  onChange={(e) =>
                    setEditingCompany({ ...editingCompany, billingEmail: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm input-surface rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                  Address
                </label>
                <input
                  value={editingCompany.address}
                  onChange={(e) => setEditingCompany({ ...editingCompany, address: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm input-surface rounded-xl"
                />
              </div>
            </div>

            {/* Subscription Controls */}
            <div className="section-sage p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1D7A4E] dark:text-[#7CE0AD]">
                Subscription &amp; Billing
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={editingCompany.planId}
                  onChange={(e) => setEditingCompany({ ...editingCompany, planId: e.target.value })}
                  className="px-3 py-2 text-xs sm:text-sm font-medium input-surface rounded-xl"
                >
                  {data.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({moneyFull(p.monthlyPrice)})
                    </option>
                  ))}
                </select>
                <select
                  value={editingCompany.billingCycle}
                  onChange={(e) =>
                    setEditingCompany({
                      ...editingCompany,
                      billingCycle: e.target.value as 'monthly' | 'annual',
                    })
                  }
                  className="px-3 py-2 text-xs sm:text-sm font-medium input-surface rounded-xl"
                >
                  <option value="monthly">Monthly</option>
                  <option value="annual">Annual</option>
                </select>
                <select
                  value={editingCompany.subscriptionStatus}
                  onChange={(e) =>
                    setEditingCompany({
                      ...editingCompany,
                      subscriptionStatus: e.target.value as 'active' | 'past_due' | 'cancelled',
                    })
                  }
                  className="px-3 py-2 text-xs sm:text-sm font-medium input-surface rounded-xl"
                >
                  <option value="active">Active</option>
                  <option value="past_due">Past Due</option>
                  <option value="cancelled">Suspended</option>
                </select>
              </div>
            </div>

            {/* Brand Color & Logo Override */}
            <div className="section-lavender p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6842B5] dark:text-[#CBB5F7] flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5" />
                <span>Custom Brand &amp; Logo Override</span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {BRAND_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setEditingCompany({ ...editingCompany, brandColor: hex })}
                    className="w-8 h-8 rounded-full flex items-center justify-center ring-2 ring-offset-2 ring-transparent hover:scale-105 transition-transform"
                    style={{
                      backgroundColor: hex,
                      borderColor: editingCompany.brandColor === hex ? '#2E0B18' : 'transparent',
                    }}
                    title={hex}
                  >
                    {editingCompany.brandColor === hex && <Check className="w-4 h-4 text-white" />}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setEditingCompany({ ...editingCompany, brandColor: '' })}
                  className="px-2.5 py-1 text-xs font-semibold rounded-full bg-white/85 dark:bg-[#2F214C] text-[#5A477D] dark:text-[#C4B5E3]"
                >
                  Default
                </button>
              </div>
              <input
                value={editingCompany.logoUrl}
                onChange={(e) => setEditingCompany({ ...editingCompany, logoUrl: e.target.value })}
                placeholder="Custom Logo URL (https://... or leave blank)"
                className="w-full px-3.5 py-2 text-xs sm:text-sm input-surface rounded-xl"
              />
            </div>

            {/* Per-Company Feature Overrides */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#2E0B18] dark:text-[#F8EFF2]">
                  Per-Company Feature Overrides
                </p>
                <button
                  type="button"
                  onClick={() => setEditingCompany({ ...editingCompany, featureOverrides: {} })}
                  className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] hover:underline"
                >
                  Reset to Plan Defaults
                </button>
              </div>
              <div className="space-y-2">
                {FEATURE_META.map((fm) => {
                  const selectedPlan = data.plans.find((p) => p.id === editingCompany.planId);
                  const planDefault = Boolean(selectedPlan?.featureFlags?.[fm.key]);
                  const currentVal =
                    editingCompany.featureOverrides[fm.key] !== undefined
                      ? Boolean(editingCompany.featureOverrides[fm.key])
                      : planDefault;
                  return (
                    <ToggleSwitch
                      key={fm.key}
                      checked={currentVal}
                      onChange={(checked) =>
                        setEditingCompany({
                          ...editingCompany,
                          featureOverrides: {
                            ...editingCompany.featureOverrides,
                            [fm.key]: checked,
                          },
                        })
                      }
                      label={fm.label}
                      hint={`${fm.hint} (Plan default: ${planDefault ? 'On' : 'Off'})`}
                    />
                  );
                })}
              </div>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Provision Company Drawer */}
      <SlideOverDrawer
        open={showProvision}
        onClose={() => setShowProvision(false)}
        title="Provision Company"
        subtitle="Create a new isolated tenant workspace"
        icon={Building2}
        tone="sand"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowProvision(false)}
              className="px-4 py-2 text-sm font-semibold bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="provision-company-form"
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full"
            >
              Provision
            </button>
          </div>
        }
      >
        <form id="provision-company-form" onSubmit={handleProvisionCompany} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
              Company Name
            </label>
            <input
              required
              value={companyForm.companyName}
              onChange={(e) => setCompanyForm({ ...companyForm, companyName: e.target.value })}
              placeholder="e.g. Meridian Advisory"
              className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Owner Name
              </label>
              <input
                required
                value={companyForm.ownerName}
                onChange={(e) => setCompanyForm({ ...companyForm, ownerName: e.target.value })}
                placeholder="Damilola Adeyemi"
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Owner Email
              </label>
              <input
                type="email"
                required
                value={companyForm.ownerEmail}
                onChange={(e) => setCompanyForm({ ...companyForm, ownerEmail: e.target.value })}
                placeholder="damilola@company.ng"
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Plan
            </label>
            <OptionPills
              value={companyForm.planId}
              onChange={(planId) => setCompanyForm({ ...companyForm, planId })}
              columns={3}
              items={data.plans.map((p, idx) => ({
                value: p.id,
                label: p.name,
                hint: `${moneyFull(p.monthlyPrice)}/mo`,
                tone: (['sand', 'lavender', 'sage'] as const)[idx % 3],
              }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1.5">
              Cycle
            </label>
            <OptionPills
              value={companyForm.billingCycle}
              onChange={(billingCycle) => setCompanyForm({ ...companyForm, billingCycle })}
              columns={2}
              items={[
                { value: 'annual', label: 'Annual', hint: 'Save 20%', tone: 'sage' },
                { value: 'monthly', label: 'Monthly', hint: 'Standard', tone: 'sky' },
              ]}
            />
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit Pricing Plan & Feature Entitlements Drawer */}
      <SlideOverDrawer
        open={Boolean(editingPlan)}
        onClose={() => setEditingPlan(null)}
        title={editingPlan ? `Edit ${editingPlan.name} Plan` : 'Edit Plan'}
        subtitle="Update base prices (NGN, converted for each visitor), limits, and gated features"
        icon={CreditCard}
        tone="lavender"
        maxWidth="sm:max-w-lg"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setEditingPlan(null)}
              className="px-4 py-2 text-sm font-semibold bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-plan-form"
              className="px-5 py-2 text-sm font-semibold btn-ink rounded-full"
            >
              Save Plan
            </button>
          </div>
        }
      >
        {editingPlan && (
          <form id="edit-plan-form" onSubmit={handleSavePlan} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                Plan Name
              </label>
              <input
                required
                value={editingPlan.name}
                onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                  Monthly (base, NGN)
                </label>
                <input
                  type="number"
                  required
                  value={editingPlan.monthlyPrice}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, monthlyPrice: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                  Annual (base, NGN /mo)
                </label>
                <input
                  type="number"
                  required
                  value={editingPlan.annualPrice}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, annualPrice: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                  Client Limit
                </label>
                <input
                  type="number"
                  required
                  value={editingPlan.clientLimit}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, clientLimit: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] mb-1">
                  Seat Limit
                </label>
                <input
                  type="number"
                  required
                  value={editingPlan.seatLimit}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, seatLimit: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl font-mono"
                />
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2E0B18] dark:text-[#F8EFF2]">
                Included Features
              </p>
              {FEATURE_META.map((fm) => (
                <ToggleSwitch
                  key={fm.key}
                  checked={Boolean(editingPlan.featureFlags?.[fm.key])}
                  onChange={(checked) =>
                    setEditingPlan({
                      ...editingPlan,
                      featureFlags: {
                        aiAssistant: Boolean(editingPlan.featureFlags?.aiAssistant),
                        crmPipeline: Boolean(editingPlan.featureFlags?.crmPipeline),
                        analytics: Boolean(editingPlan.featureFlags?.analytics),
                        customBranding: Boolean(editingPlan.featureFlags?.customBranding),
                        customRoles: Boolean(editingPlan.featureFlags?.customRoles),
                        proInvoicing: Boolean(editingPlan.featureFlags?.proInvoicing),
                        [fm.key]: checked,
                      },
                    })
                  }
                  label={fm.label}
                  hint={fm.hint}
                />
              ))}
            </div>
          </form>
        )}
      </SlideOverDrawer>
    </div>
  );
}
