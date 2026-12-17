let inMemoryAccessToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAccessToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  feature?: string;
  requiredPlan?: string;

  constructor(
    message: string,
    status: number,
    meta?: { code?: string; feature?: string; requiredPlan?: string }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = meta?.code;
    this.feature = meta?.feature;
    this.requiredPlan = meta?.requiredPlan;
  }
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  workspaceId?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (inMemoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (workspaceId) {
    headers.set('X-Workspace-Id', workspaceId);
  }
  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }
  if (!response.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${response.status})`,
      response.status,
      {
        code: typeof data.code === 'string' ? data.code : undefined,
        feature: typeof data.feature === 'string' ? data.feature : undefined,
        requiredPlan: typeof data.requiredPlan === 'string' ? data.requiredPlan : undefined,
      }
    );
  }
  return data as T;
}

export async function downloadAuthenticatedCsv(
  url: string,
  filename: string,
  workspaceId?: string
): Promise<void> {
  const headers = new Headers();
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }
  if (workspaceId) {
    headers.set('X-Workspace-Id', workspaceId);
  }
  const response = await fetch(url, {
    headers,
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error(`Export failed (${response.status})`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(objectUrl);
}

