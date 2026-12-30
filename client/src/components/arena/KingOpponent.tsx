import { useEffect, useRef, useState } from 'react';
import type { BotDifficulty, GameResult, MoveRecord, PieceColor } from '@arcade-chess/shared';
import { frames, kingCue, type KingCue } from '../../lib/kingReactions';
import '../../styles/king.css';

interface Props {
  moves: readonly MoveRecord[];
  player: PieceColor;
  difficulty: BotDifficulty;
  result: GameResult | null;
  reduced: boolean;
  muted: boolean;
  paused: boolean;
}

export function KingOpponent({ moves, player, difficulty, result, reduced, muted, paused }: Props) {
  const [beat, setBeat] = useState<(KingCue & { id: number }) | null>(null);
  const ply = moves.length;
  const last = moves.at(-1);
  const thinking = !result && (last ? last.color === player : player === 'b');
  const previousPly = useRef(ply);
  const cue = kingCue(moves, player, result);
  const enabled = !paused && !muted;
  const clip = cue?.clip;
  const line = cue?.line;

  useEffect(() => {
    const undo = ply < previousPly.current;
    previousPly.current = ply;
    if (!enabled || undo) {
      setBeat(null);
    } else if (clip && line) {
      setBeat({ clip, line, id: ply });
    }
  }, [clip, line, ply, enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (beat) {
      const end = window.setTimeout(() => setBeat(null), frames[beat.clip] * 1000 / 60);
      return () => window.clearTimeout(end);
    }
    if (result || reduced) return;
    const blink = window.setTimeout(() => setBeat({ clip: 'idle', line: '', id: -1 }), 4000);
    return () => window.clearTimeout(blink);
  }, [beat, enabled, result, reduced]);

  const status = result ? 'Good game!' : thinking ? 'Thinking…' : 'Your move.';
  const message = enabled && beat?.line && (beat.clip !== 'thinking' || thinking) ? beat.line : status;
  const art = enabled && !reduced && beat ? beat.clip : 'portrait';
  return (
    <div className="king-opponent" data-reaction={art}>
      <img key={art + beat?.id} src={`/king/${art}.webp`} alt="" draggable={false} />
      <div className="king-speech">
        <strong>King <span>· {difficulty}</span></strong>
        <span aria-live="polite">{message}</span>
      </div>
    </div>
  );
}
