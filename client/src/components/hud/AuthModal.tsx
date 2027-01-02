import { useEffect, useState } from 'react';
import { Crown, LogIn, LogOut, ShieldCheck, UserPlus } from 'lucide-react';
import type { AccountProfile, MatchSummary } from '@arcade-chess/shared';
import {
  ensureGuestSession,
  fetchMatchHistory,
  loginAccount,
  logoutAccount,
  registerAccount,
} from '../../lib/accountClient';
import { cn } from '../../lib/cn';
import { ChunkyButton, PillBadge } from '../ui';
import { Dialog } from './NavOverlays';
import { RankBadge } from './RankBadge';

export type AuthModalMode = 'login' | 'register' | 'account';

interface AuthModalProps {
  confirmSignOut?: () => boolean;
  mode: AuthModalMode;
  account: AccountProfile | null;
  defaultNickname: string;
  champion: number;
  onClose: () => void;
  onAuthChange: (account: AccountProfile | null, message?: string) => void;
}

const INPUT_CLASS =
  'w-full rounded-xl border-2 border-sand bg-surface-2 px-3 py-2.5 font-sans text-[15px] font-medium leading-snug text-ink placeholder:text-muted focus:border-cobalt focus:bg-surface focus:outline-none';

export function AuthModal({
  confirmSignOut,
  mode: initialMode,
  account,
  defaultNickname,
  champion,
  onClose,
  onAuthChange,
}: AuthModalProps) {
  const isRegistered = account?.kind === 'registered';
  const [tab, setTab] = useState<AuthModalMode>(() =>
    isRegistered ? 'account' : initialMode === 'account' ? 'register' : initialMode,
  );
  const [username, setUsername] = useState(
    account?.kind === 'guest' && /^[a-zA-Z0-9_]{3,18}$/.test(account.nickname)
      ? account.nickname
      : '',
  );
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);

  useEffect(() => {
    if (isRegistered && tab === 'account') {
      setLoadingMatches(true);
      void fetchMatchHistory().then((rows) => {
        setMatches(rows);
        setLoadingMatches(false);
      });
    }
  }, [isRegistered, tab, account?.updatedAt]);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await registerAccount({
      username: username.trim(),
      email: email.trim(),
      password,
      displayName: username.trim(),
      champion,
    });
    setBusy(false);
    if (!res.ok || !res.account) {
      setError(res.error ?? 'Unable to create account.');
      return;
    }
    onAuthChange(
      res.account,
      res.upgradedGuest
        ? `Progress saved! Welcome, @${res.account.username}.`
        : `Account created! Welcome, @${res.account.username}.`,
    );
    onClose();
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await loginAccount({ identifier: identifier.trim(), password });
    setBusy(false);
    if (!res.ok || !res.account) {
      setError(res.error ?? 'Invalid credentials.');
      return;
    }
    onAuthChange(res.account, `Welcome back, ${res.account.nickname}!`);
    onClose();
  }

  async function handleContinueGuest() {
    setError('');
    setBusy(true);
    const guest = await ensureGuestSession(defaultNickname.trim() || undefined, champion);
    setBusy(false);
    if (guest) onAuthChange(guest);
    onClose();
  }

  async function handleLogout() {
    if (confirmSignOut && !confirmSignOut()) return;
    setBusy(true);
    const ok = await logoutAccount();
    setBusy(false);
    if (!ok) return setError('Couldn’t sign out. Check your connection and try again.');
    onAuthChange(null, 'Signed out.');
    onClose();
  }

  if (isRegistered && account) {
    return (
      <Dialog title={`@${account.username ?? account.nickname}`} onClose={onClose}>
        <div className="mb-3 flex flex-col gap-1.5">
          <div className="flex flex-wrap gap-1.5">
            <PillBadge tone="cobalt" className="gap-1.5 border-amber py-1 text-xs normal-case">
              <RankBadge rating={account.rating} />
              {account.rating}
              {account.provisional ? '?' : ''} Elo · {account.tier}
            </PillBadge>
            <PillBadge tone="mint" className="gap-1.5 py-1 text-xs normal-case">
              <Crown className="size-3.5" />
              {account.plan === 'pro' ? 'Crown Pro' : 'Free Public Access'}
            </PillBadge>
          </div>
          {account.email && <p className="m-0 text-[13px] font-medium text-muted">{account.email}</p>}
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2">
          {[
            ['Peak Elo', String(account.peakRating)],
            [
              'PvP Record',
              `${account.wins}W-${account.losses}L${account.draws ? `-${account.draws}D` : ''}`,
            ],
            ['Practice Elo', String(account.botRating)],
            ['Best Streak', String(account.bestStreak)],
          ].map(([label, val]) => (
            <div
              key={label}
              className="flex flex-col gap-0.5 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2"
            >
              <span className="font-sans text-[11px] font-bold tracking-wider text-muted uppercase">
                {label}
              </span>
              <strong className="font-mono text-[17px] leading-tight font-extrabold text-ink">
                {val}
              </strong>
            </div>
          ))}
        </div>

        <div className="mb-3 rounded-xl border-2 border-sand bg-surface-2 px-3 py-2.5">
          <h4 className="m-0 mb-2 font-display text-[13px] leading-none font-normal text-ink">
            Recent Online Matches
          </h4>
          {loadingMatches ? (
            <p className="m-0 text-[13px] font-medium text-muted">Loading match log…</p>
          ) : matches.length === 0 ? (
            <p className="m-0 text-[13px] font-medium text-muted">
              No online matches yet. Play Quick Match or a Friend Room to start your rating log!
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {matches.slice(0, 6).map((m) => {
                const isWhite = m.whiteId === account.id;
                const opp = isWhite ? m.blackName : m.whiteName;
                const won = (isWhite && m.winner === 'w') || (!isWhite && m.winner === 'b');
                const draw = m.winner === 'draw';
                const before = isWhite ? m.whiteEloBefore : m.blackEloBefore;
                const after = isWhite ? m.whiteEloAfter : m.blackEloAfter;
                const delta =
                  m.rated && before !== null && after !== null ? after - before : null;
                return (
                  <div
                    key={m.id}
                    className="grid grid-cols-[24px_1fr_auto_auto] items-center gap-2 rounded-lg border border-sand bg-surface px-2 py-1.5 text-[13px]"
                  >
                    <span
                      className={cn(
                        'inline-grid size-[22px] place-items-center rounded-md font-mono text-xs leading-none font-extrabold text-white',
                        draw ? 'bg-muted' : won ? 'bg-mint-lip' : 'bg-crimson-lip',
                      )}
                    >
                      {draw ? 'D' : won ? 'W' : 'L'}
                    </span>
                    <span className="truncate font-semibold text-ink">vs {opp}</span>
                    <span className="font-mono text-[11px] font-bold text-muted uppercase">
                      {m.ratedSeriesRound != null
                        ? `Series R${m.ratedSeriesRound}`
                        : m.rated
                          ? m.pool
                          : 'normal'}
                    </span>
                    {delta !== null ? (
                      <b className={'elo-delta ' + (delta >= 0 ? 'up' : 'down')}>
                        {delta > 0 ? `+${delta}` : delta}
                      </b>
                    ) : (
                      <small className="text-muted">—</small>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2.5">
          <ChunkyButton variant="secondary" size="md" onClick={onClose}>
            Done
          </ChunkyButton>
          <ChunkyButton variant="danger" size="md" disabled={busy} onClick={handleLogout}>
            <LogOut className="size-4" />
            Sign Out
          </ChunkyButton>
        </div>
      </Dialog>
    );
  }

  const isGuest = account?.kind === 'guest';

  return (
    <Dialog
      title={
        tab === 'register' ? (isGuest ? 'Save Your Progress' : 'Create Free Account') : 'Sign In'
      }
      onClose={onClose}
    >
      <div className="mb-3 grid grid-cols-2 gap-2" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'register'}
          className={cn(
            'inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 font-sans text-xs font-extrabold uppercase transition-transform active:translate-y-0.5 active:shadow-none',
            tab === 'register'
              ? 'border-cobalt bg-cobalt-tint text-cobalt-lip shadow-lip-cobalt-sm'
              : 'border-sand bg-surface-2 text-muted shadow-lip-sm hover:bg-surface hover:text-ink',
          )}
          onClick={() => {
            setTab('register');
            setError('');
          }}
        >
          <UserPlus className="size-4" />
          {isGuest ? 'Save Account' : 'Create Account'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'login'}
          className={cn(
            'inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 font-sans text-xs font-extrabold uppercase transition-transform active:translate-y-0.5 active:shadow-none',
            tab === 'login'
              ? 'border-cobalt bg-cobalt-tint text-cobalt-lip shadow-lip-cobalt-sm'
              : 'border-sand bg-surface-2 text-muted shadow-lip-sm hover:bg-surface hover:text-ink',
          )}
          onClick={() => {
            setTab('login');
            setError('');
          }}
        >
          <LogIn className="size-4" />
          Sign In
        </button>
      </div>

      {isGuest && tab === 'register' && (
        <div className="mb-3 flex items-start gap-2.5 rounded-xl border-2 border-amber bg-amber-tint px-3 py-2.5 text-[13px] leading-snug font-medium text-ink">
          <span>
            Upgrading keeps your <b>{account.rating} Elo</b>,{' '}
            <b>{account.diamonds.toLocaleString()} diamonds</b>, unlocked items, and puts you on the
            Global Leaderboard!
          </span>
        </div>
      )}

      {tab === 'register' ? (
        <form className="mb-2.5 flex flex-col gap-2.5" onSubmit={handleRegister}>
          <label className="flex flex-col gap-1 text-left">
            <span className="text-[12.5px] font-bold text-muted">Username</span>
            <input
              type="text"
              className={INPUT_CLASS}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. KnightSlayer99"
              autoComplete="username"
              maxLength={18}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-left">
            <span className="text-[12.5px] font-bold text-muted">Email</span>
            <input
              type="email"
              className={INPUT_CLASS}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              maxLength={120}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-left">
            <span className="text-[12.5px] font-bold text-muted">
              Password (min. 8 characters)
            </span>
            <input
              type="password"
              className={INPUT_CLASS}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <ChunkyButton type="submit" variant="primary" size="md" disabled={busy} className="w-full">
            <ShieldCheck className="size-4" />
            {busy ? 'Creating account…' : isGuest ? 'Save Guest Progress' : 'Create Free Account'}
          </ChunkyButton>
        </form>
      ) : (
        <form className="mb-2.5 flex flex-col gap-2.5" onSubmit={handleLogin}>
          <label className="flex flex-col gap-1 text-left">
            <span className="text-[12.5px] font-bold text-muted">Username or Email</span>
            <input
              type="text"
              className={INPUT_CLASS}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="KnightSlayer99 or you@example.com"
              autoComplete="username"
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-left">
            <span className="text-[12.5px] font-bold text-muted">Password</span>
            <input
              type="password"
              className={INPUT_CLASS}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <ChunkyButton type="submit" variant="primary" size="md" disabled={busy} className="w-full">
            <LogIn className="size-4" />
            {busy ? 'Signing in…' : 'Sign In'}
          </ChunkyButton>
        </form>
      )}

      <ChunkyButton
        variant="secondary"
        size="md"
        disabled={busy}
        onClick={handleContinueGuest}
        className="w-full"
      >
        {isGuest ? 'Keep Playing as Guest' : 'Continue as Guest (No Sign-Up)'}
      </ChunkyButton>
    </Dialog>
  );
}
