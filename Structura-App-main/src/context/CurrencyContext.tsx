import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { formatNaira } from '../lib/format';
import { useAuth } from './AuthContext';

/**
 * Display currency for every amount in the site and the dashboards.
 * Stored amounts keep their own currency (NGN unless a record says otherwise) and are
 * converted for display with daily exchange rates. Subscriptions are charged in NGN.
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
  /** Convert an amount between currencies (defaults: from NGN to the display currency). */
  convert: (amount: number, from?: string, to?: string) => number;
  /** Format any stored amount in the display currency. `from` is the amount's own currency. */
  formatMoney: (amount: number, from?: string, opts?: { compact?: boolean }) => string;
  /** Format an amount in a fixed currency, no conversion (e.g. an invoice document). */
  formatIn: (amount: number, code: string, opts?: { compact?: boolean }) => string;
  /** Whether a currency can be converted with the current rates. */
  canConvert: (code: string) => boolean;
}

/** Locale-aware currency formatting with an optional short "1.2M" form. */
export function formatCurrencyAmount(amount: number, code: string, compact = false): string {
  const value = Number.isFinite(amount) ? amount : 0;
  if (code === 'NGN' && !compact) return formatNaira(value);
  const abs = Math.abs(value);
  const decimals = compact ? (abs >= 1000 ? 1 : abs !== 0 && abs < 100 ? 2 : 0) : value !== 0 && abs < 100 ? 2 : 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
      notation: compact && abs >= 1000 ? 'compact' : 'standard',
      minimumFractionDigits: compact ? 0 : decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return `${code} ${value.toFixed(decimals)}`;
  }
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
    const canConvert = (code: string) => Boolean(rates[(code || 'NGN').toUpperCase()]);
    const convert = (amount: number, from = 'NGN', to = currency) => {
      const n = Number.isFinite(amount) ? amount : 0;
      const f = (from || 'NGN').toUpperCase();
      if (f === to) return n;
      const rf = rates[f];
      const rt = rates[to];
      if (!rf || !rt) return n;
      return (n / rf) * rt;
    };
    const formatMoney = (amount: number, from = 'NGN', opts?: { compact?: boolean }) => {
      const f = (from || 'NGN').toUpperCase();
      // Unknown source currency: show it as-is rather than guess.
      if (!canConvert(f)) return formatCurrencyAmount(amount, f, opts?.compact);
      return formatCurrencyAmount(convert(amount, f, currency), currency, opts?.compact);
    };
    const formatIn = (amount: number, code: string, opts?: { compact?: boolean }) =>
      formatCurrencyAmount(amount, (code || 'NGN').toUpperCase(), opts?.compact);
    const formatPrice = (ngn: number) => formatMoney(ngn, 'NGN');
    return {
      convert,
      formatMoney,
      formatIn,
      canConvert,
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
  // Outside the provider (e.g. tests): plain NGN.
  return {
    currency: 'NGN',
    isBase: true,
    supported: ['NGN'],
    loading: false,
    country: null,
    setCurrency: () => {},
    formatPrice: formatNaira,
    formatBase: formatNaira,
    convert: (n: number) => n,
    formatMoney: (n: number, from = 'NGN', opts?: { compact?: boolean }) => formatCurrencyAmount(n, from, opts?.compact),
    formatIn: (n: number, code: string, opts?: { compact?: boolean }) => formatCurrencyAmount(n, code, opts?.compact),
    canConvert: (code: string) => code === 'NGN',
  };
}

const CURRENCY_NAMES: Record<string, string> = {
  NGN: 'Nigerian Naira', USD: 'US Dollar', GBP: 'British Pound', EUR: 'Euro', CAD: 'Canadian Dollar',
  AUD: 'Australian Dollar', GHS: 'Ghana Cedi', KES: 'Kenyan Shilling', ZAR: 'South African Rand',
};

/** Currency picker used on pricing, billing, checkout and the dashboard header. */
export function CurrencySwitcher({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const { currency, supported, setCurrency } = useCurrency();
  if (supported.length <= 1) return null;
  return (
    <label className={`inline-flex items-center gap-1.5 text-xs font-semibold text-[#70555E] dark:text-[#C2A4AE] ${className}`}>
      <span className={compact ? 'sr-only' : ''}>Currency</span>
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value)}
        aria-label="Display currency"
        className="rounded-full border border-[#E4E4EA] dark:border-[#4B2031] bg-white dark:bg-[#1C0A11] px-3 py-1.5 text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] cursor-pointer"
      >
        {supported.map((code) => (
          <option key={code} value={code}>
            {code}
            {!compact && CURRENCY_NAMES[code] ? ` · ${CURRENCY_NAMES[code]}` : ''}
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
        ? `Approximate. Your card is charged ${formatBase(amount)} (NGN) and your bank converts it.`
        : 'Converted prices are approximate. Payments are processed in NGN and your bank converts them.'}
    </p>
  );
}
