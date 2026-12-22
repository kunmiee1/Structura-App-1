import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { ApiError, apiRequest } from '../../lib/api';
import type { InviteDetails } from '../../types/database';
import { StructuraWordmark } from '../ui/StructuraMark';

type LoadedInvite = InviteDetails & { access: string[] };

export function inviteTokenFromPath(pathname: string): string | null {
  const match = pathname.replace(/\/+$/, '').match(/^\/invite\/([A-Za-z0-9_-]{20,200})$/);
  return match ? match[1] : null;
}

export function InviteAcceptPage({ token }: { token: string }) {
  const [invite, setInvite] = useState<LoadedInvite | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<LoadedInvite>(`/api/invites/${token}`)
      .then((data) => {
        setInvite(data);
        setFullName(data.fullName);
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'This invitation could not be loaded.'));
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;
    setError(null);
    if (invite.newAccount) {
      if (password.length < 8) return setError('Choose a password of at least 8 characters.');
      if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        return setError('Use both letters and numbers in your password.');
      }
      if (password !== confirm) return setError('The two passwords don’t match.');
    }
    setBusy(true);
    try {
      await apiRequest(`/api/invites/${token}/accept`, {
        method: 'POST',
        body: JSON.stringify({ fullName, jobTitle, password }),
      });
      // Full reload so the app starts with the new session cookie.
      window.location.replace(invite.roleKey === 'client' ? '/portal/dashboard' : '/workspace/dashboard');
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F5F2] dark:bg-[#15070C] text-[#2A0815] dark:text-[#F9EFF2] flex flex-col">
      <header className="px-6 py-5">
        <a href="/" aria-label="StructuraHQ home">
          <StructuraWordmark heightClass="h-7" />
        </a>
      </header>
      <main className="flex-1 flex items-start sm:items-center justify-center px-4 pb-12">
        <div className="w-full max-w-[460px] bg-white dark:bg-[#1E0A12] rounded-[28px] border border-[#ECE6E1] dark:border-[#3A1A26] shadow-[0_24px_60px_-30px_rgba(42,8,21,0.25)] p-7 sm:p-9">
          {!invite && !loadError && <p className="text-sm text-[#664954] dark:text-[#C9A9B4]">Loading your invitation…</p>}

          {loadError && (
            <div className="space-y-4">
              <h1 className="font-display text-2xl font-bold tracking-tight">Invitation unavailable</h1>
              <p className="text-sm text-[#664954] dark:text-[#C9A9B4]">{loadError}</p>
              <a
                href="/login"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold btn-burgundy"
              >
                Go to sign in <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          )}

          {invite && (
            <>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A5264F] dark:text-[#D6B08A]">
                You’re invited
              </p>
              <h1 className="mt-1.5 font-display text-2xl sm:text-[28px] font-bold tracking-tight leading-tight">
                Join {invite.workspaceName}
              </h1>
              <p className="mt-2 text-sm text-[#664954] dark:text-[#C9A9B4]">
                {invite.inviterName} invited <strong className="text-[#2A0815] dark:text-white">{invite.email}</strong> as{' '}
                <strong className="text-[#2A0815] dark:text-white">{invite.roleLabel}</strong>.
              </p>

              {invite.access.length > 0 && (
                <div className="mt-5 rounded-2xl bg-[#FAF7F5] dark:bg-[#271019] border border-[#F0E9E4] dark:border-[#3A1A26] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#A5264F] dark:text-[#D6B08A]" /> Your access
                  </p>
                  <ul className="mt-2 grid gap-1 text-xs text-[#5C434C] dark:text-[#D2B5BF]">
                    {invite.access.map((line) => (
                      <li key={line} className="flex gap-2">
                        <Check className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#2E7D4F]" />
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {error && (
                <div className="mt-5 p-3 rounded-xl bg-[#FBEAEF] dark:bg-[#421324] border border-[#F1C7D4] dark:border-[#752742] text-sm text-[#6F1634] dark:text-[#FAD6E2]">
                  {error}
                </div>
              )}

              <form onSubmit={submit} className="mt-6 space-y-4">
                {invite.newAccount ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">Full name</label>
                      <input
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        maxLength={120}
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>
                    {invite.roleKey !== 'client' && (
                      <div>
                        <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                          Job title <span className="font-normal">(optional)</span>
                        </label>
                        <input
                          value={jobTitle}
                          onChange={(e) => setJobTitle(e.target.value)}
                          maxLength={120}
                          className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">Create a password</label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="8+ characters, letters & numbers"
                          className="w-full pl-4 pr-11 py-2.5 rounded-xl text-sm input-surface"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#664954] dark:text-[#C9A9B4]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">Confirm password</label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={confirm}
                        onChange={(e) => setConfirm(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#664954] dark:text-[#C9A9B4] mb-1.5">
                      Your Structura password
                    </label>
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl text-sm input-surface"
                    />
                    <p className="mt-2 text-xs text-[#664954] dark:text-[#C9A9B4]">
                      You already have a Structura login. Forgot it?{' '}
                      <a
                        href={`/forgot-password?email=${encodeURIComponent(invite.email)}`}
                        className="font-semibold text-[#A5264F] dark:text-[#D6B08A] hover:underline"
                      >
                        Reset your password
                      </a>
                      , then come back to this link.
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 px-5 rounded-full text-sm font-semibold btn-burgundy inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {busy ? 'Setting up your access…' : invite.newAccount ? 'Create login & join' : 'Accept & join'}
                  {!busy && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>
              <p className="mt-4 text-[11px] text-center text-[#8C6D77] dark:text-[#A98391]">
                This link expires on{' '}
                {new Date(invite.expiresAt).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}.
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
