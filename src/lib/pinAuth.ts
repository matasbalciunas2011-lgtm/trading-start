let inMemoryPinToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setPinToken(token: string | null) {
  inMemoryPinToken = token;
}

export function getPinToken(): string | null {
  return inMemoryPinToken;
}

export function setOnPinUnauthorized(cb: (() => void) | null) {
  onUnauthorizedCallback = cb;
}

export function withPinTokenQuery(url: string): string {
  if (!inMemoryPinToken) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}pinToken=${encodeURIComponent(inMemoryPinToken)}`;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (inMemoryPinToken) {
    headers.set('Authorization', `Bearer ${inMemoryPinToken}`);
  }
  const resp = await fetch(input, { ...init, headers });
  if (resp.status === 401 && inMemoryPinToken) {
    inMemoryPinToken = null;
    onUnauthorizedCallback?.();
  }
  return resp;
}

export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
