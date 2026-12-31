import { useMemo, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import type { AccountProfile } from '@arcade-chess/shared';
import { ensureGuestSession, loginAccount, registerAccount } from '../../lib/accountClient';
import '../../styles/landing.css';

interface LandingPageProps {
  defaultNickname: string;
  champion: number;
  reducedFx?: boolean;
  onAuthenticated: (account: AccountProfile | null) => void;
}

interface ProjectedTile {
  key: string;
  points: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

// Project the flat ivory tiles toward the horizon.
function ArenaTilesBackground() {
  const tiles = useMemo(() => {
    const cx = 800;
    const horizonY = 340;
    const verticalScale = 620;
    const horizontalScale = 410;
    const colsMin = -22;
    const colsMax = 22;
    const rowsMax = 14;

    const project = (col: number, row: number): [number, number] => {
      const z = 1.0 + row * 0.68;
      const x = cx + (col * horizontalScale) / z;
      const y = horizonY + verticalScale / z;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    };

    const resultTiles: ProjectedTile[] = [];

    for (let row = rowsMax - 1; row >= 0; row--) {
      const depthFade = Math.pow(Math.max(0, 1 - row / rowsMax), 1.18);
      for (let col = colsMin; col < colsMax; col++) {
        const p0 = project(col, row);
        const p1 = project(col + 1, row);
        const p2 = project(col + 1, row + 1);
        const p3 = project(col, row + 1);

        const minX = Math.min(p0[0], p1[0], p2[0], p3[0]);
        const maxX = Math.max(p0[0], p1[0], p2[0], p3[0]);
        const minY = Math.min(p0[1], p1[1], p2[1], p3[1]);
        const maxY = Math.max(p0[1], p1[1], p2[1], p3[1]);
        if (maxX < -60 || minX > 1660 || maxY < horizonY || minY > 980) continue;

        const isLight = (((col + row) % 2) + 2) % 2 === 0;
        const alpha = (0.6 * depthFade).toFixed(3);
        resultTiles.push({
          key: `${col}:${row}`,
          points: `${p0[0]},${p0[1]} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]} ${p3[0]},${p3[1]}`,
          fill: isLight ? 'rgba(255,255,255,' + alpha + ')' : 'rgba(225,219,201,' + alpha + ')',
          stroke: 'rgba(216,209,190,' + alpha + ')',
          strokeWidth: 1,
        });
      }
    }

    return resultTiles;
  }, []);

  return (
    <div className="landing-arena-bg" aria-hidden="true">
      <svg
        className="landing-tiles-svg"
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
      >
        {tiles.map((tile) => (
          <polygon
            key={tile.key}
            points={tile.points}
            fill={tile.fill}
            stroke={tile.stroke}
            strokeWidth={tile.strokeWidth}
          />
        ))}
      </svg>
    </div>
  );
}

export function LandingPage({
  defaultNickname,
  champion,
  reducedFx = false,
  onAuthenticated,
}: LandingPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'submit' | 'guest' | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy('submit');

    if (mode === 'login') {
      const res = await loginAccount({ identifier: identifier.trim(), password });
      setBusy(null);
      if (!res.ok || !res.account) {
        setError(res.error ?? 'Invalid username/email or password.');
        return;
      }
      onAuthenticated(res.account);
    } else {
      const res = await registerAccount({
        username: username.trim(),
        email: email.trim(),
        password,
        displayName: username.trim(),
        champion,
      });
      setBusy(null);
      if (!res.ok || !res.account) {
        setError(res.error ?? 'Unable to create account right now.');
        return;
      }
      onAuthenticated(res.account);
    }
  }

  async function handleGuestPlay() {
    setError('');
    setBusy('guest');
    const guest = await ensureGuestSession(defaultNickname.trim() || undefined, champion);
    setBusy(null);
    // Always let the player enter Play Hub (even offline in local Solo/Bot mode)
    onAuthenticated(guest);
  }

  return (
    <main
      className={'landing-stage' + (reducedFx ? ' reduced' : '')}
      aria-label="Welcome to Chess Larpers"
    >
      <ArenaTilesBackground />

      <div className="landing-content">
        {/* Brand Emblem & Wordmark */}
        <header className="landing-brand">
          <div className="landing-brand-row">
            <img
              className="landing-knight"
              src="/assets/chess-larpers-charge.svg"
              alt=""
              width="84"
              height="56"
            />
            <h1 className="landing-wordmark">
              Chess<span>Larpers</span>
            </h1>
          </div>
          <p className="landing-tagline">Chess Larpers · Pure Chess, High-Voltage Feedback</p>
        </header>

        {/* Centered Crown Duel Auth Card */}
        <section className="landing-card" aria-label={mode === 'login' ? 'Sign in' : 'Create account'}>
          <div className="landing-card-body">
            <form className="landing-form" onSubmit={handleSubmit}>
              {mode === 'login' ? (
                <div className="landing-input-wrap">
                  <User className="landing-input-icon" aria-hidden="true" />
                  <input
                    type="text"
                    className="landing-input"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Username or Email"
                    aria-label="Username or Email"
                    autoComplete="username"
                    required
                  />
                </div>
              ) : (
                <>
                  <div className="landing-input-wrap">
                    <User className="landing-input-icon" aria-hidden="true" />
                    <input
                      type="text"
                      className="landing-input"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Choose a Username"
                      aria-label="Username"
                      autoComplete="username"
                      maxLength={18}
                      required
                    />
                  </div>
                  <div className="landing-input-wrap">
                    <Mail className="landing-input-icon" aria-hidden="true" />
                    <input
                      type="email"
                      className="landing-input"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email Address"
                      aria-label="Email Address"
                      autoComplete="email"
                      maxLength={120}
                      required
                    />
                  </div>
                </>
              )}

              <div className="landing-input-wrap">
                <Lock className="landing-input-icon" aria-hidden="true" />
                <input
                  type={showPass ? 'text' : 'password'}
                  className="landing-input has-toggle"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'login' ? 'Password' : 'Password (min. 8 characters)'}
                  aria-label="Password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  minLength={mode === 'register' ? 8 : undefined}
                  maxLength={128}
                  required
                />
                <button
                  type="button"
                  className="landing-eye-btn"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  aria-pressed={showPass}
                >
                  {showPass ? <EyeOff /> : <Eye />}
                </button>
              </div>

              {mode === 'login' ? (
                <div className="landing-meta-row">
                  <label className="landing-remember">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <span>Remember me (30d)</span>
                  </label>
                  <span className="landing-free-pill">Free Public Access</span>
                </div>
              ) : (
                <p className="landing-register-note">
                  Save your <b>PvP Elo</b>, climb the Global Ladder, and sync unlocked boards across
                  devices.
                </p>
              )}

              {error && (
                <p className="error landing-error" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="landing-primary-btn"
                disabled={busy !== null}
              >
                {busy === 'submit'
                  ? mode === 'login'
                    ? 'Logging in…'
                    : 'Creating account…'
                  : mode === 'login'
                    ? 'Log In'
                    : 'Create Free Account'}
              </button>
            </form>

            <div className="landing-divider" role="separator">
              <span />
              <b>OR</b>
              <span />
            </div>

            <button
              type="button"
              className="landing-guest-btn"
              disabled={busy !== null}
              onClick={() => void handleGuestPlay()}
            >
              <span>{busy === 'guest' ? 'Entering Arena…' : 'Play as Guest — No Sign-Up'}</span>
            </button>
          </div>

          <footer className="landing-card-footer">
            {mode === 'login' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                >
                  Sign up — and start playing chess!
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                >
                  Log in instead
                </button>
              </>
            )}
          </footer>
        </section>

        <p className="landing-footnote">
          100% Standard Rules · Stockfish 19 Move Grades · Live PvP Elo
        </p>
      </div>
    </main>
  );
}
