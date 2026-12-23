import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, LifeBuoy, Loader2, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import type { SupportMessage, SupportTicket } from '../../types/database';
import { SupportStatusPill, SupportThread, supportTime, usePolling } from '../support/SupportThread';

type TicketView = Omit<SupportTicket, 'visitorTokenHashes'>;

export function SupportModule() {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const [tickets, setTickets] = useState<TicketView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [thread, setThread] = useState<{ ticket: TicketView; messages: SupportMessage[] } | null>(null);
  const [composing, setComposing] = useState(false);
  const [form, setForm] = useState({ subject: '', message: '' });
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    if (!wsId) return;
    try {
      const res = await apiRequest<{ tickets: TicketView[] }>('/api/support/tickets', {}, wsId);
      setTickets(res.tickets);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load support requests.');
    } finally {
      setLoading(false);
    }
  }, [wsId]);

  const loadThread = useCallback(
    async (id: string) => {
      if (!wsId) return;
      try {
        const res = await apiRequest<{ ticket: TicketView; messages: SupportMessage[] }>(
          `/api/support/tickets/${id}`,
          {},
          wsId
        );
        setThread(res);
        setTickets((list) => list.map((t) => (t.id === id ? res.ticket : t)));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not open this conversation.');
      }
    },
    [wsId]
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedId) void loadThread(selectedId);
    else setThread(null);
  }, [selectedId, loadThread]);

  usePolling(() => void loadList(), 20000);
  usePolling(() => selectedId && void loadThread(selectedId), 8000, Boolean(selectedId));

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsId) return;
    setCreating(true);
    setFormError(null);
    try {
      const res = await apiRequest<{ ticket: TicketView; messages: SupportMessage[] }>(
        '/api/support/tickets',
        { method: 'POST', body: JSON.stringify(form) },
        wsId
      );
      setForm({ subject: '', message: '' });
      setComposing(false);
      setTickets((list) => [res.ticket, ...list]);
      setSelectedId(res.ticket.id);
      setThread(res);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not send your request.');
    } finally {
      setCreating(false);
    }
  };

  const sendReply = async (body: string) => {
    if (!wsId || !selectedId) return;
    const res = await apiRequest<{ ticket: TicketView; messages: SupportMessage[] }>(
      `/api/support/tickets/${selectedId}/messages`,
      { method: 'POST', body: JSON.stringify({ message: body }) },
      wsId
    );
    setThread(res);
    setTickets((list) => list.map((t) => (t.id === res.ticket.id ? res.ticket : t)));
  };

  const showDetail = Boolean(selectedId || composing);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Support
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5">
            Message the Structura team. We usually reply within one business day.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setComposing(true);
            setSelectedId(null);
          }}
          className="self-start sm:self-auto px-4 py-2 text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          New request
        </button>
      </div>

      {error && <div className="p-3 rounded-xl section-rose text-sm text-[#9F1F44]">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-5 items-start">
        <div className={`bento-card p-2 ${showDetail ? 'hidden lg:block' : ''}`}>
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#8F2246]" />
            </div>
          ) : tickets.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <LifeBuoy className="w-8 h-8 mx-auto text-[#8F2246]/60" />
              <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">No support requests yet</p>
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
                Questions about billing, your account or a feature? Start a request and we&apos;ll reply here.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {tickets.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setComposing(false);
                      setSelectedId(t.id);
                    }}
                    className={`w-full text-left p-3 rounded-2xl transition-colors ${
                      selectedId === t.id ? 'bg-[#F5F5F8] dark:bg-[#2B101B]' : 'hover:bg-[#F7F7FA] dark:hover:bg-[#241019]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className={`text-sm truncate ${t.unreadByRequester ? 'font-semibold text-[#1F0A12] dark:text-white' : 'font-medium text-[#2E0B18] dark:text-[#F8EFF2]'}`}>
                        {t.subject}
                      </p>
                      {t.unreadByRequester && <span className="mt-1.5 w-2 h-2 rounded-full bg-[#8F2246] shrink-0" aria-label="Unread reply" />}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE]">
                        #{t.number} · {supportTime(t.lastMessageAt)}
                      </span>
                      <SupportStatusPill status={t.status} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={`bento-card overflow-hidden ${showDetail ? '' : 'hidden lg:block'}`}>
          {composing ? (
            <form onSubmit={createTicket} className="p-5 sm:p-6 space-y-4">
              <button
                type="button"
                onClick={() => setComposing(false)}
                className="lg:hidden inline-flex items-center gap-1 text-xs font-semibold text-[#70555E]"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
              <h2 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">New support request</h2>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#664954] dark:text-[#C9A9B4]">Subject</span>
                <input
                  value={form.subject}
                  onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                  maxLength={140}
                  required
                  placeholder="e.g. I was charged twice for my plan"
                  className="w-full rounded-xl input-surface px-3.5 py-2.5 text-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#664954] dark:text-[#C9A9B4]">How can we help?</span>
                <textarea
                  value={form.message}
                  onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                  maxLength={5000}
                  required
                  rows={6}
                  placeholder="Tell us what happened and anything you have already tried."
                  className="w-full rounded-xl input-surface px-3.5 py-2.5 text-sm resize-y"
                />
              </label>
              {formError && <p className="text-xs text-[#A5264F]">{formError}</p>}
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                  Send request
                </button>
                <button
                  type="button"
                  onClick={() => setComposing(false)}
                  className="px-4 py-2.5 text-sm font-semibold rounded-full text-[#70555E] hover:bg-[#F7F7FA]"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : thread ? (
            <div className="flex flex-col h-[min(680px,calc(100vh-220px))] min-h-[420px]">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECECF1] dark:border-[#3E1A28] flex items-start justify-between gap-3">
                <div className="min-w-0 flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label="Back to requests"
                    className="lg:hidden mt-0.5 p-1 -ml-1 rounded-full hover:bg-[#F7F7FA]"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">{thread.ticket.subject}</p>
                    <p className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE]">
                      #{thread.ticket.number} · opened by {thread.ticket.requesterName}
                    </p>
                  </div>
                </div>
                <SupportStatusPill status={thread.ticket.status} />
              </div>
              <SupportThread
                messages={thread.messages}
                mine="requester"
                onSend={sendReply}
                placeholder={thread.ticket.status === 'resolved' ? 'Reply to reopen this request…' : 'Write a message…'}
              />
            </div>
          ) : selectedId ? (
            <div className="py-20 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#8F2246]" />
            </div>
          ) : (
            <div className="py-20 px-6 text-center">
              <p className="text-sm font-medium text-[#2E0B18] dark:text-[#F8EFF2]">Select a request to see the conversation</p>
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1">or start a new one.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
