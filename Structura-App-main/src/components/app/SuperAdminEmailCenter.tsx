import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ImagePlus, Loader2, Mail, Search, Send, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';

type Audience = 'all' | 'workspace_owners' | 'selected';

interface Recipient {
  id: string;
  fullName: string;
  email: string;
  isOwner: boolean;
  workspaces: string[];
}

interface BroadcastRecord {
  id: string;
  subject: string;
  headline: string;
  audience: Audience;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  heroImageUrl?: string;
  sentByEmail: string;
  createdAt: string;
}

const AUDIENCES: { id: Audience; label: string; hint: string }[] = [
  { id: 'all', label: 'All users', hint: 'Everyone with an active account' },
  { id: 'workspace_owners', label: 'Workspace owners', hint: 'One owner per company' },
  { id: 'selected', label: 'Specific users', hint: 'Pick one or more people' },
];

const labelCls = 'block text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE] mb-1.5';
const inputCls = 'w-full px-3.5 py-2.5 text-sm rounded-xl input-surface';

export function SuperAdminEmailCenter() {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const [status, setStatus] = useState<{ configured: boolean; from: string } | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [history, setHistory] = useState<BroadcastRecord[]>([]);
  const [audience, setAudience] = useState<Audience>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({
    subject: '',
    preheader: '',
    heroImageUrl: '',
    headline: '',
    body: '',
    ctaLabel: '',
    ctaUrl: '',
  });
  const [previewHtml, setPreviewHtml] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState<'test' | 'live' | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!wsId) return;
    void apiRequest<{ configured: boolean; from: string }>('/api/superadmin/email/status', {}, wsId)
      .then(setStatus)
      .catch(() => setStatus({ configured: false, from: '' }));
    void apiRequest<{ recipients: Recipient[]; broadcasts: BroadcastRecord[] }>(
      '/api/superadmin/email/recipients',
      {},
      wsId
    )
      .then((d) => {
        setRecipients(d.recipients);
        setHistory(d.broadcasts);
      })
      .catch((err) => setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load users' }));
  }, [wsId]);

  // Live preview (debounced)
  useEffect(() => {
    if (!wsId) return;
    const t = window.setTimeout(() => {
      void apiRequest<{ html: string }>(
        '/api/superadmin/email/preview',
        { method: 'POST', body: JSON.stringify(form) },
        wsId
      )
        .then((d) => setPreviewHtml(d.html))
        .catch(() => {});
    }, 400);
    return () => window.clearTimeout(t);
  }, [form, wsId]);

  const recipientCount = useMemo(() => {
    if (audience === 'all') return recipients.length;
    if (audience === 'workspace_owners') return recipients.filter((r) => r.isOwner).length;
    return selectedIds.length;
  }, [audience, recipients, selectedIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.workspaces.some((w) => w.toLowerCase().includes(q))
    );
  }, [recipients, search]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const toggle = (id: string) =>
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const handleUpload = async (file: File) => {
    if (!wsId) return;
    if (file.size > 3 * 1024 * 1024) {
      setNotice({ type: 'err', text: 'Image is too large. Keep it under 3 MB.' });
      return;
    }
    setUploading(true);
    setNotice(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read the image.'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ url: string }>(
        '/api/superadmin/email/upload-image',
        { method: 'POST', body: JSON.stringify({ dataUrl, fileName: file.name }) },
        wsId
      );
      setForm((f) => ({ ...f, heroImageUrl: res.url }));
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Upload failed' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSend = async (testOnly: boolean) => {
    if (!wsId) return;
    if (!form.subject.trim() || !form.headline.trim() || !form.body.trim()) {
      setNotice({ type: 'err', text: 'Add a subject, headline and message first.' });
      return;
    }
    if (!testOnly) {
      if (recipientCount === 0) {
        setNotice({ type: 'err', text: 'Choose at least one recipient.' });
        return;
      }
      const ok = window.confirm(
        `Send "${form.subject}" to ${recipientCount} recipient${recipientCount === 1 ? '' : 's'}? This can't be undone.`
      );
      if (!ok) return;
    }
    setSending(testOnly ? 'test' : 'live');
    setNotice(null);
    try {
      const res = await apiRequest<{ message: string; failed: number; broadcasts?: BroadcastRecord[] }>(
        '/api/superadmin/email/send',
        {
          method: 'POST',
          body: JSON.stringify({ ...form, audience, recipientIds: selectedIds, testOnly }),
        },
        wsId
      );
      setNotice({
        type: res.failed ? 'err' : 'ok',
        text: res.failed ? `${res.message} ${res.failed} failed.` : res.message,
      });
      if (res.broadcasts) setHistory(res.broadcasts);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Sending failed' });
    } finally {
      setSending(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
          Email Center
        </h1>
        <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5">
          Send branded announcements to one user, a group, or everyone
          {status?.from ? ` · from ${status.from}` : ''}.
        </p>
      </div>

      {status && !status.configured && (
        <div className="px-5 py-3.5 section-rose text-sm text-[#9F1F44] dark:text-[#F4B8CA] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Email sending isn&apos;t configured yet. Add <code>RESEND_API_KEY</code> to the server environment to
            enable sending. You can still compose and preview.
          </span>
        </div>
      )}

      {notice && (
        <div
          className={`px-5 py-3.5 text-sm font-medium ${
            notice.type === 'ok'
              ? 'section-sage text-[#143D29] dark:text-[#F0FBF5]'
              : 'section-rose text-[#9F1F44] dark:text-[#F4B8CA]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid xl:grid-cols-2 gap-6 items-start">
        {/* Compose */}
        <div className="bento-card p-6 space-y-5">
          <div>
            <span className={labelCls}>Recipients</span>
            <div className="grid sm:grid-cols-3 gap-2">
              {AUDIENCES.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAudience(a.id)}
                  className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                    audience === a.id
                      ? 'border-[#A5264F] bg-[#FBEAEF] dark:bg-[#421324]'
                      : 'border-[#E8E8EE] dark:border-[#441C2D] hover:border-[#A5264F]'
                  }`}
                >
                  <span className="block text-sm font-semibold">{a.label}</span>
                  <span className="block text-[11px] text-[#70555E] dark:text-[#C2A4AE]">{a.hint}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-[#70555E] dark:text-[#C2A4AE] inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              {recipientCount} recipient{recipientCount === 1 ? '' : 's'}
            </p>

            {audience === 'selected' && (
              <div className="mt-3 rounded-xl border border-[#E8E8EE] dark:border-[#441C2D] overflow-hidden">
                <div className="flex items-center gap-2 px-3 py-2 border-b border-[#E8E8EE] dark:border-[#441C2D]">
                  <Search className="w-4 h-4 text-[#70555E]" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, email or company"
                    className="flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-[#F0E6E9] dark:divide-[#33121F]">
                  {filtered.map((r) => (
                    <label key={r.id} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-[#FAF6F7] dark:hover:bg-[#2D0C19]">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(r.id)}
                        onChange={() => toggle(r.id)}
                        className="accent-[#A5264F]"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium truncate">{r.fullName}</span>
                        <span className="block text-[11px] text-[#70555E] dark:text-[#C2A4AE] truncate">
                          {r.email}
                          {r.workspaces.length ? ` · ${r.workspaces.join(', ')}` : ''}
                        </span>
                      </span>
                    </label>
                  ))}
                  {filtered.length === 0 && (
                    <p className="px-3 py-4 text-xs text-center text-[#70555E]">No users match.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className={labelCls}>Subject line</label>
            <input value={form.subject} onChange={set('subject')} maxLength={150} placeholder="What's new at Structura" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Preview text (optional)</label>
            <input value={form.preheader} onChange={set('preheader')} maxLength={150} placeholder="Shown next to the subject in the inbox" className={inputCls} />
          </div>

          <div>
            <span className={labelCls}>Hero image (optional, 1200×600 works best)</span>
            {form.heroImageUrl ? (
              <div className="relative rounded-xl overflow-hidden border border-[#E8E8EE] dark:border-[#441C2D]">
                <img src={form.heroImageUrl} alt="Hero" className="w-full max-h-48 object-cover" />
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, heroImageUrl: '' }))}
                  className="absolute top-2 right-2 px-2.5 py-1.5 rounded-full bg-black/60 text-white text-xs inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="px-4 py-2.5 rounded-xl border border-dashed border-[#A5264F] text-sm font-semibold text-[#A5264F] dark:text-[#D6B08A] inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
                  {uploading ? 'Uploading…' : 'Upload image'}
                </button>
                <input
                  value={form.heroImageUrl}
                  onChange={set('heroImageUrl')}
                  placeholder="…or paste an https:// image link"
                  className={inputCls}
                />
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUpload(f);
              }}
            />
          </div>

          <div>
            <label className={labelCls}>Headline</label>
            <input value={form.headline} onChange={set('headline')} maxLength={120} placeholder="Introducing client portals 2.0" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Message</label>
            <textarea
              value={form.body}
              onChange={set('body')}
              rows={7}
              placeholder={'Write your message here.\n\nLeave a blank line to start a new paragraph.'}
              className={`${inputCls} resize-y`}
            />
            <p className="mt-1 text-[11px] text-[#70555E] dark:text-[#C2A4AE]">
              Each recipient is greeted by their first name automatically.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Button text (optional)</label>
              <input value={form.ctaLabel} onChange={set('ctaLabel')} maxLength={40} placeholder="Explore the update" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Button link</label>
              <input value={form.ctaUrl} onChange={set('ctaUrl')} placeholder="https://" className={inputCls} />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleSend(true)}
              disabled={sending !== null}
              className="px-4 py-2.5 rounded-full border border-[#E8E8EE] dark:border-[#441C2D] text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {sending === 'test' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
              Send test to me
            </button>
            <button
              type="button"
              onClick={() => void handleSend(false)}
              disabled={sending !== null || recipientCount === 0}
              className="flex-1 px-4 py-2.5 rounded-full text-sm font-semibold btn-burgundy inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {sending === 'live' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send to {recipientCount} recipient{recipientCount === 1 ? '' : 's'}
            </button>
          </div>
        </div>

        {/* Preview */}
        <div className="bento-card p-4 space-y-3 xl:sticky xl:top-4">
          <div className="px-2 flex items-center justify-between">
            <span className="text-sm font-semibold">Preview</span>
            <span className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate max-w-[60%]">
              {form.subject || 'No subject yet'}
            </span>
          </div>
          <iframe
            title="Email preview"
            srcDoc={previewHtml}
            sandbox=""
            className="w-full h-[720px] rounded-xl border border-[#E8E8EE] dark:border-[#441C2D] bg-white"
          />
        </div>
      </div>

      <div className="bento-card p-6 space-y-4">
        <h3 className="text-base font-semibold">Sent emails</h3>
        {history.length === 0 ? (
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE]">Nothing sent yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#70555E] dark:text-[#C2A4AE]">
                  <th className="py-2 pr-4 font-semibold">Subject</th>
                  <th className="py-2 pr-4 font-semibold">Audience</th>
                  <th className="py-2 pr-4 font-semibold">Delivered</th>
                  <th className="py-2 font-semibold">Sent</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-t border-[#F0E6E9] dark:border-[#33121F]">
                    <td className="py-2.5 pr-4 font-medium">{h.subject}</td>
                    <td className="py-2.5 pr-4">{AUDIENCES.find((a) => a.id === h.audience)?.label || h.audience}</td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {h.sentCount}/{h.recipientCount}
                      {h.failedCount ? <span className="text-[#B42318]"> · {h.failedCount} failed</span> : null}
                    </td>
                    <td className="py-2.5 text-xs text-[#70555E] dark:text-[#C2A4AE]">
                      {new Date(h.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
