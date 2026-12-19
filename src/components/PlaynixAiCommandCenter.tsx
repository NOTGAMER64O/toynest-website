import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FlaskConical,
  Globe,
  History,
  Layers,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Undo2,
  XCircle,
} from 'lucide-react';
import {
  type AiActionProposal,
  type AiCommandHistoryEntry,
  type AiCommandResponse,
  type AiExecutionEnvironment,
  type AiReasoningAnalysis,
  type AiVerificationSummary,
  type Order,
  type StoreOrderingStatus,
  formatHHMM12h,
  formatInIST,
} from '../defaultData';
import {
  getOwnerAuthHeaders,
  notifyOwnerSessionUnauthorized,
} from '../utils/ownerAuthClient';

interface CommandThreadMessage {
  id: string;
  role: 'owner' | 'ai';
  text: string;
  at: string;
  environment?: AiExecutionEnvironment;
  response?: AiCommandResponse;
  proposalResolvedStatus?: 'confirmed' | 'cancelled' | 'expired';
  proposalResultMessage?: string;
  verificationSummary?: AiVerificationSummary;
}

interface PlaynixAiCommandCenterProps {
  storeStatus: StoreOrderingStatus;
  orders: Order[];
  isPreviewEnvironment?: boolean;
  onOpenOrderInDashboard?: (order: Order) => void;
  onRefreshAutomationData?: () => Promise<void>;
  onAutomationMutationApplied?: (payload?: any) => Promise<void>;
}

async function postOwnerAiJson<T = any>(url: string, body: Record<string, any>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: getOwnerAuthHeaders(url, {
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      notifyOwnerSessionUnauthorized(url);
    }
    const err: any = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

const QUICK_PROMPT_CHIPS = [
  'Find products costing more than ₹500',
  'Increase every product in Cars category by ₹1',
  'Reduce all product prices by 5%',
  'Show delayed and pending orders',
  'Close ordering and show: We are under maintenance.',
];

export const PlaynixAiCommandCenter: React.FC<PlaynixAiCommandCenterProps> = ({
  storeStatus,
  orders,
  isPreviewEnvironment = false,
  onOpenOrderInDashboard,
  onRefreshAutomationData,
  onAutomationMutationApplied,
}) => {
  const [commandInput, setCommandInput] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [confirmingProposalId, setConfirmingProposalId] = useState<string | null>(null);
  const [liveConfirmChecked, setLiveConfirmChecked] = useState<Record<string, boolean>>({});
  const [environment, setEnvironment] = useState<AiExecutionEnvironment>(() =>
    isPreviewEnvironment ? 'preview' : 'production'
  );
  const [serverPreviewAllowed, setServerPreviewAllowed] = useState<boolean>(isPreviewEnvironment);
  const [previewSandboxActive, setPreviewSandboxActive] = useState<boolean>(
    Boolean(storeStatus.previewSandboxActive)
  );
  const [resettingSandbox, setResettingSandbox] = useState<boolean>(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState<boolean>(false);
  const [actionHistory, setActionHistory] = useState<AiCommandHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [historyBanner, setHistoryBanner] = useState<{ text: string; isError?: boolean } | null>(null);
  const [conversationId] = useState<string>(
    () => `cmd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  );
  const [activeContext, setActiveContext] = useState<{
    lastReferencedOrderId?: string;
    lastReferencedProductId?: string;
    lastOrderIds?: string[];
    lastProductIds?: string[];
  }>({});
  const [messages, setMessages] = useState<CommandThreadMessage[]>([
    {
      id: 'welcome_msg',
      role: 'ai',
      at: new Date().toISOString(),
      text: isPreviewEnvironment
        ? 'Command Centre ready. You are currently in Preview Sandbox mode — test website controls, maintenance notices, order updates, and scheduled customer notes safely without touching the live website.'
        : 'Command Centre ready on Live Website mode. Give natural instructions for orders, maintenance mode, announcements, products, or customer notes — changes require confirmation before executing.',
    },
  ]);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await postOwnerAiJson<{
        success: boolean;
        isPreviewAllowed?: boolean;
        previewSandboxActive?: boolean;
        history?: AiCommandHistoryEntry[];
      }>('/api/owner/ai/history', {});
      const allowed = Boolean(res.isPreviewAllowed);
      setServerPreviewAllowed(allowed);
      if (!allowed) {
        setEnvironment('production');
      }
      setPreviewSandboxActive(Boolean(res.previewSandboxActive));
      if (Array.isArray(res.history)) {
        setActionHistory(res.history);
      }
    } catch {
      // ignore initial history load failure gracefully
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    setPreviewSandboxActive(Boolean(storeStatus.previewSandboxActive));
  }, [storeStatus.previewSandboxActive]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const effectiveEnv: AiExecutionEnvironment =
    serverPreviewAllowed && environment === 'preview' ? 'preview' : 'production';

  const sendNaturalCommand = async (rawCommand: string) => {
    const clean = rawCommand.trim();
    if (!clean || sending) return;

    const ownerMsg: CommandThreadMessage = {
      id: `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      role: 'owner',
      text: clean,
      environment: effectiveEnv,
      at: new Date().toISOString(),
    };
    const nextHistory = [...messages.slice(-8), ownerMsg].map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, ownerMsg]);
    setCommandInput('');
    setSending(true);
    setHistoryBanner(null);

    try {
      const resp = await postOwnerAiJson<AiCommandResponse>('/api/owner/ai/command', {
        command: clean,
        conversationId,
        environment: effectiveEnv,
        history: nextHistory,
        activeContext,
      });

      if (resp.activeContext) {
        setActiveContext(resp.activeContext);
      }

      const aiMsg: CommandThreadMessage = {
        id: `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        role: 'ai',
        environment: resp.environment || effectiveEnv,
        text: resp.reply || resp.clarificationQuestion || 'Command processed.',
        at: new Date().toISOString(),
        response: resp,
      };
      setMessages((prev) => [...prev, aiMsg]);

      if (onRefreshAutomationData && resp.status === 'answered') {
        void onRefreshAutomationData();
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now().toString(36)}`,
          role: 'ai',
          environment: effectiveEnv,
          text: err?.message || 'Could not process that command right now.',
          at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleConfirmProposal = async (msgId: string, proposal: AiActionProposal) => {
    if (confirmingProposalId) return;
    if (
      proposal.environment === 'production' &&
      proposal.requiresExplicitLiveConfirm &&
      !liveConfirmChecked[proposal.proposalId]
    ) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                proposalResultMessage:
                  'Please tick the live-website acknowledgment checkbox before executing on Production.',
              }
            : m
        )
      );
      return;
    }

    setConfirmingProposalId(proposal.proposalId);
    try {
      const res = await postOwnerAiJson('/api/owner/ai/confirm', {
        proposalId: proposal.proposalId,
        explicitLiveConfirm: liveConfirmChecked[proposal.proposalId] === true,
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                proposalResolvedStatus: 'confirmed',
                proposalResultMessage: res.resultMessage || 'Executed successfully.',
                verificationSummary: res.verificationSummary,
              }
            : m
        )
      );
      if (res.historyEntry) {
        setActionHistory((prev) => [res.historyEntry, ...prev.filter((h) => h.id !== res.historyEntry.id)]);
      } else {
        void loadHistory();
      }
      if (res.environment === 'preview') {
        setPreviewSandboxActive(true);
      }
      if (onAutomationMutationApplied) {
        await onAutomationMutationApplied(res);
      }
    } catch (err: any) {
      const isExpired = err?.status === 410;
      const alreadyDone = err?.status === 409;
      if (err?.data?.historyEntry) {
        setActionHistory((prev) => [err.data.historyEntry, ...prev]);
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                ...(isExpired ? { proposalResolvedStatus: 'expired' as const } : {}),
                ...(alreadyDone ? { proposalResolvedStatus: 'confirmed' as const } : {}),
                proposalResultMessage: err?.message || 'Confirmation failed.',
              }
            : m
        )
      );
    } finally {
      setConfirmingProposalId(null);
    }
  };

  const handleRejectProposal = async (msgId: string, proposal: AiActionProposal) => {
    if (confirmingProposalId) return;
    setConfirmingProposalId(proposal.proposalId);
    try {
      await postOwnerAiJson('/api/owner/ai/reject-proposal', {
        proposalId: proposal.proposalId,
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                proposalResolvedStatus: 'cancelled',
                proposalResultMessage: 'Action cancelled — no website data was modified.',
              }
            : m
        )
      );
      if (onAutomationMutationApplied) {
        await onAutomationMutationApplied();
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                proposalResolvedStatus: 'cancelled',
                proposalResultMessage: 'Cancelled locally.',
              }
            : m
        )
      );
    } finally {
      setConfirmingProposalId(null);
    }
  };

  const handleRevertHistoryEntry = async (entry: AiCommandHistoryEntry) => {
    if (revertingId) return;
    setRevertingId(entry.id);
    setHistoryBanner(null);
    try {
      const res = await postOwnerAiJson('/api/owner/ai/revert', { historyId: entry.id });
      if (res.entry) {
        setActionHistory((prev) => prev.map((h) => (h.id === entry.id ? res.entry : h)));
      } else {
        await loadHistory();
      }
      setHistoryBanner({ text: res.resultMessage || `Reverted "${entry.title}".` });
      if (onAutomationMutationApplied) {
        await onAutomationMutationApplied(res);
      }
    } catch (err: any) {
      setHistoryBanner({
        text: err?.message || 'Could not revert this action.',
        isError: true,
      });
    } finally {
      setRevertingId(null);
    }
  };

  const handleResetPreviewSandbox = async () => {
    if (resettingSandbox) return;
    setResettingSandbox(true);
    setHistoryBanner(null);
    try {
      const res = await postOwnerAiJson('/api/owner/ai/preview-reset', {});
      setPreviewSandboxActive(false);
      setHistoryBanner({ text: res.resultMessage || 'Preview sandbox cleared.' });
      if (onAutomationMutationApplied) {
        await onAutomationMutationApplied(res);
      }
      await loadHistory();
    } catch (err: any) {
      setHistoryBanner({
        text: err?.message || 'Failed to clear preview sandbox.',
        isError: true,
      });
    } finally {
      setResettingSandbox(false);
    }
  };

  const renderReasoningBox = (reasoning?: AiReasoningAnalysis) => {
    if (!reasoning) return null;
    const hasWarnings =
      (Array.isArray(reasoning.conflicts) && reasoning.conflicts.length > 0) ||
      (Array.isArray(reasoning.consequences) && reasoning.consequences.length > 0);
    return (
      <div className={`playnix-cmd-reasoning ${reasoning.feasibility !== 'possible' ? 'is-blocked' : ''}`}>
        <div className="playnix-cmd-reasoning-head">
          <Sparkles size={14} />
          <strong>AI Understanding &amp; Reasoning</strong>
          {reasoning.targetFeatures.length > 0 && (
            <span className="playnix-cmd-reasoning-features">
              {reasoning.targetFeatures.join(' · ')}
            </span>
          )}
        </div>
        <p className="playnix-cmd-reasoning-goal">{reasoning.understoodGoal}</p>
        {hasWarnings && (
          <div className="playnix-cmd-reasoning-notes">
            {reasoning.conflicts.map((c, idx) => (
              <div key={`cf-${idx}`} className="playnix-cmd-reasoning-item is-conflict">
                <AlertTriangle size={13} />
                <span>{c}</span>
              </div>
            ))}
            {reasoning.consequences.map((c, idx) => (
              <div key={`cq-${idx}`} className="playnix-cmd-reasoning-item is-consequence">
                <Clock size={13} />
                <span>{c}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="playnix-cmd-center">
      {/* Live Storefront Status & Execution Mode Bar */}
      <div
        className={`playnix-cmd-status-strip ${storeStatus.acceptingOrders ? 'is-open' : 'is-closed'} ${
          storeStatus.maintenanceMode ? 'is-maintenance' : ''
        }`}
      >
        <div className="playnix-cmd-status-main">
          <span className={`playnix-cmd-dot ${storeStatus.acceptingOrders ? 'open' : 'closed'}`} />
          <div>
            <strong>
              {storeStatus.maintenanceMode
                ? 'Maintenance Mode Active · Checkout Disabled'
                : storeStatus.acceptingOrders
                ? 'Store Open · Accepting Orders'
                : 'Store Ordering Paused / Closed'}
            </strong>
            <small>
              {storeStatus.acceptingOrders
                ? storeStatus.announcementEnabled && storeStatus.announcementText
                  ? `Banner live: "${storeStatus.announcementText}"`
                  : storeStatus.storeHoursActive && storeStatus.openTimeIST && storeStatus.closeTimeIST
                  ? `Daily hours: ${formatHHMM12h(storeStatus.openTimeIST)} – ${formatHHMM12h(storeStatus.closeTimeIST)} IST`
                  : '24/7 ordering enabled'
                : storeStatus.maintenanceMessage || storeStatus.reason || 'Ordering paused'}
            </small>
          </div>
        </div>

        <div className="playnix-cmd-status-actions">
          {serverPreviewAllowed ? (
            <div className="playnix-cmd-env-switch" role="group" aria-label="Execution Environment">
              <button
                type="button"
                className={`playnix-cmd-env-btn ${effectiveEnv === 'preview' ? 'active is-preview' : ''}`}
                onClick={() => setEnvironment('preview')}
              >
                <FlaskConical size={13} /> Preview Sandbox
              </button>
              <button
                type="button"
                className={`playnix-cmd-env-btn ${effectiveEnv === 'production' ? 'active is-live' : ''}`}
                onClick={() => setEnvironment('production')}
              >
                <Globe size={13} /> Live Website
              </button>
            </div>
          ) : (
            <span className="playnix-cmd-stat-meta">
              <Globe size={13} /> Live Website
            </span>
          )}

          {serverPreviewAllowed && previewSandboxActive && (
            <button
              type="button"
              className="secondary-btn owner-q-action-btn"
              disabled={resettingSandbox}
              onClick={() => void handleResetPreviewSandbox()}
              title="Discard preview sandbox changes and mirror the live website again"
            >
              <RotateCcw size={13} /> {resettingSandbox ? 'Resetting…' : 'Reset Sandbox'}
            </button>
          )}

          <button
            type="button"
            className={`secondary-btn owner-q-action-btn ${showHistoryDrawer ? 'is-active' : ''}`}
            onClick={() => {
              const next = !showHistoryDrawer;
              setShowHistoryDrawer(next);
              if (next) void loadHistory();
            }}
          >
            <History size={13} /> History ({actionHistory.length})
          </button>
        </div>
      </div>

      {/* Preview vs Production Safety Notice */}
      {effectiveEnv === 'preview' && serverPreviewAllowed && (
        <div className="playnix-cmd-env-notice is-preview" role="status">
          <FlaskConical size={15} />
          <span>
            <strong>Preview Sandbox Mode:</strong> Commands execute in an isolated local preview without modifying live Firebase data or your Vercel website.
            {previewSandboxActive ? ' Active sandbox overrides are currently shown in this preview.' : ''}
          </span>
        </div>
      )}
      {effectiveEnv === 'production' && (
        <div className="playnix-cmd-env-notice is-live" role="status">
          <Globe size={15} />
          <span>
            <strong>Live Production Mode:</strong> Confirmed actions update the real Playnix storefront and Firebase database. High-impact actions require explicit acknowledgment.
          </span>
        </div>
      )}

      {/* Action History & Reversal Panel */}
      {showHistoryDrawer && (
        <div className="playnix-cmd-history-panel">
          <div className="playnix-cmd-history-head">
            <div>
              <strong>Command Action History &amp; Reversal</strong>
              <small>Every executed command records timestamp, target environment, result, and snapshot rollback.</small>
            </div>
            <button
              type="button"
              className="secondary-btn owner-q-action-btn"
              disabled={historyLoading}
              onClick={() => void loadHistory()}
            >
              Refresh
            </button>
          </div>
          {historyBanner && (
            <div className={`playnix-cmd-history-banner ${historyBanner.isError ? 'is-error' : ''}`}>
              {historyBanner.text}
            </div>
          )}
          {actionHistory.length === 0 ? (
            <p className="playnix-cmd-history-empty">No executed commands recorded yet in this session.</p>
          ) : (
            <div className="playnix-cmd-history-list">
              {actionHistory.map((h) => (
                <div key={h.id} className={`playnix-cmd-history-row is-${h.status}`}>
                  <div className="playnix-cmd-history-info">
                    <div className="playnix-cmd-history-top">
                      <span className={`playnix-cmd-env-tag is-${h.environment}`}>
                        {h.environment === 'preview' ? 'PREVIEW' : 'LIVE'}
                      </span>
                      <strong>{h.title}</strong>
                      <span className={`playnix-cmd-status-tag is-${h.status}`}>
                        {h.status.toUpperCase()}
                      </span>
                      <small>{formatInIST(h.timestamp)}</small>
                    </div>
                    <p className="playnix-cmd-history-res">{h.resultMessage}</p>
                    {h.commandText && (
                      <small className="playnix-cmd-history-prompt">Instruction: “{h.commandText}”</small>
                    )}
                  </div>
                  {h.status === 'executed' && h.reversible && (
                    <button
                      type="button"
                      className="secondary-btn owner-q-action-btn"
                      disabled={revertingId === h.id}
                      onClick={() => void handleRevertHistoryEntry(h)}
                    >
                      <Undo2 size={13} />
                      {revertingId === h.id ? 'Reverting…' : 'Reverse'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Conversational Timeline */}
      <div className="playnix-cmd-thread" aria-live="polite">
        {messages.map((msg) => {
          const resp = msg.response;
          const proposal = resp?.proposal;
          const resolvedState = msg.proposalResolvedStatus;

          return (
            <div
              key={msg.id}
              className={`playnix-cmd-msg ${msg.role === 'owner' ? 'from-owner' : 'from-ai'}`}
            >
              <div className="playnix-cmd-msg-meta">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <strong>{msg.role === 'owner' ? 'Owner' : 'Playnix AI'}</strong>
                  {msg.environment && (
                    <span className={`playnix-cmd-env-tag is-${msg.environment}`}>
                      {msg.environment === 'preview' ? 'PREVIEW' : 'LIVE'}
                    </span>
                  )}
                </div>
                <span>{formatInIST(msg.at)}</span>
              </div>
              <p className="playnix-cmd-msg-text">{msg.text}</p>

              {/* Intelligent Reasoning Box (when no proposal or to explain non-mutating check/impossibility) */}
              {resp?.reasoning && !proposal && renderReasoningBox(resp.reasoning)}

              {/* Order Summary Report Card */}
              {resp?.summaryReport && (
                <div className="playnix-cmd-report-card">
                  <div className="playnix-cmd-report-head">
                    <strong>{resp.summaryReport.periodLabel}</strong>
                    <span>
                      Child: {resp.summaryReport.childCount} · Adult: {resp.summaryReport.adultCount}
                    </span>
                  </div>
                  <div className="playnix-cmd-report-kpis">
                    <div>
                      <span>Total Orders</span>
                      <strong>{resp.summaryReport.totalOrders}</strong>
                    </div>
                    <div>
                      <span>Pending</span>
                      <strong>{resp.summaryReport.pendingCount}</strong>
                    </div>
                    <div>
                      <span>Delayed</span>
                      <strong>{resp.summaryReport.delayedCount ?? 0}</strong>
                    </div>
                    <div>
                      <span>Completed</span>
                      <strong>{resp.summaryReport.completedCount}</strong>
                    </div>
                    <div>
                      <span>Gross Value</span>
                      <strong>₹{resp.summaryReport.totalRevenue.toLocaleString('en-IN')}</strong>
                    </div>
                  </div>
                  {resp.summaryReport.topProducts.length > 0 && (
                    <div className="playnix-cmd-report-top">
                      <span className="kpi-label">Top Items:</span>{' '}
                      {resp.summaryReport.topProducts
                        .map((tp) => `${tp.name} (×${tp.count})`)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {/* Order Lookup / Filter List */}
              {Array.isArray(resp?.orders) && resp.orders.length > 0 && (
                <div className="playnix-cmd-results-list">
                  {resp.orders.map((ord) => {
                    const liveOrder = orders.find((o) => o.id === ord.id) || ord;
                    return (
                      <div key={ord.id} className="playnix-cmd-result-row">
                        <div className="playnix-cmd-result-info">
                          <strong>
                            {ord.orderNumber || ord.id} · {ord.name}
                          </strong>
                          <small>
                            {ord.productName} · ₹{ord.price} · Status: <b>{ord.status}</b>
                            {ord.deliveryDate ? ` · Delivery: ${ord.deliveryDate}` : ''}
                            {(ord as any).delayReason ? ` · Alert: ${(ord as any).delayReason}` : ''}
                          </small>
                        </div>
                        {onOpenOrderInDashboard && (
                          <button
                            type="button"
                            className="secondary-btn owner-q-action-btn"
                            onClick={() => onOpenOrderInDashboard(liveOrder)}
                          >
                            <ExternalLink size={13} /> Open Order
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Product Search Results */}
              {Array.isArray(resp?.products) && resp.products.length > 0 && (
                <div className="playnix-cmd-results-list">
                  {resp.products.map((prod) => (
                    <div key={prod.id} className="playnix-cmd-result-row">
                      <div className="playnix-cmd-result-info">
                        <strong>{prod.name}</strong>
                        <small>
                          ₹{prod.price} · {prod.category || 'Other'} ·{' '}
                          {prod.available === false ? 'Hidden / Draft' : 'Published'}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Ambiguity Clarification Candidates */}
              {resp?.status === 'clarification_needed' &&
                Array.isArray(resp.candidates) &&
                resp.candidates.length > 0 && (
                  <div className="playnix-cmd-candidates">
                    {resp.candidates.map((cand, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="playnix-cmd-candidate-btn"
                        disabled={sending}
                        onClick={() => {
                          if (cand.suggestedCommand) {
                            void sendNaturalCommand(cand.suggestedCommand);
                          } else {
                            setCommandInput(cand.label);
                          }
                        }}
                      >
                        <strong>{cand.label}</strong>
                        {cand.sublabel && <small>{cand.sublabel}</small>}
                      </button>
                    ))}
                  </div>
                )}

              {/* Confirmation Card (Required before executing single or multi-step changes) */}
              {proposal && (
                <div
                  className={`playnix-cmd-proposal-card ${
                    proposal.riskLevel === 'high' ? 'is-high-risk' : ''
                  } ${resolvedState ? `is-${resolvedState}` : ''}`}
                >
                  <div className="playnix-cmd-proposal-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {proposal.riskLevel === 'high' ? (
                        <ShieldAlert size={17} />
                      ) : (
                        <ShieldCheck size={17} />
                      )}
                      <strong>{proposal.title}</strong>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className={`playnix-cmd-env-tag is-${proposal.environment || 'production'}`}>
                        {proposal.environment === 'preview' ? 'PREVIEW SANDBOX' : 'LIVE WEBSITE'}
                      </span>
                      <span className="playnix-cmd-proposal-badge">
                        {resolvedState
                          ? resolvedState.toUpperCase()
                          : proposal.riskLevel === 'high'
                          ? 'HIGH IMPACT · CONFIRM'
                          : 'CONFIRMATION REQUIRED'}
                      </span>
                    </div>
                  </div>

                  {proposal.reasoning && renderReasoningBox(proposal.reasoning)}

                  {/* Multi-Step Action Plan Breakdown */}
                  {Array.isArray(proposal.steps) && proposal.steps.length > 1 && (
                    <div className="playnix-cmd-steps-box">
                      <div className="playnix-cmd-steps-head">
                        <Layers size={13} />
                        <strong>Action Plan ({proposal.steps.length} steps)</strong>
                      </div>
                      <ol className="playnix-cmd-steps-list">
                        {proposal.steps.map((st) => (
                          <li key={st.stepNumber}>
                            <strong>{st.title}:</strong> {st.summary}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Customer Note Preview Card */}
                  {proposal.communicationPreview && (
                    <div className="playnix-cmd-note-preview">
                      <div className="playnix-cmd-note-preview-head">
                        <MessageSquare size={14} />
                        <strong>
                          {proposal.communicationPreview.deliveryMode === 'scheduled'
                            ? `Scheduled Note Preview (${proposal.communicationPreview.scheduledDateIST} · ${formatHHMM12h(
                                proposal.communicationPreview.scheduledTimeIST || '09:00'
                              )} IST)`
                            : 'Customer Note Preview (Immediate)'}
                        </strong>
                      </div>
                      <p className="playnix-cmd-note-msg">
                        “{proposal.communicationPreview.recipients[0]?.message || ''}”
                      </p>
                      <div className="playnix-cmd-note-recipients">
                        {proposal.communicationPreview.recipients.map((r) => (
                          <span
                            key={r.orderId}
                            className={`playnix-cmd-recipient-chip ${r.duplicateSkipped ? 'is-dup' : ''}`}
                          >
                            {r.orderNumber} · {r.customerName}
                            {r.duplicateSkipped ? ' (Skipped duplicate)' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Bulk Product Preview Diff Table */}
                  {proposal.bulkPreview && proposal.bulkPreview.items.length > 0 && (
                    <div
                      className={`playnix-cmd-bulk-preview ${
                        proposal.bulkPreview.actionKind === 'delete' ? 'is-delete' : ''
                      }`}
                    >
                      <div className="playnix-cmd-bulk-head">
                        <strong>
                          {proposal.bulkPreview.totalChanged}{' '}
                          {proposal.bulkPreview.totalChanged === 1 ? 'product' : 'products'} will be{' '}
                          {proposal.bulkPreview.actionKind === 'delete' ? 'deleted' : 'updated'}
                        </strong>
                        {proposal.bulkPreview.skippedCount > 0 && (
                          <span>
                            {proposal.bulkPreview.skippedCount} already matching (skipped)
                          </span>
                        )}
                      </div>
                      <div className="playnix-cmd-bulk-scroll">
                        {proposal.bulkPreview.items.map((item) => (
                          <div key={item.productId} className="playnix-cmd-bulk-row">
                            <div className="playnix-cmd-bulk-info">
                              <strong>{item.name}</strong>
                              <small>{item.category}</small>
                            </div>
                            <div className="playnix-cmd-bulk-diff">
                              {item.from && (
                                <>
                                  <span className="diff-from">{item.from}</span>
                                  <ArrowRight size={12} />
                                </>
                              )}
                              <span className="diff-to">{item.to}</span>
                              {item.deltaLabel && (
                                <span className="playnix-cmd-bulk-delta">{item.deltaLabel}</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {proposal.warning && !resolvedState && (
                    <div className="playnix-cmd-proposal-warn">
                      <AlertTriangle size={14} />
                      <span>{proposal.warning}</span>
                    </div>
                  )}

                  <div className="playnix-cmd-diff-list">
                    {proposal.changes.map((chg, idx) => (
                      <div key={idx} className="playnix-cmd-diff-row">
                        <span className="diff-label">{chg.label}</span>
                        <div className="diff-values">
                          {chg.from && (
                            <>
                              <span className="diff-from">{chg.from}</span>
                              <ArrowRight size={13} />
                            </>
                          )}
                          <span className="diff-to">{chg.to}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Explicit Live Confirmation Gate for High-Impact Production Changes */}
                  {!resolvedState &&
                    proposal.environment === 'production' &&
                    proposal.requiresExplicitLiveConfirm && (
                      <label className="playnix-cmd-live-gate">
                        <input
                          type="checkbox"
                          checked={Boolean(liveConfirmChecked[proposal.proposalId])}
                          onChange={(e) =>
                            setLiveConfirmChecked((prev) => ({
                              ...prev,
                              [proposal.proposalId]: e.target.checked,
                            }))
                          }
                        />
                        <span>
                          I confirm applying this high-impact change directly to the <strong>LIVE Playnix website</strong>.
                        </span>
                      </label>
                    )}

                  {!resolvedState ? (
                    <div className="playnix-cmd-proposal-actions">
                      <button
                        type="button"
                        className="primary-btn"
                        disabled={
                          confirmingProposalId === proposal.proposalId ||
                          (proposal.environment === 'production' &&
                            proposal.requiresExplicitLiveConfirm &&
                            !liveConfirmChecked[proposal.proposalId])
                        }
                        onClick={() => void handleConfirmProposal(msg.id, proposal)}
                      >
                        <CheckCircle2 size={15} />
                        {confirmingProposalId === proposal.proposalId
                          ? 'Executing…'
                          : proposal.environment === 'preview'
                          ? 'Confirm in Preview Sandbox'
                          : 'Confirm & Apply Live'}
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={confirmingProposalId === proposal.proposalId}
                        onClick={() => void handleRejectProposal(msg.id, proposal)}
                      >
                        <XCircle size={15} /> Cancel
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`playnix-cmd-proposal-result is-${resolvedState} ${
                        msg.verificationSummary?.partialFailure ? 'is-partial' : ''
                      }`}
                    >
                      {resolvedState === 'confirmed' ? (
                        msg.verificationSummary?.partialFailure ? (
                          <AlertTriangle size={15} />
                        ) : (
                          <CheckCircle2 size={15} />
                        )
                      ) : (
                        <XCircle size={15} />
                      )}
                      <div>
                        <span>{msg.proposalResultMessage || 'Done.'}</span>
                        {resolvedState === 'confirmed' && msg.verificationSummary && (
                          <div className="playnix-cmd-verify-meta">
                            Database check: {msg.verificationSummary.verified}/
                            {msg.verificationSummary.totalAttempted} verified
                            {msg.verificationSummary.failed > 0
                              ? ` · ${msg.verificationSummary.failed} failed`
                              : ''}
                            {msg.verificationSummary.skippedUnchanged > 0
                              ? ` · ${msg.verificationSummary.skippedUnchanged} unchanged`
                              : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {!resolvedState && msg.proposalResultMessage && (
                    <div className="playnix-cmd-proposal-warn" style={{ marginTop: 4 }}>
                      <AlertTriangle size={14} />
                      <span>{msg.proposalResultMessage}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div ref={threadEndRef} />
      </div>

      {/* Quick Instruction Chips */}
      <div className="playnix-cmd-chips" role="list" aria-label="Example instructions">
        {QUICK_PROMPT_CHIPS.map((promptText) => (
          <button
            key={promptText}
            type="button"
            className="playnix-cmd-chip"
            disabled={sending}
            onClick={() => void sendNaturalCommand(promptText)}
          >
            {promptText}
          </button>
        ))}
      </div>

      {/* Natural-Language Command Bar */}
      <form
        className="playnix-cmd-input-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void sendNaturalCommand(commandInput);
        }}
      >
        <Terminal size={17} className="playnix-cmd-input-icon" />
        <input
          type="text"
          maxLength={900}
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          placeholder='e.g., "Increase Ferrari F40 price by ₹10", "Reduce all product prices by 5%", "Make Cars unavailable", or "Close ordering and show: Under maintenance"'
          disabled={sending}
          aria-label="Natural language instruction for Playnix AI"
        />
        <button
          type="submit"
          className="primary-btn"
          disabled={sending || !commandInput.trim()}
        >
          <Send size={15} />
          {sending ? 'Reasoning…' : 'Run'}
        </button>
      </form>
    </div>
  );
};
