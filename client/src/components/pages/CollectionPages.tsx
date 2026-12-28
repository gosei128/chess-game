import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Trophy, Volume2 } from 'lucide-react';
import { DEFAULT_RATING, ratingToTier, type AccountProfile, type LeaderboardEntry } from '@arcade-chess/shared';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import type { ProgressionState } from '../../lib/progression';
import { fetchLiveLeaderboard } from '../../lib/accountClient';
import { soundEngine } from '../../lib/sfx';
import { EmoteBubble } from '../hud/EmoteBubble';
import { WinStreakFlameIcon } from '../hud/ArcadeIcons';
import { RankBadge } from '../hud/RankBadge';
import type { AuthModalMode } from '../hud/AuthModal';

const FALLBACK_STANDINGS: LeaderboardEntry[] = [
  { rank: 1, id: 'seed-rooksmasher', nickname: 'RookSmasher99', champion: 3, rating: 1620, level: 29, wins: 142, losses: 48, draws: 11, winStreak: 9, isSeed: true },
  { rank: 2, id: 'seed-queengambit', nickname: 'QueenGambit_X', champion: 5, rating: 1510, level: 26, wins: 128, losses: 53, draws: 14, winStreak: 6, isSeed: true },
  { rank: 3, id: 'seed-gigaknight', nickname: 'Giga_Knight', champion: 1, rating: 1380, level: 22, wins: 94, losses: 61, draws: 9, winStreak: 4, isSeed: true },
  { rank: 4, id: 'seed-forkmaster', nickname: 'ForkMaster_Kai', champion: 4, rating: 1160, level: 16, wins: 67, losses: 59, draws: 8, winStreak: 2, isSeed: true },
  { rank: 5, id: 'seed-castlecrusher', nickname: 'CastleCrusher', champion: 2, rating: 1085, level: 14, wins: 52, losses: 57, draws: 6, winStreak: 1, isSeed: true },
].map((row) => ({ ...row, tier: ratingToTier(row.rating) }));

export function LeaderboardsPage({
  profile,
  account,
  progression,
  name,
  onOpenAuth,
}: {
  profile: ArcadeProfile;
  account: AccountProfile | null;
  progression: ProgressionState;
  name: string;
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  const [liveEntries, setLiveEntries] = useState<LeaderboardEntry[] | null>(null);
  const [viewerRank, setViewerRank] = useState<LeaderboardEntry | null>(null);
  const [onlineNow, setOnlineNow] = useState<number>(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadBoard = useCallback(async () => {
    setRefreshing(true);
    const data = await fetchLiveLeaderboard();
    if (data && data.entries.length > 0) {
      setLiveEntries(data.entries);
      setViewerRank(data.viewerRank ?? null);
      setOnlineNow(data.onlineNow);
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard, account?.updatedAt, account?.kind]);

  const rows: Array<LeaderboardEntry & { isYou: boolean }> = liveEntries
    ? liveEntries.map((r) => ({
        ...r,
        isYou: Boolean(account && r.id === account.id),
      }))
    : FALLBACK_STANDINGS.map((r) => ({ ...r, isYou: false }));

  const yourRow = rows.find((r) => r.isYou) ?? viewerRank;
  const isGuestViewer = !account || account.kind === 'guest';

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
            {yourRow && (
              <span className="rank-pill">
                <RankBadge rating={yourRow.rating} size={30} />
                {isGuestViewer ? 'Est. ' : ''}Rank #{yourRow.rank} · {yourRow.rating}
                {yourRow.provisional ? '?' : ''} Elo
              </span>
            )}
            <button
              type="button"
              className="soft"
              disabled={refreshing}
              onClick={() => void loadBoard()}
            >
              <RefreshCw className={refreshing ? 'queue-spin' : undefined} />
              Refresh
            </button>
          </div>
        </header>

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

        <div className="dash-card leaderboard-card">
          <div className="dash-card-head">
            <h2>
              <Trophy /> Global Arena Ladder
            </h2>
            <small>
              {liveEntries ? `Verified Players · ${onlineNow} online` : 'Offline Snapshot'}
            </small>
          </div>
          <div className="leaderboard-rows">
            {rows.map((row) => (
              <div key={row.id} className={'standing' + (row.isYou ? ' mine' : '')}>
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
