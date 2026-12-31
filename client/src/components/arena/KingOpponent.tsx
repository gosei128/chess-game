import { memo, useEffect, useRef, useState } from 'react';
import type { BotDifficulty, GameResult, MoveRecord, PieceColor } from '@arcade-chess/shared';
import { frames, kingCue, performances, type KingCue } from '../../lib/kingReactions';
import { KingPerformance, useKingSpeech } from './KingPerformance';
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

export const KingOpponent = memo(function KingOpponent({ moves, player, difficulty, result, reduced, muted, paused }: Props) {
  const [beat, setBeat] = useState<(KingCue & { id: number }) | null>(null);
  const speech = useKingSpeech();
  const [intro, setIntro] = useState(!moves.length);
  const ply = moves.length;
  const last = moves.at(-1);
  const thinking = !result && (last ? last.color === player : player === 'b');
  const previousPly = useRef(ply);
  const cue = kingCue(moves, player, result);
  const enabled = !paused && !muted;
  const clip = cue?.clip;
  const line = cue?.line;

  useEffect(() => {
    if (!intro || paused) return;
    if (ply || result) { setIntro(false); return; }
    const timer = window.setTimeout(() => setIntro(false), 2100);
    return () => window.clearTimeout(timer);
  }, [intro, paused, ply, result]);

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
  const message = speech && enabled ? performances[speech.name][0] :
    enabled && beat?.line && (beat.clip !== 'thinking' || thinking) ? beat.line : status;
  const art = enabled && !reduced && beat ? beat.clip : 'portrait';
  const greeting = intro && enabled && !reduced;
  return (
    <div className="king-opponent" data-reaction={speech?.name ?? (greeting ? 'intro' : art)}>
      {speech && enabled && !reduced ? <KingPerformance speech={speech} /> :
        <img key={greeting ? 'intro' : art + beat?.id}
          src={greeting ? '/king/speech/intro.webp' : `/king/${art}.webp`} alt="" draggable={false} />}
      <div className="king-speech">
        <strong>King Simon <span>· {difficulty}</span></strong>
        <span aria-live="polite">{message}</span>
      </div>
    </div>
  );
});
