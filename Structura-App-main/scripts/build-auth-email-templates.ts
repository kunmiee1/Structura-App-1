/**
 * Generates the Supabase Auth email templates (sign-up code, reset code, magic link,
 * email change) in supabase/templates/ using the same branded layout as app emails.
 * Run: npx tsx scripts/build-auth-email-templates.ts   then: npx supabase config push
 */
import fs from 'node:fs';
import path from 'node:path';

process.env.APP_URL = '{{ .SiteURL }}';
process.env.EMAIL_LOGO_URL =
  'https://yoyvzrgnrbbhpubbmafd.supabase.co/storage/v1/object/public/email-assets/structura-logo.png';

const { renderEmail } = await import('../server/email.ts');

const codeBox = `<div style="margin:6px 0 22px;padding:20px;border-radius:14px;background:#FBF4F6;border:1px dashed #A5264F;text-align:center;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:32px;letter-spacing:12px;font-weight:700;color:#2A0815;">{{ .Token }}</div>`;
const p = (html: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#2A0815;">${html}</p>`;
const small = (html: string) => `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#664954;">${html}</p>`;

const templates: Record<string, string> = {
  'confirmation.html': renderEmail({
    preheader: 'Your Structura verification code',
    eyebrow: 'Verify your email',
    title: 'Confirm your email address',
    bodyHtml:
      p('Welcome to Structura! Enter this code to verify your email and open your workspace:') +
      codeBox +
      small('The code expires in 60 minutes.') +
      small("If you didn't create a Structura account, you can safely ignore this email."),
  }),
  'recovery.html': renderEmail({
    preheader: 'Your Structura password reset code',
    eyebrow: 'Password reset',
    title: 'Reset your password',
    bodyHtml:
      p('Use this code to set a new password for your Structura account:') +
      codeBox +
      small('The code expires in 60 minutes.') +
      small("If you didn't ask to reset your password, ignore this email. Your password won't change."),
  }),
  'magic_link.html': renderEmail({
    preheader: 'Your Structura sign-in code',
    eyebrow: 'Sign in',
    title: 'Your sign-in code',
    bodyHtml: p('Enter this code to sign in to Structura:') + codeBox + small('The code expires in 60 minutes.'),
  }),
  'email_change.html': renderEmail({
    preheader: 'Confirm your new email address',
    eyebrow: 'Email change',
    title: 'Confirm your new email',
    bodyHtml:
      p('Enter this code to confirm <strong>{{ .NewEmail }}</strong> as your Structura email address:') +
      codeBox +
      small("If you didn't request this change, contact info@structurahq.com right away."),
  }),
};

const dir = path.resolve(process.cwd(), 'supabase/templates');
fs.mkdirSync(dir, { recursive: true });
for (const [name, html] of Object.entries(templates)) {
  fs.writeFileSync(path.join(dir, name), html);
  console.log('wrote', path.join('supabase/templates', name));
}
