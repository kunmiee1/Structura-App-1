import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Lock, ShieldCheck, X, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { formatNaira } from '../../lib/format';
import { ChargedInNairaNote, useCurrency } from '../../context/CurrencyContext';
import type { PaymentTransaction } from '../../types/database';

export interface NombaCheckoutTarget {
  purpose: 'subscription_upgrade' | 'invoice_payment';
  title: string;
  subtitle?: string;
  amount: number;
  planId?: string;
  billingCycle?: 'monthly' | 'annual';
  invoiceId?: string;
}

/**
 * Confirms the order, then sends the customer to Nomba's secure hosted checkout.
 * When they come back, <NombaPaymentReturn /> verifies the payment with Nomba.
 */
export function NombaCheckoutModal({
  open,
  target,
  onClose,
}: {
  open: boolean;
  target: NombaCheckoutTarget | null;
  onClose: () => void;
  /** Kept for compatibility; payments are confirmed after returning from Nomba. */
  onSuccess?: (reference: string) => void | Promise<void>;
}) {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isBase, formatPrice } = useCurrency();

  useEffect(() => {
    if (open) {
      setError(null);
      setRedirecting(false);
    }
  }, [open, target?.purpose, target?.planId, target?.invoiceId]);

  if (!open || !target) return null;

  const handleContinue = async () => {
    if (!wsId) return;
    setRedirecting(true);
    setError(null);
    try {
      const res = await apiRequest<{ transaction: PaymentTransaction; checkoutUrl: string }>(
        '/api/payments/initialize',
        {
          method: 'POST',
          body: JSON.stringify({
            purpose: target.purpose,
            planId: target.planId,
            billingCycle: target.billingCycle,
            invoiceId: target.invoiceId,
            returnPath: window.location.pathname,
          }),
        },
        wsId
      );
      window.location.assign(res.checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start the payment.');
      setRedirecting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#180710]/65 backdrop-blur-[3px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Secure checkout"
      onClick={(e) => {
        if (e.target === e.currentTarget && !redirecting) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-3xl overflow-hidden bg-[#FFFFFF] dark:bg-[#220B15] border border-[#E8E8EE] dark:border-[#441C2D] shadow-2xl text-[#2E0B18] dark:text-[#F8EFF2]">
        <div className="px-6 py-4 bg-[#2A0815] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <span className="text-sm font-bold tracking-tight">Secure checkout</span>
              <p className="text-[11px] text-white/70 truncate">{session?.user.email}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={redirecting}
            onClick={onClose}
            className="p-1.5 rounded-full text-white/70 hover:text-white hover:bg-white/10"
            aria-label="Close payment window"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 bg-[#F5F5F8] dark:bg-[#2B101B] border-b border-[#E8E8EE] dark:border-[#421B2B] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{target.title}</p>
            {target.subtitle && (
              <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">{target.subtitle}</p>
            )}
          </div>
          <div className="text-right shrink-0">
            <p className="text-lg font-bold tabular-nums">{formatNaira(target.amount)}</p>
            {!isBase && (
              <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE] tabular-nums">≈ {formatPrice(target.amount)}</p>
            )}
          </div>
        </div>

        <div className="p-6 space-y-4">
          <ChargedInNairaNote amount={target.amount} />
          <p className="text-sm text-[#70555E] dark:text-[#C2A4AE]">
            You&apos;ll be taken to Nomba&apos;s secure payment page to pay by card or bank transfer. We&apos;ll
            bring you back here and confirm your payment automatically.
          </p>

          {error && (
            <div className="p-3 rounded-xl section-rose text-xs text-[#9F1F44] dark:text-[#F4B8CA]">{error}</div>
          )}

          <button
            type="button"
            onClick={() => void handleContinue()}
            disabled={redirecting}
            className="w-full py-3 text-sm font-semibold rounded-full btn-burgundy inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {redirecting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Opening Nomba…</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Pay {formatNaira(target.amount)} with Nomba</span>
              </>
            )}
          </button>

          <p className="text-[11px] text-center text-[#70555E] dark:text-[#C2A4AE] inline-flex items-center justify-center gap-1.5 w-full">
            <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" />
            <span>Payments processed securely by Nomba</span>
          </p>
        </div>
      </div>
    </div>
  );
}

/** Mounted once in the app shell: confirms a payment when the customer returns from Nomba. */
export function NombaPaymentReturn() {
  const { session, refreshSession } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const [state, setState] = useState<{
    status: 'checking' | 'paid' | 'pending' | 'failed';
    message: string;
    label?: string;
  } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reference = params.get('ref');
    if (params.get('payment') !== 'nomba' || !reference || !wsId) return;
    let cancelled = false;
    setState({ status: 'checking', message: 'Confirming your payment with Nomba…' });

    const attempt = async (tries: number): Promise<void> => {
      try {
        const res = await apiRequest<{
          paid: boolean;
          status: string;
          message: string;
          transaction: PaymentTransaction;
        }>('/api/payments/verify', { method: 'POST', body: JSON.stringify({ reference }) }, wsId);
        if (cancelled) return;
        if (res.paid) {
          setState({ status: 'paid', message: 'Payment confirmed. A receipt is on its way to your email.', label: res.transaction.targetLabel });
          await refreshSession();
          return;
        }
        if (res.status === 'failed') {
          setState({ status: 'failed', message: res.message, label: res.transaction.targetLabel });
          return;
        }
        if (tries > 0) {
          window.setTimeout(() => void attempt(tries - 1), 3000);
        } else {
          setState({ status: 'pending', message: res.message, label: res.transaction.targetLabel });
        }
      } catch (err) {
        if (!cancelled) {
          setState({ status: 'failed', message: err instanceof Error ? err.message : 'Could not confirm the payment.' });
        }
      }
    };
    void attempt(6);
    return () => {
      cancelled = true;
    };
  }, [wsId]);

  if (!state) return null;

  const close = () => {
    // Drop the payment query and reload so every screen shows fresh billing data.
    window.location.replace(window.location.pathname);
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#180710]/65 backdrop-blur-[3px] p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-3xl bg-[#FFFFFF] dark:bg-[#220B15] border border-[#E8E8EE] dark:border-[#441C2D] shadow-2xl p-6 text-center space-y-4 text-[#2E0B18] dark:text-[#F8EFF2]">
        <div className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center bg-[#F5F5F8] dark:bg-[#2B101B]">
          {state.status === 'checking' && <Loader2 className="w-7 h-7 animate-spin text-[#A5264F]" />}
          {state.status === 'paid' && <CheckCircle2 className="w-7 h-7 text-[#15803D]" />}
          {(state.status === 'failed' || state.status === 'pending') && (
            <XCircle className={`w-7 h-7 ${state.status === 'failed' ? 'text-[#B42318]' : 'text-[#B7791F]'}`} />
          )}
        </div>
        <div>
          <h3 className="text-lg font-bold">
            {state.status === 'checking'
              ? 'Confirming payment'
              : state.status === 'paid'
                ? 'Payment successful'
                : state.status === 'pending'
                  ? 'Payment not confirmed yet'
                  : 'Payment not completed'}
          </h3>
          {state.label && <p className="text-xs mt-1 text-[#70555E] dark:text-[#C2A4AE]">{state.label}</p>}
          <p className="text-sm mt-2 text-[#70555E] dark:text-[#C2A4AE]">{state.message}</p>
        </div>
        {state.status !== 'checking' && (
          <button type="button" onClick={close} className="w-full py-2.5 text-sm font-semibold btn-burgundy rounded-full">
            {state.status === 'paid' ? 'Done' : 'Close'}
          </button>
        )}
      </div>
    </div>
  );
}
