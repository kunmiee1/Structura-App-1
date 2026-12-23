import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageCircle, X } from 'lucide-react';
import { ApiError, apiRequest } from '../../lib/api';
import type { SupportMessage, SupportTicket } from '../../types/database';
import { SupportStatusPill, SupportThread, usePolling } from '../support/SupportThread';

/**
 * Floating support chat for website visitors.
 * Conversations live in the same support inbox the Super Admin uses. Visitors are identified by a
 * random access token kept in this browser; a returning visitor on another device gets fresh links
 * by email (so nobody can read a conversation just by knowing an email address).
 */

const TOKEN_KEY = 'structura_support_token';
type TicketView = Omit<SupportTicket, 'visitorTokenHashes'>;

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
function writeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export function SupportWidget() {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(() => readToken());
  const [thread, setThread] = useState<{ ticket: TicketView; messages: SupportMessage[] } | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [view, setView] = useState<'form' | 'resume'>('form');
  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // A link from a support email (?support=TOKEN) opens that conversation here.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromLink = params.get('support');
    if (fromLink) {
      writeToken(fromLink);
      setToken(fromLink);
      setOpen(true);
      params.delete('support');
      const rest = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
    }
  }, []);

  const loadThread = useCallback(async (t: string, quiet = false, peek = false) => {
    if (!quiet) setLoadingThread(true);
    try {
      const res = await apiRequest<{ ticket: TicketView; messages: SupportMessage[] }>(`/api/public/support/thread${peek ? '?peek=1' : ''}`, {
        headers: { 'X-Support-Token': t },
      });
      setThread(res);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SUPPORT_TOKEN_INVALID') {
        writeToken(null);
        setToken(null);
        setThread(null);
      }
    } finally {
      if (!quiet) setLoadingThread(false);
    }
  }, []);

  useEffect(() => {
    if (token) void loadThread(token, false, !open);
  }, [token, open, loadThread]);

  usePolling(() => token && void loadThread(token, true, !open), open ? 8000 : 45000, Boolean(token));

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const website = (document.getElementById('support-website') as HTMLInputElement | null)?.value || '';
      const res = await apiRequest<{ token?: string; ticket?: TicketView; messages?: SupportMessage[] }>(
        '/api/public/support/start',
        { method: 'POST', body: JSON.stringify({ ...form, website }) }
      );
      if (res.token && res.ticket && res.messages) {
        writeToken(res.token);
        setToken(res.token);
        setThread({ ticket: res.ticket, messages: res.messages });
        setForm((f) => ({ ...f, message: '' }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message not sent. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const resume = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/public/support/resume', {
        method: 'POST',
        body: JSON.stringify({ email: form.email }),
      });
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const send = async (body: string) => {
    if (!token) return;
    const res = await apiRequest<{ ticket: TicketView; messages: SupportMessage[] }>('/api/public/support/messages', {
      method: 'POST',
      headers: { 'X-Support-Token': token },
      body: JSON.stringify({ message: body }),
    });
    setThread(res);
  };

  const startNew = () => {
    writeToken(null);
    setToken(null);
    setThread(null);
    setView('form');
  };

  const unread = Boolean(thread?.ticket.unreadByRequester);

  return (
    <div className="fixed z-[60] right-4 bottom-4 sm:right-6 sm:bottom-6 flex flex-col items-end gap-3">
      {open && (
        <div
          role="dialog"
          aria-label="Chat with Structura support"
          className="w-[calc(100vw-2rem)] sm:w-[380px] h-[min(560px,calc(100vh-7rem))] rounded-3xl bg-white dark:bg-[#1A0910] border border-[#ECECF1] dark:border-[#3E1A28] shadow-[0_24px_64px_-16px_rgba(31,10,18,0.35)] flex flex-col overflow-hidden"
        >
          <div className="px-5 py-4 bg-[#1F0A12] text-white flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">Structura support</p>
              <p className="text-xs text-white/70 mt-0.5">
                {thread ? `Request #${thread.ticket.number}` : 'Ask us anything. We reply by email too.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="p-1.5 rounded-full text-white/70 hover:text-white hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {loadingThread && !thread ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#8F2246]" />
            </div>
          ) : thread ? (
            <>
              <div className="px-4 py-2 border-b border-[#ECECF1] dark:border-[#3E1A28] flex items-center justify-between gap-2 text-[11px] text-[#7E636C]">
                <SupportStatusPill status={thread.ticket.status} />
                <button type="button" onClick={startNew} className="font-semibold hover:text-[#8F2246]">
                  Start a new conversation
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <SupportThread
                  compact
                  messages={thread.messages}
                  mine="requester"
                  onSend={send}
                  placeholder={thread.ticket.status === 'resolved' ? 'Reply to reopen…' : 'Write a message…'}
                  footerNote={`Replies also go to ${thread.ticket.requesterEmail}.`}
                />
              </div>
            </>
          ) : view === 'resume' ? (
            <form onSubmit={resume} className="flex-1 overflow-y-auto p-5 space-y-3.5">
              <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">Find your conversation</p>
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
                Enter the email you used. We&apos;ll send you links to your recent conversations.
              </p>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="you@company.com"
                aria-label="Your email"
                className="w-full rounded-xl input-surface px-3.5 py-2.5 text-sm"
              />
              {notice && <p className="text-xs text-[#1D7A4E]">{notice}</p>}
              {error && <p className="text-xs text-[#A5264F]">{error}</p>}
              <button type="submit" disabled={busy} className="w-full py-2.5 rounded-full btn-ink text-sm font-semibold disabled:opacity-60">
                {busy ? 'Sending…' : 'Email me my links'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('form');
                  setNotice(null);
                  setError(null);
                }}
                className="w-full text-xs font-semibold text-[#70555E] hover:text-[#8F2246]"
              >
                Back to new message
              </button>
            </form>
          ) : (
            <form onSubmit={start} className="flex-1 overflow-y-auto p-5 space-y-3">
              <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden">
                <label htmlFor="support-website">Website</label>
                <input id="support-website" type="text" tabIndex={-1} autoComplete="off" />
              </div>
              <p className="text-sm text-[#2E0B18] dark:text-[#F8EFF2]">
                Hi there 👋 How can we help? Leave a message and we&apos;ll reply here and by email.
              </p>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Your name"
                aria-label="Your name"
                maxLength={120}
                className="w-full rounded-xl input-surface px-3.5 py-2.5 text-sm"
              />
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="Email address"
                aria-label="Email address"
                className="w-full rounded-xl input-surface px-3.5 py-2.5 text-sm"
              />
              <textarea
                required
                value={form.message}
                onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                placeholder="Your message"
                aria-label="Your message"
                rows={4}
                maxLength={5000}
                className="w-full rounded-xl input-surface px-3.5 py-2.5 text-sm resize-none"
              />
              {error && <p className="text-xs text-[#A5264F]">{error}</p>}
              <button type="submit" disabled={busy} className="w-full py-2.5 rounded-full btn-ink text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60">
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Send message
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('resume');
                  setError(null);
                }}
                className="w-full text-xs font-semibold text-[#70555E] hover:text-[#8F2246]"
              >
                Already talked to us? Find your conversation
              </button>
            </form>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close support chat' : 'Chat with support'}
        className="relative w-14 h-14 rounded-full bg-[#1F0A12] text-white shadow-[0_12px_32px_-8px_rgba(31,10,18,0.55)] hover:scale-105 transition-transform inline-flex items-center justify-center"
      >
        {open ? <X className="w-6 h-6" /> : <MessageCircle className="w-6 h-6" />}
        {!open && unread && (
          <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#E0446A] ring-2 ring-white" aria-label="New reply" />
        )}
      </button>
    </div>
  );
}
