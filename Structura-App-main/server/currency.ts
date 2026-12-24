import type { Request } from 'express';

/**
 * Location-based display currency.
 *
 * - Country comes from the hosting edge's IP geolocation header (Vercel sets
 *   `x-vercel-ip-country`; Cloudflare sets `cf-ipcountry`). Never from browser language.
 * - Rates come from open.er-api.com (free, no key), base NGN, cached for 12 hours.
 * - Prices are stored and charged in NGN. Other currencies are for display only.
 */

export const BASE_CURRENCY = 'NGN';

/** Currencies offered in the switcher (display only). */
export const SUPPORTED_CURRENCIES = [
  'NGN', 'USD', 'GBP', 'EUR', 'CAD', 'AUD', 'GHS', 'KES', 'ZAR', 'EGP', 'MAD', 'XOF', 'XAF',
  'UGX', 'TZS', 'RWF', 'ETB', 'INR', 'AED', 'SAR', 'QAR', 'CNY', 'JPY', 'SGD', 'BRL', 'MXN',
  'CHF', 'SEK', 'NOK', 'DKK', 'NZD', 'TRY', 'PKR', 'PHP', 'MYR', 'IDR',
] as const;

const EURO_COUNTRIES = [
  'AT', 'BE', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT',
  'NL', 'PT', 'SK', 'SI', 'ES',
];
const XOF_COUNTRIES = ['BJ', 'BF', 'CI', 'GW', 'ML', 'NE', 'SN', 'TG'];
const XAF_COUNTRIES = ['CM', 'CF', 'TD', 'CG', 'GQ', 'GA'];

const COUNTRY_CURRENCY: Record<string, string> = {
  NG: 'NGN', US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', GH: 'GHS', KE: 'KES', ZA: 'ZAR',
  EG: 'EGP', MA: 'MAD', UG: 'UGX', TZ: 'TZS', RW: 'RWF', ET: 'ETB', IN: 'INR', AE: 'AED',
  SA: 'SAR', QA: 'QAR', CN: 'CNY', JP: 'JPY', SG: 'SGD', BR: 'BRL', MX: 'MXN', CH: 'CHF',
  SE: 'SEK', NO: 'NOK', DK: 'DKK', NZ: 'NZD', TR: 'TRY', PK: 'PKR', PH: 'PHP', MY: 'MYR',
  ID: 'IDR', PR: 'USD', EC: 'USD', SV: 'USD', PA: 'USD', ZW: 'USD', LR: 'USD',
  ...Object.fromEntries(EURO_COUNTRIES.map((c) => [c, 'EUR'])),
  ...Object.fromEntries(XOF_COUNTRIES.map((c) => [c, 'XOF'])),
  ...Object.fromEntries(XAF_COUNTRIES.map((c) => [c, 'XAF'])),
};

export function countryFromRequest(req: Request): string | null {
  const raw = String(req.headers['x-vercel-ip-country'] || req.headers['cf-ipcountry'] || '')
    .trim()
    .toUpperCase();
  return /^[A-Z]{2}$/.test(raw) && raw !== 'XX' ? raw : null;
}

/** Currency for a country; unknown countries fall back to USD, unknown location to NGN. */
export function currencyForCountry(country: string | null): string {
  if (!country) return BASE_CURRENCY;
  return COUNTRY_CURRENCY[country] || 'USD';
}

export function isSupportedCurrency(code: unknown): code is string {
  return typeof code === 'string' && (SUPPORTED_CURRENCIES as readonly string[]).includes(code);
}

type RateCache = { rates: Record<string, number>; updatedAt: string; fetchedAt: number };
let cache: RateCache | null = null;
let inflight: Promise<RateCache | null> | null = null;
const TTL = 12 * 60 * 60_000;
const RETRY_AFTER_FAILURE = 10 * 60_000;
let lastFailureAt = 0;

async function fetchRates(): Promise<RateCache | null> {
  const res = await fetch('https://open.er-api.com/v6/latest/NGN', {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`rates HTTP ${res.status}`);
  const json = (await res.json()) as {
    result?: string;
    rates?: Record<string, number>;
    time_last_update_utc?: string;
  };
  if (json.result !== 'success' || !json.rates) throw new Error('rates payload invalid');
  const rates: Record<string, number> = { NGN: 1 };
  for (const code of SUPPORTED_CURRENCIES) {
    const r = json.rates[code];
    if (typeof r === 'number' && Number.isFinite(r) && r > 0) rates[code] = r;
  }
  return {
    rates,
    updatedAt: json.time_last_update_utc ? new Date(json.time_last_update_utc).toISOString() : new Date().toISOString(),
    fetchedAt: Date.now(),
  };
}

/** Rates per 1 NGN for supported currencies. Returns only NGN when the rate service is unreachable. */
export async function getRates(): Promise<{ rates: Record<string, number>; updatedAt: string | null; live: boolean }> {
  const fresh = cache && Date.now() - cache.fetchedAt < TTL;
  if (!fresh && Date.now() - lastFailureAt > RETRY_AFTER_FAILURE) {
    inflight ??= fetchRates()
      .then((r) => (cache = r))
      .catch((err) => {
        lastFailureAt = Date.now();
        console.error('[structura] exchange rates unavailable:', err instanceof Error ? err.message : err);
        return cache;
      })
      .finally(() => {
        inflight = null;
      });
    await inflight;
  }
  if (cache) return { rates: cache.rates, updatedAt: cache.updatedAt, live: true };
  return { rates: { NGN: 1 }, updatedAt: null, live: false };
}

/** Convert an amount in `currency` to NGN with the cached rates. Null when the rate is unknown. */
export async function toBaseAmount(amount: number, currency: string | undefined): Promise<number | null> {
  const code = (currency || 'NGN').toUpperCase();
  const n = Number.isFinite(amount) ? amount : 0;
  if (code === BASE_CURRENCY) return n;
  const { rates } = await getRates();
  const r = rates[code];
  return r ? n / r : null;
}
