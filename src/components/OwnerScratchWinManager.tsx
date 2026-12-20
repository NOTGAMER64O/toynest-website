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

  const today = overview?.todayCard;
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
            {loading ? 'Loading…' : today ? formatStatusLabel(today.status) : '—'}
          </strong>
        </div>
      </div>

      {/* Today's Daily Scratch Card panel */}
      <section className="sw-section-card" aria-label="Today's scratch card">
        <div className="sw-section-head">
          <h3>Today’s daily card</h3>
          <span className="sw-meta-text scratch-tabular">
            {overview?.todayDateKey || '—'} · Asia/Kolkata
          </span>
        </div>

        {loading ? (
          <p className="sw-muted-copy">Loading today’s status…</p>
        ) : today?.status === 'claimed' ? (
          <div className="sw-detail-grid">
            <div className="sw-detail-item">
              <span>Status</span>
              <strong>Claimed</strong>
            </div>
            <div className="sw-detail-item">
              <span>Winning customer</span>
              <strong>{today.customerName || 'Customer'}</strong>
            </div>
            <div className="sw-detail-item">
              <span>Winning order</span>
              <strong className="scratch-tabular">#{today.orderNumber || today.orderId}</strong>
            </div>
            <div className="sw-detail-item">
              <span>Assigned reward</span>
              <strong>
                {today.rewardName || '—'}
                {today.rewardDescription ? (
                  <small className="sw-detail-sub">{today.rewardDescription}</small>
                ) : null}
              </strong>
            </div>
            <div className="sw-detail-item">
              <span>Scratched</span>
              <strong>{today.scratched ? 'Yes' : 'Not yet'}</strong>
            </div>
            <div className="sw-detail-item">
              <span>Attached to order</span>
              <strong>{today.attached ? 'Yes' : 'Not yet'}</strong>
            </div>
          </div>
        ) : today?.status === 'no_active_rewards' ? (
          <p className="sw-muted-copy">
            No rewards are currently enabled. Enable at least one reward below so the next eligible order receives today’s scratch card.
          </p>
        ) : today?.status === 'expired' ? (
          <p className="sw-muted-copy">
            Today’s card has expired without a winner and cannot be claimed.
          </p>
        ) : (
          <p className="sw-muted-copy">
            Active and ready. The first eligible customer who successfully places an order today wins this card. If nobody orders today, it expires automatically at midnight IST.
          </p>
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
          <span className="sw-meta-text scratch-tabular">{history.length} past days</span>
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
                    <strong className="scratch-tabular">{entry.dateKey}</strong>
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
