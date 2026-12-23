import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { formatNaira } from '../lib/format';
import { useAuth } from './AuthContext';

/**
 * Display currency for subscription prices.
 * Plans are priced and charged in NGN; other currencies are converted for display only.
 * Choice order: signed-in user's saved preference → this browser's choice → IP-detected currency.
 */

const STORAGE_KEY = 'structura_currency';

interface CurrencyInfo {
  country: string | null;
  detectedCurrency: string;
  baseCurrency: string;
  supported: string[];
  rates: Record<string, number>;
  ratesUpdatedAt: string | null;
  ratesLive: boolean;
}

interface CurrencyContextValue {
  currency: string;
  isBase: boolean;
  supported: string[];
  loading: boolean;
  country: string | null;
  setCurrency: (code: string) => void;
  /** Format an NGN amount in the display currency. */
  formatPrice: (ngnAmount: number) => string;
  /** Always the NGN amount, for "you'll be charged" notes. */
  formatBase: (ngnAmount: number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const [info, setInfo] = useState<CurrencyInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [choice, setChoice] = useState<string | null>(() => readStored());

  useEffect(() => {
    let cancelled = false;
    apiRequest<CurrencyInfo>('/api/public/currency')
      .then((data) => !cancelled && setInfo(data))
      .catch(() => !cancelled && setInfo(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const saved = session?.user.preferredCurrency || null;
  const rates = info?.rates || { NGN: 1 };
  const candidate = saved || choice || info?.detectedCurrency || 'NGN';
  const currency = rates[candidate] ? candidate : 'NGN';

  const setCurrency = useCallback(
    (code: string) => {
      setChoice(code);
      try {
        localStorage.setItem(STORAGE_KEY, code);
      } catch {
        /* private mode: keep in memory only */
      }
      if (session) {
        session.user.preferredCurrency = code;
        void apiRequest(
          '/api/auth/profile',
          { method: 'PATCH', body: JSON.stringify({ preferredCurrency: code }) },
          session.activeWorkspace.id
        ).catch(() => {});
      }
    },
    [session]
  );

  const value = useMemo<CurrencyContextValue>(() => {
    const rate = rates[currency] || 1;
    const formatPrice = (ngn: number) => {
      if (currency === 'NGN') return formatNaira(ngn);
      const converted = (Number.isFinite(ngn) ? ngn : 0) * rate;
      const decimals = converted !== 0 && Math.abs(converted) < 100 ? 2 : 0;
      try {
        return new Intl.NumberFormat(undefined, {
          style: 'currency',
          currency,
          currencyDisplay: 'narrowSymbol',
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        }).format(converted);
      } catch {
        return `${currency} ${converted.toFixed(decimals)}`;
      }
    };
    return {
      currency,
      isBase: currency === 'NGN',
      supported: info?.supported?.length ? info.supported : ['NGN'],
      loading,
      country: info?.country ?? null,
      setCurrency,
      formatPrice,
      formatBase: formatNaira,
    };
  }, [currency, rates, info, loading, setCurrency]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (ctx) return ctx;
  // Outside the provider (e.g. tests): plain naira.
  return {
    currency: 'NGN',
    isBase: true,
    supported: ['NGN'],
    loading: false,
    country: null,
    setCurrency: () => {},
    formatPrice: formatNaira,
    formatBase: formatNaira,
  };
}

const CURRENCY_NAMES: Record<string, string> = {
  NGN: 'Naira', USD: 'US Dollar', GBP: 'British Pound', EUR: 'Euro', CAD: 'Canadian Dollar',
  AUD: 'Australian Dollar', GHS: 'Ghana Cedi', KES: 'Kenyan Shilling', ZAR: 'South African Rand',
};

/** Compact currency picker used on pricing, billing and checkout. */
export function CurrencySwitcher({ className = '' }: { className?: string }) {
  const { currency, supported, setCurrency } = useCurrency();
  if (supported.length <= 1) return null;
  return (
    <label className={`inline-flex items-center gap-1.5 text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE] ${className}`}>
      <span>Currency</span>
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value)}
        aria-label="Display currency"
        className="rounded-full border border-[#E4E4EA] dark:border-[#4B2031] bg-white dark:bg-[#1C0A11] px-3 py-1.5 text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] cursor-pointer"
      >
        {supported.map((code) => (
          <option key={code} value={code}>
            {code}
            {CURRENCY_NAMES[code] ? ` · ${CURRENCY_NAMES[code]}` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Small note shown when prices are converted: charges are always in NGN. */
export function ChargedInNairaNote({ amount, className = '' }: { amount?: number; className?: string }) {
  const { isBase, formatBase } = useCurrency();
  if (isBase) return null;
  return (
    <p className={`text-[11px] text-[#7E636C] dark:text-[#C2A4AE] ${className}`}>
      {typeof amount === 'number'
        ? `Approximate. You'll be charged ${formatBase(amount)} (NGN).`
        : 'Converted prices are approximate. Payments are charged in Nigerian Naira (NGN).'}
    </p>
  );
}
