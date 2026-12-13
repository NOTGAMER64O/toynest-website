import React, { useEffect, useState } from 'react';
import { AlertCircle, Eye, EyeOff, Lock, RefreshCw, ShieldCheck } from 'lucide-react';

interface OwnerPortalLoginProps {
  checkingSession: boolean;
  setupRequired: boolean;
  authProvider: 'env_hash' | 'env_password' | 'stored_hash' | 'unconfigured' | null;
  submitting: boolean;
  errorMessage: string;
  attemptsRemaining: number | null;
  lockedOutSeconds: number;
  onSubmitPassword: (password: string) => Promise<void>;
  onSubmitSetupPassword: (password: string, confirmPassword: string) => Promise<void>;
  onClearError: () => void;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins > 0) {
    return `${mins}m ${secs.toString().padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

export const OwnerPortalLogin: React.FC<OwnerPortalLoginProps> = ({
  checkingSession,
  setupRequired,
  authProvider,
  submitting,
  errorMessage,
  attemptsRemaining,
  lockedOutSeconds,
  onSubmitPassword,
  onSubmitSetupPassword,
  onClearError,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (!checkingSession && !setupRequired) {
      setConfirmPassword('');
    }
  }, [checkingSession, setupRequired]);

  const isLockedOut = lockedOutSeconds > 0;

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(180deg, #f8fbf2 0%, #eff4e6 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
        color: '#1d2716',
        fontFamily: "'DM Sans', 'Inter', system-ui, -apple-system, sans-serif",
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '430px',
          background: '#fffefa',
          border: '1px solid #dfe6d2',
          borderRadius: '18px',
          padding: '32px 28px',
          boxShadow: '0 18px 48px rgba(32, 46, 22, 0.08)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '22px',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: '#3b4d2b',
              color: '#f8fbf2',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <ShieldCheck size={22} />
          </div>
          <div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: '#5f7349',
              }}
            >
              Playnix Administration
            </div>
            <h1
              style={{
                margin: '2px 0 0',
                fontSize: '22px',
                fontWeight: 800,
                fontFamily: "'Manrope', sans-serif",
                color: '#1d2716',
                letterSpacing: '-0.02em',
              }}
            >
              {checkingSession
                ? 'Checking Session'
                : setupRequired
                ? 'Configure Owner Password'
                : 'Owner Portal Sign In'}
            </h1>
          </div>
        </div>

        {checkingSession ? (
          <div
            style={{
              padding: '28px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
              color: '#4e5b43',
              fontSize: '14px',
              textAlign: 'center',
            }}
          >
            <RefreshCw size={22} className="refresh-spinning" style={{ color: '#3b4d2b' }} />
            <span>Verifying active owner session…</span>
          </div>
        ) : setupRequired ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onSubmitSetupPassword(password, confirmPassword);
            }}
            style={{ display: 'grid', gap: '16px' }}
          >
            <p
              style={{
                margin: 0,
                fontSize: '13.5px',
                lineHeight: 1.55,
                color: '#4b5742',
              }}
            >
              No server owner password is set yet. Create a strong password (minimum 8 characters) to initialize this portal, or set{' '}
              <code
                style={{
                  background: '#eef3e3',
                  padding: '2px 5px',
                  borderRadius: '4px',
                  fontSize: '12px',
                }}
              >
                OWNER_PASSWORD
              </code>{' '}
              in your server environment variables.
            </p>

            <label style={{ display: 'grid', gap: '6px', margin: 0 }}>
              <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#2b3722' }}>
                New Owner Password
              </span>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) onClearError();
                  }}
                  placeholder="Minimum 8 characters"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  style={{
                    width: '100%',
                    padding: '11px 42px 11px 13px',
                    borderRadius: '10px',
                    border: '1px solid #d5dec7',
                    background: '#ffffff',
                    fontSize: '14px',
                    color: '#1d2716',
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 0,
                    background: 'transparent',
                    color: '#5f6b54',
                    cursor: 'pointer',
                    padding: '4px',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            <label style={{ display: 'grid', gap: '6px', margin: 0 }}>
              <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#2b3722' }}>
                Confirm Password
              </span>
              <div style={{ position: 'relative' }}>
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (errorMessage) onClearError();
                  }}
                  placeholder="Re-enter owner password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  style={{
                    width: '100%',
                    padding: '11px 42px 11px 13px',
                    borderRadius: '10px',
                    border: '1px solid #d5dec7',
                    background: '#ffffff',
                    fontSize: '14px',
                    color: '#1d2716',
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirmation' : 'Show confirmation'}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 0,
                    background: 'transparent',
                    color: '#5f6b54',
                    cursor: 'pointer',
                    padding: '4px',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            {errorMessage && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                  fontSize: '13px',
                  lineHeight: 1.45,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !password || !confirmPassword}
              className="primary-btn"
              style={{
                width: '100%',
                justifyContent: 'center',
                padding: '12px 18px',
                fontSize: '14px',
                fontWeight: 700,
              }}
            >
              <Lock size={16} />
              {submitting ? 'Saving Secure Hash…' : 'Set Password & Open Portal'}
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!isLockedOut) {
                void onSubmitPassword(password);
              }
            }}
            style={{ display: 'grid', gap: '16px' }}
          >
            <p
              style={{
                margin: 0,
                fontSize: '13.5px',
                lineHeight: 1.55,
                color: '#4b5742',
              }}
            >
              Enter your private owner password to manage catalog inventory, customer orders, pricing, and store settings.
            </p>

            <label style={{ display: 'grid', gap: '6px', margin: 0 }}>
              <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#2b3722' }}>
                Owner Password
              </span>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) onClearError();
                  }}
                  placeholder="Enter your owner password"
                  autoComplete="current-password"
                  disabled={submitting || isLockedOut}
                  required
                  autoFocus
                  style={{
                    width: '100%',
                    padding: '12px 42px 12px 13px',
                    borderRadius: '10px',
                    border: errorMessage ? '1px solid #dc2626' : '1px solid #d5dec7',
                    background: isLockedOut ? '#f4f5f0' : '#ffffff',
                    fontSize: '14px',
                    color: '#1d2716',
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  disabled={isLockedOut}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 0,
                    background: 'transparent',
                    color: '#5f6b54',
                    cursor: isLockedOut ? 'not-allowed' : 'pointer',
                    padding: '4px',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            {isLockedOut ? (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  padding: '11px 12px',
                  borderRadius: '10px',
                  background: '#fff7ed',
                  border: '1px solid #fed7aa',
                  color: '#9a3412',
                  fontSize: '13px',
                  lineHeight: 1.45,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  Too many incorrect password attempts. Login is temporarily locked — try again in{' '}
                  <strong>{formatCountdown(lockedOutSeconds)}</strong>.
                </span>
              </div>
            ) : (
              errorMessage && (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    fontSize: '13px',
                    lineHeight: 1.45,
                  }}
                >
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div>{errorMessage}</div>
                    {typeof attemptsRemaining === 'number' && attemptsRemaining > 0 && (
                      <div style={{ marginTop: '3px', fontSize: '12px', opacity: 0.9 }}>
                        {attemptsRemaining} attempt{attemptsRemaining === 1 ? '' : 's'} remaining before temporary lockout.
                      </div>
                    )}
                  </div>
                </div>
              )
            )}

            <button
              type="submit"
              disabled={submitting || isLockedOut || !password}
              className="primary-btn"
              style={{
                width: '100%',
                justifyContent: 'center',
                padding: '12px 18px',
                fontSize: '14px',
                fontWeight: 700,
              }}
            >
              <Lock size={16} />
              {submitting ? 'Verifying…' : 'Sign In to Dashboard'}
            </button>

            <div
              style={{
                paddingTop: '12px',
                borderTop: '1px solid #edf1e4',
                fontSize: '12px',
                color: '#6b7760',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <span>HTTP-only session cookie protection</span>
              {authProvider === 'env_hash' || authProvider === 'env_password' ? (
                <span>Verified via server secret</span>
              ) : null}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
