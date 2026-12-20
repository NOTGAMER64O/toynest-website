import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Gift, Check, X, Sparkles, Lock } from 'lucide-react';
import type { CustomerScratchCardView } from '../defaultData';

interface ScratchWinModalProps {
  card: CustomerScratchCardView | null;
  onClose: () => void;
  onScratchReveal: (card: CustomerScratchCardView) => Promise<CustomerScratchCardView>;
  onAttachReward: (card: CustomerScratchCardView) => Promise<CustomerScratchCardView>;
}

const CANVAS_WIDTH = 320;
const CANVAS_HEIGHT = 176;
const REVEAL_THRESHOLD = 0.36;

export const ScratchWinModal: React.FC<ScratchWinModalProps> = ({
  card,
  onClose,
  onScratchReveal,
  onAttachReward,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const revealedRequestSentRef = useRef(false);

  const [activeCard, setActiveCard] = useState<CustomerScratchCardView | null>(card);
  const [scratchPercent, setScratchPercent] = useState(0);
  const [revealing, setRevealing] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [foilCleared, setFoilCleared] = useState(Boolean(card?.scratched));

  useEffect(() => {
    setActiveCard(card);
    setScratchPercent(card?.scratched ? 100 : 0);
    setFoilCleared(Boolean(card?.scratched));
    setErrorMsg('');
    setRevealing(false);
    setAttaching(false);
    revealedRequestSentRef.current = Boolean(card?.scratched);
  }, [card?.id, card?.orderId]);

  useEffect(() => {
    if (!card) return;
    if (card.scratched) {
      setActiveCard((prev) => (prev && prev.id === card.id ? { ...prev, ...card } : card));
      setFoilCleared(true);
      revealedRequestSentRef.current = true;
    } else if (card.attached) {
      setActiveCard((prev) => (prev && prev.id === card.id ? { ...prev, ...card } : card));
    }
  }, [card]);

  // Draw the metallic sage-and-brass foil layer when card is unscratched
  useEffect(() => {
    if (!activeCard || activeCard.scratched || foilCleared) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Rich botanical brass-sage gradient foil surface
    const grad = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    grad.addColorStop(0, '#c8d1b5');
    grad.addColorStop(0.32, '#e2d7b4');
    grad.addColorStop(0.65, '#b6c39c');
    grad.addColorStop(1, '#d7caa0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Subtle diagonal foil sheen lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 10;
    for (let x = -CANVAS_HEIGHT; x < CANVAS_WIDTH + CANVAS_HEIGHT; x += 42) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + CANVAS_HEIGHT, CANVAS_HEIGHT);
      ctx.stroke();
    }

    // Fine dot texture
    ctx.fillStyle = 'rgba(39, 56, 36, 0.08)';
    for (let y = 16; y < CANVAS_HEIGHT; y += 22) {
      for (let x = 18; x < CANVAS_WIDTH; x += 26) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center prompt label
    ctx.fillStyle = '#273824';
    ctx.font = '700 17px Manrope, DM Sans, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Scratch here to reveal', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 10);

    ctx.fillStyle = 'rgba(39, 56, 36, 0.72)';
    ctx.font = '600 12px DM Sans, system-ui, sans-serif';
    ctx.fillText('Slide finger or cursor across foil', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 16);
  }, [activeCard?.id, activeCard?.scratched, foilCleared]);

  const triggerReveal = useCallback(async () => {
    if (!activeCard || revealedRequestSentRef.current || activeCard.scratched) return;
    revealedRequestSentRef.current = true;
    setRevealing(true);
    setErrorMsg('');
    try {
      const unlocked = await onScratchReveal(activeCard);
      setActiveCard(unlocked);
      setFoilCleared(true);
      setScratchPercent(100);
    } catch (err: any) {
      revealedRequestSentRef.current = false;
      setErrorMsg(err?.message || 'Could not reveal your reward. Please try again.');
    } finally {
      setRevealing(false);
    }
  }, [activeCard, onScratchReveal]);

  const computeScratchedFraction = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 0;
    const img = ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    const pixels = img.data;
    let cleared = 0;
    let sampled = 0;
    // Sample every 16th byte (4 pixels stride) for smooth performance on Android phones
    for (let i = 3; i < pixels.length; i += 16) {
      sampled += 1;
      if (pixels[i] < 100) cleared += 1;
    }
    return sampled > 0 ? cleared / sampled : 0;
  }, []);

  const eraseAtPoint = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas || foilCleared || activeCard?.scratched) return;
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * CANVAS_WIDTH;
      const y = ((clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 42;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (lastPointRef.current) {
        ctx.beginPath();
        ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, 22, 0, Math.PI * 2);
        ctx.fill();
      }
      lastPointRef.current = { x, y };

      const frac = computeScratchedFraction();
      const pct = Math.min(100, Math.round(frac * 100));
      setScratchPercent(pct);
      if (frac >= REVEAL_THRESHOLD) {
        isDrawingRef.current = false;
        void triggerReveal();
      }
    },
    [foilCleared, activeCard?.scratched, computeScratchedFraction, triggerReveal]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (foilCleared || activeCard?.scratched || revealing) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    isDrawingRef.current = true;
    lastPointRef.current = null;
    eraseAtPoint(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || foilCleared || activeCard?.scratched || revealing) return;
    eraseAtPoint(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleAttach = async () => {
    if (!activeCard || !activeCard.scratched || attaching) return;
    setAttaching(true);
    setErrorMsg('');
    try {
      const updated = await onAttachReward(activeCard);
      setActiveCard(updated);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not attach reward to your order. Please retry.');
    } finally {
      setAttaching(false);
    }
  };

  if (!activeCard) return null;

  return (
    <div
      className="scratch-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scratch-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="scratch-modal-card">
        <button
          type="button"
          className="scratch-modal-close"
          onClick={onClose}
          aria-label="Close Scratch & Win"
        >
          <X size={18} />
        </button>

        <div className="scratch-modal-head">
          <div className="scratch-modal-icon" aria-hidden="true">
            {activeCard.scratched ? <Sparkles size={20} /> : <Gift size={20} />}
          </div>
          <span className="eyebrow">PLAYNIX DAILY SCRATCH & WIN</span>
          <h2 id="scratch-modal-title">
            {activeCard.scratched
              ? activeCard.attached
                ? 'Reward attached to your order'
                : 'You unlocked today’s reward'
              : 'You won today’s scratch card'}
          </h2>
          <p className="scratch-modal-sub">
            Order <strong className="scratch-tabular">#{activeCard.orderNumber || activeCard.orderId}</strong>{' '}
            was today’s first eligible order ({activeCard.dateKey}).
          </p>
        </div>

        <div className="scratch-card-stage">
          <div className={`scratch-card-prize ${activeCard.scratched ? 'is-revealed' : ''}`}>
            {activeCard.scratched && activeCard.rewardName ? (
              <>
                <span className="scratch-prize-label">Today’s locked reward</span>
                <strong className="scratch-prize-name">{activeCard.rewardName}</strong>
                {activeCard.rewardDescription && (
                  <p className="scratch-prize-desc">{activeCard.rewardDescription}</p>
                )}
              </>
            ) : (
              <div className="scratch-prize-sealed">
                <Lock size={18} />
                <span>{revealing ? 'Unlocking your reward…' : 'Surprise reward sealed inside'}</span>
              </div>
            )}
          </div>

          {!foilCleared && !activeCard.scratched && (
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              className="scratch-foil-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={handlePointerUp}
              aria-label="Scratch foil surface"
            />
          )}
        </div>

        {!activeCard.scratched && (
          <div className="scratch-progress-row">
            <span className="scratch-tabular">
              {revealing ? 'Revealing…' : `${scratchPercent}% scratched`}
            </span>
            <button
              type="button"
              className="scratch-link-btn"
              disabled={revealing}
              onClick={() => void triggerReveal()}
            >
              {revealing ? 'Unlocking…' : 'Tap to reveal'}
            </button>
          </div>
        )}

        {errorMsg && (
          <p className="scratch-error-msg" role="alert">
            {errorMsg}
          </p>
        )}

        <div className="scratch-modal-actions">
          {activeCard.scratched && !activeCard.attached && (
            <button
              type="button"
              className="primary-btn scratch-primary-btn"
              disabled={attaching}
              onClick={() => void handleAttach()}
            >
              <Gift size={16} />
              {attaching ? 'Attaching reward…' : 'Attach Reward to My Order'}
            </button>
          )}

          {activeCard.scratched && activeCard.attached && (
            <div className="scratch-attached-banner" role="status">
              <Check size={16} />
              <span>
                Attached to Order <strong className="scratch-tabular">#{activeCard.orderNumber || activeCard.orderId}</strong>
              </span>
            </div>
          )}

          <button type="button" className="secondary-btn scratch-close-btn" onClick={onClose}>
            {activeCard.attached ? 'Done' : 'Save for later in My Orders'}
          </button>
        </div>

        {!activeCard.attached && (
          <p className="scratch-footnote">
            You can close this anytime and finish scratching or attaching from My Orders.
          </p>
        )}
      </div>
    </div>
  );
};
