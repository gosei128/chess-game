import type { MatchOptions } from '@arcade-chess/shared';
import {
  analyzeGamePositions,
  chooseBotMove,
  type BotMoveDecision,
} from './botEngine';

export type BotWorkerRequest =
  | {
      type?: 'move';
      id: number;
      fen: string;
      difficulty: MatchOptions['difficulty'];
    }
  | {
      type: 'analyze';
      id: number;
      fens: string[];
    };

export type BotWorkerResponse =
  | {
      id: number;
      move: BotMoveDecision | null;
    }
  | {
      id: number;
      evals: Array<{ scoreCp: number; mateIn: number | null }>;
    };

self.addEventListener('message', (event: MessageEvent<BotWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'analyze') {
    const evals = analyzeGamePositions(msg.fens);
    self.postMessage({ id: msg.id, evals } satisfies BotWorkerResponse);
    return;
  }
  const move = chooseBotMove(msg.fen, msg.difficulty);
  self.postMessage({ id: msg.id, move } satisfies BotWorkerResponse);
});
