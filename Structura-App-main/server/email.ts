// ---------------------------------------------------------------------------
// STRUCTURA transactional + broadcast email (sent through Resend's HTTP API).
// Auth emails (sign-up code, password reset code) are sent by Supabase Auth
// through the Resend SMTP connection; see supabase/templates/.
// ---------------------------------------------------------------------------

const RESEND_ENDPOINT = 'https://api.resend.com';

const BRAND = {
  primary: '#A5264F',
  deep: '#2A0815',
  ink: '#2A0815',
  muted: '#664954',
  soft: '#FBF4F6',
  border: '#EBDCE1',
};

export function appUrl(): string {
  const explicit = (process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (explicit) return explicit;
  const vercelProd = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  if (vercelProd) return `https://${vercelProd.replace(/\/$/, '')}`;
  return 'http://localhost:3000';
}

export function logoUrl(): string {
  const explicit = (process.env.EMAIL_LOGO_URL || '').trim();
  if (explicit) return explicit;
  const sbUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  if (sbUrl) return `${sbUrl.replace(/\/$/, '')}/storage/v1/object/public/email-assets/structura-logo.png`;
  return `${appUrl()}/assets/aistudio/baf75d7a9_structuralogo_6965ea7d.png`;
}

export function isEmailConfigured(): boolean {
  return Boolean((process.env.RESEND_API_KEY || '').trim());
}

function fromAddress(): string {
  const raw = (process.env.EMAIL_FROM || '').trim() || 'info@structurahq.com';
  return raw.includes('<') ? raw : `Structura <${raw}>`;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Plain text (user-entered) → safe HTML paragraphs. Blank lines split paragraphs. */
export function textToHtml(text: string): string {
  return String(text || '')
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map(
      (para) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:${BRAND.ink};">${escapeHtml(
          para
        ).replace(/\n/g, '<br>')}</p>`
    )
    .join('');
}

export interface EmailLayoutOptions {
  preheader?: string;
  heroImageUrl?: string;
  eyebrow?: string;
  title: string;
  /** Trusted HTML (build with escapeHtml / textToHtml for any user input). */
  bodyHtml: string;
  cta?: { label: string; url: string };
  details?: Array<{ label: string; value: string }>;
  footerNote?: string;
}

export function renderEmail(opts: EmailLayoutOptions): string {
  const details = opts.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border:1px solid ${BRAND.border};border-radius:12px;border-collapse:separate;background:${BRAND.soft};">
        ${opts.details
          .map(
            (d, i) => `<tr>
            <td style="padding:12px 16px;font-size:13px;color:${BRAND.muted};${
              i ? `border-top:1px solid ${BRAND.border};` : ''
            }">${escapeHtml(d.label)}</td>
            <td align="right" style="padding:12px 16px;font-size:14px;font-weight:600;color:${BRAND.ink};${
              i ? `border-top:1px solid ${BRAND.border};` : ''
            }">${escapeHtml(d.value)}</td>
          </tr>`
          )
          .join('')}
      </table>`
    : '';

  const cta = opts.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 8px;">
        <tr><td style="border-radius:999px;background:${BRAND.primary};background-image:linear-gradient(95deg,${BRAND.deep} 0%,${BRAND.primary} 60%);">
          <a href="${escapeHtml(opts.cta.url)}" target="_blank"
             style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">
            ${escapeHtml(opts.cta.label)} &rarr;
          </a>
        </td></tr>
      </table>
      <p style="margin:12px 0 0;font-size:12px;color:${BRAND.muted};line-height:1.5;">
        Button not working? Paste this link into your browser:<br>
        <a href="${escapeHtml(opts.cta.url)}" style="color:${BRAND.primary};word-break:break-all;">${escapeHtml(
          opts.cta.url
        )}</a>
      </p>`
    : '';

  const hero = opts.heroImageUrl
    ? `<tr><td style="padding:0;">
        <img src="${escapeHtml(opts.heroImageUrl)}" width="600" alt=""
             style="display:block;width:100%;max-width:600px;height:auto;border:0;">
      </td></tr>`
    : `<tr><td style="height:6px;background:${BRAND.primary};background-image:linear-gradient(90deg,${BRAND.deep},${BRAND.primary},#D6B08A);font-size:0;line-height:0;">&nbsp;</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background:#F4ECEF;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(
    opts.preheader || opts.title
  )}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4ECEF;">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0"
           style="width:100%;max-width:600px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">
      <tr><td align="left" style="padding:0 8px 20px;">
        <a href="${escapeHtml(appUrl())}" target="_blank" style="text-decoration:none;">
          <img src="${escapeHtml(logoUrl())}" width="170" alt="STRUCTURA"
               style="display:block;width:170px;max-width:170px;height:auto;border:0;">
        </a>
      </td></tr>
      <tr><td>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
               style="background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 12px 40px rgba(42,8,21,0.08);">
          ${hero}
          <tr><td style="padding:36px 40px 32px;">
            ${
              opts.eyebrow
                ? `<p style="margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND.primary};">${escapeHtml(
                    opts.eyebrow
                  )}</p>`
                : ''
            }
            <h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;font-weight:700;color:${BRAND.deep};">${escapeHtml(
              opts.title
            )}</h1>
            ${opts.bodyHtml}
            ${details}
            ${cta}
          </td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:24px 16px 0;text-align:center;font-size:12px;line-height:1.6;color:${BRAND.muted};">
        ${opts.footerNote ? `<p style="margin:0 0 10px;">${escapeHtml(opts.footerNote)}</p>` : ''}
        <p style="margin:0;">STRUCTURA &middot; Client operations for modern consultancies</p>
        <p style="margin:4px 0 0;"><a href="${escapeHtml(appUrl())}" style="color:${BRAND.primary};text-decoration:none;">${escapeHtml(
          appUrl().replace(/^https?:\/\//, '')
        )}</a></p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

export interface OutgoingEmail {
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string;
}

export interface SendResult {
  ok: boolean;
  id?: string;
  error?: string;
  skipped?: boolean;
}

/**
 * Demo/sample people use addresses on the reserved `.invalid` TLD (RFC 2606).
 * Never send to them: it would only bounce and hurt the sender reputation.
 */
export function isDeliverableAddress(address: string | undefined | null): boolean {
  const a = String(address || '').trim().toLowerCase();
  return Boolean(a) && !a.endsWith('.invalid');
}

export async function sendEmail(message: OutgoingEmail): Promise<SendResult> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const to = (Array.isArray(message.to) ? message.to : [message.to]).filter(isDeliverableAddress);
  if (!to.length) return { ok: false, skipped: true, error: 'No deliverable recipient' };
  if (!apiKey) {
    console.warn(`[structura] RESEND_API_KEY not set; skipped email "${message.subject}" to ${to.join(', ')}`);
    return { ok: false, skipped: true, error: 'Email is not configured (RESEND_API_KEY missing).' };
  }
  try {
    const res = await fetch(`${RESEND_ENDPOINT}/emails`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: fromAddress(),
        to,
        subject: message.subject,
        html: message.html,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) return { ok: false, error: json.message || `Resend error ${res.status}` };
    return { ok: true, id: json.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Email send failed' };
  }
}

/** Send one email per recipient (so addresses are never exposed to each other). */
export async function sendBatch(
  messages: OutgoingEmail[]
): Promise<{ sent: number; failed: number; errors: string[] }> {
  messages = messages.filter((m) =>
    (Array.isArray(m.to) ? m.to : [m.to]).every(isDeliverableAddress)
  );
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return { sent: 0, failed: messages.length, errors: ['Email is not configured (RESEND_API_KEY missing).'] };
  }
  let sent = 0;
  let failed = 0;
  const errors: string[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    try {
      const res = await fetch(`${RESEND_ENDPOINT}/emails/batch`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(
          chunk.map((m) => ({
            from: fromAddress(),
            to: Array.isArray(m.to) ? m.to : [m.to],
            subject: m.subject,
            html: m.html,
          }))
        ),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: unknown[]; message?: string };
      if (res.ok) {
        sent += chunk.length;
      } else {
        failed += chunk.length;
        errors.push(json.message || `Resend error ${res.status}`);
      }
    } catch (err) {
      failed += chunk.length;
      errors.push(err instanceof Error ? err.message : 'Batch send failed');
    }
  }
  return { sent, failed, errors };
}

// ---------------------------------------------------------------------------
// Event templates
// ---------------------------------------------------------------------------

const naira = (amount: number) =>
  `₦${Number(amount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money = (amount: number, currency = 'NGN') => {
  const code = (currency || 'NGN').toUpperCase();
  if (code === 'NGN') return naira(amount);
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(amount);
  } catch {
    return `${code} ${Number(amount || 0).toLocaleString('en-US')}`;
  }
};

const p = (html: string) =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:${BRAND.ink};">${html}</p>`;

export const emails = {
  welcome(name: string, workspaceName: string): Omit<OutgoingEmail, 'to'> {
    return {
      subject: `Welcome to Structura, ${name.split(' ')[0] || 'there'}`,
      html: renderEmail({
        preheader: `Your workspace ${workspaceName} is ready.`,
        eyebrow: 'Welcome aboard',
        title: `Your workspace is ready`,
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `Your email is verified and <strong>${escapeHtml(
              workspaceName
            )}</strong> is live on Structura. Onboard clients, run projects and tasks, send invoices and get paid, all in one place.`
          ) +
          p(`Here are a few good first steps: add your first client, invite your team, and set up your invoice profile.`),
        cta: { label: 'Open your workspace', url: `${appUrl()}/workspace/dashboard` },
      }),
    };
  },

  passwordChanged(name: string): Omit<OutgoingEmail, 'to'> {
    return {
      subject: 'Your Structura password was changed',
      html: renderEmail({
        preheader: 'A security notice about your account.',
        eyebrow: 'Security notice',
        title: 'Your password was changed',
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(
            `The password for your Structura account was just changed. If this was you, there's nothing else to do.`
          ) +
          p(
            `<strong>If you didn't do this</strong>, reset your password right away and contact us at info@structurahq.com.`
          ),
        cta: { label: 'Reset password', url: `${appUrl()}/forgot-password` },
      }),
    };
  },

  accountInvite(opts: {
    name: string;
    inviterName: string;
    workspaceName: string;
    roleLabel: string;
    email: string;
    inviteUrl: string;
    newAccount: boolean;
    accessSummary?: string[];
    expiresInDays?: number;
  }): Omit<OutgoingEmail, 'to'> {
    const days = opts.expiresInDays ?? 7;
    const access = (opts.accessSummary || []).slice(0, 8);
    return {
      subject: `${opts.inviterName} invited you to join ${opts.workspaceName} on Structura`,
      html: renderEmail({
        preheader: opts.newAccount
          ? `Create your login and join ${opts.workspaceName}.`
          : `Accept to add ${opts.workspaceName} to your Structura account.`,
        eyebrow: 'You’re invited',
        title: `Join ${opts.workspaceName} on Structura`,
        bodyHtml:
          p(`Hi ${escapeHtml(opts.name)},`) +
          p(
            `${escapeHtml(opts.inviterName)} has invited you to <strong>${escapeHtml(
              opts.workspaceName
            )}</strong> as <strong>${escapeHtml(opts.roleLabel)}</strong>.`
          ) +
          (access.length
            ? p(`With this role you’ll be able to:`) +
              `<ul style="margin:0 0 18px;padding-left:20px;color:${BRAND.ink};font-size:15px;line-height:1.7;">${access
                .map((a) => `<li>${escapeHtml(a)}</li>`)
                .join('')}</ul>`
            : '') +
          p(
            opts.newAccount
              ? `Click the button below to create your own password and sign in. It only takes a minute.`
              : `You already have a Structura login. Click below and sign in with your existing password to accept.`
          ) +
          p(
            `<span style="font-size:13px;color:${BRAND.muted};">This invitation link is personal to you and expires in ${days} days. If you weren’t expecting it, you can ignore this email.</span>`
          ),
        cta: { label: opts.newAccount ? 'Accept & create your login' : 'Accept invitation', url: opts.inviteUrl },
        details: [
          { label: 'Company', value: opts.workspaceName },
          { label: 'Your role', value: opts.roleLabel },
          { label: 'Sign-in email', value: opts.email },
        ],
      }),
    };
  },

  inviteAccepted(opts: {
    inviterName: string;
    memberName: string;
    memberEmail: string;
    workspaceName: string;
    roleLabel: string;
  }): Omit<OutgoingEmail, 'to'> {
    return {
      subject: `${opts.memberName} joined ${opts.workspaceName}`,
      html: renderEmail({
        preheader: `${opts.memberName} accepted your invitation.`,
        eyebrow: 'Invitation accepted',
        title: `${opts.memberName} is in`,
        bodyHtml:
          p(`Hi ${escapeHtml(opts.inviterName)},`) +
          p(
            `<strong>${escapeHtml(opts.memberName)}</strong> accepted your invitation and can now sign in to <strong>${escapeHtml(
              opts.workspaceName
            )}</strong> as ${escapeHtml(opts.roleLabel)}.`
          ),
        cta: { label: 'View your team', url: `${appUrl()}/workspace/settings` },
        details: [
          { label: 'Member', value: opts.memberName },
          { label: 'Email', value: opts.memberEmail },
          { label: 'Role', value: opts.roleLabel },
        ],
      }),
    };
  },

  taskAssigned(opts: {
    name: string;
    taskTitle: string;
    projectName?: string;
    dueDate?: string;
    priority?: string;
    assignerName: string;
    workspaceName: string;
  }): Omit<OutgoingEmail, 'to'> {
    const details = [{ label: 'Workspace', value: opts.workspaceName }];
    if (opts.projectName) details.push({ label: 'Project', value: opts.projectName });
    if (opts.dueDate) details.push({ label: 'Due', value: opts.dueDate });
    if (opts.priority) details.push({ label: 'Priority', value: opts.priority });
    return {
      subject: `New task: ${opts.taskTitle}`,
      html: renderEmail({
        preheader: `${opts.assignerName} assigned you a task.`,
        eyebrow: 'Task assigned',
        title: opts.taskTitle,
        bodyHtml:
          p(`Hi ${escapeHtml(opts.name)},`) +
          p(`${escapeHtml(opts.assignerName)} assigned this task to you.`),
        details,
        cta: { label: 'View task', url: `${appUrl()}/workspace/tasks` },
      }),
    };
  },

  projectAssigned(opts: {
    name: string;
    projectName: string;
    dueDate?: string;
    assignerName: string;
    workspaceName: string;
  }): Omit<OutgoingEmail, 'to'> {
    const details = [{ label: 'Workspace', value: opts.workspaceName }];
    if (opts.dueDate) details.push({ label: 'Deadline', value: opts.dueDate });
    return {
      subject: `You've been added to ${opts.projectName}`,
      html: renderEmail({
        preheader: `${opts.assignerName} added you to a project.`,
        eyebrow: 'Project assigned',
        title: opts.projectName,
        bodyHtml:
          p(`Hi ${escapeHtml(opts.name)},`) +
          p(`${escapeHtml(opts.assignerName)} added you to this project.`),
        details,
        cta: { label: 'View project', url: `${appUrl()}/workspace/projects` },
      }),
    };
  },

  invoiceIssued(opts: {
    clientName: string;
    workspaceName: string;
    invoiceNumber: string;
    amount: number;
    currency?: string;
    dueDate?: string;
  }): Omit<OutgoingEmail, 'to'> {
    const details = [
      { label: 'Invoice', value: opts.invoiceNumber },
      { label: 'Amount due', value: money(opts.amount, opts.currency) },
    ];
    if (opts.dueDate) details.push({ label: 'Due date', value: opts.dueDate });
    return {
      subject: `Invoice ${opts.invoiceNumber} from ${opts.workspaceName}`,
      html: renderEmail({
        preheader: `${money(opts.amount, opts.currency)} due${opts.dueDate ? ` by ${opts.dueDate}` : ''}.`,
        eyebrow: 'New invoice',
        title: `You have a new invoice`,
        bodyHtml:
          p(`Hi ${escapeHtml(opts.clientName)},`) +
          p(
            `${escapeHtml(opts.workspaceName)} has sent you an invoice. You can view it and pay securely online in your client portal.`
          ),
        details,
        cta: { label: 'View & pay invoice', url: `${appUrl()}/portal/billing` },
      }),
    };
  },

  paymentReceipt(opts: {
    name: string;
    description: string;
    amount: number;
    reference: string;
    workspaceName: string;
  }): Omit<OutgoingEmail, 'to'> {
    return {
      subject: `Payment received: ${opts.description}`,
      html: renderEmail({
        preheader: `We received your payment of ${naira(opts.amount)}.`,
        eyebrow: 'Payment confirmed',
        title: 'Thank you, your payment was successful',
        bodyHtml: p(`Hi ${escapeHtml(opts.name)},`) + p(`Here's your receipt. Keep it for your records.`),
        details: [
          { label: 'For', value: opts.description },
          { label: 'Amount paid', value: naira(opts.amount) },
          { label: 'Reference', value: opts.reference },
          { label: 'Workspace', value: opts.workspaceName },
          { label: 'Date', value: new Date().toLocaleDateString('en-NG', { dateStyle: 'medium' }) },
        ],
        cta: { label: 'View billing', url: `${appUrl()}/workspace/billing` },
      }),
    };
  },

  paymentReceivedOwner(opts: {
    ownerName: string;
    payerEmail: string;
    description: string;
    amount: number;
    reference: string;
  }): Omit<OutgoingEmail, 'to'> {
    return {
      subject: `You've been paid ${naira(opts.amount)}`,
      html: renderEmail({
        preheader: `${opts.payerEmail} paid ${opts.description}.`,
        eyebrow: 'Payment received',
        title: `You've been paid ${naira(opts.amount)}`,
        bodyHtml: p(`Hi ${escapeHtml(opts.ownerName)},`) + p(`A payment just came in through Nomba.`),
        details: [
          { label: 'For', value: opts.description },
          { label: 'Paid by', value: opts.payerEmail },
          { label: 'Reference', value: opts.reference },
        ],
        cta: { label: 'Open billing', url: `${appUrl()}/workspace/billing` },
      }),
    };
  },

  onboardingSubmitted(opts: { adminName: string; clientName: string; workspaceName: string }) {
    return {
      subject: `${opts.clientName} submitted their onboarding`,
      html: renderEmail({
        eyebrow: 'Client onboarding',
        title: `${opts.clientName} finished onboarding`,
        bodyHtml:
          p(`Hi ${escapeHtml(opts.adminName)},`) +
          p(`${escapeHtml(opts.clientName)} has submitted their onboarding details. It's ready for your review.`),
        details: [{ label: 'Workspace', value: opts.workspaceName }],
        cta: { label: 'Review submission', url: `${appUrl()}/workspace/clients` },
      }),
    };
  },

  onboardingReviewed(opts: { name: string; workspaceName: string; approved: boolean; notes?: string }) {
    return {
      subject: opts.approved
        ? `Your onboarding with ${opts.workspaceName} is approved`
        : `Update on your onboarding with ${opts.workspaceName}`,
      html: renderEmail({
        eyebrow: 'Onboarding update',
        title: opts.approved ? 'You’re all set' : 'A few things need your attention',
        bodyHtml:
          p(`Hi ${escapeHtml(opts.name)},`) +
          p(
            opts.approved
              ? `${escapeHtml(opts.workspaceName)} has approved your onboarding. You can now use your client portal fully.`
              : `${escapeHtml(opts.workspaceName)} reviewed your onboarding and needs a few changes.`
          ) +
          (opts.notes ? textToHtml(opts.notes) : ''),
        cta: { label: 'Open client portal', url: `${appUrl()}/portal/login` },
      }),
    };
  },

  supportNewMessageAdmin(opts: {
    ticketNumber: number;
    subject: string;
    fromName: string;
    fromEmail: string;
    organization?: string;
    message: string;
    isNewTicket: boolean;
  }): Omit<OutgoingEmail, 'to'> {
    return {
      subject: `${opts.isNewTicket ? 'New support request' : 'New reply'} #${opts.ticketNumber}: ${opts.subject}`,
      html: renderEmail({
        preheader: `${opts.fromName} wrote to Structura support.`,
        eyebrow: opts.isNewTicket ? 'New support request' : 'Customer replied',
        title: opts.subject,
        bodyHtml: p(`<strong>${escapeHtml(opts.fromName)}</strong> wrote:`) + textToHtml(opts.message),
        cta: { label: 'Open support inbox', url: `${appUrl()}/superadmin/support` },
        details: [
          { label: 'Ticket', value: `#${opts.ticketNumber}` },
          { label: 'From', value: `${opts.fromName} <${opts.fromEmail}>` },
          { label: 'Organization', value: opts.organization || 'Website visitor' },
        ],
      }),
    };
  },

  supportReceived(opts: { name: string; ticketNumber: number; subject: string; threadUrl: string }) {
    return {
      subject: `We got your message (#${opts.ticketNumber})`,
      html: renderEmail({
        eyebrow: 'Structura support',
        title: 'Thanks, we have your message',
        bodyHtml:
          p(`Hi ${escapeHtml(opts.name)},`) +
          p(
            `Your request <strong>#${opts.ticketNumber} · ${escapeHtml(
              opts.subject
            )}</strong> is with our team. We usually reply within one business day, and we'll email you when we do.`
          ),
        cta: { label: 'View conversation', url: opts.threadUrl },
      }),
    };
  },

  supportReply(opts: { name: string; ticketNumber: number; subject: string; reply: string; threadUrl: string }) {
    return {
      subject: `Re: ${opts.subject} (#${opts.ticketNumber})`,
      html: renderEmail({
        preheader: 'Structura support replied to your request.',
        eyebrow: 'Structura support replied',
        title: opts.subject,
        bodyHtml: p(`Hi ${escapeHtml(opts.name)},`) + textToHtml(opts.reply),
        cta: { label: 'Reply in Structura', url: opts.threadUrl },
        details: [{ label: 'Ticket', value: `#${opts.ticketNumber}` }],
      }),
    };
  },

  supportResumeLinks(opts: { name: string; links: { label: string; url: string }[] }) {
    return {
      subject: 'Your Structura support conversations',
      html: renderEmail({
        eyebrow: 'Structura support',
        title: 'Pick up where you left off',
        bodyHtml:
          p(`Hi ${escapeHtml(opts.name)},`) +
          p('Here are your recent support conversations. Each link opens the chat on this device.') +
          opts.links
            .map((l) => p(`<a href="${escapeHtml(l.url)}" style="color:${BRAND.primary};font-weight:600;">${escapeHtml(l.label)}</a>`))
            .join('') +
          p('If you did not ask for this, you can ignore this email.'),
      }),
    };
  },

  contactInquiryAdmin(opts: { name: string; email: string; company?: string; message: string }) {
    return {
      subject: `New inquiry from ${opts.name}${opts.company ? ` (${opts.company})` : ''}`,
      replyTo: opts.email,
      html: renderEmail({
        eyebrow: 'Website inquiry',
        title: `New message from ${opts.name}`,
        bodyHtml: textToHtml(opts.message),
        details: [
          { label: 'Name', value: opts.name },
          { label: 'Email', value: opts.email },
          ...(opts.company ? [{ label: 'Company', value: opts.company }] : []),
        ],
        cta: { label: 'Open Super Admin', url: `${appUrl()}/superadmin/inquiries` },
      }),
    };
  },

  contactAcknowledgement(name: string) {
    return {
      subject: 'We received your message',
      html: renderEmail({
        eyebrow: 'Thanks for reaching out',
        title: `We'll be in touch soon`,
        bodyHtml:
          p(`Hi ${escapeHtml(name)},`) +
          p(`Thanks for contacting Structura. A member of our team will reply within one business day.`),
        cta: { label: 'Explore Structura', url: appUrl() },
      }),
    };
  },

  workspaceSuspended(opts: { name: string; workspaceName: string; active: boolean }) {
    return {
      subject: opts.active
        ? `${opts.workspaceName} has been reactivated`
        : `${opts.workspaceName} has been suspended`,
      html: renderEmail({
        eyebrow: 'Workspace status',
        title: opts.active ? 'Your workspace is active again' : 'Your workspace has been suspended',
        bodyHtml:
          p(`Hi ${escapeHtml(opts.name)},`) +
          p(
            opts.active
              ? `Access to <strong>${escapeHtml(opts.workspaceName)}</strong> has been restored.`
              : `Access to <strong>${escapeHtml(
                  opts.workspaceName
                )}</strong> has been paused by the Structura team. Reply to this email or contact info@structurahq.com if you have questions.`
          ),
        cta: opts.active ? { label: 'Open workspace', url: `${appUrl()}/login` } : undefined,
      }),
    };
  },

  broadcast(opts: {
    subject: string;
    preheader?: string;
    heroImageUrl?: string;
    headline: string;
    body: string;
    ctaLabel?: string;
    ctaUrl?: string;
    recipientName?: string;
  }) {
    const greeting = opts.recipientName ? p(`Hi ${escapeHtml(opts.recipientName.split(' ')[0])},`) : '';
    return {
      subject: opts.subject,
      html: renderEmail({
        preheader: opts.preheader || opts.headline,
        heroImageUrl: opts.heroImageUrl || undefined,
        title: opts.headline,
        bodyHtml: greeting + textToHtml(opts.body),
        cta: opts.ctaLabel && opts.ctaUrl ? { label: opts.ctaLabel, url: opts.ctaUrl } : undefined,
        footerNote: 'You received this because you have a Structura account.',
      }),
    };
  },
};
