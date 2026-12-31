import { useEffect, useState } from 'react';
import { Crown, LogIn, LogOut, ShieldCheck, UserPlus } from 'lucide-react';
import { RankBadge } from './RankBadge';
import type { AccountProfile, MatchSummary } from '@arcade-chess/shared';
import {
  ensureGuestSession,
  fetchMatchHistory,
  loginAccount,
  logoutAccount,
  registerAccount,
} from '../../lib/accountClient';
import { Dialog } from './NavOverlays';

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
        <div className="auth-account-head">
          <div className="auth-badge-row">
            <span className="auth-tier-pill">
              <RankBadge rating={account.rating} />
              {account.rating}
              {account.provisional ? '?' : ''} Elo · {account.tier}
            </span>
            <span className="auth-plan-pill">
              <Crown />
              {account.plan === 'pro' ? 'Crown Pro' : 'Free Public Access'}
            </span>
          </div>
          {account.email && <p className="auth-subline">{account.email}</p>}
        </div>

        <div className="auth-stats-grid">
          <div className="auth-stat">
            <span>Peak Elo</span>
            <strong>{account.peakRating}</strong>
          </div>
          <div className="auth-stat">
            <span>PvP Record</span>
            <strong>
              {account.wins}W-{account.losses}L{account.draws ? `-${account.draws}D` : ''}
            </strong>
          </div>
          <div className="auth-stat">
            <span>Practice Elo</span>
            <strong>{account.botRating}</strong>
          </div>
          <div className="auth-stat">
            <span>Best Streak</span>
            <strong>{account.bestStreak}</strong>
          </div>
        </div>

        <div className="auth-history-wrap">
          <h4>Recent Online Matches</h4>
          {loadingMatches ? (
            <p className="auth-subline">Loading match log…</p>
          ) : matches.length === 0 ? (
            <p className="auth-subline">
              No online matches yet. Play Quick Match or a Friend Room to start your rating log!
            </p>
          ) : (
            <div className="auth-match-list">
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
                  <div key={m.id} className="auth-match-row">
                    <span className={'auth-res ' + (draw ? 'draw' : won ? 'win' : 'loss')}>
                      {draw ? 'D' : won ? 'W' : 'L'}
                    </span>
                    <span className="auth-opp">vs {opp}</span>
                    <span className="auth-pool">
                      {m.ratedSeriesRound != null ? `Series R${m.ratedSeriesRound}` : m.rated ? m.pool : 'normal'}
                    </span>
                    {delta !== null ? (
                      <b className={'elo-delta ' + (delta >= 0 ? 'up' : 'down')}>
                        {delta > 0 ? `+${delta}` : delta}
                      </b>
                    ) : (
                      <small>—</small>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {error && <p className="error" role="alert">{error}</p>}
        <div className="pair">
          <button type="button" className="soft" onClick={onClose}>
            Done
          </button>
          <button type="button" className="danger" disabled={busy} onClick={handleLogout}>
            <LogOut />
            Sign Out
          </button>
        </div>
      </Dialog>
    );
  }

  const isGuest = account?.kind === 'guest';

  return (
    <Dialog
      title={tab === 'register' ? (isGuest ? 'Save Your Progress' : 'Create Free Account') : 'Sign In'}
      onClose={onClose}
    >
      <div className="auth-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'register'}
          className={tab === 'register' ? 'active' : ''}
          onClick={() => {
            setTab('register');
            setError('');
          }}
        >
          <UserPlus />
          {isGuest ? 'Save Account' : 'Create Account'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'login'}
          className={tab === 'login' ? 'active' : ''}
          onClick={() => {
            setTab('login');
            setError('');
          }}
        >
          <LogIn />
          Sign In
        </button>
      </div>

      {isGuest && tab === 'register' && (
        <div className="auth-guest-banner">
          <span>
            Upgrading keeps your <b>{account.rating} Elo</b>,{' '}
            <b>{account.diamonds.toLocaleString()} diamonds</b>, unlocked items, and puts you on the
            Global Leaderboard!
          </span>
        </div>
      )}

      {tab === 'register' ? (
        <form className="auth-form" onSubmit={handleRegister}>
          <label className="auth-field">
            <span>Username</span>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. KnightSlayer99"
              autoComplete="username"
              maxLength={18}
              required
            />
          </label>
          <label className="auth-field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              maxLength={120}
              required
            />
          </label>
          <label className="auth-field">
            <span>Password (min. 8 characters)</span>
            <input
              type="password"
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
          <button type="submit" className="primary" disabled={busy}>
            <ShieldCheck />
            {busy ? 'Creating account…' : isGuest ? 'Save Guest Progress' : 'Create Free Account'}
          </button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={handleLogin}>
          <label className="auth-field">
            <span>Username or Email</span>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="KnightSlayer99 or you@example.com"
              autoComplete="username"
              required
            />
          </label>
          <label className="auth-field">
            <span>Password</span>
            <input
              type="password"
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
          <button type="submit" className="primary" disabled={busy}>
            <LogIn />
            {busy ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      )}

      <button type="button" className="soft" disabled={busy} onClick={handleContinueGuest}>
        {isGuest ? 'Keep Playing as Guest' : 'Continue as Guest (No Sign-Up)'}
      </button>
    </Dialog>
  );
}
