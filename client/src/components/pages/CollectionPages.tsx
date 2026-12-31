import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Crown, Flame, Puzzle, RefreshCw, ShieldCheck, Swords, Timer, Trophy, UserCheck, UserPlus, Volume2 } from 'lucide-react';
import { DEFAULT_RATING, type AccountProfile, type LeaderboardEntry, type PuzzleLeaderboardEntry } from '@arcade-chess/shared';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import type { ProgressionState } from '../../lib/progression';
import { fetchLiveLeaderboard, fetchPuzzleLeaderboard } from '../../lib/accountClient';
import { sendFriendRequest } from '../../lib/socialClient';
import { soundEngine } from '../../lib/sfx';
import { EmoteBubble } from '../hud/EmoteBubble';
import { WinStreakFlameIcon } from '../hud/ArcadeIcons';
import { RankBadge, RankPill } from '../hud/RankBadge';
import type { AuthModalMode } from '../hud/AuthModal';

type LeaderboardPool = 'pvp' | 'bullet' | 'blitz' | 'series' | 'puzzles';

const POOL_TABS: ReadonlyArray<{ id: LeaderboardPool; label: string }> = [
  { id: 'pvp', label: 'Overall' },
  { id: 'bullet', label: 'Bullet' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'series', label: 'First to 2 wins' },
  { id: 'puzzles', label: 'Puzzle Rush' },
];

export function LeaderboardsPage({
  profile,
  account,
  progression,
  name,
  onOpenAuth,
  onViewPlayer,
}: {
  profile: ArcadeProfile;
  account: AccountProfile | null;
  progression: ProgressionState;
  name: string;
  onOpenAuth?: (mode: AuthModalMode) => void;
  onViewPlayer?: (idOrUsername: string) => void;
}) {
  const [pool, setPool] = useState<LeaderboardPool>('pvp');
  const [liveEntries, setLiveEntries] = useState<LeaderboardEntry[] | null>(null);
  const [puzzleEntries, setPuzzleEntries] = useState<PuzzleLeaderboardEntry[]>([]);
  const [viewerRank, setViewerRank] = useState<LeaderboardEntry | null>(null);
  const [onlineNow, setOnlineNow] = useState<number>(0);
  const loadId = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [friendStates, setFriendStates] = useState<Record<string, 'pending' | 'accepted'>>({});

  async function handleAddLeaderboardPlayer(playerId: string) {
    if (!account || account.kind !== 'registered') {
      onOpenAuth?.('register');
      return;
    }
    const res = await sendFriendRequest({ userId: playerId });
    if (res.ok && res.status) {
      setFriendStates((prev) => ({ ...prev, [playerId]: res.status! }));
    }
  }

  const loadBoard = useCallback(async (targetPool: LeaderboardPool = pool, force = false) => {
    const id = ++loadId.current;
    setRefreshing(true);
    if (!force) {
      setLiveEntries(null);
      setViewerRank(null);
    }
    if (targetPool === 'puzzles') {
      const list = await fetchPuzzleLeaderboard(force);
      if (loadId.current !== id) return;
      setPuzzleEntries(list);
      setRefreshing(false);
      return;
    }
    const data = await fetchLiveLeaderboard(targetPool, force);
    if (loadId.current !== id) return;
    if (data) {
      setLiveEntries(data.entries);
      setViewerRank(data.viewerRank ?? null);
      setOnlineNow(data.onlineNow);
    }
    setRefreshing(false);
  }, [pool]);

  useEffect(() => {
    void loadBoard(pool);
  }, [loadBoard, pool, account?.updatedAt, account?.kind]);

  const rows: Array<LeaderboardEntry & { isYou: boolean }> = liveEntries
    ? liveEntries.map((r) => ({
        ...r,
        isYou: Boolean(account && r.id === account.id),
      }))
    : [];

  const podiumTop = rows.slice(0, 3);
  const restRows = podiumTop.length === 3 ? rows.slice(3) : rows;
  const yourRow = rows.find((r) => r.isYou) ?? viewerRank;
  const isGuestViewer = !account || account.kind === 'guest';
  const headerRating = yourRow?.rating ?? account?.rating ?? profile.rating;

  return (
    <main className="subpage" aria-label="Season Leaderboards">
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>Live Elo Leaderboards</h1>
            <p>
              Win Rated matches against other players to climb the PvP leaderboard.
            </p>
          </div>
          <div className="subpage-header-actions">
            <RankPill rating={headerRating} />
            <button
              type="button"
              className="soft"
              disabled={refreshing}
              onClick={() => void loadBoard(pool, true)}
            >
              <RefreshCw className={refreshing ? 'queue-spin' : undefined} />
              Refresh
            </button>
          </div>
        </header>

        <div
          className="subpage-tabs grid grid-cols-2 gap-2 sm:grid-cols-5"
          role="tablist"
          aria-label="Leaderboard rating pool"
        >
          {POOL_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={pool === tab.id}
              aria-pressed={pool === tab.id}
              className="dash-chip mode-tab"
              onClick={() => setPool(tab.id)}
            >
              {tab.id === 'pvp' ? (
                <Trophy />
              ) : tab.id === 'bullet' ? (
                <Timer />
              ) : tab.id === 'blitz' ? (
                <Flame />
              ) : tab.id === 'puzzles' ? (
                <Puzzle />
              ) : (
                <Swords />
              )}
              {tab.label}
            </button>
          ))}
        </div>

        {isGuestViewer && onOpenAuth && (
          <div className="guest-nudge-card" role="region" aria-label="Claim leaderboard rank">
            <div>
              <strong>
                <ShieldCheck />
                Playing as Guest ({account?.rating ?? DEFAULT_RATING}
                {account?.provisional !== false ? '?' : ''} Elo)
              </strong>
              <p>
                Create a free account to lock in your Elo, sync across devices, and appear on the
                verified Global Arena Ladder.
              </p>
            </div>
            <button
              type="button"
              className="primary"
              onClick={() => onOpenAuth('register')}
            >
              Claim Your Rank
            </button>
          </div>
        )}

        {pool === 'puzzles' ? (
          <div className="dash-card leaderboard-card">
            <div className="dash-card-head">
              <h2>
                <Puzzle /> Puzzle Rush &amp; Tactics Ladder
              </h2>
              <small>Top synced Puzzle Rush scores</small>
            </div>
            <div className="leaderboard-rows">
              {puzzleEntries.length === 0 && !refreshing && (
                <p className="profile-empty-note">
                  Complete a Puzzle Rush run while signed in to claim #1 on the Tactics Ladder!
                </p>
              )}
              {puzzleEntries.map((row) => {
                const isYou = Boolean(account && row.id === account.id);
                const champ =
                  ARCADE_EMOTES[(row.champion - 1 + ARCADE_EMOTES.length) % ARCADE_EMOTES.length];
                return (
                  <div
                    key={row.id}
                    className={'standing' + (isYou ? ' mine' : '')}
                    style={onViewPlayer && !isYou ? { cursor: 'pointer' } : undefined}
                    onClick={() => {
                      if (onViewPlayer && !isYou) onViewPlayer(row.id);
                    }}
                  >
                    <strong>#{row.rank}</strong>
                    <img
                      src={champ.image}
                      alt=""
                      className="size-10 rounded-xl border-2 border-sand bg-surface-2 object-contain"
                    />
                    <div>
                      <h3>
                        {row.nickname} {isYou && <span className="you-tag">YOU</span>}
                      </h3>
                      <small>
                        {row.username ? `@${row.username} · ` : ''}
                        {row.puzzlesSolved} puzzles solved · {row.puzzleStreak} streak
                      </small>
                    </div>
                    <div className="standing-right">
                      <b>{row.puzzleRushBest} Rush Best</b>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <>
        {podiumTop.length === 3 && (
          <section className="lb-podium" aria-label="Top 3 players">
            {[podiumTop[1], podiumTop[0], podiumTop[2]].map((entry) => {
              const champ = ARCADE_EMOTES[(entry.champion - 1 + ARCADE_EMOTES.length) % ARCADE_EMOTES.length];
              const placeClass =
                entry.rank === 1 ? 'first' : entry.rank === 2 ? 'second' : 'third';
              return (
                <article
                  key={entry.id}
                  className={'lb-podium-card ' + placeClass + (entry.isYou ? ' mine' : '')}
                  style={onViewPlayer && !entry.isYou ? { cursor: 'pointer' } : undefined}
                  onClick={() => {
                    if (onViewPlayer && !entry.isYou) onViewPlayer(entry.id);
                  }}
                >
                  <span className={'lb-place-badge ' + placeClass}>
                    {entry.rank === 1 && <Crown />} #{entry.rank}
                  </span>
                  <div className="lb-podium-avatar">
                    <img src={champ.image} alt="" draggable={false} />
                    <span className="lb-podium-coin">
                      <RankBadge rating={entry.rating} size={34} />
                    </span>
                  </div>
                  <h3>
                    {entry.nickname} {entry.isYou && <span className="you-tag">YOU</span>}
                  </h3>
                  <b className="lb-podium-elo">
                    {entry.rating}
                    {entry.provisional ? '?' : ''} Elo
                  </b>
                  <small>
                    {entry.tier} · {entry.wins}W-{entry.losses}L
                  </small>
                </article>
              );
            })}
          </section>
        )}

        <div className="dash-card leaderboard-card">
          <div className="dash-card-head">
            <h2>
              <Trophy /> {POOL_TABS.find((t) => t.id === pool)?.label} Arena Ladder
            </h2>
            <small>
              {liveEntries ? `Verified Players · ${onlineNow} larpers online` : refreshing ? 'Loading…' : 'Unavailable'}
            </small>
          </div>
          <div className="leaderboard-rows">
            {rows.length === 0 && !refreshing && (
              <p className="profile-empty-note">
                <Timer style={{ width: 15, height: 15, display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
                {liveEntries ? 'No players in this pool yet. Play a rated game to get started.' : 'Couldn’t load standings. Try refreshing.'}
              </p>
            )}
            {restRows.map((row) => (
              <div
                key={row.id}
                className={'standing' + (row.isYou ? ' mine' : '')}
                style={onViewPlayer && !row.isYou ? { cursor: 'pointer' } : undefined}
                onClick={() => {
                  if (onViewPlayer && !row.isYou) onViewPlayer(row.id);
                }}
              >
                <strong>#{row.rank}</strong>
                <RankBadge rating={row.rating} size={42} />
                <div>
                  <h3>
                    {row.nickname} {row.isYou && <span className="you-tag">YOU</span>}
                  </h3>
                  <small>
                    {row.tier} · Lv. {row.level} · {row.wins}W-{row.losses}L
                    {row.draws > 0 ? `-${row.draws}D` : ''}
                  </small>
                </div>
                <div className="standing-right">
                  <b>
                    {row.rating}
                    {row.provisional ? '?' : ''} Elo
                  </b>
                  <small>
                    <WinStreakFlameIcon /> {row.winStreak} streak
                  </small>
                  {!row.isYou && !row.isSeed && (
                    <button
                      type="button"
                      className="lb-add-friend-btn"
                      disabled={Boolean(friendStates[row.id])}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleAddLeaderboardPlayer(row.id);
                      }}
                      title={
                        isGuestViewer
                          ? 'Sign up free to add friends'
                          : `Add ${row.nickname} as a friend`
                      }
                    >
                      {friendStates[row.id] === 'accepted' ? (
                        <>
                          <UserCheck /> Friends
                        </>
                      ) : friendStates[row.id] === 'pending' ? (
                        <>
                          <Check /> Sent
                        </>
                      ) : (
                        <>
                          <UserPlus /> Add
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {viewerRank && !rows.some((r) => r.id === viewerRank.id) && (
              <div className="standing mine">
                <strong>#{viewerRank.rank}</strong>
                <RankBadge rating={viewerRank.rating} size={42} />
                <div>
                  <h3>
                    {viewerRank.nickname}{' '}
                    <span className="you-tag">
                      {viewerRank.kind === 'guest' ? 'GUEST · PRIVATE' : 'YOU'}
                    </span>
                  </h3>
                  <small>
                    {viewerRank.tier} · Lv. {viewerRank.level} · {viewerRank.wins}W-
                    {viewerRank.losses}L{viewerRank.draws > 0 ? `-${viewerRank.draws}D` : ''}
                  </small>
                </div>
                <div className="standing-right">
                  <b>
                    {viewerRank.rating}
                    {viewerRank.provisional ? '?' : ''} Elo
                  </b>
                  <small>
                    <WinStreakFlameIcon /> {viewerRank.winStreak} streak
                  </small>
                </div>
              </div>
            )}
          </div>
        </div>
          </>
        )}
      </div>
    </main>
  );
}

export function EmotesPage({ soundEnabled }: { soundEnabled: boolean }) {
  const [selected, setSelected] = useState(0);
  const activeEmote = ARCADE_EMOTES[selected];

  function handlePreview(idx: number) {
    setSelected(idx);
    soundEngine.playEmote(soundEnabled, idx);
  }

  return (
    <main className="subpage" aria-label="Emote Collection">
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>Emotes &amp; Reactions</h1>
            <p>Tap any reaction below to preview its animation and sound. Press keys 1–6 during a match!</p>
          </div>
          <button
            type="button"
            className="soft"
            onClick={() => soundEngine.playEmote(soundEnabled, selected)}
          >
            <Volume2 />
            Replay SFX
          </button>
        </header>

        <div className="emotes-page-grid">
          <section className="dash-card emote-showcase-card">
            <div className="dash-card-head">
              <h2>Live Bubble Preview</h2>
              <small>Hotkey [{activeEmote.hotkey}]</small>
            </div>
            <div className="emote-stage-well">
              <EmoteBubble key={selected} emote={activeEmote} />
            </div>
            <p className="emote-caption">
              <b>{activeEmote.label}</b> — sends “{activeEmote.callout}” over your player pennant with a 2.5s anti-spam cooldown.
            </p>
          </section>

          <section className="dash-card">
            <div className="dash-card-head">
              <h2>Royal Reactions Deck</h2>
              <small>6 / 6 Unlocked</small>
            </div>
            <div className="stickers emotes-gallery">
              {ARCADE_EMOTES.map((e, i) => (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={selected === i}
                  onClick={() => handlePreview(i)}
                >
                  <img src={e.image} alt={e.label} />
                  <kbd>{e.hotkey}</kbd>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
