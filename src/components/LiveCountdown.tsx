import React, { useEffect, useState } from 'react';
import { formatTimeRemaining } from '../defaultData';

interface LiveCountdownProps {
  targetIso: string;
  variant?: 'text' | 'festivalBoxes';
  initialTimeMs?: number;
}

export const LiveCountdown: React.FC<LiveCountdownProps> = ({
  targetIso,
  variant = 'text',
  initialTimeMs,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => initialTimeMs ?? Date.now());

  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [targetIso]);

  const countdown = formatTimeRemaining(targetIso, nowMs);

  if (variant === 'festivalBoxes') {
    return (
      <div className="festival-timer-boxes">
        {countdown.days > 0 && (
          <>
            <div className="festival-time-box">
              <span className="festival-time-num">{String(countdown.days).padStart(2, '0')}</span>
              <span className="festival-time-sub">Days</span>
            </div>
            <span className="festival-timer-colon">:</span>
          </>
        )}
        <div className="festival-time-box">
          <span className="festival-time-num">{String(countdown.hours).padStart(2, '0')}</span>
          <span className="festival-time-sub">Hours</span>
        </div>
        <span className="festival-timer-colon">:</span>
        <div className="festival-time-box">
          <span className="festival-time-num">{String(countdown.minutes).padStart(2, '0')}</span>
          <span className="festival-time-sub">Mins</span>
        </div>
        <span className="festival-timer-colon">:</span>
        <div className="festival-time-box">
          <span className="festival-time-num">{String(countdown.seconds).padStart(2, '0')}</span>
          <span className="festival-time-sub">Secs</span>
        </div>
      </div>
    );
  }

  return <>{countdown.formatted}</>;
};
