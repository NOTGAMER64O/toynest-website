import type express from 'express';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface StoreOpeningHoursConfig {
  enabled: boolean;
  openTimeIST: string;
  closeTimeIST: string;
  autoEnforce: boolean;
  closedMessage?: string;
  updatedAt?: string;
}

export interface StoreOrderingStatus {
  acceptingOrders: boolean;
  manualOrderingEnabled: boolean;
  pausedUntil?: string | null;
  reason?: string;
  storeHoursActive: boolean;
  openTimeIST?: string;
  closeTimeIST?: string;
  nextOpenText?: string;
}

export interface AiScheduledTask {
  id: string;
  title: string;
  description?: string;
  actionType:
    | 'set_ordering_enabled'
    | 'set_store_hours'
    | 'set_product_availability'
    | 'set_section_published'
    | 'update_product_price'
    | 'update_order_status';
  actionPayload: Record<string, any>;
  scheduleType: 'once' | 'daily_at' | 'daily_window';
  runAt?: string;
  timeOfDayIST?: string;
  windowStartIST?: string;
  windowEndIST?: string;
  recurrence: 'none' | 'daily';
  status: 'pending' | 'paused' | 'running' | 'completed' | 'failed' | 'cancelled';
  targetType?: 'store' | 'product' | 'order' | 'section';
  targetId?: string;
  targetLabel?: string;
  lastRunAt?: string;
  lastExecutedDateIST?: string;
  nextRunAt?: string;
  runCount?: number;
  lastResult?: string;
  lastError?: string;
  createdFromCommand?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiAutomationLog {
  id: string;
  commandText?: string;
  intent: string;
  actionType?: string;
  actor: 'Owner' | 'Playnix AI' | 'Scheduler';
  status:
    | 'info'
    | 'pending_confirmation'
    | 'executed'
    | 'cancelled'
    | 'rejected'
    | 'failed'
    | 'clarification_needed';
  summary: string;
  targetType?: string;
  targetId?: string;
  beforeSummary?: string;
  afterSummary?: string;
  proposalId?: string;
  taskId?: string;
  at: string;
}

interface PendingProposalRecord {
  proposalId: string;
  commandText: string;
  intent: string;
  actionType: string;
  title: string;
  summary: string;
  riskLevel: 'normal' | 'high';
  warning?: string;
  targetType?: 'order' | 'product' | 'store' | 'task' | 'section';
  targetId?: string;
  targetLabel?: string;
  beforeSummary?: string;
  afterSummary?: string;
  changes: Array<{ label: string; from?: string; to: string }>;
  payload: Record<string, any>;
  createdAt: number;
  expiresAt: number;
  consumed: boolean;
  status: 'pending' | 'confirmed' | 'cancelled' | 'expired';
}

interface ConversationContextState {
  lastReferencedOrderId?: string;
  lastReferencedProductId?: string;
  lastReferencedTaskId?: string;
  updatedAt: number;
}

export interface AutomationHostDeps {
  loadDB: () => any;
  saveDB: (db: any) => void;
  requireOwnerAuth: (req: express.Request, res: express.Response) => boolean;
  getGeminiClient: () => GoogleGenAI | null;
  runGeminiWithRetryAndFallback: (
    ai: GoogleGenAI,
    buildRequest: (modelName: string, timeoutMs: number) => any,
    maxRetries?: number,
    options?: any
  ) => Promise<{ response: any; modelUsed: string; attempts: any[] }>;
  PLAYNIX_GEMINI_MODEL: string;
  PLAYNIX_GEMINI_FALLBACK_MODEL: string;
  getFirebaseConfigForServer: () => {
    projectId: string;
    firestoreDatabaseId: string;
    apiKey: string;
    appId: string;
  };
  invalidateAuthoritativeStoreCache: () => void;
  queryFirestoreCollectionViaRest: (
    collectionId: string,
    fieldPaths?: string[]
  ) => Promise<{ ok: boolean; docs: Array<{ id: string; data: Record<string, any> }> }>;
  defaultProducts: any[];
  generateProductSlugForCreate: (name: string, existing: any[], productId: string) => string;
  computeQueuePositions: (orders: any[], allOrders?: any[]) => any[];
}

const ALLOWED_ORDER_STATUSES = [
  'New',
  'Payment Pending',
  'Payment Verification Pending',
  'Payment Confirmed',
  'Preparing Your Order',
  'Payment Rejected',
  'On Hold (AI Review)',
  'Awaiting Clarification',
  'Clarification Submitted',
  'Confirmed',
  'Preparing',
  'Dispatched',
  'Ready for pickup',
  'Delivered',
  'Collected',
  'Completed',
  'Cancelled',
];

const PROPOSAL_TTL_MS = 15 * 60 * 1000;
const pendingProposals = new Map<string, PendingProposalRecord>();
const conversationContexts = new Map<string, ConversationContextState>();

let schedulerRunningPromise: Promise<void> | null = null;
let lastSchedulerCheckAt = 0;
let cachedStoreConfig: { data: Record<string, any>; fetchedAt: number } | null = null;

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function invalidateAutomationSettingsCache() {
  cachedStoreConfig = null;
}

// ============================================================================
// ASIA/KOLKATA (IST) TIMEZONE HELPERS
// ============================================================================

export function getISTNowParts(nowMs: number = Date.now()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  hhmm: string;
  dateKey: string;
  minutesOfDay: number;
} {
  const d = new Date(nowMs);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const year = Number(parts.find((p) => p.type === 'year')?.value || '2026');
  const month = Number(parts.find((p) => p.type === 'month')?.value || '01');
  const day = Number(parts.find((p) => p.type === 'day')?.value || '01');
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || '0') % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || '0');
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    hhmm: `${hh}:${mm}`,
    dateKey,
    minutesOfDay: hour * 60 + minute,
  };
}

function getISTDateKeyForIso(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : new Date(isoOrMs).getTime();
  if (!Number.isFinite(ms)) return '';
  return getISTNowParts(ms).dateKey;
}

function addDaysIST(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = Date.UTC(y, (m || 1) - 1, (d || 1) + days, 12, 0, 0);
  const dt = new Date(utc);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function istDateTimeToIso(dateKey: string, hhmm: string): string {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : getISTNowParts().dateKey;
  const cleanTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm) ? hhmm : '09:00';
  return new Date(`${cleanDate}T${cleanTime}:00+05:30`).toISOString();
}

function formatISTReadable(isoOrMs: string | number): string {
  const d = new Date(isoOrMs);
  if (isNaN(d.getTime())) return String(isoOrMs);
  return (
    d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}

function formatHHMM12h(hhmm?: string): string {
  const m = String(hhmm || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return String(hhmm || '');
  const h24 = Number(m[1]);
  const min = Number(m[2]);
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return min === 0 ? `${h12}:00 ${suffix}` : `${h12}:${String(min).padStart(2, '0')} ${suffix}`;
}

function parseHHMMToMinutes(hhmm?: string): number | null {
  const m = String(hhmm || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function parseTimeOfDayIST(raw: string): string | null {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (/\bmidnight\b/.test(s)) return '00:00';
  if (/\bnoon\b/.test(s)) return '12:00';

  const amPmMatch = s.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm|a\.m\.|p\.m\.)\b/);
  if (amPmMatch) {
    let hr = Number(amPmMatch[1]);
    const min = Number(amPmMatch[2] || '0');
    const isPm = amPmMatch[3].startsWith('p');
    if (isPm && hr < 12) hr += 12;
    if (!isPm && hr === 12) hr = 0;
    return `${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  const h24Match = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (h24Match) {
    return `${String(Number(h24Match[1])).padStart(2, '0')}:${h24Match[2]}`;
  }

  return null;
}

function parseDurationMinutes(raw: string): number | null {
  const lower = String(raw || '').trim().toLowerCase();
  const wordNumMap: Record<string, number> = {
    a: 1,
    an: 1,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    twelve: 12,
    half: 0.5,
  };

  const hourMatch = lower.match(/\b(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve|half)\s*(?:hours?|hrs?|h)\b/);
  if (hourMatch) {
    const qty = Number(hourMatch[1]) || wordNumMap[hourMatch[1]] || 0;
    if (qty > 0 && qty <= 168) return Math.round(qty * 60);
  }

  const minMatch = lower.match(/\b(\d+|ten|fifteen|twenty|thirty|forty|forty-five|fifty)\s*(?:minutes?|mins?|m)\b/);
  if (minMatch) {
    const extraWords: Record<string, number> = {
      ten: 10,
      fifteen: 15,
      twenty: 20,
      thirty: 30,
      forty: 40,
      'forty-five': 45,
      fifty: 50,
    };
    const qty = Number(minMatch[1]) || extraWords[minMatch[1]] || 0;
    if (qty > 0 && qty <= 1440) return qty;
  }
  return null;
}

function resolveNaturalDateIST(raw: string, nowMs: number = Date.now()): string | null {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  const nowParts = getISTNowParts(nowMs);
  if (/\btoday\b|\btonight\b/.test(s)) return nowParts.dateKey;
  if (/\bday\s+after\s+tomorrow\b/.test(s)) return addDaysIST(nowParts.dateKey, 2);
  if (/\btomorrow\b/.test(s)) return addDaysIST(nowParts.dateKey, 1);
  if (/\byesterday\b/.test(s)) return addDaysIST(nowParts.dateKey, -1);

  const isoMatch = s.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (isoMatch) return isoMatch[0];

  const dmySlash = s.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (dmySlash) {
    const dd = Number(dmySlash[1]);
    const mm = Number(dmySlash[2]);
    const yyyy = Number(dmySlash[3]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }

  const weekdayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  for (let i = 0; i < weekdayNames.length; i++) {
    if (s.includes(weekdayNames[i])) {
      const todayDow = new Date(`${nowParts.dateKey}T12:00:00+05:30`).getUTCDay();
      let delta = (i - todayDow + 7) % 7;
      if (delta === 0) delta = 7;
      return addDaysIST(nowParts.dateKey, delta);
    }
  }

  const monthNames: Record<string, number> = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
    apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
    aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
    nov: 11, november: 11, dec: 12, december: 12,
  };
  const m1 = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})(?:\s+(20\d{2}))?\b/);
  const m2 = s.match(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(20\d{2}))?\b/);
  const matchedDay = m1 ? Number(m1[1]) : m2 ? Number(m2[2]) : NaN;
  const matchedMonth = m1 ? monthNames[m1[2]] : m2 ? monthNames[m2[1]] : undefined;
  const matchedYear = m1?.[3] ? Number(m1[3]) : m2?.[3] ? Number(m2[3]) : nowParts.year;
  if (matchedMonth && Number.isFinite(matchedDay) && matchedDay >= 1 && matchedDay <= 31) {
    return `${matchedYear}-${String(matchedMonth).padStart(2, '0')}-${String(matchedDay).padStart(2, '0')}`;
  }

  return null;
}

function computeNextRunAtForDailyTime(hhmm: string, nowMs: number = Date.now()): string {
  const parts = getISTNowParts(nowMs);
  const targetMins = parseHHMMToMinutes(hhmm);
  if (targetMins === null) return new Date(nowMs + 3600_000).toISOString();
  const dateKey = parts.minutesOfDay < targetMins ? parts.dateKey : addDaysIST(parts.dateKey, 1);
  return istDateTimeToIso(dateKey, hhmm);
}

// ============================================================================
// FIRESTORE REST SERIALIZATION & WRITE HELPERS
// ============================================================================

function toFirestoreRestValue(val: any): any {
  if (val === undefined) return undefined;
  if (val === null) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    const values = val.map((item) => toFirestoreRestValue(item)).filter((v) => v !== undefined);
    return { arrayValue: { values } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      const encoded = toFirestoreRestValue(v);
      if (encoded !== undefined) {
        fields[k] = encoded;
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreRestFields(obj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const encoded = toFirestoreRestValue(v);
    if (encoded !== undefined) {
      fields[k] = encoded;
    }
  }
  return fields;
}

function parseFirestoreRestValueLocal(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map((x: any) => parseFirestoreRestValueLocal(x));
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      const p = parseFirestoreRestValueLocal(v);
      if (p !== undefined) out[k] = p;
    }
    return out;
  }
  return undefined;
}

async function getFirestoreDocViaRest(
  deps: AutomationHostDeps,
  collectionId: string,
  docId: string
): Promise<Record<string, any> | null> {
  try {
    const cfg = deps.getFirebaseConfigForServer();
    if (!cfg.projectId || !cfg.firestoreDatabaseId) return null;
    const params = new URLSearchParams();
    if (cfg.apiKey) params.set('key', cfg.apiKey);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${encodeURIComponent(
      collectionId
    )}/${encodeURIComponent(docId)}${params.toString() ? `?${params.toString()}` : ''}`;

    const headers: Record<string, string> = {};
    if (cfg.appId) headers['x-firebase-gmpid'] = cfg.appId;

    const resp = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(5000) });
    if (!resp.ok) return null;
    const json: any = await resp.json();
    const fields = json?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      const p = parseFirestoreRestValueLocal(v);
      if (p !== undefined) out[k] = p;
    }
    return out;
  } catch {
    return null;
  }
}

async function patchFirestoreDocViaRest(
  deps: AutomationHostDeps,
  collectionId: string,
  docId: string,
  data: Record<string, any>,
  updateMaskFields?: string[]
): Promise<{ ok: boolean; error?: string }> {
  try {
    const cfg = deps.getFirebaseConfigForServer();
    if (!cfg.projectId || !cfg.firestoreDatabaseId) {
      return { ok: true };
    }
    const params = new URLSearchParams();
    if (cfg.apiKey) params.set('key', cfg.apiKey);
    if (Array.isArray(updateMaskFields) && updateMaskFields.length > 0) {
      for (const fp of updateMaskFields) {
        params.append('updateMask.fieldPaths', fp);
      }
    }
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${encodeURIComponent(
      collectionId
    )}/${encodeURIComponent(docId)}?${params.toString()}`;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (cfg.appId) headers['x-firebase-gmpid'] = cfg.appId;

    const resp = await fetch(url, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ fields: toFirestoreRestFields(data) }),
      signal: AbortSignal.timeout(6000),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, error: `Firestore write ${resp.status}: ${errText.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Firestore write failed' };
  }
}

async function deleteFirestoreDocViaRest(
  deps: AutomationHostDeps,
  collectionId: string,
  docId: string
): Promise<boolean> {
  try {
    const cfg = deps.getFirebaseConfigForServer();
    if (!cfg.projectId || !cfg.firestoreDatabaseId) return false;
    const params = new URLSearchParams();
    if (cfg.apiKey) params.set('key', cfg.apiKey);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${encodeURIComponent(
      collectionId
    )}/${encodeURIComponent(docId)}${params.toString() ? `?${params.toString()}` : ''}`;

    const headers: Record<string, string> = {};
    if (cfg.appId) headers['x-firebase-gmpid'] = cfg.appId;

    const resp = await fetch(url, { method: 'DELETE', headers, signal: AbortSignal.timeout(5000) });
    return resp.ok;
  } catch {
    return false;
  }
}

// ============================================================================
// LIVE DATA LOADERS (FIRESTORE + LOCAL DB HYBRID)
// ============================================================================

async function loadLiveSettingsConfig(
  deps: AutomationHostDeps,
  forceRefresh = false
): Promise<Record<string, any>> {
  const now = Date.now();
  if (!forceRefresh && cachedStoreConfig && now - cachedStoreConfig.fetchedAt < 2500) {
    return cachedStoreConfig.data;
  }
  const db = deps.loadDB();
  const cloudDoc = await getFirestoreDocViaRest(deps, 'settings', 'store_config');
  const merged = {
    adultPublished: db.shopModes?.adultPublished !== false,
    childPublished: db.shopModes?.childPublished !== false,
    orderingEnabled: db.orderingSettings?.orderingEnabled !== false,
    orderingPausedUntil: db.orderingSettings?.orderingPausedUntil || null,
    orderingDisabledReason: db.orderingSettings?.orderingDisabledReason || '',
    storeOpeningHours: db.orderingSettings?.storeOpeningHours || null,
    ...(cloudDoc || {}),
  };
  cachedStoreConfig = { data: merged, fetchedAt: now };
  return merged;
}

async function saveStoreConfigUpdates(
  deps: AutomationHostDeps,
  updates: Record<string, any>
): Promise<{ ok: boolean; settings: Record<string, any>; error?: string }> {
  const db = deps.loadDB();
  const prevSettings = await loadLiveSettingsConfig(deps, true);
  const nextSettings = { ...prevSettings, ...updates };

  db.orderingSettings = {
    orderingEnabled: nextSettings.orderingEnabled !== false,
    orderingPausedUntil: nextSettings.orderingPausedUntil || null,
    orderingDisabledReason: nextSettings.orderingDisabledReason || '',
    storeOpeningHours: nextSettings.storeOpeningHours || null,
    orderingUpdatedAt: nextSettings.orderingUpdatedAt || new Date().toISOString(),
  };
  if (updates.adultPublished !== undefined || updates.childPublished !== undefined) {
    db.shopModes = {
      adultPublished: nextSettings.adultPublished !== false,
      childPublished: nextSettings.childPublished !== false,
    };
  }
  deps.saveDB(db);
  cachedStoreConfig = { data: nextSettings, fetchedAt: Date.now() };
  deps.invalidateAuthoritativeStoreCache();

  const updateMask = Object.keys(updates);
  const restRes = await patchFirestoreDocViaRest(
    deps,
    'settings',
    'store_config',
    updates,
    updateMask
  );

  return {
    ok: restRes.ok,
    settings: nextSettings,
    ...(restRes.error ? { error: restRes.error } : {}),
  };
}

async function loadLiveProducts(deps: AutomationHostDeps): Promise<any[]> {
  const db = deps.loadDB();
  const cloudRes = await deps.queryFirestoreCollectionViaRest('products');
  const map = new Map<string, any>();
  const deletedIds = new Set<string>();

  for (const def of deps.defaultProducts) {
    if (def?.id) map.set(def.id, { ...def });
  }
  if (Array.isArray(db.products)) {
    for (const p of db.products) {
      if (p?.id) map.set(p.id, { ...p });
    }
  }
  if (cloudRes.ok) {
    for (const row of cloudRes.docs) {
      const id = String(row.data?.id || row.id);
      if (row.data?.deleted === true) {
        deletedIds.add(id);
        map.delete(id);
      } else if (row.data && (row.data.name || row.data.id)) {
        if (!deletedIds.has(id)) {
          const existing = map.get(id);
          const imageUrls =
            Array.isArray(row.data.imageUrls) && row.data.imageUrls.length > 0
              ? row.data.imageUrls
              : existing?.imageUrls || [row.data.imageUrl || existing?.imageUrl || '/toys/toy-40ba4ba9-1.jpg'];
          map.set(id, {
            ...(existing || {}),
            ...row.data,
            id,
            imageUrls,
            imageUrl: row.data.imageUrl || imageUrls[0] || '/toys/toy-40ba4ba9-1.jpg',
            available: row.data.available === false ? false : true,
          });
        }
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

async function loadLiveOrders(deps: AutomationHostDeps): Promise<any[]> {
  const db = deps.loadDB();
  const cloudRes = await deps.queryFirestoreCollectionViaRest('orders');
  const map = new Map<string, any>();

  if (Array.isArray(db.orders)) {
    for (const o of db.orders) {
      if (o?.id) map.set(o.id, { ...o });
    }
  }
  if (cloudRes.ok) {
    for (const row of cloudRes.docs) {
      const id = String(row.data?.id || row.id);
      const existing = map.get(id);
      if (!existing) {
        map.set(id, { ...row.data, id });
      } else {
        const cloudTime = new Date(row.data.updatedAt || row.data.createdAt || 0).getTime();
        const localTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        map.set(id, cloudTime >= localTime ? { ...existing, ...row.data, id } : { ...row.data, ...existing, id });
      }
    }
  }

  const list = Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
  return deps.computeQueuePositions(list, list);
}

async function loadScheduledTasks(deps: AutomationHostDeps): Promise<AiScheduledTask[]> {
  const db = deps.loadDB();
  const cloudRes = await deps.queryFirestoreCollectionViaRest('aiScheduledTasks');
  const map = new Map<string, AiScheduledTask>();

  if (Array.isArray(db.aiScheduledTasks)) {
    for (const t of db.aiScheduledTasks) {
      if (t?.id) map.set(t.id, t);
    }
  }
  if (cloudRes.ok) {
    for (const row of cloudRes.docs) {
      const id = String(row.data?.id || row.id);
      const local = map.get(id);
      const cloudTime = new Date(row.data.updatedAt || row.data.createdAt || 0).getTime();
      const localTime = local ? new Date(local.updatedAt || local.createdAt || 0).getTime() : -1;
      if (!local || cloudTime >= localTime) {
        map.set(id, { ...(row.data as AiScheduledTask), id });
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
  );
}

async function saveScheduledTask(deps: AutomationHostDeps, task: AiScheduledTask): Promise<void> {
  const db = deps.loadDB();
  const existingList: AiScheduledTask[] = Array.isArray(db.aiScheduledTasks) ? db.aiScheduledTasks : [];
  db.aiScheduledTasks = [task, ...existingList.filter((t) => t.id !== task.id)].slice(0, 150);
  deps.saveDB(db);
  await patchFirestoreDocViaRest(deps, 'aiScheduledTasks', task.id, task);
}

async function appendAutomationLog(
  deps: AutomationHostDeps,
  entry: Omit<AiAutomationLog, 'id' | 'at'> & { id?: string; at?: string }
): Promise<AiAutomationLog> {
  const log: AiAutomationLog = {
    id: (entry.id || makeId('ailog')).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
    ...(entry.commandText ? { commandText: String(entry.commandText).trim().slice(0, 990) } : {}),
    intent: String(entry.intent || 'general').trim().slice(0, 80),
    ...(entry.actionType ? { actionType: String(entry.actionType).trim().slice(0, 80) } : {}),
    actor: entry.actor,
    status: entry.status,
    summary: String(entry.summary || 'Action recorded').trim().slice(0, 1180),
    ...(entry.targetType ? { targetType: String(entry.targetType).trim().slice(0, 40) } : {}),
    ...(entry.targetId ? { targetId: String(entry.targetId).trim().slice(0, 128) } : {}),
    ...(entry.beforeSummary ? { beforeSummary: String(entry.beforeSummary).trim().slice(0, 580) } : {}),
    ...(entry.afterSummary ? { afterSummary: String(entry.afterSummary).trim().slice(0, 580) } : {}),
    ...(entry.proposalId ? { proposalId: String(entry.proposalId).trim().slice(0, 128) } : {}),
    ...(entry.taskId ? { taskId: String(entry.taskId).trim().slice(0, 128) } : {}),
    at: entry.at || new Date().toISOString(),
  };

  const db = deps.loadDB();
  const existingLogs: AiAutomationLog[] = Array.isArray(db.aiAutomationLogs) ? db.aiAutomationLogs : [];
  db.aiAutomationLogs = [log, ...existingLogs.filter((l) => l.id !== log.id)].slice(0, 300);
  deps.saveDB(db);

  await patchFirestoreDocViaRest(deps, 'aiAutomationLogs', log.id, log);
  return log;
}

async function loadAutomationLogs(deps: AutomationHostDeps): Promise<AiAutomationLog[]> {
  const db = deps.loadDB();
  const cloudRes = await deps.queryFirestoreCollectionViaRest('aiAutomationLogs');
  const map = new Map<string, AiAutomationLog>();

  if (Array.isArray(db.aiAutomationLogs)) {
    for (const l of db.aiAutomationLogs) {
      if (l?.id) map.set(l.id, l);
    }
  }
  if (cloudRes.ok) {
    for (const row of cloudRes.docs) {
      const id = String(row.data?.id || row.id);
      if (row.data?.summary) {
        map.set(id, { ...(row.data as AiAutomationLog), id });
      }
    }
  }
  return Array.from(map.values())
    .sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime())
    .slice(0, 150);
}

// ============================================================================
// STORE ORDERING STATUS & SCHEDULER ENGINE
// ============================================================================

export function computeStoreOrderingStatusFromSettings(
  settings: Record<string, any>,
  nowMs: number = Date.now()
): StoreOrderingStatus {
  const manualFlag = settings?.orderingEnabled !== false;
  const pausedUntilStr =
    typeof settings?.orderingPausedUntil === 'string' && settings.orderingPausedUntil.trim()
      ? settings.orderingPausedUntil.trim()
      : null;
  const pausedUntilMs = pausedUntilStr ? new Date(pausedUntilStr).getTime() : NaN;
  const isManualPauseActive =
    !manualFlag && (!pausedUntilStr || (Number.isFinite(pausedUntilMs) && nowMs < pausedUntilMs));

  const hours = settings?.storeOpeningHours as StoreOpeningHoursConfig | null | undefined;
  const hoursActive = Boolean(hours && hours.enabled && hours.autoEnforce);
  const openMins = hoursActive ? parseHHMMToMinutes(hours?.openTimeIST) : null;
  const closeMins = hoursActive ? parseHHMMToMinutes(hours?.closeTimeIST) : null;

  if (isManualPauseActive) {
    const customReason = String(settings?.orderingDisabledReason || '').trim();
    const resumeHint =
      pausedUntilStr && Number.isFinite(pausedUntilMs)
        ? `Ordering reopens at ${formatISTReadable(pausedUntilMs)}.`
        : '';
    return {
      acceptingOrders: false,
      manualOrderingEnabled: false,
      pausedUntil: pausedUntilStr,
      reason:
        customReason ||
        (resumeHint
          ? `Ordering is temporarily paused. ${resumeHint}`
          : 'Ordering is currently paused by the store owner. Please check back soon.'),
      storeHoursActive: hoursActive,
      ...(hours?.openTimeIST ? { openTimeIST: hours.openTimeIST } : {}),
      ...(hours?.closeTimeIST ? { closeTimeIST: hours.closeTimeIST } : {}),
      ...(resumeHint ? { nextOpenText: resumeHint } : {}),
    };
  }

  if (hoursActive && openMins !== null && closeMins !== null && openMins !== closeMins) {
    const nowIST = getISTNowParts(nowMs);
    const isOpen =
      openMins < closeMins
        ? nowIST.minutesOfDay >= openMins && nowIST.minutesOfDay < closeMins
        : nowIST.minutesOfDay >= openMins || nowIST.minutesOfDay < closeMins;

    if (!isOpen) {
      const openFormatted = formatHHMM12h(hours?.openTimeIST);
      const closeFormatted = formatHHMM12h(hours?.closeTimeIST);
      return {
        acceptingOrders: false,
        manualOrderingEnabled: true,
        pausedUntil: null,
        reason:
          String(hours?.closedMessage || '').trim() ||
          `Store orders are accepted between ${openFormatted} and ${closeFormatted} IST. Orders will reopen at ${openFormatted} IST.`,
        storeHoursActive: true,
        openTimeIST: hours?.openTimeIST,
        closeTimeIST: hours?.closeTimeIST,
        nextOpenText: `Opens at ${openFormatted} IST`,
      };
    }
  }

  return {
    acceptingOrders: true,
    manualOrderingEnabled: true,
    pausedUntil: null,
    storeHoursActive: hoursActive,
    ...(hours?.openTimeIST ? { openTimeIST: hours.openTimeIST } : {}),
    ...(hours?.closeTimeIST ? { closeTimeIST: hours.closeTimeIST } : {}),
  };
}

async function applyScheduledTaskAction(
  deps: AutomationHostDeps,
  task: AiScheduledTask,
  nowMs: number
): Promise<{ resultSummary: string }> {
  const payload = task.actionPayload || {};
  const nowIso = new Date(nowMs).toISOString();

  switch (task.actionType) {
    case 'set_ordering_enabled': {
      const enabled = payload.orderingEnabled !== false;
      const reason = String(payload.reason || '').trim();
      await saveStoreConfigUpdates(deps, {
        orderingEnabled: enabled,
        orderingPausedUntil: null,
        orderingDisabledReason: enabled ? '' : reason || 'Ordering closed as scheduled.',
        orderingUpdatedAt: nowIso,
      });
      return {
        resultSummary: enabled
          ? 'Store ordering automatically enabled.'
          : `Store ordering automatically disabled${reason ? ` (${reason})` : ''}.`,
      };
    }
    case 'set_store_hours': {
      const openTimeIST = String(payload.openTimeIST || '10:00');
      const closeTimeIST = String(payload.closeTimeIST || '20:00');
      await saveStoreConfigUpdates(deps, {
        storeOpeningHours: {
          enabled: true,
          openTimeIST,
          closeTimeIST,
          autoEnforce: true,
          updatedAt: nowIso,
        },
        orderingUpdatedAt: nowIso,
      });
      return {
        resultSummary: `Store opening hours active: ${formatHHMM12h(openTimeIST)} – ${formatHHMM12h(closeTimeIST)} IST.`,
      };
    }
    case 'set_product_availability': {
      const productId = String(payload.productId || task.targetId || '').trim();
      const targetAvailable = payload.available !== false;
      const products = await loadLiveProducts(deps);
      const product = products.find((p) => p.id === productId);
      if (!product) {
        throw new Error(`Product "${task.targetLabel || productId}" was not found.`);
      }
      const updatedProd = {
        ...product,
        available: targetAvailable,
        updatedAt: nowIso,
      };
      const db = deps.loadDB();
      db.products = [updatedProd, ...(db.products || []).filter((p: any) => p.id !== productId)];
      deps.saveDB(db);
      deps.invalidateAuthoritativeStoreCache();
      const res = await patchFirestoreDocViaRest(deps, 'products', productId, updatedProd);
      if (!res.ok) throw new Error(res.error || 'Failed to update product in Firestore.');
      return {
        resultSummary: `"${updatedProd.name}" set to ${targetAvailable ? 'Published / Available' : 'Hidden / Unavailable'}.`,
      };
    }
    case 'set_section_published': {
      const section = payload.section;
      const published = payload.published !== false;
      const updates: Record<string, any> = { orderingUpdatedAt: nowIso };
      if (section === 'adult' || section === 'both') updates.adultPublished = published;
      if (section === 'child' || section === 'both') updates.childPublished = published;
      await saveStoreConfigUpdates(deps, updates);
      return {
        resultSummary: `${section === 'both' ? 'Adult & Child sections' : `${section} section`} ${published ? 'published' : 'set to draft'}.`,
      };
    }
    case 'update_product_price': {
      const productId = String(payload.productId || task.targetId || '').trim();
      const newPrice = Number(payload.newPrice);
      if (!Number.isFinite(newPrice) || newPrice <= 0) {
        throw new Error('Invalid scheduled product price.');
      }
      const products = await loadLiveProducts(deps);
      const product = products.find((p) => p.id === productId);
      if (!product) throw new Error(`Product "${productId}" not found.`);
      const updatedProd = { ...product, price: newPrice, updatedAt: nowIso };
      const db = deps.loadDB();
      db.products = [updatedProd, ...(db.products || []).filter((p: any) => p.id !== productId)];
      deps.saveDB(db);
      deps.invalidateAuthoritativeStoreCache();
      const res = await patchFirestoreDocViaRest(deps, 'products', productId, updatedProd);
      if (!res.ok) throw new Error(res.error || 'Failed to update product price in Firestore.');
      return {
        resultSummary: `Updated "${updatedProd.name}" price to ₹${newPrice}.`,
      };
    }
    case 'update_order_status': {
      const orderId = String(payload.orderId || task.targetId || '').trim();
      const newStatus = String(payload.status || '').trim();
      if (!orderId || !newStatus) throw new Error('Missing orderId or status.');
      const orders = await loadLiveOrders(deps);
      const order = orders.find((o) => o.id === orderId);
      if (!order) throw new Error(`Order "${orderId}" not found.`);
      order.status = newStatus;
      order.updatedAt = nowIso;
      order.updatedBy = 'Scheduler';
      const db = deps.loadDB();
      db.orders = [order, ...(db.orders || []).filter((o: any) => o.id !== orderId)];
      deps.saveDB(db);
      await patchFirestoreDocViaRest(
        deps,
        'orders',
        orderId,
        { status: newStatus, updatedAt: nowIso, updatedBy: 'Scheduler' },
        ['status', 'updatedAt', 'updatedBy']
      );
      return {
        resultSummary: `Order ${order.orderNumber || orderId} status changed to "${newStatus}".`,
      };
    }
    default:
      throw new Error(`Unsupported scheduled action "${task.actionType}".`);
  }
}

export async function evaluateAndRunDueTasks(
  deps: AutomationHostDeps,
  triggerSource: 'interval' | 'status' | 'checkout' | 'owner' = 'interval'
): Promise<{ executedCount: number; tasks: AiScheduledTask[] }> {
  const nowMs = Date.now();
  if (schedulerRunningPromise) {
    await schedulerRunningPromise;
    return { executedCount: 0, tasks: await loadScheduledTasks(deps) };
  }
  if (triggerSource !== 'owner' && nowMs - lastSchedulerCheckAt < 5000) {
    return { executedCount: 0, tasks: [] };
  }

  let executedCount = 0;
  let finalTasks: AiScheduledTask[] = [];

  schedulerRunningPromise = (async () => {
    lastSchedulerCheckAt = Date.now();
    const checkNowMs = Date.now();
    const nowIso = new Date(checkNowMs).toISOString();
    const nowIST = getISTNowParts(checkNowMs);

    // 1. Check expired temporary pause on store_config directly (self-healing even if task missing)
    const settings = await loadLiveSettingsConfig(deps, false);
    if (settings.orderingEnabled === false && settings.orderingPausedUntil) {
      const untilMs = new Date(settings.orderingPausedUntil).getTime();
      if (Number.isFinite(untilMs) && checkNowMs >= untilMs) {
        await saveStoreConfigUpdates(deps, {
          orderingEnabled: true,
          orderingPausedUntil: null,
          orderingDisabledReason: '',
          orderingUpdatedAt: nowIso,
        });
        await appendAutomationLog(deps, {
          intent: 'scheduled_execution',
          actionType: 'set_ordering_enabled',
          actor: 'Scheduler',
          status: 'executed',
          summary: 'Temporary ordering pause expired — store ordering automatically re-enabled.',
          targetType: 'store',
          targetId: 'store_config',
          beforeSummary: 'Ordering: Paused',
          afterSummary: 'Ordering: Enabled',
        });
        executedCount++;
      }
    }

    // 2. Evaluate all persisted scheduled tasks
    const tasks = await loadScheduledTasks(deps);
    for (const task of tasks) {
      if (task.status !== 'pending') continue;

      let isDue = false;
      if (task.scheduleType === 'once' && task.runAt) {
        const runMs = new Date(task.runAt).getTime();
        if (Number.isFinite(runMs) && checkNowMs >= runMs) {
          isDue = true;
        }
      } else if (task.scheduleType === 'daily_at' && task.timeOfDayIST) {
        const targetMins = parseHHMMToMinutes(task.timeOfDayIST);
        if (
          targetMins !== null &&
          nowIST.minutesOfDay >= targetMins &&
          task.lastExecutedDateIST !== nowIST.dateKey
        ) {
          isDue = true;
        }
      }

      if (!isDue) continue;

      try {
        const { resultSummary } = await applyScheduledTaskAction(deps, task, checkNowMs);
        const isRecurring = task.recurrence === 'daily' && task.scheduleType === 'daily_at';
        const nextTask: AiScheduledTask = {
          ...task,
          status: isRecurring ? 'pending' : 'completed',
          lastRunAt: nowIso,
          ...(isRecurring ? { lastExecutedDateIST: nowIST.dateKey } : {}),
          nextRunAt: isRecurring && task.timeOfDayIST
            ? istDateTimeToIso(addDaysIST(nowIST.dateKey, 1), task.timeOfDayIST)
            : undefined,
          runCount: (task.runCount || 0) + 1,
          lastResult: resultSummary.slice(0, 480),
          lastError: '',
          updatedAt: nowIso,
        };
        await saveScheduledTask(deps, nextTask);
        await appendAutomationLog(deps, {
          intent: 'scheduled_execution',
          actionType: task.actionType,
          actor: 'Scheduler',
          status: 'executed',
          summary: `[Scheduled] ${task.title}: ${resultSummary}`,
          targetType: task.targetType || 'store',
          targetId: task.targetId,
          taskId: task.id,
        });
        executedCount++;
      } catch (err: any) {
        const errMsg = String(err?.message || 'Scheduled execution failed').slice(0, 450);
        const failedTask: AiScheduledTask = {
          ...task,
          status: task.recurrence === 'daily' ? 'pending' : 'failed',
          lastRunAt: nowIso,
          lastError: errMsg,
          ...(task.recurrence === 'daily' ? { lastExecutedDateIST: nowIST.dateKey } : {}),
          updatedAt: nowIso,
        };
        await saveScheduledTask(deps, failedTask);
        await appendAutomationLog(deps, {
          intent: 'scheduled_execution',
          actionType: task.actionType,
          actor: 'Scheduler',
          status: 'failed',
          summary: `[Scheduled Failure] ${task.title}: ${errMsg}`,
          targetType: task.targetType || 'store',
          targetId: task.targetId,
          taskId: task.id,
        });
      }
    }

    finalTasks = await loadScheduledTasks(deps);
  })();

  try {
    await schedulerRunningPromise;
  } finally {
    schedulerRunningPromise = null;
  }
  return { executedCount, tasks: finalTasks };
}

export async function getAuthoritativeStoreOrderingStatus(
  deps: AutomationHostDeps,
  triggerSource: 'status' | 'checkout' | 'owner' = 'status'
): Promise<{ storeStatus: StoreOrderingStatus; settings: Record<string, any> }> {
  await evaluateAndRunDueTasks(deps, triggerSource);
  const settings = await loadLiveSettingsConfig(deps, true);
  const storeStatus = computeStoreOrderingStatusFromSettings(settings, Date.now());
  return { storeStatus, settings };
}

// ============================================================================
// ENTITY RESOLUTION & SUMMARY COMPUTATION
// ============================================================================

function findOrdersMatchingToken(orders: any[], queryRaw: string): {
  exact: any[];
  partial: any[];
} {
  const q = String(queryRaw || '').trim().toLowerCase();
  if (!q) return { exact: [], partial: [] };
  const stripped = q.replace(/^#/, '').replace(/^order\s*/i, '').trim();
  const numericOnly = stripped.replace(/^tn-?/i, '').replace(/[^0-9]/g, '');

  const exact: any[] = [];
  const partial: any[] = [];

  for (const o of orders) {
    const oId = String(o.id || '').toLowerCase();
    const oNum = String(o.orderNumber || '').toLowerCase();
    const oNumDigits = oNum.replace(/^tn-?/i, '').replace(/^0+/, '');
    const strippedNoZero = numericOnly.replace(/^0+/, '');

    if (
      oId === stripped ||
      oNum === stripped ||
      (strippedNoZero && oNumDigits === strippedNoZero) ||
      oNum === `tn-${stripped}` ||
      oNum === `tn-${numericOnly}`
    ) {
      exact.push(o);
      continue;
    }

    const haystack = [
      o.orderNumber,
      o.id,
      o.name,
      o.productName,
      o.status,
      o.paymentStatus,
      o.mode,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (haystack.includes(stripped)) {
      partial.push(o);
    }
  }

  return { exact, partial };
}

function findProductsMatchingQuery(products: any[], queryRaw: string): {
  exact: any[];
  partial: any[];
} {
  const q = String(queryRaw || '')
    .trim()
    .toLowerCase()
    .replace(/\b(the|product|toy|item|kit\s*card)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!q) return { exact: [], partial: [] };

  const exact: any[] = [];
  const partial: any[] = [];

  for (const p of products) {
    const id = String(p.id || '').toLowerCase();
    const slug = String(p.slug || '').toLowerCase();
    const name = String(p.name || '').toLowerCase();
    if (id === q || slug === q || name === q) {
      exact.push(p);
      continue;
    }
    if (name.includes(q)) {
      partial.push(p);
      continue;
    }
    const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
    if (tokens.length > 0 && tokens.every((t) => name.includes(t) || String(p.category || '').toLowerCase().includes(t))) {
      partial.push(p);
    }
  }

  return { exact, partial };
}

function buildOrderSummaryReport(
  orders: any[],
  period: 'today' | 'week' | 'month' | 'all',
  nowMs: number = Date.now()
) {
  const nowIST = getISTNowParts(nowMs);
  let startDateIST = nowIST.dateKey;
  let endDateIST = nowIST.dateKey;
  let periodLabel = `Today (${nowIST.dateKey} IST)`;

  if (period === 'week') {
    startDateIST = addDaysIST(nowIST.dateKey, -6);
    periodLabel = `Last 7 Days (${startDateIST} to ${endDateIST} IST)`;
  } else if (period === 'month') {
    startDateIST = addDaysIST(nowIST.dateKey, -29);
    periodLabel = `Last 30 Days (${startDateIST} to ${endDateIST} IST)`;
  } else if (period === 'all') {
    startDateIST = '2020-01-01';
    periodLabel = 'All Recorded Orders';
  }

  const filtered = orders.filter((o) => {
    if (period === 'all') return true;
    const dKey = getISTDateKeyForIso(o.createdAt);
    return dKey >= startDateIST && dKey <= endDateIST;
  });

  const cancelledSet = new Set(['cancelled', 'payment rejected']);
  const completedSet = new Set(['completed', 'delivered', 'collected']);

  let completedCount = 0;
  let cancelledCount = 0;
  let pendingCount = 0;
  let paymentPendingCount = 0;
  let totalRevenue = 0;
  let completedRevenue = 0;
  let childCount = 0;
  let adultCount = 0;

  const statusCounts = new Map<string, number>();
  const productCounts = new Map<string, { name: string; count: number; revenue: number }>();

  for (const o of filtered) {
    const st = String(o.status || 'New').trim();
    const stLower = st.toLowerCase();
    const price = Number(o.price) || 0;

    statusCounts.set(st, (statusCounts.get(st) || 0) + 1);
    if (o.mode === 'Adult') adultCount++;
    else childCount++;

    if (cancelledSet.has(stLower)) {
      cancelledCount++;
    } else if (completedSet.has(stLower)) {
      completedCount++;
      completedRevenue += price;
      totalRevenue += price;
    } else {
      pendingCount++;
      totalRevenue += price;
      if (stLower.includes('payment')) {
        paymentPendingCount++;
      }
    }

    const pKey = String(o.productName || 'Order Item').trim();
    const prev = productCounts.get(pKey) || { name: pKey, count: 0, revenue: 0 };
    prev.count += Number(o.totalQuantity || o.quantity || 1);
    if (!cancelledSet.has(stLower)) prev.revenue += price;
    productCounts.set(pKey, prev);
  }

  return {
    periodLabel,
    startDateIST,
    endDateIST,
    totalOrders: filtered.length,
    activeOrdersCount: filtered.length - cancelledCount,
    completedCount,
    cancelledCount,
    pendingCount,
    paymentPendingCount,
    totalRevenue: Math.round(totalRevenue),
    completedRevenue: Math.round(completedRevenue),
    childCount,
    adultCount,
    topProducts: Array.from(productCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    statusBreakdown: Array.from(statusCounts.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count),
  };
}

// ============================================================================
// NATURAL LANGUAGE PLANNER (GEMINI + DETERMINISTIC FALLBACK)
// ============================================================================

interface PlannedCommand {
  intent: string;
  targetType?: 'order' | 'product' | 'store' | 'task' | 'section';
  orderQuery?: string;
  useContextOrder?: boolean;
  productQuery?: string;
  useContextProduct?: boolean;
  taskQuery?: string;
  newStatus?: string;
  deliveryDateInput?: string;
  orderFieldUpdates?: {
    name?: string;
    phone?: string;
    address?: string;
    studentClass?: string;
    section?: string;
    note?: string;
    ownerNote?: string;
  };
  summaryPeriod?: 'today' | 'week' | 'month' | 'all';
  orderSearchFilter?: 'pending' | 'flagged' | 'completed' | 'cancelled' | 'payment_pending' | 'adult' | 'child' | 'all';
  searchKeyword?: string;
  productUpdates?: {
    name?: string;
    price?: number;
    category?: string;
    description?: string;
    available?: boolean;
  };
  orderingEnabled?: boolean;
  durationMinutes?: number;
  openTimeIST?: string;
  closeTimeIST?: string;
  scheduleDateInput?: string;
  scheduleTimeIST?: string;
  recurrence?: 'none' | 'daily';
  sectionTarget?: 'adult' | 'child' | 'both';
  sectionPublished?: boolean;
  reason?: string;
  clarificationQuestion?: string;
  replyHint?: string;
}

function deterministicParseCommand(commandText: string, nowMs: number): PlannedCommand | null {
  const text = String(commandText || '').trim();
  const lower = text.toLowerCase();

  // 1. Order summaries ("How many orders did we receive today?", "weekly summary", "monthly summary")
  if (
    /\b(how many orders|order summary|orders summary|daily summary|weekly summary|monthly summary|sales summary|revenue)\b/.test(lower)
  ) {
    const period: 'today' | 'week' | 'month' | 'all' =
      /\bmonth|30\s*days?\b/.test(lower)
        ? 'month'
        : /\bweek|7\s*days?\b/.test(lower)
        ? 'week'
        : /\ball\b/.test(lower)
        ? 'all'
        : 'today';
    return { intent: 'order_summary', summaryPeriod: period };
  }

  // 2. Store ordering status / scheduled tasks list
  if (/\b(show|list|view|what are)\b.*\b(scheduled|schedules|tasks|automations|rules)\b/.test(lower)) {
    return { intent: 'list_scheduled_tasks' };
  }
  if (/\b(store status|store hours|is store open|accepting orders\?)\b/.test(lower)) {
    return { intent: 'get_store_status' };
  }

  // 3. Filter/search orders ("Show me all pending orders", "Show cancelled orders")
  if (
    /\b(show|list|find|get|search)\b.*\borders\b/.test(lower) &&
    !/\border\s*(#|tn-?)?\d+/i.test(lower)
  ) {
    let filter: PlannedCommand['orderSearchFilter'] = 'all';
    if (/\bpayment\s*pending|verification\s*pending\b/.test(lower)) filter = 'payment_pending';
    else if (/\bpending|active|open\b/.test(lower)) filter = 'pending';
    else if (/\bflagged|hold|review\b/.test(lower)) filter = 'flagged';
    else if (/\bcompleted|delivered|fulfilled\b/.test(lower)) filter = 'completed';
    else if (/\bcancelled|rejected\b/.test(lower)) filter = 'cancelled';
    else if (/\badult\b/.test(lower)) filter = 'adult';
    else if (/\bchild|student\b/.test(lower)) filter = 'child';
    return { intent: 'search_orders', orderSearchFilter: filter };
  }

  // 4. Disable ordering for duration ("Disable ordering for two hours")
  if (/\b(disable|stop|pause|turn off)\b.*\bordering|orders\b/.test(lower) && /\bfor\b/.test(lower)) {
    const mins = parseDurationMinutes(lower);
    if (mins) {
      return {
        intent: 'set_ordering_enabled',
        orderingEnabled: false,
        durationMinutes: mins,
      };
    }
  }

  // 5. Store opening hours ("Change store opening hours to 9 AM to 7 PM")
  const hoursMatch = text.match(/\b(\d{1,2}(?::\d{2})?\s*(?:am|pm))\s*(?:to|-|–|until|till)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i);
  if (hoursMatch && /\bhours|open|store|orders\b/.test(lower)) {
    const openTimeIST = parseTimeOfDayIST(hoursMatch[1]);
    const closeTimeIST = parseTimeOfDayIST(hoursMatch[2]);
    if (openTimeIST && closeTimeIST) {
      return {
        intent: 'set_store_hours',
        openTimeIST,
        closeTimeIST,
      };
    }
  }

  // 6. Stop/Start accepting orders at time ("Stop accepting orders after 8 PM", "Start accepting orders at 10 AM")
  if (/\b(stop|close|disable|pause)\b.*\baccepting orders|orders|ordering\b/.test(lower)) {
    const t = parseTimeOfDayIST(text);
    if (t) {
      return {
        intent: 'create_scheduled_task',
        targetType: 'store',
        orderingEnabled: false,
        scheduleTimeIST: t,
        recurrence: /\btoday|tonight|once\b/.test(lower) && !/\bevery|daily|after\b/.test(lower) ? 'none' : 'daily',
        scheduleDateInput: resolveNaturalDateIST(text, nowMs) || getISTNowParts(nowMs).dateKey,
      };
    }
    return { intent: 'set_ordering_enabled', orderingEnabled: false };
  }
  if (/\b(start|resume|enable|open)\b.*\baccepting orders|orders|ordering\b/.test(lower)) {
    const t = parseTimeOfDayIST(text);
    if (t) {
      return {
        intent: 'create_scheduled_task',
        targetType: 'store',
        orderingEnabled: true,
        scheduleTimeIST: t,
        recurrence: /\btoday|tomorrow|once\b/.test(lower) && !/\bevery|daily\b/.test(lower) ? 'none' : 'daily',
        scheduleDateInput: resolveNaturalDateIST(text, nowMs) || getISTNowParts(nowMs).dateKey,
      };
    }
    return { intent: 'set_ordering_enabled', orderingEnabled: true };
  }

  // 7. Move order X delivery date ("Move order 105 to tomorrow", "Move this order to tomorrow")
  const moveOrderMatch = text.match(/\b(?:move|reschedule|set delivery(?:\s*date)?\s*(?:for|of)?)\s+(?:(this|that)\s+order|order\s+(?:#)?([a-zA-Z0-9_-]+))\s+(?:to|for|on)\s+(.+)$/i);
  if (moveOrderMatch) {
    const isPronoun = Boolean(moveOrderMatch[1]);
    return {
      intent: 'update_order_delivery_date',
      ...(isPronoun ? { useContextOrder: true } : { orderQuery: moveOrderMatch[2] }),
      deliveryDateInput: moveOrderMatch[3].trim(),
    };
  }

  // 8. Find specific order ("Find order 105", "Show order TN-105")
  const findOrderMatch = text.match(/\b(?:find|show|get|lookup|check|open)\s+order\s+(?:#)?([a-zA-Z0-9_-]+)\b/i);
  if (findOrderMatch) {
    return {
      intent: 'find_order',
      orderQuery: findOrderMatch[1],
    };
  }

  // 9. Cancel order X
  const cancelOrderMatch = text.match(/\bcancel\s+order\s+(?:#)?([a-zA-Z0-9_-]+)\b/i);
  if (cancelOrderMatch) {
    return {
      intent: 'cancel_order',
      orderQuery: cancelOrderMatch[1],
    };
  }

  // 10. Price change with pronoun or name ("Change the price of this product to ₹250")
  const priceMatch = text.match(/\b(?:change|update|set)\s+(?:the\s+)?price\s+(?:of\s+)?(.+?)\s+to\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)/i);
  if (priceMatch) {
    const targetPhrase = priceMatch[1].trim();
    const newPrice = Number(priceMatch[2]);
    const isPronoun = /\b(this|that|it|current)\b/i.test(targetPhrase);
    return {
      intent: 'update_product_price',
      useContextProduct: isPronoun,
      productQuery: isPronoun ? undefined : targetPhrase,
      productUpdates: { price: newPrice },
    };
  }

  // 11. Order status updates ("Mark order 105 as completed", "Change order TN-105 status to dispatched")
  const statusMatch = text.match(/\b(?:mark|set|change|update)\s+order\s+(?:#)?([a-zA-Z0-9_-]+)(?:\s+status)?\s+(?:to|as)\s+(.+)$/i);
  if (statusMatch) {
    return {
      intent: 'update_order_status',
      orderQuery: statusMatch[1].trim(),
      newStatus: statusMatch[2].trim().replace(/[.!?]+$/, ''),
    };
  }

  // 12. Task pause / resume / cancel ("Pause schedule 8 PM", "Cancel schedule ...")
  const taskMatch = text.match(/\b(pause|resume|enable|cancel|delete|remove)\s+(?:the\s+)?(?:schedule|scheduled task|automation|rule)(?:\s+(?:for|named|called))?\s*(.*)$/i);
  if (taskMatch) {
    const verb = taskMatch[1].toLowerCase();
    const q = taskMatch[2].trim();
    const intent =
      verb === 'pause'
        ? 'pause_scheduled_task'
        : verb === 'resume' || verb === 'enable'
        ? 'resume_scheduled_task'
        : 'cancel_scheduled_task';
    return {
      intent,
      taskQuery: q || undefined,
    };
  }

  // 13. Schedule a product to become available/unavailable ("Schedule Mini flower pot to become available tomorrow")
  const schedProdMatch = text.match(/\bschedule\s+(.+?)\s+to\s+(?:become|be)\s+(available|unavailable|published|hidden|enabled|disabled)\s*(.*)$/i);
  if (schedProdMatch) {
    const prodPhrase = schedProdMatch[1].trim();
    const stateWord = schedProdMatch[2].toLowerCase();
    const rest = schedProdMatch[3].trim();
    const t = parseTimeOfDayIST(rest) || '09:00';
    const d = resolveNaturalDateIST(rest || 'tomorrow', nowMs) || 'tomorrow';
    return {
      intent: 'create_scheduled_task',
      targetType: 'product',
      productQuery: /\b(this|that|it)\b/i.test(prodPhrase) ? undefined : prodPhrase,
      useContextProduct: /\b(this|that|it)\b/i.test(prodPhrase),
      productUpdates: { available: ['available', 'published', 'enabled'].includes(stateWord) },
      scheduleDateInput: d,
      scheduleTimeIST: t,
      recurrence: 'none',
    };
  }

  // 14. Hide / Enable product ("Hide Ferrari kit card", "Publish Mini flower pot")
  const toggleProdMatch = text.match(/\b(hide|disable|unpublish|enable|publish|show)\s+(?:product\s+)?(.+)$/i);
  if (toggleProdMatch && !/\bordering|orders|store|adult|child\b/i.test(lower)) {
    const verb = toggleProdMatch[1].toLowerCase();
    const phrase = toggleProdMatch[2].trim();
    const isPronoun = /\b(this|that|it)\b/i.test(phrase);
    return {
      intent: 'set_product_availability',
      productQuery: isPronoun ? undefined : phrase,
      useContextProduct: isPronoun,
      productUpdates: { available: ['enable', 'publish', 'show'].includes(verb) },
    };
  }

  return null;
}

async function runGeminiNluPlanner(
  deps: AutomationHostDeps,
  commandText: string,
  history: Array<{ role: string; text: string }>,
  products: any[],
  orders: any[],
  tasks: AiScheduledTask[],
  storeStatus: StoreOrderingStatus,
  context: ConversationContextState
): Promise<{ planned: PlannedCommand | null; modelUsed?: string }> {
  const ai = deps.getGeminiClient();
  if (!ai) return { planned: null };

  const nowIST = getISTNowParts();
  const compactProducts = products.slice(0, 60).map((p) => ({
    id: p.id,
    name: p.name,
    price: p.price,
    category: p.category,
    available: p.available !== false,
  }));
  const compactOrders = orders.slice(0, 50).map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    customerName: o.name,
    productName: o.productName,
    price: o.price,
    status: o.status,
    paymentStatus: o.paymentStatus,
    mode: o.mode,
    deliveryDate: o.deliveryDate || null,
    createdAtIST: getISTDateKeyForIso(o.createdAt),
  }));
  const compactTasks = tasks.slice(0, 20).map((t) => ({
    id: t.id,
    title: t.title,
    actionType: t.actionType,
    scheduleType: t.scheduleType,
    status: t.status,
    timeOfDayIST: t.timeOfDayIST || null,
    runAt: t.runAt || null,
  }));

  const recentConv = history
    .slice(-6)
    .map((m) => `${m.role === 'owner' ? 'Owner' : 'Assistant'}: ${String(m.text || '').slice(0, 250)}`)
    .join('\n');

  const prompt = [
    `You are Playnix AI, the store owner's structured e-commerce management assistant.`,
    `Current Time in India (IST): ${nowIST.dateKey} ${nowIST.hhmm} (24h).`,
    `Active Store Ordering Status: ${JSON.stringify(storeStatus)}`,
    `Conversation Context Referents: lastReferencedOrderId=${context.lastReferencedOrderId || 'none'}, lastReferencedProductId=${context.lastReferencedProductId || 'none'}, lastReferencedTaskId=${context.lastReferencedTaskId || 'none'}`,
    `Recent Conversation:\n${recentConv || '(none)'}`,
    `Products Catalog:\n${JSON.stringify(compactProducts)}`,
    `Recent Orders:\n${JSON.stringify(compactOrders)}`,
    `Scheduled Automation Tasks:\n${JSON.stringify(compactTasks)}`,
    `Owner Instruction: "${commandText}"`,
    ``,
    `Instructions:`,
    `1. Classify the instruction into ONE intent from: find_order, search_orders, order_summary, update_order_status, update_order_delivery_date, update_order_info, cancel_order, list_products, find_product, add_product, edit_product, update_product_price, set_product_availability, delete_product, set_ordering_enabled, set_store_hours, set_section_published, create_scheduled_task, list_scheduled_tasks, pause_scheduled_task, resume_scheduled_task, cancel_scheduled_task, get_store_status, clarify.`,
    `2. NEVER guess when a target product, order, price, date, or time is ambiguous or missing! Use intent="clarify" and provide a clear clarificationQuestion.`,
    `3. Use "this product" / "that toy" with useContextProduct=true ONLY if lastReferencedProductId makes sense from context; otherwise clarify.`,
    `4. Use "this order" / "that order" with useContextOrder=true ONLY if lastReferencedOrderId makes sense from context; otherwise clarify.`,
    `5. For "Stop accepting orders after 8 PM" -> create_scheduled_task with orderingEnabled=false, scheduleTimeIST="20:00", recurrence="daily".`,
    `6. For "Start accepting orders at 10 AM" -> create_scheduled_task with orderingEnabled=true, scheduleTimeIST="10:00", recurrence="daily".`,
    `7. For "Schedule <product> to become available tomorrow [at time]" -> create_scheduled_task with targetType="product", productQuery=<name>, productUpdates.available=true, scheduleDateInput="tomorrow", scheduleTimeIST (default "09:00" if no time given), recurrence="none".`,
    `8. For "Change store opening hours to X - Y" -> set_store_hours with 24-hour HH:MM openTimeIST and closeTimeIST.`,
    `9. For "Disable ordering for N hours/minutes" -> set_ordering_enabled with orderingEnabled=false and durationMinutes=N*60.`,
    `10. If the owner asks to move, update, or cancel an order or product not in the list, NEVER downgrade it into find_order — return the requested mutation intent with orderQuery/productQuery or return intent="clarify".`,
  ].join('\n');

  const schemaConfig = {
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        intent: { type: Type.STRING },
        orderQuery: { type: Type.STRING },
        useContextOrder: { type: Type.BOOLEAN },
        productQuery: { type: Type.STRING },
        useContextProduct: { type: Type.BOOLEAN },
        taskQuery: { type: Type.STRING },
        newStatus: { type: Type.STRING },
        deliveryDateInput: { type: Type.STRING },
        summaryPeriod: { type: Type.STRING },
        orderSearchFilter: { type: Type.STRING },
        searchKeyword: { type: Type.STRING },
        orderUpdateName: { type: Type.STRING },
        orderUpdatePhone: { type: Type.STRING },
        orderUpdateAddress: { type: Type.STRING },
        orderUpdateClass: { type: Type.STRING },
        orderUpdateSection: { type: Type.STRING },
        orderUpdateNote: { type: Type.STRING },
        orderUpdateOwnerNote: { type: Type.STRING },
        productName: { type: Type.STRING },
        productPrice: { type: Type.NUMBER },
        productCategory: { type: Type.STRING },
        productDescription: { type: Type.STRING },
        productAvailable: { type: Type.BOOLEAN },
        orderingEnabled: { type: Type.BOOLEAN },
        durationMinutes: { type: Type.NUMBER },
        openTimeIST: { type: Type.STRING },
        closeTimeIST: { type: Type.STRING },
        scheduleDateInput: { type: Type.STRING },
        scheduleTimeIST: { type: Type.STRING },
        recurrence: { type: Type.STRING },
        scheduleTargetType: { type: Type.STRING },
        sectionTarget: { type: Type.STRING },
        sectionPublished: { type: Type.BOOLEAN },
        reason: { type: Type.STRING },
        clarificationQuestion: { type: Type.STRING },
      },
      required: ['intent'],
    },
  };

  try {
    const { response, modelUsed } = await deps.runGeminiWithRetryAndFallback(
      ai,
      (modelName, timeoutMs) => {
        const cfg: any = {
          ...schemaConfig,
          abortSignal: AbortSignal.timeout(Math.max(timeoutMs, 11000)),
        };
        if (modelName === deps.PLAYNIX_GEMINI_MODEL) {
          cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }
        return { model: modelName, contents: prompt, config: cfg };
      },
      2,
      { routeName: '/api/owner/ai/command', maxTotalMs: 22000 }
    );
    const rawText = String(response?.text || '').trim();
    const parsed = JSON.parse(rawText);
    const planned: PlannedCommand = {
      intent: String(parsed.intent || 'clarify').trim(),
      ...(parsed.orderQuery ? { orderQuery: String(parsed.orderQuery).trim() } : {}),
      ...(parsed.useContextOrder !== undefined ? { useContextOrder: Boolean(parsed.useContextOrder) } : {}),
      ...(parsed.productQuery ? { productQuery: String(parsed.productQuery).trim() } : {}),
      ...(parsed.useContextProduct !== undefined ? { useContextProduct: Boolean(parsed.useContextProduct) } : {}),
      ...(parsed.taskQuery ? { taskQuery: String(parsed.taskQuery).trim() } : {}),
      ...(parsed.newStatus ? { newStatus: String(parsed.newStatus).trim() } : {}),
      ...(parsed.deliveryDateInput ? { deliveryDateInput: String(parsed.deliveryDateInput).trim() } : {}),
      ...(parsed.summaryPeriod ? { summaryPeriod: parsed.summaryPeriod } : {}),
      ...(parsed.orderSearchFilter ? { orderSearchFilter: parsed.orderSearchFilter } : {}),
      ...(parsed.searchKeyword ? { searchKeyword: String(parsed.searchKeyword).trim() } : {}),
      ...(parsed.scheduleTargetType ? { targetType: parsed.scheduleTargetType } : {}),
      ...(parsed.orderingEnabled !== undefined ? { orderingEnabled: Boolean(parsed.orderingEnabled) } : {}),
      ...(typeof parsed.durationMinutes === 'number' ? { durationMinutes: parsed.durationMinutes } : {}),
      ...(parsed.openTimeIST ? { openTimeIST: String(parsed.openTimeIST).trim() } : {}),
      ...(parsed.closeTimeIST ? { closeTimeIST: String(parsed.closeTimeIST).trim() } : {}),
      ...(parsed.scheduleDateInput ? { scheduleDateInput: String(parsed.scheduleDateInput).trim() } : {}),
      ...(parsed.scheduleTimeIST ? { scheduleTimeIST: String(parsed.scheduleTimeIST).trim() } : {}),
      ...(parsed.recurrence ? { recurrence: parsed.recurrence === 'daily' ? 'daily' : 'none' } : {}),
      ...(parsed.sectionTarget ? { sectionTarget: parsed.sectionTarget } : {}),
      ...(parsed.sectionPublished !== undefined ? { sectionPublished: Boolean(parsed.sectionPublished) } : {}),
      ...(parsed.reason ? { reason: String(parsed.reason).trim() } : {}),
      ...(parsed.clarificationQuestion ? { clarificationQuestion: String(parsed.clarificationQuestion).trim() } : {}),
    };
    const oUpd: PlannedCommand['orderFieldUpdates'] = {};
    if (parsed.orderUpdateName) oUpd.name = String(parsed.orderUpdateName).trim();
    if (parsed.orderUpdatePhone) oUpd.phone = String(parsed.orderUpdatePhone).trim();
    if (parsed.orderUpdateAddress) oUpd.address = String(parsed.orderUpdateAddress).trim();
    if (parsed.orderUpdateClass) oUpd.studentClass = String(parsed.orderUpdateClass).trim();
    if (parsed.orderUpdateSection) oUpd.section = String(parsed.orderUpdateSection).trim();
    if (parsed.orderUpdateNote) oUpd.note = String(parsed.orderUpdateNote).trim();
    if (parsed.orderUpdateOwnerNote) oUpd.ownerNote = String(parsed.orderUpdateOwnerNote).trim();
    if (Object.keys(oUpd).length > 0) planned.orderFieldUpdates = oUpd;

    const pUpd: PlannedCommand['productUpdates'] = {};
    if (parsed.productName) pUpd.name = String(parsed.productName).trim();
    if (typeof parsed.productPrice === 'number' && Number.isFinite(parsed.productPrice)) {
      pUpd.price = parsed.productPrice;
    }
    if (parsed.productCategory) pUpd.category = String(parsed.productCategory).trim();
    if (parsed.productDescription !== undefined && parsed.productDescription !== '') {
      pUpd.description = String(parsed.productDescription).trim();
    }
    if (parsed.productAvailable !== undefined) pUpd.available = Boolean(parsed.productAvailable);
    if (Object.keys(pUpd).length > 0) planned.productUpdates = pUpd;

    return { planned, modelUsed };
  } catch (err) {
    console.warn('[PlaynixAutomation] Gemini planner fallback:', (err as any)?.message || err);
    return { planned: null };
  }
}

// ============================================================================
// ROUTE REGISTRATION
// ============================================================================

export function registerPlaynixAutomationRoutes(app: express.Express, deps: AutomationHostDeps) {
  // Public storefront status endpoint (non-PII, returns live ordering status & hours)
  app.get('/api/store-status', async (_req, res) => {
    try {
      const { storeStatus, settings } = await getAuthoritativeStoreOrderingStatus(deps, 'status');
      return res.json({
        success: true,
        storeStatus,
        shopModes: {
          adultPublished: settings.adultPublished !== false,
          childPublished: settings.childPublished !== false,
        },
        storeOpeningHours: settings.storeOpeningHours || null,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Could not load store status.' });
    }
  });

  // Natural-language AI Command Planner (Owner Portal protected)
  app.post('/api/owner/ai/command', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;

    const body = req.body || {};
    const commandText = String(body.command || '').trim();
    const conversationId = String(body.conversationId || 'default').trim().slice(0, 64) || 'default';
    const history: Array<{ role: string; text: string }> = Array.isArray(body.history) ? body.history : [];

    if (!commandText || commandText.length > 1000) {
      return res.status(400).json({
        success: false,
        status: 'error',
        error: 'Please enter a valid command (1 to 1000 characters).',
      });
    }

    const nowMs = Date.now();
    await evaluateAndRunDueTasks(deps, 'owner');

    const [products, orders, tasks, settings] = await Promise.all([
      loadLiveProducts(deps),
      loadLiveOrders(deps),
      loadScheduledTasks(deps),
      loadLiveSettingsConfig(deps, true),
    ]);
    const storeStatus = computeStoreOrderingStatusFromSettings(settings, nowMs);

    const ctx = conversationContexts.get(conversationId) || { updatedAt: nowMs };
    if (body.activeContext && typeof body.activeContext === 'object') {
      if (body.activeContext.lastReferencedOrderId) {
        ctx.lastReferencedOrderId = String(body.activeContext.lastReferencedOrderId);
      }
      if (body.activeContext.lastReferencedProductId) {
        ctx.lastReferencedProductId = String(body.activeContext.lastReferencedProductId);
      }
      if (body.activeContext.lastReferencedTaskId) {
        ctx.lastReferencedTaskId = String(body.activeContext.lastReferencedTaskId);
      }
    }

    // Prefer exact deterministic command parsing for canonical instructions, using Gemini NLU for all natural/nuanced language
    let planned = deterministicParseCommand(commandText, nowMs);
    let modelUsed: string | undefined;
    if (!planned) {
      const gem = await runGeminiNluPlanner(
        deps,
        commandText,
        history,
        products,
        orders,
        tasks,
        storeStatus,
        ctx
      );
      planned = gem.planned;
      modelUsed = gem.modelUsed;
    } else {
      modelUsed = 'deterministic+rules';
    }

    if (!planned || planned.intent === 'clarify') {
      const q =
        planned?.clarificationQuestion ||
        'Could you clarify what action you want to take (order ID, product name, price/date, or schedule time)?';
      await appendAutomationLog(deps, {
        commandText,
        intent: 'clarify',
        actor: 'Playnix AI',
        status: 'clarification_needed',
        summary: q,
      });
      return res.json({
        success: true,
        status: 'clarification_needed',
        intent: 'clarify',
        modelUsed,
        reply: q,
        clarificationQuestion: q,
        activeContext: {
          lastReferencedOrderId: ctx.lastReferencedOrderId,
          lastReferencedProductId: ctx.lastReferencedProductId,
          lastReferencedTaskId: ctx.lastReferencedTaskId,
        },
      });
    }

    // Resolve single order helper (never executes on ambiguous matches)
    const resolveSingleOrderOrClarify = async (purposeLabel: string) => {
      let targetOrder: any = null;
      if (planned!.useContextOrder && !planned!.orderQuery && ctx.lastReferencedOrderId) {
        targetOrder = orders.find((o) => o.id === ctx.lastReferencedOrderId) || null;
      } else if (planned!.orderQuery) {
        const matches = findOrdersMatchingToken(orders, planned!.orderQuery);
        if (matches.exact.length === 1) {
          targetOrder = matches.exact[0];
        } else if (matches.exact.length > 1) {
          const candidates = matches.exact.slice(0, 5).map((o) => ({
            label: `${o.orderNumber || o.id} · ${o.name}`,
            sublabel: `${o.productName} · ₹${o.price} · ${o.status}`,
            suggestedCommand: `${purposeLabel} order ${o.orderNumber || o.id}`,
          }));
          return { ambiguous: true as const, candidates, reason: `Multiple orders matched "${planned!.orderQuery}". Pick the exact order:` };
        } else if (matches.partial.length === 1) {
          targetOrder = matches.partial[0];
        } else if (matches.partial.length > 1) {
          const candidates = matches.partial.slice(0, 5).map((o) => ({
            label: `${o.orderNumber || o.id} · ${o.name}`,
            sublabel: `${o.productName} · ₹${o.price} · ${o.status}`,
            suggestedCommand: `${purposeLabel} order ${o.orderNumber || o.id}`,
          }));
          return { ambiguous: true as const, candidates, reason: `I found ${matches.partial.length} orders matching "${planned!.orderQuery}". Please select the exact order:` };
        }
      }
      if (!targetOrder) {
        return {
          ambiguous: true as const,
          candidates: orders.slice(0, 4).map((o) => ({
            label: `${o.orderNumber || o.id} · ${o.name}`,
            sublabel: `${o.productName} · ₹${o.price} · ${o.status}`,
            suggestedCommand: `${purposeLabel} order ${o.orderNumber || o.id}`,
          })),
          reason: planned!.orderQuery
            ? `I couldn't find an order matching "${planned!.orderQuery}". Please provide a valid order number (for example TN-105) or select one below.`
            : 'Which order should I update? Please specify the order number.',
        };
      }
      ctx.lastReferencedOrderId = targetOrder.id;
      ctx.updatedAt = Date.now();
      conversationContexts.set(conversationId, ctx);
      return { ambiguous: false as const, order: targetOrder };
    };

    // Resolve single product helper
    const resolveSingleProductOrClarify = async (actionPhrase: string) => {
      let targetProd: any = null;
      if (planned!.useContextProduct && !planned!.productQuery && ctx.lastReferencedProductId) {
        targetProd = products.find((p) => p.id === ctx.lastReferencedProductId) || null;
      } else if (planned!.productQuery) {
        const matches = findProductsMatchingQuery(products, planned!.productQuery);
        if (matches.exact.length === 1) {
          targetProd = matches.exact[0];
        } else if (matches.partial.length === 1) {
          targetProd = matches.partial[0];
        } else if (matches.partial.length > 1 || matches.exact.length > 1) {
          const list = matches.exact.length > 1 ? matches.exact : matches.partial;
          return {
            ambiguous: true as const,
            candidates: list.slice(0, 5).map((p) => ({
              label: `${p.name}`,
              sublabel: `₹${p.price} · ${p.category} · ${p.available === false ? 'Hidden/Draft' : 'Published'}`,
              suggestedCommand: `${actionPhrase} "${p.name}"`,
            })),
            reason: `Multiple products match "${planned!.productQuery}". Which product do you mean?`,
          };
        }
      }
      if (!targetProd) {
        return {
          ambiguous: true as const,
          candidates: products.slice(0, 5).map((p) => ({
            label: p.name,
            sublabel: `₹${p.price} · ${p.category}`,
            suggestedCommand: `${actionPhrase} "${p.name}"`,
          })),
          reason: planned!.productQuery
            ? `I couldn't find a product matching "${planned!.productQuery}". Select a product or clarify its exact name.`
            : 'Which product are you referring to? Please name the product first.',
        };
      }
      ctx.lastReferencedProductId = targetProd.id;
      ctx.updatedAt = Date.now();
      conversationContexts.set(conversationId, ctx);
      return { ambiguous: false as const, product: targetProd };
    };

    const createProposalResponse = async (spec: {
      actionType: string;
      title: string;
      summary: string;
      riskLevel?: 'normal' | 'high';
      warning?: string;
      targetType: PendingProposalRecord['targetType'];
      targetId?: string;
      targetLabel?: string;
      beforeSummary?: string;
      afterSummary?: string;
      changes: Array<{ label: string; from?: string; to: string }>;
      payload: Record<string, any>;
    }) => {
      const proposalId = makeId('prop');
      const createdAt = Date.now();
      const expiresAt = createdAt + PROPOSAL_TTL_MS;
      const record: PendingProposalRecord = {
        proposalId,
        commandText,
        intent: planned!.intent,
        actionType: spec.actionType,
        title: spec.title,
        summary: spec.summary,
        riskLevel: spec.riskLevel || 'normal',
        warning: spec.warning,
        targetType: spec.targetType,
        targetId: spec.targetId,
        targetLabel: spec.targetLabel,
        beforeSummary: spec.beforeSummary,
        afterSummary: spec.afterSummary,
        changes: spec.changes,
        payload: spec.payload,
        createdAt,
        expiresAt,
        consumed: false,
        status: 'pending',
      };
      pendingProposals.set(proposalId, record);

      await appendAutomationLog(deps, {
        commandText,
        intent: planned!.intent,
        actionType: spec.actionType,
        actor: 'Playnix AI',
        status: 'pending_confirmation',
        summary: `Confirmation requested: ${spec.summary}`,
        targetType: spec.targetType,
        targetId: spec.targetId,
        beforeSummary: spec.beforeSummary,
        afterSummary: spec.afterSummary,
        proposalId,
      });

      return res.json({
        success: true,
        status: 'confirmation_required',
        intent: planned!.intent,
        modelUsed,
        reply: `Please review and confirm: ${spec.summary}`,
        proposal: {
          proposalId,
          actionType: spec.actionType,
          title: spec.title,
          summary: spec.summary,
          riskLevel: record.riskLevel,
          warning: record.warning,
          targetType: record.targetType,
          targetId: record.targetId,
          targetLabel: record.targetLabel,
          beforeSummary: record.beforeSummary,
          afterSummary: record.afterSummary,
          changes: record.changes,
          expiresAt: new Date(expiresAt).toISOString(),
          status: 'pending',
        },
        activeContext: {
          lastReferencedOrderId: ctx.lastReferencedOrderId,
          lastReferencedProductId: ctx.lastReferencedProductId,
          lastReferencedTaskId: ctx.lastReferencedTaskId,
        },
      });
    };

    // ==================== READ-ONLY INTENTS ====================
    if (planned.intent === 'find_order') {
      const matches = findOrdersMatchingToken(orders, planned.orderQuery || '');
      const found = matches.exact.length > 0 ? matches.exact : matches.partial;
      if (found.length === 1) {
        ctx.lastReferencedOrderId = found[0].id;
        ctx.updatedAt = Date.now();
        conversationContexts.set(conversationId, ctx);
      }
      await appendAutomationLog(deps, {
        commandText,
        intent: 'find_order',
        actor: 'Playnix AI',
        status: 'info',
        summary: `Looked up order "${planned.orderQuery || ''}" — found ${found.length} match(es).`,
        targetType: 'order',
        ...(found[0]?.id ? { targetId: found[0].id } : {}),
      });
      return res.json({
        success: true,
        status: 'answered',
        intent: 'find_order',
        modelUsed,
        reply:
          found.length > 0
            ? `Found ${found.length} matching order${found.length === 1 ? '' : 's'} for "${planned.orderQuery}".`
            : `No orders matched "${planned.orderQuery}".`,
        orders: found.slice(0, 15),
        activeContext: {
          lastReferencedOrderId: ctx.lastReferencedOrderId,
          lastReferencedProductId: ctx.lastReferencedProductId,
          lastReferencedTaskId: ctx.lastReferencedTaskId,
        },
      });
    }

    if (planned.intent === 'search_orders') {
      const f = planned.orderSearchFilter || 'pending';
      const kw = String(planned.searchKeyword || '').toLowerCase();
      const finished = new Set(['completed', 'delivered', 'collected', 'cancelled', 'payment rejected']);
      const matched = orders.filter((o) => {
        const stLower = String(o.status || '').toLowerCase();
        if (f === 'pending' && finished.has(stLower)) return false;
        if (f === 'completed' && !['completed', 'delivered', 'collected'].includes(stLower)) return false;
        if (f === 'cancelled' && !['cancelled', 'payment rejected'].includes(stLower)) return false;
        if (f === 'payment_pending' && !stLower.includes('payment')) return false;
        if (f === 'flagged' && !['on hold (ai review)', 'awaiting clarification', 'clarification submitted'].includes(stLower)) return false;
        if (f === 'adult' && o.mode !== 'Adult') return false;
        if (f === 'child' && o.mode !== 'Child') return false;
        if (kw) {
          const hay = `${o.orderNumber} ${o.name} ${o.productName} ${o.status}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      });
      if (matched.length === 1) {
        ctx.lastReferencedOrderId = matched[0].id;
        ctx.updatedAt = Date.now();
        conversationContexts.set(conversationId, ctx);
      }
      await appendAutomationLog(deps, {
        commandText,
        intent: 'search_orders',
        actor: 'Playnix AI',
        status: 'info',
        summary: `Filtered orders (${f}) — ${matched.length} result(s).`,
      });
      return res.json({
        success: true,
        status: 'answered',
        intent: 'search_orders',
        modelUsed,
        reply: `Found ${matched.length} ${f.replace('_', ' ')} order${matched.length === 1 ? '' : 's'}.`,
        orders: matched.slice(0, 25),
        activeContext: {
          lastReferencedOrderId: ctx.lastReferencedOrderId,
          lastReferencedProductId: ctx.lastReferencedProductId,
          lastReferencedTaskId: ctx.lastReferencedTaskId,
        },
      });
    }

    if (planned.intent === 'order_summary') {
      const period = planned.summaryPeriod || 'today';
      const report = buildOrderSummaryReport(orders, period, nowMs);
      await appendAutomationLog(deps, {
        commandText,
        intent: 'order_summary',
        actor: 'Playnix AI',
        status: 'info',
        summary: `Generated ${report.periodLabel} summary: ${report.totalOrders} orders, ₹${report.totalRevenue} revenue.`,
      });
      return res.json({
        success: true,
        status: 'answered',
        intent: 'order_summary',
        modelUsed,
        reply: `${report.periodLabel}: ${report.totalOrders} total order${report.totalOrders === 1 ? '' : 's'} (${report.pendingCount} pending, ${report.completedCount} completed, ${report.cancelledCount} cancelled) · Revenue ₹${report.totalRevenue.toLocaleString('en-IN')}.`,
        summaryReport: report,
        activeContext: {
          lastReferencedOrderId: ctx.lastReferencedOrderId,
          lastReferencedProductId: ctx.lastReferencedProductId,
          lastReferencedTaskId: ctx.lastReferencedTaskId,
        },
      });
    }

    if (planned.intent === 'list_products' || planned.intent === 'find_product') {
      const q = String(planned.productQuery || planned.searchKeyword || '').trim();
      const matched = q
        ? (() => {
            const r = findProductsMatchingQuery(products, q);
            return [...r.exact, ...r.partial];
          })()
        : products;
      if (matched.length === 1) {
        ctx.lastReferencedProductId = matched[0].id;
        ctx.updatedAt = Date.now();
        conversationContexts.set(conversationId, ctx);
      }
      return res.json({
        success: true,
        status: 'answered',
        intent: planned.intent,
        modelUsed,
        reply:
          matched.length > 0
            ? `Showing ${matched.length} product${matched.length === 1 ? '' : 's'}.`
            : `No products matched "${q}".`,
        products: matched.slice(0, 25),
        activeContext: {
          lastReferencedOrderId: ctx.lastReferencedOrderId,
          lastReferencedProductId: ctx.lastReferencedProductId,
          lastReferencedTaskId: ctx.lastReferencedTaskId,
        },
      });
    }

    if (planned.intent === 'get_store_status') {
      const hrs = settings.storeOpeningHours;
      return res.json({
        success: true,
        status: 'answered',
        intent: 'get_store_status',
        modelUsed,
        reply: storeStatus.acceptingOrders
          ? `Store is currently OPEN and accepting orders.${hrs?.autoEnforce ? ` Scheduled hours: ${formatHHMM12h(hrs.openTimeIST)} – ${formatHHMM12h(hrs.closeTimeIST)} IST.` : ''}`
          : `Store ordering is currently CLOSED/PAUSED. ${storeStatus.reason || ''}`,
        storeStatus,
        scheduledTasks: tasks,
        activeContext: {
          lastReferencedOrderId: ctx.lastReferencedOrderId,
          lastReferencedProductId: ctx.lastReferencedProductId,
          lastReferencedTaskId: ctx.lastReferencedTaskId,
        },
      });
    }

    if (planned.intent === 'list_scheduled_tasks') {
      return res.json({
        success: true,
        status: 'answered',
        intent: 'list_scheduled_tasks',
        modelUsed,
        reply:
          tasks.length > 0
            ? `There are ${tasks.length} scheduled automation task(s) (${tasks.filter((t) => t.status === 'pending').length} active).`
            : 'No scheduled automation tasks exist yet.',
        scheduledTasks: tasks,
        storeStatus,
        activeContext: {
          lastReferencedOrderId: ctx.lastReferencedOrderId,
          lastReferencedProductId: ctx.lastReferencedProductId,
          lastReferencedTaskId: ctx.lastReferencedTaskId,
        },
      });
    }

    // ==================== MUTATION / SCHEDULING PROPOSALS ====================
    if (planned.intent === 'update_order_delivery_date') {
      const resolved = await resolveSingleOrderOrClarify('Move');
      if (resolved.ambiguous) {
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: resolved.reason,
          clarificationQuestion: resolved.reason,
          candidates: resolved.candidates,
        });
      }
      const dateKey = resolveNaturalDateIST(planned.deliveryDateInput || '', nowMs);
      if (!dateKey) {
        const msg = `What delivery date should I set for order ${resolved.order.orderNumber || resolved.order.id}? (e.g., "tomorrow" or "2026-12-15")`;
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: msg,
          clarificationQuestion: msg,
        });
      }
      return createProposalResponse({
        actionType: 'update_order_delivery_date',
        title: `Update Delivery Date · ${resolved.order.orderNumber || resolved.order.id}`,
        summary: `Set delivery date of Order ${resolved.order.orderNumber || resolved.order.id} (${resolved.order.name}) to ${dateKey}`,
        targetType: 'order',
        targetId: resolved.order.id,
        targetLabel: `${resolved.order.orderNumber || resolved.order.id} · ${resolved.order.name}`,
        beforeSummary: `Delivery date: ${resolved.order.deliveryDate || 'Not set'}`,
        afterSummary: `Delivery date: ${dateKey}`,
        changes: [
          {
            label: 'Delivery Date (IST)',
            from: resolved.order.deliveryDate || 'Not set',
            to: dateKey,
          },
        ],
        payload: { orderId: resolved.order.id, deliveryDate: dateKey },
      });
    }

    if (planned.intent === 'update_order_status') {
      const resolved = await resolveSingleOrderOrClarify('Update status of');
      if (resolved.ambiguous) {
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: resolved.reason,
          clarificationQuestion: resolved.reason,
          candidates: resolved.candidates,
        });
      }
      const matchedStatus = ALLOWED_ORDER_STATUSES.find(
        (s) => s.toLowerCase() === String(planned.newStatus || '').trim().toLowerCase()
      );
      if (!matchedStatus) {
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: `Which valid status should I set for order ${resolved.order.orderNumber || resolved.order.id}?`,
          clarificationQuestion: `Select a status for order ${resolved.order.orderNumber || resolved.order.id}:`,
          candidates: ['Confirmed', 'Preparing', 'Dispatched', 'Completed', 'Cancelled'].map((st) => ({
            label: st,
            suggestedCommand: `Set order ${resolved.order.orderNumber || resolved.order.id} status to ${st}`,
          })),
        });
      }
      return createProposalResponse({
        actionType: 'update_order_status',
        title: `Change Order Status · ${resolved.order.orderNumber || resolved.order.id}`,
        summary: `Change Order ${resolved.order.orderNumber || resolved.order.id} (${resolved.order.name}) status from "${resolved.order.status}" to "${matchedStatus}"`,
        riskLevel: matchedStatus === 'Cancelled' ? 'high' : 'normal',
        warning: matchedStatus === 'Cancelled' ? 'Cancelling this order marks it inactive for customer fulfillment.' : undefined,
        targetType: 'order',
        targetId: resolved.order.id,
        targetLabel: `${resolved.order.orderNumber || resolved.order.id} · ${resolved.order.name}`,
        beforeSummary: `Status: ${resolved.order.status}`,
        afterSummary: `Status: ${matchedStatus}`,
        changes: [{ label: 'Status', from: resolved.order.status, to: matchedStatus }],
        payload: { orderId: resolved.order.id, newStatus: matchedStatus },
      });
    }

    if (planned.intent === 'cancel_order') {
      const resolved = await resolveSingleOrderOrClarify('Cancel');
      if (resolved.ambiguous) {
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: resolved.reason,
          clarificationQuestion: resolved.reason,
          candidates: resolved.candidates,
        });
      }
      return createProposalResponse({
        actionType: 'cancel_order',
        title: `Cancel Order · ${resolved.order.orderNumber || resolved.order.id}`,
        summary: `Cancel Order ${resolved.order.orderNumber || resolved.order.id} for ${resolved.order.name} (₹${resolved.order.price})`,
        riskLevel: 'high',
        warning: 'This will mark the order as Cancelled and remove it from the active queue.',
        targetType: 'order',
        targetId: resolved.order.id,
        targetLabel: `${resolved.order.orderNumber || resolved.order.id} · ${resolved.order.name}`,
        beforeSummary: `Status: ${resolved.order.status}`,
        afterSummary: `Status: Cancelled`,
        changes: [{ label: 'Status', from: resolved.order.status, to: 'Cancelled' }],
        payload: { orderId: resolved.order.id, reason: planned.reason || '' },
      });
    }

    if (planned.intent === 'update_order_info') {
      const resolved = await resolveSingleOrderOrClarify('Update details of');
      if (resolved.ambiguous) {
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: resolved.reason,
          clarificationQuestion: resolved.reason,
          candidates: resolved.candidates,
        });
      }
      const updates = planned.orderFieldUpdates || {};
      const entries = Object.entries(updates).filter(([, v]) => v !== undefined && String(v).trim() !== '');
      if (entries.length === 0) {
        const msg = `What customer/order field on ${resolved.order.orderNumber || resolved.order.id} should I update (phone, address, class, section, or owner note)?`;
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: msg,
          clarificationQuestion: msg,
        });
      }
      return createProposalResponse({
        actionType: 'update_order_info',
        title: `Update Order Details · ${resolved.order.orderNumber || resolved.order.id}`,
        summary: `Update ${entries.map(([k]) => k).join(', ')} for Order ${resolved.order.orderNumber || resolved.order.id}`,
        targetType: 'order',
        targetId: resolved.order.id,
        targetLabel: `${resolved.order.orderNumber || resolved.order.id} · ${resolved.order.name}`,
        changes: entries.map(([k, v]) => ({
          label: k,
          from: String(resolved.order[k] || 'Not set'),
          to: String(v),
        })),
        payload: { orderId: resolved.order.id, updates },
      });
    }

    if (
      planned.intent === 'update_product_price' ||
      planned.intent === 'set_product_availability' ||
      planned.intent === 'edit_product' ||
      planned.intent === 'delete_product'
    ) {
      const actionVerb =
        planned.intent === 'delete_product'
          ? 'Remove product'
          : planned.intent === 'set_product_availability'
          ? planned.productUpdates?.available === false
            ? 'Disable product'
            : 'Enable product'
          : 'Update product';
      const resolved = await resolveSingleProductOrClarify(actionVerb);
      if (resolved.ambiguous) {
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: resolved.reason,
          clarificationQuestion: resolved.reason,
          candidates: resolved.candidates,
        });
      }
      const p = resolved.product;
      const upd = planned.productUpdates || {};

      if (planned.intent === 'delete_product') {
        return createProposalResponse({
          actionType: 'delete_product',
          title: `Remove Product · ${p.name}`,
          summary: `Permanently remove "${p.name}" (₹${p.price}) from storefront catalog`,
          riskLevel: 'high',
          warning: 'Removing this product hides it from customers and catalog lists.',
          targetType: 'product',
          targetId: p.id,
          targetLabel: p.name,
          beforeSummary: `${p.name} · ₹${p.price}`,
          afterSummary: 'Deleted from storefront',
          changes: [{ label: 'Catalog Entry', from: p.name, to: 'Removed' }],
          payload: { productId: p.id },
        });
      }

      const changes: Array<{ label: string; from?: string; to: string }> = [];
      const payloadUpdates: Record<string, any> = {};

      if (typeof upd.price === 'number') {
        if (!Number.isFinite(upd.price) || upd.price <= 0) {
          const msg = `Please enter a valid price greater than ₹0 for "${p.name}".`;
          return res.json({
            success: true,
            status: 'clarification_needed',
            intent: planned.intent,
            reply: msg,
            clarificationQuestion: msg,
          });
        }
        payloadUpdates.price = Math.round(upd.price * 100) / 100;
        changes.push({ label: 'Price', from: `₹${p.price}`, to: `₹${payloadUpdates.price}` });
      }
      if (upd.name && upd.name !== p.name) {
        payloadUpdates.name = upd.name;
        changes.push({ label: 'Name', from: p.name, to: upd.name });
      }
      if (upd.category && upd.category !== p.category) {
        payloadUpdates.category = upd.category;
        changes.push({ label: 'Category', from: p.category || 'Other', to: upd.category });
      }
      if (upd.description !== undefined && upd.description !== p.description) {
        payloadUpdates.description = upd.description;
        changes.push({
          label: 'Description',
          from: p.description ? p.description.slice(0, 60) : 'Empty',
          to: upd.description.slice(0, 80) || '(cleared)',
        });
      }
      if (upd.available !== undefined) {
        payloadUpdates.available = upd.available;
        changes.push({
          label: 'Storefront Availability',
          from: p.available === false ? 'Hidden / Out of Stock' : 'Published / In Stock',
          to: upd.available ? 'Published / In Stock' : 'Hidden / Out of Stock',
        });
      }

      if (changes.length === 0) {
        const msg = `What change would you like to make to "${p.name}"? (price, availability, description, or name)`;
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: msg,
          clarificationQuestion: msg,
        });
      }

      return createProposalResponse({
        actionType: planned.intent === 'update_product_price' ? 'update_product_price' : planned.intent === 'set_product_availability' ? 'set_product_availability' : 'edit_product',
        title: `Update Product · ${p.name}`,
        summary: `Update "${p.name}": ${changes.map((c) => `${c.label} → ${c.to}`).join(', ')}`,
        targetType: 'product',
        targetId: p.id,
        targetLabel: p.name,
        changes,
        payload: { productId: p.id, updates: payloadUpdates },
      });
    }

    if (planned.intent === 'add_product') {
      const upd = planned.productUpdates || {};
      if (!upd.name || !upd.price || upd.price <= 0) {
        const msg = 'To add a product, please provide at least the product name and price (for example: "Add product Mini Drone for ₹199 in Cars").';
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: 'add_product',
          reply: msg,
          clarificationQuestion: msg,
        });
      }
      return createProposalResponse({
        actionType: 'add_product',
        title: `Add New Product · ${upd.name}`,
        summary: `Add "${upd.name}" at ₹${upd.price} (${upd.category || 'Other'}) as ${upd.available === false ? 'Draft' : 'Published'}`,
        targetType: 'product',
        targetLabel: upd.name,
        changes: [
          { label: 'Name', to: upd.name },
          { label: 'Price', to: `₹${upd.price}` },
          { label: 'Category', to: upd.category || 'Other' },
          { label: 'Status', to: upd.available === false ? 'Draft / Hidden' : 'Published / Available' },
        ],
        payload: {
          name: upd.name,
          price: Math.round(upd.price * 100) / 100,
          category: upd.category || 'Other',
          description: upd.description || '',
          available: upd.available !== false,
        },
      });
    }

    if (planned.intent === 'set_ordering_enabled') {
      const enable = planned.orderingEnabled === true;
      const mins = !enable && planned.durationMinutes && planned.durationMinutes > 0 ? Math.round(planned.durationMinutes) : null;
      const untilIso = mins ? new Date(nowMs + mins * 60_000).toISOString() : null;
      return createProposalResponse({
        actionType: 'set_ordering_enabled',
        title: enable
          ? 'Enable Store Ordering'
          : mins
          ? `Pause Ordering for ${mins >= 60 ? `${(mins / 60).toFixed(mins % 60 === 0 ? 0 : 1)} hour(s)` : `${mins} minute(s)`}`
          : 'Pause Store Ordering',
        summary: enable
          ? 'Start accepting customer orders immediately across storefront'
          : mins
          ? `Disable customer ordering until ${formatISTReadable(untilIso!)} (auto-reopens via scheduler)`
          : 'Stop accepting new customer orders until manually resumed',
        riskLevel: enable ? 'normal' : 'high',
        targetType: 'store',
        targetId: 'store_config',
        targetLabel: 'Playnix Storefront',
        changes: [
          {
            label: 'Ordering Status',
            from: storeStatus.acceptingOrders ? 'Open' : 'Paused / Closed',
            to: enable ? 'Open (Accepting Orders)' : mins ? `Paused until ${formatISTReadable(untilIso!)}` : 'Paused',
          },
        ],
        payload: {
          orderingEnabled: enable,
          durationMinutes: mins,
          pausedUntil: untilIso,
          reason: planned.reason || '',
        },
      });
    }

    if (planned.intent === 'set_store_hours') {
      const openTime = parseTimeOfDayIST(planned.openTimeIST || '') || planned.openTimeIST;
      const closeTime = parseTimeOfDayIST(planned.closeTimeIST || '') || planned.closeTimeIST;
      if (!openTime || !closeTime || parseHHMMToMinutes(openTime) === null || parseHHMMToMinutes(closeTime) === null) {
        const msg = 'Please specify both opening and closing times clearly (for example: "Change store opening hours to 10 AM to 8 PM").';
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: 'set_store_hours',
          reply: msg,
          clarificationQuestion: msg,
        });
      }
      return createProposalResponse({
        actionType: 'set_store_hours',
        title: 'Update Store Opening Hours',
        summary: `Automatically accept customer orders daily between ${formatHHMM12h(openTime)} and ${formatHHMM12h(closeTime)} IST`,
        targetType: 'store',
        targetId: 'store_config',
        targetLabel: 'Store Opening Hours (IST)',
        changes: [
          {
            label: 'Daily Ordering Window (IST)',
            from: settings.storeOpeningHours?.autoEnforce
              ? `${formatHHMM12h(settings.storeOpeningHours.openTimeIST)} – ${formatHHMM12h(settings.storeOpeningHours.closeTimeIST)}`
              : 'Always Open (24h)',
            to: `${formatHHMM12h(openTime)} – ${formatHHMM12h(closeTime)} IST`,
          },
        ],
        payload: { openTimeIST: openTime, closeTimeIST: closeTime, autoEnforce: true },
      });
    }

    if (planned.intent === 'set_section_published') {
      const sec = planned.sectionTarget || 'both';
      const pub = planned.sectionPublished !== false;
      return createProposalResponse({
        actionType: 'set_section_published',
        title: `${pub ? 'Publish' : 'Set to Draft'} ${sec === 'both' ? 'Adult & Child Sections' : `${sec} section`}`,
        summary: `${pub ? 'Publish' : 'Hide (Draft)'} ${sec === 'both' ? 'Adult and Child customer sections' : `the ${sec} section`}`,
        targetType: 'section',
        targetId: 'store_config',
        changes: [{ label: 'Section Visibility', to: pub ? 'Published' : 'Draft / Hidden' }],
        payload: { section: sec, published: pub },
      });
    }

    if (planned.intent === 'create_scheduled_task') {
      const isProductTask = planned.targetType === 'product' || Boolean(planned.productQuery) || planned.useContextProduct;
      if (isProductTask) {
        const resolved = await resolveSingleProductOrClarify('Schedule availability for');
        if (resolved.ambiguous) {
          return res.json({
            success: true,
            status: 'clarification_needed',
            intent: planned.intent,
            reply: resolved.reason,
            clarificationQuestion: resolved.reason,
            candidates: resolved.candidates,
          });
        }
        const dateKey = resolveNaturalDateIST(planned.scheduleDateInput || 'tomorrow', nowMs) || addDaysIST(getISTNowParts(nowMs).dateKey, 1);
        const timeIST = parseTimeOfDayIST(planned.scheduleTimeIST || '') || '09:00';
        const runAt = istDateTimeToIso(dateKey, timeIST);
        const targetAvailable = planned.productUpdates?.available !== false;
        return createProposalResponse({
          actionType: 'create_scheduled_task',
          title: `Schedule Product Availability · ${resolved.product.name}`,
          summary: `Make "${resolved.product.name}" ${targetAvailable ? 'available' : 'hidden'} on ${dateKey} at ${formatHHMM12h(timeIST)} IST`,
          targetType: 'product',
          targetId: resolved.product.id,
          targetLabel: resolved.product.name,
          changes: [
            { label: 'Product', to: resolved.product.name },
            { label: 'Scheduled Status', to: targetAvailable ? 'Available / Published' : 'Hidden / Out of Stock' },
            { label: 'Run At (IST)', to: `${dateKey} at ${formatHHMM12h(timeIST)} IST` },
          ],
          payload: {
            title: `${targetAvailable ? 'Enable' : 'Hide'} "${resolved.product.name}"`,
            actionType: 'set_product_availability',
            actionPayload: { productId: resolved.product.id, available: targetAvailable },
            scheduleType: 'once',
            runAt,
            recurrence: 'none',
            targetType: 'product',
            targetId: resolved.product.id,
            targetLabel: resolved.product.name,
          },
        });
      }

      // Store ordering schedule ("Stop accepting orders after 8 PM", "Start accepting orders at 10 AM")
      const enable = planned.orderingEnabled === true;
      const timeIST = parseTimeOfDayIST(planned.scheduleTimeIST || '');
      if (!timeIST) {
        const msg = 'What exact time (IST) should this automation run? (e.g., 8:00 PM or 10:00 AM)';
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: 'create_scheduled_task',
          reply: msg,
          clarificationQuestion: msg,
        });
      }
      const recurrence: 'none' | 'daily' = planned.recurrence === 'none' ? 'none' : 'daily';
      const dateKey = resolveNaturalDateIST(planned.scheduleDateInput || '', nowMs) || getISTNowParts(nowMs).dateKey;
      const runAt = recurrence === 'none' ? istDateTimeToIso(dateKey, timeIST) : computeNextRunAtForDailyTime(timeIST, nowMs);

      return createProposalResponse({
        actionType: 'create_scheduled_task',
        title: enable
          ? `Auto-Enable Ordering at ${formatHHMM12h(timeIST)} IST`
          : `Auto-Stop Ordering at ${formatHHMM12h(timeIST)} IST`,
        summary:
          recurrence === 'daily'
            ? `Every day at ${formatHHMM12h(timeIST)} IST, automatically ${enable ? 'start accepting orders' : 'stop accepting orders'}`
            : `On ${dateKey} at ${formatHHMM12h(timeIST)} IST, automatically ${enable ? 'start accepting orders' : 'stop accepting orders'}`,
        targetType: 'store',
        targetId: 'store_config',
        targetLabel: 'Store Ordering Automation',
        changes: [
          { label: 'Automation Action', to: enable ? 'Start Accepting Orders' : 'Stop Accepting Orders' },
          { label: 'Schedule', to: recurrence === 'daily' ? `Daily at ${formatHHMM12h(timeIST)} IST` : `${dateKey} at ${formatHHMM12h(timeIST)} IST` },
        ],
        payload: {
          title: enable
            ? `Start accepting orders at ${formatHHMM12h(timeIST)} IST`
            : `Stop accepting orders at ${formatHHMM12h(timeIST)} IST`,
          actionType: 'set_ordering_enabled',
          actionPayload: { orderingEnabled: enable },
          scheduleType: recurrence === 'daily' ? 'daily_at' : 'once',
          ...(recurrence === 'daily' ? { timeOfDayIST: timeIST } : {}),
          runAt,
          recurrence,
          targetType: 'store',
          targetId: 'store_config',
          targetLabel: 'Store Ordering',
        },
      });
    }

    if (
      planned.intent === 'pause_scheduled_task' ||
      planned.intent === 'resume_scheduled_task' ||
      planned.intent === 'cancel_scheduled_task'
    ) {
      const q = String(planned.taskQuery || '').trim().toLowerCase();
      const activePool = tasks.filter((t) =>
        planned.intent === 'resume_scheduled_task'
          ? t.status === 'paused'
          : t.status === 'pending' || t.status === 'paused'
      );
      let matchedTask: AiScheduledTask | null = null;
      let matchingList: AiScheduledTask[] = [];
      if (q) {
        matchingList = activePool.filter(
          (t) =>
            t.id.toLowerCase() === q ||
            t.title.toLowerCase().includes(q) ||
            (t.targetLabel || '').toLowerCase().includes(q) ||
            (t.timeOfDayIST || '').includes(q)
        );
      } else if (ctx.lastReferencedTaskId) {
        matchedTask = activePool.find((t) => t.id === ctx.lastReferencedTaskId) || null;
      } else if (activePool.length === 1) {
        matchedTask = activePool[0];
      } else {
        matchingList = activePool;
      }

      if (!matchedTask && matchingList.length === 1) {
        matchedTask = matchingList[0];
      }

      if (!matchedTask) {
        const candidates = (matchingList.length > 0 ? matchingList : activePool).slice(0, 5).map((t) => ({
          label: t.title,
          sublabel: `${t.status} · ${t.scheduleType === 'daily_at' ? `Daily ${formatHHMM12h(t.timeOfDayIST)} IST` : t.scheduleType}`,
          suggestedCommand: `${
            planned!.intent === 'pause_scheduled_task'
              ? 'Pause schedule'
              : planned!.intent === 'resume_scheduled_task'
              ? 'Resume schedule'
              : 'Cancel schedule'
          } ${t.id}`,
        }));
        const reason =
          activePool.length === 0
            ? 'There are no matching scheduled automations right now.'
            : 'Multiple scheduled automations exist. Which one would you like to modify?';
        return res.json({
          success: true,
          status: 'clarification_needed',
          intent: planned.intent,
          reply: reason,
          clarificationQuestion: reason,
          candidates,
        });
      }

      ctx.lastReferencedTaskId = matchedTask.id;
      ctx.updatedAt = Date.now();
      conversationContexts.set(conversationId, ctx);

      const nextStatus =
        planned.intent === 'pause_scheduled_task'
          ? 'paused'
          : planned.intent === 'resume_scheduled_task'
          ? 'pending'
          : 'cancelled';

      return createProposalResponse({
        actionType: planned.intent,
        title: `${
          nextStatus === 'paused' ? 'Pause' : nextStatus === 'pending' ? 'Resume' : 'Cancel'
        } Automation · ${matchedTask.title}`,
        summary: `${
          nextStatus === 'paused' ? 'Pause' : nextStatus === 'pending' ? 'Resume' : 'Cancel'
        } scheduled task "${matchedTask.title}"`,
        riskLevel: nextStatus === 'cancelled' ? 'high' : 'normal',
        targetType: 'task',
        targetId: matchedTask.id,
        targetLabel: matchedTask.title,
        beforeSummary: `Status: ${matchedTask.status}`,
        afterSummary: `Status: ${nextStatus}`,
        changes: [{ label: 'Automation Status', from: matchedTask.status, to: nextStatus }],
        payload: { taskId: matchedTask.id, nextStatus },
      });
    }

    // Fallback clarification for unhandled intents
    const fallbackMsg = 'Could you rephrase that instruction with the specific order ID, product name, or schedule time?';
    return res.json({
      success: true,
      status: 'clarification_needed',
      intent: planned.intent || 'clarify',
      modelUsed,
      reply: fallbackMsg,
      clarificationQuestion: fallbackMsg,
    });
  });

  // Confirm and Atomically Execute a Proposal (Owner Portal protected)
  app.post('/api/owner/ai/confirm', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;

    const proposalId = String(req.body?.proposalId || '').trim();
    if (!proposalId) {
      return res.status(400).json({ error: 'proposalId is required.' });
    }

    const proposal = pendingProposals.get(proposalId);
    if (!proposal) {
      return res.status(404).json({ error: 'Confirmation session not found or already cleared.' });
    }
    if (proposal.consumed || proposal.status !== 'pending') {
      return res.status(409).json({
        error: `This action proposal was already ${proposal.status}. Duplicate execution blocked.`,
        alreadyResolved: true,
        status: proposal.status,
      });
    }
    if (Date.now() > proposal.expiresAt) {
      proposal.status = 'expired';
      proposal.consumed = true;
      return res.status(410).json({ error: 'Confirmation proposal expired. Please submit your command again.' });
    }

    // Atomic single-use claim BEFORE executing mutation
    proposal.consumed = true;
    proposal.status = 'confirmed';

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const payload = proposal.payload || {};

    try {
      let resultMessage = proposal.summary;
      let updatedOrder: any = null;
      let updatedProduct: any = null;
      let createdTask: AiScheduledTask | null = null;
      let updatedStoreStatus: StoreOrderingStatus | null = null;

      if (proposal.actionType === 'update_order_delivery_date') {
        const orders = await loadLiveOrders(deps);
        const order = orders.find((o) => o.id === payload.orderId);
        if (!order) throw new Error('Order could not be found.');
        order.deliveryDate = payload.deliveryDate;
        order.updatedAt = nowIso;
        order.updatedBy = 'Playnix AI';
        const db = deps.loadDB();
        db.orders = [order, ...(db.orders || []).filter((o: any) => o.id !== order.id)];
        deps.saveDB(db);
        const existsInCloud = await getFirestoreDocViaRest(deps, 'orders', order.id);
        if (existsInCloud) {
          const r = await patchFirestoreDocViaRest(
            deps,
            'orders',
            order.id,
            { deliveryDate: payload.deliveryDate, updatedAt: nowIso, updatedBy: 'Playnix AI' },
            ['deliveryDate', 'updatedAt', 'updatedBy']
          );
          if (!r.ok) throw new Error(r.error || 'Failed to save order to Firestore.');
        }
        updatedOrder = order;
        resultMessage = `Delivery date for Order ${order.orderNumber || order.id} updated to ${payload.deliveryDate}.`;
      } else if (proposal.actionType === 'update_order_status' || proposal.actionType === 'cancel_order') {
        const orders = await loadLiveOrders(deps);
        const order = orders.find((o) => o.id === payload.orderId);
        if (!order) throw new Error('Order could not be found.');
        const nextStatus = proposal.actionType === 'cancel_order' ? 'Cancelled' : payload.newStatus;
        order.status = nextStatus;
        order.updatedAt = nowIso;
        order.updatedBy = 'Playnix AI';
        if (payload.reason) {
          order.ownerNote = `${order.ownerNote ? `${order.ownerNote} · ` : ''}${payload.reason}`.slice(0, 480);
        }
        const db = deps.loadDB();
        db.orders = [order, ...(db.orders || []).filter((o: any) => o.id !== order.id)];
        deps.saveDB(db);
        const fieldsToWrite: Record<string, any> = {
          status: nextStatus,
          updatedAt: nowIso,
          updatedBy: 'Playnix AI',
          ...(payload.reason ? { ownerNote: order.ownerNote } : {}),
        };
        const existsInCloud = await getFirestoreDocViaRest(deps, 'orders', order.id);
        if (existsInCloud) {
          const r = await patchFirestoreDocViaRest(
            deps,
            'orders',
            order.id,
            fieldsToWrite,
            Object.keys(fieldsToWrite)
          );
          if (!r.ok) throw new Error(r.error || 'Failed to update order status in Firestore.');
        }
        updatedOrder = order;
        resultMessage =
          proposal.actionType === 'cancel_order'
            ? `Order ${order.orderNumber || order.id} has been cancelled.`
            : `Order ${order.orderNumber || order.id} status changed to "${nextStatus}".`;
      } else if (proposal.actionType === 'update_order_info') {
        const orders = await loadLiveOrders(deps);
        const order = orders.find((o) => o.id === payload.orderId);
        if (!order) throw new Error('Order could not be found.');
        const cleanUpdates: Record<string, any> = { updatedAt: nowIso, updatedBy: 'Playnix AI' };
        for (const k of ['name', 'phone', 'address', 'studentClass', 'section', 'note', 'ownerNote']) {
          if (payload.updates?.[k] !== undefined) {
            cleanUpdates[k] = String(payload.updates[k]).trim().slice(0, 480);
            order[k] = cleanUpdates[k];
          }
        }
        order.updatedAt = nowIso;
        const db = deps.loadDB();
        db.orders = [order, ...(db.orders || []).filter((o: any) => o.id !== order.id)];
        deps.saveDB(db);
        const existsInCloud = await getFirestoreDocViaRest(deps, 'orders', order.id);
        if (existsInCloud) {
          const r = await patchFirestoreDocViaRest(
            deps,
            'orders',
            order.id,
            cleanUpdates,
            Object.keys(cleanUpdates)
          );
          if (!r.ok) throw new Error(r.error || 'Failed to update order details.');
        }
        updatedOrder = order;
        resultMessage = `Updated details on Order ${order.orderNumber || order.id}.`;
      } else if (
        proposal.actionType === 'update_product_price' ||
        proposal.actionType === 'set_product_availability' ||
        proposal.actionType === 'edit_product'
      ) {
        const products = await loadLiveProducts(deps);
        const prod = products.find((p) => p.id === payload.productId);
        if (!prod) throw new Error('Product could not be found.');
        const updated = {
          ...prod,
          ...(payload.updates || {}),
          deleted: false,
          updatedAt: nowIso,
        };
        const db = deps.loadDB();
        db.products = [updated, ...(db.products || []).filter((p: any) => p.id !== updated.id)];
        deps.saveDB(db);
        deps.invalidateAuthoritativeStoreCache();
        const r = await patchFirestoreDocViaRest(deps, 'products', updated.id, updated);
        if (!r.ok) throw new Error(r.error || 'Failed to update product in Firestore.');
        updatedProduct = updated;
        resultMessage = `Updated product "${updated.name}".`;
      } else if (proposal.actionType === 'add_product') {
        const products = await loadLiveProducts(deps);
        const productId = makeId('toy');
        const slug = deps.generateProductSlugForCreate(payload.name, products, productId);
        const newProd = {
          id: productId,
          slug,
          name: String(payload.name).trim(),
          price: Number(payload.price),
          category: String(payload.category || 'Other').trim(),
          description: String(payload.description || '').trim(),
          imageUrl: '/toys/toy-40ba4ba9-1.jpg',
          imageUrls: ['/toys/toy-40ba4ba9-1.jpg'],
          photoCount: 1,
          available: payload.available !== false,
          deleted: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const db = deps.loadDB();
        db.products = [newProd, ...(db.products || [])];
        deps.saveDB(db);
        deps.invalidateAuthoritativeStoreCache();
        const r = await patchFirestoreDocViaRest(deps, 'products', productId, newProd);
        if (!r.ok) throw new Error(r.error || 'Failed to save new product in Firestore.');
        updatedProduct = newProd;
        resultMessage = `Added "${newProd.name}" (₹${newProd.price}) to catalog.`;
      } else if (proposal.actionType === 'delete_product') {
        const db = deps.loadDB();
        db.products = (db.products || []).filter((p: any) => p.id !== payload.productId);
        deps.saveDB(db);
        deps.invalidateAuthoritativeStoreCache();
        await patchFirestoreDocViaRest(deps, 'products', payload.productId, {
          id: payload.productId,
          deleted: true,
          available: false,
          updatedAt: nowIso,
        });
        await deleteFirestoreDocViaRest(deps, 'products', payload.productId);
        resultMessage = `Removed product "${proposal.targetLabel || payload.productId}" from storefront.`;
      } else if (proposal.actionType === 'set_ordering_enabled') {
        const enable = payload.orderingEnabled === true;
        const pausedUntil = !enable && payload.pausedUntil ? String(payload.pausedUntil) : null;
        await saveStoreConfigUpdates(deps, {
          orderingEnabled: enable,
          orderingPausedUntil: pausedUntil,
          orderingDisabledReason: enable
            ? ''
            : String(payload.reason || '').trim() ||
              (pausedUntil
                ? `Ordering temporarily paused until ${formatISTReadable(pausedUntil)}.`
                : 'Ordering is currently paused by the store owner.'),
          orderingUpdatedAt: nowIso,
        });

        // If timed pause, also create a persisted scheduled auto-resume task so it survives restarts cleanly
        if (!enable && pausedUntil) {
          const resumeTask: AiScheduledTask = {
            id: makeId('task'),
            title: `Auto-resume ordering (after ${payload.durationMinutes || ''} min pause)`,
            description: 'Automatically re-enables store ordering when the temporary pause expires.',
            actionType: 'set_ordering_enabled',
            actionPayload: { orderingEnabled: true },
            scheduleType: 'once',
            runAt: pausedUntil,
            recurrence: 'none',
            status: 'pending',
            targetType: 'store',
            targetId: 'store_config',
            targetLabel: 'Store Ordering',
            nextRunAt: pausedUntil,
            runCount: 0,
            createdFromCommand: proposal.commandText,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          await saveScheduledTask(deps, resumeTask);
          createdTask = resumeTask;
        }
        updatedStoreStatus = computeStoreOrderingStatusFromSettings(
          await loadLiveSettingsConfig(deps, true),
          nowMs
        );
        resultMessage = enable
          ? 'Store ordering enabled.'
          : pausedUntil
          ? `Store ordering paused until ${formatISTReadable(pausedUntil)}.`
          : 'Store ordering paused.';
      } else if (proposal.actionType === 'set_store_hours') {
        const hoursCfg: StoreOpeningHoursConfig = {
          enabled: true,
          openTimeIST: String(payload.openTimeIST),
          closeTimeIST: String(payload.closeTimeIST),
          autoEnforce: true,
          updatedAt: nowIso,
        };
        await saveStoreConfigUpdates(deps, {
          storeOpeningHours: hoursCfg,
          orderingEnabled: true,
          orderingPausedUntil: null,
          orderingUpdatedAt: nowIso,
        });
        const hoursTask: AiScheduledTask = {
          id: makeId('task'),
          title: `Daily Store Hours (${formatHHMM12h(hoursCfg.openTimeIST)} – ${formatHHMM12h(hoursCfg.closeTimeIST)} IST)`,
          description: 'Automatically enforces store opening and closing hours in IST.',
          actionType: 'set_store_hours',
          actionPayload: hoursCfg,
          scheduleType: 'daily_window',
          windowStartIST: hoursCfg.openTimeIST,
          windowEndIST: hoursCfg.closeTimeIST,
          recurrence: 'daily',
          status: 'pending',
          targetType: 'store',
          targetId: 'store_config',
          targetLabel: 'Store Hours',
          nextRunAt: computeNextRunAtForDailyTime(hoursCfg.openTimeIST, nowMs),
          runCount: 1,
          lastRunAt: nowIso,
          lastResult: `Enforced ${formatHHMM12h(hoursCfg.openTimeIST)} – ${formatHHMM12h(hoursCfg.closeTimeIST)} IST.`,
          createdFromCommand: proposal.commandText,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await saveScheduledTask(deps, hoursTask);
        createdTask = hoursTask;
        updatedStoreStatus = computeStoreOrderingStatusFromSettings(
          await loadLiveSettingsConfig(deps, true),
          nowMs
        );
        resultMessage = `Store opening hours updated to ${formatHHMM12h(hoursCfg.openTimeIST)} – ${formatHHMM12h(hoursCfg.closeTimeIST)} IST.`;
      } else if (proposal.actionType === 'set_section_published') {
        const updates: Record<string, any> = { orderingUpdatedAt: nowIso };
        if (payload.section === 'adult' || payload.section === 'both') {
          updates.adultPublished = payload.published !== false;
        }
        if (payload.section === 'child' || payload.section === 'both') {
          updates.childPublished = payload.published !== false;
        }
        await saveStoreConfigUpdates(deps, updates);
        resultMessage = `Updated storefront section visibility.`;
      } else if (proposal.actionType === 'create_scheduled_task') {
        const task: AiScheduledTask = {
          id: makeId('task'),
          title: String(payload.title || proposal.title),
          description: proposal.summary,
          actionType: payload.actionType,
          actionPayload: payload.actionPayload || {},
          scheduleType: payload.scheduleType || 'once',
          ...(payload.runAt ? { runAt: payload.runAt } : {}),
          ...(payload.timeOfDayIST ? { timeOfDayIST: payload.timeOfDayIST } : {}),
          recurrence: payload.recurrence === 'daily' ? 'daily' : 'none',
          status: 'pending',
          targetType: payload.targetType || 'store',
          targetId: payload.targetId,
          targetLabel: payload.targetLabel,
          nextRunAt: payload.runAt,
          runCount: 0,
          createdFromCommand: proposal.commandText,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await saveScheduledTask(deps, task);
        createdTask = task;

        // If recurring daily store closing/opening rule created after today's cutoff or right now, sync store status check cleanly
        await evaluateAndRunDueTasks(deps, 'owner');
        updatedStoreStatus = computeStoreOrderingStatusFromSettings(
          await loadLiveSettingsConfig(deps, true),
          Date.now()
        );
        resultMessage = `Scheduled automation saved: ${task.title}.`;
      } else if (
        proposal.actionType === 'pause_scheduled_task' ||
        proposal.actionType === 'resume_scheduled_task' ||
        proposal.actionType === 'cancel_scheduled_task'
      ) {
        const tasks = await loadScheduledTasks(deps);
        const task = tasks.find((t) => t.id === payload.taskId);
        if (!task) throw new Error('Scheduled task not found.');
        const updatedTask: AiScheduledTask = {
          ...task,
          status: payload.nextStatus,
          updatedAt: nowIso,
        };
        await saveScheduledTask(deps, updatedTask);
        createdTask = updatedTask;
        if (task.scheduleType === 'daily_window' && task.actionType === 'set_store_hours') {
          const cfg = await loadLiveSettingsConfig(deps, true);
          if (cfg.storeOpeningHours) {
            await saveStoreConfigUpdates(deps, {
              storeOpeningHours: {
                ...cfg.storeOpeningHours,
                autoEnforce: payload.nextStatus === 'pending',
                updatedAt: nowIso,
              },
            });
          }
        }
        updatedStoreStatus = computeStoreOrderingStatusFromSettings(
          await loadLiveSettingsConfig(deps, true),
          nowMs
        );
        resultMessage = `Scheduled automation "${task.title}" is now ${payload.nextStatus}.`;
      }

      const logEntry = await appendAutomationLog(deps, {
        commandText: proposal.commandText,
        intent: proposal.intent,
        actionType: proposal.actionType,
        actor: 'Owner',
        status: 'executed',
        summary: resultMessage,
        targetType: proposal.targetType,
        targetId: updatedOrder?.id || updatedProduct?.id || createdTask?.id || proposal.targetId,
        beforeSummary: proposal.beforeSummary,
        afterSummary: proposal.afterSummary,
        proposalId: proposal.proposalId,
        ...(createdTask?.id ? { taskId: createdTask.id } : {}),
      });

      const [freshTasks, freshLogs] = await Promise.all([
        loadScheduledTasks(deps),
        loadAutomationLogs(deps),
      ]);

      return res.json({
        success: true,
        resultMessage,
        order: updatedOrder,
        product: updatedProduct,
        task: createdTask,
        storeStatus: updatedStoreStatus,
        tasks: freshTasks,
        logs: freshLogs,
        logEntry,
      });
    } catch (err: any) {
      const errMsg = String(err?.message || 'Failed to execute confirmed action.');
      await appendAutomationLog(deps, {
        commandText: proposal.commandText,
        intent: proposal.intent,
        actionType: proposal.actionType,
        actor: 'Playnix AI',
        status: 'failed',
        summary: `Execution failed: ${errMsg}`,
        targetType: proposal.targetType,
        targetId: proposal.targetId,
        proposalId: proposal.proposalId,
      });
      return res.status(500).json({ error: errMsg });
    }
  });

  // Cancel / Reject Pending Proposal (Owner Portal protected)
  app.post('/api/owner/ai/reject-proposal', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;
    const proposalId = String(req.body?.proposalId || '').trim();
    const proposal = proposalId ? pendingProposals.get(proposalId) : null;
    if (proposal && proposal.status === 'pending') {
      proposal.status = 'cancelled';
      proposal.consumed = true;
      await appendAutomationLog(deps, {
        commandText: proposal.commandText,
        intent: proposal.intent,
        actionType: proposal.actionType,
        actor: 'Owner',
        status: 'cancelled',
        summary: `Owner cancelled proposed action: ${proposal.summary}`,
        targetType: proposal.targetType,
        targetId: proposal.targetId,
        proposalId: proposal.proposalId,
      });
    }
    return res.json({ success: true, logs: await loadAutomationLogs(deps) });
  });

  // Scheduled Tasks Management Routes (Owner Portal protected)
  app.post('/api/owner/ai/tasks/list', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;
    const { tasks } = await evaluateAndRunDueTasks(deps, 'owner');
    const settings = await loadLiveSettingsConfig(deps, true);
    return res.json({
      success: true,
      tasks,
      storeStatus: computeStoreOrderingStatusFromSettings(settings),
      storeOpeningHours: settings.storeOpeningHours || null,
    });
  });

  app.post('/api/owner/ai/tasks/run-due', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;
    const { executedCount, tasks } = await evaluateAndRunDueTasks(deps, 'owner');
    const settings = await loadLiveSettingsConfig(deps, true);
    return res.json({
      success: true,
      executedCount,
      tasks,
      logs: await loadAutomationLogs(deps),
      storeStatus: computeStoreOrderingStatusFromSettings(settings),
    });
  });

  app.post('/api/owner/ai/tasks/toggle', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;
    const taskId = String(req.body?.taskId || '').trim();
    const tasks = await loadScheduledTasks(deps);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return res.status(404).json({ error: 'Scheduled task not found.' });

    const nextStatus: AiScheduledTask['status'] =
      task.status === 'paused' ? 'pending' : 'paused';
    const updated: AiScheduledTask = {
      ...task,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    await saveScheduledTask(deps, updated);

    if (task.scheduleType === 'daily_window' && task.actionType === 'set_store_hours') {
      const cfg = await loadLiveSettingsConfig(deps, true);
      if (cfg.storeOpeningHours) {
        await saveStoreConfigUpdates(deps, {
          storeOpeningHours: {
            ...cfg.storeOpeningHours,
            autoEnforce: nextStatus === 'pending',
            updatedAt: new Date().toISOString(),
          },
        });
      }
    }

    await appendAutomationLog(deps, {
      intent: 'task_management',
      actionType: task.actionType,
      actor: 'Owner',
      status: 'executed',
      summary: `${nextStatus === 'paused' ? 'Paused' : 'Resumed'} scheduled automation "${task.title}".`,
      taskId: task.id,
    });
    const settings = await loadLiveSettingsConfig(deps, true);
    return res.json({
      success: true,
      task: updated,
      tasks: await loadScheduledTasks(deps),
      logs: await loadAutomationLogs(deps),
      storeStatus: computeStoreOrderingStatusFromSettings(settings),
    });
  });

  app.post('/api/owner/ai/tasks/update', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;
    const { taskId, timeOfDayIST, runAtISTDate, windowStartIST, windowEndIST, title } = req.body || {};
    const tasks = await loadScheduledTasks(deps);
    const task = tasks.find((t) => t.id === String(taskId || '').trim());
    if (!task) return res.status(404).json({ error: 'Scheduled task not found.' });

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const updated: AiScheduledTask = {
      ...task,
      ...(typeof title === 'string' && title.trim() ? { title: title.trim().slice(0, 180) } : {}),
      updatedAt: nowIso,
    };

    if (task.scheduleType === 'daily_window' && windowStartIST && windowEndIST) {
      updated.windowStartIST = String(windowStartIST);
      updated.windowEndIST = String(windowEndIST);
      updated.actionPayload = {
        ...(task.actionPayload || {}),
        openTimeIST: updated.windowStartIST,
        closeTimeIST: updated.windowEndIST,
        autoEnforce: true,
      };
      updated.title = `Daily Store Hours (${formatHHMM12h(updated.windowStartIST)} – ${formatHHMM12h(updated.windowEndIST)} IST)`;
      await saveStoreConfigUpdates(deps, {
        storeOpeningHours: {
          enabled: true,
          openTimeIST: updated.windowStartIST,
          closeTimeIST: updated.windowEndIST,
          autoEnforce: task.status === 'pending',
          updatedAt: nowIso,
        },
      });
    } else if (task.scheduleType === 'daily_at' && timeOfDayIST) {
      updated.timeOfDayIST = String(timeOfDayIST);
      updated.nextRunAt = computeNextRunAtForDailyTime(updated.timeOfDayIST, nowMs);
      updated.runAt = updated.nextRunAt;
      updated.lastExecutedDateIST = '';
    } else if (task.scheduleType === 'once' && (runAtISTDate || timeOfDayIST)) {
      const baseDate = runAtISTDate || getISTDateKeyForIso(task.runAt || nowIso) || getISTNowParts(nowMs).dateKey;
      const baseTime = timeOfDayIST || getISTNowParts(new Date(task.runAt || nowIso).getTime()).hhmm;
      const nextIso = istDateTimeToIso(baseDate, baseTime);
      updated.runAt = nextIso;
      updated.nextRunAt = nextIso;
      if (updated.status === 'completed' || updated.status === 'failed') {
        updated.status = 'pending';
      }
    }

    await saveScheduledTask(deps, updated);
    await appendAutomationLog(deps, {
      intent: 'task_management',
      actionType: updated.actionType,
      actor: 'Owner',
      status: 'executed',
      summary: `Updated schedule for "${updated.title}".`,
      taskId: updated.id,
    });
    const settings = await loadLiveSettingsConfig(deps, true);
    return res.json({
      success: true,
      task: updated,
      tasks: await loadScheduledTasks(deps),
      logs: await loadAutomationLogs(deps),
      storeStatus: computeStoreOrderingStatusFromSettings(settings),
    });
  });

  app.post('/api/owner/ai/tasks/delete', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;
    const taskId = String(req.body?.taskId || '').trim();
    const tasks = await loadScheduledTasks(deps);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return res.status(404).json({ error: 'Scheduled task not found.' });

    const cancelled: AiScheduledTask = {
      ...task,
      status: 'cancelled',
      updatedAt: new Date().toISOString(),
    };
    await saveScheduledTask(deps, cancelled);

    if (task.scheduleType === 'daily_window' && task.actionType === 'set_store_hours') {
      await saveStoreConfigUpdates(deps, {
        storeOpeningHours: {
          enabled: false,
          openTimeIST: task.windowStartIST || '10:00',
          closeTimeIST: task.windowEndIST || '20:00',
          autoEnforce: false,
          updatedAt: new Date().toISOString(),
        },
      });
    }

    await appendAutomationLog(deps, {
      intent: 'task_management',
      actionType: task.actionType,
      actor: 'Owner',
      status: 'cancelled',
      summary: `Cancelled scheduled automation "${task.title}".`,
      taskId: task.id,
    });
    const settings = await loadLiveSettingsConfig(deps, true);
    return res.json({
      success: true,
      tasks: await loadScheduledTasks(deps),
      logs: await loadAutomationLogs(deps),
      storeStatus: computeStoreOrderingStatusFromSettings(settings),
    });
  });

  // Activity Audit Logs Endpoint (Owner Portal protected)
  app.post('/api/owner/ai/logs', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;
    const logs = await loadAutomationLogs(deps);
    return res.json({ success: true, logs });
  });

  // Direct Store Ordering Controls Endpoint (Owner Portal protected)
  app.post('/api/owner/store-ordering', async (req, res) => {
    if (!deps.requireOwnerAuth(req, res)) return;
    const body = req.body || {};
    const nowIso = new Date().toISOString();
    const updates: Record<string, any> = { orderingUpdatedAt: nowIso };
    let summary = 'Updated store ordering settings.';

    if (typeof body.orderingEnabled === 'boolean') {
      updates.orderingEnabled = body.orderingEnabled;
      const mins = Number(body.durationMinutes);
      updates.orderingPausedUntil =
        !body.orderingEnabled && Number.isFinite(mins) && mins > 0
          ? new Date(Date.now() + mins * 60_000).toISOString()
          : null;
      updates.orderingDisabledReason = body.orderingEnabled
        ? ''
        : String(body.reason || '').trim().slice(0, 280) ||
          'Ordering is temporarily paused by the store owner.';
      summary = body.orderingEnabled
        ? 'Store ordering manually enabled.'
        : updates.orderingPausedUntil
        ? `Store ordering paused until ${formatISTReadable(updates.orderingPausedUntil)}.`
        : 'Store ordering manually paused.';
    }

    if (body.storeOpeningHours && typeof body.storeOpeningHours === 'object') {
      updates.storeOpeningHours = {
        enabled: body.storeOpeningHours.enabled !== false,
        openTimeIST: String(body.storeOpeningHours.openTimeIST || '10:00'),
        closeTimeIST: String(body.storeOpeningHours.closeTimeIST || '20:00'),
        autoEnforce: body.storeOpeningHours.autoEnforce !== false,
        ...(body.storeOpeningHours.closedMessage
          ? { closedMessage: String(body.storeOpeningHours.closedMessage).trim().slice(0, 280) }
          : {}),
        updatedAt: nowIso,
      };
      summary = updates.storeOpeningHours.autoEnforce
        ? `Store opening hours set to ${formatHHMM12h(updates.storeOpeningHours.openTimeIST)} – ${formatHHMM12h(updates.storeOpeningHours.closeTimeIST)} IST.`
        : 'Store opening hours enforcement turned off.';
    }

    const resSave = await saveStoreConfigUpdates(deps, updates);
    await appendAutomationLog(deps, {
      intent: 'store_ordering_control',
      actionType: 'set_ordering_enabled',
      actor: 'Owner',
      status: 'executed',
      summary,
      targetType: 'store',
      targetId: 'store_config',
    });
    return res.json({
      success: true,
      storeStatus: computeStoreOrderingStatusFromSettings(resSave.settings),
      storeOpeningHours: resSave.settings.storeOpeningHours || null,
      logs: await loadAutomationLogs(deps),
    });
  });
}
