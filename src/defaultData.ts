export interface Product {
  id: string;
  slug?: string;
  name: string;
  price: number;
  category: string;
  description: string;
  highlights?: string[];
  imageUrl: string;
  imageUrls: string[];
  available: boolean;
  createdAt: string;
  photoCount?: number;
  isSummaryOnly?: boolean;
}

export type OrderRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type OrderVerificationDecision =
  | 'auto_approved'
  | 'pending_review'
  | 'approved'
  | 'clarification_requested'
  | 'rejected';

export type OrderRecommendedAction = 'Approve' | 'Verify Details' | 'Hold & Review';

export interface OrderFlaggedField {
  field: string;
  suspiciousValue: string;
  reason: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface OrderAuditEntry {
  action: string;
  actor: 'Playnix AI' | 'Owner' | 'Customer';
  riskLevel?: OrderRiskLevel;
  note?: string;
  at: string;
}

export interface OrderAiVerification {
  riskLevel: OrderRiskLevel;
  decisionStatus: OrderVerificationDecision;
  confidence: number;
  recommendedAction: OrderRecommendedAction;
  summaryReason: string;
  flaggedFields: OrderFlaggedField[];
  inspectedBy: 'rules' | 'gemini_ai';
  modelUsed?: string;
  inspectedAt: string;
  ownerDecisionAt?: string;
  ownerDecisionNote?: string;
  clarificationMessage?: string;
  customerClarificationReply?: string;
  customerClarifiedAt?: string;
  auditHistory?: OrderAuditEntry[];
}

export type OrderPaymentStatus =
  | 'Pending'
  | 'Payment Pending'
  | 'Payment Verification Pending'
  | 'Verification Pending'
  | 'Payment Confirmed'
  | 'Payment Rejected'
  | 'Paid'
  | 'Failed'
  | 'Awaiting Confirmation'
  | 'Refunded';

export type UpiAppReturnStatus =
  | 'NOT_LAUNCHED'
  | 'LAUNCHED'
  | 'SUCCESS'
  | 'FAILURE'
  | 'CANCELLED'
  | 'INCONCLUSIVE'
  | 'MANUAL_CONFIRMATION';

export interface OrderUpiPaymentDetails {
  upiId: string;
  payeeName: string;
  transactionRef: string;
  amount: number;
  upiUri?: string;
  appReturnStatus: UpiAppReturnStatus;
  appReturnMessage?: string;
  upiTxnId?: string;
  upiApprovalRef?: string;
  upiResponseCode?: string;
  upiAppName?: string;
  upiResponseRaw?: string;
  launchedAt?: string;
  returnedAt?: string;
  submittedAt?: string;
  verifiedAt?: string;
  verifiedBy?: string;
  rejectionReason?: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  productImage: string;
  category?: string;
  quantity: number;
  price: number;
  originalPrice?: number;
  subtotal: number;
  colour?: string;
  cartItemId?: string;
  isRescueDeal?: boolean;
  rescueDealId?: string;
  rescueCondition?: string;
  isScheduledOffer?: boolean;
  scheduledOfferId?: string;
  isCampaignDiscount?: boolean;
  campaignId?: string;
  campaignName?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  mode: 'Child' | 'Adult';
  productId: string;
  productName: string;
  productImageUrl: string;
  price: number;
  quantity?: number;
  unitPrice?: number;
  items?: OrderItem[];
  subtotal?: number;
  deliveryFee?: number;
  totalQuantity?: number;
  itemCount?: number;
  isCombinedCartOrder?: boolean;
  paymentMethod?: string;
  paymentStatus?: OrderPaymentStatus;
  paymentVerified?: boolean;
  paymentReference?: string;
  upiPaymentDetails?: OrderUpiPaymentDetails;
  paymentVerifiedAt?: string;
  paymentVerifiedBy?: string;
  paymentRejectionReason?: string;
  idempotencyKey?: string;
  name: string;
  studentClass: string;
  section: string;
  phone: string;
  address: string;
  note: string;
  status: string;
  createdAt: string;
  updatedAt?: string;
  paymentRecipientName?: string;
  paymentRecipientClass?: string;
  paymentRecipientSection?: string;
  ownerNote?: string;
  queuePosition?: number | null;
  peopleAhead?: number;
  colour?: string;
  customerDeleted?: boolean;
  isRescueDeal?: boolean;
  rescueDealId?: string;
  rescueCondition?: string;
  isScheduledOffer?: boolean;
  scheduledOfferId?: string;
  isCampaignDiscount?: boolean;
  campaignId?: string;
  campaignName?: string;
  originalPrice?: number;
  discountSaved?: number;
  deliveryDate?: string;
  updatedBy?: string;
  aiVerification?: OrderAiVerification;
  scratchReward?: OrderScratchReward;
}

export interface OrderScratchReward {
  cardId: string;
  dateKey: string;
  rewardId: string;
  rewardName: string;
  rewardDescription: string;
  attachedAt: string;
}

export interface ScratchRewardItem {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DailyScratchCardStatus = 'available' | 'claimed' | 'expired' | 'no_active_rewards';

export interface CustomerScratchCardView {
  id: string;
  dateKey: string;
  slotNumber?: number;
  status: 'claimed';
  orderId: string;
  orderNumber: string;
  customerId: string;
  claimedAt: string;
  scratched: boolean;
  scratchedAt?: string;
  attached: boolean;
  attachedAt?: string;
  rewardName?: string;
  rewardDescription?: string;
}

export interface OwnerScratchCardRecord {
  id: string;
  dateKey: string;
  slotNumber?: number;
  status: DailyScratchCardStatus;
  orderId?: string;
  orderNumber?: string;
  customerId?: string;
  customerName?: string;
  claimedAt?: string;
  expiredAt?: string;
  reason?: string;
  scratched: boolean;
  scratchedAt?: string;
  attached: boolean;
  attachedAt?: string;
  rewardId?: string;
  rewardName?: string;
  rewardDescription?: string;
}

export interface OwnerScratchWinOverview {
  todayDateKey: string;
  timezone: 'Asia/Kolkata';
  maxActiveRewards: number;
  counts: {
    totalConfigured: number;
    enabled: number;
    disabled: number;
  };
  rewards: ScratchRewardItem[];
  todayCard: OwnerScratchCardRecord;
  todayCards?: OwnerScratchCardRecord[];
  todayAuthorizedTotal?: number;
  todayClaimedCount?: number;
  canAddScratch?: boolean;
  hasPendingExtraScratch?: boolean;
  history: OwnerScratchCardRecord[];
}

export function compactOrderImageForStorage(img?: string, maxLen = 140000): string {
  const s = String(img || '').trim();
  if (!s) return '';
  if (!s.startsWith('data:')) return s.slice(0, 1000);
  if (s.length <= maxLen) return s;
  return '';
}

export function summarizeCombinedOrderName(
  items: Array<{ productName?: string; title?: string; name?: string }>
): string {
  const cleanNames = items
    .map((i) => String(i.productName || i.title || i.name || '').trim())
    .filter(Boolean);
  if (cleanNames.length === 0) return 'Playnix Toy Order';
  if (cleanNames.length === 1) return cleanNames[0].slice(0, 195);
  const suffix = ` + ${cleanNames.length - 1} more`;
  const maxFirst = Math.max(20, 195 - suffix.length);
  const first =
    cleanNames[0].length > maxFirst
      ? `${cleanNames[0].slice(0, maxFirst - 1).trim()}…`
      : cleanNames[0];
  return `${first}${suffix}`;
}

export function normalizeOrderPaymentStatus(
  order: Partial<Order> | null | undefined
): OrderPaymentStatus {
  if (!order) return 'Pending';
  const raw = String(order.paymentStatus || '').trim();
  if (raw === 'Verification Pending' || raw === 'Payment Verification Pending') {
    return 'Payment Verification Pending';
  }
  if (
    raw === 'Payment Pending' ||
    raw === 'Payment Confirmed' ||
    raw === 'Payment Rejected' ||
    raw === 'Paid' ||
    raw === 'Pending' ||
    raw === 'Failed' ||
    raw === 'Awaiting Confirmation' ||
    raw === 'Refunded'
  ) {
    return raw;
  }
  if (order.paymentVerified === true) {
    return order.mode === 'Adult' ? 'Payment Confirmed' : 'Paid';
  }
  const statusLower = String(order.status || '').trim().toLowerCase();
  if (statusLower === 'payment pending') return 'Payment Pending';
  if (statusLower === 'verification pending' || statusLower === 'payment verification pending') {
    return 'Payment Verification Pending';
  }
  if (statusLower === 'payment confirmed' || statusLower === 'preparing your order') {
    return 'Payment Confirmed';
  }
  if (statusLower === 'payment rejected') return 'Payment Rejected';
  if (statusLower === 'cancelled' || statusLower === 'rejected') return 'Failed';
  if (order.paymentRecipientName && order.paymentRecipientName.trim()) {
    return 'Paid';
  }
  if (statusLower === 'delivered') return 'Paid';
  if (statusLower === 'confirmed' || statusLower === 'preparing' || statusLower === 'ready') {
    return 'Awaiting Confirmation';
  }
  return order.mode === 'Adult' ? 'Payment Pending' : 'Pending';
}

export function getNormalizedOrderItems(
  order: Partial<Order> | null | undefined,
  fallbackProducts: Product[] = []
): OrderItem[] {
  if (!order) return [];
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items
      .filter((it) => it && (it.productId || it.productName))
      .map((it) => {
        const qty = Math.max(1, Math.round(Number(it.quantity) || 1));
        const unitPrice = Math.max(0, Math.round((Number(it.price) || 0) * 100) / 100);
        const subtotal =
          typeof it.subtotal === 'number' && Number.isFinite(it.subtotal) && it.subtotal >= 0
            ? Math.round(it.subtotal * 100) / 100
            : Math.round(unitPrice * qty * 100) / 100;
        const catalogMatch = fallbackProducts.find((p) => p.id === it.productId);
        const productImage =
          String(it.productImage || '').trim() ||
          String(catalogMatch?.imageUrl || '').trim() ||
          (order.productId === it.productId ? String(order.productImageUrl || '').trim() : '');
        return {
          productId: String(it.productId || ''),
          productName: String(it.productName || catalogMatch?.name || 'Playnix Toy'),
          productImage,
          category: it.category || catalogMatch?.category,
          quantity: qty,
          price: unitPrice,
          originalPrice:
            typeof it.originalPrice === 'number' && Number.isFinite(it.originalPrice)
              ? it.originalPrice
              : undefined,
          subtotal,
          colour: it.colour || undefined,
          cartItemId: it.cartItemId || undefined,
          isRescueDeal: Boolean(it.isRescueDeal),
          rescueDealId: it.rescueDealId || undefined,
          rescueCondition: it.rescueCondition || undefined,
          isScheduledOffer: Boolean(it.isScheduledOffer),
          scheduledOfferId: it.scheduledOfferId || undefined,
          isCampaignDiscount: Boolean(it.isCampaignDiscount),
          campaignId: it.campaignId || undefined,
          campaignName: it.campaignName || undefined,
        };
      });
  }

  const qty = Math.max(1, Math.round(Number(order.quantity) || 1));
  const total = Math.max(0, Number(order.price) || 0);
  const unitPrice =
    typeof order.unitPrice === 'number' && Number.isFinite(order.unitPrice) && order.unitPrice >= 0
      ? order.unitPrice
      : Math.round((total / qty) * 100) / 100;
  const catalogMatch = fallbackProducts.find((p) => p.id === order.productId);

  return [
    {
      productId: String(order.productId || ''),
      productName: String(order.productName || catalogMatch?.name || 'Playnix Toy'),
      productImage: String(order.productImageUrl || catalogMatch?.imageUrl || '').trim(),
      category: catalogMatch?.category,
      quantity: qty,
      price: unitPrice,
      originalPrice:
        typeof order.originalPrice === 'number' && Number.isFinite(order.originalPrice)
          ? order.originalPrice
          : undefined,
      subtotal: Math.round(total * 100) / 100,
      colour: order.colour || undefined,
      isRescueDeal: Boolean(order.isRescueDeal),
      rescueDealId: order.rescueDealId || undefined,
      rescueCondition: order.rescueCondition || undefined,
      isScheduledOffer: Boolean(order.isScheduledOffer),
      scheduledOfferId: order.scheduledOfferId || undefined,
      isCampaignDiscount: Boolean(order.isCampaignDiscount),
      campaignId: order.campaignId || undefined,
      campaignName: order.campaignName || undefined,
    },
  ];
}

export function calculateCombinedCheckoutTotals(
  items: Array<{ price: number; originalPrice?: number; quantity: number }>,
  deliveryFee = 0
): {
  subtotal: number;
  originalSubtotal: number;
  discountSaved: number;
  deliveryFee: number;
  total: number;
  totalQuantity: number;
  itemCount: number;
} {
  let subtotal = 0;
  let originalSubtotal = 0;
  let totalQuantity = 0;

  for (const item of items) {
    const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
    const unit = Math.max(0, Number(item.price) || 0);
    const orig =
      typeof item.originalPrice === 'number' && item.originalPrice > unit
        ? item.originalPrice
        : unit;
    subtotal += unit * qty;
    originalSubtotal += orig * qty;
    totalQuantity += qty;
  }

  const safeDelivery = Math.max(0, Number(deliveryFee) || 0);
  subtotal = Math.round(subtotal * 100) / 100;
  originalSubtotal = Math.round(originalSubtotal * 100) / 100;
  const discountSaved = Math.max(0, Math.round((originalSubtotal - subtotal) * 100) / 100);
  const total = Math.max(0, Math.round((subtotal + safeDelivery) * 100) / 100);

  return {
    subtotal,
    originalSubtotal,
    discountSaved,
    deliveryFee: safeDelivery,
    total,
    totalQuantity,
    itemCount: items.length,
  };
}

export interface Suggestion {
  id: string;
  suggestion: string;
  createdAt: string;
}

export interface RescueDeal {
  id: string;
  productId?: string;
  title: string;
  originalPrice: number;
  dealPrice: number;
  condition: string;
  description: string;
  imageUrl: string;
  imageUrls?: string[];
  colour?: string;
  claimed: boolean;
  status: 'available' | 'claimed';
  claimedAt?: string;
  claimedByOrder?: string;
  claimedByCustomer?: string;
  deleted?: boolean;
  createdAt: string;
}

export interface ScheduledOffer {
  id: string;
  productId: string;
  productName: string;
  productImageUrl?: string;
  productCategory?: string;
  title: string;
  originalPrice: number;
  discountedPrice: number;
  startAt: string; // ISO 8601 string
  endAt: string;   // ISO 8601 string
  status: 'Scheduled' | 'Active' | 'Expired' | 'Cancelled' | 'Draft' | 'Completed';
  isDraft?: boolean;
  cancelled?: boolean;
  claimed?: boolean;
  claimedAt?: string;
  claimedByOrder?: string;
  claimedByCustomer?: string;
  deleted?: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export type OfferComputedStatus = 'Scheduled' | 'Active' | 'Expired' | 'Cancelled' | 'Draft' | 'Completed';

/**
 * Computes offer status dynamically based on current timestamp (default Date.now()).
 * Ensures offers activate and expire automatically without dashboard dependency.
 */
export function computeOfferStatus(
  offer: ScheduledOffer,
  nowMs: number = Date.now()
): OfferComputedStatus {
  if (offer.deleted) return 'Cancelled';
  if (offer.isDraft) return 'Draft';
  if (offer.cancelled || offer.status === 'Cancelled') return 'Cancelled';
  if (offer.claimed || offer.status === 'Completed') return 'Completed';

  const startMs = new Date(offer.startAt).getTime();
  const endMs = new Date(offer.endAt).getTime();

  if (isNaN(startMs) || isNaN(endMs)) return 'Scheduled';
  if (nowMs < startMs) return 'Scheduled';
  if (nowMs >= startMs && nowMs <= endMs) return 'Active';
  return 'Expired';
}

/**
 * Formats date/time in India Standard Time (Asia/Kolkata).
 */
export function formatInIST(dateStrOrMs: string | number): string {
  try {
    const d = new Date(dateStrOrMs);
    if (isNaN(d.getTime())) return String(dateStrOrMs);
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d) + ' IST';
  } catch {
    return String(dateStrOrMs);
  }
}

/**
 * Returns formatted countdown remaining until endAt in Asia/Kolkata context.
 */
export function formatTimeRemaining(endAt: string, nowMs: number = Date.now()): {
  formatted: string;
  isExpired: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
} {
  const endMs = new Date(endAt).getTime();
  const diff = endMs - nowMs;
  if (diff <= 0 || isNaN(diff)) {
    return { formatted: '00h 00m 00s', isExpired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  let formatted = '';
  if (days > 0) {
    formatted = `${days}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  } else {
    formatted = `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }
  return { formatted, isExpired: false, days, hours, minutes, seconds };
}

/* =========================================================================
   FESTIVAL-WIDE DISCOUNT CAMPAIGN SYSTEM
   ========================================================================= */

export type CampaignDiscountType = 'percentage' | 'fixed';
export type CampaignTargetScope = 'all' | 'categories' | 'products';
export type CampaignStatus = 'Scheduled' | 'Active' | 'Expired' | 'Cancelled' | 'Draft';

export interface DiscountCampaign {
  id: string;
  name: string;                         // e.g. "Diwali Dhamaka Sale", "Christmas Joy Fest"
  description: string;                  // Short promotional description
  bannerImageUrl: string;               // Preset ID or custom image URL
  discountType: CampaignDiscountType;   // 'percentage' (%) or 'fixed' (₹)
  discountValue: number;                // e.g. 20 (20%) or 50 (₹50)
  targetScope: CampaignTargetScope;     // 'all' | 'categories' | 'products'
  targetCategories?: string[];          // List of category names when targetScope === 'categories'
  targetProductIds?: string[];          // List of product IDs when targetScope === 'products'
  startAt: string;                      // ISO 8601 string
  endAt: string;                        // ISO 8601 string
  status: CampaignStatus;
  isDraft?: boolean;
  cancelled?: boolean;
  deleted?: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  autoIncludeNewProducts?: boolean;     // For targetScope === 'all', automatically include new products
  allowConflictOverride?: boolean;      // Owner acknowledged non-stacking overlap
  totalOrdersCount?: number;            // Orders placed under this campaign
  totalRevenue?: number;                // Sales revenue generated
}

export interface CampaignConflict {
  conflictingCampaignId: string;
  conflictingCampaignName: string;
  campaignId?: string;
  campaignName?: string;
  conflictingCampaignStatus: CampaignStatus;
  startAt: string;
  endAt: string;
  conflictingProductIds: string[];
  conflictingProductNames: string[];
}

/**
 * Returns any products that this campaign targets based on its targetScope,
 * targetCategories, targetProductIds, and all products in the catalogue.
 */
export function getCampaignTargetProductIds(
  campaign: {
    targetScope: CampaignTargetScope;
    targetCategories?: string[];
    targetProductIds?: string[];
    autoIncludeNewProducts?: boolean;
  },
  products: Product[]
): string[] {
  const eligibleProducts = products.filter((p) => p.available !== false);
  if (campaign.targetScope === 'all') {
    return eligibleProducts.map((p) => p.id);
  }
  if (campaign.targetScope === 'categories') {
    const cats = new Set(campaign.targetCategories || []);
    return eligibleProducts
      .filter((p) => cats.has(p.category || 'General toys') || cats.has(p.category || 'Other'))
      .map((p) => p.id);
  }
  if (campaign.targetScope === 'products') {
    const ids = new Set(campaign.targetProductIds || []);
    return eligibleProducts.filter((p) => ids.has(p.id)).map((p) => p.id);
  }
  return [];
}

/**
 * Detects whether candidate campaign dates overlap with an existing campaign's dates.
 */
export function doCampaignDatesOverlap(
  start1: string | number,
  end1: string | number,
  start2: string | number,
  end2: string | number
): boolean {
  const s1 = new Date(start1).getTime();
  const e1 = new Date(end1).getTime();
  const s2 = new Date(start2).getTime();
  const e2 = new Date(end2).getTime();

  if (isNaN(s1) || isNaN(e1) || isNaN(s2) || isNaN(e2)) return false;
  return s1 < e2 && e1 > s2;
}

/**
 * Detects conflicts between a candidate campaign and all other existing campaigns.
 * Only compares against Active or Scheduled campaigns (excluding cancelled, expired, drafts, and self).
 */
export function detectCampaignConflicts(
  candidate: {
    id?: string;
    targetScope: CampaignTargetScope;
    targetCategories?: string[];
    targetProductIds?: string[];
    startAt: string;
    endAt: string;
  },
  existingCampaigns: DiscountCampaign[],
  products: Product[],
  nowMs: number = Date.now()
): CampaignConflict[] {
  const candidateProductIds = new Set(getCampaignTargetProductIds(candidate, products));
  if (candidateProductIds.size === 0) return [];

  const conflicts: CampaignConflict[] = [];

  for (const other of existingCampaigns) {
    if (other.deleted || other.cancelled || other.isDraft) continue;
    if (candidate.id && other.id === candidate.id) continue;

    const status = computeCampaignStatus(other, nowMs);
    if (status !== 'Active' && status !== 'Scheduled') continue;

    // Check timeframe overlap
    if (!doCampaignDatesOverlap(candidate.startAt, candidate.endAt, other.startAt, other.endAt)) {
      continue;
    }

    // Check product overlap
    const otherProductIds = getCampaignTargetProductIds(other, products);
    const overlappingIds = otherProductIds.filter((id) => candidateProductIds.has(id));

    if (overlappingIds.length > 0) {
      const conflictingProductNames = overlappingIds
        .map((id) => products.find((p) => p.id === id)?.name || id)
        .slice(0, 10);

      conflicts.push({
        conflictingCampaignId: other.id,
        conflictingCampaignName: other.name,
        campaignId: other.id,
        campaignName: other.name,
        conflictingCampaignStatus: status,
        startAt: other.startAt,
        endAt: other.endAt,
        conflictingProductIds: overlappingIds,
        conflictingProductNames,
      });
    }
  }

  return conflicts;
}

export interface FestivalBannerPreset {
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  tagline: string;
  imageUrl: string;
  gradient: string;
  accentColor: string;
}

export const FESTIVAL_BANNER_PRESETS: FestivalBannerPreset[] = [
  {
    id: 'diwali',
    name: 'Diwali Dhamaka Sale',
    subtitle: 'Festival of lights, happiness & exclusive toy surprises!',
    badge: '🪔 DIWALI DHAMAKA',
    tagline: '🪔 DIWALI DHAMAKA SALE',
    imageUrl: 'https://images.unsplash.com/photo-1576405748404-b4da79bc429e?auto=format&fit=crop&w=1200&q=80',
    gradient: 'linear-gradient(135deg, #78350f 0%, #b45309 45%, #f59e0b 100%)',
    accentColor: '#f59e0b',
  },
  {
    id: 'christmas',
    name: 'Christmas Joy Fest',
    subtitle: 'Santa\'s secret toy workshop delivered straight to you!',
    badge: '🎄 CHRISTMAS SALE',
    tagline: '🎄 CHRISTMAS JOY FEST',
    imageUrl: 'https://images.unsplash.com/photo-1543258103-a62bd96b300b?auto=format&fit=crop&w=1200&q=80',
    gradient: 'linear-gradient(135deg, #14532d 0%, #16a34a 50%, #991b1b 100%)',
    accentColor: '#ef4444',
  },
  {
    id: 'newyear',
    name: 'New Year Toy Bonanza',
    subtitle: 'Celebrate the New Year with joyous discounts on every shelf!',
    badge: '✨ NEW YEAR BASH',
    tagline: '✨ NEW YEAR BONANZA',
    imageUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1200&q=80',
    gradient: 'linear-gradient(135deg, #1e1b4b 0%, #4338ca 50%, #7c3aed 100%)',
    accentColor: '#8b5cf6',
  },
  {
    id: 'carnival',
    name: 'Mega Playnix Carnival',
    subtitle: 'Step right up! Special limited-time playtime festival!',
    badge: '🎪 MEGA CARNIVAL',
    tagline: '🎪 PLAYNIX CARNIVAL',
    imageUrl: 'https://images.unsplash.com/photo-1513151233558-d860c5398176?auto=format&fit=crop&w=1200&q=80',
    gradient: 'linear-gradient(135deg, #831843 0%, #db2777 50%, #f59e0b 100%)',
    accentColor: '#ec4899',
  },
  {
    id: 'holi',
    name: 'Holi Colors of Joy',
    subtitle: 'Splash vibrant fun into every playroom with festive deals!',
    badge: '🎨 HOLI SPECIAL',
    tagline: '🎨 HOLI COLORS OF JOY',
    imageUrl: 'https://images.unsplash.com/photo-1520697830682-bbb6e85e2b0b?auto=format&fit=crop&w=1200&q=80',
    gradient: 'linear-gradient(135deg, #065f46 0%, #0d9488 50%, #0284c7 100%)',
    accentColor: '#06b6d4',
  },
  {
    id: 'weekend',
    name: 'Super Weekend Saver',
    subtitle: 'Grab top trending toys at unbeatable weekend promotional prices!',
    badge: '⚡ FLASH SALE',
    tagline: '⚡ FLASH SALE EVENT',
    imageUrl: 'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=1200&q=80',
    gradient: 'linear-gradient(135deg, #312e81 0%, #4f46e5 50%, #06b6d4 100%)',
    accentColor: '#6366f1',
  },
];

/**
 * Computes campaign status dynamically based on current timestamp (default Date.now()).
 * Ensures campaigns activate and expire automatically without dashboard dependency.
 */
export function computeCampaignStatus(
  campaign: DiscountCampaign,
  nowMs: number = Date.now()
): CampaignStatus {
  if (campaign.deleted) return 'Cancelled';
  if (campaign.isDraft) return 'Draft';
  if (campaign.cancelled || campaign.status === 'Cancelled') return 'Cancelled';

  const startMs = new Date(campaign.startAt).getTime();
  const endMs = new Date(campaign.endAt).getTime();

  if (isNaN(startMs) || isNaN(endMs)) return 'Scheduled';
  if (nowMs < startMs) return 'Scheduled';
  if (nowMs >= startMs && nowMs <= endMs) return 'Active';
  return 'Expired';
}

export interface ProductDiscountInfo {
  isDiscounted: boolean;
  hasDiscount: boolean;
  originalPrice: number;
  discountedPrice: number;
  discountAmount: number;
  savingsPerUnit: number;
  discountPercent: number;
  discountType?: CampaignDiscountType;
  discountValue?: number;
  campaignId?: string;
  campaignName?: string;
  discountLabel?: string;
}

/**
 * Calculates the active promotional discount for a product.
 * Selects the best/highest discount if multiple campaigns apply (no unfair stacking),
 * guarantees prices never drop below ₹1, and never alters original product data.
 */
export function calculateProductDiscount(
  product: Product,
  activeCampaigns: DiscountCampaign[]
): ProductDiscountInfo {
  const originalPrice = product.price || 0;
  if (!activeCampaigns || activeCampaigns.length === 0 || originalPrice <= 0) {
    return {
      isDiscounted: false,
      hasDiscount: false,
      originalPrice,
      discountedPrice: originalPrice,
      discountAmount: 0,
      savingsPerUnit: 0,
      discountPercent: 0,
    };
  }

  let bestDiscountAmount = 0;
  let bestCampaign: DiscountCampaign | null = null;
  let bestDiscountedPrice = originalPrice;

  for (const campaign of activeCampaigns) {
    if (campaign.isDraft || campaign.cancelled || campaign.deleted) continue;

    let isEligible = false;
    if (campaign.targetScope === 'all') {
      isEligible = true;
    } else if (campaign.targetScope === 'categories') {
      if (campaign.targetCategories && campaign.targetCategories.includes(product.category)) {
        isEligible = true;
      }
    } else if (campaign.targetScope === 'products') {
      if (campaign.targetProductIds && campaign.targetProductIds.includes(product.id)) {
        isEligible = true;
      }
    }

    if (!isEligible) continue;

    let discount = 0;
    if (campaign.discountType === 'percentage') {
      discount = Math.round((originalPrice * campaign.discountValue) / 100);
    } else {
      discount = Math.round(campaign.discountValue);
    }

    // Never drop below 1 rupee
    discount = Math.min(originalPrice - 1, Math.max(0, discount));
    const finalPrice = originalPrice - discount;

    if (discount > bestDiscountAmount) {
      bestDiscountAmount = discount;
      bestCampaign = campaign;
      bestDiscountedPrice = finalPrice;
    }
  }

  if (bestDiscountAmount > 0 && bestCampaign) {
    const discountPercent = Math.round((bestDiscountAmount / originalPrice) * 100);
    const discountLabel =
      bestCampaign.discountType === 'percentage'
        ? `${bestCampaign.discountValue}% OFF`
        : `₹${bestCampaign.discountValue} OFF`;

    return {
      isDiscounted: true,
      hasDiscount: true,
      originalPrice,
      discountedPrice: bestDiscountedPrice,
      discountAmount: bestDiscountAmount,
      savingsPerUnit: bestDiscountAmount,
      discountPercent,
      discountType: bestCampaign.discountType,
      discountValue: bestCampaign.discountValue,
      campaignId: bestCampaign.id,
      campaignName: bestCampaign.name,
      discountLabel,
    };
  }

  return {
    isDiscounted: false,
    hasDiscount: false,
    originalPrice,
    discountedPrice: originalPrice,
    discountAmount: 0,
    savingsPerUnit: 0,
    discountPercent: 0,
  };
}

export function getStoredDiscountCampaigns(): DiscountCampaign[] {
  try {
    const raw = localStorage.getItem('toynest_discount_campaigns');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredDiscountCampaigns(campaigns: DiscountCampaign[]) {
  try {
    localStorage.setItem('toynest_discount_campaigns', JSON.stringify(campaigns));
  } catch {}
}

export interface MoneyAdjustmentItem {
  id: string;
  type: 'add' | 'subtract';
  amount: number;
  note?: string;
  createdAt: string;
}

export const DEFAULT_RESCUE_DEALS: RescueDeal[] = [
  {
    id: "deal_spider_noir_special",
    productId: "78291ec9-cf52-4df8-ab72-7d4c0ab2d082",
    title: "Spider-Noir Sitting on Ledge Figure (Open Box Special)",
    originalPrice: 79,
    dealPrice: 49,
    condition: "Open Box - Single piece only",
    description: "Display showcase unit in pristine mint condition. Box opened for inspection. Only 1 available at this special rescue price!",
    imageUrl: "/toys/toy-78291ec9-1.jpg",
    imageUrls: ["/toys/toy-78291ec9-1.jpg", "/toys/toy-78291ec9-2.jpg"],
    colour: "Black",
    claimed: false,
    status: "available",
    createdAt: "2026-10-20T10:00:00.000Z"
  },
  {
    id: "deal_roman_battleship_clearance",
    productId: "8b48e410-debe-4755-a99b-8915fcb5b939",
    title: "Roman Battleship Kit Card (Clearance Deal)",
    originalPrice: 69,
    dealPrice: 39,
    condition: "Last unit - special clearance",
    description: "Complete unbuilt kit card. Packaging has slight transit crease, contents 100% brand new and pristine.",
    imageUrl: "/toys/toy-8b48e410-1.jpg",
    imageUrls: ["/toys/toy-8b48e410-1.jpg", "/toys/toy-8b48e410-2.jpg"],
    colour: "Grey",
    claimed: false,
    status: "available",
    createdAt: "2026-10-20T10:05:00.000Z"
  }
];

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: "40ba4ba9-6434-4a5b-837a-c7a582847205",
    name: "Ferrari F40 & Competizion kit card",
    price: 79,
    category: "Cars",
    available: true,
    createdAt: "2026-10-17T13:01:36.978Z",
    description: "",
    imageUrl: "/toys/toy-40ba4ba9-1.jpg",
    imageUrls: [
      "/toys/toy-40ba4ba9-1.jpg",
      "/toys/toy-40ba4ba9-2.jpg",
      "/toys/toy-40ba4ba9-3.jpg",
      "/toys/toy-40ba4ba9-4.jpg"
    ]
  },
  {
    id: "78291ec9-cf52-4df8-ab72-7d4c0ab2d082",
    name: "Spider-Noir Sitting on Ledge Figure | Spiderman",
    price: 79,
    category: "Action figure",
    available: true,
    createdAt: "2026-10-19T05:43:34.974Z",
    description: "",
    imageUrl: "/toys/toy-78291ec9-1.jpg",
    imageUrls: [
      "/toys/toy-78291ec9-1.jpg",
      "/toys/toy-78291ec9-2.jpg",
      "/toys/toy-78291ec9-3.jpg"
    ]
  },
  {
    id: "7db6d4d5-075a-4953-9ed7-2aa46422f116",
    name: "Mini flower pot",
    price: 49,
    category: "Decorative",
    available: true,
    createdAt: "2026-10-17T03:52:43.766Z",
    description: "",
    imageUrl: "/toys/toy-7db6d4d5-1.jpg",
    imageUrls: [
      "/toys/toy-7db6d4d5-1.jpg",
      "/toys/toy-7db6d4d5-2.jpg"
    ]
  },
  {
    id: "8b48e410-debe-4755-a99b-8915fcb5b939",
    name: "Roman Battleship Kit Card",
    price: 69,
    category: "Decorative",
    available: true,
    createdAt: "2026-10-17T04:02:40.407Z",
    description: "",
    imageUrl: "/toys/toy-8b48e410-1.jpg",
    imageUrls: [
      "/toys/toy-8b48e410-1.jpg",
      "/toys/toy-8b48e410-2.jpg",
      "/toys/toy-8b48e410-3.jpg",
      "/toys/toy-8b48e410-4.jpg"
    ]
  },
  {
    id: "94189799-9004-4f29-ba0c-64fc8400619d",
    name: "Nissan 370z Kit Card",
    price: 79,
    category: "Cars",
    available: true,
    createdAt: "2026-10-17T04:04:14.938Z",
    description: "",
    imageUrl: "/toys/toy-94189799-1.jpg",
    imageUrls: [
      "/toys/toy-94189799-1.jpg",
      "/toys/toy-94189799-2.jpg",
      "/toys/toy-94189799-3.jpg",
      "/toys/toy-94189799-4.jpg"
    ]
  },
  {
    id: "f0acb428-9f95-4bab-94a5-6b57d2415b25",
    name: "Nissan GTR R34 Kit Card",
    price: 79,
    category: "Cars",
    available: true,
    createdAt: "2026-10-17T04:05:47.738Z",
    description: "",
    imageUrl: "/toys/toy-f0acb428-1.jpg",
    imageUrls: [
      "/toys/toy-f0acb428-1.jpg",
      "/toys/toy-f0acb428-2.jpg",
      "/toys/toy-f0acb428-3.jpg",
      "/toys/toy-f0acb428-4.jpg"
    ]
  }
];

export function getStoredDeletedRescueDealIds(): string[] {
  try {
    const raw = localStorage.getItem('toynest_deleted_rescue_deal_ids');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredDeletedRescueDealIds(ids: string[]): void {
  try {
    localStorage.setItem('toynest_deleted_rescue_deal_ids', JSON.stringify(ids));
  } catch {}
}

export function markRescueDealDeletedLocally(dealId: string): void {
  const current = getStoredDeletedRescueDealIds();
  if (!current.includes(dealId)) {
    saveStoredDeletedRescueDealIds([...current, dealId]);
  }
}

export function getStoredMoneyAdjustment(): number {
  try {
    const raw = localStorage.getItem('toynest_manual_money_adjustment');
    if (raw !== null && raw !== '') {
      const parsed = parseFloat(raw);
      if (!isNaN(parsed) && isFinite(parsed)) return parsed;
    }
  } catch {}
  return 0;
}

export function saveStoredMoneyAdjustment(val: number): void {
  try {
    localStorage.setItem('toynest_manual_money_adjustment', String(val));
  } catch {}
}

export function getStoredMoneyAdjustmentHistory(): MoneyAdjustmentItem[] {
  try {
    const raw = localStorage.getItem('toynest_money_adjustment_history');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredMoneyAdjustmentHistory(list: MoneyAdjustmentItem[]): void {
  try {
    localStorage.setItem('toynest_money_adjustment_history', JSON.stringify(list));
  } catch {}
}

export interface CartItem {
  id: string;
  customerId: string;
  customerName?: string;
  isGuest?: boolean;
  guestCode?: string;
  productId: string;
  productName: string;
  productImageUrl: string;
  category?: string;
  price: number;
  colour?: string;
  quantity: number;
  isRescueDeal?: boolean;
  rescueDealId?: string;
  isScheduledOffer?: boolean;
  scheduledOfferId?: string;
  addedAt: string;
  updatedAt?: string;
}

export function getStoredDeletedCartIds(customerId: string): string[] {
  if (!customerId) return [];
  try {
    const raw = localStorage.getItem(`playnix_cart_deleted_${customerId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
  } catch {}
  return [];
}

export function markCartItemDeletedLocally(customerId: string, itemId: string): void {
  if (!customerId || !itemId) return;
  try {
    const current = getStoredDeletedCartIds(customerId);
    if (!current.includes(itemId)) {
      localStorage.setItem(
        `playnix_cart_deleted_${customerId}`,
        JSON.stringify([...current.slice(-199), itemId])
      );
    }
  } catch {}
}

export function unmarkCartItemDeletedLocally(customerId: string, itemId: string): void {
  if (!customerId || !itemId) return;
  try {
    const current = getStoredDeletedCartIds(customerId);
    if (current.includes(itemId)) {
      localStorage.setItem(
        `playnix_cart_deleted_${customerId}`,
        JSON.stringify(current.filter((id) => id !== itemId))
      );
    }
  } catch {}
}

export function mergePermanentCartItems(
  customerId: string,
  localItems: CartItem[],
  cloudItems: CartItem[]
): {
  merged: CartItem[];
  missingInCloud: CartItem[];
  staleInCloudIds: string[];
} {
  const deletedSet = new Set(getStoredDeletedCartIds(customerId));
  const byId = new Map<string, CartItem>();
  const cloudIds = new Set<string>();
  const staleInCloudIds: string[] = [];

  for (const item of cloudItems) {
    if (!item || !item.id || !item.productId) continue;
    if (deletedSet.has(item.id)) {
      staleInCloudIds.push(item.id);
      continue;
    }
    cloudIds.add(item.id);
    byId.set(item.id, item);
  }

  const missingInCloud: CartItem[] = [];
  for (const localItem of localItems) {
    if (!localItem || !localItem.id || !localItem.productId) continue;
    if (deletedSet.has(localItem.id)) continue;

    const existingCloud = byId.get(localItem.id);
    if (!existingCloud) {
      byId.set(localItem.id, localItem);
      missingInCloud.push(localItem);
    } else {
      const localTime = new Date(localItem.updatedAt || localItem.addedAt || 0).getTime();
      const cloudTime = new Date(existingCloud.updatedAt || existingCloud.addedAt || 0).getTime();
      if (localTime > cloudTime) {
        byId.set(localItem.id, localItem);
        missingInCloud.push(localItem);
      }
    }
  }

  const merged = Array.from(byId.values()).sort(
    (a, b) => new Date(b.addedAt || 0).getTime() - new Date(a.addedAt || 0).getTime()
  );

  return { merged, missingInCloud, staleInCloudIds };
}

/**
 * Computes a deterministic, collision-resistant 4-character uppercase code
 * from a full persistent customerId (never guesses names).
 */
export function getGuestShortCode(customerId: string, length = 4): string {
  const raw = String(customerId || 'guest').trim();
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unsigned = hash >>> 0;
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // Unambiguous uppercase alphanumeric
  let code = '';
  let val = unsigned;
  for (let i = 0; i < length; i++) {
    code += alphabet[val % alphabet.length];
    val = Math.floor(val / alphabet.length) ^ ((unsigned >>> ((i + 1) * 3)) & 0xff);
  }
  return code;
}

export function formatGuestCustomerLabel(customerId: string): string {
  return `Guest Customer #${getGuestShortCode(customerId)}`;
}

export function isRegisteredCustomerId(customerId: string): boolean {
  return typeof customerId === 'string' && customerId.startsWith('user_');
}

export function getStoredGuestName(guestId: string): string {
  if (!guestId) return '';
  try {
    return (localStorage.getItem(`playnix_guest_name_${guestId}`) || '').trim();
  } catch {
    return '';
  }
}

export function saveStoredGuestName(guestId: string, name: string): void {
  if (!guestId) return;
  try {
    const clean = name.trim();
    if (clean) {
      localStorage.setItem(`playnix_guest_name_${guestId}`, clean);
    } else {
      localStorage.removeItem(`playnix_guest_name_${guestId}`);
    }
  } catch {}
}

export function getStoredCart(customerId: string): CartItem[] {
  if (!customerId) return [];
  try {
    const raw = localStorage.getItem(`playnix_cart_${customerId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredCart(customerId: string, items: CartItem[]): void {
  if (!customerId) return;
  try {
    localStorage.setItem(`playnix_cart_${customerId}`, JSON.stringify(items));
  } catch {}
}

export interface PopularSearchItem {
  id: string;
  term: string;
  order: number;
  createdAt: string;
  updatedAt?: string;
}

export function getStoredPopularSearches(): PopularSearchItem[] {
  try {
    const raw = localStorage.getItem('playnix_popular_searches');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((x) => x && typeof x.term === 'string' && x.term.trim().length > 0)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      }
    }
  } catch {}
  return [];
}

export function saveStoredPopularSearches(items: PopularSearchItem[]): void {
  try {
    localStorage.setItem('playnix_popular_searches', JSON.stringify(items));
  } catch {}
}

/* =========================================================================
   OWNER ANALYTICS TYPES & IST DATE HELPERS
   ========================================================================= */

export type AnalyticsEventType = 'visit' | 'product_view' | 'add_to_cart';

export interface AnalyticsEvent {
  id: string;
  type: AnalyticsEventType;
  dateKey: string; // YYYY-MM-DD in Asia/Kolkata
  customerId: string;
  sessionId: string;
  productId?: string;
  productName?: string;
  category?: string;
  count: number;
  quantity?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface AnalyticsCustomer {
  id: string;
  customerId: string;
  displayName?: string;
  isAuthenticated?: boolean;
  isGuest?: boolean;
  guestCode?: string;
  linkedFromGuestId?: string;
  mode?: 'Child' | 'Adult' | 'Visitor';
  firstSeenAt: string;
  lastSeenAt: string;
  visitCount: number;
  productViewCount: number;
  cartAddCount: number;
  createdAt: string;
  updatedAt?: string;
}

/**
 * Returns YYYY-MM-DD formatted in Asia/Kolkata timezone.
 */
export function getISTDateKey(input: string | number | Date = Date.now()): string {
  try {
    const d = input instanceof Date ? input : new Date(input);
    if (isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '01';
    const day = parts.find((p) => p.type === 'day')?.value || '01';
    return `${y}-${m}-${day}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/* =========================================================================
   PRODUCT QUESTIONS & OWNER ANSWERS SYSTEM
   ========================================================================= */

export type ProductQuestionStatus = 'Pending' | 'Answered';

export interface ProductQuestion {
  id: string;
  productId: string;
  productName: string;
  productImageUrl: string;
  customerId: string;
  guestCode?: string;
  customerName?: string;
  question: string;
  answer?: string;
  status: ProductQuestionStatus;
  createdAt: string;
  answeredAt?: string;
  updatedAt?: string;
}

export function getStoredProductQuestions(): ProductQuestion[] {
  try {
    const raw = localStorage.getItem('playnix_product_questions');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredProductQuestions(items: ProductQuestion[]): void {
  try {
    localStorage.setItem('playnix_product_questions', JSON.stringify(items));
  } catch {}
}

/* =========================================================================
   PLAYNIX AI ASSISTANT — KNOWLEDGE BASE, TRAINING INTERVIEW & STATE
   ========================================================================= */

export type AiKnowledgeSource = 'website' | 'owner';

export type AiKnowledgeCategory =
  | 'catalog'
  | 'product_spec'
  | 'delivery'
  | 'returns'
  | 'payment'
  | 'availability'
  | 'orders'
  | 'support'
  | 'faq'
  | 'policy'
  | 'tone';

export interface AiKnowledgeEntry {
  id: string;
  title: string;
  content: string;
  category: AiKnowledgeCategory;
  source: AiKnowledgeSource;
  productId?: string;
  productName?: string;
  trainingStepKey?: string;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AiTrainingStepKey =
  | 'delivery'
  | 'returns'
  | 'payment'
  | 'materials_specs'
  | 'availability'
  | 'order_processing'
  | 'customer_support'
  | 'faq'
  | 'unknown_fallback'
  | 'communication_style';

export type AiTrainingStepStatus = 'pending' | 'answered' | 'skipped';

export interface AiTrainingAnswer {
  id: AiTrainingStepKey;
  stepKey: AiTrainingStepKey;
  question: string;
  answer: string;
  status: AiTrainingStepStatus;
  createdAt: string;
  updatedAt: string;
}

export type AiResponseStyleMode = 'short_direct' | 'balanced' | 'detailed';

export interface AiAssistantState {
  id: 'config';
  enabled: boolean;
  hasCompletedInitialScan: boolean;
  lastScannedAt?: string;
  scanSummary?: string;
  learnedHighlights?: string[];
  missingInfoItems?: string[];
  trainingStatus: 'not_started' | 'in_progress' | 'completed';
  trainingCurrentStepIndex: number;
  trainingCompletedAt?: string;
  geminiConfigured?: boolean;
  responseStyleMode?: AiResponseStyleMode;
  customInstructions?: string;
  updatedAt: string;
}

export interface AiSuggestedReplyResult {
  suggestedAnswer: string;
  groundingStatus: 'verified' | 'partial' | 'missing_info';
  confidence: 'high' | 'medium' | 'low';
  missingInfoNote: string;
  ownerClarificationQuestion?: string;
  usedSources: string[];
  modelUsed?: string;
  generatedAt: string;
}

export type AiModelAvailabilityState =
  | 'available'
  | 'cooldown'
  | 'quota_exhausted'
  | 'auth_error'
  | 'unavailable';

export interface AiModelHealthSnapshot {
  model: string;
  role: 'primary' | 'fallback';
  tier: 'free';
  supportedOnKey: boolean | null;
  availability: AiModelAvailabilityState;
  availableNow: boolean;
  cooldownUntil?: string | null;
  cooldownRemainingSeconds: number;
  lastError?: string | null;
  lastHttpStatus?: number | null;
  lastErrorCategory?: 'network' | 'quota' | 'auth' | 'server_temporary' | null;
  lastSuccessAt?: string | null;
  lastCheckedAt?: string | null;
}

export interface AiSystemStatusSnapshot {
  geminiConfigured: boolean;
  primaryModel: string;
  fallbackModel: string;
  activeModel: string | null;
  suggestionsAvailable: boolean;
  allModelsUnavailable: boolean;
  availabilityReason: string;
  lastError?: string | null;
  modelsVerifiedAt?: string | null;
  checkedAt: string;
  models: AiModelHealthSnapshot[];
}

export type AiGuidanceQuestionStatus = 'open' | 'answered' | 'dismissed';
export type AiGuidanceQuestionSource = 'scan' | 'customer_question' | 'ai_audit';

export interface AiGuidanceQuestion {
  id: string;
  question: string;
  context?: string;
  category: AiKnowledgeCategory;
  source: AiGuidanceQuestionSource;
  productId?: string;
  productName?: string;
  customerQuestionId?: string;
  answer?: string;
  status: AiGuidanceQuestionStatus;
  createdAt: string;
  answeredAt?: string;
  updatedAt: string;
}

export interface AiTrainingQuestionDefinition {
  stepKey: AiTrainingStepKey;
  title: string;
  category: AiKnowledgeCategory;
  question: string;
  helperText: string;
  placeholder: string;
}

export const PLAYNIX_TRAINING_QUESTIONS: AiTrainingQuestionDefinition[] = [
  {
    stepKey: 'delivery',
    title: 'Delivery times & charges',
    category: 'delivery',
    question: 'What are your delivery or pickup times, and are there any delivery charges?',
    helperText:
      'Include how long Child (BCS student pickup/delivery) and Adult orders take, plus any delivery fee or free delivery threshold.',
    placeholder:
      'e.g., BCS student Child orders are handed over at school within 1–2 school days (no delivery charge). Adult local orders take 2–4 days...',
  },
  {
    stepKey: 'returns',
    title: 'Return & refund policies',
    category: 'returns',
    question: 'What is your return, replacement, or refund policy if a customer has an issue?',
    helperText:
      'Mention whether returns/exchanges are accepted, within how many days, and what happens for Rescue Deals or damaged items.',
    placeholder:
      'e.g., Damaged or wrong toys are replaced within 3 days. Open-box Rescue Deals are final sale unless damaged on arrival...',
  },
  {
    stepKey: 'payment',
    title: 'Payment methods',
    category: 'payment',
    question: 'Which payment methods do you accept for Child and Adult customers?',
    helperText:
      'Clarify UPI QR, cash, or payment recipient handover rules so customers never get confused.',
    placeholder:
      'e.g., Adult orders pay via the Playnix UPI QR shown at checkout. Child orders confirm payment recipient/cash details as listed at checkout...',
  },
  {
    stepKey: 'materials_specs',
    title: 'Product materials & specifications',
    category: 'product_spec',
    question:
      'What general materials, build details, or age suitability should customers know across your toys and kit cards?',
    helperText:
      'Many products only show name/price without a description yet. Share what material/type your toys/kit cards are made of (or say if it varies per item).',
    placeholder:
      'e.g., Most Kit Cards & figures are precision 3D-printed PLA plastic parts; kit cards snap out and assemble without glue...',
  },
  {
    stepKey: 'availability',
    title: 'Product availability & custom orders',
    category: 'availability',
    question:
      'How do stock availability, colours, and restocks work if a customer asks whether something is in stock?',
    helperText:
      'Specify how custom colour choices or sold-out items are handled and whether out-of-stock toys can be requested.',
    placeholder:
      'e.g., Live products on the storefront are made/stocked to order up to qty 5. Rescue Deals have only 1 unit available...',
  },
  {
    stepKey: 'order_processing',
    title: 'Order processing',
    category: 'orders',
    question:
      'Once a customer places an order, how is it processed, queued, and confirmed?',
    helperText:
      'Explain how queue numbers work and what order statuses (Payment Verification Pending, Payment Confirmed, Payment Rejected, Confirmed, Dispatched, Completed, Cancelled) mean.',
    placeholder:
      'e.g., Every order gets an automatic TN order number and queue position. We review New orders daily and update status in My Orders...',
  },
  {
    stepKey: 'customer_support',
    title: 'Customer support',
    category: 'support',
    question:
      'How should customers reach you for help, special colour requests, or order changes?',
    helperText:
      'Share preferred channels (My Orders note box, Toy Request / Suggestions form, or specific contact info you want public).',
    placeholder:
      'e.g., Customers can edit notes inside My Orders or ask on the product page. Do not invent phone numbers unless listed here...',
  },
  {
    stepKey: 'faq',
    title: 'Frequently asked questions',
    category: 'faq',
    question:
      'Are there any common questions customers always ask about Playnix Shop (e.g., assembly, gifting, bulk orders)?',
    helperText:
      'Add any recurring facts that help answer customer questions accurately.',
    placeholder:
      'e.g., Kit cards are easy to assemble in 2–5 minutes. Max 5 per item in a checkout; message us via Suggestions for larger requests...',
  },
  {
    stepKey: 'unknown_fallback',
    title: 'When AI does not know an answer',
    category: 'policy',
    question:
      'How should Playnix AI draft a suggested answer (or message to you) when verified info is missing?',
    helperText:
      'Define your fallback rule when a product detail or policy is not in the knowledge base.',
    placeholder:
      'e.g., Clearly tell me which detail is missing and suggest a polite holding reply thanking the customer while I check...',
  },
  {
    stepKey: 'communication_style',
    title: 'Preferred communication style & tone',
    category: 'tone',
    question:
      'What tone and writing style should Playnix AI use when drafting replies for you?',
    helperText:
      'Choose how warm, concise, formal, or kid/parent-friendly suggested replies should sound.',
    placeholder:
      'e.g., Warm, polite, helpful, and concise (2–3 sentences). Clear English without robotic jargon...',
  },
];

export const DEFAULT_AI_ASSISTANT_STATE: AiAssistantState = {
  id: 'config',
  enabled: true,
  hasCompletedInitialScan: false,
  trainingStatus: 'not_started',
  trainingCurrentStepIndex: 0,
  learnedHighlights: [],
  missingInfoItems: [],
  updatedAt: new Date(0).toISOString(),
};

export function getStoredAiState(): AiAssistantState {
  try {
    const raw = localStorage.getItem('playnix_ai_state');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          ...DEFAULT_AI_ASSISTANT_STATE,
          ...parsed,
          id: 'config',
        };
      }
    }
  } catch {}
  return { ...DEFAULT_AI_ASSISTANT_STATE };
}

export function saveStoredAiState(state: AiAssistantState): void {
  try {
    localStorage.setItem('playnix_ai_state', JSON.stringify(state));
  } catch {}
}

export function getStoredAiKnowledge(): AiKnowledgeEntry[] {
  try {
    const raw = localStorage.getItem('playnix_ai_knowledge');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredAiKnowledge(entries: AiKnowledgeEntry[]): void {
  try {
    localStorage.setItem('playnix_ai_knowledge', JSON.stringify(entries));
  } catch {}
}

export function getStoredAiTrainingAnswers(): AiTrainingAnswer[] {
  try {
    const raw = localStorage.getItem('playnix_ai_training_answers');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredAiTrainingAnswers(answers: AiTrainingAnswer[]): void {
  try {
    localStorage.setItem('playnix_ai_training_answers', JSON.stringify(answers));
  } catch {}
}

export function getStoredAiGuidanceQuestions(): AiGuidanceQuestion[] {
  try {
    const raw = localStorage.getItem('playnix_ai_guidance_questions');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredAiGuidanceQuestions(list: AiGuidanceQuestion[]): void {
  try {
    localStorage.setItem('playnix_ai_guidance_questions', JSON.stringify(list));
  } catch {}
}

/* =========================================================================
   AI WATCHDOG MONITORING TYPES & STORAGE HELPERS
   ========================================================================= */

export type WatchdogAlertCategory = 'orders' | 'products' | 'pricing' | 'website';
export type WatchdogAlertSeverity = 'info' | 'warning' | 'critical';
export type WatchdogAlertStatus = 'Pending' | 'Resolved' | 'Ignored';

export interface WatchdogAlert {
  id: string;
  title: string;
  explanation: string;
  recommendedAction: string;
  category: WatchdogAlertCategory;
  severity: WatchdogAlertSeverity;
  status: WatchdogAlertStatus;
  targetType?: 'order' | 'product' | 'deal' | 'offer' | 'campaign' | 'website';
  targetId?: string;
  targetLabel?: string;
  detectedBy: 'rules' | 'gemini_ai';
  detectedAt: string;
  updatedAt: string;
  resolvedAt?: string;
  ownerNote?: string;
}

export interface WatchdogActivityLog {
  id: string;
  alertId?: string;
  alertTitle?: string;
  category: WatchdogAlertCategory | 'system';
  action:
    | 'detected'
    | 'scan_completed'
    | 'ai_analyzed'
    | 'resolved'
    | 'ignored'
    | 'reopened'
    | 'auto_resolved';
  actor: 'AI Watchdog' | 'Gemini AI' | 'Owner';
  details: string;
  severity?: WatchdogAlertSeverity;
  at: string;
}

export function getStoredWatchdogAlerts(): WatchdogAlert[] {
  try {
    const raw = localStorage.getItem('playnix_watchdog_alerts');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredWatchdogAlerts(alerts: WatchdogAlert[]): void {
  try {
    localStorage.setItem('playnix_watchdog_alerts', JSON.stringify(alerts.slice(0, 200)));
  } catch {}
}

export function getStoredWatchdogLogs(): WatchdogActivityLog[] {
  try {
    const raw = localStorage.getItem('playnix_watchdog_logs');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveStoredWatchdogLogs(logs: WatchdogActivityLog[]): void {
  try {
    localStorage.setItem('playnix_watchdog_logs', JSON.stringify(logs.slice(0, 250)));
  } catch {}
}

/* =========================================================================
   PLAYNIX AI OWNER LEARNING MEMORY SYSTEM (PRIVATE TO OWNER SESSION)
   ========================================================================= */

export type AiLearningFeatureKey =
  | 'product_question_reply'
  | 'test_question'
  | 'product_price_advisor'
  | 'order_verification'
  | 'ai_watchdog'
  | 'ai_guidance'
  | 'website_scanner'
  | 'general';

export const AI_LEARNING_FEATURE_OPTIONS: Array<{
  key: AiLearningFeatureKey;
  label: string;
}> = [
  { key: 'product_question_reply', label: 'Product Question Reply AI' },
  { key: 'test_question', label: 'Test Question Sandbox' },
  { key: 'product_price_advisor', label: 'Product Category & Description AI' },
  { key: 'order_verification', label: 'Order Verification AI' },
  { key: 'ai_watchdog', label: 'AI Watchdog' },
  { key: 'ai_guidance', label: 'AI Guidance Questions' },
  { key: 'website_scanner', label: 'Website Scanner' },
  { key: 'general', label: 'All Playnix AI Features' },
];

export function getAiLearningFeatureName(featureKey: AiLearningFeatureKey): string {
  const found = AI_LEARNING_FEATURE_OPTIONS.find((item) => item.key === featureKey);
  return found ? found.label : 'Playnix AI';
}

export const AI_REJECTION_QUICK_REASONS: string[] = [
  'Wrong fact or product specification',
  'Wrong category or classification',
  'Guessed or unverified detail',
  'Wrong tone, phrasing, or too long',
  'Misread customer context or intent',
  'False alarm (valid order or listing)',
];

export interface AiOwnerLearningRecord {
  id: string;
  featureKey: AiLearningFeatureKey;
  featureName: string;
  originalRequest: string;
  rejectedResponse: string;
  ownerCorrection: string;
  productId?: string;
  productName?: string;
  keywords?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PendingAiRejectionDraft {
  featureKey: AiLearningFeatureKey;
  featureName?: string;
  originalRequest: string;
  rejectedResponse: string;
  productId?: string;
  productName?: string;
  dismissLabel?: string;
  onComplete?: (savedRecord: boolean) => void | Promise<void>;
}

/* =========================================================================
   PLAYNIX AI E-COMMERCE COMMAND CENTER & SCHEDULING AUTOMATION TYPES
   ========================================================================= */

export interface StoreOpeningHoursConfig {
  enabled: boolean;
  openTimeIST: string; // HH:MM (24-hour IST, e.g., "10:00")
  closeTimeIST: string; // HH:MM (24-hour IST, e.g., "20:00")
  autoEnforce: boolean;
  closedMessage?: string;
  updatedAt?: string;
}

export interface StoreOrderingStatus {
  acceptingOrders: boolean;
  manualOrderingEnabled: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  pausedUntil?: string | null;
  reason?: string;
  storeHoursActive: boolean;
  openTimeIST?: string;
  closeTimeIST?: string;
  nextOpenText?: string;
  announcementEnabled?: boolean;
  announcementText?: string;
  announcementTone?: 'info' | 'warning' | 'promo';
  previewSandboxActive?: boolean;
}

export type AiExecutionEnvironment = 'preview' | 'production';

export type AiAutomationActionType =
  | 'set_ordering_enabled'
  | 'set_maintenance_mode'
  | 'set_announcement'
  | 'set_store_hours'
  | 'set_product_availability'
  | 'set_section_published'
  | 'update_product_price'
  | 'update_order_status'
  | 'update_order_delivery_date'
  | 'update_order_info'
  | 'cancel_order'
  | 'send_customer_note'
  | 'schedule_customer_note'
  | 'add_product'
  | 'edit_product'
  | 'delete_product'
  | 'bulk_update_products'
  | 'bulk_delete_products'
  | 'compound_plan';

export interface AiBulkProductPreviewItem {
  productId: string;
  name: string;
  category: string;
  summary: string;
  from?: string;
  to: string;
  deltaLabel?: string;
}

export interface AiBulkProductPreview {
  actionKind: 'update' | 'delete';
  totalMatched: number;
  totalChanged: number;
  skippedCount: number;
  items: AiBulkProductPreviewItem[];
}

export interface AiVerificationSummary {
  totalAttempted: number;
  succeeded: number;
  verified: number;
  failed: number;
  skippedUnchanged: number;
  partialFailure?: boolean;
  failedItems?: Array<{ productId: string; name: string; error: string }>;
}

export interface AiReasoningAnalysis {
  understoodGoal: string;
  targetFeatures: string[];
  feasibility: 'possible' | 'ambiguous' | 'unsupported';
  conflicts: string[];
  consequences: string[];
}

export interface AiProposalStepSummary {
  stepNumber: number;
  actionType: AiAutomationActionType;
  title: string;
  summary: string;
  targetLabel?: string;
  riskLevel: 'normal' | 'high';
  changes: Array<{ label: string; from?: string; to: string }>;
}

export interface AiCommunicationPreview {
  deliveryMode: 'immediate' | 'scheduled';
  scheduledDateIST?: string;
  scheduledTimeIST?: string;
  scheduledFor?: string;
  recipients: Array<{
    orderId: string;
    orderNumber: string;
    customerName: string;
    message: string;
    duplicateSkipped?: boolean;
  }>;
}

export interface AiActionProposal {
  proposalId: string;
  actionType: AiAutomationActionType;
  environment?: AiExecutionEnvironment;
  requiresExplicitLiveConfirm?: boolean;
  title: string;
  summary: string;
  riskLevel: 'normal' | 'high';
  warning?: string;
  reasoning?: AiReasoningAnalysis;
  steps?: AiProposalStepSummary[];
  communicationPreview?: AiCommunicationPreview;
  bulkPreview?: AiBulkProductPreview;
  reversible?: boolean;
  targetType?: 'order' | 'product' | 'store' | 'section' | 'customer_note' | 'multi';
  targetId?: string;
  targetLabel?: string;
  beforeSummary?: string;
  afterSummary?: string;
  changes: Array<{ label: string; from?: string; to: string }>;
  expiresAt: string;
  status?: 'pending' | 'confirmed' | 'cancelled' | 'expired';
}

export interface AiCommandHistoryEntry {
  id: string;
  timestamp: string;
  environment: AiExecutionEnvironment;
  commandText: string;
  title: string;
  summary: string;
  resultMessage: string;
  status: 'executed' | 'reverted' | 'failed';
  reversible: boolean;
  revertedAt?: string;
  error?: string;
}

export interface AiOrderSummaryReport {
  periodLabel: string;
  startDateIST: string;
  endDateIST: string;
  totalOrders: number;
  activeOrdersCount: number;
  completedCount: number;
  cancelledCount: number;
  pendingCount: number;
  delayedCount?: number;
  paymentPendingCount: number;
  totalRevenue: number;
  completedRevenue: number;
  childCount: number;
  adultCount: number;
  topProducts: Array<{ name: string; count: number; revenue: number }>;
  statusBreakdown: Array<{ status: string; count: number }>;
}

export interface AiClarificationCandidate {
  label: string;
  sublabel?: string;
  suggestedCommand: string;
}

export interface AiCommandResponse {
  success: boolean;
  status: 'answered' | 'confirmation_required' | 'clarification_needed' | 'error';
  environment?: AiExecutionEnvironment;
  reply: string;
  intent: string;
  modelUsed?: string;
  reasoning?: AiReasoningAnalysis;
  proposal?: AiActionProposal;
  clarificationQuestion?: string;
  candidates?: AiClarificationCandidate[];
  orders?: Order[];
  products?: Product[];
  summaryReport?: AiOrderSummaryReport;
  storeStatus?: StoreOrderingStatus;
  verificationSummary?: AiVerificationSummary;
  activeContext?: {
    lastReferencedOrderId?: string;
    lastReferencedProductId?: string;
    lastOrderIds?: string[];
    lastProductIds?: string[];
  };
}

export function getISTMinutesOfDay(nowMs: number = Date.now()): {
  minutes: number;
  hhmm: string;
  dateKey: string;
} {
  try {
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
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const mo = parts.find((p) => p.type === 'month')?.value || '01';
    const da = parts.find((p) => p.type === 'day')?.value || '01';
    const hr = Number(parts.find((p) => p.type === 'hour')?.value || '0') % 24;
    const min = Number(parts.find((p) => p.type === 'minute')?.value || '0');
    const hh = String(hr).padStart(2, '0');
    const mm = String(min).padStart(2, '0');
    return {
      minutes: hr * 60 + min,
      hhmm: `${hh}:${mm}`,
      dateKey: `${y}-${mo}-${da}`,
    };
  } catch {
    return { minutes: 720, hhmm: '12:00', dateKey: getISTDateKey(nowMs) };
  }
}

export function parseHHMMToMinutes(hhmm?: string): number | null {
  const m = String(hhmm || '')
    .trim()
    .match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function formatHHMM12h(hhmm?: string): string {
  const mins = parseHHMMToMinutes(hhmm);
  if (mins === null) return String(hhmm || '');
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return m === 0 ? `${h12}:00 ${suffix}` : `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function evaluateClientStoreOrderingStatus(
  settings: {
    orderingEnabled?: boolean;
    maintenanceMode?: boolean;
    maintenanceMessage?: string;
    orderingPausedUntil?: string | null;
    orderingDisabledReason?: string;
    storeOpeningHours?: StoreOpeningHoursConfig | null;
    announcementEnabled?: boolean;
    announcementText?: string;
    announcementTone?: 'info' | 'warning' | 'promo';
    previewSandboxActive?: boolean;
  } | null | undefined,
  nowMs: number = Date.now()
): StoreOrderingStatus {
  const announcementFields = {
    announcementEnabled: settings?.announcementEnabled === true && Boolean(String(settings?.announcementText || '').trim()),
    ...(typeof settings?.announcementText === 'string' && settings.announcementText.trim()
      ? { announcementText: settings.announcementText.trim() }
      : {}),
    ...(settings?.announcementTone ? { announcementTone: settings.announcementTone } : {}),
    ...(settings?.previewSandboxActive ? { previewSandboxActive: true } : {}),
  };

  const maintenanceOn = settings?.maintenanceMode === true;
  const maintenanceMsg = String(
    settings?.maintenanceMessage || settings?.orderingDisabledReason || ''
  ).trim();

  const manualFlag = settings?.orderingEnabled !== false;
  const pausedUntilStr =
    typeof settings?.orderingPausedUntil === 'string' && settings.orderingPausedUntil.trim()
      ? settings.orderingPausedUntil.trim()
      : null;
  const pausedUntilMs = pausedUntilStr ? new Date(pausedUntilStr).getTime() : NaN;
  const isPauseActive = !manualFlag && (!pausedUntilStr || (Number.isFinite(pausedUntilMs) && nowMs < pausedUntilMs));

  const hours = settings?.storeOpeningHours;
  const hoursActive = Boolean(hours && hours.enabled && hours.autoEnforce);
  const openMins = hoursActive ? parseHHMMToMinutes(hours?.openTimeIST) : null;
  const closeMins = hoursActive ? parseHHMMToMinutes(hours?.closeTimeIST) : null;

  if (maintenanceOn) {
    return {
      acceptingOrders: false,
      manualOrderingEnabled: false,
      maintenanceMode: true,
      maintenanceMessage:
        maintenanceMsg || 'We are currently under maintenance and will be back shortly.',
      pausedUntil: pausedUntilStr,
      reason:
        maintenanceMsg || 'We are currently under maintenance and will be back shortly.',
      storeHoursActive: hoursActive,
      ...(hours?.openTimeIST ? { openTimeIST: hours.openTimeIST } : {}),
      ...(hours?.closeTimeIST ? { closeTimeIST: hours.closeTimeIST } : {}),
      ...announcementFields,
    };
  }

  if (isPauseActive) {
    const customReason = String(settings?.orderingDisabledReason || '').trim();
    const resumeHint =
      pausedUntilStr && Number.isFinite(pausedUntilMs)
        ? `Ordering reopens at ${formatInIST(pausedUntilMs)}.`
        : '';
    return {
      acceptingOrders: false,
      manualOrderingEnabled: false,
      maintenanceMode: false,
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
      ...announcementFields,
    };
  }

  if (hoursActive && openMins !== null && closeMins !== null && openMins !== closeMins) {
    const nowIST = getISTMinutesOfDay(nowMs);
    const isOpen =
      openMins < closeMins
        ? nowIST.minutes >= openMins && nowIST.minutes < closeMins
        : nowIST.minutes >= openMins || nowIST.minutes < closeMins;
    if (!isOpen) {
      const openFormatted = formatHHMM12h(hours?.openTimeIST);
      const closeFormatted = formatHHMM12h(hours?.closeTimeIST);
      const closedMsg =
        String(hours?.closedMessage || '').trim() ||
        `Store orders are accepted between ${openFormatted} and ${closeFormatted} IST. Orders will reopen at ${openFormatted} IST.`;
      return {
        acceptingOrders: false,
        manualOrderingEnabled: true,
        maintenanceMode: false,
        pausedUntil: null,
        reason: closedMsg,
        storeHoursActive: true,
        openTimeIST: hours?.openTimeIST,
        closeTimeIST: hours?.closeTimeIST,
        nextOpenText: `Opens at ${openFormatted} IST`,
        ...announcementFields,
      };
    }
  }

  return {
    acceptingOrders: true,
    manualOrderingEnabled: true,
    maintenanceMode: false,
    pausedUntil: null,
    storeHoursActive: hoursActive,
    ...(hours?.openTimeIST ? { openTimeIST: hours.openTimeIST } : {}),
    ...(hours?.closeTimeIST ? { closeTimeIST: hours.closeTimeIST } : {}),
    ...announcementFields,
  };
}

export type ScheduledCustomerNoteStatus =
  | 'Scheduled'
  | 'Sending'
  | 'Sent'
  | 'Failed'
  | 'Cancelled';

export interface ScheduledCustomerNote {
  id: string;
  orderId: string;
  orderNumber?: string;
  customerId: string;
  customerName?: string;
  message: string;
  scheduledDateIST: string;
  scheduledTimeIST: string;
  scheduledFor: string;
  timezone: 'Asia/Kolkata';
  status: ScheduledCustomerNoteStatus;
  attempts?: number;
  lastAttemptAt?: string;
  sentAt?: string;
  lastError?: string;
  lockClaimedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledNoteNotification {
  id: string;
  status: 'Sent' | 'Failed';
  orderId: string;
  orderNumber?: string;
  customerName?: string;
  message: string;
  completedAt: string;
  error?: string;
}

export function istDateTimeToIsoClient(dateKey: string, hhmm: string): string {
  const cleanDate = String(dateKey || '').trim();
  const cleanTime = String(hhmm || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(cleanTime)) {
    return '';
  }
  const d = new Date(`${cleanDate}T${cleanTime}:00+05:30`);
  if (isNaN(d.getTime())) return '';
  return d.toISOString();
}




