import { useMemo, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Sparkles, User } from 'lucide-react';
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
  topEdge?: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

/**
 * Mathematically projected 3D perspective chessboard arena floor.
 * Renders crisp two-tone midnight navy & cool-white chess tiles receding edge-to-edge
 * into the horizon with smooth atmospheric depth fade.
 */
function ArenaTilesBackground() {
  const { tiles, horizonEdgeY } = useMemo(() => {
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
        const radial = Math.exp(-Math.pow((col + 0.5) / 6.8, 2));
        const spot = radial * Math.exp(-Math.pow((row - 2.4) / 5.4, 2));

        let fill: string;
        let stroke: string;
        const strokeWidth = row < 4 ? 1.1 : 0.8;
        let topEdge: string | undefined;

        if (isLight) {
          // Crisp frosted white chess squares fading smoothly into midnight navy
          const alpha = (0.14 + spot * 0.16) * depthFade;
          fill = `rgba(226, 236, 255, ${alpha.toFixed(3)})`;
          stroke = `rgba(235, 242, 255, ${(0.10 * depthFade).toFixed(3)})`;
          if (row < 5) {
            topEdge = `${p3[0]},${p3[1]} ${p2[0]},${p2[1]}`;
          }
        } else {
          // Deep solid midnight navy chess squares
          const alpha = (0.48 + spot * 0.22) * depthFade;
          fill = `rgba(10, 18, 48, ${alpha.toFixed(3)})`;
          stroke = `rgba(165, 190, 245, ${(0.06 * depthFade).toFixed(3)})`;
        }

        resultTiles.push({
          key: `${col}:${row}`,
          points: `${p0[0]},${p0[1]} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]} ${p3[0]},${p3[1]}`,
          topEdge,
          fill,
          stroke,
          strokeWidth,
        });
      }
    }

    const horizonEdgeY = project(0, rowsMax)[1];
    return { tiles: resultTiles, horizonEdgeY };
  }, []);

  return (
    <div className="landing-arena-bg" aria-hidden="true">
      <svg
        className="landing-tiles-svg"
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id="arena-spotlight" cx="50%" cy="32%" r="58%">
            <stop offset="0%" stopColor="#2c4ba8" stopOpacity="0.46" />
            <stop offset="48%" stopColor="#162863" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#09102b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="arena-horizon-mist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0a1230" stopOpacity="1" />
            <stop offset="39%" stopColor="#0c1538" stopOpacity="0.94" />
            <stop offset="48%" stopColor="#0e1a44" stopOpacity="0.12" />
            <stop offset="85%" stopColor="#09112d" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#060b1f" stopOpacity="0.88" />
          </linearGradient>
          <radialGradient id="arena-edge-vignette" cx="50%" cy="56%" r="68%">
            <stop offset="48%" stopColor="#060b1f" stopOpacity="0" />
            <stop offset="100%" stopColor="#050919" stopOpacity="0.82" />
          </radialGradient>
          <linearGradient id="arena-horizon-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#c8dcff" stopOpacity="0" />
            <stop offset="30%" stopColor="#9dbbff" stopOpacity="0.18" />
            <stop offset="50%" stopColor="#e6f0ff" stopOpacity="0.34" />
            <stop offset="70%" stopColor="#9dbbff" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#c8dcff" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Deep midnight navy arena backdrop */}
        <rect width="1600" height="900" fill="#0a1230" />
        <rect width="1600" height="900" fill="url(#arena-spotlight)" className="landing-glow-pulse" />

        {/* Classic two-tone navy & white perspective chess tiles */}
        <g>
          {tiles.map((t) => (
            <g key={t.key}>
              <polygon
                points={t.points}
                fill={t.fill}
                stroke={t.stroke}
                strokeWidth={t.strokeWidth}
                strokeLinejoin="miter"
              />
              {t.topEdge && (
                <polyline
                  points={t.topEdge}
                  fill="none"
                  stroke="rgba(240, 246, 255, 0.16)"
                  strokeWidth="1"
                />
              )}
            </g>
          ))}
        </g>

        {/* Atmospheric mist & subtle horizon line */}
        <rect width="1600" height="900" fill="url(#arena-horizon-mist)" />
        <line
          x1="80"
          y1={horizonEdgeY}
          x2="1520"
          y2={horizonEdgeY}
          stroke="url(#arena-horizon-line)"
          strokeWidth="1.2"
        />
        <rect width="1600" height="900" fill="url(#arena-edge-vignette)" />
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
            <span className="landing-crown-badge" aria-hidden="true">
              <svg viewBox="0 0 36 36" width="38" height="38">
                <rect
                  x="2"
                  y="2"
                  width="32"
                  height="32"
                  rx="10"
                  fill="url(#landing-brand-gold)"
                  stroke="#0b122e"
                  strokeWidth="2.4"
                />
                <defs>
                  <linearGradient id="landing-brand-gold" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ffe580" />
                    <stop offset="100%" stopColor="#ffba33" />
                  </linearGradient>
                </defs>
                <path d="M9 23.5 L11 12.5 L15 16.5 L18 9.5 L21 16.5 L25 12.5 L27 23.5 Z" fill="#131c3d" />
                <rect x="10" y="25.2" width="16" height="2.8" rx="1.4" fill="#131c3d" />
              </svg>
            </span>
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
              <Sparkles />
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
