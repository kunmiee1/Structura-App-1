import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CalendarCheck2, CheckCircle2, Loader2, Video, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';

export interface GoogleIntegrationStatus {
  configured: boolean;
  canManage: boolean;
  missing?: string[];
  redirectUri?: string;
  connection: { email: string; status: 'connected' | 'needs_reauth'; connectedAt: string } | null;
  showReminder: boolean;
  error?: string;
}

/** Loads the workspace's Google Calendar status (internal team only). */
export function useGoogleIntegration() {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const isClient = session?.activeMembership.roleKey === 'client';
  const [status, setStatus] = useState<GoogleIntegrationStatus | null>(null);
  const [loading, setLoading] = useState(!isClient);

  const refresh = useCallback(async () => {
    if (!wsId || isClient) return;
    try {
      setStatus(await apiRequest<GoogleIntegrationStatus>('/api/integrations/google', {}, wsId));
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, [wsId, isClient]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { status, loading, refresh, wsId };
}

/** Sends the browser to Google's consent screen. */
export async function startGoogleConnect(wsId: string) {
  const res = await apiRequest<{ url: string }>('/api/integrations/google/connect', { method: 'POST' }, wsId);
  window.location.assign(res.url);
}

function GoogleMark({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** Settings card: connect / reconnect / disconnect Google Calendar. */
export function GoogleCalendarCard() {
  const { status, loading, refresh, wsId } = useGoogleIntegration();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Result of the Google redirect (?google=connected|error|cancelled).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('google');
    if (!result) return;
    if (result === 'connected') setMessage({ tone: 'ok', text: 'Google Calendar connected. New meetings will sync with Google Meet links.' });
    else if (result === 'cancelled') setMessage({ tone: 'err', text: 'Google sign-in was cancelled. Nothing was changed.' });
    else setMessage({ tone: 'err', text: params.get('reason') || 'Google sign-in failed. Please try again.' });
    params.delete('google');
    params.delete('reason');
    const rest = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
  }, []);

  const connect = async () => {
    if (!wsId) return;
    setBusy(true);
    setMessage(null);
    try {
      await startGoogleConnect(wsId);
    } catch (err) {
      setMessage({ tone: 'err', text: err instanceof Error ? err.message : 'Could not start Google sign-in.' });
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!wsId || !window.confirm('Disconnect Google Calendar? Existing Google events stay in Google, but new changes will no longer sync.')) return;
    setBusy(true);
    setMessage(null);
    try {
      await apiRequest('/api/integrations/google/disconnect', { method: 'POST' }, wsId);
      setMessage({ tone: 'ok', text: 'Google Calendar disconnected.' });
      await refresh();
    } catch (err) {
      setMessage({ tone: 'err', text: err instanceof Error ? err.message : 'Could not disconnect.' });
    } finally {
      setBusy(false);
    }
  };

  const conn = status?.connection;

  return (
    <div className="bento-card p-5 sm:p-6 space-y-4">
      <div className="flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-2xl bg-white border border-[#ECECF1] dark:bg-[#1C0A11] dark:border-[#3E1A28] flex items-center justify-center shrink-0">
          <GoogleMark />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">Google Calendar &amp; Meet</h3>
            {conn?.status === 'connected' && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#EEF8F2] text-[#1D7A4E]">Connected</span>
            )}
            {conn?.status === 'needs_reauth' && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FDF0F3] text-[#A5264F]">Reconnect needed</span>
            )}
          </div>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-1">
            Meetings you schedule in Structura appear in Google Calendar with a Google Meet link, and attendees get Google invites.
          </p>
        </div>
      </div>

      {message && (
        <div className={`flex items-start gap-2 p-3 rounded-xl text-xs font-medium ${message.tone === 'ok' ? 'section-sage text-[#1D7A4E]' : 'section-rose text-[#9F1F44]'}`}>
          {message.tone === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      {loading ? (
        <Loader2 className="w-5 h-5 animate-spin text-[#8F2246]" />
      ) : !status ? (
        <p className="text-sm text-[#A5264F]">Could not load the Google Calendar status.</p>
      ) : !status.configured ? (
        <div className="rounded-xl bg-[#F7F7FA] dark:bg-[#241019] p-4 text-xs text-[#583340] dark:text-[#DEC8CF] space-y-1.5">
          <p className="font-semibold">Google Calendar isn&apos;t switched on for Structura yet.</p>
          {status.missing ? (
            <>
              <p>The platform owner needs to add these server settings: {status.missing.join(', ')}.</p>
              {status.redirectUri && (
                <p>
                  Authorized redirect URI: <code className="font-mono break-all">{status.redirectUri}</code>
                </p>
              )}
            </>
          ) : (
            <p>Ask your workspace admin.</p>
          )}
        </div>
      ) : conn ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#F7F7FA] dark:bg-[#241019] p-4">
          <div className="text-sm min-w-0">
            <p className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">{conn.email}</p>
            <p className="text-xs text-[#70555E] dark:text-[#C2A4AE]">
              {conn.status === 'needs_reauth'
                ? 'Google access expired or was removed. Reconnect to keep syncing.'
                : `Connected ${new Date(conn.connectedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`}
            </p>
          </div>
          {status.canManage && (
            <div className="flex items-center gap-2 shrink-0">
              {conn.status === 'needs_reauth' && (
                <button type="button" onClick={() => void connect()} disabled={busy} className="px-4 py-2 text-xs font-semibold btn-ink rounded-full disabled:opacity-60">
                  Reconnect Google
                </button>
              )}
              <button
                type="button"
                onClick={() => void disconnect()}
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-full border border-[#E4E4EA] dark:border-[#4B2031] hover:bg-white dark:hover:bg-[#2E131E] disabled:opacity-60"
              >
                Disconnect
              </button>
            </div>
          )}
        </div>
      ) : status.canManage ? (
        <button
          type="button"
          onClick={() => void connect()}
          disabled={busy}
          className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full border border-[#DADCE0] bg-white text-sm font-semibold text-[#3C4043] hover:bg-[#F8F9FA] disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleMark className="w-4 h-4" />}
          Connect Google Account
        </button>
      ) : (
        <p className="text-sm text-[#70555E] dark:text-[#C2A4AE]">Not connected. A workspace admin can connect Google Calendar.</p>
      )}
    </div>
  );
}

/** One-time dashboard reminder (shown 24h after sign-up until connected, snoozed or dismissed). */
export function GoogleConnectReminder() {
  const { status, refresh, wsId } = useGoogleIntegration();
  const [busy, setBusy] = useState<'connect' | 'snooze' | 'dismiss' | null>(null);
  const [hidden, setHidden] = useState(false);
  if (!status?.showReminder || hidden || !wsId) return null;

  const act = async (action: 'snooze' | 'dismiss') => {
    setBusy(action);
    try {
      await apiRequest('/api/integrations/google/reminder', { method: 'POST', body: JSON.stringify({ action }) }, wsId);
      setHidden(true);
      void refresh();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="bento-card p-5 sm:p-6 flex flex-col md:flex-row md:items-center gap-4 relative">
      <button
        type="button"
        onClick={() => void act('dismiss')}
        disabled={Boolean(busy)}
        aria-label="Dismiss reminder"
        className="absolute top-3 right-3 p-1.5 rounded-full text-[#9A8189] hover:bg-[#F7F7FA]"
      >
        <X className="w-4 h-4" />
      </button>
      <div className="w-12 h-12 rounded-2xl bg-[#EEF3FE] flex items-center justify-center shrink-0">
        <CalendarCheck2 className="w-6 h-6 text-[#1A73E8]" />
      </div>
      <div className="flex-1 min-w-0 pr-6">
        <p className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">Connect Google Calendar</p>
        <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5">
          Every meeting you book in Structura lands in Google Calendar with a <Video className="inline w-3.5 h-3.5 -mt-0.5" /> Google Meet
          link, and your clients get the invite automatically. It takes about a minute.
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={async () => {
            setBusy('connect');
            try {
              await startGoogleConnect(wsId);
            } catch {
              setBusy(null);
            }
          }}
          disabled={Boolean(busy)}
          className="px-4 py-2 text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          {busy === 'connect' && <Loader2 className="w-4 h-4 animate-spin" />}
          Connect Google Account
        </button>
        <button
          type="button"
          onClick={() => void act('snooze')}
          disabled={Boolean(busy)}
          className="px-3 py-2 text-sm font-semibold rounded-full text-[#70555E] hover:bg-[#F7F7FA] disabled:opacity-60"
        >
          Remind me later
        </button>
      </div>
    </div>
  );
}
