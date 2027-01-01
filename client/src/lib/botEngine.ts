import { Chess } from 'chess.js';
import {
  analyzeGamePositions,
  chooseBotMove,
  evaluatePosition,
  KING_RATINGS,
  type AnalyzedPosition,
  type BotMoveDecision,
  type MatchOptions,
  type Square,
} from '@arcade-chess/shared';
import { playerKey, type Owner } from './playerStorage';
import { analyzePositionStockfish } from './stockfishClient';

export { analyzeGamePositions, chooseBotMove, evaluatePosition };
export type { AnalyzedPosition, BotMoveDecision };

// Defeated difficulties belong to the current player.
const DEFEATED_BOTS_KEY = 'arcade-chess:defeated-bots:v1';

export function loadDefeatedBots(owner: Owner): MatchOptions['difficulty'][] {
  try {
    const raw = window.localStorage.getItem(playerKey(DEFEATED_BOTS_KEY, owner));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (x): x is MatchOptions['difficulty'] =>
            typeof x === 'string' && Object.hasOwn(KING_RATINGS, x),
        )
      : [];
  } catch {
    return [];
  }
}

export function recordDefeatedBot(
  diff: MatchOptions['difficulty'],
  owner: Owner,
): MatchOptions['difficulty'][] {
  const next = Array.from(new Set([...loadDefeatedBots(owner), diff]));
  try {
    window.localStorage.setItem(playerKey(DEFEATED_BOTS_KEY, owner), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

let botWorkerInstance: Worker | null = null;
let botWorkerBroken = false;
let botReqId = 0;
const pendingBotRequests = new Map<
  number,
  { resolve: (payload: unknown) => void }
>();

function getBotWorker(): Worker | null {
  if (botWorkerBroken || typeof Worker === 'undefined') return null;
  if (botWorkerInstance) return botWorkerInstance;
  try {
    const worker = new Worker(new URL('./botWorker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener(
      'message',
      (
        event: MessageEvent<{
          id: number;
          move?: BotMoveDecision | null;
          evals?: AnalyzedPosition[];
        }>,
      ) => {
        const entry = pendingBotRequests.get(event.data.id);
        if (entry) {
          pendingBotRequests.delete(event.data.id);
          entry.resolve(event.data.evals !== undefined ? event.data.evals : event.data.move ?? null);
        }
      },
    );
    worker.addEventListener('error', () => {
      botWorkerBroken = true;
      worker.terminate();
      botWorkerInstance = null;
      for (const [, entry] of pendingBotRequests) {
        entry.resolve(null);
      }
      pendingBotRequests.clear();
    });
    botWorkerInstance = worker;
    return worker;
  } catch {
    botWorkerBroken = true;
    return null;
  }
}

/**
 * Computes the bot's move off the main UI thread via a dedicated Web Worker,
 * keeping the board responsive during deeper searches.
 * Falls back transparently to synchronous `chooseBotMove` if Workers are unavailable.
 */
export async function chooseBotMoveAsync(
  fen: string,
  difficulty: MatchOptions['difficulty'] = 'Medium',
  recentFens: readonly string[] = [],
): Promise<BotMoveDecision | null> {
  // Share the Stockfish engine but give Master (1800) a shallower search than Grandmaster (2200).
  if (difficulty === 'Master' || difficulty === 'Grandmaster') {
    const sf = await analyzePositionStockfish(fen, difficulty === 'Master' ? 8 : undefined);
    if (sf?.bestMove) {
      const sim = new Chess(fen);
      const legal = sim
        .moves({ square: sf.bestMove.from, verbose: true })
        .find((m) => m.to === sf.bestMove!.to);
      if (legal) {
        return {
          from: legal.from as Square,
          to: legal.to as Square,
          promotion: legal.promotion ? 'q' : undefined,
        };
      }
    }
  }
  const worker = getBotWorker();
  if (!worker) {
    return chooseBotMove(fen, difficulty, recentFens);
  }
  const id = ++botReqId;
  return new Promise<BotMoveDecision | null>((resolve) => {
    pendingBotRequests.set(id, { resolve: (val) => resolve(val as BotMoveDecision | null) });
    worker.postMessage({ type: 'move', id, fen, difficulty, recentFens });
  });
}

/**
 * Evaluates every ply of a finished game off the main thread for Post-Game Review.
 */
export function analyzeGameAsync(fens: string[]): Promise<AnalyzedPosition[]> {
  const worker = getBotWorker();
  if (!worker) {
    return Promise.resolve(analyzeGamePositions(fens));
  }
  const id = ++botReqId;
  return new Promise((resolve) => {
    pendingBotRequests.set(id, {
      resolve: (val) =>
        resolve(Array.isArray(val) ? (val as AnalyzedPosition[]) : analyzeGamePositions(fens)),
    });
    worker.postMessage({ type: 'analyze', id, fens });
  });
}
