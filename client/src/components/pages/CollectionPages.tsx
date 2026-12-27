import { useState } from 'react';
import { Trophy, Volume2 } from 'lucide-react';
import { ARCADE_EMOTES, type ArcadeProfile } from '../../lib/arcadeState';
import type { ProgressionState } from '../../lib/progression';
import { soundEngine } from '../../lib/sfx';
import { EmoteBubble } from '../hud/EmoteBubble';
import { GoldRankCrest, WinStreakFlameIcon } from '../hud/ArcadeIcons';

const BASE_STANDINGS = [
  { name: 'RookSmasher99', level: 29, tier: 'GOLD I', wins: 142, streak: 9 },
  { name: 'QueenGambit_X', level: 26, tier: 'GOLD II', wins: 128, streak: 6 },
  { name: 'Giga_Knight', level: 22, tier: 'GOLD II', wins: 94, streak: 4 },
  { name: 'ForkMaster_Kai', level: 16, tier: 'SILVER I', wins: 67, streak: 2 },
  { name: 'CastleCrusher', level: 14, tier: 'SILVER II', wins: 52, streak: 1 },
];

export function LeaderboardsPage({
  profile,
  progression,
  name,
}: {
  profile: ArcadeProfile;
  progression: ProgressionState;
  name: string;
}) {
  const rows = [
    ...BASE_STANDINGS.map((r) => ({ ...r, isYou: false })),
    {
      name: name.trim() || 'Sam',
      level: profile.level,
      tier: profile.rankShort,
      wins: progression.totalWins,
      streak: profile.winStreak,
      isYou: true,
    },
  ]
    .sort((a, b) => b.wins - a.wins)
    .map((r, i) => ({ ...r, rank: i + 1 }));

  const yourRow = rows.find((r) => r.isYou)!;

  return (
    <main className="subpage" aria-label="Season Leaderboards">
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>Season Leaderboards</h1>
            <p>Gold League standings · climb ranks by winning Bot, Friend, and Best-of-3 matches.</p>
          </div>
          <span className="rank-pill">
            <GoldRankCrest />
            Rank #{yourRow.rank} · {profile.rankTitle}
          </span>
        </header>

        <div className="dash-card leaderboard-card">
          <div className="dash-card-head">
            <h2>
              <Trophy /> Gold League Standings
            </h2>
            <small>Local Season</small>
          </div>
          <div className="leaderboard-rows">
            {rows.map((row) => (
              <div key={row.name + row.rank} className={'standing' + (row.isYou ? ' mine' : '')}>
                <strong>#{row.rank}</strong>
                <div>
                  <h3>
                    {row.name} {row.isYou && <span className="you-tag">YOU</span>}
                  </h3>
                  <small>
                    {row.tier} · Lv. {row.level}
                  </small>
                </div>
                <div className="standing-right">
                  <b>{row.wins} wins</b>
                  <small>
                    <WinStreakFlameIcon /> {row.streak} streak
                  </small>
                </div>
              </div>
            ))}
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
