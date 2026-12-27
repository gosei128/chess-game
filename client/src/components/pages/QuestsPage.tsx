import { Check, Gift, Swords } from 'lucide-react';
import { QUEST_DEFS, type ProgressionState, type QuestId } from '../../lib/progression';
import { BlueGemIcon, GoldCoinIcon } from '../hud/ArcadeIcons';

interface QuestsPageProps {
  progression: ProgressionState;
  onClaimQuest: (id: QuestId) => void;
  onPlay: () => void;
}

export function QuestsPage({ progression, onClaimQuest, onPlay }: QuestsPageProps) {
  const claimableCount = QUEST_DEFS.filter(
    (q) =>
      (progression.questProgress[q.id] ?? 0) >= q.target &&
      !progression.claimedQuests.includes(q.id),
  ).length;

  return (
    <main className="subpage" aria-label="Daily Quests">
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>Daily Quests</h1>
            <p>
              Complete objectives across matches and puzzles to earn bonus XP, coins, and gems.
            </p>
          </div>
          <button type="button" className="primary" onClick={onPlay}>
            <Swords />
            {claimableCount > 0 ? `${claimableCount} Ready to Claim` : 'Play a Match'}
          </button>
        </header>

        <div className="quests-list">
          {QUEST_DEFS.map((q) => {
            const current = Math.min(q.target, progression.questProgress[q.id] ?? 0);
            const completed = current >= q.target;
            const claimed = progression.claimedQuests.includes(q.id);
            const pct = Math.round((current / q.target) * 100);

            return (
              <article
                key={q.id}
                className={
                  'dash-card quest-card-full' +
                  (claimed ? ' claimed' : completed ? ' ready' : '')
                }
              >
                <div className="quest-card-main">
                  <div className="dash-card-head">
                    <h2>{q.title}</h2>
                    <span className="quest-progress-text">
                      {current} / {q.target}
                    </span>
                  </div>
                  <p>{q.desc}</p>
                  <progress value={pct} max={100} aria-label={`${q.title} progress`} />
                  <div className="quest-rewards-row">
                    <span className="quest-reward-chip">+{q.xp} XP</span>
                    <span className="quest-reward-chip">
                      <GoldCoinIcon />+{q.coins}
                    </span>
                    {q.gems && (
                      <span className="quest-reward-chip">
                        <BlueGemIcon />+{q.gems}
                      </span>
                    )}
                  </div>
                </div>

                <div className="quest-card-action">
                  {claimed ? (
                    <span className="dash-ready-pill">
                      <Check /> Claimed
                    </span>
                  ) : completed ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => onClaimQuest(q.id)}
                    >
                      <Gift />
                      Claim Reward
                    </button>
                  ) : (
                    <button type="button" className="soft" onClick={onPlay}>
                      Go Play
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
}
