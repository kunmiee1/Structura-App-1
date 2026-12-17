import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { formatNaira } from '../../lib/format';
import type { PaymentTransaction } from '../../types/database';

export interface PaystackCheckoutTarget {
  purpose: 'subscription_upgrade' | 'invoice_payment';
  title: string;
  subtitle?: string;
  amount: number;
  planId?: string;
  billingCycle?: 'monthly' | 'annual';
  invoiceId?: string;
}

export function PaystackCheckoutModal({
  open,
  target,
  onClose,
  onSuccess,
}: {
  open: boolean;
  target: PaystackCheckoutTarget | null;
  onClose: () => void;
  onSuccess?: (reference: string) => void | Promise<void>;
}) {
  const { session, refreshSession } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [channel, setChannel] = useState<'card' | 'bank_transfer' | 'ussd'>('card');
  const [cardNumber, setCardNumber] = useState('4084 0840 8408 0844');
  const [expiry, setExpiry] = useState('12/29');
  const [cvv, setCvv] = useState('408');
  const [reference, setReference] = useState<string | null>(null);
  const [serverAmount, setServerAmount] = useState<number>(target?.amount || 0);
  const [paystackMode, setPaystackMode] = useState<'test' | 'live'>('test');
  const [initializing, setInitializing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [completedRef, setCompletedRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !target || !wsId) return;
    let active = true;
    setError(null);
    setCompletedRef(null);
    setReference(null);
    setServerAmount(target.amount);
    setInitializing(true);

    apiRequest<{
      transaction: PaymentTransaction;
      mode: 'test' | 'live';
    }>(
      '/api/paystack/initialize',
      {
        method: 'POST',
        body: JSON.stringify({
          purpose: target.purpose,
          planId: target.planId,
          billingCycle: target.billingCycle,
          invoiceId: target.invoiceId,
          channel,
        }),
      },
      wsId
    )
      .then((res) => {
        if (!active) return;
        setReference(res.transaction.reference);
        setServerAmount(res.transaction.amountNgn);
        setPaystackMode(res.mode);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to start Paystack session');
      })
      .finally(() => {
        if (active) setInitializing(false);
      });

    return () => {
      active = false;
    };
  }, [open, target?.purpose, target?.planId, target?.billingCycle, target?.invoiceId, wsId]);

  if (!open || !target) return null;

  const handlePayNow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reference || !wsId) return;
    setProcessing(true);
    setError(null);
    try {
      await apiRequest(
        '/api/paystack/verify',
        {
          method: 'POST',
          body: JSON.stringify({ reference, channel }),
        },
        wsId
      );
      await refreshSession();
      setCompletedRef(reference);
      await onSuccess?.(reference);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment verification failed');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#180710]/65 backdrop-blur-[3px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Paystack Checkout"
      onClick={(e) => {
        if (e.target === e.currentTarget && !processing) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-3xl overflow-hidden bg-[#FFFDFB] dark:bg-[#220B15] border border-[#E3D6C9] dark:border-[#441C2D] shadow-2xl text-[#2E0B18] dark:text-[#F8EFF2]">
        <div className="px-6 py-4 bg-[#0B1E33] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#00C3F7] text-[#062038] flex items-center justify-center font-bold text-sm shrink-0">
              P
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight">Paystack</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-400/20 text-amber-300 border border-amber-400/30">
                  {paystackMode === 'live' ? 'Live' : 'Test Mode'}
                </span>
              </div>
              <p className="text-[11px] text-white/70 truncate">
                {session?.activeWorkspace.billingEmail || session?.user.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={processing}
            onClick={onClose}
            className="p-1.5 rounded-full text-white/70 hover:text-white hover:bg-white/10"
            aria-label="Close payment window"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 bg-[#F6EFE7] dark:bg-[#2B101B] border-b border-[#E3D6C9] dark:border-[#421B2B] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{target.title}</p>
            {target.subtitle && (
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">
                {target.subtitle}
              </p>
            )}
          </div>
          <p className="text-lg font-bold tabular-nums text-[#0B1E33] dark:text-[#F8EFF2] shrink-0">
            {formatNaira(serverAmount)}
          </p>
        </div>

        <div className="p-6">
          {completedRef ? (
            <div className="py-4 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#EEF8F2] dark:bg-[#163022] border border-[#CFE8D9] dark:border-[#29553E] flex items-center justify-center text-[#15803D] dark:text-[#92E3B5]">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-lg font-bold">Payment Verified</h3>
                <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] mt-1">
                  Ref: <span className="font-semibold">{completedRef}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 text-sm font-semibold btn-burgundy rounded-full"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handlePayNow} className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'card' as const, label: 'Card', icon: CreditCard },
                  { id: 'bank_transfer' as const, label: 'Transfer', icon: Building2 },
                  { id: 'ussd' as const, label: 'USSD', icon: Smartphone },
                ].map((c) => {
                  const Icon = c.icon;
                  const active = channel === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setChannel(c.id)}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-[#0B1E33] text-white border-[#0B1E33] dark:bg-[#00A8DB] dark:text-[#062038] dark:border-[#00A8DB]'
                          : 'input-surface hover:border-[#8F2246]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{c.label}</span>
                    </button>
                  );
                })}
              </div>

              {channel === 'card' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#70555E] dark:text-[#C2A4AE] mb-1">
                      Test Card Number
                    </label>
                    <input
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      required
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface tabular-nums"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#70555E] dark:text-[#C2A4AE] mb-1">
                        Expiry
                      </label>
                      <input
                        value={expiry}
                        onChange={(e) => setExpiry(e.target.value)}
                        required
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#70555E] dark:text-[#C2A4AE] mb-1">
                        CVV
                      </label>
                      <input
                        value={cvv}
                        onChange={(e) => setCvv(e.target.value)}
                        required
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl input-surface tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              )}

              {channel === 'bank_transfer' && (
                <div className="p-4 rounded-2xl section-sage space-y-1.5 text-xs">
                  <p className="font-semibold text-[#1D6B44] dark:text-[#9BE2BC]">
                    Paystack Test Account
                  </p>
                  <p>Wema Bank (Test)</p>
                  <p className="font-bold text-sm tabular-nums">9804 2219 04</p>
                </div>
              )}

              {channel === 'ussd' && (
                <div className="p-4 rounded-2xl section-lavender space-y-1.5 text-xs">
                  <p className="font-semibold text-[#5B3CA6] dark:text-[#D9CCFA]">
                    Paystack Test USSD
                  </p>
                  <p className="font-bold text-sm tabular-nums">
                    *737*000*{Math.round(serverAmount)}#
                  </p>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl section-rose text-xs text-[#9F1F44] dark:text-[#F4B8CA]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={initializing || processing || !reference}
                className="w-full py-3 text-sm font-semibold rounded-full bg-[#0BA4DB] hover:bg-[#0994C7] text-white shadow-md inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {initializing || processing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{initializing ? 'Preparing...' : 'Verifying...'}</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Pay {formatNaira(serverAmount)}</span>
                  </>
                )}
              </button>

              <p className="text-[11px] text-center text-[#70555E] dark:text-[#C2A4AE] inline-flex items-center justify-center gap-1.5 w-full">
                <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" />
                <span>Secured by Paystack · Test Mode</span>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
