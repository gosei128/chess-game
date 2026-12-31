import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { WinStreakFlameIcon } from '../hud/ArcadeIcons';
import { Swords } from 'lucide-react';
import type { PieceColor } from '@arcade-chess/shared';
import { soundEngine } from '../../lib/sfx';

export interface MatchEntranceProps {
  playerName: string;
  playerChampion: number;
  playerColor: PieceColor;
  playerRating?: number;
  playerStreak?: number;
  playerSubtitle?: ReactNode;
  rivalName: string;
  rivalChampion: number | 'king';
  rivalColor: PieceColor;
  rivalRating?: number;
  rivalSubtitle?: ReactNode;
  formatLabel: string;
  stakesLabel?: string;
  roundLabel: string;
  soundEnabled: boolean;
  onFinish: () => void;
}

const HOLD_MS = 1650;
const EXIT_MS = 380;

export function MatchEntrance({
  playerName,
  playerChampion,
  playerColor,
  playerRating,
  playerStreak = 0,
  playerSubtitle,
  rivalName,
  rivalChampion,
  rivalColor,
  rivalRating,
  rivalSubtitle,
  formatLabel,
  stakesLabel,
  roundLabel,
  soundEnabled,
  onFinish,
}: MatchEntranceProps) {
  const [exiting, setExiting] = useState(false);
  const doneRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);

  const finishNow = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    if (finishTimerRef.current) window.clearTimeout(finishTimerRef.current);
    onFinish();
  }, [onFinish]);

  const triggerExit = useCallback(() => {
    if (doneRef.current) return;
    setExiting(true);
    if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    finishTimerRef.current = window.setTimeout(finishNow, EXIT_MS);
  }, [finishNow]);

  useEffect(() => {
    const clashSoundTimer = window.setTimeout(() => {
      soundEngine.playMatchClash(soundEnabled);
    }, 180);

    exitTimerRef.current = window.setTimeout(triggerExit, HOLD_MS);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        finishNow();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.clearTimeout(clashSoundTimer);
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
      if (finishTimerRef.current) window.clearTimeout(finishTimerRef.current);
      window.removeEventListener('keydown', onKey);
    };
  }, [finishNow, soundEnabled, triggerExit]);

  return (
    <div
      className={'clash-entrance' + (exiting ? ' exiting' : '')}
      role="status"
      aria-label={`${playerName} versus ${rivalName}, ${roundLabel}`}
      onClick={finishNow}
    >
      <div className="clash-stage">
        <span className="clash-round-pill">{roundLabel}</span>

        {/* Top-Left Crimson Slash Plate: Opponent */}
        <div className="clash-plate rival">
          <div className="clash-emblem">
            <img src={rivalChampion === 'king' ? '/king/icon.webp' : `/assets/emote-${rivalChampion}.webp`} alt="" draggable={false} decoding="async" />
          </div>
          <div className="clash-copy">
            <h2>{rivalName}</h2>
            <div className="clash-meta-row">
              {rivalRating !== undefined && (
                <span className="clash-elo">{rivalRating} Elo</span>
              )}
              <span className="clash-side">
                <i className={'disc ' + rivalColor} />
                {rivalColor === 'w' ? 'White' : 'Black'}
              </span>
              {rivalSubtitle && <span className="clash-sub">{rivalSubtitle}</span>}
            </div>
          </div>
        </div>

        {/* Center Impact: Cloud Poof Ring + Flying Sparks + Golden VS Bolt */}
        <div className="clash-center" aria-hidden="true">
          <span className="clash-puff-ring" />
          <span className="clash-spark s1" />
          <span className="clash-spark s2" />
          <span className="clash-spark s3" />
          <span className="clash-spark s4" />
          <div className="clash-vs-bolt">
            <Swords />
            <span>VS</span>
          </div>
        </div>

        {/* Bottom-Right Sapphire Slash Plate: Player */}
        <div className="clash-plate player">
          <div className="clash-emblem">
            <img src={`/assets/emote-${playerChampion}.webp`} alt="" draggable={false} decoding="async" />
          </div>
          <div className="clash-copy">
            <h2>{playerName}</h2>
            <div className="clash-meta-row">
              {playerStreak > 0 && (
                <span className="clash-streak">
                  <WinStreakFlameIcon celebrate /> {playerStreak} Streak
                </span>
              )}
              {playerSubtitle && !playerStreak && (
                <span className="clash-sub">{playerSubtitle}</span>
              )}
              <span className="clash-side">
                <i className={'disc ' + playerColor} />
                {playerColor === 'w' ? 'White' : 'Black'}
              </span>
              {playerRating !== undefined && (
                <span className="clash-elo">{playerRating} Elo</span>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Format & Stakes Strip */}
        <div className="clash-stakes-pill">
          <span>{formatLabel}</span>
          {stakesLabel && <b>{stakesLabel}</b>}
        </div>
      </div>

      <span className="clash-skip-hint">Click anywhere or press Space to skip</span>
    </div>
  );
}
