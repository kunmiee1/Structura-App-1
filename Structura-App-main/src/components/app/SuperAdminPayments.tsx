import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Search } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useCurrency } from '../../context/CurrencyContext';
import type { PaymentTransaction } from '../../types/database';
import { EmptyState, SegmentedTabs } from '../ui/StructuraMark';

interface PaymentsResponse {
  gatewayMode: 'sandbox' | 'live';
  gatewayConfigured: boolean;
  totals: {
    liveCollectedNgn: number;
    liveSuccessCount: number;
    pendingCount: number;
    failedCount: number;
    testCount: number;
  };
  transactions: PaymentTransaction[];
}

type StatusFilter = '' | 'success' | 'pending' | 'failed';
type ModeFilter = '' | 'live' | 'test';

const STATUS_STYLE: Record<PaymentTransaction['status'], string> = {
  success: 'bg-[#EEF8F2] text-[#1D7A4E] dark:bg-[#132C20] dark:text-[#7CE0AD]',
  pending: 'bg-[#FFF6E8] text-[#9A5B07] dark:bg-[#3A2A12] dark:text-[#F5C979]',
  failed: 'bg-[#FDF0F3] text-[#A5264F] dark:bg-[#351422] dark:text-[#F48FB1]',
};

function when(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function SuperAdminPayments() {
  const { formatMoney, formatIn, convert, currency: displayCurrency } = useCurrency();
  const money = (n: number, from = 'NGN') => formatMoney(n, from, { compact: true });
  const moneyFull = (n: number, from = 'NGN') => formatMoney(n, from);
  const [data, setData] = useState<PaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusFilter>('');
  const [mode, setMode] = useState<ModeFilter>('');
  const [q, setQ] = useState('');
  const [checking, setChecking] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (mode) params.set('mode', mode);
      if (q.trim()) params.set('q', q.trim());
      const res = await apiRequest<PaymentsResponse>(`/api/superadmin/payments?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load payments.');
    } finally {
      setLoading(false);
    }
  }, [status, mode, q]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), q ? 300 : 0);
    return () => window.clearTimeout(t);
  }, [load, q]);

  const recheck = async (tx: PaymentTransaction) => {
    setChecking(tx.id);
    setNotice(null);
    try {
      const res = await apiRequest<{ paid: boolean; status: string; nombaStatus?: string }>(
        `/api/superadmin/payments/${tx.id}/verify`,
        { method: 'POST' }
      );
      setNotice(
        res.paid
          ? { tone: 'ok', text: `${tx.reference} is confirmed as paid.` }
          : { tone: 'err', text: `${tx.reference}: Nomba reports ${(res.nombaStatus || res.status).toLowerCase()}.` }
      );
      await load();
    } catch (err) {
      setNotice({ tone: 'err', text: err instanceof Error ? err.message : 'Could not re-check this payment.' });
    } finally {
      setChecking(null);
    }
  };

  const totals = data?.totals;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Payments
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE] mt-0.5">
            Every Nomba checkout across all companies, with its verification status.
          </p>
        </div>
        {data && (
          <span
            className={`self-start lg:self-auto inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold ${
              data.gatewayMode === 'live'
                ? 'bg-[#EEF8F2] text-[#1D7A4E] dark:bg-[#132C20] dark:text-[#7CE0AD]'
                : 'bg-[#FFF6E8] text-[#9A5B07] dark:bg-[#3A2A12] dark:text-[#F5C979]'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${data.gatewayMode === 'live' ? 'bg-[#1D7A4E]' : 'bg-[#D08A1E]'}`} />
            {data.gatewayConfigured
              ? data.gatewayMode === 'live'
                ? 'Live payments on'
                : 'Sandbox mode · no real money'
              : 'Nomba not configured'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Collected (live)', value: totals ? moneyFull(totals.liveCollectedNgn) : '—', sub: `${totals?.liveSuccessCount ?? 0} payments` },
          { label: 'Pending', value: String(totals?.pendingCount ?? '—'), sub: 'Awaiting confirmation' },
          { label: 'Failed', value: String(totals?.failedCount ?? '—'), sub: 'Declined or abandoned' },
          { label: 'Test payments', value: String(totals?.testCount ?? '—'), sub: 'Sandbox only' },
        ].map((c) => (
          <div key={c.label} className="bento-card p-5">
            <p className="text-xs font-medium text-[#70555E] dark:text-[#C2A4AE]">{c.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-[#1F0A12] dark:text-[#F8EFF2]">{c.value}</p>
            <p className="text-xs text-[#7E636C] dark:text-[#C2A4AE] mt-0.5">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="bento-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedTabs
              value={status}
              onChange={setStatus}
              items={[
                { value: '', label: 'All' },
                { value: 'success', label: 'Successful', tone: 'sage' },
                { value: 'pending', label: 'Pending', tone: 'sand' },
                { value: 'failed', label: 'Failed', tone: 'rose' },
              ]}
            />
            <SegmentedTabs
              value={mode}
              onChange={setMode}
              items={[
                { value: '', label: 'Live + test' },
                { value: 'live', label: 'Live', tone: 'sage' },
                { value: 'test', label: 'Test', tone: 'lavender' },
              ]}
            />
          </div>
          <label className="relative block md:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#9A8189]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Reference, company or email"
              aria-label="Search payments"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-full input-surface"
            />
          </label>
        </div>

        {notice && (
          <div
            className={`flex items-center gap-2 p-3 rounded-xl text-xs font-medium ${
              notice.tone === 'ok' ? 'section-sage text-[#1D7A4E]' : 'section-rose text-[#9F1F44]'
            }`}
          >
            {notice.tone === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {notice.text}
          </div>
        )}

        {error ? (
          <div className="p-4 rounded-xl section-rose text-sm text-[#9F1F44]">{error}</div>
        ) : loading && !data ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-[#8F2246]" />
          </div>
        ) : !data || data.transactions.length === 0 ? (
          <EmptyState
            title="No payments here yet"
            description="Plan upgrades and invoice payments made through Nomba will appear here as soon as checkout starts."
          />
        ) : (
          <div className="overflow-x-auto -mx-4 sm:mx-0">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-xs text-[#7E636C] dark:text-[#C2A4AE] border-b border-[#ECECF1] dark:border-[#3E1A28]">
                  <th className="py-2.5 px-4 font-medium">Payment</th>
                  <th className="py-2.5 px-4 font-medium">Company</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Started</th>
                  <th className="py-2.5 px-4 font-medium" />
                </tr>
              </thead>
              <tbody>
                {data.transactions.map((tx) => (
                  <tr key={tx.id} className="border-b border-[#F1F1F5] dark:border-[#2E131E] align-top">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">{tx.targetLabel}</p>
                      <p className="text-xs font-mono text-[#7E636C] dark:text-[#C2A4AE] mt-0.5">{tx.reference}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-[#2E0B18] dark:text-[#F8EFF2]">{tx.workspaceName}</p>
                      <p className="text-xs text-[#7E636C] dark:text-[#C2A4AE] mt-0.5">{tx.payerEmail}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#2E0B18] dark:text-[#F8EFF2]">
                      {moneyFull(tx.amountNgn)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${STATUS_STYLE[tx.status]}`}>
                          {tx.status}
                        </span>
                        {tx.mode === 'test' && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F0FD] text-[#6842B5] dark:bg-[#24183B] dark:text-[#CBB5F7]">
                            test
                          </span>
                        )}
                      </div>
                      {tx.failureReason && (
                        <p className="text-[11px] text-[#A5264F] dark:text-[#F48FB1] mt-1 max-w-[220px]">{tx.failureReason}</p>
                      )}
                      {tx.verifiedAt && (
                        <p className="text-[11px] text-[#7E636C] mt-1">Verified {when(tx.verifiedAt)}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#7E636C] dark:text-[#C2A4AE] whitespace-nowrap">
                      {when(tx.createdAt)}
                      {tx.lastCheckedAt && <p className="mt-0.5">Checked {when(tx.lastCheckedAt)}</p>}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {tx.status !== 'success' && (
                        <button
                          type="button"
                          onClick={() => void recheck(tx)}
                          disabled={checking === tx.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-[#E4E4EA] dark:border-[#4B2031] hover:bg-[#F7F7FA] dark:hover:bg-[#2E131E] disabled:opacity-60 whitespace-nowrap"
                        >
                          {checking === tx.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          Re-check with Nomba
                        </button>
                      )}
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
