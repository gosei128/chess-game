import { useSecondShot } from '../../hooks/useSecondShot';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { InlineRank } from '../hud/RankBadge';
import {
  findKingSquare,
  getPieceAssetPath,
  getRoundSeconds,
  getSeatColor,
  KING_RATINGS,
  MIN_RATED_PLIES,
  type RewardReceipt,
  previewElo,
  QUICK_CALLOUTS,
  type FxEvent,
  type PieceColor,
  type PieceType,
  type PromotionPiece,
  type Square,
  type UserPreferences,
} from '@arcade-chess/shared';
import { useChessGame, type BoardPieceCell, type LastMoveInfo, type LegalTargetInfo } from '../../hooks/useChessGame';
import { MatchClockStore } from '../../hooks/useMatchClock';
import { useMoveGrades } from '../../hooks/useMoveGrades';
import { ARCADE_EMOTES, type ArcadeProfile, type EmoteDef } from '../../lib/arcadeState';
import { analyzeGameAsync, chooseBotMoveAsync } from '../../lib/botEngine';
import { KingOpponent } from './KingOpponent';
import { createKingCommentary, kingCue, performances } from '../../lib/kingReactions';
import { loadKingSheet } from '../../lib/kingSpeech';
import { refineGameWithStockfish } from '../../lib/stockfishClient';
import {
  buildPgn,
  computeReviewStats,
  findNextKeyMoment,
  formatEvalLabel,
  type PositionEval,
} from '../../lib/pgn';
import { detectOpening } from '../../lib/openings';
import { describeMoveNotation, getOpeningById } from '../../lib/openingLessons';
import { saveArchivedMatch } from '../../lib/matchArchive';
import { nextBotMove, type BotTurn } from '../../lib/accountClient';
import { fxBus } from '../../lib/fxBus';
import { soundEngine } from '../../lib/sfx';
import { ChessBoard, type BoardPopupFx, type CheckmateFxState } from '../board/ChessBoard';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { MatchEntrance } from './MatchEntrance';
import { ArcadeRightRail } from '../hud/ArcadeRightRail';
import { BestOfThreeBanner } from '../hud/BestOfThreeBanner';
import { seriesReward } from './seriesReward';
import { usePromotionPlayback } from '../../hooks/usePromotionPlayback';
import { useDrawOffer } from './useDrawOffer';
import { rankPromotion } from '../../lib/rankPromotion';
import type { AuthModalMode } from '../hud/AuthModal';
import { Dialog } from '../hud/NavOverlays';
import { PlayerCard } from '../hud/PlayerCard';

const KingStomp = lazy(() =>
  import('../hud/KingStomp').then((m) => ({ default: m.KingStomp })),
);
const GameOverModal = lazy(() =>
  import('../hud/GameOverModal').then((m) => ({ default: m.GameOverModal })),
);
const RoyalForge = lazy(() =>
  import('../hud/RoyalForge').then((m) => ({ default: m.RoyalForge })),
);
const RoyalAccord = lazy(() =>
  import('../hud/RoyalAccord').then((m) => ({ default: m.RoyalAccord })),
);
const ReviewReplayDialog = lazy(() =>
  import('./ReviewReplayDialog').then((m) => ({ default: m.ReviewReplayDialog })),
);

import type { AccountProfile, MatchOptions, Seat } from '@arcade-chess/shared';
import type { FriendRoom } from '../../hooks/useFriendRoom';
import { MoveHistory } from '../hud/MoveHistory';
import {
  BarChart3,
  BookOpen,
  Check,
  Copy,
  Eye,
  FastForward,
  Flag,
  FlaskConical,
  Handshake,
  HelpCircle,
  RotateCw,
  Smile,
  Swords,
  Undo2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';

interface SoloArenaProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  profile: ArcadeProfile;
  account?: AccountProfile | null;
  equippedOpeningId?: string | null;
  options: MatchOptions;
  friend: FriendRoom;
  round: number;
  wins: [number, number];
  muted: boolean;
  toggleMute: () => void;
  paused: boolean;
  onPlaying: (playing: boolean) => void;
  onAward: (won: boolean, turn?: BotTurn) => Promise<RewardReceipt | null>;
  onContinue: (score: [number, number], complete: boolean) => void;
  onHome: () => void;
  onOpenAuth?: (mode: AuthModalMode) => void;
  onViewPlayer?: (idOrUsername: string) => void;
  onTrapSprung?: (trapId: string) => void;
}

const EMOTE_COOLDOWN_MS = 2500;
const EMPTY_LEGAL_TARGETS = new Map<Square, LegalTargetInfo>();
const EMPTY_COLORS: PieceColor[] = [];
const BOTH_COLORS: PieceColor[] = ['w', 'b'];
const WHITE_ONLY: PieceColor[] = ['w'];
const BLACK_ONLY: PieceColor[] = ['b'];
type Panel = 'Draw' | 'Resign' | 'Moves' | 'Emotes' | 'Game' | 'Result' | 'Help' | null;
export function SoloArena({
  preferences,
  onUpdatePreferences,
  profile,
  account = null,
  equippedOpeningId = null,
  options,
  friend,
  round,
  wins,
  muted: emotesMuted,
  toggleMute,
  paused,
  onPlaying,
  onAward,
  onContinue,
  onHome,
  onOpenAuth,
  onViewPlayer,
  onTrapSprung,
}: SoloArenaProps) {
  const { room, seat, spectator, offline, pingMs, quality, clockOffsetMs } = friend;
  const shared = options.mode === 'solo';
  const vsKing = !room && options.mode === 'bot';
  const roundSecs = getRoundSeconds(options, round);
  // Strict Fair-Play Guard: Equipped opening traps are ONLY active in unrated Normal play!
  const equippedTrap = !room?.rated ? getOpeningById(equippedOpeningId) : null;
  const seat0Round1Color: PieceColor =
    options.playerColor ??
    (equippedTrap && !room && options.mode === 'bot' && !options.series ? equippedTrap.side : 'w');
  const player: PieceColor = getSeatColor(round, room ? seat : 0, seat0Round1Color);
  const rival: PieceColor = player === 'w' ? 'b' : 'w';
  const trapCelebratedRef = useRef(false);
  const other: Seat = seat ? 0 : 1;
  const name = room?.names[seat] || preferences.nickname.trim() || 'Sam';
  const opponent = room?.names[other] || (shared ? 'Player 2' : vsKing ? 'King Simon' : 'Opponent');
  const [privatePractice, setPrivatePractice] = useState(!account);
  const rivalName = vsKing && privatePractice ? 'King Simon · Practice' : opponent === name ? opponent + ' (rival)' : opponent;
  const {
    state,
    selectSquare,
    attemptMove,
    commitMove,
    confirmPromotion,
    cancelPromotion,
    clearSelection,
    resign,
    agreeDraw,
    flagTimeout,
    undoMoves,
  } = useChessGame(room ? (move) => friend.send('move', move) : undefined);
  const [panel, setPanel] = useState<Panel>(null);
  const [manual, setManual] = useState(player);
  const [premove, setPremove] = useState<{ from: Square; to: Square } | null>(null);
  const [showEntrance, setShowEntrance] = useState(
    () =>
      !spectator &&
      !preferences.reducedFx &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [reviewMode, setReviewMode] = useState(false);
  const [reviewEvals, setReviewEvals] = useState<PositionEval[]>([]);
  const [analyzingReview, setAnalyzingReview] = useState(false);
  const [copiedTag, setCopiedTag] = useState<'pgn' | 'fen' | ''>('');
  const [checkmateFx, setCheckmateFx] = useState<CheckmateFxState | null>(null);
  const arenaRef = useRef<HTMLElement>(null);
  const [rewardPhase, setRewardPhase] = useState<'pending' | 'flying' | 'landed' | 'done'>('pending');
  const orientation = shared && preferences.autoFlipSolo ? state.turn : manual;
  const [botReceipt, setBotReceipt] = useState<RewardReceipt | null>();
  const receipt = spectator ? null : room ? room.rewards?.[seat] : botReceipt;
  const botId = useRef<string | undefined>(undefined);
  const botRequest = useRef<{ fen: string; request: ReturnType<typeof nextBotMove> } | null>(null);
  const lastPly = state.moves.at(-1);
  const botTurn = useMemo<BotTurn>(() => ({
    player,
    difficulty: options.difficulty,
    openingId: equippedTrap?.id,
    ply: state.moves.length,
    move: lastPly?.color === player
      ? lastPly.from + lastPly.to + (lastPly.promotion ?? '') : undefined,
  }), [player, options.difficulty, equippedTrap?.id, state.moves.length, lastPly]);
  const clockStoreRef = useRef<MatchClockStore | null>(null);
  if (!clockStoreRef.current) {
    clockStoreRef.current = new MatchClockStore(roundSecs * 1000, roundSecs * 1000);
  }
  const clockStore = clockStoreRef.current;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const ended = useRef(false);
  const checkmateTimerRef = useRef<number | null>(null);
  const kingReactionUntil = useRef(0);
  const lastLowTimeSecRef = useRef<number | null>(null);
  const reducedFxRef = useRef(preferences.reducedFx);
  reducedFxRef.current = preferences.reducedFx;
  const waiting = !!room && (offline || room.away !== null);
  const forfeitAt = !offline && !spectator && room?.away === other ? room.forfeitAt : undefined;
  const recoveryUntil = !offline && room?.recoveryUntil;
  const reconnectDeadline = recoveryUntil || forfeitAt;
  const [secondsLeft, setSecondsLeft] = useState(0);
  useEffect(() => {
    if (!reconnectDeadline) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((reconnectDeadline - Date.now() - clockOffsetMs) / 1000)));
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [reconnectDeadline, clockOffsetMs]);
  const reconnectMessage = recoveryUntil
    ? `Server restarted. Waiting for your opponent · ${secondsLeft}s left. No forfeit if time runs out.`
    : forfeitAt
    ? `Opponent offline · Forfeit in ${secondsLeft}s`
    : 'Reconnecting…';
  const result = room
    ? state.moves.length === room.moves.length
      ? room.result
      : null
    : state.result;
  const challenge = useSecondShot(vsKing && !options.series && !!result && !spectator, state.moves, player, paused);
  const rematch = () => {
    challenge.rematch();
    onContinue(score, complete);
  };
  const score: [number, number] = room
    ? [room.wins[seat], room.wins[other]]
    : [wins[0] + Number(result?.winner === player), wins[1] + Number(result?.winner === rival)];
  const complete = !options.series || score.includes(2);
  const [commentary] = useState(createKingCommentary);
  const kingAudible = vsKing && preferences.soundEnabled && preferences.volume !== 0 && !emotesMuted &&
    !paused && !reviewMode && reviewPly === null;
  useEffect(() => {
    if (!kingAudible) return;
    void loadKingSheet(player === 'w' ? 'start' : 'open');
    soundEngine.preloadKing();
    return () => soundEngine.stopKing();
  }, [kingAudible, player]);

  // Track the ply even while muted so returning from review cannot replay a line.
  // The result effect handles the final line, even when play ends without a move.
  const kingPly = state.moves.length;
  const voice = vsKing && !result
    ? kingPly ? kingCue(state.moves, player, null)?.voice : player === 'w' ? 'start' : 'open'
    : undefined;
  useEffect(() => {
    if (!vsKing || showEntrance) return;
    const timer = window.setTimeout(() => {
      const line = commentary(kingPly, kingAudible ? voice : undefined, performance.now());
      if (line) soundEngine.playKing(line);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [vsKing, showEntrance, kingAudible, kingPly, voice, commentary]);
  const draw = useDrawOffer(room, seat, !!spectator, !!offline);
  const drawPhase = result && result.reason !== 'draw-agreement' ? undefined : draw.phase;
  const answeringDraw = drawPhase === 'incoming';
  const promotion = panel === 'Result' && result && drawPhase !== 'accepted'
    ? rankPromotion(room, seat, !!spectator, complete) : null;
  const finishPromotion = usePromotionPlayback(promotion?.id, preferences.reducedFx);
  const reward = seriesReward(options.series, room?.result?.winner ?? result?.winner, player, score);
  const displayedScore = reward && !preferences.reducedFx &&
    (rewardPhase === 'pending' || rewardPhase === 'flying') ? reward.before : score;
  const collecting = rewardPhase === 'flying' || rewardPhase === 'landed';
  const presenting = Boolean(result && rewardPhase !== 'done');
  const losingKing = collecting
    ? Array.from(state.boardPieces).find(([, piece]) =>
        piece.type === 'k' && piece.color !== result?.winner)?.[0]
    : null;

  const revealResult = useCallback(() => {
    if (checkmateTimerRef.current) window.clearTimeout(checkmateTimerRef.current);
    checkmateTimerRef.current = null;
    setRewardPhase('done');
    setPanel('Result');
  }, []);

  const rewardRef = useRef(reward);
  rewardRef.current = reward;

  const completeBoardEffect = useCallback((skipped = false) => {
    if (checkmateTimerRef.current) window.clearTimeout(checkmateTimerRef.current);
    checkmateTimerRef.current = null;
    const currentReward = rewardRef.current;
    if (currentReward) setCheckmateFx(null);
    else setCheckmateFx((prev) => prev ? { ...prev, finisherActive: false } : null);
    if (currentReward && !skipped && !reducedFxRef.current &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPanel(null);
      setReviewPly(null);
      setRewardPhase('flying');
    } else {
      revealResult();
    }
  }, [revealResult]);

  const finishBoardEffect = useCallback((skipped = false) => {
    // Let the final line finish before the result covers the stage.
    const remaining = kingReactionUntil.current - performance.now();
    if (!skipped && remaining > 0) {
      if (checkmateTimerRef.current) window.clearTimeout(checkmateTimerRef.current);
      checkmateTimerRef.current = window.setTimeout(completeBoardEffect, remaining);
      return;
    }
    completeBoardEffect(skipped);
  }, [completeBoardEffect]);

  const handleCheckmateImpact = useCallback(() => setShakeKey((k) => k + 1), []);
  const handleQueuePremove = useCallback((from: Square, to: Square) => setPremove({ from, to }), []);
  const handleCancelPremove = useCallback(() => setPremove(null), []);
  const handleLiveMoveGrade = useCallback(
    (_ply: number, quality: 'brilliant' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder') => {
      if (quality === 'brilliant') {
        soundEngine.playBrilliant(soundEnabledRef.current);
      } else if (quality === 'blunder') {
        soundEngine.playBlunder(soundEnabledRef.current);
      }
    },
    [],
  );

  const volt = useMoveGrades(
    state.moves,
    !preferences.reducedFx && !paused && !waiting && !result && reviewPly === null && !panel,
    room
      ? { player, initialPly: room.moves.length, spectator: !!spectator, gameOver: Boolean(result) }
      : null,
    Boolean(preferences.liveEngineGrading),
    handleLiveMoveGrade,
  );
  // A local cut-in takes no time off either clock. Room clocks stay server-authoritative.
  const holdPlay = paused || showEntrance || (!room && (volt.active || answeringDraw));

  // Apply accepted moves in order, including any missed during reconnection.
  const played = useRef(0);
  useEffect(() => {
    if (!room) return;
    while (played.current < room.moves.length) {
      const m = room.moves[played.current++];
      commitMove(m.from, m.to, m.promotion);
    }
    // Compensate active clock for transit skew when serverTime is present
    const nextClocks = [...room.clocks];
    if (
      room.serverTime &&
      room.moves.length > 0 &&
      !room.result &&
      room.away === null &&
      roundSecs > 0
    ) {
      const transitMs = Math.max(0, Math.min(400, Date.now() + clockOffsetMs - room.serverTime));
      const activeIdx = room.moves.length % 2 === 0 ? 0 : 1;
      nextClocks[activeIdx] = Math.max(0, nextClocks[activeIdx] - transitMs);
    }
    clockStore.setBoth(nextClocks[0] ?? 0, nextClocks[1] ?? 0);
  }, [room, commitMove, clockOffsetMs, roundSecs, clockStore]);

  // Snap back to live position whenever a new move is played
  useEffect(() => {
    setReviewPly(null);
  }, [state.moves.length]);

  // Execute queued premove automatically once turn returns to player
  useEffect(() => {
    if (!premove || result || waiting || paused || spectator) return;
    if (state.turn !== player) return;
    const queued = premove;
    setPremove(null);
    attemptMove(queued.from, queued.to, 'q');
  }, [premove, state.turn, player, result, waiting, paused, spectator, attemptMove]);

  useEffect(() => {
    if (result) setPremove(null);
  }, [result]);

  useEffect(() => {
    if (result) {
      if (ended.current) return;
      ended.current = true;
      const win = result.winner === player,
        draw = result.winner === 'draw';
      if (!spectator) {
        const turn = vsKing && !privatePractice && botId.current && state.moves.length >= MIN_RATED_PLIES &&
          !['resignation', 'timeout', 'draw-agreement', 'forfeit'].includes(result.reason)
          ? { ...botTurn, id: botId.current } : undefined;
        void onAward(win, turn).then(setBotReceipt);
      }

      if (result.reason !== 'checkmate') {
        if (draw) soundEngine.playDraw(soundEnabledRef.current);
        else if (win) soundEngine.playVictory(soundEnabledRef.current);
        else soundEngine.playDefeat(soundEnabledRef.current);
      }

      // Archive completed game locally so it can be reviewed anytime from Profile
      if (!spectator && state.moves.length >= 2) {
        const wName = player === 'w' ? name : rivalName;
        const bName = player === 'b' ? name : rivalName;
        const foundOpening = detectOpening(state.moves.map((m) => m.san));
        saveArchivedMatch({
          id: `${Date.now()}-${state.moves.length}`,
          whiteName: wName,
          blackName: bName,
          playerColor: player,
          mode: options.mode,
          rated: room?.rated,
          opening: foundOpening?.name ?? null,
          eco: foundOpening?.eco ?? null,
          result,
          moves: state.moves,
          finishedAt: Date.now(),
        }, account?.id ?? null);
      }

      const lastLine = kingAudible && kingCue(state.moves, player, result)?.voice;
      if (lastLine) {
        soundEngine.playKing(lastLine);
        kingReactionUntil.current = performance.now() + performances[lastLine][1] * 1000 / 30;
      } else if (vsKing && win && result.reason === 'checkmate' && !emotesMuted &&
          !reducedFxRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        kingReactionUntil.current = performance.now() + 2500;
      }
      if (result.reason === 'checkmate' && checkmateFx?.finisherActive && !reducedFxRef.current) {
        // Also advance if the board animation cannot start (e.g. missing piece art).
        checkmateTimerRef.current = window.setTimeout(finishBoardEffect, 3000);
      } else {
        finishBoardEffect();
      }
    } else if (state.moves.length) onPlaying(true);
  }, [result, botTurn, state.moves.length, onAward, onPlaying, player, privatePractice, spectator, vsKing]);

  // Live Opening / Trap Coach State (Strictly Normal/Casual Play only; null in Rated)
  const trapState = useMemo(() => {
    if (!equippedTrap || room?.rated || spectator) return null;
    if (!shared && player !== equippedTrap.side) return null;

    let matched = 0;
    for (let i = 0; i < Math.min(state.moves.length, equippedTrap.steps.length); i++) {
      const m = state.moves[i];
      if (m.from + m.to === equippedTrap.steps[i].uci.slice(0, 4)) matched++;
      else break;
    }

    const onTrack = matched === state.moves.length;
    const completed = onTrack && state.moves.length >= equippedTrap.steps.length;
    const nextStep = onTrack && !completed ? equippedTrap.steps[state.moves.length] : null;
    const isPlayerMove = shared || state.turn === equippedTrap.side;

    const botBookMove =
      !room && options.mode === 'bot' && nextStep && state.turn === rival
        ? {
            from: nextStep.uci.slice(0, 2) as Square,
            to: nextStep.uci.slice(2, 4) as Square,
            promotion: nextStep.uci[4] as PromotionPiece | undefined,
          }
        : null;

    let nextNotation: {
      san: string;
      dictation: string;
      color: PieceColor;
      piece: PieceType;
    } | null = null;
    if (nextStep && isPlayerMove) {
      try {
        const sim = new Chess(state.fen);
        const applied = sim.move({
          from: nextStep.uci.slice(0, 2) as Square,
          to: nextStep.uci.slice(2, 4) as Square,
          promotion: nextStep.uci[4] as PromotionPiece | undefined,
        });
        if (applied) {
          nextNotation = {
            san: applied.san,
            dictation: describeMoveNotation({
              san: applied.san,
              piece: applied.piece as PieceType,
              to: applied.to,
              captured: applied.captured,
            }),
            color: applied.color as PieceColor,
            piece: applied.piece as PieceType,
          };
        }
      } catch {
        // Ignore if position already diverged
      }
    }

    return {
      trap: equippedTrap,
      onTrack,
      completed,
      dodged: !onTrack,
      stepIndex: state.moves.length,
      totalSteps: equippedTrap.steps.length,
      nextStep,
      nextNotation,
      isPlayerMove,
      botBookMove,
    };
  }, [
    equippedTrap,
    options.mode,
    player,
    rival,
    room,
    shared,
    spectator,
    state.fen,
    state.moves,
    state.turn,
  ]);

  useEffect(() => {
    if (trapState?.completed && !trapCelebratedRef.current) {
      trapCelebratedRef.current = true;
      soundEngine.playVictory(preferences.soundEnabled);
      onTrapSprung?.(trapState.trap.id);
    } else if (state.moves.length === 0) {
      trapCelebratedRef.current = false;
    }
  }, [onTrapSprung, preferences.soundEnabled, state.moves.length, trapState?.completed, trapState?.trap.id]);

  // Live Quick Safe Callouts in online rooms
  const [liveCallout, setLiveCallout] = useState<{ sender: string; text: string } | null>(null);
  const [calloutCooldown, setCalloutCooldown] = useState(false);

  useEffect(() => {
    if (!friend.callout || emotesMuted) return;
    const text = QUICK_CALLOUTS[friend.callout.index];
    if (!text) return;
    setLiveCallout({ sender: rivalName, text });
    soundEngine.playMove(preferences.soundEnabled);
    const t = window.setTimeout(() => setLiveCallout(null), 3200);
    return () => window.clearTimeout(t);
  }, [friend.callout, emotesMuted, rivalName, preferences.soundEnabled]);

  function sendQuickCallout(index: number) {
    if (!room || spectator || calloutCooldown) return;
    const text = QUICK_CALLOUTS[index];
    if (!text) return;
    friend.send('callout', index);
    setLiveCallout({ sender: name, text });
    setCalloutCooldown(true);
    window.setTimeout(() => setCalloutCooldown(false), 2100);
    window.setTimeout(() => {
      setLiveCallout((cur) => (cur?.text === text && cur.sender === name ? null : cur));
    }, 2600);
  }

  useEffect(() => {
    if (options.mode !== 'bot' || state.turn !== rival || result || holdPlay) return;
    let cancelled = false;
    const id = setTimeout(async () => {
      if (!privatePractice && account) {
        // A pause can restart this effect while the server is thinking.
        if (botRequest.current?.fen !== state.fen) {
          botRequest.current = { fen: state.fen, request: nextBotMove({ ...botTurn, id: botId.current }) };
        }
        const answer = await botRequest.current.request;
        if (cancelled) return;
        if (answer) {
          botId.current = answer.id;
          attemptMove(answer.move.slice(0, 2) as Square, answer.move.slice(2, 4) as Square,
            answer.move[4] as PromotionPiece | undefined);
          return;
        }
        setPrivatePractice(true);
        return;
      }
      if (trapState?.botBookMove) {
        const b = trapState.botBookMove;
        if (!cancelled) attemptMove(b.from, b.to, b.promotion);
        return;
      }
      const recentFens = state.moves.slice(-8).map((mv) => mv.fenAfter);
      void chooseBotMoveAsync(state.fen, options.difficulty, recentFens).then((m) => {
        if (!cancelled && m) attemptMove(m.from, m.to, m.promotion);
      });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [options, state.turn, state.fen, result, rival, attemptMove, holdPlay, trapState?.botBookMove, privatePractice, account, botTurn]);

  const lastIncrementPlyRef = useRef(0);
  useEffect(() => {
    if (room || !roundSecs || !options.increment) return;
    const ply = state.moves.length;
    if (ply <= lastIncrementPlyRef.current) {
      lastIncrementPlyRef.current = ply;
      return;
    }
    const last = state.moves[ply - 1];
    lastIncrementPlyRef.current = ply;
    if (!last) return;
    const moverIdx: 0 | 1 = last.color === 'w' ? 0 : 1;
    const incMs = options.increment * 1000;
    clockStore.addMs(moverIdx, incMs);
  }, [room, roundSecs, options.increment, state.moves, clockStore]);

  useEffect(() => {
    if (!roundSecs || !state.moves.length || holdPlay || waiting || result) {
      lastLowTimeSecRef.current = null;
      return;
    }
    let last = performance.now();
    const active: 0 | 1 = state.turn === 'w' ? 0 : 1;
    let flagged = false;
    const id = setInterval(() => {
      const now = performance.now();
      const elapsed = now - last;
      last = now;
      const remaining = clockStore.tick(active, elapsed);
      const activeSec = Math.ceil(remaining / 1000);
      if (activeSec > 0 && activeSec <= 20) {
        if (lastLowTimeSecRef.current !== activeSec) {
          lastLowTimeSecRef.current = activeSec;
          soundEngine.playLowTimeTick(soundEnabledRef.current, activeSec <= 10);
        }
      } else {
        lastLowTimeSecRef.current = null;
      }
      if (!room && !flagged && remaining <= 0) {
        flagged = true;
        flagTimeout(active === 0 ? 'w' : 'b');
      }
    }, 100);
    return () => clearInterval(id);
  }, [roundSecs, state.turn, state.moves.length, holdPlay, waiting, result, room, flagTimeout, clockStore]);

  // FX & Emotes state
  const [activePopup, setActivePopup] = useState<BoardPopupFx | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [activeEmote, setActiveEmote] = useState<{
    emote: EmoteDef;
    sender: 'player' | 'opponent';
    key: number;
  } | null>(null);
  const [emoteCooldown, setEmoteCooldown] = useState(false);

  const popupTimerRef = useRef<number | null>(null);
  const emoteTimerRef = useRef<number | null>(null);
  const cooldownTimerRef = useRef<number | null>(null);
  const soundEnabledRef = useRef(preferences.soundEnabled);
  const emotesMutedRef = useRef(emotesMuted);

  soundEnabledRef.current = preferences.soundEnabled;
  emotesMutedRef.current = emotesMuted;

  const triggerEmoteBubble = useCallback(
    (emote: EmoteDef, sender: 'player' | 'opponent', enforceCooldown: boolean) => {
      if (sender === 'opponent' && emotesMutedRef.current) return;
      if (enforceCooldown && emoteCooldown) return;

      const hotkeyIdx = Math.max(0, emote.hotkey - 1);
      if (sender === 'player' || !emotesMutedRef.current) {
        soundEngine.playEmote(soundEnabledRef.current, hotkeyIdx);
      }

      setActiveEmote({ emote, sender, key: Date.now() });
      if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
      emoteTimerRef.current = window.setTimeout(() => {
        setActiveEmote(null);
      }, 2800);

      if (enforceCooldown) {
        setEmoteCooldown(true);
        if (cooldownTimerRef.current) window.clearTimeout(cooldownTimerRef.current);
        cooldownTimerRef.current = window.setTimeout(() => {
          setEmoteCooldown(false);
        }, EMOTE_COOLDOWN_MS);
      }
    },
    [emoteCooldown],
  );

  // Subscribe to decoupled fxBus for captures, checks, castles, forks, and SFX
  useEffect(() => {
    const showPopup = (popup: Omit<BoardPopupFx, 'id'>) => {
      setActivePopup({ ...popup, id: Date.now() + Math.random() });
      if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current);
      popupTimerRef.current = window.setTimeout(() => {
        setActivePopup(null);
      }, 1350);
    };

    return fxBus.subscribe((event: FxEvent) => {
      switch (event.type) {
        case 'move':
          soundEngine.playMove(soundEnabledRef.current);
          break;
        case 'capture':
          soundEngine.playCapture(soundEnabledRef.current);
          setShakeKey((k) => k + 1);
          showPopup({ square: event.to, label: 'Capture!', variant: 'check', isCapture: true });
          break;
        case 'castle':
          soundEngine.playVictory(soundEnabledRef.current);
          if (event.color === player && !spectator) {
            showPopup({
              square: event.kingTo,
              label: 'Castle!',
              variant: 'tactic',
            });
          }
          break;
        case 'fork':
          if (event.color === player && !spectator) {
            showPopup({
              square: event.square,
              label: 'Fork!',
              variant: 'tactic',
            });
          }
          break;
        case 'enPassant':
          showPopup({
            square: event.to,
            label: 'En passant!',
            variant: 'tactic',
            isCapture: true,
          });
          break;
        case 'promotion':
          soundEngine.playPromotion(soundEnabledRef.current);
          showPopup({
            square: event.square,
            label: 'Promotion!',
            variant: 'xp',
          });
          break;
        case 'check':
          soundEngine.playCheck(soundEnabledRef.current);
          showPopup({
            square: event.kingSquare,
            label: 'Check!',
            variant: 'check',
          });
          break;
        case 'checkmate':
          if (reducedFxRef.current) {
            soundEngine.playCheckmate(soundEnabledRef.current, vsKing && !emotesMutedRef.current);
            setCheckmateFx({
              loserKingSquare: event.loserKingSquare,
              winner: event.winner,
              attackerSquare: event.attackerSquare,
              attackerPiece: event.attackerPiece,
              finisherActive: false,
            });
          } else {
            setCheckmateFx({
              loserKingSquare: event.loserKingSquare,
              winner: event.winner,
              attackerSquare: event.attackerSquare,
              attackerPiece: event.attackerPiece,
              finisherActive: true,
            });
          }
          break;
        default:
          break;
      }
    });
  }, [player, spectator, vsKing]);

  const send = useCallback(
    (e: EmoteDef) => {
      if (emoteCooldown || waiting || result) return;
      triggerEmoteBubble(e, 'player', true);
      if (room) friend.send('emote', e.hotkey - 1);
      setPanel(null);
    },
    [emoteCooldown, waiting, result, triggerEmoteBubble, room, friend],
  );
  const received = useRef(friend.reaction);
  useEffect(() => {
    if (friend.reaction && received.current !== friend.reaction) {
      received.current = friend.reaction;
      triggerEmoteBubble(ARCADE_EMOTES[friend.reaction.index], 'opponent', false);
    }
  }, [friend.reaction, triggerEmoteBubble]);
  useEffect(() => {
    if (paused || panel || state.pendingPromotion || presenting || answeringDraw) return;
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'ArrowLeft' && state.moves.length > 0) {
        e.preventDefault();
        setReviewPly((cur) => Math.max(0, (cur === null ? state.moves.length : cur) - 1));
        return;
      }
      if (e.key === 'ArrowRight' && reviewPly !== null) {
        e.preventDefault();
        setReviewPly((cur) => {
          if (cur === null) return null;
          return cur + 1 >= state.moves.length ? null : cur + 1;
        });
        return;
      }
      if (e.key === 'Home' && state.moves.length > 0) {
        e.preventDefault();
        setReviewPly(0);
        return;
      }
      if (e.key === 'End' && reviewPly !== null) {
        e.preventDefault();
        setReviewPly(null);
        return;
      }
      if (e.key === 'Escape' && premove) {
        e.preventDefault();
        setPremove(null);
        return;
      }
      const lower = e.key.toLowerCase();
      if (lower === 'f') {
        e.preventDefault();
        flip();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setPanel('Help');
        return;
      }
      const emote = ARCADE_EMOTES[Number(e.key) - 1];
      if (emote) send(emote);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [send, paused, panel, state.pendingPromotion, state.moves.length, reviewPly, presenting, premove, answeringDraw]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current);
      if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
      if (cooldownTimerRef.current) window.clearTimeout(cooldownTimerRef.current);
      if (checkmateTimerRef.current) window.clearTimeout(checkmateTimerRef.current);
    };
  }, []);

  // Derive historical board snapshot when scrubbing Move History
  const reviewBoard = useMemo(() => {
    if (reviewPly === null) return null;
    const targetMove = reviewPly > 0 ? state.moves[reviewPly - 1] : null;
    const chess = new Chess(targetMove ? targetMove.fenAfter : undefined);
    const pieces = new Map<Square, BoardPieceCell>();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell) {
          pieces.set(cell.square as Square, {
            color: cell.color as PieceColor,
            type: cell.type as PieceType,
          });
        }
      }
    }
    const checkedKing = chess.inCheck()
      ? findKingSquare(chess, chess.turn() as PieceColor)
      : null;
    const last: LastMoveInfo | null = targetMove
      ? {
          from: targetMove.from,
          to: targetMove.to,
          piece: targetMove.piece,
          color: targetMove.color,
          captured: targetMove.captured,
          promotion: targetMove.promotion,
          isCastle: targetMove.isCastle,
          isEnPassant: targetMove.isEnPassant,
          ply: targetMove.ply,
        }
      : null;
    return { pieces, checkedKing, last };
  }, [reviewPly, state.moves]);

  const whiteName = player === 'w' ? name : rivalName;
  const blackName = player === 'b' ? name : rivalName;

  const startReview = useCallback(() => {
    setPanel(null);
    setReviewMode(true);
    setReviewPly(state.moves.length > 0 ? 1 : 0);
    if (reviewEvals.length === state.moves.length + 1) return;
    setAnalyzingReview(true);
    const startFen = new Chess().fen();
    const fens = [startFen, ...state.moves.map((m) => m.fenAfter)];
    void analyzeGameAsync(fens).then((evals) => {
      if (!mountedRef.current) return;
      setReviewEvals(evals);
      setAnalyzingReview(false);
      void refineGameWithStockfish(
        fens,
        evals,
        (upgraded) => {
          if (mountedRef.current) setReviewEvals(upgraded);
        },
        () => !mountedRef.current,
      );
    });
  }, [state.moves, reviewEvals.length]);

  const copyText = useCallback(async (text: string, tag: 'pgn' | 'fen') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTag(tag);
      window.setTimeout(() => setCopiedTag(''), 1800);
    } catch {
      window.prompt(`Copy ${tag.toUpperCase()}`, text);
    }
  }, []);

  const opening = useMemo(
    () => detectOpening(state.moves.map((m) => m.san)),
    [state.moves],
  );

  const handleCopyPgn = useCallback(() => {
    const pgn = buildPgn({
      white: whiteName,
      black: blackName,
      moves: state.moves,
      result,
      opening: opening?.name,
      eco: opening?.eco,
    });
    void copyText(pgn, 'pgn');
  }, [whiteName, blackName, state.moves, result, opening, copyText]);

  const activeFenForCopy =
    reviewPly === null
      ? state.fen
      : reviewPly === 0
        ? new Chess().fen()
        : (state.moves[reviewPly - 1]?.fenAfter ?? state.fen);

  const activeEvalIndex = reviewPly === null ? state.moves.length : reviewPly;
  const activeEval: PositionEval = reviewEvals[activeEvalIndex] ?? { scoreCp: 0, mateIn: null };
  const reviewSummary = useMemo(
    () =>
      reviewMode && reviewEvals.length === state.moves.length + 1
        ? computeReviewStats(state.moves, reviewEvals, volt.grades)
        : null,
    [reviewMode, reviewEvals, state.moves, volt.grades],
  );
  const activeReviewTag =
    reviewMode && activeEvalIndex > 0 ? reviewSummary?.swingTags[activeEvalIndex] : undefined;
  const lastReviewSoundPlyRef = useRef<number | null>(null);

  useEffect(() => {
    if (!reviewMode || reviewPly === null || reviewPly <= 0) {
      lastReviewSoundPlyRef.current = null;
      return;
    }
    if (lastReviewSoundPlyRef.current === reviewPly) return;
    lastReviewSoundPlyRef.current = reviewPly;
    const q = volt.grades[reviewPly] ?? activeReviewTag;
    if (q === 'brilliant') soundEngine.playBrilliant(soundEnabledRef.current);
    else if (q === 'blunder') soundEngine.playBlunder(soundEnabledRef.current);
  }, [activeReviewTag, reviewMode, reviewPly, volt.grades]);

  const bestMoveHintArrow = useMemo(() => {
    if (!reviewMode || activeEvalIndex <= 0) return null;
    const grade = volt.grades[activeEvalIndex];
    const isMiss =
      activeReviewTag === 'blunder' ||
      activeReviewTag === 'inaccuracy' ||
      grade === 'blunder' ||
      grade === 'mistake' ||
      grade === 'inaccuracy';
    if (!isMiss) return null;
    const rec = reviewEvals[activeEvalIndex - 1]?.bestMove;
    const played = state.moves[activeEvalIndex - 1];
    if (!rec || !played) return null;
    if (rec.from === played.from && rec.to === played.to) return null;
    return rec;
  }, [reviewMode, activeEvalIndex, activeReviewTag, volt.grades, reviewEvals, state.moves]);

  function flip() {
    if (shared && preferences.autoFlipSolo) onUpdatePreferences({ autoFlipSolo: false });
    setManual(orientation === 'w' ? 'b' : 'w');
    setPanel(null);
  }
  const playerChamp = preferences.champion ?? 4;
  const resolvedPlayerChamp = room?.champions[seat] ?? playerChamp;
  const resolvedRivalChamp = vsKing ? 'king' : room?.champions[other] ?? (playerChamp === 1 ? 2 : 1);
  const botElo = KING_RATINGS[options.difficulty];
  const playerElo = room
    ? (room.ratings?.[seat] ?? account?.rating ?? profile.rating)
    : shared
      ? undefined
      : (account?.botRating ?? account?.rating ?? profile.rating);
  const rivalElo = room ? room.ratings?.[other] : shared ? undefined : botElo;

  const entranceFormatLabel = [
    roundSecs === 0 ? 'UNTIMED' : `${roundSecs / 60} MIN`,
    !options.series
      ? 'SINGLE GAME'
      : options.escalating
        ? 'ESCALATING SERIES'
        : 'FIRST TO 2 WINS',
  ].join(' · ');

  const entranceStakesLabel = (() => {
    if (shared) return 'Local pass & play';
    if (room && !room.rated) return 'Normal · No Elo change';
    const label = room ? (options.series ? 'Rated series' : 'Rated') : 'Practice Elo only';
    if (playerElo == null || rivalElo == null || !account) return label;
    const games = room ? account.gamesPlayed : account.poolRatings?.bot?.gamesPlayed ?? 0;
    const { win, loss } = previewElo(playerElo, rivalElo, games);
    return `${label} · Win +${win} / Loss ${loss} Elo`;
  })();

  function person(color: PieceColor) {
    const isRival = color === rival;
    const { capturedByWhite, capturedByBlack, materialDiff } = state.capturedSummary;
    const white = color === 'w';
    const champion = isRival ? resolvedRivalChamp : resolvedPlayerChamp;
    const rating = isRival ? rivalElo : playerElo;
    return (
      <PlayerCard
        champion={champion}
        name={isRival ? rivalName : name}
        rating={rating}
        rival={isRival}
        color={color}
        shared={shared}
        active={!result && state.turn === color}
        check={!result && state.turn === color && state.inCheck}
        captured={white ? capturedByWhite : capturedByBlack}
        advantage={white ? materialDiff : -materialDiff}
        pieceSet={preferences.pieceSet}
        wins={options.series ? displayedScore[isRival ? 1 : 0] : undefined}
        championFrame={!isRival && !spectator && preferences.pennantFrame === 'champion'}
        clock={null}
        clockStore={roundSecs ? clockStore : null}
        clockSide={roundSecs ? (white ? 0 : 1) : undefined}
        reaction={
          activeEmote?.sender === (isRival ? 'opponent' : 'player') ? activeEmote.emote : undefined
        }
        reactionKey={
          activeEmote?.sender === (isRival ? 'opponent' : 'player') ? activeEmote.key : undefined
        }
      />
    );
  }
  const tray = (
    <ArcadeRightRail
      muted={emotesMuted}
      toggle={toggleMute}
      send={send}
      cooling={emoteCooldown || !!result || waiting || spectator}
    />
  );
  const moves = (
    <MoveHistory
      moves={state.moves}
      grades={volt.grades}
      pieceSet={preferences.pieceSet}
      reviewPly={reviewPly}
      onSelectPly={setReviewPly}
    />
  );
  const canTakeback =
    !room && !spectator && !result && state.moves.length > 0 && reviewPly === null;

  const handleTakeback = () => {
    if (!canTakeback) return;
    setPremove(null);
    const plies = options.mode === 'bot' && state.turn === player && state.moves.length >= 2 ? 2 : 1;
    if (vsKing) setPrivatePractice(true);
    undoMoves(plies);
  };

  const actions = spectator ? (
    <button className="soft" onClick={onHome}>
      <Eye />
      Leave spectate
    </button>
  ) : result ? (
    <>
      {state.moves.length > 0 && (
        <button
          className="soft"
          onClick={() => (reviewMode ? setReviewMode(false) : setPanel('Moves'))}
        >
          <BarChart3 />
          {reviewMode ? 'Exit review' : 'Review'}
        </button>
      )}
      <button className="result-link" onClick={() => setPanel('Result')}>
        Show result
      </button>
    </>
  ) : (
    <>
      {!room && (
        <button
          disabled={!canTakeback}
          onClick={handleTakeback}
          title="Take back your last move (casual matches only)"
        >
          <Undo2 />
          Undo
        </button>
      )}
      <button disabled={waiting} onClick={() => {
        if (room) setPanel('Draw');
        else {
          setPanel(null);
          draw.setLocal('incoming');
        }
      }}>
        <Handshake />
        {room?.drawOffer === seat ? 'Draw offered' : 'Draw'}
      </button>
      {state.moves.length < 2 ? (
        <button
          disabled={waiting}
          className="resign"
          onClick={onHome}
          title="Abort before move 2 without penalty"
        >
          <X />
          Abort
        </button>
      ) : (
        <button disabled={waiting} className="resign" onClick={() => setPanel('Resign')}>
          <Flag />
          Resign
        </button>
      )}
    </>
  );
  function confirm() {
    if (room) friend.send(panel === 'Draw' ? 'offer-draw' : 'resign');
    else resign(shared ? state.turn : player);
    setPanel(null);
  }
  function answerDraw(accept: boolean) {
    if (!answeringDraw) return;
    if (room) {
      friend.send(accept ? 'accept-draw' : 'decline', room.drawOfferId);
    } else {
      draw.setLocal(accept ? 'accepted' : 'declined');
      if (accept) agreeDraw();
    }
    setPanel(null);
  }
  return (
    <main
      ref={arenaRef}
      className="arena"
      data-king={vsKing && !reviewMode && reviewPly === null ? 'true' : undefined}
      data-series={options.series ? 'true' : undefined}
      data-review={reviewMode || reviewPly !== null ? 'true' : undefined}
      data-online={room ? 'true' : undefined}
    >
      <div className="flank left">
        {person(rival)}
        <section className="rail rail-moves" inert={presenting}>
          <button className="rail-title" onClick={() => setPanel('Moves')}>
            Moves
            <BookOpen />
          </button>
          {opening && (
            <div
              className={'opening-pill' + (opening.isGambit ? ' gambit' : '')}
              title={`${opening.eco} · ${opening.name}`}
            >
              <b>{opening.eco}</b>
              <span>{opening.name}</span>
            </div>
          )}
          {trapState && !reviewMode && (
            <div
              className={
                'arena-trap-coach' +
                (trapState.completed ? ' sprung' : trapState.dodged ? ' dodged' : '')
              }
              role="status"
            >
              <div className="arena-trap-head">
                <span className="arena-trap-title">
                  <b>{trapState.trap.name}</b>
                </span>
                {!trapState.completed && !trapState.dodged && (
                  <span className="arena-trap-step">
                    {Math.min(trapState.stepIndex + 1, trapState.totalSteps)}/{trapState.totalSteps}
                  </span>
                )}
              </div>
              {trapState.completed ? (
                <div className="arena-trap-body">
                  <span>TRAP SPRUNG! Play out your winning attack!</span>
                </div>
              ) : trapState.dodged ? (
                <div className="arena-trap-body">
                  <span>Off-book — play freely!</span>
                </div>
              ) : trapState.isPlayerMove && trapState.nextNotation ? (
                <>
                  <div className="arena-trap-notation">
                    <img
                      className="arena-trap-piece"
                      src={getPieceAssetPath(
                        trapState.nextNotation.color,
                        trapState.nextNotation.piece,
                        preferences.pieceSet,
                      )}
                      alt=""
                      draggable={false}
                    />
                    <strong className="arena-trap-san">{trapState.nextNotation.san}</strong>
                    <span className="arena-trap-dictation">{trapState.nextNotation.dictation}</span>
                  </div>
                  {trapState.nextStep && (
                    <div className="arena-trap-body">
                      <span>{trapState.nextStep.note}</span>
                    </div>
                  )}
                </>
              ) : (
                <div className="arena-trap-body">
                  <span>Waiting for opponent’s reply…</span>
                </div>
              )}
            </div>
          )}
          {moves}
        </section>
      </div>
      <div className="stage">
        {(!vsKing || options.series || reviewMode || reviewPly !== null) && <BestOfThreeBanner
          series={options.series}
          rival={displayedScore[1]}
          player={displayedScore[0]}
          round={round}
          callout={
            waiting
              ? recoveryUntil ? 'Waiting for opponent' : forfeitAt ? 'Opponent offline' : 'Reconnecting…'
              : spectator
                ? `Spectating · ${room?.spectators ?? 1} watching`
                : result
                  ? undefined
                  : activePopup?.label ||
                    (options.series && options.escalating && displayedScore.every(n => n === 1) && roundSecs === 60
                      ? 'DECIDING GAME · 1 MIN'
                      : undefined)
          }
        />}
        {room && (
          <div className="arena-status-row">
            <span className="signal-pill">{room.rated ? 'Rated' : 'Normal'}</span>
            {recoveryUntil && (
              <span className="signal-pill" title="Server restarted. The game closes without a forfeit if your opponent cannot return.">
                Clocks paused · {secondsLeft}s to rejoin
              </span>
            )}
            {forfeitAt && <span className="signal-pill">Forfeit in {secondsLeft}s</span>}
            <span className={'signal-pill ' + quality} title="Live WebSocket connection quality">
              {quality === 'offline' ? <WifiOff /> : <Wifi />}
              {quality === 'offline'
                ? 'Reconnecting…'
                : pingMs !== null
                  ? `${pingMs} ms`
                  : 'Connected'}
            </span>
            {!spectator && (room.spectators ?? 0) > 0 && (
              <span className="spectator-pill" role="status">
                <Eye /> {room.spectators} watching live
              </span>
            )}
          </div>
        )}
        <div className="compact">{person(orientation === 'w' ? 'b' : 'w')}</div>
        <div className={'board-with-eval' + (reviewMode ? ' has-eval' : '')}>
          <ChessBoard
            boardPieces={reviewBoard ? reviewBoard.pieces : state.boardPieces}
            turn={state.turn}
            orientation={orientation}
            pieceSet={preferences.pieceSet}
            boardTheme={preferences.boardTheme}
            trailFx={preferences.trailFx}
            selectedSquare={reviewBoard ? null : state.selectedSquare}
            legalTargets={reviewBoard ? EMPTY_LEGAL_TARGETS : state.legalTargets}
            lastMove={reviewBoard ? reviewBoard.last : state.lastMove}
            hintArrow={bestMoveHintArrow}
            grade={volt.grades[reviewPly ?? state.moves.length]}
            onFinishVolt={volt.active ? volt.finish : undefined}
            checkedKingSquare={reviewBoard ? reviewBoard.checkedKing : state.checkedKingSquare}
            checkmateFx={reviewBoard ? null : checkmateFx}
            soundEnabled={preferences.soundEnabled}
            kingSpeaking={kingAudible}
            onCheckmateImpact={handleCheckmateImpact}
            onFinishCheckmate={finishBoardEffect}
            pendingPromotion={result || reviewBoard ? null : state.pendingPromotion}
            activePopup={reviewBoard || volt.active ? null : activePopup}
            shakeKey={shakeKey}
            pov3d
            leftEdgeSlot={
              reviewMode ? (
                <EvalBar
                  evaluation={activeEval}
                  orientation={orientation}
                  analyzing={analyzingReview}
                />
              ) : null
            }
            topEdgeSlot={
              vsKing && !reviewMode && reviewPly === null ? (
                <KingOpponent
                  moves={state.moves}
                  player={player}
                  difficulty={options.difficulty}
                  result={result}
                  reduced={
                    preferences.reducedFx ||
                    window.matchMedia('(prefers-reduced-motion: reduce)').matches
                  }
                  paused={paused || showEntrance}
                  muted={emotesMuted}
                />
              ) : null
            }
            reducedFx={preferences.reducedFx || Boolean(reviewBoard)}
            disabled={
              !!result ||
              waiting ||
              paused ||
              showEntrance ||
              volt.active ||
              Boolean(reviewBoard) ||
              spectator
            }
            allowedColors={spectator ? EMPTY_COLORS : shared ? BOTH_COLORS : player === 'w' ? WHITE_ONLY : BLACK_ONLY}
            allowPremove={!spectator && !shared && !result && !reviewBoard}
            premove={premove}
            onQueuePremove={handleQueuePremove}
            onCancelPremove={handleCancelPremove}
            onSelectSquare={selectSquare}
            onAttemptMove={attemptMove}
            onConfirmPromotion={confirmPromotion}
            onCancelPromotion={cancelPromotion}
            onClearSelection={clearSelection}
          />
        </div>
        {reviewMode ? (
          <div className="review-panel" role="region" aria-label="Post-game review">
            <div className="review-panel-top">
              <div className="review-metrics">
                <span className="review-eval-pill">{formatEvalLabel(activeEval)}</span>
                {activeReviewTag && (
                  <span className={'review-tag ' + activeReviewTag}>
                    {activeReviewTag === 'brilliant'
                      ? '!! Brilliant'
                      : activeReviewTag === 'blunder'
                        ? '?? Blunder'
                        : activeReviewTag === 'inaccuracy'
                          ? '?! Inaccuracy'
                          : '! Great'}
                  </span>
                )}
                {reviewSummary ? (
                  <span className="review-acc">
                    W {reviewSummary.whiteAccuracy}% · B {reviewSummary.blackAccuracy}% ·{' '}
                    {reviewSummary.brilliants}!! / {reviewSummary.blunders}??
                  </span>
                ) : (
                  <span className="review-acc">Analyzing in Web Worker…</span>
                )}
              </div>
              <div className="review-export-btns">
                <button
                  type="button"
                  onClick={() => setPanel('Moves')}
                  title="Open Side-by-Side Studio to explore alternate moves & counters"
                >
                  <FlaskConical />
                  Explore
                </button>
                {reviewSummary && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = findNextKeyMoment(
                        state.moves.length,
                        reviewSummary.swingTags,
                        activeEvalIndex,
                      );
                      if (next !== null) setReviewPly(next);
                    }}
                    title="Jump to next blunder, inaccuracy, or brilliant move"
                  >
                    <FastForward />
                    Key Move
                  </button>
                )}
                <button type="button" onClick={handleCopyPgn}>
                  {copiedTag === 'pgn' ? <Check /> : <Copy />}
                  {copiedTag === 'pgn' ? 'PGN Copied' : 'Copy PGN'}
                </button>
                <button type="button" onClick={() => void copyText(activeFenForCopy, 'fen')}>
                  {copiedTag === 'fen' ? <Check /> : <Copy />}
                  {copiedTag === 'fen' ? 'FEN Copied' : 'Copy FEN'}
                </button>
              </div>
            </div>
            {reviewEvals.length > 1 && (
              <EvalGraph
                evals={reviewEvals}
                swingTags={reviewSummary?.swingTags}
                activePly={activeEvalIndex}
                onSelectPly={(p) => setReviewPly(p === state.moves.length ? null : p)}
              />
            )}
          </div>
        ) : (
          reviewPly !== null && (
            <div className="review-banner" role="status">
              <span>
                {reviewPly === 0
                  ? 'Viewing starting position'
                  : `Reviewing ply ${reviewPly} of ${state.moves.length}`}
              </span>
              <button type="button" onClick={() => setReviewPly(null)}>
                Back to live
              </button>
            </div>
          )
        )}
        <div className="compact">{person(orientation)}</div>
        <div className="match-controls" inert={presenting}>
          <button className="compact" onClick={() => setPanel('Emotes')}>
            <Smile />
            Emotes
          </button>
          <button className="compact" onClick={() => setPanel('Moves')}>
            <BookOpen />
            Moves
          </button>
          <button onClick={flip}>
            <RotateCw />
            Flip<span>board</span>
          </button>
          <button
            type="button"
            className="help-btn"
            onClick={() => setPanel('Help')}
            title="Controls & Keyboard Shortcuts (?)"
            aria-label="Controls and keyboard shortcuts"
          >
            <HelpCircle />
          </button>
          <button className="compact" onClick={() => setPanel(result ? 'Result' : 'Game')}>
            <Swords />
            {result ? 'Result' : 'Game'}
          </button>
          <div className="desktop-actions">{actions}</div>
        </div>
      </div>
      <div className="flank right">
        {person(player)}
        <section className="rail" inert={presenting}>
          {tray}
          {room && !spectator && !emotesMuted && (
            <div className="mt-1.5 flex flex-wrap gap-1 border-t-2 border-sand pt-1.5" aria-label="Quick chat callouts">
              {QUICK_CALLOUTS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  disabled={calloutCooldown || waiting}
                  onClick={() => sendQuickCallout(idx)}
                  className="flex-1 basis-[46%] rounded-lg border-2 border-sand bg-surface-2 px-1.5 py-1 font-sans text-[10.5px] leading-tight font-extrabold text-ink transition-colors hover:border-cobalt hover:bg-cobalt-tint hover:text-cobalt disabled:opacity-50"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </section>
        {liveCallout && (
          <div
            role="status"
            className="animate-banner-in mt-1 flex items-center justify-between gap-2 rounded-xl border-2 border-cobalt bg-cobalt-tint px-3 py-1.5 text-xs font-extrabold text-cobalt shadow-lip-cobalt-sm"
          >
            <span className="truncate">
              <b>{liveCallout.sender}:</b> {liveCallout.text}
            </span>
          </div>
        )}
      </div>
      {showEntrance && !spectator && !result && (
        <MatchEntrance
          playerName={name}
          playerChampion={resolvedPlayerChamp}
          playerColor={player}
          playerRating={playerElo}
          playerStreak={vsKing ? profile.botWinStreak : profile.winStreak}
          playerSubtitle={<InlineRank rating={account?.rating ?? profile.rating} />}
          rivalName={rivalName}
          rivalChampion={resolvedRivalChamp}
          rivalColor={rival}
          rivalRating={rivalElo}
          rivalSubtitle={
            room && rivalElo != null ? (
              <InlineRank rating={rivalElo} />
            ) : room ? 'Online Rival' : shared ? 'Local Challenger' : options.difficulty
          }
          roundLabel={
            options.series
              ? score.every(n => n === 1)
                ? `ROUND ${round} · DECIDING GAME`
                : `ROUND ${round}`
              : 'QUICK DUEL'
          }
          formatLabel={entranceFormatLabel}
          stakesLabel={entranceStakesLabel}
          soundEnabled={preferences.soundEnabled}
          onFinish={() => setShowEntrance(false)}
        />
      )}
      <Suspense fallback={null}>
        {collecting && reward && (
          <KingStomp
            arenaRef={arenaRef}
            side={reward.side}
            slot={reward.slot}
            kingSquare={losingKing ?? null}
            reducedFx={preferences.reducedFx}
            soundEnabled={preferences.soundEnabled}
            onLand={() => setRewardPhase('landed')}
            onFinish={revealResult}
          />
        )}
        {drawPhase ? (
          <RoyalAccord
            phase={drawPhase}
            opponent={room ? rivalName : shared ? (state.turn === 'w' ? 'White' : 'Black') : name}
            reducedFx={preferences.reducedFx}
            soundEnabled={preferences.soundEnabled}
            onAnswer={answerDraw}
            onFinish={draw.finish}
          />
        ) : panel === 'Draw' && room && room.drawOffer !== seat && (
          <RoyalAccord
            phase="confirm"
            opponent={rivalName}
            reducedFx={preferences.reducedFx}
            soundEnabled={preferences.soundEnabled}
            onAnswer={(offer) => offer ? confirm() : setPanel(null)}
            onFinish={() => setPanel(null)}
          />
        )}
        {promotion && finishPromotion ? (
          <RoyalForge
            before={promotion.before}
            after={promotion.after}
            soundEnabled={preferences.soundEnabled}
            onFinish={finishPromotion}
          />
        ) : panel === 'Result' && result && drawPhase !== 'accepted' && (
          <GameOverModal
            result={result}
            player={player}
            moves={state.moves}
            profile={profile}
            pieceSet={preferences.pieceSet}
            xp={receipt?.xp ?? 0}
            diamondsEarned={receipt?.diamonds ?? null}
            bot={vsKing}
            name={name}
            rival={rivalName}
            complete={complete}
            score={options.series ? [score[1], score[0]].join(' – ') : ''}
            eloDelta={room?.ratingDeltas?.[seat] ?? null}
            rated={room?.rated}
            waiting={waiting}
            reconnectMessage={
              waiting ? reconnectMessage
              : room?.settlement === 'retrying' ? 'Saving match and rewards…'
              : room?.settlement === 'failed' ? 'Match could not be saved. No rewards confirmed.'
              : vsKing && botReceipt === null ? 'Practice result · No rewards confirmed'
              : undefined
            }
            isGuest={!account || account.kind === 'guest'}
            opponentUserId={room && !spectator ? room.playerIds?.[other] ?? null : null}
            opponentIsRegistered={room ? room.playerKinds?.[other] === 'registered' : false}
            ratingAfter={room?.ratings?.[seat] ?? account?.rating ?? null}
            ready={room?.ready[seat]}
            requested={room?.ready[other]}
            onContinue={rematch}
            secondShot={challenge.shot ? { move: challenge.shot.moveNumber, show: challenge.show } : undefined}
            onHome={onHome}
            onView={() => setPanel(null)}
            onReview={() => setPanel('Moves')}
            onCopyPgn={handleCopyPgn}
            onSaveAccount={onOpenAuth ? () => onOpenAuth('register') : undefined}
            onViewOpponent={onViewPlayer}
          />
        )}
        {challenge.open && challenge.shot && !paused && (
          <ReviewReplayDialog
            match={{ id: 'second-shot', whiteName, blackName, playerColor: player, mode: 'bot',
              result: null, moves: [], startFen: challenge.shot.fen, finishedAt: 0 }}
            preferences={preferences}
            secondShot={{ shot: challenge.shot, count: challenge.count, rematch }}
            onClose={challenge.close}
          />
        )}
        {panel === 'Moves' && (
          <ReviewReplayDialog
            title={result ? 'Match Review & Explore' : 'Moves Studio'}
            match={{
              id: 'live-arena-moves',
              whiteName,
              blackName,
              playerColor: player,
              mode: options.mode,
              rated: room?.rated,
              opening: opening?.name ?? null,
              eco: opening?.eco ?? null,
              result: result ?? null,
              moves: state.moves,
              finishedAt: Date.now(),
            }}
            preferences={preferences}
            initialPly={reviewPly ?? state.moves.length}
            onBoardReview={result ? startReview : undefined}
            startWithHighlights={!reviewMode && reviewPly === null}
            grades={volt.grades}
            fairPlayLock={Boolean(room) && !result}
            onClose={() => setPanel(null)}
          />
        )}
      </Suspense>
      {panel && panel !== 'Result' && panel !== 'Moves' &&
        (panel !== 'Draw' || room?.drawOffer === seat) && (
        <Dialog title={panel === 'Help' ? 'Controls & Shortcuts' : panel} onClose={() => setPanel(null)}>
          {panel === 'Help' ? (
            <div className="shortcuts-list">
              <div className="shortcut-row"><kbd>F</kbd><span>Flip board orientation</span></div>
              <div className="shortcut-row"><kbd>1 – 6</kbd><span>Send arcade emote reactions</span></div>
              <div className="shortcut-row"><kbd>← / →</kbd><span>Step backward / forward in move history</span></div>
              <div className="shortcut-row"><kbd>Home / End</kbd><span>Jump to opening or live position</span></div>
              <div className="shortcut-row"><kbd>Right-Click</kbd><span>Highlight square · Right-drag draws golden arrow</span></div>
              <div className="shortcut-row"><kbd>Esc</kbd><span>Cancel queued blitz premove</span></div>
            </div>
          ) : panel === 'Game' ? (
            <div className="pair">{actions}</div>
          ) : panel === 'Emotes' ? (
            tray
          ) : (
            <>
              <p>
                {panel === 'Draw'
                  ? 'Withdraw your draw offer?'
                  : shared
                    ? (state.turn === 'w' ? 'White' : 'Black') + ' resigns.'
                    : 'Resigning gives this game to ' + rivalName + '.'}
              </p>
              <button className="primary" onClick={() => setPanel(null)}>
                Keep playing
              </button>
              {panel === 'Draw' && room ? (
                <button
                  className="soft"
                  onClick={() => {
                    friend.send('withdraw-draw', room.drawOfferId);
                    setPanel(null);
                  }}
                >
                  Withdraw offer
                </button>
              ) : (
                <button className="danger" onClick={confirm}>
                  Confirm resignation
                </button>
              )}
            </>
          )}
        </Dialog>
      )}
    </main>
  );
}
