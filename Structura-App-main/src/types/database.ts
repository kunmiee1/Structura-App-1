export type RoleKey = 'admin' | 'member' | 'client';
export type PlatformRole = 'superadmin' | 'user';

export type PermissionKey =
  | 'clients.read'
  | 'clients.write'
  | 'projects.read'
  | 'projects.write'
  | 'tasks.read'
  | 'tasks.write'
  | 'files.read'
  | 'files.write'
  | 'sops.read'
  | 'sops.write'
  | 'chat.read'
  | 'chat.write'
  | 'crm.read'
  | 'crm.write'
  | 'billing.read'
  | 'billing.write'
  | 'invoices.read'
  | 'invoices.write'
  | 'analytics.read'
  | 'reports.read'
  | 'users.manage'
  | 'settings.manage'
  | 'audit.read';

export interface Profile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string;
  jobTitle: string;
  phone: string;
  timezone: string;
  platformRole?: PlatformRole;
  isActive: boolean;
  createdAt: string;
  /** Bumped to sign the user out of every device (server-side only). */
  sessionVersion?: number;
  /** Display currency chosen by the user (prices are still charged in NGN). */
  preferredCurrency?: string;
}

export type PlanFeatureKey =
  | 'aiAssistant'
  | 'crmPipeline'
  | 'analytics'
  | 'customBranding'
  | 'customRoles'
  | 'proInvoicing';

export type PlanFeatureFlags = Record<PlanFeatureKey, boolean>;

export interface InvoiceCompanyProfile {
  logoUrl?: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  taxId?: string;
  phone?: string;
  invoicePrefix?: string;
  defaultNotes?: string;
  signatureName?: string;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string;
  brandColor?: string;
  industry: string;
  website: string;
  billingEmail: string;
  address: string;
  currency: string;
  ownerId: string;
  invoiceProfile?: InvoiceCompanyProfile;
  featureOverrides?: Partial<PlanFeatureFlags>;
  /** One-time "connect Google Calendar" reminder state. */
  googleReminder?: { dismissedAt?: string; snoozedUntil?: string };
  createdAt: string;
}

export interface RoleDefinition {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description: string;
  isSystem: boolean;
  permissions: PermissionKey[];
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  roleKey: RoleKey;
  customRoleId?: string;
  status: 'active' | 'invited' | 'deactivated';
  joinedAt: string;
}

export interface Client {
  id: string;
  workspaceId: string;
  portalUserId?: string;
  name: string;
  businessName: string;
  email: string;
  phone: string;
  website: string;
  businessDescription: string;
  businessGoals: string;
  priorities: string;
  status: 'onboarding' | 'active' | 'paused' | 'archived';
  onboardingStatus: 'not_started' | 'in_progress' | 'submitted' | 'changes_requested' | 'approved';
  assignedMemberId?: string;
  internalNotes: string;
  createdAt: string;
}

export interface OnboardingSubmission {
  id: string;
  workspaceId: string;
  clientId: string;
  currentStep: number;
  responses: {
    companyOverview: string;
    targetAudience: string;
    primaryGoals: string;
    keyDeliverables: string;
    brandGuidelinesUrl: string;
    technicalContacts: string;
  };
  uploadedFiles: { name: string; sizeLabel: string; uploadedAt: string }[];
  status: 'draft' | 'submitted' | 'changes_requested' | 'approved';
  reviewerNotes: string;
  submittedAt?: string;
  reviewedAt?: string;
}

export type ProjectStatus =
  | 'planning'
  | 'not_started'
  | 'in_progress'
  | 'in_review'
  | 'completed'
  | 'on_hold';

export interface ProjectComment {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface Project {
  id: string;
  workspaceId: string;
  clientId?: string;
  name: string;
  description: string;
  status: ProjectStatus;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  progress: number;
  /** Optional first day when the deadline spans several days (YYYY-MM-DD). */
  startDate?: string;
  deadline: string;
  assigneeIds: string[];
  isArchived: boolean;
  comments: ProjectComment[];
  attachments: string[];
  createdAt: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'completed';
export type PriorityLevel = 'low' | 'medium' | 'high' | 'urgent';

export interface TaskComment {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface TaskItem {
  id: string;
  workspaceId: string;
  projectId?: string;
  clientId?: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: PriorityLevel;
  assigneeId?: string;
  /** Optional first day when the task spans several days (YYYY-MM-DD). */
  startDate?: string;
  dueDate: string;
  clientVisible: boolean;
  comments: TaskComment[];
  attachments: string[];
  createdAt: string;
}

export interface RecurringTask {
  id: string;
  workspaceId: string;
  projectId?: string;
  clientId?: string;
  title: string;
  description: string;
  cadence: 'daily' | 'weekly' | 'monthly' | 'custom';
  intervalDays: number;
  priority: PriorityLevel;
  assigneeId?: string;
  nextRunAt: string;
  active: boolean;
  lastGeneratedAt?: string;
}

export interface SopDocument {
  id: string;
  workspaceId: string;
  title: string;
  category: string;
  tags: string[];
  content: string;
  status: 'draft' | 'published';
  visibility: 'internal' | 'client';
  authorId?: string;
  updatedAt: string;
}

export interface WorkspaceFile {
  id: string;
  workspaceId: string;
  clientId?: string;
  projectId?: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  clientVisible: boolean;
  uploadedByName: string;
  uploadedById?: string;
  previewText?: string;
  /** Where the real bytes live in storage. Missing on older records that only kept a name. */
  storagePath?: string;
  uploadStatus?: 'pending' | 'ready';
  /** Set when the file was sent inside a chat; access follows the chat. */
  conversationId?: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  workspaceId: string;
  channelType: 'internal' | 'client' | 'project' | 'direct';
  title: string;
  clientId?: string;
  projectId?: string;
  /** Direct (private) chats: the only people who can see it. */
  memberIds?: string[];
  createdBy?: string;
  createdAt?: string;
}

export interface ChatMessage {
  id: string;
  workspaceId: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  body: string;
  attachmentName?: string;
  /** A workspace file attached to the message. */
  attachmentFileId?: string;
  readBy: string[];
  createdAt: string;
}

export interface CalendarEvent {
  id: string;
  workspaceId: string;
  title: string;
  eventType: 'meeting' | 'client_booking' | 'task_deadline' | 'project_milestone';
  startAt: string;
  endAt: string;
  clientId?: string;
  projectId?: string;
  locationOrLink: string;
  notes: string;
  /** Team members invited (profile ids). The linked client's email is invited automatically. */
  attendeeIds?: string[];
  /** Ask Google to attach a Meet link (meetings and client bookings default to yes). */
  addMeet?: boolean;
  googleEventId?: string;
  googleHtmlLink?: string;
  meetUrl?: string;
  syncStatus?: 'synced' | 'failed' | 'needs_reauth' | 'not_connected';
  syncError?: string;
  syncedAt?: string;
}

export type PipelineStage =
  | 'new_lead'
  | 'contacted'
  | 'qualified'
  | 'proposal'
  | 'negotiation'
  | 'won'
  | 'lost';

export interface Lead {
  id: string;
  workspaceId: string;
  contactName: string;
  companyName: string;
  email: string;
  dealValue: number;
  stage: PipelineStage;
  ownerId?: string;
  followUpDate: string;
  notes: string;
  convertedClientId?: string;
  createdAt: string;
}

export interface PricingPlan {
  id: string;
  name: string;
  audience: string;
  monthlyPrice: number;
  annualPrice: number;
  features: string[];
  featureFlags?: PlanFeatureFlags;
  clientLimit: number;
  seatLimit: number;
  isActive: boolean;
}

export interface Subscription {
  id: string;
  workspaceId: string;
  planId: string;
  billingCycle: 'monthly' | 'annual';
  status: 'active' | 'past_due' | 'cancelled';
  currentPeriodEnd: string;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export type InvoiceTemplateStyle = 'executive' | 'classic' | 'modern';

export interface Invoice {
  id: string;
  workspaceId: string;
  clientId: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  items: InvoiceLineItem[];
  taxRate: number;
  discountAmount: number;
  totalAmount: number;
  status: 'draft' | 'sent' | 'paid' | 'overdue' | 'cancelled';
  notes: string;
  templateStyle?: InvoiceTemplateStyle;
  paymentReference?: string;
  createdAt: string;
}

export interface PaymentTransaction {
  id: string;
  reference: string;
  workspaceId: string;
  workspaceName: string;
  payerEmail: string;
  purpose: 'subscription_upgrade' | 'invoice_payment';
  targetId: string;
  targetLabel: string;
  amountNgn: number;
  channel: 'card' | 'bank_transfer' | 'ussd';
  mode: 'test' | 'live';
  status: 'pending' | 'success' | 'failed';
  createdAt: string;
  verifiedAt?: string;
  provider?: 'nomba' | 'paystack';
  checkoutUrl?: string;
  nombaOrderId?: string;
  payerUserId?: string;
  /** Last status string reported by Nomba. */
  nombaStatus?: string;
  lastCheckedAt?: string;
  failureReason?: string;
}

export interface NotificationItem {
  id: string;
  workspaceId: string;
  userId: string;
  category: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  workspaceId: string;
  actorId: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  name: string;
  email: string;
  company: string;
  message: string;
  createdAt: string;
}

export interface SuperAdminTenantSummary {
  workspace: Workspace;
  owner: Profile | null;
  subscription: Subscription | null;
  plan: PricingPlan | null;
  memberCount: number;
  clientCount: number;
  projectCount: number;
  paidRevenue: number;
  outstandingRevenue: number;
}

export interface AttendanceRecord {
  id: string;
  workspaceId: string;
  userId: string;
  clockInAt: string;
  clockOutAt?: string;
  clockInNote?: string;
  clockOutNote?: string;
  /** Set when a manager corrects or closes the entry. */
  editedById?: string;
  editedAt?: string;
  editNote?: string;
}

export interface AttendanceStaffStatus {
  userId: string;
  memberId: string;
  fullName: string;
  email: string;
  jobTitle: string;
  roleKey: RoleKey;
  canClock: boolean;
  openRecord: AttendanceRecord | null;
  minutesInRange: number;
}

export interface AttendanceSummary {
  canManage: boolean;
  seats: { used: number; limit: number | null; planName: string | null };
  me: {
    eligible: boolean;
    reason?: string;
    openRecord: AttendanceRecord | null;
    todayMinutes: number;
    weekMinutes: number;
  };
  records: AttendanceRecord[];
  staff: AttendanceStaffStatus[];
}

/** A pending invitation. Only the SHA-256 of the emailed token is stored. */
export interface MemberInvite {
  id: string;
  workspaceId: string;
  memberId: string;
  userId: string;
  tokenHash: string;
  invitedById: string;
  /** True when the person had no usable login when invited (they choose a password on accept). */
  newAccount: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface InviteDetails {
  email: string;
  fullName: string;
  workspaceName: string;
  workspaceLogoUrl?: string;
  roleLabel: string;
  roleKey: RoleKey;
  inviterName: string;
  newAccount: boolean;
  expiresAt: string;
  permissions: PermissionKey[];
}

// ---------------------------------------------------------------------------
// Support (one system for workspace users, website visitors and the Super Admin)
// ---------------------------------------------------------------------------
export type SupportStatus = 'open' | 'in_progress' | 'resolved';

export interface SupportTicket {
  id: string;
  number: number;
  subject: string;
  status: SupportStatus;
  source: 'workspace' | 'website';
  workspaceId?: string;
  workspaceName?: string;
  requesterUserId?: string;
  requesterName: string;
  requesterEmail: string;
  /** sha256 hashes of website-visitor access tokens (server only, never sent to clients). */
  visitorTokenHashes?: string[];
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string;
  lastMessageBy: 'requester' | 'staff';
  unreadByStaff: boolean;
  unreadByRequester: boolean;
  messageCount: number;
}

export interface SupportMessage {
  id: string;
  ticketId: string;
  author: 'requester' | 'staff';
  authorName: string;
  body: string;
  createdAt: string;
}
