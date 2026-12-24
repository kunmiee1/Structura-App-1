import React, { useEffect, useState } from 'react';
import { GoogleCalendarCard } from './GoogleCalendarIntegration';
import {
  Activity,
  Building2,
  Check,
  Lock,
  Palette,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import type {
  AuditLog,
  PermissionKey,
  PricingPlan,
  Profile,
  RoleDefinition,
  WorkspaceMember,
} from '../../types/database';
import {
  BentoKpiRow,
  OptionPills,
  SegmentedTabs,
  SlideOverDrawer,
  type BentoKpiItem,
} from '../ui/StructuraMark';
import { NombaCheckoutModal, type NombaCheckoutTarget } from './NombaCheckoutModal';
import { CurrencySwitcher } from '../../context/CurrencyContext';

const BRAND_SWATCHES = [
  { name: 'Burgundy', hex: '#6F1634' },
  { name: 'Forest', hex: '#14532D' },
  { name: 'Royal Indigo', hex: '#3730A3' },
  { name: 'Terracotta', hex: '#9A3412' },
  { name: 'Midnight Slate', hex: '#1E293B' },
  { name: 'Imperial Plum', hex: '#6B21A8' },
];

const ALL_PERMISSIONS: { key: PermissionKey; label: string }[] = [
  { key: 'clients.read', label: 'View Clients' },
  { key: 'clients.write', label: 'Edit Clients' },
  { key: 'projects.read', label: 'View Projects' },
  { key: 'projects.write', label: 'Edit Projects' },
  { key: 'tasks.read', label: 'View Tasks' },
  { key: 'tasks.write', label: 'Edit Tasks' },
  { key: 'files.read', label: 'View Files' },
  { key: 'files.write', label: 'Upload Files' },
  { key: 'sops.read', label: 'View SOPs' },
  { key: 'sops.write', label: 'Edit SOPs' },
  { key: 'chat.read', label: 'Read Chat' },
  { key: 'chat.write', label: 'Post Chat' },
  { key: 'crm.read', label: 'View Pipeline' },
  { key: 'crm.write', label: 'Edit Pipeline' },
  { key: 'invoices.read', label: 'View Invoices' },
  { key: 'invoices.write', label: 'Create Invoices' },
  { key: 'billing.read', label: 'Billing' },
  { key: 'analytics.read', label: 'Analytics' },
  { key: 'reports.read', label: 'Export CSV' },
  { key: 'users.manage', label: 'Manage Team' },
  { key: 'settings.manage', label: 'Settings' },
  { key: 'audit.read', label: 'Audit Logs' },
];

interface AdminOverviewResponse {
  members: (WorkspaceMember & {
    profile?: Profile;
    roleLabel?: string;
    isOwner?: boolean;
    inviteExpiresAt?: string;
  })[];
  roles: RoleDefinition[];
  auditLogs: AuditLog[];
}

const ACCESS_AREAS: [string, string][] = [
  ['clients', 'clients'],
  ['projects', 'projects'],
  ['tasks', 'tasks'],
  ['files', 'files'],
  ['sops', 'SOPs'],
  ['chat', 'team messages'],
  ['crm', 'the sales pipeline'],
  ['billing', 'billing'],
  ['invoices', 'invoices'],
];

function describeAccess(perms: PermissionKey[]): string[] {
  const set = new Set(perms);
  const lines: string[] = [];
  for (const [area, label] of ACCESS_AREAS) {
    if (set.has(`${area}.write` as PermissionKey)) lines.push(`View and manage ${label}`);
    else if (set.has(`${area}.read` as PermissionKey)) lines.push(`View ${label}`);
  }
  if (set.has('analytics.read') || set.has('reports.read')) lines.push('See analytics and reports');
  if (set.has('users.manage')) lines.push('Invite and manage team members');
  if (set.has('settings.manage')) lines.push('Change company settings');
  if (set.has('audit.read')) lines.push('View the activity log');
  return lines;
}

function roleOptionLabel(role: RoleDefinition) {
  if (role.isSystem && role.slug === 'admin') return 'Admin · full access';
  if (role.isSystem && role.slug === 'member') return 'Team Member · standard access';
  if (role.isSystem && role.slug === 'client') return 'Client · client portal only';
  return `${role.name} · custom role`;
}

function sortRoles(roles: RoleDefinition[]) {
  const order = (r: RoleDefinition) =>
    r.isSystem ? (r.slug === 'member' ? 0 : r.slug === 'admin' ? 1 : 3) : 2;
  return [...roles].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
}

export function AdminSettingsModule() {
  const { session, can, hasFeature, refreshSession } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [tab, setTab] = useState<'brand' | 'team' | 'integrations' | 'audit' | 'profile'>(() =>
    new URLSearchParams(window.location.search).has('google') ? 'integrations' : 'brand'
  );
  const [adminData, setAdminData] = useState<AdminOverviewResponse | null>(null);
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [checkoutTarget, setCheckoutTarget] = useState<NombaCheckoutTarget | null>(null);

  const [wsForm, setWsForm] = useState({
    name: session?.activeWorkspace.name || '',
    industry: session?.activeWorkspace.industry || '',
    website: session?.activeWorkspace.website || '',
    billingEmail: session?.activeWorkspace.billingEmail || '',
    address: session?.activeWorkspace.address || '',
    brandColor: session?.activeWorkspace.brandColor || '#6F1634',
    logoUrl: session?.activeWorkspace.logoUrl || '',
  });
  const [profileForm, setProfileForm] = useState({
    fullName: session?.user.fullName || '',
    jobTitle: session?.user.jobTitle || '',
    phone: session?.user.phone || '',
    timezone: session?.user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  });
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showInvite, setShowInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteForm, setInviteForm] = useState({
    fullName: '',
    email: '',
    jobTitle: '',
    roleId: '',
  });
  const [memberBusy, setMemberBusy] = useState<string | null>(null);

  const [showNewRole, setShowNewRole] = useState(false);
  const [roleForm, setRoleForm] = useState<{
    name: string;
    description: string;
    permissions: PermissionKey[];
  }>({
    name: '',
    description: '',
    permissions: ['clients.read', 'projects.read', 'tasks.read', 'tasks.write'],
  });

  const canCustomBrand = hasFeature('customBranding');
  const canCustomRoles = hasFeature('customRoles');
  const roleChoices = sortRoles(adminData?.roles || []);
  const defaultInviteRoleId =
    roleChoices.find((r) => r.isSystem && r.slug === 'member')?.id || roleChoices[0]?.id || '';
  const selectedInviteRole = roleChoices.find((r) => r.id === (inviteForm.roleId || defaultInviteRoleId));
  const memberRoleId = (m: WorkspaceMember) =>
    m.customRoleId && roleChoices.some((r) => r.id === m.customRoleId && !r.isSystem)
      ? m.customRoleId
      : roleChoices.find((r) => r.isSystem && r.slug === m.roleKey)?.id || '';

  const load = async () => {
    if (!wsId || session?.activeMembership.roleKey === 'client') return;
    const [ov, bRes] = await Promise.all([
      apiRequest<AdminOverviewResponse>('/api/admin/overview', {}, wsId),
      apiRequest<{ plans: PricingPlan[] }>('/api/billing', {}, wsId),
    ]);
    setAdminData(ov);
    setPlans(bRes.plans.filter((p) => p.isActive));
  };

  useEffect(() => {
    setWsForm({
      name: session?.activeWorkspace.name || '',
      industry: session?.activeWorkspace.industry || '',
      website: session?.activeWorkspace.website || '',
      billingEmail: session?.activeWorkspace.billingEmail || '',
      address: session?.activeWorkspace.address || '',
      brandColor: session?.activeWorkspace.brandColor || '#6F1634',
      logoUrl: session?.activeWorkspace.logoUrl || '',
    });
    setProfileForm({
      fullName: session?.user.fullName || '',
      jobTitle: session?.user.jobTitle || '',
      phone: session?.user.phone || '',
      timezone: session?.user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    });
    void load();
  }, [wsId, session?.activeWorkspace.brandColor, session?.activeWorkspace.logoUrl]);

  const handleWorkspaceLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Upload a PNG, JPG, or WebP logo.');
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      setErrorMsg('Logo must be under 1.5MB.');
      return;
    }
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setWsForm((prev) => ({ ...prev, logoUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const payload: Record<string, string> = {
        name: wsForm.name,
        industry: wsForm.industry,
        website: wsForm.website,
        billingEmail: wsForm.billingEmail,
        address: wsForm.address,
      };
      if (canCustomBrand) {
        payload.brandColor = wsForm.brandColor;
        payload.logoUrl = wsForm.logoUrl;
      }
      await apiRequest(
        '/api/workspaces/current',
        { method: 'PATCH', body: JSON.stringify(payload) },
        wsId
      );
      await refreshSession();
      setSavedMsg('Company settings & branding saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    setErrorMsg(null);
    await apiRequest('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(profileForm) }, wsId);
    await refreshSession();
    setSavedMsg('Profile updated.');
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    setInviteError(null);
    const roleId = inviteForm.roleId || defaultInviteRoleId;
    let emailConfigured = true;
    try {
      const res = await apiRequest<{ emailConfigured?: boolean }>(
        '/api/admin/members',
        { method: 'POST', body: JSON.stringify({ ...inviteForm, roleId }) },
        wsId
      );
      emailConfigured = res.emailConfigured !== false;
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Could not add this member.');
      return;
    }
    setShowInvite(false);
    setSavedMsg(
      emailConfigured
        ? `Invitation sent to ${inviteForm.email.trim()}. They’ll get an email to create their login.`
        : `${inviteForm.fullName.trim()} was added, but email isn’t set up, so no invitation email was sent.`
    );
    setInviteForm({ fullName: '', email: '', jobTitle: '', roleId: '' });
    await load();
  };

  const handleToggleMemberStatus = async (m: WorkspaceMember) => {
    if (!wsId) return;
    const nextStatus = m.status === 'active' ? 'deactivated' : 'active';
    try {
      await apiRequest(
        `/api/admin/members/${m.id}`,
        { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
        wsId
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update this member.');
      return;
    }
    await load();
  };

  const memberAction = async (
    m: WorkspaceMember,
    action: 'resend' | 'cancel' | 'role',
    roleId?: string
  ) => {
    if (!wsId) return;
    setErrorMsg(null);
    setSavedMsg(null);
    if (action === 'cancel' && !window.confirm('Cancel this invitation? The link in their email will stop working.')) return;
    setMemberBusy(m.id);
    try {
      if (action === 'resend') {
        await apiRequest(`/api/admin/members/${m.id}/resend-invite`, { method: 'POST' }, wsId);
        setSavedMsg('A fresh invitation email is on its way. The old link no longer works.');
      } else if (action === 'cancel') {
        await apiRequest(`/api/admin/members/${m.id}/invite`, { method: 'DELETE' }, wsId);
        setSavedMsg('Invitation cancelled.');
      } else {
        await apiRequest(
          `/api/admin/members/${m.id}`,
          { method: 'PATCH', body: JSON.stringify({ roleId }) },
          wsId
        );
        setSavedMsg('Access updated. It applies the next time they load a page.');
      }
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setMemberBusy(null);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    await apiRequest('/api/admin/roles', { method: 'POST', body: JSON.stringify(roleForm) }, wsId);
    setShowNewRole(false);
    setRoleForm({ name: '', description: '', permissions: ['clients.read', 'projects.read'] });
    await load();
  };

  const triggerPlanUpgrade = (planId: 'plan_operations' | 'plan_enterprise') => {
    const target = plans.find((p) => p.id === planId);
    if (!target) return;
    setCheckoutTarget({
      purpose: 'subscription_upgrade',
      title: `Upgrade to ${target.name}`,
      subtitle: 'Unlock immediately with Nomba checkout',
      amount: target.monthlyPrice,
      planId: target.id,
      billingCycle: 'monthly',
    });
  };

  const activeMembers = adminData?.members.filter((m) => m.status === 'active').length ?? 0;
  const totalMembers = adminData?.members.length ?? 0;

  const kpis: BentoKpiItem[] = [
    {
      label: 'Team Members',
      value: totalMembers || '—',
      leftLabel: 'Active',
      leftVal: activeMembers,
      rightLabel: 'Roles',
      rightVal: adminData?.roles.length ?? 0,
      ratio: 0.85,
      color: '#15803D',
      icon: Users,
      tone: 'sage',
    },
    {
      label: 'Brand Theme',
      value: canCustomBrand ? wsForm.brandColor.toUpperCase() : 'Default',
      leftLabel: 'Access',
      leftVal: canCustomBrand ? 'Custom' : 'Growth+',
      rightLabel: 'Logo',
      rightVal: wsForm.logoUrl ? 'Set' : 'Default',
      ratio: 0.9,
      color: '#6D28D9',
      icon: Palette,
      tone: 'lavender',
    },
    {
      label: 'RBAC Roles',
      value: adminData?.roles.length ?? '—',
      leftLabel: 'Custom',
      leftVal: canCustomRoles ? 'Unlocked' : 'Scale',
      rightLabel: 'Mode',
      rightVal: 'Active',
      ratio: 0.8,
      color: '#B45309',
      icon: ShieldCheck,
      tone: 'sand',
    },
    {
      label: 'Audit Events',
      value: adminData?.auditLogs.length ?? '—',
      leftLabel: 'Tracked',
      leftVal: 'Live',
      rightLabel: 'Scope',
      rightVal: 'Tenant',
      ratio: 0.8,
      color: '#A5264F',
      icon: Activity,
      tone: 'rose',
    },
  ];

  const togglePermission = (perm: PermissionKey) => {
    setRoleForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
          Settings
        </h1>
        <SegmentedTabs
          value={tab}
          onChange={(next) => {
            setSavedMsg(null);
            setErrorMsg(null);
            setTab(next);
          }}
          items={[
            { value: 'brand', label: 'Brand & Company', tone: 'lavender' },
            { value: 'team', label: 'Team & Roles', tone: 'sage' },
            { value: 'integrations', label: 'Integrations', tone: 'sky' },
            { value: 'audit', label: 'Activity', tone: 'sand' },
            { value: 'profile', label: 'Profile', tone: 'rose' },
          ]}
        />
      </div>

      <BentoKpiRow items={kpis} />

      {savedMsg && (
        <div className="px-5 py-3.5 section-sage text-[#15803D] dark:text-[#92E3B5] text-sm font-semibold inline-flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{savedMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="px-5 py-3.5 section-rose text-[#9F1F44] dark:text-[#F4B8CA] text-sm font-medium">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: BRAND & COMPANY */}
      {tab === 'brand' && (
        <form onSubmit={handleSaveWorkspace} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Custom Branding Card (Higher Plans Only) */}
          <div className="lg:col-span-5 section-lavender p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#EAE2FB] dark:bg-[#2C1D4A] text-[#6D28D9] dark:text-[#D7C4FA] flex items-center justify-center">
                  <Palette className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-semibold">Custom Brand &amp; Logo</h2>
                  <p className="text-xs text-[#6C525B] dark:text-[#C6A8B2]">
                    Growth &amp; Scale plans
                  </p>
                </div>
              </div>
              {!canCustomBrand && <Lock className="w-4 h-4 text-[#6D28D9] dark:text-[#D7C4FA]" />}
            </div>

            {canCustomBrand ? (
              <div className="space-y-5">
                {/* Color Swatches */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold">Brand Color</label>
                  <div className="grid grid-cols-3 gap-2">
                    {BRAND_SWATCHES.map((sw) => {
                      const active = wsForm.brandColor.toLowerCase() === sw.hex.toLowerCase();
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() => setWsForm({ ...wsForm, brandColor: sw.hex })}
                          className={`px-3 py-2 rounded-xl border bg-[#FFFFFF] dark:bg-[#231438] flex items-center gap-2 text-xs font-medium transition-all ${
                            active
                              ? 'border-[#2E0B18] dark:border-white ring-2 ring-black/10'
                              : 'border-[#DFD5F6] dark:border-[#3D2A63]'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-full shrink-0 border border-black/10"
                            style={{ backgroundColor: sw.hex }}
                          />
                          <span className="truncate">{sw.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2.5 pt-1">
                    <input
                      type="color"
                      value={wsForm.brandColor}
                      onChange={(e) => setWsForm({ ...wsForm, brandColor: e.target.value })}
                      className="w-10 h-10 rounded-xl cursor-pointer border border-[#DFD5F6] bg-transparent p-0.5"
                      aria-label="Custom hex color picker"
                    />
                    <input
                      value={wsForm.brandColor}
                      onChange={(e) => setWsForm({ ...wsForm, brandColor: e.target.value })}
                      className="flex-1 px-3 py-2 text-xs font-semibold uppercase rounded-xl input-surface"
                    />
                    <button
                      type="button"
                      onClick={() => setWsForm({ ...wsForm, brandColor: '#6F1634' })}
                      className="p-2 rounded-xl bento-soft"
                      title="Reset to default burgundy"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Custom Logo Upload */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold">Company Logo</label>
                  <div className="p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#231438] border border-dashed border-[#CDBDF2] dark:border-[#49327A] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {wsForm.logoUrl ? (
                        <img
                          src={wsForm.logoUrl}
                          alt="Workspace logo"
                          className="w-11 h-11 rounded-xl object-contain bg-white border border-[#E8E8EE] p-1 shrink-0"
                        />
                      ) : (
                        <span className="w-11 h-11 rounded-xl bg-[#F4F0FD] dark:bg-[#2E1E4E] text-[#6D28D9] dark:text-[#D7C4FA] flex items-center justify-center shrink-0">
                          <Building2 className="w-5 h-5" />
                        </span>
                      )}
                      <span className="text-xs text-[#6C525B] dark:text-[#C6A8B2] truncate">
                        {wsForm.logoUrl ? 'Custom logo active' : 'Using default logo'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <label className="px-3 py-1.5 text-xs font-semibold btn-burgundy rounded-full cursor-pointer inline-flex items-center gap-1">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleWorkspaceLogoUpload}
                          className="hidden"
                        />
                      </label>
                      {wsForm.logoUrl && (
                        <button
                          type="button"
                          onClick={() => setWsForm({ ...wsForm, logoUrl: '' })}
                          className="px-2.5 py-1.5 text-xs font-semibold bento-soft rounded-full"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-[#FFFFFF]/85 dark:bg-[#231438] border border-[#E1D5F4] dark:border-[#3E2A63] space-y-3">
                <p className="text-sm font-semibold">Custom Brand Colors &amp; Logo</p>
                <p className="text-xs text-[#6C525B] dark:text-[#C6A8B2]">
                  Upgrade to Growth to customize your workspace theme color and display your company logo in the menu.
                </p>
                <button
                  type="button"
                  onClick={() => triggerPlanUpgrade('plan_operations')}
                  className="w-full py-2.5 text-xs font-semibold btn-burgundy rounded-full inline-flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Upgrade to Growth</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Company Details */}
          <div className="lg:col-span-7 bento-card p-6 sm:p-7 space-y-4">
            <h2 className="text-base font-semibold">Company Information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Company Name</label>
                <input
                  disabled={!can('settings.manage')}
                  value={wsForm.name}
                  onChange={(e) => setWsForm({ ...wsForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Industry</label>
                <input
                  disabled={!can('settings.manage')}
                  value={wsForm.industry}
                  onChange={(e) => setWsForm({ ...wsForm, industry: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Website</label>
                <input
                  disabled={!can('settings.manage')}
                  value={wsForm.website}
                  onChange={(e) => setWsForm({ ...wsForm, website: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Billing Email</label>
                <input
                  disabled={!can('settings.manage')}
                  value={wsForm.billingEmail}
                  onChange={(e) => setWsForm({ ...wsForm, billingEmail: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Address</label>
              <input
                disabled={!can('settings.manage')}
                value={wsForm.address}
                onChange={(e) => setWsForm({ ...wsForm, address: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              />
            </div>
            {can('settings.manage') && (
              <div className="pt-2 flex justify-end">
                <button type="submit" className="px-6 py-2.5 text-sm font-semibold btn-burgundy rounded-full">
                  Save Changes
                </button>
              </div>
            )}
          </div>
        </form>
      )}

      {/* TAB 2: TEAM & ROLES */}
      {tab === 'team' && adminData && (
        <div className="space-y-6">
          <div className="bento-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E8E8EE] dark:border-[#3E1A28] flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Team Members ({adminData.members.length})</h2>
              {can('users.manage') && (
                <button
                  type="button"
                  onClick={() => setShowInvite(true)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold btn-burgundy rounded-full inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Invite</span>
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="table-head-surface border-b text-left text-xs text-[#70555E] dark:text-[#C2A4AE]">
                  <tr>
                    <th className="py-3 px-6 font-semibold">Member</th>
                    <th className="py-3 px-6 font-semibold">Role</th>
                    <th className="hidden sm:table-cell py-3 px-6 font-semibold">Status</th>
                    <th className="py-3 px-6 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826]">
                  {adminData.members.map((m) => (
                    <tr key={m.id} className="hover:bg-[#F7F7FA] dark:hover:bg-[#2C101B]">
                      <td className="py-3.5 px-6">
                        <p className="font-semibold">{m.profile?.fullName}</p>
                        <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">{m.profile?.email}</p>
                      </td>
                      <td className="py-3.5 px-6 font-semibold text-[#6F1634] dark:text-[#E6C5A3]">
                        {can('users.manage') && !m.isOwner && m.userId !== session?.user.id ? (
                          <select
                            value={memberRoleId(m)}
                            disabled={memberBusy === m.id}
                            onChange={(e) => void memberAction(m, 'role', e.target.value)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-full input-surface max-w-[200px]"
                            aria-label={`Access for ${m.profile?.fullName || 'member'}`}
                          >
                            {roleChoices.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.isSystem
                                  ? r.slug === 'admin'
                                    ? 'Admin'
                                    : r.slug === 'client'
                                      ? 'Client'
                                      : 'Team Member'
                                  : r.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs">
                            {m.isOwner ? 'Owner' : m.roleLabel || m.roleKey}
                          </span>
                        )}
                      </td>
                      <td className="hidden sm:table-cell py-3.5 px-6 text-xs">
                        {m.status === 'invited' ? (
                          <span className="inline-flex flex-col">
                            <span className="px-2 py-0.5 rounded-full bg-[#FFF4E5] text-[#8A5A00] dark:bg-[#3A2A10] dark:text-[#F3CF8E] font-semibold w-fit">
                              Invite pending
                            </span>
                            {m.inviteExpiresAt && (
                              <span className="mt-1 text-[11px] text-[#70555E] dark:text-[#C2A4AE]">
                                {Date.parse(m.inviteExpiresAt) < Date.now()
                                  ? 'Link expired'
                                  : `Expires ${new Date(m.inviteExpiresAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}`}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="capitalize">{m.status}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        {can('users.manage') && !m.isOwner && m.userId !== session?.user.id &&
                          (m.status === 'invited' ? (
                            <span className="inline-flex gap-3">
                              <button
                                type="button"
                                disabled={memberBusy === m.id}
                                onClick={() => void memberAction(m, 'resend')}
                                className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] hover:underline disabled:opacity-50"
                              >
                                Resend invite
                              </button>
                              <button
                                type="button"
                                disabled={memberBusy === m.id}
                                onClick={() => void memberAction(m, 'cancel')}
                                className="text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE] hover:underline disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleToggleMemberStatus(m)}
                              className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A] hover:underline"
                            >
                              {m.status === 'active' ? 'Deactivate' : 'Reactivate'}
                            </button>
                          ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bento-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Roles ({adminData.roles.length})</h2>
              {can('users.manage') &&
                (canCustomRoles ? (
                  <button
                    type="button"
                    onClick={() => setShowNewRole(true)}
                    className="px-4 py-2 text-xs font-semibold btn-burgundy rounded-full inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Role</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => triggerPlanUpgrade('plan_enterprise')}
                    className="px-4 py-2 text-xs font-semibold section-lavender text-[#5B3CA6] dark:text-[#D9CCFA] rounded-full inline-flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Unlock Custom Roles (Scale)</span>
                  </button>
                ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {adminData.roles.map((r, idx) => (
                <div
                  key={r.id}
                  className={`${
                    idx % 3 === 0 ? 'section-sage' : idx % 3 === 1 ? 'section-apricot' : 'section-lavender'
                  } p-5`}
                >
                  <p className="font-semibold text-sm">{r.name}</p>
                  <p className="text-xs text-[#6C525B] dark:text-[#C6A8B2] mt-1">{r.description}</p>
                  <p className="mt-3 text-xs font-semibold text-[#6F1634] dark:text-[#E6C5A3]">
                    {r.permissions.length} permissions
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'integrations' && (
        <div className="space-y-4 max-w-3xl">
          <GoogleCalendarCard />
        </div>
      )}

      {/* TAB 3: ACTIVITY */}
      {tab === 'audit' && adminData && (
        <div className="bento-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="table-head-surface border-b text-left text-xs text-[#70555E] dark:text-[#C2A4AE]">
              <tr>
                <th className="py-3.5 px-6 font-semibold">Time</th>
                <th className="py-3.5 px-6 font-semibold">Actor</th>
                <th className="py-3.5 px-6 font-semibold">Action</th>
                <th className="py-3.5 px-6 font-semibold">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFF3] dark:divide-[#3B1826]">
              {adminData.auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-[#70555E] dark:text-[#C2A4AE]">
                    No activity recorded yet.
                  </td>
                </tr>
              ) : (
                adminData.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3.5 px-6 text-xs text-[#70555E] dark:text-[#C2A4AE] tabular-nums">
                      {log.createdAt.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="py-3.5 px-6">{log.actorEmail}</td>
                    <td className="py-3.5 px-6 text-xs font-semibold text-[#6F1634] dark:text-[#E6C5A3]">
                      {log.action}
                    </td>
                    <td className="py-3.5 px-6 text-xs text-[#70555E] dark:text-[#C2A4AE]">
                      {log.resourceType}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: PROFILE */}
      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="bento-card p-6 sm:p-7 max-w-xl space-y-4">
          <h2 className="text-base font-semibold">My Account</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Full Name</label>
              <input
                required
                value={profileForm.fullName}
                onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Job Title</label>
              <input
                value={profileForm.jobTitle}
                onChange={(e) => setProfileForm({ ...profileForm, jobTitle: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Phone</label>
              <input
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Timezone</label>
              <input
                value={profileForm.timezone}
                onChange={(e) => setProfileForm({ ...profileForm, timezone: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
              />
            </div>
            <div>
              <p className="block text-xs font-semibold mb-1.5">Display currency</p>
              <CurrencySwitcher className="[&>span]:sr-only" />
              <p className="mt-1 text-[11px] text-[#70555E] dark:text-[#C2A4AE]">
                Prices and totals across your dashboard show in this currency. Saved straight away.
              </p>
            </div>
          </div>
          <button type="submit" className="px-6 py-2.5 text-sm font-semibold btn-burgundy rounded-full">
            Save Profile
          </button>
        </form>
      )}

      {/* INVITE MEMBER DRAWER */}
      <SlideOverDrawer
        open={showInvite}
        onClose={() => {
          setShowInvite(false);
          setInviteError(null);
        }}
        title="Invite Member"
        icon={Users}
        tone="sage"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowInvite(false)}
              className="px-4 py-2 text-sm font-semibold bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="invite-member-form"
              className="px-5 py-2 text-sm font-semibold btn-burgundy rounded-full"
            >
              Send invitation
            </button>
          </div>
        }
      >
        <form id="invite-member-form" onSubmit={handleInviteMember} className="space-y-4">
          {inviteError && (
            <div className="rounded-2xl px-4 py-3 text-sm bg-[#FDF0F3] text-[#9F1F44] dark:bg-[#3A1624] dark:text-[#F4B8CA]">
              {inviteError}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold mb-1.5">Full Name</label>
            <input
              required
              value={inviteForm.fullName}
              onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Work Email</label>
            <input
              type="email"
              required
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Job title (optional)</label>
            <input
              value={inviteForm.jobTitle}
              onChange={(e) => setInviteForm({ ...inviteForm, jobTitle: e.target.value })}
              placeholder="e.g. Accountant"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Access</label>
            <select
              value={inviteForm.roleId || defaultInviteRoleId}
              onChange={(e) => setInviteForm({ ...inviteForm, roleId: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            >
              {roleChoices.map((r) => (
                <option key={r.id} value={r.id}>
                  {roleOptionLabel(r)}
                </option>
              ))}
            </select>
            {selectedInviteRole && (
              <div className="mt-3 rounded-2xl section-cream p-4">
                <p className="text-xs font-semibold mb-2">They will be able to:</p>
                <ul className="space-y-1 text-xs text-[#5C434C] dark:text-[#D2B5BF]">
                  {(selectedInviteRole.isSystem && selectedInviteRole.slug === 'admin'
                    ? ['Everything in this workspace, including billing, settings and team']
                    : describeAccess(selectedInviteRole.permissions)
                  ).map((line) => (
                    <li key={line} className="flex gap-2">
                      <span className="text-[#A5264F] dark:text-[#D6B08A]">✓</span>
                      {line}
                    </li>
                  ))}
                </ul>
                {!canCustomRoles && (
                  <p className="mt-3 text-[11px] text-[#70555E] dark:text-[#C2A4AE]">
                    Need finer control? Custom roles are available on the Scale plan.
                  </p>
                )}
              </div>
            )}
          </div>
          <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
            We’ll email them a secure link to create their own password. The link expires in 7 days.
          </p>
        </form>
      </SlideOverDrawer>

      {/* CUSTOM ROLE DRAWER */}
      <SlideOverDrawer
        open={showNewRole}
        onClose={() => setShowNewRole(false)}
        title="New Custom Role"
        icon={ShieldCheck}
        tone="lavender"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewRole(false)}
              className="px-4 py-2 text-sm font-semibold bento-soft rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-role-form"
              className="px-5 py-2 text-sm font-semibold btn-burgundy rounded-full"
            >
              Create Role
            </button>
          </div>
        }
      >
        <form id="new-role-form" onSubmit={handleCreateRole} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Role Name</label>
            <input
              required
              value={roleForm.name}
              onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
              placeholder="Finance Manager"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Description</label>
            <input
              value={roleForm.description}
              onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-2">Permissions</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_PERMISSIONS.map((p) => {
                const active = roleForm.permissions.includes(p.key);
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => togglePermission(p.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      active
                        ? 'section-lavender text-[#5B3CA6] dark:text-[#D9CCFA]'
                        : 'input-surface text-[#70555E]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        </form>
      </SlideOverDrawer>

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
