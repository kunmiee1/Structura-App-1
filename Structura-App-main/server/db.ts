import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from './supabase.ts';
import type {
  AttendanceRecord,
  MemberInvite,
  SupportMessage,
  SupportTicket,
  AuditLog,
  CalendarEvent,
  ChatMessage,
  Client,
  ContactInquiry,
  Conversation,
  Invoice,
  Lead,
  NotificationItem,
  OnboardingSubmission,
  PaymentTransaction,
  PermissionKey,
  PlanFeatureFlags,
  PricingPlan,
  Profile,
  Project,
  RecurringTask,
  RoleDefinition,
  SopDocument,
  Subscription,
  TaskItem,
  Workspace,
  WorkspaceFile,
  WorkspaceMember,
} from '../src/types/database.ts';

export interface StoredCredential {
  userId: string;
  passwordHash: string;
  resetToken?: string;
  resetExpiresAt?: string;
}

export interface DatabaseState {
  schemaVersion?: number;
  profiles: Profile[];
  credentials: StoredCredential[];
  workspaces: Workspace[];
  roles: RoleDefinition[];
  workspaceMembers: WorkspaceMember[];
  clients: Client[];
  onboardingSubmissions: OnboardingSubmission[];
  projects: Project[];
  tasks: TaskItem[];
  recurringTasks: RecurringTask[];
  sops: SopDocument[];
  files: WorkspaceFile[];
  conversations: Conversation[];
  messages: ChatMessage[];
  calendarEvents: CalendarEvent[];
  leads: Lead[];
  pricingPlans: PricingPlan[];
  subscriptions: Subscription[];
  invoices: Invoice[];
  paymentTransactions: PaymentTransaction[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  contactInquiries: ContactInquiry[];
  emailBroadcasts?: EmailBroadcast[];
  attendanceRecords?: AttendanceRecord[];
  memberInvites?: MemberInvite[];
  supportTickets?: SupportTicket[];
  supportMessages?: SupportMessage[];
}

export interface EmailBroadcast {
  id: string;
  subject: string;
  headline: string;
  audience: 'all' | 'workspace_owners' | 'selected';
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  heroImageUrl?: string;
  sentByEmail: string;
  createdAt: string;
}

export const DEFAULT_PLAN_FEATURE_FLAGS: Record<string, PlanFeatureFlags> = {
  plan_foundation: {
    aiAssistant: false,
    crmPipeline: false,
    analytics: false,
    customBranding: false,
    customRoles: false,
    proInvoicing: true,
  },
  plan_operations: {
    aiAssistant: true,
    crmPipeline: true,
    analytics: true,
    customBranding: true,
    customRoles: false,
    proInvoicing: true,
  },
  plan_enterprise: {
    aiAssistant: true,
    crmPipeline: true,
    analytics: true,
    customBranding: true,
    customRoles: true,
    proInvoicing: true,
  },
};

const CURRENT_SCHEMA_VERSION = 3;

export const ALL_PERMISSIONS: PermissionKey[] = [
  'clients.read',
  'clients.write',
  'projects.read',
  'projects.write',
  'tasks.read',
  'tasks.write',
  'files.read',
  'files.write',
  'sops.read',
  'sops.write',
  'chat.read',
  'chat.write',
  'crm.read',
  'crm.write',
  'billing.read',
  'billing.write',
  'invoices.read',
  'invoices.write',
  'analytics.read',
  'reports.read',
  'users.manage',
  'settings.manage',
  'audit.read',
];

export const MEMBER_DEFAULT_PERMISSIONS: PermissionKey[] = [
  'clients.read',
  'clients.write',
  'projects.read',
  'projects.write',
  'tasks.read',
  'tasks.write',
  'files.read',
  'files.write',
  'sops.read',
  'sops.write',
  'chat.read',
  'chat.write',
  'crm.read',
  'crm.write',
  'invoices.read',
  'analytics.read',
  'reports.read',
];

export const CLIENT_DEFAULT_PERMISSIONS: PermissionKey[] = [
  'projects.read',
  'tasks.read',
  'files.read',
  'files.write',
  'sops.read',
  'chat.read',
  'chat.write',
  'invoices.read',
  'billing.read',
];

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
}

// Bundled JSON store shipped with the repo.
const BUNDLED_DB_FILE = path.resolve(process.cwd(), 'data', 'structura-db.json');
// Vercel's filesystem is read-only except /tmp, so write there when deployed.
// NOTE: /tmp is ephemeral — data resets whenever a serverless instance restarts.
const IS_VERCEL = process.env.VERCEL === '1';
const DATA_DIR = IS_VERCEL ? path.join('/tmp', 'structura-data') : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'structura-db.json');
// Temporary escape hatch until data is migrated to Supabase.
const ALLOW_JSON_STORE_IN_PROD = process.env.STRUCTURA_ALLOW_JSON_STORE === 'true';

function createSeedState(): DatabaseState {
  const now = '2026-11-22T09:00:00.000Z';
  const defaultHash = hashPassword('Structura2026!');

  const uSuperAdmin = 'usr_superadmin';
  const uAdmin = 'usr_admin_amaka';
  const uMember = 'usr_member_tunde';
  const uClient = 'usr_client_chidinma';
  const uKestrelLead = 'usr_kestrel_ifeoma';

  const ws1 = 'ws_zuri';
  const ws2 = 'ws_kestrel';

  const roleAdmin1 = 'role_zuri_admin';
  const roleMember1 = 'role_zuri_member';
  const roleClient1 = 'role_zuri_client';
  const roleAdmin2 = 'role_kestrel_admin';

  const c1 = 'cli_payflow';
  const c2 = 'cli_korafreight';
  const c3 = 'cli_ekohealth';
  const c4 = 'cli_abujacivic';

  const p1 = 'prj_payflow_revops';
  const p2 = 'prj_kora_compliance';
  const p3 = 'prj_eko_clinic_ops';
  const p4 = 'prj_abuja_pavilion';

  const planStarter = 'plan_foundation';
  const planGrowth = 'plan_operations';
  const planEnterprise = 'plan_enterprise';

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    profiles: [
      {
        id: uSuperAdmin,
        email: 'superadmin@structura.ng',
        fullName: 'Adebanjo Okafor',
        avatarUrl: '/src/assets/images/avatar_admin_user_1795368211943.jpg',
        jobTitle: 'Platform SuperAdmin · STRUCTURA SaaS',
        phone: '+234 803 400 1000',
        timezone: 'Africa/Lagos',
        platformRole: 'superadmin',
        isActive: true,
        createdAt: '2026-01-01T08:00:00.000Z',
      },
      {
        id: uAdmin,
        email: 'amaka@zuriadvisory.ng',
        fullName: 'Amaka Nwosu',
        avatarUrl: '/src/assets/images/avatar_admin_user_1795368211943.jpg',
        jobTitle: 'Managing Partner, Zuri & Co Advisory',
        phone: '+234 809 555 0142',
        timezone: 'Africa/Lagos',
        platformRole: 'user',
        isActive: true,
        createdAt: '2026-01-12T10:00:00.000Z',
      },
      {
        id: uMember,
        email: 'tunde@zuriadvisory.ng',
        fullName: 'Tunde Bakare',
        avatarUrl: '/src/assets/images/avatar_team_member_1795368211947.jpg',
        jobTitle: 'Director of Client Delivery',
        phone: '+234 802 555 0188',
        timezone: 'Africa/Lagos',
        platformRole: 'user',
        isActive: true,
        createdAt: '2026-02-04T11:30:00.000Z',
      },
      {
        id: uClient,
        email: 'chidinma@payflow.ng',
        fullName: 'Chidinma Eze',
        avatarUrl: '/src/assets/images/avatar_client_exec_1795368212225.jpg',
        jobTitle: 'VP of Operations, PayFlow Nigeria',
        phone: '+234 818 555 0193',
        timezone: 'Africa/Lagos',
        platformRole: 'user',
        isActive: true,
        createdAt: '2026-06-15T14:00:00.000Z',
      },
      {
        id: uKestrelLead,
        email: 'ifeoma@kestrelbuilt.ng',
        fullName: 'Ifeoma Adesina',
        avatarUrl: '/src/assets/images/avatar_team_member_1795368211947.jpg',
        jobTitle: 'Principal Architect, Kestrel Built Studio',
        phone: '+234 805 555 0174',
        timezone: 'Africa/Lagos',
        platformRole: 'user',
        isActive: true,
        createdAt: '2026-04-01T09:00:00.000Z',
      },
    ],
    credentials: [
      { userId: uSuperAdmin, passwordHash: defaultHash },
      { userId: uAdmin, passwordHash: defaultHash },
      { userId: uMember, passwordHash: defaultHash },
      { userId: uClient, passwordHash: defaultHash },
      { userId: uKestrelLead, passwordHash: defaultHash },
    ],
    workspaces: [
      {
        id: ws1,
        name: 'Zuri & Co Advisory',
        slug: 'zuri-advisory',
        brandColor: '#6F1634',
        industry: 'Management & Revenue Operations Consulting',
        website: 'https://zuriadvisory.ng',
        billingEmail: 'finance@zuriadvisory.ng',
        address: '14 Adeola Odeku St, Victoria Island, Lagos, Nigeria',
        currency: 'NGN',
        ownerId: uAdmin,
        invoiceProfile: {
          bankName: 'GTBank Plc',
          accountName: 'Zuri & Co Advisory Ltd',
          accountNumber: '0124892041',
          taxId: 'TIN-20491822-0001',
          phone: '+234 809 555 0142',
          invoicePrefix: 'ZUR',
          defaultNotes: 'Please quote the invoice number as transfer reference. Net 14 days.',
          signatureName: 'Amaka Nwosu, Managing Partner',
        },
        createdAt: '2026-01-12T10:00:00.000Z',
      },
      {
        id: ws2,
        name: 'Kestrel Built Studio',
        slug: 'kestrel-built',
        industry: 'Commercial Architecture & Engineering',
        website: 'https://kestrelbuilt.ng',
        billingEmail: 'accounts@kestrelbuilt.ng',
        address: '28 Aminu Kano Crescent, Wuse II, Abuja, Nigeria',
        currency: 'NGN',
        ownerId: uKestrelLead,
        createdAt: '2026-04-01T09:00:00.000Z',
      },
    ],
    roles: [
      {
        id: roleAdmin1,
        workspaceId: ws1,
        name: 'Workspace Admin',
        slug: 'admin',
        description: 'Full company administrative control across billing, team, clients, and RLS security.',
        isSystem: true,
        permissions: ALL_PERMISSIONS,
      },
      {
        id: roleMember1,
        workspaceId: ws1,
        name: 'Delivery Lead',
        slug: 'member',
        description: 'Manages assigned clients, projects, tasks, SOPs, and CRM pipeline.',
        isSystem: true,
        permissions: MEMBER_DEFAULT_PERMISSIONS,
      },
      {
        id: roleClient1,
        workspaceId: ws1,
        name: 'Client Portal User',
        slug: 'client',
        description: 'Isolated access to own onboarding, projects, files, and NGN invoices.',
        isSystem: true,
        permissions: CLIENT_DEFAULT_PERMISSIONS,
      },
      {
        id: roleAdmin2,
        workspaceId: ws2,
        name: 'Workspace Admin',
        slug: 'admin',
        description: 'Full administrative control for Kestrel Built Studio.',
        isSystem: true,
        permissions: ALL_PERMISSIONS,
      },
    ],
    workspaceMembers: [
      {
        id: 'wm_1',
        workspaceId: ws1,
        userId: uAdmin,
        roleKey: 'admin',
        customRoleId: roleAdmin1,
        status: 'active',
        joinedAt: '2026-01-12T10:00:00.000Z',
      },
      {
        id: 'wm_2',
        workspaceId: ws1,
        userId: uMember,
        roleKey: 'member',
        customRoleId: roleMember1,
        status: 'active',
        joinedAt: '2026-02-04T11:30:00.000Z',
      },
      {
        id: 'wm_3',
        workspaceId: ws1,
        userId: uClient,
        roleKey: 'client',
        customRoleId: roleClient1,
        status: 'active',
        joinedAt: '2026-06-15T14:00:00.000Z',
      },
      {
        id: 'wm_4',
        workspaceId: ws2,
        userId: uKestrelLead,
        roleKey: 'admin',
        customRoleId: roleAdmin2,
        status: 'active',
        joinedAt: '2026-04-01T09:00:00.000Z',
      },
      {
        id: 'wm_5',
        workspaceId: ws2,
        userId: uAdmin,
        roleKey: 'admin',
        customRoleId: roleAdmin2,
        status: 'active',
        joinedAt: '2026-04-02T09:00:00.000Z',
      },
    ],
    clients: [
      {
        id: c1,
        workspaceId: ws1,
        portalUserId: uClient,
        name: 'Chidinma Eze',
        businessName: 'PayFlow Nigeria Ltd',
        email: 'chidinma@payflow.ng',
        phone: '+234 818 555 0193',
        website: 'https://payflow.ng',
        businessDescription: 'Enterprise treasury and merchant settlement infrastructure serving 140+ Nigerian SMEs.',
        businessGoals: 'Consolidate Q4 merchant onboarding workflows and cut settlement activation from 21 days to 7 days.',
        priorities: 'CRM hygiene, CBN compliance playbooks, executive reporting',
        status: 'active',
        onboardingStatus: 'approved',
        assignedMemberId: uMember,
        internalNotes: 'Tier-1 retainer client in Lekki Phase 1. Quarterly steering review holds first Tuesday.',
        createdAt: '2026-06-15T14:00:00.000Z',
      },
      {
        id: c2,
        workspaceId: ws1,
        name: 'Ibrahim Musa',
        businessName: 'Kora Freight Logistics',
        email: 'ibrahim@korafreight.ng',
        phone: '+234 806 555 0117',
        website: 'https://korafreight.ng',
        businessDescription: 'Interstate cold-chain haulage network linking Lagos ports, Kano, and Port Harcourt.',
        businessGoals: 'Launch structured fleet partner intake portal and standardize depot SOP manuals.',
        priorities: 'Compliance documentation, Naira invoicing automation',
        status: 'onboarding',
        onboardingStatus: 'submitted',
        assignedMemberId: uAdmin,
        internalNotes: 'Onboarding questionnaire submitted; awaiting final compliance sign-off.',
        createdAt: '2026-10-08T09:15:00.000Z',
      },
      {
        id: c3,
        workspaceId: ws1,
        name: 'Folake Adeyemi',
        businessName: 'Eko Health Diagnostics',
        email: 'folake@ekohealth.ng',
        phone: '+234 803 555 0164',
        website: 'https://ekohealth.ng',
        businessDescription: 'Multi-centre diagnostic laboratories operating across Ikeja, Ikoyi, and Ibadan.',
        businessGoals: 'Standardize new centre launch checklists and monthly NGN financial reconciliation.',
        priorities: 'Recurring task cadence, clinic launch governance',
        status: 'active',
        onboardingStatus: 'approved',
        assignedMemberId: uMember,
        internalNotes: 'Expanding from 4 to 7 diagnostic centres in Q1 2027.',
        createdAt: '2026-08-21T16:30:00.000Z',
      },
      {
        id: c4,
        workspaceId: ws2,
        name: 'Danjuma Bello',
        businessName: 'Abuja Civic Infrastructure Trust',
        email: 'danjuma@abujacivic.org.ng',
        phone: '+234 805 555 0131',
        website: 'https://abujacivic.org.ng',
        businessDescription: 'Public cultural foundation commissioning sustainable civic pavilions across the FCT.',
        businessGoals: 'Complete Phase 2 FCDA permitting and structural material specification package.',
        priorities: 'Permitting schedule, structural engineering coordination',
        status: 'active',
        onboardingStatus: 'approved',
        assignedMemberId: uKestrelLead,
        internalNotes: 'Isolated tenant client belonging exclusively to Kestrel Built Studio.',
        createdAt: '2026-05-11T10:00:00.000Z',
      },
    ],
    onboardingSubmissions: [
      {
        id: 'onb_payflow',
        workspaceId: ws1,
        clientId: c1,
        currentStep: 4,
        responses: {
          companyOverview: 'PayFlow Nigeria processes automated B2B collections and supplier payouts nationwide.',
          targetAudience: 'CFOs and Finance Controllers at fast-growing Nigerian distributors.',
          primaryGoals: 'Shorten enterprise merchant activation below 7 days and automate executive QBR packets.',
          keyDeliverables: 'RevOps Blueprint, Automated Onboarding SOPs, Settlement Exception Workflow.',
          brandGuidelinesUrl: 'https://payflow.ng/brand-kit',
          technicalContacts: 'Chidinma Eze (VP Ops), Kunle Adeola (Head of Data)',
        },
        uploadedFiles: [
          { name: 'PayFlow_Org_Chart_2026.pdf', sizeLabel: '1.4 MB', uploadedAt: '2026-06-16' },
          { name: 'Q3_Settlement_Metrics.csv', sizeLabel: '420 KB', uploadedAt: '2026-06-16' },
        ],
        status: 'approved',
        reviewerNotes: 'All CAC documents and technical contacts verified. Kickoff completed.',
        submittedAt: '2026-06-16T15:20:00.000Z',
        reviewedAt: '2026-06-17T09:10:00.000Z',
      },
      {
        id: 'onb_kora',
        workspaceId: ws1,
        clientId: c2,
        currentStep: 4,
        responses: {
          companyOverview: 'Kora Freight operates 180+ refrigerated trucks across major Nigerian trade corridors.',
          targetAudience: 'Pharmaceutical importers and FMCG manufacturers in Lagos and Ogun State.',
          primaryGoals: 'Replace spreadsheet intake with auditable partner onboarding and SLA breach alerts.',
          keyDeliverables: 'Depot Compliance Playbook, Client Portal Rollout, NGN Invoice Reconciliation.',
          brandGuidelinesUrl: 'https://korafreight.ng/assets',
          technicalContacts: 'Ibrahim Musa (COO), Ngozi Okafor (Compliance Lead)',
        },
        uploadedFiles: [
          { name: 'ColdChain_SLA_Requirements.pdf', sizeLabel: '2.8 MB', uploadedAt: '2026-11-18' },
        ],
        status: 'submitted',
        reviewerNotes: 'Pending final partner review of SLA matrix.',
        submittedAt: '2026-11-18T17:45:00.000Z',
      },
    ],
    projects: [
      {
        id: p1,
        workspaceId: ws1,
        clientId: c1,
        name: 'Q4 Revenue Operations Architecture',
        description: 'End-to-end CRM pipeline redesign, automated handoffs, and executive KPI instrumentation for PayFlow Nigeria.',
        status: 'in_progress',
        priority: 'high',
        progress: 68,
        deadline: '2026-12-15',
        assigneeIds: [uAdmin, uMember],
        isArchived: false,
        comments: [
          {
            id: 'pc_1',
            authorName: 'Tunde Bakare',
            body: 'Stage gates and SLA timers have been validated with Chidinma’s team in Victoria Island.',
            createdAt: '2026-11-20T14:10:00.000Z',
          },
        ],
        attachments: ['RevOps_Architecture_Spec_v3.pdf'],
        createdAt: '2026-09-01T10:00:00.000Z',
      },
      {
        id: p2,
        workspaceId: ws1,
        clientId: c2,
        name: 'Fleet Compliance & Intake Rollout',
        description: 'Multi-step vendor onboarding workflows, document vault structure, and audit trail setup.',
        status: 'planning',
        priority: 'urgent',
        progress: 25,
        deadline: '2026-12-28',
        assigneeIds: [uAdmin],
        isArchived: false,
        comments: [],
        attachments: ['ColdChain_SLA_Requirements.pdf'],
        createdAt: '2026-11-05T11:00:00.000Z',
      },
      {
        id: p3,
        workspaceId: ws1,
        clientId: c3,
        name: 'Ikoyi & Ibadan Lab Launch Playbook',
        description: 'Repeatable SOP library and recurring compliance checklists for Q1 diagnostic centre openings.',
        status: 'in_review',
        priority: 'medium',
        progress: 88,
        deadline: '2026-11-30',
        assigneeIds: [uMember],
        isArchived: false,
        comments: [],
        attachments: ['Lab_Opening_SOP_Matrix.xlsx'],
        createdAt: '2026-09-18T09:00:00.000Z',
      },
      {
        id: p4,
        workspaceId: ws2,
        clientId: c4,
        name: 'Maitama Cultural Pavilion — Permit Set',
        description: 'Structural drawing coordination, FCDA zoning submission, and contractor bid package.',
        status: 'in_progress',
        priority: 'high',
        progress: 54,
        deadline: '2026-12-19',
        assigneeIds: [uAdmin, uKestrelLead],
        isArchived: false,
        comments: [],
        attachments: ['Pavilion_Structural_RevB.pdf'],
        createdAt: '2026-07-12T08:30:00.000Z',
      },
    ],
    tasks: [
      {
        id: 'tsk_1',
        workspaceId: ws1,
        projectId: p1,
        clientId: c1,
        title: 'Finalize SQL-to-Proposal handoff SLA rules',
        description: 'Configure automatic 24-hour escalation when qualified deals remain unassigned.',
        status: 'in_progress',
        priority: 'high',
        assigneeId: uMember,
        dueDate: '2026-11-25',
        clientVisible: true,
        comments: [
          {
            id: 'tc_1',
            authorName: 'Chidinma Eze',
            body: 'Confirmed — our regional leads want morning digest alerts at 8 AM WAT.',
            createdAt: '2026-11-21T16:20:00.000Z',
          },
        ],
        attachments: [],
        createdAt: '2026-11-12T10:00:00.000Z',
      },
      {
        id: 'tsk_2',
        workspaceId: ws1,
        projectId: p1,
        clientId: c1,
        title: 'Audit historical Q3 renewal cohorts',
        description: 'Verify NGN net retention numbers across 42 enterprise merchant contracts.',
        status: 'completed',
        priority: 'medium',
        assigneeId: uAdmin,
        dueDate: '2026-11-19',
        clientVisible: true,
        comments: [],
        attachments: [],
        createdAt: '2026-11-08T10:00:00.000Z',
      },
      {
        id: 'tsk_3',
        workspaceId: ws1,
        projectId: p2,
        clientId: c2,
        title: 'Review Kora Freight onboarding compliance packet',
        description: 'Approve submitted cold-chain carrier agreements and verify CAC certificates.',
        status: 'todo',
        priority: 'urgent',
        assigneeId: uAdmin,
        dueDate: '2026-11-23',
        clientVisible: false,
        comments: [],
        attachments: [],
        createdAt: '2026-11-19T09:00:00.000Z',
      },
      {
        id: 'tsk_4',
        workspaceId: ws1,
        projectId: p3,
        clientId: c3,
        title: 'Publish Diagnostic Lab Readiness SOP v2.4',
        description: 'Move finalized pre-opening inspection checklist to Published with client visibility.',
        status: 'review',
        priority: 'medium',
        assigneeId: uMember,
        dueDate: '2026-11-26',
        clientVisible: true,
        comments: [],
        attachments: [],
        createdAt: '2026-11-14T12:00:00.000Z',
      },
      {
        id: 'tsk_5',
        workspaceId: ws2,
        projectId: p4,
        clientId: c4,
        title: 'Submit Maitama Zoning Variance Package',
        description: 'Upload stamped structural elevation sheets to FCDA Development Control portal.',
        status: 'in_progress',
        priority: 'high',
        assigneeId: uKestrelLead,
        dueDate: '2026-11-27',
        clientVisible: true,
        comments: [],
        attachments: [],
        createdAt: '2026-11-15T10:00:00.000Z',
      },
    ],
    recurringTasks: [
      {
        id: 'rec_1',
        workspaceId: ws1,
        projectId: p1,
        clientId: c1,
        title: 'Weekly Executive Pipeline & Retainer Health Brief',
        description: 'Compile deal velocity, overdue action items, and NGN billing status for Monday steering call.',
        cadence: 'weekly',
        intervalDays: 7,
        priority: 'high',
        assigneeId: uMember,
        nextRunAt: '2026-11-23',
        active: true,
        lastGeneratedAt: '2026-11-16',
      },
      {
        id: 'rec_2',
        workspaceId: ws1,
        projectId: p3,
        clientId: c3,
        title: 'Monthly Lab Compliance & NGN Billing Reconciliation',
        description: 'Verify diagnostic centre retainer utilization and issue monthly NGN invoice.',
        cadence: 'monthly',
        intervalDays: 30,
        priority: 'medium',
        assigneeId: uAdmin,
        nextRunAt: '2026-12-01',
        active: true,
        lastGeneratedAt: '2026-11-01',
      },
    ],
    sops: [
      {
        id: 'sop_1',
        workspaceId: ws1,
        title: 'Enterprise Client Onboarding Standard Operating Procedure',
        category: 'Client Onboarding',
        tags: ['onboarding', 'kickoff', 'sla'],
        content:
          '# Enterprise Client Onboarding SOP\n\n## 1. Intake Verification\nConfirm signed MSA, CAC & TIN verification, primary technical contact, and workspace portal provisioning within 24 hours of deal close.\n\n## 2. Questionnaire Review\nReview all four onboarding steps and validate brand assets before scheduling the executive kickoff.\n\n## 3. First 14-Day Milestones\n- Provision shared client channels\n- Publish initial project roadmap\n- Confirm recurring check-in cadence',
        status: 'published',
        visibility: 'client',
        authorId: uAdmin,
        updatedAt: '2026-11-17T11:20:00.000Z',
      },
      {
        id: 'sop_2',
        workspaceId: ws1,
        title: 'Internal Revenue Operations Audit Rubric',
        category: 'Operations',
        tags: ['revops', 'internal', 'crm'],
        content:
          '# Internal RevOps Audit Rubric\n\n## Stage Hygiene Criteria\nEvery deal in Proposal or Negotiation must contain a verified decision-maker, quantified NGN contract value, and a next follow-up date within 7 business days.\n\n## Escalation Rules\nStalled opportunities exceeding 14 days without activity are flagged in the Monday Partner Review.',
        status: 'published',
        visibility: 'internal',
        authorId: uMember,
        updatedAt: '2026-11-14T15:05:00.000Z',
      },
      {
        id: 'sop_3',
        workspaceId: ws1,
        title: 'Q1 2027 Quarterly Business Review Template',
        category: 'Account Management',
        tags: ['qbr', 'draft'],
        content:
          '# QBR Presentation Structure (Draft)\n\n1. Executive Summary & Goal Attainment\n2. Operational KPI Delta\n3. Upcoming Roadmap & Resource Allocation\n4. Renewal & Expansion Priorities',
        status: 'draft',
        visibility: 'internal',
        authorId: uMember,
        updatedAt: '2026-11-21T10:15:00.000Z',
      },
      {
        id: 'sop_4',
        workspaceId: ws2,
        title: 'FCDA Building Permit Submission Checklist',
        category: 'Permitting',
        tags: ['zoning', 'drawings'],
        content:
          '# Permit Submission Checklist\n\nVerify COREN-stamped structural sheets, MEP schedules, and environmental compliance affidavit prior to portal upload.',
        status: 'published',
        visibility: 'client',
        authorId: uKestrelLead,
        updatedAt: '2026-11-10T09:00:00.000Z',
      },
    ],
    files: [
      {
        id: 'fil_1',
        workspaceId: ws1,
        clientId: c1,
        projectId: p1,
        name: 'RevOps_Architecture_Spec_v3.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2480120,
        category: 'Architecture Spec',
        clientVisible: true,
        uploadedByName: 'Amaka Nwosu',
        previewText: 'Executive technical blueprint detailing PayFlow Nigeria CRM stages, SLA automation triggers, and NGN billing sync.',
        createdAt: '2026-11-15T13:45:00.000Z',
      },
      {
        id: 'fil_2',
        workspaceId: ws1,
        clientId: c2,
        projectId: p2,
        name: 'ColdChain_SLA_Requirements.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2941000,
        category: 'Compliance',
        clientVisible: true,
        uploadedByName: 'Ibrahim Musa',
        previewText: 'Kora Freight cold-chain temperature excursion thresholds and haulage partner onboarding audit requirements.',
        createdAt: '2026-11-18T17:40:00.000Z',
      },
      {
        id: 'fil_3',
        workspaceId: ws1,
        clientId: c1,
        projectId: p1,
        name: 'Internal_Margin_Model_NGN_2026.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: 612400,
        category: 'Internal Finance',
        clientVisible: false,
        uploadedByName: 'Amaka Nwosu',
        previewText: 'Confidential agency utilization and NGN gross margin breakdown per retainer tier.',
        createdAt: '2026-11-19T11:00:00.000Z',
      },
      {
        id: 'fil_4',
        workspaceId: ws2,
        clientId: c4,
        projectId: p4,
        name: 'Pavilion_Structural_RevB.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 5120000,
        category: 'Blueprints',
        clientVisible: true,
        uploadedByName: 'Ifeoma Adesina',
        previewText: 'Structural span calculations and foundation anchor schedule for Maitama Cultural Pavilion.',
        createdAt: '2026-11-12T10:30:00.000Z',
      },
    ],
    conversations: [
      {
        id: 'conv_internal_1',
        workspaceId: ws1,
        channelType: 'internal',
        title: 'Partner & Delivery Operations (Internal)',
      },
      {
        id: 'conv_client_payflow',
        workspaceId: ws1,
        channelType: 'client',
        title: 'PayFlow Nigeria — Executive Channel',
        clientId: c1,
      },
      {
        id: 'conv_project_revops',
        workspaceId: ws1,
        channelType: 'project',
        title: 'Project: Q4 Revenue Operations',
        projectId: p1,
      },
      {
        id: 'conv_kestrel_internal',
        workspaceId: ws2,
        channelType: 'internal',
        title: 'Kestrel Abuja Studio Coordination',
      },
    ],
    messages: [
      {
        id: 'msg_1',
        workspaceId: ws1,
        conversationId: 'conv_internal_1',
        senderId: uAdmin,
        senderName: 'Amaka Nwosu',
        body: 'Morning Tunde — let’s make sure Kora Freight’s compliance review is cleared before Wednesday’s Lagos steering call.',
        readBy: [uAdmin, uMember],
        createdAt: '2026-11-22T08:15:00.000Z',
      },
      {
        id: 'msg_2',
        workspaceId: ws1,
        conversationId: 'conv_internal_1',
        senderId: uMember,
        senderName: 'Tunde Bakare',
        body: 'On it. I am validating their SLA appendix right after the PayFlow sync.',
        readBy: [uAdmin, uMember],
        createdAt: '2026-11-22T08:22:00.000Z',
      },
      {
        id: 'msg_3',
        workspaceId: ws1,
        conversationId: 'conv_client_payflow',
        senderId: uClient,
        senderName: 'Chidinma Eze',
        body: 'Hi Amaka and Tunde, we reviewed RevOps Architecture Spec v3 and approved the escalation timing.',
        attachmentName: 'RevOps_Architecture_Spec_v3.pdf',
        readBy: [uClient, uAdmin, uMember],
        createdAt: '2026-11-21T17:40:00.000Z',
      },
      {
        id: 'msg_4',
        workspaceId: ws1,
        conversationId: 'conv_client_payflow',
        senderId: uMember,
        senderName: 'Tunde Bakare',
        body: 'Excellent — we will deploy the updated workflow rules into staging tomorrow morning.',
        readBy: [uMember, uClient],
        createdAt: '2026-11-22T09:05:00.000Z',
      },
    ],
    calendarEvents: [
      {
        id: 'evt_1',
        workspaceId: ws1,
        title: 'PayFlow Nigeria Weekly Steering Sync',
        eventType: 'client_booking',
        startAt: '2026-11-23T10:00:00',
        endAt: '2026-11-23T10:45:00',
        clientId: c1,
        projectId: p1,
        locationOrLink: 'Victoria Island Boardroom / Meet',
        notes: 'Review Q4 RevOps milestone 3 sign-off.',
      },
      {
        id: 'evt_2',
        workspaceId: ws1,
        title: 'Kora Freight Compliance Review',
        eventType: 'meeting',
        startAt: '2026-11-24T14:00:00',
        endAt: '2026-11-24T15:00:00',
        clientId: c2,
        projectId: p2,
        locationOrLink: 'Lagos Office / Video Bridge',
        notes: 'Internal sign-off on submitted haulage SLA packet.',
      },
      {
        id: 'evt_3',
        workspaceId: ws1,
        title: 'Eko Health Lab Playbook Milestone',
        eventType: 'project_milestone',
        startAt: '2026-11-30T17:00:00',
        endAt: '2026-11-30T17:30:00',
        clientId: c3,
        projectId: p3,
        locationOrLink: 'Client Portal Release',
        notes: 'Final Ikoyi & Ibadan lab opening handbook.',
      },
      {
        id: 'evt_4',
        workspaceId: ws2,
        title: 'Maitama Pavilion FCDA Hearing Prep',
        eventType: 'meeting',
        startAt: '2026-11-25T09:30:00',
        endAt: '2026-11-25T10:30:00',
        clientId: c4,
        projectId: p4,
        locationOrLink: 'Abuja Wuse II Studio',
        notes: 'Final structural review prior to filing.',
      },
    ],
    leads: [
      {
        id: 'lead_1',
        workspaceId: ws1,
        contactName: 'Seyi Oladipo',
        companyName: 'VerveEdge Robotics Lagos',
        email: 'seyi@verveedge.ng',
        dealValue: 4800000,
        stage: 'proposal',
        ownerId: uAdmin,
        followUpDate: '2026-11-24',
        notes: 'Requested 6-month RevOps + onboarding portal retainer proposal.',
        createdAt: '2026-11-02T10:00:00.000Z',
      },
      {
        id: 'lead_2',
        workspaceId: ws1,
        contactName: 'Halima Bello',
        companyName: 'Zaria BioLabs Nigeria',
        email: 'halima@zariabiolabs.ng',
        dealValue: 7200000,
        stage: 'negotiation',
        ownerId: uMember,
        followUpDate: '2026-11-23',
        notes: 'Reviewing MSA indemnification clause; targeting Dec 1 kickoff.',
        createdAt: '2026-10-20T14:00:00.000Z',
      },
      {
        id: 'lead_3',
        workspaceId: ws1,
        contactName: 'Chuka Onyeama',
        companyName: 'Niger Delta Industrial Supply',
        email: 'chuka@ndindustrial.ng',
        dealValue: 2950000,
        stage: 'qualified',
        ownerId: uMember,
        followUpDate: '2026-11-26',
        notes: 'Discovery completed; needs multi-branch SOP centralization across Lagos & PH.',
        createdAt: '2026-11-12T09:00:00.000Z',
      },
      {
        id: 'lead_4',
        workspaceId: ws1,
        contactName: 'Bisi Adebayo',
        companyName: 'Apapa Maritime Services',
        email: 'bisi@apapamaritime.ng',
        dealValue: 3600000,
        stage: 'new_lead',
        ownerId: uAdmin,
        followUpDate: '2026-11-25',
        notes: 'Inbound inquiry from STRUCTURA pricing page.',
        createdAt: '2026-11-20T11:30:00.000Z',
      },
    ],
    pricingPlans: [
      {
        id: planStarter,
        name: 'Standard',
        audience: 'For individuals and small teams bringing tasks, files, and invoicing into one organised space.',
        monthlyPrice: 6000,
        annualPrice: 4800,
        features: [
          'Shared business workspace',
          'Tasks, projects & calendar',
          'Document & file vault',
          'Custom PNG & PDF invoicing',
          'Client directory & portal',
          'Up to 5 team members',
        ],
        featureFlags: { ...DEFAULT_PLAN_FEATURE_FLAGS.plan_foundation },
        clientLimit: 25,
        seatLimit: 5,
        isActive: true,
      },
      {
        id: planGrowth,
        name: 'Growth',
        audience: 'For growing companies unlocking AI task execution, CRM pipeline, analytics & custom brand colors.',
        monthlyPrice: 11000,
        annualPrice: 8800,
        features: [
          'Everything in Standard',
          'AI Task Performer & Day Brief',
          'CRM Sales Pipeline',
          'Executive Analytics & CSV Reports',
          'Custom Brand Color & Company Logo',
          'Up to 100 clients · 15 users',
        ],
        featureFlags: { ...DEFAULT_PLAN_FEATURE_FLAGS.plan_operations },
        clientLimit: 100,
        seatLimit: 15,
        isActive: true,
      },
      {
        id: planEnterprise,
        name: 'Scale',
        audience: 'For established teams requiring custom RBAC roles, unlimited clients, and full governance.',
        monthlyPrice: 60000,
        annualPrice: 48000,
        features: [
          'Everything in Growth',
          'Custom RBAC Role Builder',
          'Unlimited clients & seats',
          'Full Audit Trail & Governance',
          'Priority onboarding & support',
          'Dedicated custom branding',
        ],
        featureFlags: { ...DEFAULT_PLAN_FEATURE_FLAGS.plan_enterprise },
        clientLimit: 9999,
        seatLimit: 100,
        isActive: true,
      },
    ],
    subscriptions: [
      {
        id: 'sub_1',
        workspaceId: ws1,
        planId: planGrowth,
        billingCycle: 'annual',
        status: 'active',
        currentPeriodEnd: '2027-01-12',
      },
      {
        id: 'sub_2',
        workspaceId: ws2,
        planId: planStarter,
        billingCycle: 'monthly',
        status: 'active',
        currentPeriodEnd: '2026-12-01',
      },
    ],
    invoices: [
      {
        id: 'inv_1001',
        workspaceId: ws1,
        clientId: c1,
        invoiceNumber: 'STR-2026-104',
        issueDate: '2026-11-01',
        dueDate: '2026-11-15',
        currency: 'NGN',
        items: [
          { id: 'ii_1', description: 'Q4 RevOps Architecture Retainer — November', quantity: 1, unitPrice: 2250000 },
          { id: 'ii_2', description: 'Automated Onboarding Playbook Implementation', quantity: 1, unitPrice: 600000 },
        ],
        taxRate: 7.5,
        discountAmount: 0,
        totalAmount: 2850000,
        status: 'paid',
        notes: 'Settled via NIBSS instant corporate transfer.',
        createdAt: '2026-11-01T09:00:00.000Z',
      },
      {
        id: 'inv_1002',
        workspaceId: ws1,
        clientId: c3,
        invoiceNumber: 'STR-2026-108',
        issueDate: '2026-11-10',
        dueDate: '2026-11-25',
        currency: 'NGN',
        items: [
          { id: 'ii_3', description: 'Diagnostic Lab Launch Advisory — November', quantity: 1, unitPrice: 1920000 },
        ],
        taxRate: 7.5,
        discountAmount: 0,
        totalAmount: 1920000,
        status: 'sent',
        notes: 'Net 15 payment terms. VAT inclusive.',
        createdAt: '2026-11-10T10:00:00.000Z',
      },
      {
        id: 'inv_1003',
        workspaceId: ws1,
        clientId: c2,
        invoiceNumber: 'STR-2026-102',
        issueDate: '2026-10-15',
        dueDate: '2026-10-30',
        currency: 'NGN',
        items: [
          { id: 'ii_4', description: 'Haulage Intake & Compliance Discovery Sprint', quantity: 1, unitPrice: 1450000 },
        ],
        taxRate: 7.5,
        discountAmount: 0,
        totalAmount: 1450000,
        status: 'overdue',
        notes: 'Payment reminder dispatched to accounts payable.',
        createdAt: '2026-10-15T10:00:00.000Z',
      },
      {
        id: 'inv_2001',
        workspaceId: ws2,
        clientId: c4,
        invoiceNumber: 'KES-2026-041',
        issueDate: '2026-11-05',
        dueDate: '2026-11-20',
        currency: 'NGN',
        items: [
          { id: 'ii_5', description: 'Maitama Pavilion Structural Permitting Phase 2', quantity: 1, unitPrice: 3600000 },
        ],
        taxRate: 7.5,
        discountAmount: 0,
        totalAmount: 3600000,
        status: 'paid',
        notes: 'Settled by Abuja Civic Infrastructure Trust.',
        createdAt: '2026-11-05T10:00:00.000Z',
      },
    ],
    paymentTransactions: [
      {
        id: 'pay_seed_1',
        reference: 'PSTK_TEST_ZURI_20261101',
        workspaceId: ws1,
        workspaceName: 'Zuri & Co Advisory',
        payerEmail: 'finance@zuriadvisory.ng',
        purpose: 'subscription_upgrade',
        targetId: planGrowth,
        targetLabel: 'Growth Plan (Annual)',
        amountNgn: 105600,
        channel: 'card',
        mode: 'test',
        status: 'success',
        createdAt: '2026-11-01T09:15:00.000Z',
        verifiedAt: '2026-11-01T09:15:04.000Z',
      },
    ],
    notifications: [
      {
        id: 'not_1',
        workspaceId: ws1,
        userId: uAdmin,
        category: 'onboarding',
        title: 'Onboarding Submitted: Kora Freight Logistics',
        body: 'Ibrahim Musa submitted the 4-step intake questionnaire and compliance packet.',
        isRead: false,
        createdAt: '2026-11-18T17:45:00.000Z',
      },
      {
        id: 'not_2',
        workspaceId: ws1,
        userId: uAdmin,
        category: 'invoice',
        title: 'Invoice STR-2026-102 Overdue',
        body: 'Kora Freight Logistics (₦1,450,000) is past its October 30 due date.',
        isRead: false,
        createdAt: '2026-11-21T09:00:00.000Z',
      },
      {
        id: 'not_3',
        workspaceId: ws1,
        userId: uClient,
        category: 'project',
        title: 'RevOps Spec v3 Ready for Review',
        body: 'Tunde Bakare uploaded RevOps_Architecture_Spec_v3.pdf to your workspace.',
        isRead: false,
        createdAt: now,
      },
    ],
    auditLogs: [
      {
        id: 'aud_1',
        workspaceId: ws1,
        actorId: uAdmin,
        actorEmail: 'amaka@zuriadvisory.ng',
        action: 'RLS_POLICY_VERIFIED',
        resourceType: 'workspace',
        resourceId: ws1,
        metadata: { isolation: 'strict', tablesProtected: 18 },
        createdAt: '2026-11-22T07:30:00.000Z',
      },
      {
        id: 'aud_2',
        workspaceId: ws1,
        actorId: uMember,
        actorEmail: 'tunde@zuriadvisory.ng',
        action: 'ONBOARDING_APPROVED',
        resourceType: 'client',
        resourceId: c1,
        metadata: { clientName: 'PayFlow Nigeria Ltd' },
        createdAt: '2026-11-20T15:10:00.000Z',
      },
      {
        id: 'aud_3',
        workspaceId: ws2,
        actorId: uKestrelLead,
        actorEmail: 'ifeoma@kestrelbuilt.ng',
        action: 'INVOICE_PAID',
        resourceType: 'invoice',
        resourceId: 'inv_2001',
        metadata: { amountNGN: 3600000 },
        createdAt: '2026-11-19T12:00:00.000Z',
      },
    ],
    contactInquiries: [
      {
        id: 'inq_seed_1',
        name: 'Kemi Ogunleye',
        email: 'kemi@sterlingops.ng',
        company: 'Sterling Operations Lagos',
        message: 'We have 14 consultants in Lekki and want to migrate our client onboarding and Naira invoicing onto STRUCTURA.',
        createdAt: '2026-11-21T13:15:00.000Z',
      },
    ],
  };
}

let cachedDb: DatabaseState | null = null;

// ---------------------------------------------------------------------------
// State backends
//  - "file": JSON file on disk (local development).
//  - "supabase": one JSON document in public.app_state, loaded fresh for every
//    API request and written back before the response is sent. Used in
//    production so data survives serverless restarts.
// ---------------------------------------------------------------------------
type RequestState = {
  db: DatabaseState | null;
  version: number;
  dirty: boolean;
  tasks: Promise<unknown>[];
};
const requestStore = new AsyncLocalStorage<RequestState>();
const STATE_ROW_ID = (process.env.STRUCTURA_STATE_ROW_ID || 'main').trim();

export function isRemoteStateEnabled(): boolean {
  const backend = (process.env.STRUCTURA_STATE_BACKEND || '').trim().toLowerCase();
  if (backend === 'file') return false;
  const configured = Boolean(
    (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) &&
      (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
  if (backend === 'supabase') return configured;
  return configured && process.env.NODE_ENV === 'production';
}

/** Backfill fields added after a state document was first written. */
function normalizeState(parsed: DatabaseState): { state: DatabaseState; dirty: boolean } | null {
  if (!parsed || parsed.schemaVersion !== CURRENT_SCHEMA_VERSION) return null;
  let dirty = false;
  if (!Array.isArray(parsed.paymentTransactions)) {
    parsed.paymentTransactions = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.emailBroadcasts)) {
    parsed.emailBroadcasts = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.attendanceRecords)) {
    parsed.attendanceRecords = [];
    dirty = true;
  }
  if (!Array.isArray(parsed.supportTickets)) {
    parsed.supportTickets = [];
  }
  if (!Array.isArray(parsed.supportMessages)) {
    parsed.supportMessages = [];
  }
  if (!Array.isArray(parsed.memberInvites)) {
    parsed.memberInvites = [];
    dirty = true;
  }
  for (const plan of parsed.pricingPlans) {
    if (!plan.featureFlags) {
      plan.featureFlags = {
        ...(DEFAULT_PLAN_FEATURE_FLAGS[plan.id] || DEFAULT_PLAN_FEATURE_FLAGS.plan_foundation),
      };
      dirty = true;
    }
  }
  for (const ws of parsed.workspaces) {
    if (!ws.invoiceProfile) {
      ws.invoiceProfile = {
        bankName: ws.id === 'ws_zuri' ? 'GTBank Plc' : 'Zenith Bank Plc',
        accountName: ws.name,
        accountNumber: ws.id === 'ws_zuri' ? '0124892041' : '1029485712',
        taxId: 'TIN-20491822-0001',
        phone: '+234 809 555 0142',
        invoicePrefix: ws.name.slice(0, 3).toUpperCase(),
        defaultNotes: 'Please quote invoice number as payment reference. Net 14 days.',
        signatureName: 'Authorized Signatory',
      };
      dirty = true;
    }
  }
  return { state: parsed, dirty };
}

function readBundledState(): DatabaseState {
  try {
    if (fs.existsSync(BUNDLED_DB_FILE)) {
      const normalized = normalizeState(
        JSON.parse(fs.readFileSync(BUNDLED_DB_FILE, 'utf-8')) as DatabaseState
      );
      if (normalized) return normalized.state;
    }
  } catch {
    // Fall back to seed
  }
  const seed = createSeedState();
  seed.emailBroadcasts = [];
  return seed;
}

/** Production starting point: real pricing plans, no demo companies or users. */
function createCleanState(): DatabaseState {
  const seed = readBundledState();
  return {
    schemaVersion: seed.schemaVersion,
    profiles: [],
    credentials: [],
    workspaces: [],
    roles: [],
    workspaceMembers: [],
    clients: [],
    onboardingSubmissions: [],
    projects: [],
    tasks: [],
    recurringTasks: [],
    sops: [],
    files: [],
    conversations: [],
    messages: [],
    calendarEvents: [],
    leads: [],
    pricingPlans: seed.pricingPlans,
    subscriptions: [],
    invoices: [],
    paymentTransactions: [],
    notifications: [],
    auditLogs: [],
    contactInquiries: [],
    emailBroadcasts: [],
    attendanceRecords: [],
    memberInvites: [],
    supportTickets: [],
    supportMessages: [],
  };
}

function stateAdminClient(): SupabaseClient {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new Error('Supabase state backend requires SUPABASE_URL and SUPABASE_SECRET_KEY.');
  }
  return client;
}

async function loadRemoteState(): Promise<{ db: DatabaseState; version: number }> {
  const sb = stateAdminClient();
  const { data, error } = await sb
    .from('app_state')
    .select('data, version')
    .eq('id', STATE_ROW_ID)
    .maybeSingle();
  if (error) throw new Error(`Failed to load app state: ${error.message}`);
  if (data) {
    const normalized = normalizeState(data.data as DatabaseState);
    if (normalized) return { db: normalized.state, version: Number(data.version) };
  }
  // First run: start clean (pricing plans only). Set STRUCTURA_SEED_DEMO=true to load demo data.
  const initial =
    process.env.STRUCTURA_SEED_DEMO === 'true' ? readBundledState() : createCleanState();
  const { error: insertError } = await sb
    .from('app_state')
    .insert({ id: STATE_ROW_ID, data: initial, version: 1 });
  if (insertError && !/duplicate key/i.test(insertError.message)) {
    throw new Error(`Failed to seed app state: ${insertError.message}`);
  }
  if (insertError) return loadRemoteState();
  return { db: initial, version: 1 };
}

export class StateConflictError extends Error {
  constructor() {
    super('Someone else updated this workspace at the same moment. Please try again.');
  }
}

/** Express-style middleware: loads state for this request (Supabase backend only). */
export async function withRequestState<T>(fn: () => Promise<T> | T): Promise<T> {
  const ctx: RequestState = { db: null, version: 0, dirty: false, tasks: [] };
  return requestStore.run(ctx, async () => {
    if (isRemoteStateEnabled()) {
      const loaded = await loadRemoteState();
      ctx.db = loaded.db;
      ctx.version = loaded.version;
    }
    return fn();
  });
}

/** Persist this request's changes (if any) and wait for queued side effects such as emails. */
export async function finalizeRequestState(): Promise<void> {
  const ctx = requestStore.getStore();
  if (!ctx) return;
  const pending = ctx.tasks.splice(0);
  if (ctx.dirty && ctx.db && isRemoteStateEnabled()) {
    ctx.dirty = false;
    const sb = stateAdminClient();
    const { data, error } = await sb
      .from('app_state')
      .update({ data: ctx.db, version: ctx.version + 1, updated_at: new Date().toISOString() })
      .eq('id', STATE_ROW_ID)
      .eq('version', ctx.version)
      .select('version');
    if (error) throw new Error(`Failed to save app state: ${error.message}`);
    if (!data || data.length === 0) throw new StateConflictError();
    ctx.version += 1;
  }
  if (pending.length) {
    // Side effects (emails) never fail the request; cap the wait.
    await Promise.race([
      Promise.allSettled(pending),
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]);
  }
}

/** Queue a side effect (e.g. an email) to finish before the response is sent. */
export function queueBackgroundTask(task: Promise<unknown>): void {
  const ctx = requestStore.getStore();
  task.catch((err) => console.error('[structura] background task failed:', err));
  if (ctx) ctx.tasks.push(task);
}

export function getDb(): DatabaseState {
  const ctx = requestStore.getStore();
  if (isRemoteStateEnabled()) {
    if (!ctx?.db) {
      throw new Error('App state is not loaded for this request.');
    }
    return ctx.db;
  }
  if (process.env.NODE_ENV === 'production' && !ALLOW_JSON_STORE_IN_PROD) {
    throw new Error(
      'Production database is not configured. Set SUPABASE_URL and SUPABASE_SECRET_KEY to use Supabase persistence.'
    );
  }
  if (cachedDb) return cachedDb;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (IS_VERCEL && !fs.existsSync(DB_FILE) && fs.existsSync(BUNDLED_DB_FILE)) {
    try {
      fs.copyFileSync(BUNDLED_DB_FILE, DB_FILE);
    } catch {
      // Fall through to seed state
    }
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const normalized = normalizeState(
        JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')) as DatabaseState
      );
      if (normalized) {
        cachedDb = normalized.state;
        if (normalized.dirty) saveDb();
        return cachedDb;
      }
    } catch {
      // Fall back to fresh seed if corrupted or stale schemaVersion
    }
  }
  cachedDb = createSeedState();
  cachedDb.emailBroadcasts = [];
  saveDb();
  return cachedDb;
}

export function saveDb(): void {
  if (isRemoteStateEnabled()) {
    const ctx = requestStore.getStore();
    if (ctx) ctx.dirty = true;
    return;
  }
  if (!cachedDb) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(cachedDb, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    // Keep serving from memory if the filesystem is unwritable.
    console.error('[structura] Failed to persist JSON store:', err);
  }
}
