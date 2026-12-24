import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  FileImage,
  FileText,
  Landmark,
  Plus,
  Receipt,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { ChargedInNairaNote, CurrencySwitcher, useCurrency } from '../../context/CurrencyContext';
import {
  downloadInvoicePdf,
  downloadInvoicePng,
  type InvoiceExportOptions,
} from '../../lib/invoiceExport';
import type {
  Client,
  Invoice,
  InvoiceCompanyProfile,
  InvoiceTemplateStyle,
  PaymentTransaction,
  PricingPlan,
  Subscription,
} from '../../types/database';
import {
  BentoKpiRow,
  SegmentedTabs,
  SlideOverDrawer,
  StatusText,
  ToggleSwitch,
  type BentoKpiItem,
} from '../ui/StructuraMark';
import { NombaCheckoutModal, type NombaCheckoutTarget } from './NombaCheckoutModal';

interface DraftLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
}

export function BillingModule() {
  const { formatMoney, formatIn, convert, currency: displayCurrency, supported: supportedCurrencies } = useCurrency();
  const money = (n: number, from = 'NGN') => formatMoney(n, from, { compact: true });
  const moneyFull = (n: number, from = 'NGN') => formatMoney(n, from);
  const { session, can, refreshSession } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const workspace = session?.activeWorkspace;

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);

  const [tab, setTab] = useState<'invoices' | 'profile' | 'subscription'>('invoices');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const { formatPrice } = useCurrency();
  const [showCreateInvoice, setShowCreateInvoice] = useState(false);
  const [inspectedInvoiceId, setInspectedInvoiceId] = useState<string | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<NombaCheckoutTarget | null>(null);
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null);

  // Per-client customizable export options
  const [exportOpts, setExportOpts] = useState<InvoiceExportOptions>({
    template: 'executive',
    showLogo: true,
    showBankDetails: true,
    showTaxInfo: true,
    showNotes: true,
  });

  // Company invoice profile form
  const [profileForm, setProfileForm] = useState<InvoiceCompanyProfile>({
    logoUrl: workspace?.invoiceProfile?.logoUrl || workspace?.logoUrl || '',
    bankName: workspace?.invoiceProfile?.bankName || '',
    accountName: workspace?.invoiceProfile?.accountName || workspace?.name || '',
    accountNumber: workspace?.invoiceProfile?.accountNumber || '',
    taxId: workspace?.invoiceProfile?.taxId || '',
    phone: workspace?.invoiceProfile?.phone || '',
    invoicePrefix: workspace?.invoiceProfile?.invoicePrefix || 'INV',
    defaultNotes:
      workspace?.invoiceProfile?.defaultNotes || 'Payment due within 14 days via bank transfer.',
    signatureName: workspace?.invoiceProfile?.signatureName || session?.user.fullName || '',
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  // Multi-line Create Invoice Form
  const [invForm, setInvForm] = useState({
    clientId: '',
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    taxRate: 0,
    discountAmount: 0,
    currency: '',
    templateStyle: 'executive' as InvoiceTemplateStyle,
    notes: workspace?.invoiceProfile?.defaultNotes || 'Net 14 payment terms.',
  });
  const [lineItems, setLineItems] = useState<DraftLineItem[]>([
    { description: 'Monthly Advisory Retainer', quantity: 1, unitPrice: 0 },
  ]);

  const load = async () => {
    if (!wsId) return;
    const [iRes, cRes, bRes] = await Promise.all([
      apiRequest<{ invoices: Invoice[] }>('/api/invoices', {}, wsId),
      apiRequest<{ clients: Client[] }>('/api/clients', {}, wsId),
      apiRequest<{
        plans: PricingPlan[];
        subscription: Subscription | null;
        transactions?: PaymentTransaction[];
      }>('/api/billing', {}, wsId),
    ]);
    setInvoices(iRes.invoices);
    setClients(cRes.clients);
    setPlans(bRes.plans.filter((p) => p.isActive));
    setSubscription(bRes.subscription);
    setTransactions(bRes.transactions || []);
    if (!invForm.clientId && cRes.clients.length > 0) {
      setInvForm((f) => ({ ...f, clientId: cRes.clients[0].id }));
    }
  };

  useEffect(() => {
    void load();
  }, [wsId]);

  useEffect(() => {
    if (!workspace) return;
    setProfileForm({
      logoUrl: workspace.invoiceProfile?.logoUrl || workspace.logoUrl || '',
      bankName: workspace.invoiceProfile?.bankName || '',
      accountName: workspace.invoiceProfile?.accountName || workspace.name || '',
      accountNumber: workspace.invoiceProfile?.accountNumber || '',
      taxId: workspace.invoiceProfile?.taxId || '',
      phone: workspace.invoiceProfile?.phone || '',
      invoicePrefix: workspace.invoiceProfile?.invoicePrefix || 'INV',
      defaultNotes:
        workspace.invoiceProfile?.defaultNotes || 'Payment due within 14 days via bank transfer.',
      signatureName: workspace.invoiceProfile?.signatureName || session?.user.fullName || '',
    });
  }, [workspace?.id, workspace?.invoiceProfile]);

  const inspectedInvoice = invoices.find((i) => i.id === inspectedInvoiceId) || null;
  const inspectedClient = inspectedInvoice
    ? clients.find((c) => c.id === inspectedInvoice.clientId)
    : undefined;

  const clientName = (id: string) => clients.find((c) => c.id === id)?.businessName || 'Client';

  const handleOpenInvoice = (inv: Invoice) => {
    setInspectedInvoiceId(inv.id);
    setExportOpts((prev) => ({
      ...prev,
      template: inv.templateStyle || prev.template,
    }));
  };

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setProfileErr('Please upload a PNG, JPG, or WebP logo image.');
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      setProfileErr('Logo must be under 1.5MB.');
      return;
    }
    setProfileErr(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfileForm((p) => ({ ...p, logoUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    setProfileSaving(true);
    setProfileErr(null);
    setProfileSaved(false);
    try {
      await apiRequest(
        '/api/workspaces/current',
        { method: 'PATCH', body: JSON.stringify({ invoiceProfile: profileForm }) },
        wsId
      );
      await refreshSession();
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 3000);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to save billing profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    const validItems = lineItems.filter((it) => it.description.trim() && it.quantity > 0);
    if (validItems.length === 0) return;

    const res = await apiRequest<{ invoice: Invoice }>(
      '/api/invoices',
      {
        method: 'POST',
        body: JSON.stringify({
          clientId: invForm.clientId,
          dueDate: invForm.dueDate,
          taxRate: Number(invForm.taxRate),
          discountAmount: Number(invForm.discountAmount),
          currency: draftCurrency,
          templateStyle: invForm.templateStyle,
          notes: invForm.notes,
          items: validItems.map((it) => ({
            description: it.description.trim(),
            quantity: Number(it.quantity),
            unitPrice: Number(it.unitPrice),
          })),
        }),
      },
      wsId
    );
    setShowCreateInvoice(false);
    await load();
    if (res?.invoice) {
      handleOpenInvoice(res.invoice);
    }
  };

  const handleInvoiceStatus = async (id: string, status: Invoice['status']) => {
    if (!wsId) return;
    await apiRequest(
      `/api/invoices/${id}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      wsId
    );
    await load();
  };

  const handleExport = async (format: 'png' | 'pdf') => {
    if (!inspectedInvoice || !workspace) return;
    setExporting(format);
    try {
      if (format === 'png') {
        await downloadInvoicePng(inspectedInvoice, inspectedClient, workspace, exportOpts);
      } else {
        await downloadInvoicePdf(inspectedInvoice, inspectedClient, workspace, exportOpts);
      }
    } finally {
      setExporting(null);
    }
  };

  const paidSum = invoices.filter((i) => i.status === 'paid').reduce((s, i) => s + convert(i.totalAmount, i.currency, 'NGN'), 0);
  const pendingSum = invoices
    .filter((i) => i.status === 'sent' || i.status === 'draft')
    .reduce((s, i) => s + convert(i.totalAmount, i.currency, 'NGN'), 0);
  const overdueSum = invoices
    .filter((i) => i.status === 'overdue')
    .reduce((s, i) => s + convert(i.totalAmount, i.currency, 'NGN'), 0);
  const totalSum = paidSum + pendingSum + overdueSum;
  const collectionRate = totalSum > 0 ? Math.round((paidSum / totalSum) * 100) : 100;

  const draftCurrency = invForm.currency || displayCurrency;
  const openCreateInvoice = () => {
    setInvForm((f) => ({ ...f, currency: displayCurrency }));
    setLineItems((prev) => (prev.length === 1 && !prev[0].unitPrice ? [{ ...prev[0], unitPrice: 0 }] : prev));
    setShowCreateInvoice(true);
  };

  const draftSubtotal = lineItems.reduce((s, it) => s + Number(it.quantity) * Number(it.unitPrice), 0);
  const draftTotal = Math.max(
    0,
    draftSubtotal * (1 + Number(invForm.taxRate) / 100) - Number(invForm.discountAmount)
  );

  const kpis: BentoKpiItem[] = [
    {
      label: 'Collected',
      value: money(paidSum),
      leftLabel: 'Paid',
      leftVal: invoices.filter((i) => i.status === 'paid').length,
      rightLabel: 'Rate',
      rightVal: `${collectionRate}%`,
      ratio: collectionRate / 100,
      color: '#15803D',
      icon: CheckCircle2,
      tone: 'sage',
    },
    {
      label: 'Open Balance',
      value: money(pendingSum),
      leftLabel: 'Pending',
      leftVal: invoices.filter((i) => i.status === 'sent' || i.status === 'draft').length,
      rightLabel: displayCurrency,
      rightVal: 'Active',
      ratio: 0.5,
      color: '#B45309',
      icon: Clock,
      tone: 'sand',
    },
    {
      label: 'Overdue',
      value: money(overdueSum),
      leftLabel: 'Invoices',
      leftVal: invoices.filter((i) => i.status === 'overdue').length,
      rightLabel: 'Status',
      rightVal: overdueSum > 0 ? 'Due' : 'Clear',
      ratio: 0.25,
      color: '#A5264F',
      icon: AlertTriangle,
      tone: 'rose',
    },
    {
      label: 'Current Plan',
      value: session?.activePlan?.name || 'Standard',
      leftLabel: 'Cycle',
      leftVal: subscription?.billingCycle || 'monthly',
      rightLabel: 'Manage',
      rightVal: 'Plans',
      ratio: 0.9,
      color: '#6D28D9',
      icon: CreditCard,
      tone: 'lavender',
      onClick: can('billing.read') ? () => setTab('subscription') : undefined,
    },
  ];

  const accentHex = workspace?.brandColor || '#6F1634';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
          Invoices &amp; Billing
        </h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            items={[
              { value: 'invoices', label: 'Invoices', count: invoices.length, tone: 'sage' },
              ...(can('settings.manage')
                ? [{ value: 'profile' as const, label: 'Billing Profile', tone: 'lavender' as const }]
                : []),
              ...(can('billing.read')
                ? [{ value: 'subscription' as const, label: 'Plans & Payments', tone: 'sand' as const }]
                : []),
            ]}
          />
          {can('invoices.write') && tab === 'invoices' && (
            <button
              type="button"
              onClick={openCreateInvoice}
              className="px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold btn-burgundy rounded-full inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New Invoice</span>
            </button>
          )}
        </div>
      </div>

      {/* Big Clean Soft-Tinted KPI Boxes */}
      <BentoKpiRow items={kpis} />

      {/* TAB 1: INVOICES (Clean list — click any invoice to open live preview & PNG/PDF export drawer) */}
      {tab === 'invoices' && (
        <div className="bento-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E8E8EE] dark:border-[#3E1A28] flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">All Invoices</h2>
            <span className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
              Click any invoice to customize &amp; download PNG or PDF
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="table-head-surface border-b text-left text-xs text-[#70555E] dark:text-[#C2A4AE]">
                <tr>
                  <th className="py-3.5 px-6 font-semibold">Invoice</th>
                  <th className="py-3.5 px-6 font-semibold">Client</th>
                  <th className="py-3.5 px-6 font-semibold hidden sm:table-cell">Due Date</th>
                  <th className="py-3.5 px-6 font-semibold">Status</th>
                  <th className="py-3.5 px-6 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826]">
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-sm text-[#70555E] dark:text-[#C2A4AE]">
                      No invoices yet. Create your first invoice to export PNG or PDF.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => handleOpenInvoice(inv)}
                      className="cursor-pointer hover:bg-[#F7F7FA] dark:hover:bg-[#2C101B] transition-colors"
                    >
                      <td className="py-4 px-6 font-semibold text-[#6F1634] dark:text-[#E6C5A3] whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-4 px-6 font-medium">{clientName(inv.clientId)}</td>
                      <td className="py-4 px-6 hidden sm:table-cell text-[#70555E] dark:text-[#C2A4AE] tabular-nums">
                        {inv.dueDate}
                      </td>
                      <td className="py-4 px-6">
                        <StatusText
                          label={inv.status}
                          tone={
                            inv.status === 'paid'
                              ? 'success'
                              : inv.status === 'overdue'
                              ? 'danger'
                              : inv.status === 'sent'
                              ? 'info'
                              : 'neutral'
                          }
                        />
                      </td>
                      <td className="py-4 px-6 text-right font-semibold tabular-nums whitespace-nowrap">
                        {moneyFull(inv.totalAmount, inv.currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: COMPANY BILLING PROFILE (Logo + Bank Account + TIN + Signature) */}
      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Logo & Identity Box */}
          <div className="lg:col-span-5 section-lavender p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#EAE2FB] dark:bg-[#2C1D4A] text-[#6D28D9] dark:text-[#D7C4FA] flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-base font-semibold">Invoice Logo</h2>
                <p className="text-xs text-[#6C525B] dark:text-[#C6A8B2]">
                  Printed on PNG &amp; PDF invoices
                </p>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#221438] border border-dashed border-[#CDBDF2] dark:border-[#49327A] flex flex-col items-center justify-center gap-3 text-center">
              {profileForm.logoUrl ? (
                <img
                  src={profileForm.logoUrl}
                  alt="Company invoice logo"
                  className="h-20 max-w-[200px] object-contain rounded-xl"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-[#F4F0FD] dark:bg-[#2E1E4E] text-[#6D28D9] dark:text-[#D7C4FA] flex items-center justify-center">
                  <Upload className="w-6 h-6" />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <label className="px-4 py-2 text-xs font-semibold btn-burgundy rounded-full cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{profileForm.logoUrl ? 'Change Logo' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoFile}
                    className="hidden"
                  />
                </label>
                {profileForm.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setProfileForm((p) => ({ ...p, logoUrl: '' }))}
                    className="px-3.5 py-2 text-xs font-semibold bento-soft rounded-full"
                  >
                    Remove
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE]">PNG, JPG, or WebP · Max 1.5MB</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Invoice Prefix</label>
                <input
                  value={profileForm.invoicePrefix || ''}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, invoicePrefix: e.target.value.toUpperCase().slice(0, 8) })
                  }
                  placeholder="ZUR"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">TIN / Tax ID</label>
                <input
                  value={profileForm.taxId || ''}
                  onChange={(e) => setProfileForm({ ...profileForm, taxId: e.target.value })}
                  placeholder="TIN-23490122"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
            </div>
          </div>

          {/* Right: Bank Account & Signatory Details */}
          <div className="lg:col-span-7 bento-card p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#DCF3E6] dark:bg-[#173626] text-[#15803D] dark:text-[#92E3B5] flex items-center justify-center">
                <Landmark className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-base font-semibold">Bank &amp; Payment Details</h2>
                <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
                  Shown automatically on client invoices
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Bank Name</label>
                <input
                  value={profileForm.bankName}
                  onChange={(e) => setProfileForm({ ...profileForm, bankName: e.target.value })}
                  placeholder="Guaranty Trust Bank (GTBank)"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Account Number</label>
                <input
                  value={profileForm.accountNumber}
                  onChange={(e) => setProfileForm({ ...profileForm, accountNumber: e.target.value })}
                  placeholder="0421889012"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Account Name</label>
                <input
                  value={profileForm.accountName}
                  onChange={(e) => setProfileForm({ ...profileForm, accountName: e.target.value })}
                  placeholder={workspace?.name || 'Company Account Name'}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Billing Phone</label>
                <input
                  value={profileForm.phone || ''}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  placeholder="+234 803 000 0000"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Authorized Signatory</label>
                <input
                  value={profileForm.signatureName || ''}
                  onChange={(e) => setProfileForm({ ...profileForm, signatureName: e.target.value })}
                  placeholder="Amaka Okafor, Managing Partner"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Default Invoice Note</label>
                <input
                  value={profileForm.defaultNotes || ''}
                  onChange={(e) => setProfileForm({ ...profileForm, defaultNotes: e.target.value })}
                  placeholder="Payment due within 14 days."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
            </div>

            {profileErr && (
              <div className="p-3 rounded-xl section-rose text-xs text-[#9F1F44] dark:text-[#F4B8CA]">
                {profileErr}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              {profileSaved ? (
                <span className="text-xs font-semibold text-[#15803D] dark:text-[#92E3B5] inline-flex items-center gap-1.5">
                  <Check className="w-4 h-4" /> Saved to company profile
                </span>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={profileSaving}
                className="px-6 py-2.5 text-sm font-semibold btn-burgundy rounded-full disabled:opacity-60"
              >
                {profileSaving ? 'Saving...' : 'Save Billing Profile'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: SUBSCRIPTION PLANS & PAYSTACK TEST PAYMENTS */}
      {tab === 'subscription' && (
        <div className="space-y-6">
          <div className="section-cream p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#8F2246] dark:text-[#D6B08A]">
                Workspace Subscription
              </p>
              <h2 className="mt-1 text-xl font-semibold">
                {session?.activePlan?.name || 'Standard'} Plan ·{' '}
                <span className="capitalize">{subscription?.billingCycle || 'monthly'}</span>
              </h2>
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1">
                Renews {subscription?.currentPeriodEnd || 'Monthly'} · Payments by Nomba
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 self-start">
            <CurrencySwitcher />
            <div className="inline-flex items-center p-1 rounded-full bg-[#FFFFFF] dark:bg-[#230D16] border border-[#E8E8EE] dark:border-[#421C2B]">
              {(['monthly', 'annual'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setBillingCycle(c)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold capitalize transition-all ${
                    billingCycle === c ? 'nav-pill-active' : 'text-[#70555E] dark:text-[#C2A4AE]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            </div>
          </div>
          <ChargedInNairaNote />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {plans.map((p, idx) => {
              const isCurrent = subscription?.planId === p.id;
              const price = billingCycle === 'annual' ? p.annualPrice * 12 : p.monthlyPrice;
              const tintClass = isCurrent
                ? 'bento-burgundy'
                : idx === 0
                ? 'section-sage'
                : idx === 1
                ? 'section-lavender'
                : 'section-apricot';
              return (
                <div key={p.id} className={`${tintClass} p-6 sm:p-7 flex flex-col justify-between gap-6`}>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xl font-semibold">{p.name}</h3>
                      {isCurrent && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/15 text-white">
                          Active
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-xs mt-1 ${
                        isCurrent ? 'text-white/75' : 'text-[#6C525B] dark:text-[#C6A8B2]'
                      }`}
                    >
                      {p.audience}
                    </p>
                    <p className="mt-5 text-3xl font-bold tabular-nums">
                      {formatPrice(price)}
                      <span
                        className={`text-xs font-normal ${
                          isCurrent ? 'text-white/75' : 'text-[#6C525B] dark:text-[#C6A8B2]'
                        }`}
                      >
                        {' '}
                        /{billingCycle === 'annual' ? 'year' : 'month'}
                      </span>
                    </p>
                    <ul
                      className={`mt-5 space-y-2 text-xs ${
                        isCurrent ? 'text-white/90' : 'text-[#4B343D] dark:text-[#DECBD2]'
                      }`}
                    >
                      {p.features.map((f) => (
                        <li key={f} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {can('billing.write') && (
                    <button
                      type="button"
                      disabled={isCurrent && subscription?.billingCycle === billingCycle}
                      onClick={() =>
                        setCheckoutTarget({
                          purpose: 'subscription_upgrade',
                          title: `Upgrade to ${p.name}`,
                          subtitle: `${billingCycle === 'annual' ? 'Annual' : 'Monthly'} secure checkout`,
                          amount: price,
                          planId: p.id,
                          billingCycle,
                        })
                      }
                      className={`w-full py-2.5 text-sm font-semibold rounded-full transition-all ${
                        isCurrent && subscription?.billingCycle === billingCycle
                          ? 'bg-white/20 text-white cursor-default'
                          : isCurrent
                          ? 'bg-[#FFFFFF] text-[#2E0B18]'
                          : 'btn-burgundy'
                      }`}
                    >
                      {isCurrent && subscription?.billingCycle === billingCycle
                        ? 'Current Plan'
                        : `Pay with Nomba`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Payment Transactions Table */}
          <div className="bento-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E8E8EE] dark:border-[#3E1A28] flex items-center justify-between">
              <h3 className="text-base font-semibold">Payment History</h3>
              <span className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
                {transactions.length} records
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="table-head-surface border-b text-left text-xs text-[#70555E] dark:text-[#C2A4AE]">
                  <tr>
                    <th className="py-3 px-6 font-semibold">Reference</th>
                    <th className="py-3 px-6 font-semibold">Item</th>
                    <th className="py-3 px-6 font-semibold">Channel</th>
                    <th className="py-3 px-6 font-semibold">Status</th>
                    <th className="py-3 px-6 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826]">
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-[#70555E] dark:text-[#C2A4AE]">
                        No payments yet.
                      </td>
                    </tr>
                  ) : (
                    transactions.map((t) => (
                      <tr key={t.id}>
                        <td className="py-3.5 px-6 text-xs font-semibold text-[#6F1634] dark:text-[#E6C5A3]">
                          {t.reference}
                        </td>
                        <td className="py-3.5 px-6">{t.targetLabel}</td>
                        <td className="py-3.5 px-6 capitalize text-xs text-[#70555E] dark:text-[#C2A4AE]">
                          {t.channel.replace('_', ' ')} · {t.mode}
                        </td>
                        <td className="py-3.5 px-6">
                          <StatusText
                            label={t.status}
                            tone={t.status === 'success' ? 'success' : t.status === 'failed' ? 'danger' : 'warning'}
                          />
                        </td>
                        <td className="py-3.5 px-6 text-right font-semibold tabular-nums">
                          {moneyFull(t.amountNgn)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* INVOICE STUDIO INSPECTOR DRAWER — Customize & Download Clean PNG / PDF */}
      <SlideOverDrawer
        open={Boolean(inspectedInvoice)}
        onClose={() => setInspectedInvoiceId(null)}
        title={inspectedInvoice ? inspectedInvoice.invoiceNumber : 'Invoice'}
        subtitle={inspectedClient?.businessName || 'Customize layout & download PNG or PDF'}
        icon={Receipt}
        tone="sage"
        maxWidth="sm:max-w-2xl"
        footer={
          inspectedInvoice && (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={() => void handleExport('png')}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold bento-soft rounded-full inline-flex items-center gap-1.5 hover:border-[#8F2246] disabled:opacity-60"
                >
                  <FileImage className="w-4 h-4 text-[#6D28D9] dark:text-[#D7C4FA]" />
                  <span>{exporting === 'png' ? 'Rendering...' : 'Download PNG'}</span>
                </button>
                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={() => void handleExport('pdf')}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold btn-burgundy rounded-full inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <FileText className="w-4 h-4" />
                  <span>{exporting === 'pdf' ? 'Rendering...' : 'Download PDF'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {inspectedInvoice.status !== 'paid' && (
                  <button
                    type="button"
                    onClick={() =>
                      setCheckoutTarget({
                        purpose: 'invoice_payment',
                        title: `Pay ${inspectedInvoice.invoiceNumber}`,
                        subtitle: inspectedClient?.businessName,
                        amount: inspectedInvoice.totalAmount,
                        invoiceId: inspectedInvoice.id,
                      })
                    }
                    className="px-4 py-2 text-xs font-semibold rounded-full btn-burgundy inline-flex items-center gap-1.5"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Pay online</span>
                  </button>
                )}
                {can('invoices.write') && inspectedInvoice.status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => void handleInvoiceStatus(inspectedInvoice.id, 'sent')}
                    className="px-3.5 py-2 text-xs font-semibold bento-soft rounded-full inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Mark Sent</span>
                  </button>
                )}
                {can('invoices.write') &&
                  (inspectedInvoice.status === 'sent' || inspectedInvoice.status === 'overdue') && (
                    <button
                      type="button"
                      onClick={() => void handleInvoiceStatus(inspectedInvoice.id, 'paid')}
                      className="px-3.5 py-2 text-xs font-semibold section-sage text-[#15803D] dark:text-[#92E3B5] rounded-full inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Paid</span>
                    </button>
                  )}
              </div>
            </div>
          )
        }
      >
        {inspectedInvoice && workspace && (
          <div className="space-y-5">
            {/* Client Export Customization Controls */}
            <div className="section-cream p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#70555E] dark:text-[#C2A4AE]">
                  Style &amp; Export Options
                </span>
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#FFFFFF] dark:bg-[#230D16] border border-[#E8E8EE] dark:border-[#421C2B]">
                  {(['executive', 'modern', 'classic'] as const).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setExportOpts((o) => ({ ...o, template: tpl }))}
                      className={`px-3 py-1 rounded-full text-xs font-semibold capitalize transition-all ${
                        exportOpts.template === tpl
                          ? 'nav-pill-active'
                          : 'text-[#70555E] dark:text-[#C2A4AE]'
                      }`}
                    >
                      {tpl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <ToggleSwitch
                  checked={exportOpts.showLogo}
                  onChange={(v) => setExportOpts((o) => ({ ...o, showLogo: v }))}
                  label="Company Logo"
                />
                <ToggleSwitch
                  checked={exportOpts.showBankDetails}
                  onChange={(v) => setExportOpts((o) => ({ ...o, showBankDetails: v }))}
                  label="Bank Details"
                />
                <ToggleSwitch
                  checked={exportOpts.showTaxInfo}
                  onChange={(v) => setExportOpts((o) => ({ ...o, showTaxInfo: v }))}
                  label="Tax & Tax ID"
                />
                <ToggleSwitch
                  checked={exportOpts.showNotes}
                  onChange={(v) => setExportOpts((o) => ({ ...o, showNotes: v }))}
                  label="Notes & Sign"
                />
              </div>
            </div>

            {/* Live Clean Invoice Preview Card */}
            <div className="rounded-2xl bg-white text-[#1F0F16] border border-[#E8E8EE] shadow-sm overflow-hidden">
              {/* Header */}
              <div
                className="p-6 flex items-start justify-between gap-4"
                style={
                  exportOpts.template === 'executive'
                    ? { backgroundColor: accentHex, color: '#FFFFFF' }
                    : exportOpts.template === 'modern'
                    ? { backgroundColor: '#F7F3EF', borderLeft: `6px solid ${accentHex}` }
                    : { borderTop: `6px solid ${accentHex}`, borderBottom: '1px solid #ECE2D8' }
                }
              >
                <div className="flex items-start gap-3 min-w-0">
                  {exportOpts.showLogo && (workspace.invoiceProfile?.logoUrl || workspace.logoUrl) && (
                    <img
                      src={workspace.invoiceProfile?.logoUrl || workspace.logoUrl}
                      alt={workspace.name}
                      className="w-12 h-12 rounded-xl object-contain bg-white p-1 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-base truncate">{workspace.name}</p>
                    <p className="text-xs opacity-80 truncate">{workspace.address}</p>
                    <p className="text-xs opacity-75 truncate">{workspace.billingEmail}</p>
                    {exportOpts.showTaxInfo && workspace.invoiceProfile?.taxId && (
                      <p className="text-[11px] opacity-75">Tax ID: {workspace.invoiceProfile.taxId}</p>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">Invoice</p>
                  <p className="text-lg font-bold">{inspectedInvoice.invoiceNumber}</p>
                  <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-black/10">
                    {inspectedInvoice.status}
                  </span>
                </div>
              </div>

              {/* Meta & Client */}
              <div className="p-6 space-y-5">
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C707A]">
                      Bill To
                    </p>
                    <p className="font-bold text-sm mt-1">{inspectedClient?.businessName || 'Client'}</p>
                    {inspectedClient?.name && <p className="text-[#5F4B53]">{inspectedClient.name}</p>}
                    {inspectedClient?.email && <p className="text-[#5F4B53]">{inspectedClient.email}</p>}
                  </div>
                  <div className="p-3 rounded-xl bg-[#FAF6F1] border border-[#EDEDF2] space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[#755B64]">Issued</span>
                      <span className="font-semibold tabular-nums">{inspectedInvoice.issueDate}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#755B64]">Due</span>
                      <span className="font-semibold tabular-nums">{inspectedInvoice.dueDate}</span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-[#E8DCD0]">
                      <span className="font-semibold">Total</span>
                      <span className="font-bold tabular-nums" style={{ color: accentHex }}>
                        {formatIn(inspectedInvoice.totalAmount, inspectedInvoice.currency)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Items */}
                <div className="rounded-xl border border-[#EDEDF2] overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-[#FAF6F1] text-[#6A535C] text-left">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Item</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0E7DE]">
                      {inspectedInvoice.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2.5 px-3 font-medium">{it.description}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[#6A535C]">
                            {it.quantity}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                            {formatIn(it.quantity * it.unitPrice, inspectedInvoice.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Bank + Totals */}
                <div className="grid sm:grid-cols-2 gap-4 items-start text-xs">
                  {exportOpts.showBankDetails && workspace.invoiceProfile?.bankName ? (
                    <div className="p-3.5 rounded-xl bg-[#F6F0FA] border border-[#E1D5F4] space-y-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: accentHex }}>
                        Bank Transfer Details
                      </p>
                      <p className="font-semibold">{workspace.invoiceProfile.bankName}</p>
                      <p className="text-[#5F4B53]">{workspace.invoiceProfile.accountName}</p>
                      <p className="font-bold text-sm tabular-nums">
                        {workspace.invoiceProfile.accountNumber}
                      </p>
                    </div>
                  ) : (
                    <div />
                  )}

                  <div className="space-y-1.5">
                    {exportOpts.showTaxInfo && (
                      <div className="flex justify-between text-[#6A535C]">
                        <span>Tax ({inspectedInvoice.taxRate}%)</span>
                        <span className="tabular-nums">
                          {formatIn(
                            Math.round(
                              (inspectedInvoice.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0) *
                                inspectedInvoice.taxRate) /
                                100
                            ),
                            inspectedInvoice.currency
                          )}
                        </span>
                      </div>
                    )}
                    {inspectedInvoice.discountAmount > 0 && (
                      <div className="flex justify-between text-[#6A535C]">
                        <span>Discount</span>
                        <span className="tabular-nums">-{formatIn(inspectedInvoice.discountAmount, inspectedInvoice.currency)}</span>
                      </div>
                    )}
                    <div
                      className="p-3 rounded-xl text-white flex items-center justify-between font-bold text-sm"
                      style={{ backgroundColor: accentHex }}
                    >
                      <span>Total Due</span>
                      <span className="tabular-nums">{formatIn(inspectedInvoice.totalAmount, inspectedInvoice.currency)}</span>
                    </div>
                    {(inspectedInvoice.currency || 'NGN') !== displayCurrency && (
                      <p className="text-[11px] text-right text-[#6A535C]">
                        ≈ {moneyFull(inspectedInvoice.totalAmount, inspectedInvoice.currency)} in {displayCurrency}
                      </p>
                    )}
                  </div>
                </div>

                {exportOpts.showNotes && (
                  <div className="pt-3 border-t border-[#F0E7DE] flex items-end justify-between gap-4 text-[11px] text-[#6A535C]">
                    <p className="max-w-xs">{inspectedInvoice.notes || workspace.invoiceProfile?.defaultNotes}</p>
                    {workspace.invoiceProfile?.signatureName && (
                      <div className="text-right shrink-0">
                        <p className="font-semibold text-[#1F0F16]">
                          {workspace.invoiceProfile.signatureName}
                        </p>
                        <p>Authorized Signatory</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* CREATE MULTI-LINE INVOICE DRAWER */}
      <SlideOverDrawer
        open={showCreateInvoice}
        onClose={() => setShowCreateInvoice(false)}
        title="New Invoice"
        subtitle="Add itemized lines, VAT, and preferred style"
        icon={Receipt}
        tone="sage"
        maxWidth="sm:max-w-xl"
        footer={
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE]">Total ({draftCurrency})</p>
              <p className="text-base font-bold tabular-nums">{formatIn(draftTotal, draftCurrency)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateInvoice(false)}
                className="px-4 py-2 text-sm font-semibold bento-soft rounded-full"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="create-invoice-form"
                className="px-5 py-2 text-sm font-semibold btn-burgundy rounded-full"
              >
                Create Invoice
              </button>
            </div>
          </div>
        }
      >
        <form id="create-invoice-form" onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Client</label>
              <select
                required
                value={invForm.clientId}
                onChange={(e) => setInvForm({ ...invForm, clientId: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.businessName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Due Date</label>
              <input
                type="date"
                value={invForm.dueDate}
                onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="invoice-currency" className="block text-xs font-semibold mb-1.5">
                Invoice currency
              </label>
              <select
                id="invoice-currency"
                value={draftCurrency}
                onChange={(e) => setInvForm({ ...invForm, currency: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
              >
                {(supportedCurrencies.includes(draftCurrency) ? supportedCurrencies : [draftCurrency, ...supportedCurrencies]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[#70555E] dark:text-[#C2A4AE]">
                Your client sees and pays this invoice in {draftCurrency}.
              </p>
            </div>
          </div>

          {/* Multi-line items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold">Line Items</label>
              <button
                type="button"
                onClick={() =>
                  setLineItems((prev) => [...prev, { description: '', quantity: 1, unitPrice: 0 }])
                }
                className="text-xs font-semibold text-[#6F1634] dark:text-[#E6C5A3] inline-flex items-center gap-1 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add Line
              </button>
            </div>
            {lineItems.map((it, idx) => (
              <div key={idx} className="p-3 rounded-xl bento-soft space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    required
                    value={it.description}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, description: e.target.value } : row))
                      )
                    }
                    placeholder="Service or deliverable description"
                    className="flex-1 px-3 py-2 text-sm rounded-xl input-surface"
                  />
                  {lineItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLineItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 text-[#9F1F44] hover:bg-black/5 rounded-lg"
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    value={it.quantity}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, quantity: Number(e.target.value) } : row
                        )
                      )
                    }
                    placeholder="Qty"
                    className="px-3 py-2 text-sm rounded-xl input-surface tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    value={it.unitPrice || ''}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, unitPrice: Number(e.target.value) } : row
                        )
                      )
                    }
                    placeholder={`Unit price (${draftCurrency})`}
                    className="px-3 py-2 text-sm rounded-xl input-surface tabular-nums"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="invoice-tax" className="block text-xs font-semibold mb-1.5">Tax / VAT (%)</label>
              <input
                id="invoice-tax"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={invForm.taxRate}
                onChange={(e) => setInvForm({ ...invForm, taxRate: Math.min(100, Math.max(0, Number(e.target.value))) })}
                className="w-full px-3.5 py-2 text-sm input-surface rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Discount ({draftCurrency})</label>
              <input
                type="number"
                min={0}
                value={invForm.discountAmount}
                onChange={(e) => setInvForm({ ...invForm, discountAmount: Number(e.target.value) })}
                className="w-full px-3.5 py-2 text-sm input-surface rounded-xl tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Default Style</label>
            <div className="grid grid-cols-3 gap-2">
              {(['executive', 'modern', 'classic'] as const).map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => setInvForm({ ...invForm, templateStyle: tpl })}
                  className={`py-2 rounded-xl text-xs font-semibold capitalize border ${
                    invForm.templateStyle === tpl ? 'nav-pill-active border-transparent' : 'input-surface'
                  }`}
                >
                  {tpl}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Notes</label>
            <input
              value={invForm.notes}
              onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm input-surface rounded-xl"
            />
          </div>
        </form>
      </SlideOverDrawer>

      {/* PAYSTACK TEST CHECKOUT MODAL */}
      <NombaCheckoutModal
        open={Boolean(checkoutTarget)}
        target={checkoutTarget}
        onClose={() => setCheckoutTarget(null)}
        onSuccess={async () => {
          await load();
        }}
      />
    </div>
  );
}
