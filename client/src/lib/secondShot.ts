import { Chess } from 'chess.js';
import type { MoveRecord, PieceColor } from '@arcade-chess/shared';

type Turn = Pick<MoveRecord, 'from' | 'to' | 'promotion'>;
export interface ShotHistory {
  moves: readonly Turn[];
  player: PieceColor;
  startFen?: string;
}
export interface SecondShot {
  readonly fen: string;
  readonly moveNumber: number;
  readonly original: string;
  readonly originalUci: string;
  readonly finish: Turn;
}

export function findSecondShot({ moves, player, startFen }: ShotHistory): SecondShot | null {
  const game = new Chess(startFen);
  const turns = moves.map(move => {
    const number = game.moveNumber();
    const played = game.move(move);
    return { number, played };
  });
  for (let i = turns.length - 1; i >= 0; i--) {
    const { number, played } = turns[i];
    if (played.color !== player || played.san.endsWith('#')) continue;
    const position = new Chess(played.before);
    for (const candidate of position.moves({ verbose: true })) {
      if (!candidate.san.endsWith('#')) continue;
      position.move(candidate);
      if (position.isCheckmate()) {
        const { from, to, promotion } = candidate;
        return { fen: played.before, moveNumber: number, original: played.san, originalUci: played.lan,
          finish: { from, to, promotion: promotion as Turn['promotion'] } };
      }
      position.undo();
    }
  }
  return null;
}

export function scanSecondShot(input: ShotHistory, accept: (shot: SecondShot | null) => void) {
  let worker: Worker | undefined;
  const cancel = () => {
    worker?.terminate();
    worker = undefined;
  };
  try {
    worker = new Worker(new URL('./secondShot.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (!worker) return;
      cancel();
      accept(data);
    };
    worker.onerror = event => { event.preventDefault(); cancel(); };
    worker.onmessageerror = cancel;
    worker.postMessage(input);
  } catch {
    cancel();
  }
  return cancel;
}
