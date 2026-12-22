import crypto from 'node:crypto';

// ---------------------------------------------------------------------------
// Nomba hosted checkout (https://developer.nomba.com)
// NOMBA_ENV=sandbox|live selects credentials and base URL.
// ---------------------------------------------------------------------------

export type NombaMode = 'sandbox' | 'live';

export function nombaMode(): NombaMode {
  return (process.env.NOMBA_ENV || '').trim().toLowerCase() === 'live' ? 'live' : 'sandbox';
}

function credentials() {
  const mode = nombaMode();
  const accountId = (process.env.NOMBA_ACCOUNT_ID || '').trim();
  const clientId = (
    mode === 'live' ? process.env.NOMBA_LIVE_CLIENT_ID : process.env.NOMBA_SANDBOX_CLIENT_ID
  )?.trim();
  const clientSecret = (
    mode === 'live' ? process.env.NOMBA_LIVE_PRIVATE_KEY : process.env.NOMBA_SANDBOX_PRIVATE_KEY
  )?.trim();
  const baseUrl = mode === 'live' ? 'https://api.nomba.com' : 'https://sandbox.nomba.com';
  return { mode, accountId, clientId, clientSecret, baseUrl };
}

export function isNombaConfigured(): boolean {
  const c = credentials();
  return Boolean(c.accountId && c.clientId && c.clientSecret);
}

let cachedToken: { token: string; expiresAt: number; mode: NombaMode } | null = null;

async function getToken(): Promise<string> {
  const c = credentials();
  if (!c.accountId || !c.clientId || !c.clientSecret) {
    throw new Error('Nomba is not configured.');
  }
  // Refresh 5 minutes before expiry.
  if (cachedToken && cachedToken.mode === c.mode && cachedToken.expiresAt - Date.now() > 5 * 60_000) {
    return cachedToken.token;
  }
  const res = await fetch(`${c.baseUrl}/v1/auth/token/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', accountId: c.accountId },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: c.clientId,
      client_secret: c.clientSecret,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    code?: string;
    description?: string;
    data?: { access_token?: string; expiresAt?: string };
  };
  if (json.code !== '00' || !json.data?.access_token) {
    throw new Error(`Nomba authentication failed: ${json.description || res.status}`);
  }
  const expiresAt = json.data.expiresAt ? Date.parse(json.data.expiresAt) : Date.now() + 25 * 60_000;
  cachedToken = { token: json.data.access_token, expiresAt, mode: c.mode };
  return cachedToken.token;
}

async function nombaFetch(path: string, init: RequestInit = {}) {
  const c = credentials();
  const token = await getToken();
  return fetch(`${c.baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      accountId: c.accountId,
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
}

export async function createCheckoutOrder(opts: {
  orderReference: string;
  amountNgn: number;
  customerEmail: string;
  callbackUrl: string;
  customerId?: string;
  metadata?: Record<string, string>;
}): Promise<{ checkoutLink: string; nombaOrderId: string }> {
  const res = await nombaFetch('/v1/checkout/order', {
    method: 'POST',
    body: JSON.stringify({
      order: {
        orderReference: opts.orderReference,
        customerEmail: opts.customerEmail,
        amount: opts.amountNgn.toFixed(2),
        currency: 'NGN',
        callbackUrl: opts.callbackUrl,
        ...(opts.customerId ? { customerId: opts.customerId } : {}),
        ...(opts.metadata ? { orderMetaData: opts.metadata } : {}),
      },
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    code?: string;
    description?: string;
    data?: { checkoutLink?: string; orderReference?: string };
  };
  if (json.code !== '00' || !json.data?.checkoutLink) {
    throw new Error(`Nomba checkout could not be created: ${json.description || res.status}`);
  }
  return { checkoutLink: json.data.checkoutLink, nombaOrderId: json.data.orderReference || '' };
}

export interface NombaVerification {
  paid: boolean;
  status: string;
  amountNgn: number | null;
  transactionId?: string;
}

/** Ask Nomba whether an order (our reference) has been paid. */
export async function verifyCheckoutOrder(orderReference: string): Promise<NombaVerification> {
  // Primary: checkout transaction lookup.
  const res = await nombaFetch(
    `/v1/checkout/transaction?idType=ORDER_REFERENCE&id=${encodeURIComponent(orderReference)}`
  );
  const json = (await res.json().catch(() => ({}))) as {
    data?: {
      success?: boolean;
      order?: { amount?: string | number } | null;
      transactionDetails?: { status?: string; transactionId?: string } | null;
    };
  };
  const status = String(json.data?.transactionDetails?.status || '').toUpperCase();
  if (json.data?.order || json.data?.transactionDetails) {
    return {
      paid: Boolean(json.data?.success) && status.includes('SUCCESS'),
      status: status || 'PENDING',
      amountNgn: json.data?.order?.amount != null ? Number(json.data.order.amount) : null,
      transactionId: json.data?.transactionDetails?.transactionId,
    };
  }

  // Fallback: account transaction lookup.
  const res2 = await nombaFetch(
    `/v1/transactions/accounts/single?orderReference=${encodeURIComponent(orderReference)}`
  );
  const json2 = (await res2.json().catch(() => ({}))) as {
    data?: { status?: string; amount?: string | number; id?: string } | null;
  };
  if (json2.data) {
    const s2 = String(json2.data.status || '').toUpperCase();
    return {
      paid: s2 === 'SUCCESS',
      status: s2 || 'PENDING',
      amountNgn: json2.data.amount != null ? Number(json2.data.amount) : null,
      transactionId: json2.data.id,
    };
  }
  return { paid: false, status: 'NOT_FOUND', amountNgn: null };
}

/**
 * Verify a Nomba webhook signature (HMAC-SHA256, base64).
 * Returns true when NOMBA_WEBHOOK_SECRET is unset (we always re-verify with the API anyway).
 */
export function verifyWebhookSignature(
  payload: Record<string, any>,
  headers: Record<string, string | string[] | undefined>
): boolean {
  const secret = (process.env.NOMBA_WEBHOOK_SECRET || '').trim();
  if (!secret) return true;
  const signature = String(headers['nomba-signature'] || headers['nomba-sig-value'] || '');
  const timestamp = String(headers['nomba-timestamp'] || '');
  if (!signature) return false;
  const d = payload?.data || {};
  const responseCode = d.transaction?.responseCode;
  const parts = [
    payload?.event_type,
    payload?.requestId,
    d.merchant?.userId,
    d.merchant?.walletId,
    d.transaction?.transactionId,
    d.transaction?.type,
    d.transaction?.time,
    responseCode == null || responseCode === 'null' ? '' : responseCode,
    timestamp,
  ].map((v) => (v == null ? '' : String(v)));
  const expected = crypto.createHmac('sha256', secret).update(parts.join(':')).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
