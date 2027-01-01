import type { MoveRecord, PromotionPiece, Square } from '@arcade-chess/shared';
import {
  classifyMoveFromEvals,
  evaluateTerminalPosition,
  parseUciInfoLine,
  type MoveQuality,
  type PositionEval,
  type PvLine,
} from './moveQuality';
import type { PositionEval as ReviewPositionEval } from './pgn';

export interface UciTransport {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;
  onError?(listener: (error: unknown) => void): void;
  terminate(): void;
}

export interface StockfishOptions {
  depth?: number;
  movetimeMs?: number;
  multiPv?: number;
  hashMb?: number;
  maxCacheEntries?: number;
}

const DEFAULT_OPTIONS: Required<StockfishOptions> = {
  depth: 14,
  movetimeMs: 450,
  multiPv: 2,
  hashMb: 16,
  maxCacheEntries: 256,
};

export function createBrowserStockfishTransport(
  url = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`,
): UciTransport {
  const worker = new Worker(url);
  let lineListener: ((line: string) => void) | null = null;
  let errorListener: ((err: unknown) => void) | null = null;

  worker.onmessage = (ev: MessageEvent) => {
    const raw = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed && lineListener) lineListener(trimmed);
    }
  };
  worker.onerror = (err) => {
    errorListener?.(err);
  };

  return {
    send(command: string) {
      worker.postMessage(command);
    },
    onLine(listener) {
      lineListener = listener;
    },
    onError(listener) {
      errorListener = listener;
    },
    terminate() {
      lineListener = null;
      errorListener = null;
      worker.terminate();
    },
  };
}

interface PendingSearch {
  fen: string;
  cacheKey: string;
  linesByPv: Map<number, PvLine>;
  resolve: (result: PositionEval) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Serialized UCI Stockfish client with FEN caching for fast, accurate move grading.
 * Reuses each move's `fenAfter` evaluation as the next move's `fenBefore`,
 * so live play only requires one Stockfish search per ply.
 */
export class StockfishClient {
  private readonly transport: UciTransport;
  private readonly opts: Required<StockfishOptions>;
  private readonly cache = new Map<string, PositionEval>();
  private readonly readyPromise: Promise<void>;
  private initTimer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private activeSearch: PendingSearch | null = null;
  private terminated = false;

  constructor(transport: UciTransport, options: StockfishOptions = {}) {
    this.transport = transport;
    this.opts = { ...DEFAULT_OPTIONS, ...options };

    let resolveReady!: () => void;
    let rejectReady!: (err: Error) => void;
    this.readyPromise = new Promise<void>((res, rej) => {
      resolveReady = res;
      rejectReady = rej;
    });
    // Prevent unhandled rejection noise if terminated before initialization finishes.
    this.readyPromise.catch(() => {});

    let uciAcked = false;
    let readyAcked = false;

    this.initTimer = setTimeout(() => {
      this.initTimer = null;
      if (!readyAcked && !this.terminated) {
        this.terminated = true;
        try {
          this.transport.terminate();
        } catch {
          // Ignore worker cleanup errors
        }
        rejectReady(new Error('Stockfish UCI initialization timed out'));
      }
    }, 15000);

    this.transport.onError?.((err) => {
      if (this.initTimer) {
        clearTimeout(this.initTimer);
        this.initTimer = null;
      }
      const error = err instanceof Error ? err : new Error(String(err));
      if (!readyAcked) {
        this.terminated = true;
        rejectReady(error);
      }
      if (this.activeSearch) {
        clearTimeout(this.activeSearch.timer);
        this.activeSearch.reject(error);
        this.activeSearch = null;
      }
    });

    this.transport.onLine((line) => {
      if (this.terminated) return;

      if (!uciAcked && line === 'uciok') {
        uciAcked = true;
        // Defer out of the listener callback so synchronous Emscripten stdout buffers aren't re-entered.
        setTimeout(() => {
          if (this.terminated) return;
          this.transport.send(`setoption name MultiPV value ${this.opts.multiPv}`);
          this.transport.send(`setoption name Hash value ${this.opts.hashMb}`);
          this.transport.send('isready');
        }, 0);
        return;
      }

      if (!readyAcked && (line === 'readyok' || line.endsWith('readyok'))) {
        readyAcked = true;
        if (this.initTimer) {
          clearTimeout(this.initTimer);
          this.initTimer = null;
        }
        resolveReady();
        return;
      }

      const search = this.activeSearch;
      if (!search) return;

      if (line.startsWith('info ')) {
        const parsed = parseUciInfoLine(line);
        if (parsed) {
          const prev = search.linesByPv.get(parsed.multipv);
          if (!prev || parsed.depth >= prev.depth) {
            search.linesByPv.set(parsed.multipv, parsed);
          }
        }
        return;
      }

      if (line.startsWith('bestmove ')) {
        clearTimeout(search.timer);
        this.activeSearch = null;

        const lines = [...search.linesByPv.values()].sort((a, b) => a.multipv - b.multipv);
        const bestMoveToken = line.split(/\s+/)[1] ?? '';
        if (lines.length === 0 && bestMoveToken && bestMoveToken !== '(none)') {
          lines.push({
            multipv: 1,
            depth: 1,
            score: { type: 'cp', value: 0 },
            bestMove: bestMoveToken,
            pv: [bestMoveToken],
          });
        }

        const result: PositionEval = {
          fen: search.fen,
          depth: lines[0]?.depth ?? 0,
          lines,
        };
        this.putCache(search.cacheKey, result);
        search.resolve(result);
      }
    });

    this.transport.send('uci');
  }

  private putCache(fen: string, value: PositionEval): void {
    if (this.cache.size >= this.opts.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    this.cache.set(fen, value);
  }

  evaluatePosition(fen: string, depth = this.opts.depth): Promise<PositionEval> {
    if (this.terminated) {
      return Promise.reject(new Error('StockfishClient has been terminated'));
    }

    const terminal = evaluateTerminalPosition(fen);
    if (terminal) return Promise.resolve(terminal);

    const cacheKey = depth + ':' + fen;
    const cached = this.cache.get(cacheKey);
    if (cached) return Promise.resolve(cached);

    return new Promise<PositionEval>((resolve, reject) => {
      const run = async () => {
        try {
          if (this.terminated) {
            reject(new Error('StockfishClient has been terminated'));
            return;
          }
          const hit = this.cache.get(cacheKey);
          if (hit) {
            resolve(hit);
            return;
          }
          await this.readyPromise;
          if (this.terminated) {
            reject(new Error('StockfishClient has been terminated'));
            return;
          }

          await new Promise<void>((done) => {
            const softMs = Math.max(this.opts.movetimeMs * 4, 3000);
            const timer = setTimeout(() => {
              if (this.activeSearch?.fen === fen) {
                this.transport.send('stop');
                setTimeout(() => {
                  if (this.activeSearch?.fen === fen) {
                    const stale = this.activeSearch;
                    this.activeSearch = null;
                    stale.reject(new Error('Stockfish search timed out'));
                  }
                }, 1000);
              }
            }, softMs);

            this.activeSearch = {
              fen,
              cacheKey,
              linesByPv: new Map(),
              resolve: (res) => {
                resolve(res);
                done();
              },
              reject: (err) => {
                reject(err);
                done();
              },
              timer,
            };

            this.transport.send(`position fen ${fen}`);
            this.transport.send(`go depth ${depth} movetime ${this.opts.movetimeMs}`);
          });
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      };

      this.queue = this.queue.then(run, run);
    });
  }

  async gradeMove(fenBefore: string, move: MoveRecord): Promise<MoveQuality> {
    const beforeEval = await this.evaluatePosition(fenBefore);
    const afterEval = await this.evaluatePosition(move.fenAfter);
    return classifyMoveFromEvals(fenBefore, move, beforeEval, afterEval);
  }

  clearCache(): void {
    this.cache.clear();
  }

  terminate(): void {
    if (this.terminated) return;
    this.terminated = true;
    if (this.initTimer) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
    if (this.activeSearch) {
      clearTimeout(this.activeSearch.timer);
      this.activeSearch.reject(new Error('StockfishClient terminated'));
      this.activeSearch = null;
    }
    this.transport.terminate();
  }
}

let sharedGradingEngine: StockfishClient | null = null;
let sharedGradingUsers = 0;
let sharedGradingIdleTimer: ReturnType<typeof setTimeout> | null = null;
let sharedGradingBroken = false;
const GRADING_IDLE_TEARDOWN_MS = 120_000;

/**
 * Acquires a shared Stockfish 19 WASM worker for live move grading so rounds
 * and rematches reuse the compiled WASM module and warm FEN cache instead of
 * spawning and destroying a fresh 1.8 MB worker every match.
 */
export function acquireGradingStockfish(): StockfishClient | null {
  if (sharedGradingBroken || typeof Worker === 'undefined') return null;
  if (sharedGradingIdleTimer) {
    clearTimeout(sharedGradingIdleTimer);
    sharedGradingIdleTimer = null;
  }
  if (!sharedGradingEngine) {
    try {
      sharedGradingEngine = new StockfishClient(createBrowserStockfishTransport());
    } catch {
      sharedGradingBroken = true;
      return null;
    }
  }
  sharedGradingUsers += 1;
  return sharedGradingEngine;
}

export function releaseGradingStockfish(): void {
  sharedGradingUsers = Math.max(0, sharedGradingUsers - 1);
  if (sharedGradingUsers === 0 && sharedGradingEngine && !sharedGradingIdleTimer) {
    sharedGradingIdleTimer = setTimeout(() => {
      sharedGradingIdleTimer = null;
      if (sharedGradingUsers === 0 && sharedGradingEngine) {
        sharedGradingEngine.terminate();
        sharedGradingEngine = null;
      }
    }, GRADING_IDLE_TEARDOWN_MS);
  }
}

let sharedReviewEngine: StockfishClient | null = null;
let sharedEngineBroken = false;

function getSharedReviewEngine(): StockfishClient | null {
  if (sharedEngineBroken || typeof Worker === 'undefined') return null;
  if (!sharedReviewEngine) {
    try {
      sharedReviewEngine = new StockfishClient(createBrowserStockfishTransport(), {
        depth: 12,
        movetimeMs: 160,
        multiPv: 1,
        hashMb: 16,
        maxCacheEntries: 512,
      });
    } catch {
      sharedEngineBroken = true;
      return null;
    }
  }
  return sharedReviewEngine;
}

/** Converts a side-to-move Stockfish PositionEval into White-perspective ReviewPositionEval. */
export function toWhitePerspectiveEval(fen: string, sf: PositionEval): ReviewPositionEval {
  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const sign = turn === 'w' ? 1 : -1;
  const top = sf.lines[0];
  if (!top) return { scoreCp: 0, mateIn: null, bestMove: null };

  const bestUci = top.bestMove;
  const bestMove =
    bestUci && bestUci.length >= 4 && bestUci !== '(none)'
      ? { from: bestUci.slice(0, 2) as Square, to: bestUci.slice(2, 4) as Square,
          ...(/^[qrbn]$/.test(bestUci[4]) ? { promotion: bestUci[4] as PromotionPiece } : {}) }
      : null;

  if (top.score.type === 'mate') {
    const signedMate = top.score.value * sign;
    const scoreCp =
      signedMate === 0 ? (turn === 'w' ? -99999 : 99999) : signedMate > 0 ? 99999 : -99999;
    return {
      scoreCp,
      mateIn: signedMate === 0 ? (turn === 'w' ? -1 : 1) : signedMate,
      bestMove,
    };
  }

  return {
    scoreCp: top.score.value * sign,
    mateIn: null,
    bestMove,
  };
}

/** Evaluates a single FEN using the shared Stockfish 19 WASM worker (returns null if unavailable). */
export async function analyzePositionStockfish(fen: string, depth?: number): Promise<ReviewPositionEval | null> {
  const engine = getSharedReviewEngine();
  if (!engine) return null;
  try {
    const res = await engine.evaluatePosition(fen, depth);
    return toWhitePerspectiveEval(fen, res);
  } catch {
    return null;
  }
}

/** Refines an array of FENs progressively with Stockfish 19 (used by Post-Game Review). */
export async function refineGameWithStockfish(
  fens: string[],
  baseline: ReviewPositionEval[],
  onUpdate: (next: ReviewPositionEval[], doneCount: number) => void,
  isCancelled: () => boolean,
): Promise<boolean> {
  const engine = getSharedReviewEngine();
  if (!engine || fens.length === 0) return false;
  const working = baseline.slice();
  let refined = 0;
  for (let i = 0; i < fens.length; i++) {
    if (isCancelled()) return false;
    try {
      const res = await engine.evaluatePosition(fens[i]);
      if (isCancelled()) return false;
      working[i] = toWhitePerspectiveEval(fens[i], res);
      refined++;
      if (refined % 3 === 0 || i === fens.length - 1) {
        onUpdate(working.slice(), refined);
      }
    } catch {
      return refined > 0;
    }
  }
  return refined > 0;
}
