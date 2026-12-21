import type { Order, OrderItem, UpiAppReturnStatus } from '../defaultData';

export const UPI_VPA_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z0-9]{2,64}$/;

export type UpiAppTarget = 'chooser' | 'phonepe' | 'gpay' | 'paytm';

export interface AdultPendingCheckoutSession {
  sessionId: string;
  customerId: string;
  isCartMode: boolean;
  checkedOutCartIds: string[];
  items: OrderItem[];
  subtotal: number;
  originalSubtotal: number;
  discountSaved: number;
  deliveryFee: number;
  totalAmount: number;
  totalQuantity: number;
  productName: string;
  productImageUrl: string;
  colour: string;
  customerForm: {
    name: string;
    phone: string;
    address: string;
    note: string;
  };
  upiId: string;
  upiStoreName: string;
  transactionRef: string;
  launchedCount?: number;
  lastAppLabel?: string;
  lastLaunchedAt?: string;
  lastUri?: string;
  lastReturnStatus?: UpiAppReturnStatus;
  lastReturnMessage?: string;
  submittedOrder?: Order | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpiSessionState {
  orderId: string;
  orderNumber: string;
  customerId: string;
  amount: number;
  payeeUpiId: string;
  payeeName: string;
  transactionRef: string;
  upiUri?: string;
  step: 'payment' | 'launched' | 'waiting';
  appTarget?: UpiAppTarget;
  launchedAt?: string;
  lastOutcome?: UpiAppReturnStatus;
  lastMessage?: string;
  updatedAt: string;
}

export interface ParsedUpiReturn {
  status: UpiAppReturnStatus;
  message: string;
  txnId?: string;
  approvalRef?: string;
  responseCode?: string;
  txnRef?: string;
  appName?: string;
  raw?: string;
}

const ACTIVE_UPI_SESSION_KEY = 'playnix_active_upi_session_v1';
const PENDING_ADULT_CHECKOUT_SESSION_KEY = 'playnix_adult_checkout_session_v1';

export function isValidUpiVpa(upiId?: string | null): boolean {
  const clean = String(upiId || '').trim();
  return UPI_VPA_REGEX.test(clean);
}

export function createAdultCheckoutSessionId(): string {
  return `adlsess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function buildUpiTransactionRef(orderNumberOrSeed: string, orderId?: string): string {
  const base = String(orderNumberOrSeed || orderId || 'PLX')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  const suffix = Date.now().toString(36).slice(-4).toUpperCase();
  return `${base}${suffix}`.slice(0, 35) || `PLX${suffix}`;
}

export function buildUpiReturnUrl(
  target: string | { sessionId?: string; orderId?: string }
): string {
  if (typeof window === 'undefined') return '';
  try {
    const url = new URL(window.location.href);
    if (typeof target === 'string') {
      url.searchParams.set('upiOrderId', target);
    } else {
      if (target.sessionId) {
        url.searchParams.set('upiSession', target.sessionId);
      }
      if (target.orderId) {
        url.searchParams.set('upiOrderId', target.orderId);
      }
    }
    url.searchParams.set('upiReturn', '1');
    return url.toString();
  } catch {
    return '';
  }
}

export interface BuildUpiParamsInput {
  upiId: string;
  storeName: string;
  amount: number;
  transactionRef?: string;
  orderNumber: string;
  /**
   * Raw browser deep links to personal/non-merchant VPAs must NOT include an
   * unsigned `tr` (transaction reference) without `mc` and `sign`, because
   * Android UPI apps (PhonePe, Google Pay, Paytm, BHIM) frequently reject
   * unsigned merchant-style intents for security reasons.
   * Keep `transactionRef` saved internally on Playnix orders/sessions for manual
   * owner verification, and only pass `true` when paired with a signed merchant flow.
   */
  includeTransactionRef?: boolean;
}

function sanitizeUpiText(value: string, fallback: string, maxLen: number): string {
  const cleaned = String(value || '')
    .replace(/[^a-zA-Z0-9\s.\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .trim();
  return cleaned || fallback;
}

function normalizeUpiTransactionRef(value?: string): string {
  return (
    String(value || '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 35) || `PLX${Date.now().toString(36).toUpperCase()}`
  );
}

/**
 * Encodes a UPI query string per RFC 3986 / NPCI linking rules:
 * - Preserves literal `@` in `pa` (never `%40`)
 * - Encodes spaces as `%20` (never `+` from `URLSearchParams.toString()`)
 */
export function buildUpiQueryString(params: BuildUpiParamsInput): string {
  const search = buildStandardUpiParams(params);
  const parts: string[] = [];
  search.forEach((value, key) => {
    const encodedValue =
      key === 'pa'
        ? encodeURIComponent(value).replace(/%40/g, '@')
        : encodeURIComponent(value);
    parts.push(`${key}=${encodedValue}`);
  });
  return parts.join('&');
}

export function buildStandardUpiParams(params: BuildUpiParamsInput): URLSearchParams {
  const cleanUpi = String(params.upiId || '').trim();
  if (!isValidUpiVpa(cleanUpi)) {
    throw new Error('Store UPI ID is invalid or not configured.');
  }
  const cleanAmount = Number(params.amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error('Order amount must be greater than ₹0.');
  }

  const cleanStoreName = sanitizeUpiText(params.storeName, 'Playnix', 50);
  const cleanNoteSeed = sanitizeUpiText(params.orderNumber, 'Checkout', 40);
  const cleanNote = sanitizeUpiText(`Playnix Order ${cleanNoteSeed}`, 'Playnix Order', 60);

  const search = new URLSearchParams();
  search.set('pa', cleanUpi);
  search.set('pn', cleanStoreName);
  search.set('am', cleanAmount.toFixed(2));
  search.set('cu', 'INR');
  search.set('tn', cleanNote);
  if (params.includeTransactionRef && params.transactionRef) {
    search.set('tr', normalizeUpiTransactionRef(params.transactionRef));
  }
  return search;
}

export function isAndroidBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

export function buildUpiPaymentLink(
  params: BuildUpiParamsInput & {
    target?: UpiAppTarget;
    returnUrl?: string;
    includeFallbackUrl?: boolean;
  }
): {
  primaryUri: string;
  standardUri: string;
  intentUri: string;
  appLabel: string;
} {
  const query = buildUpiQueryString(params);
  const standardUri = `upi://pay?${query}`;
  const includeFallback = params.includeFallbackUrl === true && Boolean(params.returnUrl);
  const fallbackUrl = includeFallback && params.returnUrl ? encodeURIComponent(params.returnUrl) : '';
  const intentFallback = fallbackUrl ? `S.browser_fallback_url=${fallbackUrl};` : '';
  const intentUri = `intent://pay?${query}#Intent;scheme=upi;${intentFallback}end`;

  const target = params.target || 'chooser';
  const onAndroid = isAndroidBrowser();
  if (target === 'phonepe') {
    const uri = onAndroid
      ? `intent://pay?${query}#Intent;scheme=upi;package=com.phonepe.app;${intentFallback}end`
      : `phonepe://pay?${query}`;
    return { primaryUri: uri, standardUri, intentUri, appLabel: 'PhonePe' };
  }
  if (target === 'gpay') {
    const uri = onAndroid
      ? `intent://pay?${query}#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;${intentFallback}end`
      : `tez://upi/pay?${query}`;
    return { primaryUri: uri, standardUri, intentUri, appLabel: 'Google Pay' };
  }
  if (target === 'paytm') {
    const uri = onAndroid
      ? `intent://pay?${query}#Intent;scheme=upi;package=net.one97.paytm;${intentFallback}end`
      : `paytmmp://pay?${query}`;
    return { primaryUri: uri, standardUri, intentUri, appLabel: 'Paytm' };
  }

  return {
    primaryUri: standardUri,
    standardUri,
    intentUri,
    appLabel: 'UPI App',
  };
}

export function launchUpiDeepLink(uri: string) {
  if (typeof window === 'undefined' || !uri) return;
  try {
    const anchor = document.createElement('a');
    anchor.href = uri;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } catch {}
}

export function parseUpiReturnPayload(rawInput?: string | URLSearchParams | null): ParsedUpiReturn {
  let params = new URLSearchParams();
  let rawText = '';

  if (rawInput instanceof URLSearchParams) {
    params = rawInput;
    rawText = rawInput.toString();
  } else if (typeof rawInput === 'string' && rawInput.trim()) {
    rawText = rawInput.trim();
    const cleaned = rawText
      .replace(/^[^?#]*[?#]/, '')
      .replace(/^\?/, '')
      .replace(/^#/, '');
    params = new URLSearchParams(cleaned);
  } else if (typeof window !== 'undefined') {
    const searchParams = new URLSearchParams(window.location.search || '');
    const hashStr = String(window.location.hash || '').replace(/^#/, '');
    const hashQuery = hashStr.includes('?') ? hashStr.split('?')[1] : hashStr;
    const hashParams = new URLSearchParams(hashQuery);
    hashParams.forEach((v, k) => {
      if (!searchParams.has(k)) searchParams.set(k, v);
    });
    params = searchParams;
    rawText = [window.location.search, window.location.hash].filter(Boolean).join('');
  }

  const getAny = (keys: string[]): string => {
    for (const k of keys) {
      for (const [pk, pv] of params.entries()) {
        if (pk.toLowerCase() === k.toLowerCase() && pv.trim()) {
          return pv.trim();
        }
      }
    }
    return '';
  };

  const statusVal = getAny(['status', 'txnStatus', 'paymentStatus', 'upiStatus', 'result']);
  const responseCode = getAny(['responseCode', 'respCode', 'rc']);
  const txnId = getAny(['txnId', 'txnid', 'upiTxnId', 'transactionId']);
  const approvalRef = getAny(['ApprovalRefNo', 'approvalRefNo', 'rrn', 'upiRef']);
  const txnRef = getAny(['txnRef', 'tr', 'orderRef']);
  const appName = getAny(['appName', 'upiApp', 'provider']);

  const upper = statusVal.toUpperCase();
  const codeUpper = responseCode.toUpperCase();

  if (
    upper === 'SUCCESS' ||
    upper === 'COMPLETED' ||
    upper === 'TXN_SUCCESS' ||
    codeUpper === '00' ||
    codeUpper === '0'
  ) {
    return {
      status: 'SUCCESS',
      message:
        'You returned from your UPI app. If you completed the payment, expand "Other Information" below and tap "I\'ve Already Paid".',
      txnId: txnId || undefined,
      approvalRef: approvalRef || undefined,
      responseCode: responseCode || undefined,
      txnRef: txnRef || undefined,
      appName: appName || undefined,
      raw: rawText || undefined,
    };
  }

  if (
    upper === 'CANCEL' ||
    upper === 'CANCELLED' ||
    upper === 'USER_CANCELLED' ||
    upper === 'ABORTED' ||
    codeUpper === 'ZM' ||
    codeUpper === 'ZA'
  ) {
    return {
      status: 'CANCELLED',
      message:
        'Payment was cancelled or closed in the UPI app. No order has been created yet — tap Pay Now whenever you want to try again.',
      txnId: txnId || undefined,
      approvalRef: approvalRef || undefined,
      responseCode: responseCode || undefined,
      txnRef: txnRef || undefined,
      appName: appName || undefined,
      raw: rawText || undefined,
    };
  }

  if (
    upper === 'FAILURE' ||
    upper === 'FAILED' ||
    upper === 'DECLINED' ||
    upper === 'REJECTED' ||
    upper === 'ERROR' ||
    (codeUpper && codeUpper !== '00' && codeUpper !== '0' && codeUpper !== 'PENDING')
  ) {
    return {
      status: 'FAILURE',
      message:
        'UPI payment did not complete. No order has been created — please tap Pay Now to try again.',
      txnId: txnId || undefined,
      approvalRef: approvalRef || undefined,
      responseCode: responseCode || undefined,
      txnRef: txnRef || undefined,
      appName: appName || undefined,
      raw: rawText || undefined,
    };
  }

  return {
    status: 'INCONCLUSIVE',
    message:
      'Returned to Playnix. If your payment did not go through, tap Pay Now to retry. If you already completed the payment, expand Other Information below and tap "I\'ve Already Paid".',
    txnId: txnId || undefined,
    approvalRef: approvalRef || undefined,
    responseCode: responseCode || undefined,
    txnRef: txnRef || undefined,
    appName: appName || undefined,
    raw: rawText || undefined,
  };
}

export function stripUpiReturnQueryParamsFromUrl() {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const keysToStrip = [
      'status',
      'Status',
      'txnStatus',
      'paymentStatus',
      'responseCode',
      'txnId',
      'ApprovalRefNo',
      'txnRef',
      'tr',
      'upiReturn',
    ];
    let changed = false;
    keysToStrip.forEach((k) => {
      if (url.searchParams.has(k)) {
        url.searchParams.delete(k);
        changed = true;
      }
    });
    if (changed) {
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  } catch {}
}

export function savePendingAdultCheckoutSession(session: AdultPendingCheckoutSession) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PENDING_ADULT_CHECKOUT_SESSION_KEY, JSON.stringify(session));
  } catch {}
}

export function getPendingAdultCheckoutSession(): AdultPendingCheckoutSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PENDING_ADULT_CHECKOUT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.sessionId !== 'string' || !parsed.sessionId.trim()) {
      return null;
    }
    return parsed as AdultPendingCheckoutSession;
  } catch {
    return null;
  }
}

export function clearPendingAdultCheckoutSession(onlyIfSessionId?: string) {
  if (typeof window === 'undefined') return;
  try {
    if (onlyIfSessionId) {
      const current = getPendingAdultCheckoutSession();
      if (current && current.sessionId !== onlyIfSessionId) return;
    }
    localStorage.removeItem(PENDING_ADULT_CHECKOUT_SESSION_KEY);
    const url = new URL(window.location.href);
    if (url.searchParams.has('upiSession') || url.searchParams.has('upiReturn')) {
      url.searchParams.delete('upiSession');
      url.searchParams.delete('upiReturn');
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  } catch {}
}

export function saveActiveUpiSession(session: UpiSessionState) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_UPI_SESSION_KEY, JSON.stringify(session));
  } catch {}
}

export function getActiveUpiSession(): UpiSessionState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ACTIVE_UPI_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.orderId !== 'string' || !parsed.orderId.trim()) {
      return null;
    }
    return parsed as UpiSessionState;
  } catch {
    return null;
  }
}

export function clearActiveUpiSession(onlyIfOrderId?: string) {
  if (typeof window === 'undefined') return;
  try {
    if (onlyIfOrderId) {
      const current = getActiveUpiSession();
      if (current && current.orderId !== onlyIfOrderId) return;
    }
    localStorage.removeItem(ACTIVE_UPI_SESSION_KEY);
    const url = new URL(window.location.href);
    if (url.searchParams.has('upiOrderId')) {
      url.searchParams.delete('upiOrderId');
      url.searchParams.delete('upiReturn');
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  } catch {}
}
