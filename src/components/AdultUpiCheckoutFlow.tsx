import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import {
  getNormalizedOrderItems,
  normalizeOrderPaymentStatus,
  type Order,
  type OrderItem,
  type Product,
} from '../defaultData';
import {
  buildUpiPaymentLink,
  buildUpiReturnUrl,
  buildUpiTransactionRef,
  isValidUpiVpa,
  launchUpiDeepLink,
  parseUpiReturnPayload,
  saveActiveUpiSession,
  savePendingAdultCheckoutSession,
  stripUpiReturnQueryParamsFromUrl,
  type AdultPendingCheckoutSession,
  type ParsedUpiReturn,
  type UpiAppTarget,
} from '../utils/upiPayment';

interface AdultUpiCheckoutFlowProps {
  /** Temporary checkout session before an official order exists */
  session?: AdultPendingCheckoutSession | null;
  /** Official order (either created after "I've Already Paid" confirmation, or reopened from My Orders) */
  order?: Order | null;
  products: Product[];
  upiId: string;
  upiStoreName: string;
  paymentQrUrl?: string;
  initialStep?: 'payment' | 'launched' | 'waiting';
  initialMessage?: string;
  submittingPayment?: boolean;
  /** Called ONLY after customer confirms the "I've Already Paid" prompt on a pre-order session */
  onConfirmAlreadyPaid: (session: AdultPendingCheckoutSession) => Promise<Order | null>;
  /** Called when retrying UPI payment on an already-created official order (e.g. from My Orders) */
  onResubmitExistingOrderPaid?: (order: Order, parsed?: ParsedUpiReturn) => Promise<void>;
  onUpdatePendingSession?: (next: AdultPendingCheckoutSession) => void;
  onRefreshOrderStatus: (orderId: string) => Promise<Order | null>;
  onGoToMyOrders: () => void;
  onBackToCheckoutForm: () => void;
  onBackToShop: () => void;
}

export const AdultUpiCheckoutFlow: React.FC<AdultUpiCheckoutFlowProps> = ({
  session,
  order,
  products,
  upiId,
  upiStoreName,
  paymentQrUrl,
  initialStep,
  initialMessage,
  submittingPayment = false,
  onConfirmAlreadyPaid,
  onResubmitExistingOrderPaid,
  onUpdatePendingSession,
  onRefreshOrderStatus,
  onGoToMyOrders,
  onBackToCheckoutForm,
  onBackToShop,
}) => {
  const effectiveOrder = order || session?.submittedOrder || null;

  const paymentStatus = effectiveOrder ? normalizeOrderPaymentStatus(effectiveOrder) : 'Payment Pending';
  const isWaitingForOwner = Boolean(
    effectiveOrder &&
      (paymentStatus === 'Payment Verification Pending' ||
        effectiveOrder.status === 'Payment Verification Pending' ||
        effectiveOrder.status === 'Verification Pending')
  );
  const isConfirmed = Boolean(
    effectiveOrder &&
      (effectiveOrder.paymentVerified === true || paymentStatus === 'Payment Confirmed')
  );
  const isRejected = Boolean(
    effectiveOrder &&
      (paymentStatus === 'Payment Rejected' || effectiveOrder.status === 'Payment Rejected')
  );

  // Derive display values from official order if submitted, otherwise from temporary session
  const displayAmount = Number(effectiveOrder ? effectiveOrder.price : session?.totalAmount || 0);
  const displayItems: OrderItem[] = effectiveOrder
    ? getNormalizedOrderItems(effectiveOrder, products)
    : session?.items || [];
  const displayCustomerName = effectiveOrder
    ? effectiveOrder.name
    : session?.customerForm?.name || '';
  const effectiveUpiId = (
    upiId ||
    effectiveOrder?.upiPaymentDetails?.upiId ||
    session?.upiId ||
    ''
  ).trim();
  const effectiveStoreName =
    (
      upiStoreName ||
      effectiveOrder?.upiPaymentDetails?.payeeName ||
      session?.upiStoreName ||
      'Playnix'
    ).trim() || 'Playnix';
  const hasConfiguredUpi = isValidUpiVpa(effectiveUpiId);
  const txnRef =
    effectiveOrder?.upiPaymentDetails?.transactionRef ||
    session?.transactionRef ||
    buildUpiTransactionRef(effectiveOrder?.orderNumber || session?.sessionId || 'PLX');
  const noteLabel = effectiveOrder?.orderNumber || 'Checkout';

  // Local UI state
  const [appLaunched, setAppLaunched] = useState<boolean>(initialStep === 'launched');
  const [launchedAppLabel, setLaunchedAppLabel] = useState<string>(
    session?.lastAppLabel || effectiveOrder?.upiPaymentDetails?.upiAppName || 'UPI App'
  );
  const [statusNotice, setStatusNotice] = useState<{
    tone: 'info' | 'warning' | 'error';
    text: string;
  } | null>(() =>
    initialMessage
      ? { tone: 'warning', text: initialMessage }
      : isRejected && effectiveOrder
      ? {
          tone: 'error',
          text:
            effectiveOrder.paymentRejectionReason ||
            effectiveOrder.upiPaymentDetails?.rejectionReason ||
            'Your previous payment attempt could not be verified. Please retry payment.',
        }
      : null
  );

  // Collapsible "Other Information" section — strictly collapsed by default!
  const [otherInfoExpanded, setOtherInfoExpanded] = useState<boolean>(false);
  // Confirmation prompt when tapping "I've Already Paid"
  const [showPaidConfirmPrompt, setShowPaidConfirmPrompt] = useState<boolean>(false);
  const [confirmSubmitting, setConfirmSubmitting] = useState<boolean>(false);
  const [confirmError, setConfirmError] = useState<string>('');
  const [showFallbackQr, setShowFallbackQr] = useState<boolean>(false);
  const [refreshingStatus, setRefreshingStatus] = useState<boolean>(false);

  const launchTimestampRef = useRef<number>(0);
  const handledUrlReturnRef = useRef<boolean>(false);
  const submitGuardRef = useRef<boolean>(false);
  const appLaunchedRef = useRef<boolean>(appLaunched);
  appLaunchedRef.current = appLaunched;

  // Keep temporary session URL & storage synced while pre-order (or order URL when official order exists)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (effectiveOrder && !isConfirmed) {
        if (url.searchParams.get('upiOrderId') !== effectiveOrder.id) {
          url.searchParams.set('upiOrderId', effectiveOrder.id);
          url.searchParams.delete('upiSession');
          window.history.replaceState({}, '', url.pathname + url.search);
        }
        saveActiveUpiSession({
          orderId: effectiveOrder.id,
          orderNumber: effectiveOrder.orderNumber,
          customerId: effectiveOrder.customerId,
          amount: effectiveOrder.price,
          payeeUpiId: effectiveUpiId,
          payeeName: effectiveStoreName,
          transactionRef: txnRef,
          step: isWaitingForOwner ? 'waiting' : appLaunched ? 'launched' : 'payment',
          launchedAt: effectiveOrder.upiPaymentDetails?.launchedAt,
          lastOutcome: effectiveOrder.upiPaymentDetails?.appReturnStatus,
          lastMessage: statusNotice?.text,
          updatedAt: new Date().toISOString(),
        });
      } else if (session && !effectiveOrder) {
        if (url.searchParams.get('upiSession') !== session.sessionId) {
          url.searchParams.set('upiSession', session.sessionId);
          window.history.replaceState({}, '', url.pathname + url.search);
        }
        savePendingAdultCheckoutSession({
          ...session,
          upiId: effectiveUpiId || session.upiId,
          upiStoreName: effectiveStoreName || session.upiStoreName,
          updatedAt: new Date().toISOString(),
        });
      }
    } catch {}
  }, [
    session,
    effectiveOrder,
    effectiveUpiId,
    effectiveStoreName,
    txnRef,
    isWaitingForOwner,
    isConfirmed,
    appLaunched,
    statusNotice?.text,
  ]);

  // Handle return from UPI app cleanly — NEVER creates an official order automatically!
  const handleAppReturnEvent = (explicitParsed?: ParsedUpiReturn) => {
    const parsed = explicitParsed || parseUpiReturnPayload();
    stripUpiReturnQueryParamsFromUrl();
    setAppLaunched(false);

    let nextNotice: { tone: 'warning' | 'error'; text: string } | null = null;
    if (parsed.status === 'CANCELLED') {
      nextNotice = {
        tone: 'warning',
        text: parsed.message,
      };
    } else if (parsed.status === 'FAILURE') {
      nextNotice = {
        tone: 'error',
        text: parsed.message,
      };
    }
    setStatusNotice(nextNotice);

    if (session && !effectiveOrder) {
      const updatedSession: AdultPendingCheckoutSession = {
        ...session,
        lastReturnStatus: parsed.status,
        lastReturnMessage: nextNotice?.text,
        updatedAt: new Date().toISOString(),
      };
      savePendingAdultCheckoutSession(updatedSession);
      onUpdatePendingSession?.(updatedSession);
    }
  };

  // Detect return query parameters in URL without auto-creating any order
  useEffect(() => {
    if (handledUrlReturnRef.current || isWaitingForOwner || isConfirmed) return;
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search || '');
    const hasReturnMarker =
      urlParams.has('status') ||
      urlParams.has('Status') ||
      urlParams.has('txnStatus') ||
      urlParams.has('responseCode') ||
      urlParams.has('upiReturn');
    if (hasReturnMarker) {
      handledUrlReturnRef.current = true;
      handleAppReturnEvent(parseUpiReturnPayload(urlParams));
    }
  });

  // Listen for customer returning to Playnix tab / WebView after opening UPI app
  useEffect(() => {
    if (isWaitingForOwner || isConfirmed) return;

    const handleVisibilityOrFocus = () => {
      if (!appLaunchedRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - launchTimestampRef.current < 800) return;
      handleAppReturnEvent(parseUpiReturnPayload());
    };

    const handleCustomBridge = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      if (!detail) return;
      const parsed =
        typeof detail === 'string'
          ? parseUpiReturnPayload(detail)
          : parseUpiReturnPayload(new URLSearchParams(detail as Record<string, string>));
      handleAppReturnEvent(parsed);
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pageshow', handleVisibilityOrFocus);
    window.addEventListener('playnix-upi-callback', handleCustomBridge);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', handleVisibilityOrFocus);
      window.removeEventListener('playnix-upi-callback', handleCustomBridge);
    };
  });

  // Poll for live owner verification when official order is in Payment Verification Pending
  useEffect(() => {
    if (!isWaitingForOwner || !effectiveOrder?.id) return;
    const interval = window.setInterval(() => {
      void onRefreshOrderStatus(effectiveOrder.id);
    }, 6000);
    return () => window.clearInterval(interval);
  }, [isWaitingForOwner, effectiveOrder?.id, onRefreshOrderStatus]);

  const handleTriggerUpiPay = (target: UpiAppTarget = 'chooser') => {
    if (!hasConfiguredUpi) {
      setStatusNotice({
        tone: 'error',
        text: 'The store owner has not configured a UPI ID yet. Please check back shortly or contact the store.',
      });
      return;
    }

    try {
      const returnUrl = buildUpiReturnUrl({
        sessionId: session?.sessionId,
        orderId: effectiveOrder?.id,
      });
      const { primaryUri, standardUri, appLabel } = buildUpiPaymentLink({
        upiId: effectiveUpiId,
        storeName: effectiveStoreName,
        amount: displayAmount,
        transactionRef: txnRef,
        orderNumber: noteLabel,
        target,
        returnUrl,
      });

      const launchedAt = new Date().toISOString();
      launchTimestampRef.current = Date.now();
      setLaunchedAppLabel(appLabel);
      setAppLaunched(true);
      setStatusNotice(null);

      if (session && !effectiveOrder) {
        const nextSession: AdultPendingCheckoutSession = {
          ...session,
          upiId: effectiveUpiId,
          upiStoreName: effectiveStoreName,
          launchedCount: (session.launchedCount || 0) + 1,
          lastAppLabel: appLabel,
          lastLaunchedAt: launchedAt,
          lastUri: target === 'chooser' ? standardUri : primaryUri,
          updatedAt: launchedAt,
        };
        savePendingAdultCheckoutSession(nextSession);
        onUpdatePendingSession?.(nextSession);
      }

      launchUpiDeepLink(primaryUri);
    } catch (err: any) {
      setAppLaunched(false);
      setStatusNotice({
        tone: 'error',
        text: err?.message || 'Could not launch a UPI payment app on this device/browser.',
      });
    }
  };

  const handleConfirmAlreadyPaidClick = async () => {
    if (submitGuardRef.current || confirmSubmitting || submittingPayment) return;
    setConfirmError('');
    submitGuardRef.current = true;
    setConfirmSubmitting(true);
    try {
      if (effectiveOrder && onResubmitExistingOrderPaid) {
        await onResubmitExistingOrderPaid(effectiveOrder, {
          status: 'MANUAL_CONFIRMATION',
          message: 'Customer confirmed payment completion for owner verification.',
          appName: launchedAppLabel !== 'UPI App' ? launchedAppLabel : undefined,
        });
      } else if (session) {
        await onConfirmAlreadyPaid({
          ...session,
          lastAppLabel: launchedAppLabel,
        });
      }
      setShowPaidConfirmPrompt(false);
    } catch (err: any) {
      setConfirmError(
        err?.message || 'Could not submit your order for verification. Please try again.'
      );
    } finally {
      submitGuardRef.current = false;
      setConfirmSubmitting(false);
    }
  };

  const handleManualStatusCheck = async () => {
    if (!effectiveOrder?.id) return;
    setRefreshingStatus(true);
    try {
      await onRefreshOrderStatus(effectiveOrder.id);
    } finally {
      setRefreshingStatus(false);
    }
  };

  // RENDER STEP C: PAYMENT CONFIRMED BY OWNER (ONLY after Owner clicks Approve Payment)
  if (effectiveOrder && isConfirmed) {
    return (
      <section className="upi-checkout-shell" aria-live="polite">
        <div className="upi-status-card confirmed">
          <div className="upi-status-icon confirmed">
            <CheckCircle2 size={36} />
          </div>
          <span className="upi-status-eyebrow">PAYMENT CONFIRMED BY OWNER</span>
          <h1>Payment Confirmed!</h1>
          <p className="upi-status-lead">Payment Confirmed.</p>
          <p className="upi-status-desc">
            The store owner verified your UPI payment of{' '}
            <strong>₹{effectiveOrder.price.toFixed(2)}</strong>. Your order is now confirmed!
          </p>

          <div className="upi-meta-grid">
            <div>
              <span>Order ID</span>
              <strong>{effectiveOrder.orderNumber || effectiveOrder.id}</strong>
            </div>
            <div>
              <span>Order Amount</span>
              <strong>₹{effectiveOrder.price.toFixed(2)}</strong>
            </div>
            <div>
              <span>Payment Status</span>
              <strong className="upi-badge-text confirmed">Payment Confirmed</strong>
            </div>
            <div>
              <span>Order Status</span>
              <strong>
                {effectiveOrder.status === 'Preparing Your Order'
                  ? 'Payment Confirmed'
                  : effectiveOrder.status}
              </strong>
            </div>
          </div>

          <div className="upi-action-row">
            <button type="button" className="primary-btn" onClick={onGoToMyOrders}>
              Track Order in My Orders
            </button>
            <button type="button" className="secondary-btn" onClick={onBackToShop}>
              <ArrowLeft size={16} /> Continue Shopping
            </button>
          </div>
        </div>
      </section>
    );
  }

  // RENDER STEP B: SUBMITTED FOR OWNER VERIFICATION (ONLY AFTER confirming "I've Already Paid")
  if (effectiveOrder && isWaitingForOwner) {
    return (
      <section className="upi-checkout-shell" aria-live="polite">
        <div className="upi-status-card waiting">
          <div className="upi-status-icon waiting">
            <Clock size={36} />
          </div>
          <span className="upi-status-eyebrow upi-status-badge-pending-verify">
            Payment Verification Pending
          </span>
          <h1>Payment submitted for verification</h1>
          <p className="upi-status-desc">
            Your order has been sent to the owner for manual payment verification.
          </p>

          <div className="upi-meta-grid">
            <div>
              <span>Order ID</span>
              <strong>{effectiveOrder.orderNumber || effectiveOrder.id}</strong>
            </div>
            <div>
              <span>Order Amount</span>
              <strong>₹{effectiveOrder.price.toFixed(2)}</strong>
            </div>
            <div>
              <span>Status</span>
              <strong className="upi-badge-text waiting">Payment Verification Pending</strong>
            </div>
            <div>
              <span>Payee UPI</span>
              <strong>{effectiveUpiId || 'Store UPI'}</strong>
            </div>
          </div>

          <div className="upi-items-mini">
            <div className="upi-items-mini-head">
              <span>
                Order Summary ({displayItems.length}{' '}
                {displayItems.length === 1 ? 'item' : 'items'})
              </span>
              <span>{displayCustomerName}</span>
            </div>
            {displayItems.map((it, idx) => (
              <div className="upi-items-mini-row" key={`${effectiveOrder.id}_wait_${idx}`}>
                <span>
                  {it.productName} × {it.quantity}
                  {it.colour ? ` (${it.colour})` : ''}
                </span>
                <strong>₹{it.subtotal.toFixed(2)}</strong>
              </div>
            ))}
          </div>

          <div className="upi-action-row">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => void handleManualStatusCheck()}
              disabled={refreshingStatus}
            >
              <RefreshCw size={15} className={refreshingStatus ? 'spin' : ''} />
              {refreshingStatus ? 'Checking status…' : 'Check Confirmation Status'}
            </button>
            <button type="button" className="primary-btn" onClick={onGoToMyOrders}>
              View in My Orders
            </button>
          </div>

          <p className="upi-refresh-note">
            You can safely refresh this page — your Order ID and verification status are saved.
          </p>
        </div>
      </section>
    );
  }

  // RENDER STEP A: PRE-ORDER PAYMENT PAGE (NO official order created yet unless retrying a rejected order)
  return (
    <section className="upi-checkout-shell">
      <div className="upi-payment-card">
        <div className="upi-payment-header">
          <div>
            <span className="upi-status-eyebrow">
              {isRejected ? 'PAYMENT REJECTED · RETRY PAYMENT' : 'ADULT SECTION · UPI PAYMENT'}
            </span>
            <h1>{isRejected ? 'Retry UPI Payment' : 'Pay via UPI App'}</h1>
            <p>
              {isRejected && effectiveOrder ? (
                <>
                  Previous payment for order <strong>{effectiveOrder.orderNumber || effectiveOrder.id}</strong>{' '}
                  was rejected. Pay securely inside your UPI app using your UPI PIN.
                </>
              ) : (
                <>
                  Complete your payment of <strong>₹{displayAmount.toFixed(2)}</strong> in your UPI app
                  using your UPI PIN, then return to Playnix. Your official order is only submitted after
                  payment confirmation.
                </>
              )}
            </p>
          </div>
          <div className="upi-amount-pill">
            <span>Order Amount</span>
            <strong>₹{displayAmount.toFixed(2)}</strong>
          </div>
        </div>

        <div className="upi-meta-grid">
          <div>
            <span>Payee Store</span>
            <strong>{effectiveStoreName}</strong>
          </div>
          <div>
            <span>Owner UPI ID</span>
            <strong>{effectiveUpiId || 'Not configured yet'}</strong>
          </div>
          <div>
            <span>Order Amount</span>
            <strong>₹{displayAmount.toFixed(2)}</strong>
          </div>
          <div>
            <span>{effectiveOrder ? 'Order ID' : 'Customer'}</span>
            <strong>
              {effectiveOrder
                ? effectiveOrder.orderNumber || effectiveOrder.id
                : displayCustomerName || 'Checkout Session'}
            </strong>
          </div>
        </div>

        {statusNotice && (
          <div className={`upi-notice-box ${statusNotice.tone}`} role="alert">
            {statusNotice.tone === 'error' ? (
              <XCircle size={18} />
            ) : statusNotice.tone === 'warning' ? (
              <AlertCircle size={18} />
            ) : (
              <Smartphone size={18} />
            )}
            <span>{statusNotice.text}</span>
          </div>
        )}

        {/* Active UPI App Launch / Return Helper */}
        {appLaunched && (
          <div className="upi-launched-panel">
            <div className="upi-launched-top">
              <RefreshCw size={18} className="spin" />
              <div>
                <strong>Complete payment in {launchedAppLabel}</strong>
                <p>
                  Enter your UPI PIN inside {launchedAppLabel} to pay{' '}
                  <strong>₹{displayAmount.toFixed(2)}</strong>. If your phone does not return to
                  Playnix automatically afterward, switch back to this page or tap{' '}
                  <strong>Return to Website</strong>.
                </p>
              </div>
            </div>
            <div className="upi-launched-actions">
              <button
                type="button"
                className="primary-btn"
                onClick={() => handleAppReturnEvent()}
              >
                <ExternalLink size={15} /> Return to Website
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() =>
                  handleAppReturnEvent({
                    status: 'CANCELLED',
                    message:
                      'Payment was cancelled or closed in your UPI app. No order has been created — tap Pay Now whenever you want to pay.',
                  })
                }
              >
                Cancel Attempt
              </button>
            </div>
          </div>
        )}

        {/* Primary Pay Now CTA & App Chooser */}
        <div className="upi-pay-buttons-section">
          <button
            type="button"
            className="primary-btn full-btn upi-main-pay-btn"
            disabled={!hasConfiguredUpi || confirmSubmitting || submittingPayment}
            onClick={() => handleTriggerUpiPay('chooser')}
          >
            <Smartphone size={18} />
            {`Pay Now · ₹${displayAmount.toFixed(2)}`}
          </button>

          <p className="upi-instruction-line">
            Tap <strong>Pay Now</strong> above if your UPI app has not opened yet, or pick your UPI app directly below:
          </p>

          <div className="upi-app-quick-grid" aria-label="Choose a UPI app">
            <button
              type="button"
              className="upi-app-btn"
              disabled={!hasConfiguredUpi || confirmSubmitting || submittingPayment}
              onClick={() => handleTriggerUpiPay('phonepe')}
            >
              <span className="upi-app-dot phonepe">Pe</span>
              PhonePe
            </button>
            <button
              type="button"
              className="upi-app-btn"
              disabled={!hasConfiguredUpi || confirmSubmitting || submittingPayment}
              onClick={() => handleTriggerUpiPay('gpay')}
            >
              <span className="upi-app-dot gpay">G</span>
              Google Pay
            </button>
            <button
              type="button"
              className="upi-app-btn"
              disabled={!hasConfiguredUpi || confirmSubmitting || submittingPayment}
              onClick={() => handleTriggerUpiPay('paytm')}
            >
              <span className="upi-app-dot paytm">P</span>
              Paytm
            </button>
            <button
              type="button"
              className="upi-app-btn"
              disabled={!hasConfiguredUpi || confirmSubmitting || submittingPayment}
              onClick={() => handleTriggerUpiPay('chooser')}
            >
              <RotateCcw size={14} />
              Other UPI App
            </button>
          </div>
        </div>

        {paymentQrUrl && (
          <div className="upi-qr-fallback-wrap">
            <button
              type="button"
              className="upi-qr-toggle-btn"
              onClick={() => setShowFallbackQr((v) => !v)}
            >
              <QrCode size={15} />
              {showFallbackQr ? 'Hide Store QR Code' : 'Paying from another phone? Show Store QR Code'}
            </button>
            {showFallbackQr && (
              <div className="upi-qr-fallback-body">
                <img src={paymentQrUrl} alt="Store UPI QR Code" className="payment-qr-image" />
                <p>
                  Scan with any UPI app and pay exact amount{' '}
                  <strong>₹{displayAmount.toFixed(2)}</strong>.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="upi-items-mini">
          <div className="upi-items-mini-head">
            <span>Items in checkout ({displayItems.length})</span>
            <span>{displayCustomerName}</span>
          </div>
          {displayItems.map((it, idx) => (
            <div className="upi-items-mini-row" key={`upi_item_${idx}_${it.productId}`}>
              <span>
                {it.productName} × {it.quantity}
                {it.colour ? ` (${it.colour})` : ''}
              </span>
              <strong>₹{it.subtotal.toFixed(2)}</strong>
            </div>
          ))}
        </div>

        <div className="secure-note" style={{ marginTop: 14 }}>
          <ShieldCheck size={16} /> Playnix never collects or stores your UPI PIN. No order is created until payment is submitted.
        </div>

        <div className="upi-footer-links">
          {!effectiveOrder ? (
            <button type="button" className="back-link" onClick={onBackToCheckoutForm}>
              <ArrowLeft size={15} /> Edit order details
            </button>
          ) : (
            <button type="button" className="back-link" onClick={onGoToMyOrders}>
              View in My Orders
            </button>
          )}
          <button type="button" className="back-link" onClick={onBackToShop}>
            Back to shop
          </button>
        </div>
      </div>

      {/* VISUALLY SEPARATE COLLAPSIBLE "Other Information" SECTION (COLLAPSED BY DEFAULT) */}
      <div className="upi-other-info-card">
        <button
          type="button"
          className="upi-other-info-trigger"
          aria-expanded={otherInfoExpanded}
          onClick={() => {
            setOtherInfoExpanded((prev) => !prev);
            setConfirmError('');
          }}
        >
          <span className="upi-other-info-title">Other Information</span>
          <ChevronDown
            size={18}
            className={`upi-other-info-chevron ${otherInfoExpanded ? 'open' : ''}`}
          />
        </button>

        <div
          className={`upi-other-info-collapse ${otherInfoExpanded ? 'open' : ''}`}
          aria-hidden={!otherInfoExpanded}
        >
          <div className="upi-other-info-inner">
            <p className="upi-other-info-note">
              If you have already sent <strong>₹{displayAmount.toFixed(2)}</strong> to{' '}
              <strong>{effectiveUpiId || effectiveStoreName}</strong> in your UPI app and returned
              here manually, you can submit your order for owner payment verification below.
            </p>

            {confirmError && (
              <p className="error-msg" style={{ margin: '0 0 10px' }}>
                {confirmError}
              </p>
            )}

            {!showPaidConfirmPrompt ? (
              <button
                type="button"
                className="primary-btn full-btn upi-already-paid-btn"
                disabled={confirmSubmitting || submittingPayment}
                onClick={() => {
                  setConfirmError('');
                  setShowPaidConfirmPrompt(true);
                }}
              >
                <CheckCircle2 size={17} />
                I&apos;ve Already Paid
              </button>
            ) : (
              <div className="upi-already-paid-confirm" role="region" aria-label="Confirm payment submission">
                <p>
                  Have you completed the payment? Your payment will be checked by the owner.
                </p>
                <div className="upi-already-paid-confirm-actions">
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={confirmSubmitting || submittingPayment}
                    onClick={() => void handleConfirmAlreadyPaidClick()}
                  >
                    <CheckCircle2 size={15} />
                    {confirmSubmitting || submittingPayment
                      ? 'Submitting Order…'
                      : 'Confirm & Submit Order'}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={confirmSubmitting || submittingPayment}
                    onClick={() => {
                      setShowPaidConfirmPrompt(false);
                      setConfirmError('');
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
