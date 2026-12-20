import React, { useEffect, useState, useCallback } from 'react';
import { Gift, Plus, Pencil, Trash2, RefreshCw, Check, X, Power } from 'lucide-react';
import type { OwnerScratchWinOverview, ScratchRewardItem } from '../defaultData';

interface OwnerScratchWinManagerProps {
  apiBaseUrl: string;
  getAuthHeaders: () => Record<string, string>;
  onBackToProducts: () => void;
  onUnauthorized?: () => void;
}

const MAX_ACTIVE_REWARDS = 5;

function formatStatusLabel(status: string): string {
  switch (status) {
    case 'available':
      return 'Waiting for first order';
    case 'claimed':
      return 'Claimed';
    case 'expired':
      return 'Expired (unused)';
    case 'no_active_rewards':
      return 'Paused (no active rewards)';
    default:
      return status;
  }
}

export const OwnerScratchWinManager: React.FC<OwnerScratchWinManagerProps> = ({
  apiBaseUrl,
  getAuthHeaders,
  onBackToProducts,
  onUnauthorized,
}) => {
  const [overview, setOverview] = useState<OwnerScratchWinOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formEnabled, setFormEnabled] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteExtraSlot, setConfirmDeleteExtraSlot] = useState<number | null>(null);

  const postOwnerJson = useCallback(
    async (endpoint: string, body: Record<string, any> = {}) => {
      const resp = await fetch(`${apiBaseUrl}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify(body),
      });
      const json = await resp.json().catch(() => ({}));
      if (resp.status === 401) {
        onUnauthorized?.();
        throw new Error('Owner session expired. Please sign in again.');
      }
      if (!resp.ok) {
        throw new Error(json?.error || `Request failed (${resp.status})`);
      }
      return json;
    },
    [apiBaseUrl, getAuthHeaders, onUnauthorized]
  );

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await postOwnerJson('/api/owner/scratch-win/overview');
      setOverview(data as OwnerScratchWinOverview);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load Daily Scratch & Win data.');
    } finally {
      setLoading(false);
    }
  }, [postOwnerJson]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const openCreateForm = () => {
    const enabledCount = overview?.counts?.enabled ?? 0;
    setEditingId(null);
    setFormName('');
    setFormDesc('');
    setFormEnabled(enabledCount < MAX_ACTIVE_REWARDS);
    setIsFormOpen(true);
    setErrorMsg('');
    setNoticeMsg('');
  };

  const openEditForm = (reward: ScratchRewardItem) => {
    setEditingId(reward.id);
    setFormName(reward.name);
    setFormDesc(reward.description || '');
    setFormEnabled(reward.enabled);
    setIsFormOpen(true);
    setErrorMsg('');
    setNoticeMsg('');
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
    setFormName('');
    setFormDesc('');
    setFormEnabled(true);
  };

  const handleSaveReward = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) {
      setErrorMsg('Please enter a reward name.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      if (editingId) {
        const data = await postOwnerJson('/api/owner/scratch-win/rewards/update', {
          id: editingId,
          name: cleanName,
          description: formDesc.trim(),
          enabled: formEnabled,
        });
        setOverview(data as OwnerScratchWinOverview);
        setNoticeMsg('Reward updated. Previously claimed cards keep their original locked reward.');
      } else {
        const data = await postOwnerJson('/api/owner/scratch-win/rewards/create', {
          name: cleanName,
          description: formDesc.trim(),
          enabled: formEnabled,
        });
        setOverview(data as OwnerScratchWinOverview);
        setNoticeMsg('Reward added to your Daily Scratch & Win pool.');
      }
      closeForm();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save reward.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReward = async (reward: ScratchRewardItem) => {
    setBusy(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const data = await postOwnerJson('/api/owner/scratch-win/rewards/update', {
        id: reward.id,
        enabled: !reward.enabled,
      });
      setOverview(data as OwnerScratchWinOverview);
      setNoticeMsg(
        !reward.enabled ? `"${reward.name}" is now active.` : `"${reward.name}" has been disabled.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update reward status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReward = async (id: string) => {
    setBusy(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const data = await postOwnerJson('/api/owner/scratch-win/rewards/delete', { id });
      setOverview(data as OwnerScratchWinOverview);
      setConfirmDeleteId(null);
      setNoticeMsg('Reward removed. Already claimed scratch cards keep their locked reward.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete reward.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddExtraScratch = async () => {
    setBusy(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const data = await postOwnerJson('/api/owner/scratch-win/add-extra');
      setOverview(data as OwnerScratchWinOverview);
      const slotNum = Number(data?.authorizedSlot || 0);
      setNoticeMsg(
        slotNum > 1
          ? `Additional scratch card #${slotNum} authorized for the next eligible customer today. It expires automatically at midnight IST if unclaimed.`
          : 'Additional scratch card authorized for today.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not authorize an extra scratch card.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExtraScratch = async () => {
    setBusy(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const data = await postOwnerJson('/api/owner/scratch-win/delete-extra');
      setOverview(data as OwnerScratchWinOverview);
      setConfirmDeleteExtraSlot(null);
      const deletedSlot = Number(data?.deletedSlot || 0);
      setNoticeMsg(
        deletedSlot > 1
          ? `Additional scratch card #${deletedSlot} deleted. You can add another anytime.`
          : 'Additional scratch card deleted.'
      );
    } catch (err: any) {
      setConfirmDeleteExtraSlot(null);
      setErrorMsg(err?.message || 'Could not delete the additional scratch card.');
      void loadOverview();
    } finally {
      setBusy(false);
    }
  };

  const today = overview?.todayCard;
  const todayCards = overview?.todayCards && overview.todayCards.length > 0 ? overview.todayCards : today ? [today] : [];
  const todayAuthorizedTotal = overview?.todayAuthorizedTotal ?? 1;
  const todayClaimedCount = overview?.todayClaimedCount ?? (today?.status === 'claimed' ? 1 : 0);
  const canAddScratch = Boolean(overview?.canAddScratch);
  const hasPendingExtraScratch = Boolean(overview?.hasPendingExtraScratch);
  const counts = overview?.counts || { totalConfigured: 0, enabled: 0, disabled: 0 };
  const rewards = overview?.rewards || [];
  const history = overview?.history || [];
  const limitReached = counts.enabled >= (overview?.maxActiveRewards || MAX_ACTIVE_REWARDS);

  return (
    <div className="sw-owner-panel">
      <div className="sw-owner-head">
        <div>
          <span className="eyebrow">
            <Gift size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            DAILY SCRATCH & WIN
          </span>
          <h2>Daily Scratch & Win</h2>
          <p className="sw-owner-desc">
            Configure up to 5 active rewards. Each calendar day (IST) generates one scratch card for the first eligible order and expires automatically if unused.
          </p>
        </div>
        <div className="sw-owner-head-actions">
          <button type="button" className="secondary-btn" onClick={onBackToProducts}>
            ← Back to Products
          </button>
          <button
            type="button"
            className="secondary-btn"
            disabled={loading || busy}
            onClick={() => void loadOverview()}
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button type="button" className="primary-btn" disabled={busy} onClick={openCreateForm}>
            <Plus size={15} /> Add Reward
          </button>
        </div>
      </div>

      {noticeMsg && (
        <p className="success-msg" role="status">
          {noticeMsg}
        </p>
      )}
      {errorMsg && (
        <p className="error-msg" role="alert">
          {errorMsg}
        </p>
      )}

      {/* Summary metrics strip */}
      <div className="sw-stats-grid" aria-label="Scratch & Win summary">
        <div className="sw-stat-cell">
          <span className="sw-stat-label">Total configured</span>
          <strong className="sw-stat-value scratch-tabular">{counts.totalConfigured}</strong>
        </div>
        <div className="sw-stat-cell">
          <span className="sw-stat-label">Enabled (max 5)</span>
          <strong className="sw-stat-value scratch-tabular">
            {counts.enabled} / {overview?.maxActiveRewards || MAX_ACTIVE_REWARDS}
          </strong>
        </div>
        <div className="sw-stat-cell">
          <span className="sw-stat-label">Disabled</span>
          <strong className="sw-stat-value scratch-tabular">{counts.disabled}</strong>
        </div>
        <div className="sw-stat-cell">
          <span className="sw-stat-label">Today ({overview?.todayDateKey || 'IST'})</span>
          <strong className="sw-stat-value sw-stat-text">
            {loading
              ? 'Loading…'
              : hasPendingExtraScratch
              ? `Extra card #${todayAuthorizedTotal} waiting (${todayClaimedCount} claimed)`
              : todayAuthorizedTotal > 1 && todayClaimedCount === todayAuthorizedTotal
              ? `${todayClaimedCount} claimed today`
              : today
              ? formatStatusLabel(today.status)
              : '—'}
          </strong>
        </div>
      </div>

      {/* Today's Daily Scratch Card panel */}
      <section className="sw-section-card" aria-label="Today's scratch card">
        <div className="sw-section-head">
          <div>
            <h3>Today’s daily card{todayCards.length > 1 ? 's' : ''}</h3>
            <span className="sw-meta-text scratch-tabular">
              {overview?.todayDateKey || '—'} · Asia/Kolkata
              {todayAuthorizedTotal > 1 ? ` · ${todayClaimedCount}/${todayAuthorizedTotal} claimed` : ''}
            </span>
          </div>
          {!loading && canAddScratch && (
            <button
              type="button"
              className="primary-btn sw-compact-btn"
              disabled={busy}
              onClick={() => void handleAddExtraScratch()}
            >
              + Add Scratch
            </button>
          )}
        </div>

        {loading ? (
          <p className="sw-muted-copy">Loading today’s status…</p>
        ) : today?.status === 'no_active_rewards' ? (
          <p className="sw-muted-copy">
            No rewards are currently enabled. Enable at least one reward below so the next eligible order receives today’s scratch card.
          </p>
        ) : today?.status === 'expired' ? (
          <p className="sw-muted-copy">
            Today’s card has expired without a winner and cannot be claimed.
          </p>
        ) : today?.status !== 'claimed' ? (
          <p className="sw-muted-copy">
            Active and ready. The first eligible customer who successfully places an order today wins this card. If nobody orders today, it expires automatically at midnight IST.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {todayCards.map((cardItem) => {
              const slotNum = cardItem.slotNumber || 1;
              if (cardItem.status !== 'claimed') {
                const canDeleteThisExtra = slotNum > 1 && slotNum === todayAuthorizedTotal;
                return (
                  <div
                    key={cardItem.id}
                    style={{
                      margin: 0,
                      padding: '10px 12px',
                      borderRadius: 11,
                      background: '#f5f9ee',
                      border: '1px solid #d5e0c2',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <p className="sw-muted-copy" style={{ margin: 0, flex: '1 1 220px' }}>
                      {cardItem.status === 'no_active_rewards'
                        ? `Extra card #${slotNum} is waiting, but no rewards are currently enabled. Enable a reward below so the next eligible customer can claim it.`
                        : `Extra scratch card #${slotNum} is active and waiting for another eligible customer today. It expires automatically at midnight IST if unclaimed.`}
                    </p>
                    {canDeleteThisExtra && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        {confirmDeleteExtraSlot === slotNum ? (
                          <>
                            <button
                              type="button"
                              className="sw-danger-btn sw-compact-btn"
                              disabled={busy}
                              onClick={() => void handleDeleteExtraScratch()}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="secondary-btn sw-compact-btn"
                              disabled={busy}
                              onClick={() => setConfirmDeleteExtraSlot(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="secondary-btn sw-compact-btn sw-delete-trigger"
                            disabled={busy}
                            onClick={() => setConfirmDeleteExtraSlot(slotNum)}
                            aria-label={`Delete extra scratch card #${slotNum}`}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <div key={cardItem.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {todayCards.length > 1 && (
                    <span className="sw-meta-text scratch-tabular" style={{ fontWeight: 700, color: '#3b4e2b' }}>
                      {slotNum === 1 ? 'Daily card #1' : `Extra card #${slotNum}`}
                    </span>
                  )}
                  <div className="sw-detail-grid">
                    <div className="sw-detail-item">
                      <span>Status</span>
                      <strong>Claimed</strong>
                    </div>
                    <div className="sw-detail-item">
                      <span>Winning customer</span>
                      <strong>{cardItem.customerName || 'Customer'}</strong>
                    </div>
                    <div className="sw-detail-item">
                      <span>Winning order</span>
                      <strong className="scratch-tabular">#{cardItem.orderNumber || cardItem.orderId}</strong>
                    </div>
                    <div className="sw-detail-item">
                      <span>Assigned reward</span>
                      <strong>
                        {cardItem.rewardName || '—'}
                        {cardItem.rewardDescription ? (
                          <small className="sw-detail-sub">{cardItem.rewardDescription}</small>
                        ) : null}
                      </strong>
                    </div>
                    <div className="sw-detail-item">
                      <span>Scratched</span>
                      <strong>{cardItem.scratched ? 'Yes' : 'Not yet'}</strong>
                    </div>
                    <div className="sw-detail-item">
                      <span>Attached to order</span>
                      <strong>{cardItem.attached ? 'Yes' : 'Not yet'}</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Create / Edit Reward Form */}
      {isFormOpen && (
        <form className="sw-section-card sw-form-card" onSubmit={(e) => void handleSaveReward(e)}>
          <div className="sw-section-head">
            <h3>{editingId ? 'Edit reward' : 'Add reward'}</h3>
            <button type="button" className="sw-icon-btn" onClick={closeForm} aria-label="Cancel">
              <X size={16} />
            </button>
          </div>

          <div className="sw-form-fields">
            <label className="sw-field">
              <span>Reward name</span>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Free Mystery Mini Toy"
                maxLength={120}
                required
              />
            </label>

            <label className="sw-field">
              <span>Description</span>
              <textarea
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                placeholder="Short customer-facing description shown after scratching"
                maxLength={400}
                rows={2}
              />
            </label>

            <label className="sw-checkbox-row">
              <input
                type="checkbox"
                checked={formEnabled}
                onChange={(e) => setFormEnabled(e.target.checked)}
              />
              <span>
                Enable this reward immediately
                {limitReached && (!editingId || !rewards.find((r) => r.id === editingId)?.enabled)
                  ? ' (5 active limit reached — disable another reward first)'
                  : ''}
              </span>
            </label>
          </div>

          <div className="sw-form-actions">
            <button type="submit" className="primary-btn" disabled={busy}>
              <Check size={15} /> {editingId ? 'Save Changes' : 'Save Reward'}
            </button>
            <button type="button" className="secondary-btn" disabled={busy} onClick={closeForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Reward Pool List */}
      <section className="sw-section-card" aria-label="Configured rewards">
        <div className="sw-section-head">
          <h3>Configured rewards</h3>
          <span className="sw-meta-text scratch-tabular">
            {counts.enabled} of {overview?.maxActiveRewards || MAX_ACTIVE_REWARDS} active slots used
          </span>
        </div>

        {loading ? (
          <p className="sw-muted-copy">Loading rewards…</p>
        ) : rewards.length === 0 ? (
          <p className="sw-muted-copy">
            No rewards configured yet. Add up to 5 active rewards to start Daily Scratch & Win.
          </p>
        ) : (
          <div className="sw-rows">
            {rewards.map((reward) => (
              <div className={`sw-row ${reward.enabled ? '' : 'is-disabled'}`} key={reward.id}>
                <div className="sw-row-main">
                  <div className="sw-row-title-line">
                    <strong>{reward.name}</strong>
                    <span className="sw-row-state">
                      {reward.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  {reward.description && <p className="sw-row-sub">{reward.description}</p>}
                </div>

                <div className="sw-row-actions">
                  <button
                    type="button"
                    className="secondary-btn sw-compact-btn"
                    disabled={busy}
                    onClick={() => void handleToggleReward(reward)}
                    title={reward.enabled ? 'Disable reward' : 'Enable reward'}
                  >
                    <Power size={13} />
                    {reward.enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn sw-compact-btn"
                    disabled={busy}
                    onClick={() => openEditForm(reward)}
                    aria-label={`Edit ${reward.name}`}
                  >
                    <Pencil size={13} /> Edit
                  </button>
                  {confirmDeleteId === reward.id ? (
                    <>
                      <button
                        type="button"
                        className="sw-danger-btn sw-compact-btn"
                        disabled={busy}
                        onClick={() => void handleDeleteReward(reward.id)}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="secondary-btn sw-compact-btn"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="secondary-btn sw-compact-btn sw-delete-trigger"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(reward.id)}
                      aria-label={`Delete ${reward.name}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* History: previous winners and expired unused days */}
      <section className="sw-section-card" aria-label="Previous winners and expired days">
        <div className="sw-section-head">
          <h3>History (winners & expired days)</h3>
          <span className="sw-meta-text scratch-tabular">{history.length} past entries</span>
        </div>

        {loading ? (
          <p className="sw-muted-copy">Loading history…</p>
        ) : history.length === 0 ? (
          <p className="sw-muted-copy">
            No previous days recorded yet. Starting tomorrow, every past day will appear here as either won or expired unused.
          </p>
        ) : (
          <div className="sw-rows">
            {history.map((entry) => (
              <div className="sw-row" key={entry.id}>
                <div className="sw-row-main">
                  <div className="sw-row-title-line">
                    <strong className="scratch-tabular">
                      {entry.dateKey}
                      {(entry.slotNumber || 1) > 1 ? ` · Card #${entry.slotNumber}` : ''}
                    </strong>
                    <span className="sw-row-state">
                      {entry.status === 'claimed' ? 'Won' : 'Expired unused'}
                    </span>
                  </div>
                  {entry.status === 'claimed' ? (
                    <p className="sw-row-sub">
                      {entry.customerName || 'Customer'} · Order{' '}
                      <span className="scratch-tabular">#{entry.orderNumber || entry.orderId}</span>{' '}
                      · {entry.rewardName || 'Locked reward'} ·{' '}
                      {entry.scratched ? 'Scratched' : 'Unscratched'} ·{' '}
                      {entry.attached ? 'Attached' : 'Not attached'}
                    </p>
                  ) : (
                    <p className="sw-row-sub">
                      {entry.reason || 'No eligible order placed on this day'} · Card discarded
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
