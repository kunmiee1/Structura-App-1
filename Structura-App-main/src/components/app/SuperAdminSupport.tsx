import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Building2, Globe, Inbox, Loader2, Search } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { SupportMessage, SupportStatus, SupportTicket } from '../../types/database';
import { SegmentedTabs } from '../ui/StructuraMark';
import { SUPPORT_STATUS_LABEL, SupportStatusPill, SupportThread, supportTime, usePolling } from '../support/SupportThread';

type TicketView = Omit<SupportTicket, 'visitorTokenHashes'>;
type Counts = { open: number; in_progress: number; resolved: number; unread: number };
type OrgInfo = { id: string; name: string; billingEmail: string; plan: string | null; status: string | null } | null;

export function SuperAdminSupport() {
  const [tickets, setTickets] = useState<TicketView[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [status, setStatus] = useState<'' | SupportStatus>('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [thread, setThread] = useState<{ ticket: TicketView; messages: SupportMessage[]; organization: OrgInfo } | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (q.trim()) params.set('q', q.trim());
      const res = await apiRequest<{ tickets: TicketView[]; counts: Counts }>(`/api/superadmin/support?${params}`);
      setTickets(res.tickets);
      setCounts(res.counts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load support requests.');
    } finally {
      setLoading(false);
    }
  }, [status, q]);

  const loadThread = useCallback(async (id: string) => {
    try {
      const res = await apiRequest<{ ticket: TicketView; messages: SupportMessage[]; organization: OrgInfo }>(
        `/api/superadmin/support/${id}`
      );
      setThread(res);
      setTickets((list) => list.map((t) => (t.id === id ? res.ticket : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this conversation.');
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void loadList(), q ? 300 : 0);
    return () => window.clearTimeout(t);
  }, [loadList, q]);

  useEffect(() => {
    if (selectedId) void loadThread(selectedId);
    else setThread(null);
  }, [selectedId, loadThread]);

  usePolling(() => void loadList(), 15000);
  usePolling(() => selectedId && void loadThread(selectedId), 8000, Boolean(selectedId));

  const reply = async (body: string) => {
    if (!selectedId) return;
    const res = await apiRequest<{ ticket: TicketView; messages: SupportMessage[] }>(
      `/api/superadmin/support/${selectedId}/messages`,
      { method: 'POST', body: JSON.stringify({ message: body }) }
    );
    setThread((prev) => (prev ? { ...prev, ticket: res.ticket, messages: res.messages } : prev));
    setTickets((list) => list.map((t) => (t.id === res.ticket.id ? res.ticket : t)));
    void loadList();
  };

  const changeStatus = async (next: SupportStatus) => {
    if (!selectedId) return;
    setSavingStatus(true);
    try {
      const res = await apiRequest<{ ticket: TicketView }>(`/api/superadmin/support/${selectedId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      setThread((prev) => (prev ? { ...prev, ticket: res.ticket } : prev));
      void loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the status.');
    } finally {
      setSavingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col 2xl:flex-row 2xl:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Support
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5">
            Requests from workspaces and website visitors, in one inbox.
            {counts && counts.unread > 0 && (
              <span className="ml-1.5 font-semibold text-[#8F2246]">{counts.unread} unread</span>
            )}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <SegmentedTabs
            value={status}
            onChange={setStatus}
            items={[
              { value: '', label: 'All' },
              { value: 'open', label: 'Open', tone: 'sand', count: counts?.open },
              { value: 'in_progress', label: 'In progress', tone: 'lavender', count: counts?.in_progress },
              { value: 'resolved', label: 'Resolved', tone: 'sage', count: counts?.resolved },
            ]}
          />
          <label className="relative block sm:w-60">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#9A8189]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email, company, #"
              aria-label="Search support requests"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-full input-surface"
            />
          </label>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl section-rose text-sm text-[#9F1F44]">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-5 items-start">
        <div className={`bento-card p-2 ${selectedId ? 'hidden lg:block' : ''}`}>
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#8F2246]" />
            </div>
          ) : tickets.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <Inbox className="w-8 h-8 mx-auto text-[#8F2246]/60" />
              <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">Inbox zero</p>
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">New requests from workspaces and the website chat land here.</p>
            </div>
          ) : (
            <ul className="space-y-1 max-h-[calc(100vh-260px)] overflow-y-auto">
              {tickets.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full text-left p-3 rounded-2xl transition-colors ${
                      selectedId === t.id ? 'bg-[#F5F5F8] dark:bg-[#2B101B]' : 'hover:bg-[#F7F7FA] dark:hover:bg-[#241019]'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-[11px] text-[#7E636C] dark:text-[#C2A4AE]">
                      {t.source === 'website' ? <Globe className="w-3.5 h-3.5" /> : <Building2 className="w-3.5 h-3.5" />}
                      <span className="truncate">{t.workspaceName || 'Website visitor'}</span>
                      <span className="ml-auto shrink-0">{supportTime(t.lastMessageAt)}</span>
                    </div>
                    <div className="mt-1 flex items-start justify-between gap-2">
                      <p className={`text-sm truncate ${t.unreadByStaff ? 'font-semibold text-[#1F0A12] dark:text-white' : 'font-medium text-[#2E0B18] dark:text-[#F8EFF2]'}`}>
                        {t.subject}
                      </p>
                      {t.unreadByStaff && <span className="mt-1.5 w-2 h-2 rounded-full bg-[#8F2246] shrink-0" aria-label="Unread" />}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE] truncate">
                        #{t.number} · {t.requesterName}
                      </span>
                      <SupportStatusPill status={t.status} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={`bento-card overflow-hidden ${selectedId ? '' : 'hidden lg:block'}`}>
          {thread ? (
            <div className="flex flex-col h-[min(720px,calc(100vh-220px))] min-h-[460px]">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECECF1] dark:border-[#3E1A28] space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex items-start gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      aria-label="Back to inbox"
                      className="lg:hidden mt-0.5 p-1 -ml-1 rounded-full hover:bg-[#F7F7FA]"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">{thread.ticket.subject}</p>
                      <p className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE] truncate">
                        #{thread.ticket.number} · {thread.ticket.requesterName} &lt;{thread.ticket.requesterEmail}&gt;
                      </p>
                    </div>
                  </div>
                  <select
                    value={thread.ticket.status}
                    disabled={savingStatus}
                    onChange={(e) => void changeStatus(e.target.value as SupportStatus)}
                    aria-label="Request status"
                    className="rounded-full border border-[#E4E4EA] dark:border-[#4B2031] bg-white dark:bg-[#1C0A11] px-3 py-1.5 text-xs font-semibold shrink-0"
                  >
                    {(Object.keys(SUPPORT_STATUS_LABEL) as SupportStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {SUPPORT_STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {thread.organization ? (
                    <>
                      <span className="px-2 py-0.5 rounded-full bg-[#F3F3F7] dark:bg-[#2B101B] font-semibold inline-flex items-center gap-1">
                        <Building2 className="w-3 h-3" /> {thread.organization.name}
                      </span>
                      {thread.organization.plan && (
                        <span className="px-2 py-0.5 rounded-full bg-[#F3F3F7] dark:bg-[#2B101B]">
                          {thread.organization.plan} plan{thread.organization.status ? ` · ${thread.organization.status}` : ''}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-[#F3F3F7] dark:bg-[#2B101B] font-semibold inline-flex items-center gap-1">
                      <Globe className="w-3 h-3" /> Website visitor
                    </span>
                  )}
                </div>
              </div>
              <SupportThread
                messages={thread.messages}
                mine="staff"
                onSend={reply}
                placeholder="Reply to this customer…"
                footerNote="Your reply appears in their chat instantly and is also emailed to them."
              />
            </div>
          ) : selectedId ? (
            <div className="py-20 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#8F2246]" />
            </div>
          ) : (
            <div className="py-20 px-6 text-center">
              <p className="text-sm font-medium text-[#2E0B18] dark:text-[#F8EFF2]">Select a request to reply</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
