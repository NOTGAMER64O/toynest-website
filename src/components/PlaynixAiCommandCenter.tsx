import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  type AiActionProposal,
  type AiCommandResponse,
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
  response?: AiCommandResponse;
  proposalResolvedStatus?: 'confirmed' | 'cancelled' | 'expired';
  proposalResultMessage?: string;
}

interface PlaynixAiCommandCenterProps {
  storeStatus: StoreOrderingStatus;
  orders: Order[];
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
  'Show me all pending orders',
  'How many orders did we receive today?',
  'Weekly order summary',
  'Disable ordering for two hours',
];

export const PlaynixAiCommandCenter: React.FC<PlaynixAiCommandCenterProps> = ({
  storeStatus,
  orders,
  onOpenOrderInDashboard,
  onRefreshAutomationData,
  onAutomationMutationApplied,
}) => {
  const [commandInput, setCommandInput] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [confirmingProposalId, setConfirmingProposalId] = useState<string | null>(null);
  const [conversationId] = useState<string>(
    () => `cmd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  );
  const [activeContext, setActiveContext] = useState<{
    lastReferencedOrderId?: string;
    lastReferencedProductId?: string;
  }>({});
  const [messages, setMessages] = useState<CommandThreadMessage[]>([
    {
      id: 'welcome_msg',
      role: 'ai',
      at: new Date().toISOString(),
      text:
        'Ready to manage orders and products. Type an instruction in plain English — any store change asks for confirmation before executing.',
    },
  ]);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const sendNaturalCommand = async (rawCommand: string) => {
    const clean = rawCommand.trim();
    if (!clean || sending) return;

    const ownerMsg: CommandThreadMessage = {
      id: `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      role: 'owner',
      text: clean,
      at: new Date().toISOString(),
    };
    const nextHistory = [...messages.slice(-8), ownerMsg].map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, ownerMsg]);
    setCommandInput('');
    setSending(true);

    try {
      const resp = await postOwnerAiJson<AiCommandResponse>('/api/owner/ai/command', {
        command: clean,
        conversationId,
        history: nextHistory,
        activeContext,
      });

      if (resp.activeContext) {
        setActiveContext(resp.activeContext);
      }

      const aiMsg: CommandThreadMessage = {
        id: `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        role: 'ai',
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
    setConfirmingProposalId(proposal.proposalId);
    try {
      const res = await postOwnerAiJson('/api/owner/ai/confirm', {
        proposalId: proposal.proposalId,
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                proposalResolvedStatus: 'confirmed',
                proposalResultMessage: res.resultMessage || 'Executed successfully.',
              }
            : m
        )
      );
      if (onAutomationMutationApplied) {
        await onAutomationMutationApplied(res);
      }
    } catch (err: any) {
      const isExpired = err?.status === 410;
      const alreadyDone = err?.status === 409;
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
                proposalResultMessage: 'Action cancelled — no store data was modified.',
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

  // ============================================================================
  // NATURAL-LANGUAGE COMMAND CENTER
  // ============================================================================
  return (
    <div className="playnix-cmd-center">
      {/* Live Storefront Status Bar */}
      <div className={`playnix-cmd-status-strip ${storeStatus.acceptingOrders ? 'is-open' : 'is-closed'}`}>
        <div className="playnix-cmd-status-main">
          <span className={`playnix-cmd-dot ${storeStatus.acceptingOrders ? 'open' : 'closed'}`} />
          <div>
            <strong>
              {storeStatus.acceptingOrders ? 'Store Open · Accepting Orders' : 'Store Ordering Paused / Closed'}
            </strong>
            <small>
              {storeStatus.acceptingOrders
                ? storeStatus.storeHoursActive && storeStatus.openTimeIST && storeStatus.closeTimeIST
                  ? `Daily hours: ${formatHHMM12h(storeStatus.openTimeIST)} – ${formatHHMM12h(storeStatus.closeTimeIST)} IST`
                  : '24/7 ordering enabled'
                : storeStatus.reason || 'Ordering paused'}
            </small>
          </div>
        </div>
      </div>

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
                  <strong>{msg.role === 'owner' ? 'Owner' : 'Playnix AI'}</strong>
                  <span>{formatInIST(msg.at)}</span>
                </div>
                <p className="playnix-cmd-msg-text">{msg.text}</p>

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
                        <span>Completed</span>
                        <strong>{resp.summaryReport.completedCount}</strong>
                      </div>
                      <div>
                        <span>Cancelled</span>
                        <strong>{resp.summaryReport.cancelledCount}</strong>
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

                {/* Confirmation Card (Required before executing changes) */}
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
                      <span className="playnix-cmd-proposal-badge">
                        {resolvedState
                          ? resolvedState.toUpperCase()
                          : proposal.riskLevel === 'high'
                          ? 'HIGH IMPACT · CONFIRM'
                          : 'CONFIRMATION REQUIRED'}
                      </span>
                    </div>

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

                    {!resolvedState ? (
                      <div className="playnix-cmd-proposal-actions">
                        <button
                          type="button"
                          className="primary-btn"
                          disabled={confirmingProposalId === proposal.proposalId}
                          onClick={() => void handleConfirmProposal(msg.id, proposal)}
                        >
                          <CheckCircle2 size={15} />
                          {confirmingProposalId === proposal.proposalId
                            ? 'Executing...'
                            : 'Confirm & Execute'}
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
                      <div className={`playnix-cmd-proposal-result is-${resolvedState}`}>
                        {resolvedState === 'confirmed' ? (
                          <CheckCircle2 size={15} />
                        ) : (
                          <XCircle size={15} />
                        )}
                        <span>{msg.proposalResultMessage || 'Done.'}</span>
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
            placeholder='Try: "Move order 105 to tomorrow", "Change the price of Mini flower pot to ₹65", or "Stop accepting orders after 8 PM"'
            disabled={sending}
            aria-label="Natural language instruction for Playnix AI"
          />
          <button
            type="submit"
            className="primary-btn"
            disabled={sending || !commandInput.trim()}
          >
            <Send size={15} />
            {sending ? 'Thinking...' : 'Run'}
          </button>
        </form>
      </div>
  );
};
