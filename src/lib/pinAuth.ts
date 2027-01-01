let inMemoryPinToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;
let firebaseIdTokenGetter: (() => Promise<string | null>) | null = null;

export function setPinToken(token: string | null) {
  inMemoryPinToken = token;
}

export function getPinToken(): string | null {
  return inMemoryPinToken;
}

export function setOnPinUnauthorized(cb: (() => void) | null) {
  onUnauthorizedCallback = cb;
}

export function setFirebaseIdTokenGetter(getter: (() => Promise<string | null>) | null) {
  firebaseIdTokenGetter = getter;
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
  if (input.startsWith('/api/ai') && firebaseIdTokenGetter) {
    let fbToken: string | null = null;
    try {
      fbToken = await firebaseIdTokenGetter();
    } catch {
      // retry once below
    }
    if (!fbToken) {
      try {
        fbToken = await firebaseIdTokenGetter();
      } catch {
        // handled by server 401
      }
    }
    if (fbToken) {
      headers.set('X-Firebase-Id-Token', fbToken);
    }
  }
  const resp = await fetch(input, { ...init, headers });
  if (resp.status === 401 && inMemoryPinToken && !input.startsWith('/api/ai')) {
    inMemoryPinToken = null;
    onUnauthorizedCallback?.();
  } else if (resp.status === 401 && inMemoryPinToken && input.startsWith('/api/ai')) {
    // Only lock app if the PIN token itself was rejected, not a stale Firebase ID token
    const cloned = resp.clone();
    const data = (await cloned.json().catch(() => ({}))) as { error?: string };
    if (data.error?.toLowerCase().includes('app is locked')) {
      inMemoryPinToken = null;
      onUnauthorizedCallback?.();
    }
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
