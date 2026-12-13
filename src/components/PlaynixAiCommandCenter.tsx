import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  History,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  type AiActionProposal,
  type AiAutomationLog,
  type AiCommandResponse,
  type AiScheduledTask,
  type Order,
  type StoreOpeningHoursConfig,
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
  mode: 'commands' | 'schedules' | 'logs';
  scheduledTasks: AiScheduledTask[];
  automationLogs: AiAutomationLog[];
  storeStatus: StoreOrderingStatus;
  storeOpeningHours: StoreOpeningHoursConfig | null;
  orders: Order[];
  onOpenOrderInDashboard?: (order: Order) => void;
  onRefreshAutomationData?: () => Promise<void>;
  onAutomationMutationApplied?: (payload?: any) => Promise<void>;
  onSwitchSubView?: (view: 'commands' | 'schedules' | 'logs') => void;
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
  'Stop accepting orders after 8 PM',
  'Start accepting orders at 10 AM',
  'List scheduled tasks',
];

export const PlaynixAiCommandCenter: React.FC<PlaynixAiCommandCenterProps> = ({
  mode,
  scheduledTasks,
  automationLogs,
  storeStatus,
  storeOpeningHours,
  orders,
  onOpenOrderInDashboard,
  onRefreshAutomationData,
  onAutomationMutationApplied,
  onSwitchSubView,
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
    lastReferencedTaskId?: string;
  }>({});
  const [messages, setMessages] = useState<CommandThreadMessage[]>([
    {
      id: 'welcome_msg',
      role: 'ai',
      at: new Date().toISOString(),
      text:
        'Ready to manage orders, products, store hours, and scheduled automations. Type an instruction in plain English — any store change asks for confirmation before executing.',
    },
  ]);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  // Store Hours & Ordering Controls Form State
  const [hoursOpenInput, setHoursOpenInput] = useState<string>(
    storeOpeningHours?.openTimeIST || '10:00'
  );
  const [hoursCloseInput, setHoursCloseInput] = useState<string>(
    storeOpeningHours?.closeTimeIST || '20:00'
  );
  const [hoursAutoEnforce, setHoursAutoEnforce] = useState<boolean>(
    Boolean(storeOpeningHours?.autoEnforce)
  );
  const [hoursClosedMsg, setHoursClosedMsg] = useState<string>(
    storeOpeningHours?.closedMessage || ''
  );
  const [pauseDurationMins, setPauseDurationMins] = useState<string>('120');
  const [pauseReasonInput, setPauseReasonInput] = useState<string>('');
  const [storeCtrlSaving, setStoreCtrlSaving] = useState<boolean>(false);
  const [storeCtrlNotice, setStoreCtrlNotice] = useState<{ text: string; isError?: boolean } | null>(
    null
  );

  // Scheduled Task Management UI State
  const [taskFilter, setTaskFilter] = useState<'active' | 'all' | 'history'>('active');
  const [taskActionId, setTaskActionId] = useState<string | null>(null);
  const [runningDue, setRunningDue] = useState<boolean>(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTimeIST, setEditTimeIST] = useState<string>('09:00');
  const [editDateIST, setEditDateIST] = useState<string>('');
  const [editWinStart, setEditWinStart] = useState<string>('10:00');
  const [editWinEnd, setEditWinEnd] = useState<string>('20:00');

  // Activity Log Filter State
  const [logFilter, setLogFilter] = useState<
    'all' | 'executed' | 'scheduled' | 'pending_confirmation' | 'cancelled'
  >('all');
  const [logSearch, setLogSearch] = useState<string>('');

  useEffect(() => {
    if (storeOpeningHours) {
      setHoursOpenInput(storeOpeningHours.openTimeIST || '10:00');
      setHoursCloseInput(storeOpeningHours.closeTimeIST || '20:00');
      setHoursAutoEnforce(Boolean(storeOpeningHours.autoEnforce));
      if (storeOpeningHours.closedMessage !== undefined) {
        setHoursClosedMsg(storeOpeningHours.closedMessage || '');
      }
    }
  }, [storeOpeningHours]);

  useEffect(() => {
    if (mode === 'commands') {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, mode]);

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
      const res = await postOwnerAiJson('/api/owner/ai/reject-proposal', {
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
      if (onAutomationMutationApplied && res?.logs) {
        await onAutomationMutationApplied({ logs: res.logs });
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

  const handleDirectOrderingChange = async (enable: boolean, useDuration = false) => {
    setStoreCtrlSaving(true);
    setStoreCtrlNotice(null);
    try {
      const mins = useDuration ? Number(pauseDurationMins) : undefined;
      const res = await postOwnerAiJson('/api/owner/store-ordering', {
        orderingEnabled: enable,
        ...(mins && mins > 0 ? { durationMinutes: mins } : {}),
        ...(!enable && pauseReasonInput.trim() ? { reason: pauseReasonInput.trim() } : {}),
      });
      setStoreCtrlNotice({
        text: enable
          ? 'Store ordering enabled immediately.'
          : mins
          ? `Store ordering paused for ${mins >= 60 ? `${mins / 60} hr(s)` : `${mins} min`}.`
          : 'Store ordering paused until manually resumed.',
      });
      if (onAutomationMutationApplied) await onAutomationMutationApplied(res);
    } catch (err: any) {
      setStoreCtrlNotice({ text: err?.message || 'Failed to update ordering status.', isError: true });
    } finally {
      setStoreCtrlSaving(false);
    }
  };

  const handleSaveStoreHours = async (e: React.FormEvent) => {
    e.preventDefault();
    setStoreCtrlSaving(true);
    setStoreCtrlNotice(null);
    try {
      const res = await postOwnerAiJson('/api/owner/store-ordering', {
        storeOpeningHours: {
          enabled: hoursAutoEnforce,
          openTimeIST: hoursOpenInput,
          closeTimeIST: hoursCloseInput,
          autoEnforce: hoursAutoEnforce,
          closedMessage: hoursClosedMsg.trim(),
        },
      });
      setStoreCtrlNotice({
        text: hoursAutoEnforce
          ? `Saved store hours: ${formatHHMM12h(hoursOpenInput)} – ${formatHHMM12h(hoursCloseInput)} IST.`
          : 'Automatic store hours enforcement disabled.',
      });
      if (onAutomationMutationApplied) await onAutomationMutationApplied(res);
    } catch (err: any) {
      setStoreCtrlNotice({ text: err?.message || 'Failed to save store hours.', isError: true });
    } finally {
      setStoreCtrlSaving(false);
    }
  };

  const handleToggleTask = async (taskId: string) => {
    setTaskActionId(taskId);
    try {
      const res = await postOwnerAiJson('/api/owner/ai/tasks/toggle', { taskId });
      if (onAutomationMutationApplied) await onAutomationMutationApplied(res);
    } catch (err: any) {
      setStoreCtrlNotice({ text: err?.message || 'Failed to update task status.', isError: true });
    } finally {
      setTaskActionId(null);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setTaskActionId(taskId);
    try {
      const res = await postOwnerAiJson('/api/owner/ai/tasks/delete', { taskId });
      if (onAutomationMutationApplied) await onAutomationMutationApplied(res);
    } catch (err: any) {
      setStoreCtrlNotice({ text: err?.message || 'Failed to cancel task.', isError: true });
    } finally {
      setTaskActionId(null);
    }
  };

  const handleSaveTaskScheduleEdit = async (task: AiScheduledTask) => {
    setTaskActionId(task.id);
    try {
      const res = await postOwnerAiJson('/api/owner/ai/tasks/update', {
        taskId: task.id,
        ...(task.scheduleType === 'daily_window'
          ? { windowStartIST: editWinStart, windowEndIST: editWinEnd }
          : {
              timeOfDayIST: editTimeIST,
              ...(task.scheduleType === 'once' && editDateIST ? { runAtISTDate: editDateIST } : {}),
            }),
      });
      setEditingTaskId(null);
      if (onAutomationMutationApplied) await onAutomationMutationApplied(res);
    } catch (err: any) {
      setStoreCtrlNotice({ text: err?.message || 'Could not update schedule.', isError: true });
    } finally {
      setTaskActionId(null);
    }
  };

  const handleRunDueTasksNow = async () => {
    setRunningDue(true);
    setStoreCtrlNotice(null);
    try {
      const res = await postOwnerAiJson('/api/owner/ai/tasks/run-due', {});
      setStoreCtrlNotice({
        text:
          res.executedCount > 0
            ? `Executed ${res.executedCount} due scheduled automation(s).`
            : 'Checked all scheduled tasks — none are currently due.',
      });
      if (onAutomationMutationApplied) await onAutomationMutationApplied(res);
    } catch (err: any) {
      setStoreCtrlNotice({ text: err?.message || 'Failed to check due tasks.', isError: true });
    } finally {
      setRunningDue(false);
    }
  };

  const activeTasksCount = useMemo(
    () => scheduledTasks.filter((t) => t.status === 'pending' || t.status === 'paused').length,
    [scheduledTasks]
  );

  const visibleTasks = useMemo(() => {
    if (taskFilter === 'active') {
      return scheduledTasks.filter((t) => t.status === 'pending' || t.status === 'paused');
    }
    if (taskFilter === 'history') {
      return scheduledTasks.filter((t) =>
        ['completed', 'failed', 'cancelled'].includes(t.status)
      );
    }
    return scheduledTasks;
  }, [scheduledTasks, taskFilter]);

  const visibleLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return automationLogs.filter((l) => {
      if (logFilter === 'executed' && l.status !== 'executed') return false;
      if (logFilter === 'scheduled' && l.actor !== 'Scheduler') return false;
      if (logFilter === 'pending_confirmation' && l.status !== 'pending_confirmation') return false;
      if (
        logFilter === 'cancelled' &&
        !['cancelled', 'rejected', 'failed'].includes(l.status)
      ) {
        return false;
      }
      if (q) {
        const hay = `${l.summary} ${l.commandText || ''} ${l.intent} ${l.actor}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [automationLogs, logFilter, logSearch]);

  // ============================================================================
  // MODE 1: NATURAL-LANGUAGE COMMAND CENTER
  // ============================================================================
  if (mode === 'commands') {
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
                    : 'No daily cutoff active (24/7 ordering enabled)'
                  : storeStatus.reason || 'Ordering paused'}
              </small>
            </div>
          </div>
          <div className="playnix-cmd-status-actions">
            <span className="playnix-cmd-stat-meta">
              <CalendarClock size={14} /> {activeTasksCount} Active Rule{activeTasksCount === 1 ? '' : 's'}
            </span>
            {onSwitchSubView && (
              <button
                type="button"
                className="secondary-btn owner-q-action-btn"
                onClick={() => onSwitchSubView('schedules')}
              >
                Manage Hours &amp; Rules
              </button>
            )}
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
  }

  // ============================================================================
  // MODE 2: SCHEDULES & STORE HOURS
  // ============================================================================
  if (mode === 'schedules') {
    return (
      <div className="playnix-schedules-layout">
        {storeCtrlNotice && (
          <div className={storeCtrlNotice.isError ? 'error-msg' : 'success-msg'}>
            {storeCtrlNotice.text}
          </div>
        )}

        {/* Quick Ordering Toggle & Store Hours Card */}
        <div className="playnix-ai-overview-grid">
          <div className="playnix-ai-card">
            <div className="playnix-ai-card-head">
              <div>
                <span className="eyebrow">ORDERING CONTROL</span>
                <h3>Accepting Customer Orders</h3>
              </div>
              <span
                className={`playnix-ai-status-chip ${
                  storeStatus.acceptingOrders ? 'is-on' : 'is-off'
                }`}
              >
                {storeStatus.acceptingOrders ? 'Accepting Orders' : 'Paused / Closed'}
              </span>
            </div>

            <p className="playnix-ai-subtitle">
              {storeStatus.reason ||
                (storeStatus.acceptingOrders
                  ? 'Customers can place new Child and Adult orders right now.'
                  : 'New checkout submissions are currently blocked.')}
            </p>

            <div className="playnix-store-ctrl-box">
              <div className="product-qa-field">
                <label htmlFor="pause-duration-select">Quick Timed Pause Duration</label>
                <div className="playnix-store-ctrl-row">
                  <select
                    id="pause-duration-select"
                    className="playnix-ai-select"
                    value={pauseDurationMins}
                    onChange={(e) => setPauseDurationMins(e.target.value)}
                  >
                    <option value="30">30 minutes</option>
                    <option value="60">1 hour</option>
                    <option value="120">2 hours</option>
                    <option value="240">4 hours</option>
                    <option value="480">8 hours</option>
                  </select>
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={storeCtrlSaving}
                    onClick={() => void handleDirectOrderingChange(false, true)}
                  >
                    <PauseCircle size={15} /> Pause Temporarily
                  </button>
                </div>
              </div>

              <div className="product-qa-field">
                <label htmlFor="pause-reason-input">Customer Notice (Optional)</label>
                <input
                  id="pause-reason-input"
                  type="text"
                  maxLength={240}
                  value={pauseReasonInput}
                  onChange={(e) => setPauseReasonInput(e.target.value)}
                  placeholder="e.g. Restocking 3D printers — orders reopen at 6 PM"
                />
              </div>

              <div className="playnix-ai-inline-actions">
                <button
                  type="button"
                  className="primary-btn"
                  disabled={storeCtrlSaving || storeStatus.manualOrderingEnabled}
                  onClick={() => void handleDirectOrderingChange(true, false)}
                >
                  <PlayCircle size={15} /> Enable Ordering Now
                </button>
                <button
                  type="button"
                  className="secondary-btn danger-text"
                  disabled={storeCtrlSaving}
                  onClick={() => void handleDirectOrderingChange(false, false)}
                >
                  <PauseCircle size={15} /> Stop Orders Until Resumed
                </button>
              </div>
            </div>
          </div>

          <form className="playnix-ai-card" onSubmit={(e) => void handleSaveStoreHours(e)}>
            <div className="playnix-ai-card-head">
              <div>
                <span className="eyebrow">DAILY HOURS (IST)</span>
                <h3>Store Opening Hours</h3>
              </div>
              <span
                className={`playnix-ai-status-chip ${hoursAutoEnforce ? 'is-on' : 'is-neutral'}`}
              >
                {hoursAutoEnforce ? 'Auto-Enforced' : '24/7 Open'}
              </span>
            </div>

            <label className="section-publish-row" style={{ marginBottom: 12 }}>
              <input
                type="checkbox"
                checked={hoursAutoEnforce}
                onChange={(e) => setHoursAutoEnforce(e.target.checked)}
              />
              <span>
                <strong>Enforce daily opening &amp; closing schedule (IST)</strong>
                <small>
                  Outside this window, checkout automatically pauses while customers can still browse.
                </small>
              </span>
            </label>

            <div className="playnix-ai-form-grid">
              <div className="product-qa-field">
                <label htmlFor="store-open-ist">Opening Time (IST)</label>
                <input
                  id="store-open-ist"
                  type="time"
                  value={hoursOpenInput}
                  onChange={(e) => setHoursOpenInput(e.target.value)}
                  required
                />
              </div>
              <div className="product-qa-field">
                <label htmlFor="store-close-ist">Closing Time (IST)</label>
                <input
                  id="store-close-ist"
                  type="time"
                  value={hoursCloseInput}
                  onChange={(e) => setHoursCloseInput(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="product-qa-field" style={{ marginTop: 10 }}>
              <label htmlFor="store-closed-msg">Custom Closed Message (Optional)</label>
              <input
                id="store-closed-msg"
                type="text"
                maxLength={240}
                value={hoursClosedMsg}
                onChange={(e) => setHoursClosedMsg(e.target.value)}
                placeholder="Defaults to automatic IST opening hours message"
              />
            </div>

            <div style={{ marginTop: 14 }}>
              <button type="submit" className="primary-btn" disabled={storeCtrlSaving}>
                <Clock size={15} /> Save Store Hours
              </button>
            </div>
          </form>
        </div>

        {/* Scheduled Automations List */}
        <div className="playnix-ai-card">
          <div className="playnix-ai-card-head">
            <div>
              <span className="eyebrow">PERSISTED TIME AUTOMATIONS</span>
              <h3>Scheduled Automations ({scheduledTasks.length})</h3>
              <p className="playnix-ai-subtitle">
                Created from natural-language commands like &ldquo;Stop accepting orders after 8 PM&rdquo; or &ldquo;Schedule product available tomorrow&rdquo;.
              </p>
            </div>
            <div className="playnix-ai-inline-actions">
              <button
                type="button"
                className="secondary-btn"
                disabled={runningDue}
                onClick={() => void handleRunDueTasksNow()}
              >
                <RefreshCw size={14} className={runningDue ? 'refresh-spinning' : ''} />
                {runningDue ? 'Checking...' : 'Check & Run Due Tasks Now'}
              </button>
            </div>
          </div>

          <div className="offers-filter-tabs" style={{ marginBottom: 14 }}>
            <button
              type="button"
              className={`offers-filter-tab-btn ${taskFilter === 'active' ? 'active' : ''}`}
              onClick={() => setTaskFilter('active')}
            >
              Active / Paused ({activeTasksCount})
            </button>
            <button
              type="button"
              className={`offers-filter-tab-btn ${taskFilter === 'history' ? 'active' : ''}`}
              onClick={() => setTaskFilter('history')}
            >
              Completed / Cancelled
            </button>
            <button
              type="button"
              className={`offers-filter-tab-btn ${taskFilter === 'all' ? 'active' : ''}`}
              onClick={() => setTaskFilter('all')}
            >
              All ({scheduledTasks.length})
            </button>
          </div>

          {visibleTasks.length === 0 ? (
            <div className="playnix-ai-empty">
              <CalendarClock size={22} />
              <p>
                No scheduled tasks in this view. Try asking in Command Center: &ldquo;Stop accepting orders after 8 PM&rdquo;.
              </p>
            </div>
          ) : (
            <div className="playnix-task-list">
              {visibleTasks.map((task) => {
                const isBusy = taskActionId === task.id;
                const isEditing = editingTaskId === task.id;
                const scheduleDesc =
                  task.scheduleType === 'daily_window'
                    ? `Daily Window: ${formatHHMM12h(task.windowStartIST)} – ${formatHHMM12h(task.windowEndIST)} IST`
                    : task.scheduleType === 'daily_at'
                    ? `Daily at ${formatHHMM12h(task.timeOfDayIST)} IST`
                    : task.runAt
                    ? `Once at ${formatInIST(task.runAt)}`
                    : 'Scheduled';

                return (
                  <div key={task.id} className={`playnix-task-item status-${task.status}`}>
                    <div className="playnix-task-top">
                      <div>
                        <div className="playnix-task-title-row">
                          <strong>{task.title}</strong>
                          <span className={`playnix-task-status status-${task.status}`}>
                            {task.status}
                          </span>
                        </div>
                        <small className="playnix-task-meta">
                          {scheduleDesc} · Runs: {task.runCount || 0}
                          {task.lastRunAt ? ` · Last run: ${formatInIST(task.lastRunAt)}` : ''}
                        </small>
                        {task.lastResult && (
                          <p className="playnix-task-result">{task.lastResult}</p>
                        )}
                        {task.lastError && (
                          <p className="playnix-task-error">Error: {task.lastError}</p>
                        )}
                        {task.createdFromCommand && (
                          <small className="playnix-task-cmd">
                            Command: &ldquo;{task.createdFromCommand}&rdquo;
                          </small>
                        )}
                      </div>

                      {(task.status === 'pending' || task.status === 'paused') && (
                        <div className="playnix-ai-inline-actions">
                          <button
                            type="button"
                            className="secondary-btn owner-q-action-btn"
                            disabled={isBusy}
                            onClick={() => void handleToggleTask(task.id)}
                          >
                            {task.status === 'paused' ? (
                              <>
                                <PlayCircle size={13} /> Resume
                              </>
                            ) : (
                              <>
                                <PauseCircle size={13} /> Pause
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            className="secondary-btn owner-q-action-btn"
                            disabled={isBusy}
                            onClick={() => {
                              setEditingTaskId(isEditing ? null : task.id);
                              setEditTimeIST(task.timeOfDayIST || '09:00');
                              setEditDateIST('');
                              setEditWinStart(task.windowStartIST || '10:00');
                              setEditWinEnd(task.windowEndIST || '20:00');
                            }}
                          >
                            <Edit3 size={13} /> Edit Time
                          </button>
                          <button
                            type="button"
                            className="secondary-btn owner-q-action-btn danger-text"
                            disabled={isBusy}
                            onClick={() => void handleDeleteTask(task.id)}
                          >
                            <Trash2 size={13} /> Cancel
                          </button>
                        </div>
                      )}
                    </div>

                    {isEditing && (
                      <div className="playnix-task-edit-bar">
                        {task.scheduleType === 'daily_window' ? (
                          <>
                            <input
                              type="time"
                              value={editWinStart}
                              onChange={(e) => setEditWinStart(e.target.value)}
                            />
                            <span>to</span>
                            <input
                              type="time"
                              value={editWinEnd}
                              onChange={(e) => setEditWinEnd(e.target.value)}
                            />
                          </>
                        ) : (
                          <>
                            {task.scheduleType === 'once' && (
                              <input
                                type="date"
                                value={editDateIST}
                                onChange={(e) => setEditDateIST(e.target.value)}
                              />
                            )}
                            <input
                              type="time"
                              value={editTimeIST}
                              onChange={(e) => setEditTimeIST(e.target.value)}
                            />
                          </>
                        )}
                        <button
                          type="button"
                          className="primary-btn owner-q-action-btn"
                          disabled={isBusy}
                          onClick={() => void handleSaveTaskScheduleEdit(task)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="secondary-btn owner-q-action-btn"
                          onClick={() => setEditingTaskId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // MODE 3: ACTIVITY AUDIT LOG
  // ============================================================================
  return (
    <div className="playnix-ai-card">
      <div className="playnix-ai-card-head">
        <div>
          <span className="eyebrow">IMMUTABLE AUDIT TRAIL</span>
          <h3>Playnix AI Automation Activity Log ({automationLogs.length})</h3>
          <p className="playnix-ai-subtitle">
            Complete history of owner commands, confirmation prompts, manual toggles, cancellations, and scheduled executions.
          </p>
        </div>
        {onRefreshAutomationData && (
          <button
            type="button"
            className="secondary-btn owner-q-action-btn"
            onClick={() => void onRefreshAutomationData()}
          >
            <RefreshCw size={14} /> Refresh Logs
          </button>
        )}
      </div>

      <div className="playnix-ai-filter-row">
        <div className="playnix-ai-search-box">
          <History size={15} />
          <input
            type="search"
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Search logs by command, action, order or product..."
          />
        </div>
        <select
          className="playnix-ai-select"
          value={logFilter}
          onChange={(e) => setLogFilter(e.target.value as any)}
        >
          <option value="all">All Events ({automationLogs.length})</option>
          <option value="executed">Executed Changes</option>
          <option value="scheduled">Scheduler Runs</option>
          <option value="pending_confirmation">Confirmation Requests</option>
          <option value="cancelled">Cancelled / Failed</option>
        </select>
      </div>

      {visibleLogs.length === 0 ? (
        <div className="playnix-ai-empty">
          <Activity size={22} />
          <p>No automation activity matches the selected filter yet.</p>
        </div>
      ) : (
        <div className="playnix-log-list">
          {visibleLogs.map((log) => (
            <div key={log.id} className={`playnix-log-item status-${log.status}`}>
              <div className="playnix-log-head">
                <div className="playnix-log-badges">
                  <span className="playnix-log-actor">{log.actor}</span>
                  <span className={`playnix-log-status status-${log.status}`}>
                    {log.status.replace('_', ' ')}
                  </span>
                </div>
                <small>{formatInIST(log.at)}</small>
              </div>
              <p className="playnix-log-summary">{log.summary}</p>
              {log.commandText && (
                <small className="playnix-log-cmd">
                  <Sparkles size={11} /> Command: &ldquo;{log.commandText}&rdquo;
                </small>
              )}
              {(log.beforeSummary || log.afterSummary) && (
                <small className="playnix-log-diff">
                  {log.beforeSummary ? `${log.beforeSummary} → ` : ''}
                  {log.afterSummary || ''}
                </small>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
