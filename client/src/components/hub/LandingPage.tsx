import { useMemo, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import type { AccountProfile } from '@arcade-chess/shared';
import { ensureGuestSession, loginAccount, registerAccount } from '../../lib/accountClient';
import { cn } from '../../lib/cn';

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
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <svg
        className="block size-full"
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

  const inputCls =
    '!mt-0 h-12 w-full !rounded-[14px] !border-2 !border-sand !bg-surface-2 !px-3.5 !pl-[42px] !font-sans !text-[15px] !leading-[1.2] !font-semibold !text-ink placeholder:text-muted focus:!border-cobalt focus:!bg-surface focus:outline-none max-[440px]:!text-base';

  return (
    <main
      className="relative isolate grid min-h-dvh w-full place-items-center overflow-hidden bg-ivory px-4 py-[clamp(20px,4vh,44px)] text-ink"
      aria-label="Welcome to Chess Larpers"
    >
      <ArenaTilesBackground />

      <div
        className={cn(
          'relative z-10 flex w-full max-w-[428px] flex-col items-center gap-[22px]',
          !reducedFx && 'motion-safe:animate-[landing-enter_320ms_cubic-bezier(0.16,1,0.3,1)_both]',
        )}
      >
        {/* Brand Emblem & Wordmark */}
        <header className="flex flex-col items-center gap-1.5 text-center">
          <div className="inline-flex items-center gap-3">
            <img
              className="h-auto w-[clamp(56px,7vw,76px)] rounded-2xl border-2 border-cobalt bg-cobalt p-2 shadow-lip-cobalt"
              src="/assets/chess-larpers-charge.svg"
              alt=""
              width="84"
              height="56"
            />
            <h1 className="m-0 font-display text-[clamp(32px,3.8vw,42px)] leading-[1.04] font-normal tracking-[0.02em] text-ink">
              Chess<span className="text-cobalt-lip">Larpers</span>
            </h1>
          </div>
          <p className="mt-0.5 mb-0 font-sans text-[13.5px] leading-[1.4] font-bold text-muted">
            Chess Larpers · Pure Chess, High-Voltage Feedback
          </p>
        </header>

        {/* Centered Grandmaster Ivory Auth Card */}
        <section
          className="w-full overflow-hidden rounded-[22px] border-2 border-sand bg-surface shadow-lip"
          aria-label={mode === 'login' ? 'Sign in' : 'Create account'}
        >
          <div className="flex flex-col gap-[15px] px-[26px] pt-[26px] pb-[22px] max-[440px]:px-4 max-[440px]:py-5">
            <form className="flex flex-col gap-[13px]" onSubmit={handleSubmit}>
              {mode === 'login' ? (
                <div className="relative flex items-center">
                  <User
                    className="pointer-events-none absolute left-3.5 size-[18px] text-muted"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    className={inputCls}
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
                  <div className="relative flex items-center">
                    <User
                      className="pointer-events-none absolute left-3.5 size-[18px] text-muted"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      className={inputCls}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Choose a Username"
                      aria-label="Username"
                      autoComplete="username"
                      maxLength={18}
                      required
                    />
                  </div>
                  <div className="relative flex items-center">
                    <Mail
                      className="pointer-events-none absolute left-3.5 size-[18px] text-muted"
                      aria-hidden="true"
                    />
                    <input
                      type="email"
                      className={inputCls}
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

              <div className="relative flex items-center">
                <Lock
                  className="pointer-events-none absolute left-3.5 size-[18px] text-muted"
                  aria-hidden="true"
                />
                <input
                  type={showPass ? 'text' : 'password'}
                  className={cn(inputCls, '!pr-11')}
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
                  className="absolute right-2 grid size-[34px] min-h-0 cursor-pointer place-items-center rounded-[9px] border-0 bg-transparent p-0 text-muted shadow-none hover:bg-ink/[0.06] hover:text-ink [&_svg]:size-[18px]"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  aria-pressed={showPass}
                >
                  {showPass ? <EyeOff /> : <Eye />}
                </button>
              </div>

              {mode === 'login' ? (
                <div className="flex items-center justify-between gap-2.5 px-0.5 pt-0.5 text-[13px] font-bold text-muted max-[440px]:flex-wrap">
                  <label className="inline-flex cursor-pointer items-center gap-2 select-none">
                    <input
                      type="checkbox"
                      className="size-4 cursor-pointer accent-cobalt"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <span>Remember me (30d)</span>
                  </label>
                  <span className="text-xs font-extrabold text-mint-lip">Free Public Access</span>
                </div>
              ) : (
                <p className="m-0 text-[13px] leading-[1.45] text-muted">
                  Save your <b>PvP Elo</b>, climb the Global Ladder, and sync unlocked boards across
                  devices.
                </p>
              )}

              {error && (
                <p className="error m-0 text-[13px] font-bold !text-crimson-lip" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="mt-1 mb-1 min-h-[50px] w-full cursor-pointer rounded-[14px] border-2 border-cobalt bg-cobalt font-sans text-[15px] leading-[1.1] font-extrabold tracking-[0.05em] text-white uppercase shadow-lip-cobalt hover:not-disabled:bg-cobalt-hover active:not-disabled:translate-y-1 active:not-disabled:shadow-none disabled:cursor-wait disabled:opacity-60"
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

            <div className="flex items-center gap-3 py-0.5" role="separator">
              <span className="h-0.5 flex-1 bg-sand" />
              <b className="font-mono text-[11.5px] leading-none font-extrabold tracking-[0.1em] text-muted">
                OR
              </b>
              <span className="h-0.5 flex-1 bg-sand" />
            </div>

            <button
              type="button"
              className="mb-1 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[14px] border-2 border-mint bg-mint px-4 font-sans text-sm leading-[1.1] font-extrabold tracking-[0.045em] text-white uppercase shadow-lip-mint hover:not-disabled:brightness-105 active:not-disabled:translate-y-1 active:not-disabled:shadow-none disabled:cursor-wait disabled:opacity-60 max-[440px]:px-2 max-[440px]:text-[12.5px] [&_svg]:size-[17px] [&_svg]:shrink-0"
              disabled={busy !== null}
              onClick={() => void handleGuestPlay()}
            >
              <span>{busy === 'guest' ? 'Entering Arena…' : 'Play as Guest — No Sign-Up'}</span>
            </button>
          </div>

          <footer className="border-t-2 border-sand bg-surface-2 px-5 py-[15px] text-center text-[13.5px] font-semibold text-muted max-[440px]:px-3 max-[440px]:py-[13px]">
            {mode === 'login' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  className="min-h-0 cursor-pointer border-0 bg-transparent px-1.5 py-0.5 font-sans text-[13.5px] leading-[1.2] font-extrabold tracking-[0.03em] text-cobalt-lip uppercase shadow-none hover:underline"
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
                  className="min-h-0 cursor-pointer border-0 bg-transparent px-1.5 py-0.5 font-sans text-[13.5px] leading-[1.2] font-extrabold tracking-[0.03em] text-cobalt-lip uppercase shadow-none hover:underline"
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

        <p className="text-center text-[12.5px] font-bold text-balance text-muted">
          100% Standard Rules · Stockfish 19 Move Grades · Live PvP Elo
        </p>
      </div>
    </main>
  );
}
