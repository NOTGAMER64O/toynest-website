// Transient in-memory owner session helper.
// Security guarantees:
// - Auth tokens NEVER touch localStorage or sessionStorage (kept strictly in JS memory alongside HTTP-only browser session cookies).
// - Only a non-secret boolean visit flag ('1') lives in sessionStorage so closing the website/tab requires a fresh password login next visit even on mobile browsers that suspend processes.

let ownerMemorySessionToken: string | null = null;
let sessionExpiredCallback: (() => void) | null = null;
const OWNER_TAB_VISIT_FLAG_KEY = 'playnix_owner_tab_visit';

export function setOwnerMemoryToken(token: string | null | undefined): void {
  const clean = typeof token === 'string' ? token.trim() : '';
  ownerMemorySessionToken = clean.length > 0 ? clean : null;
}

export function getOwnerMemoryToken(): string | null {
  return ownerMemorySessionToken;
}

export function setOwnerSessionExpiredCallback(cb: (() => void) | null): void {
  sessionExpiredCallback = cb;
}

export function isOwnerProtectedApiUrl(url: string): boolean {
  return (
    url.startsWith('/api/owner/') ||
    url.startsWith('/api/rescue-deals') ||
    url.startsWith('/api/orders/pending-summary') ||
    url.startsWith('/api/orders/inspect')
  );
}

export function notifyOwnerSessionUnauthorized(url: string): void {
  const shouldHandle =
    (url.startsWith('/api/owner/') ||
      url.startsWith('/api/rescue-deals/all') ||
      url.startsWith('/api/orders/pending-summary')) &&
    !url.startsWith('/api/owner/login') &&
    !url.startsWith('/api/owner/logout') &&
    !url.startsWith('/api/owner/auth/status') &&
    !url.startsWith('/api/owner/auth/setup');

  if (shouldHandle) {
    setOwnerMemoryToken(null);
    clearOwnerTabVisit();
    sessionExpiredCallback?.();
  }
}

export function getOwnerAuthHeaders(
  urlOrExtra?: string | Record<string, string>,
  extraHeaders?: Record<string, string>
): Record<string, string> {
  const url = typeof urlOrExtra === 'string' ? urlOrExtra : '/api/owner/';
  const baseHeaders: Record<string, string> =
    typeof urlOrExtra === 'object' && urlOrExtra !== null
      ? { ...urlOrExtra }
      : extraHeaders
      ? { ...extraHeaders }
      : {};

  if (!isOwnerProtectedApiUrl(url)) {
    return baseHeaders;
  }

  const headers: Record<string, string> = {
    ...baseHeaders,
    'X-Requested-With': 'PlaynixOwnerPortal',
  };

  if (ownerMemorySessionToken) {
    headers['Authorization'] = `Bearer ${ownerMemorySessionToken}`;
  }

  return headers;
}

export function hasActiveOwnerTabVisit(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(OWNER_TAB_VISIT_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOwnerTabVisitActive(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(OWNER_TAB_VISIT_FLAG_KEY, '1');
  } catch {}
}

export function clearOwnerTabVisit(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(OWNER_TAB_VISIT_FLAG_KEY);
  } catch {}
}
