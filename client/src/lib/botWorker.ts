import type { MatchOptions } from '@arcade-chess/shared';
import {
  analyzeGamePositions,
  chooseBotMove,
  type AnalyzedPosition,
  type BotMoveDecision,
} from './botEngine';

export type BotWorkerRequest =
  | {
      type?: 'move';
      id: number;
      fen: string;
      difficulty: MatchOptions['difficulty'];
      recentFens?: readonly string[];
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
      evals: AnalyzedPosition[];
    };

self.addEventListener('message', (event: MessageEvent<BotWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'analyze') {
    const evals = analyzeGamePositions(msg.fens);
    self.postMessage({ id: msg.id, evals } satisfies BotWorkerResponse);
    return;
  }
  const move = chooseBotMove(msg.fen, msg.difficulty, msg.recentFens);
  self.postMessage({ id: msg.id, move } satisfies BotWorkerResponse);
});
