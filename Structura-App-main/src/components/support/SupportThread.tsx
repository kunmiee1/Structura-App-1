import React, { useEffect, useRef, useState } from 'react';
import { Loader2, SendHorizontal } from 'lucide-react';
import type { SupportMessage, SupportStatus } from '../../types/database';

export const SUPPORT_STATUS_LABEL: Record<SupportStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
};

export const SUPPORT_STATUS_STYLE: Record<SupportStatus, string> = {
  open: 'bg-[#FFF6E8] text-[#9A5B07] dark:bg-[#3A2A12] dark:text-[#F5C979]',
  in_progress: 'bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7]',
  resolved: 'bg-[#EEF8F2] text-[#1D7A4E] dark:bg-[#132C20] dark:text-[#7CE0AD]',
};

export function SupportStatusPill({ status }: { status: SupportStatus }) {
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${SUPPORT_STATUS_STYLE[status]}`}>
      {SUPPORT_STATUS_LABEL[status]}
    </span>
  );
}

export function supportTime(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Re-run `fn` every `ms` while the browser tab is visible. */
export function usePolling(fn: () => void, ms: number, enabled = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState === 'visible') ref.current();
    };
    const id = window.setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [ms, enabled]);
}

/**
 * Chat-style message list + composer.
 * `mine` says which side the current viewer is on ('requester' for customers, 'staff' for Structura).
 */
export function SupportThread({
  messages,
  mine,
  onSend,
  disabled,
  placeholder = 'Write a message…',
  compact = false,
  footerNote,
}: {
  messages: SupportMessage[];
  mine: 'requester' | 'staff';
  onSend: (body: string) => Promise<void>;
  disabled?: boolean;
  placeholder?: string;
  compact?: boolean;
  footerNote?: React.ReactNode;
}) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSend(body);
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message not sent. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className={`flex-1 min-h-0 overflow-y-auto space-y-3 ${compact ? 'p-3' : 'p-4 sm:p-5'}`}>
        {messages.map((m) => {
          const own = m.author === mine;
          return (
            <div key={m.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] ${own ? 'items-end' : 'items-start'} flex flex-col`}>
                <span className="text-[11px] text-[#7E636C] dark:text-[#C2A4AE] mb-1 px-1">
                  {own ? 'You' : m.authorName} · {supportTime(m.createdAt)}
                </span>
                <div
                  className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                    own
                      ? 'bg-[#2E0B18] text-white rounded-br-md dark:bg-[#8F2246]'
                      : 'bg-[#F3F3F7] text-[#2E0B18] rounded-bl-md dark:bg-[#2B101B] dark:text-[#F8EFF2]'
                  }`}
                >
                  {m.body}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <div className={`border-t border-[#ECECF1] dark:border-[#3E1A28] ${compact ? 'p-2.5' : 'p-3 sm:p-4'}`}>
        {error && <p className="text-xs text-[#A5264F] mb-2 px-1">{error}</p>}
        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={compact ? 1 : 2}
            maxLength={5000}
            disabled={disabled}
            placeholder={placeholder}
            aria-label="Message"
            className="flex-1 resize-none rounded-2xl input-surface px-3.5 py-2.5 text-sm max-h-40 disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => void send()}
            disabled={disabled || sending || !draft.trim()}
            aria-label="Send message"
            className="w-10 h-10 shrink-0 rounded-full btn-ink inline-flex items-center justify-center disabled:opacity-50"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <SendHorizontal className="w-4 h-4" />}
          </button>
        </div>
        {footerNote && <div className="mt-2 px-1 text-[11px] text-[#7E636C] dark:text-[#C2A4AE]">{footerNote}</div>}
      </div>
    </div>
  );
}
