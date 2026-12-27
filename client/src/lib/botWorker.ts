import type { MatchOptions } from '@arcade-chess/shared';
import { chooseBotMove, type BotMoveDecision } from './botEngine';

export interface BotWorkerRequest {
  id: number;
  fen: string;
  difficulty: MatchOptions['difficulty'];
}

export interface BotWorkerResponse {
  id: number;
  move: BotMoveDecision | null;
}

self.addEventListener('message', (event: MessageEvent<BotWorkerRequest>) => {
  const { id, fen, difficulty } = event.data;
  const move = chooseBotMove(fen, difficulty);
  const response: BotWorkerResponse = { id, move };
  self.postMessage(response);
});
