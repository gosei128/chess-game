import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  getBoardSquares,
  getPieceAssetPath,
  gridCoordsToSquare,
  isLightSquare,
  squareToGridCoords,
  type BoardThemeId,
  type PendingPromotion,
  type PieceColor,
  type PieceType,
  type PromotionPiece,
  type Square,
  type TrailFxId,
} from '@arcade-chess/shared';
import type { BoardPieceCell, LastMoveInfo, LegalTargetInfo } from '../../hooks/useChessGame';
import { PromotionPicker } from './PromotionPicker';
import type { MoveQuality } from '../../lib/moveQuality';
import { MoveGradeBadge } from '../hud/MoveGradeBadge';
import type { RibbonHandle } from './RoyalRibbon';
import { MoveDashFx, getAnimatedDestSquares, type MoveAnimMode } from './MoveDashFx';
import { buildBoardArrowGeometry } from '../../lib/boardArrows';

const VoltBurst = lazy(() =>
  import('./VoltBurst').then((m) => ({ default: m.VoltBurst })),
);
const CheckmateFinisher = lazy(() =>
  import('./CheckmateFinisher').then((m) => ({ default: m.CheckmateFinisher })),
);
const RoyalRibbon = lazy(() =>
  import('./RoyalRibbon').then((m) => ({ default: m.RoyalRibbon })),
);

export interface BoardPopupFx {
  id: number;
  square: Square;
  label: string;
  variant: 'xp' | 'check' | 'tactic';
  isCapture?: boolean;
}

export interface CheckmateFxState {
  loserKingSquare: Square;
  winner: PieceColor;
  attackerSquare: Square;
  attackerPiece: PieceType;
  finisherActive?: boolean;
}

interface ChessBoardProps {
  boardPieces: Map<Square, BoardPieceCell>;
  turn: PieceColor;
  orientation: PieceColor;
  pieceSet: string;
  boardTheme?: BoardThemeId;
  trailFx?: TrailFxId;
  selectedSquare: Square | null;
  legalTargets: Map<Square, LegalTargetInfo>;
  lastMove: LastMoveInfo | null;
  grade?: MoveQuality;
  onFinishVolt?: () => void;
  checkedKingSquare: Square | null;
  checkmateFx?: CheckmateFxState | null;
  soundEnabled?: boolean;
  kingSpeaking?: boolean;
  onCheckmateImpact?: () => void;
  onFinishCheckmate?: (skipped?: boolean) => void;
  pendingPromotion: PendingPromotion | null;
  activePopup: BoardPopupFx | null;
  shakeKey: number;
  pov3d?: boolean;
  topEdgeSlot?: ReactNode;
  leftEdgeSlot?: ReactNode;
  reducedFx?: boolean;
  disabled?: boolean;
  allowedColors?: PieceColor[];
  allowPremove?: boolean;
  premove?: { from: Square; to: Square } | null;
  hintArrow?: { from: Square; to: Square } | null;
  /** Optional glowing golden star targets for Learn star-collection drills. */
  starSquares?: ReadonlySet<Square>;
  onQueuePremove?: (from: Square, to: Square) => void;
  onCancelPremove?: () => void;
  onSelectSquare: (square: Square) => void;
  onAttemptMove: (from: Square, to: Square) => boolean;
  onConfirmPromotion: (piece: PromotionPiece) => void;
  onCancelPromotion: () => void;
  onClearSelection: () => void;
}

interface ActiveDragState {
  from: Square;
  piece: { color: PieceColor; type: PieceType };
  isDragging: boolean;
  squareSize: number;
}

interface DragTracker extends ActiveDragState {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  wasAlreadySelected: boolean;
}

const DRAG_THRESHOLD_PX = 5;

const SHARD_VECTORS = [
  { dx: -44, dy: -26, rot: -42 },
  { dx: 42, dy: -32, rot: 54 },
  { dx: -38, dy: 24, rot: -65 },
  { dx: 46, dy: 18, rot: 38 },
  { dx: -16, dy: -46, rot: 25 },
  { dx: 24, dy: 40, rot: -30 },
];

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export const ChessBoard = memo(function ChessBoard({
  boardPieces,
  turn,
  orientation,
  pieceSet,
  boardTheme = 'ivory',
  trailFx = 'cloud',
  selectedSquare,
  legalTargets,
  lastMove,
  grade,
  onFinishVolt,
  checkedKingSquare,
  checkmateFx = null,
  soundEnabled = true,
  kingSpeaking = false,
  onCheckmateImpact,
  onFinishCheckmate,
  pendingPromotion,
  activePopup,
  shakeKey,
  pov3d = true,
  topEdgeSlot,
  leftEdgeSlot,
  reducedFx = false,
  disabled = false,
  allowedColors = ['w', 'b'],
  allowPremove = false,
  premove = null,
  hintArrow = null,
  starSquares,
  onQueuePremove,
  onCancelPremove,
  onSelectSquare,
  onAttemptMove,
  onConfirmPromotion,
  onCancelPromotion,
  onClearSelection,
}: ChessBoardProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const ribbonRef = useRef<RibbonHandle>(null);
  const ghostRef = useRef<HTMLImageElement | null>(null);
  const [drag, setDrag] = useState<ActiveDragState | null>(null);
  const [hoverSquare, setHoverSquare] = useState<Square | null>(null);
  const hoverSquareRef = useRef<Square | null>(null);
  const [premoveFrom, setPremoveFrom] = useState<Square | null>(null);
  const [markedSquares, setMarkedSquares] = useState<Set<Square>>(() => new Set());
  const [arrows, setArrows] = useState<Array<{ from: Square; to: Square }>>([]);
  const rightDragStartRef = useRef<Square | null>(null);
  const dragRef = useRef<DragTracker | null>(null);
  const lastDragDropRef = useRef<{ from: Square; to: Square; time: number } | null>(null);
  const lastAnimatedPlyRef = useRef<number>(lastMove?.ply ?? 0);
  const [activeMoveAnim, setActiveMoveAnim] = useState<{
    move: LastMoveInfo;
    mode: MoveAnimMode;
  } | null>(null);

  const squares = useMemo(() => getBoardSquares(orientation), [orientation]);

  useEffect(() => {
    if (!lastMove) {
      lastAnimatedPlyRef.current = 0;
      setActiveMoveAnim(null);
      return;
    }
    setMarkedSquares(new Set());
    setArrows([]);
    setPremoveFrom(null);
    if (lastMove.ply === lastAnimatedPlyRef.current) return;
    lastAnimatedPlyRef.current = lastMove.ply;

    if (reducedFx || prefersReducedMotion()) {
      setActiveMoveAnim(null);
      return;
    }

    const recentDrop = lastDragDropRef.current;
    const isDragDrop =
      recentDrop !== null &&
      recentDrop.from === lastMove.from &&
      recentDrop.to === lastMove.to &&
      performance.now() - recentDrop.time < 750;
    lastDragDropRef.current = null;

    setActiveMoveAnim({
      move: lastMove,
      mode: isDragDrop ? 'drop-only' : 'full-dash',
    });
  }, [lastMove, reducedFx]);

  const handleMoveAnimComplete = useCallback((completedPly: number) => {
    setActiveMoveAnim((current) => (current?.move.ply === completedPly ? null : current));
  }, []);

  const animatedDestSquares = useMemo(() => {
    if (!activeMoveAnim) return new Set<Square>();
    return new Set(getAnimatedDestSquares(activeMoveAnim.move));
  }, [activeMoveAnim]);

  const popupCoords = useMemo(() => {
    if (!activePopup) return null;
    return squareToGridCoords(activePopup.square, orientation);
  }, [activePopup, orientation]);

  const pointToSquare = useCallback(
    (clientX: number, clientY: number): Square | null => {
      const el = boardRef.current;
      if (!el) return null;

      // Accurate 3D perspective hit-testing via DOM element projection
      if (typeof document.elementsFromPoint === 'function') {
        const hits = document.elementsFromPoint(clientX, clientY);
        for (const hit of hits) {
          const sqEl = (hit as HTMLElement).closest?.('[data-square]') as HTMLElement | null;
          if (sqEl && el.contains(sqEl) && sqEl.dataset.square) {
            return sqEl.dataset.square as Square;
          }
        }

        // If the pointer is inside the projected board grid (e.g. on a subpixel seam
        // between squares in 3D POV), resolve the nearest square cell directly.
        if (hits.includes(el)) {
          const squareEls = el.querySelectorAll<HTMLElement>('[data-square]');
          let bestSquare: Square | null = null;
          let bestDistSq = Number.POSITIVE_INFINITY;
          for (const sqEl of squareEls) {
            const r = sqEl.getBoundingClientRect();
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            const distSq = (clientX - cx) ** 2 + (clientY - cy) ** 2;
            if (distSq < bestDistSq) {
              bestDistSq = distSq;
              bestSquare = (sqEl.dataset.square as Square) ?? null;
            }
          }
          if (bestSquare) return bestSquare;
        }

        // In 3D POV mode, do not fall back to the axis-aligned 2D bounding box when
        // outside the perspective trapezoid.
        if (pov3d) return null;
      }

      const rect = el.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      const col = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
      const row = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
      return gridCoordsToSquare(row, col, orientation);
    },
    [orientation, pov3d],
  );

  const dragActive = drag !== null;

  useEffect(() => {
    if (!dragActive) return;

    let rafId: number | null = null;
    let latestX = dragRef.current?.currentX ?? 0;
    let latestY = dragRef.current?.currentY ?? 0;

    // Cache square geometry once at drag start so pointermove performs zero DOM hit-testing.
    interface CachedCell {
      sq: Square;
      left: number;
      right: number;
      top: number;
      bottom: number;
      cx: number;
      cy: number;
    }
    let cachedRect: DOMRect | null = null;
    let cachedCells: CachedCell[] | null = null;

    const ensureHitCache = () => {
      const el = boardRef.current;
      if (!el) return;
      if (!pov3d) {
        if (!cachedRect) cachedRect = el.getBoundingClientRect();
        return;
      }
      if (!cachedCells) {
        cachedRect = el.getBoundingClientRect();
        const nodes = el.querySelectorAll<HTMLElement>('[data-square]');
        const cells: CachedCell[] = [];
        for (const node of nodes) {
          const sq = node.dataset.square as Square | undefined;
          if (!sq) continue;
          const r = node.getBoundingClientRect();
          cells.push({
            sq,
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
            cx: r.left + r.width / 2,
            cy: r.top + r.height / 2,
          });
        }
        cachedCells = cells;
      }
    };

    const fastPointToSquare = (clientX: number, clientY: number): Square | null => {
      ensureHitCache();
      if (!cachedRect) return pointToSquare(clientX, clientY);
      if (
        clientX < cachedRect.left ||
        clientX > cachedRect.right ||
        clientY < cachedRect.top ||
        clientY > cachedRect.bottom
      ) {
        return null;
      }
      if (!pov3d) {
        const col = Math.min(7, Math.max(0, Math.floor(((clientX - cachedRect.left) / cachedRect.width) * 8)));
        const row = Math.min(7, Math.max(0, Math.floor(((clientY - cachedRect.top) / cachedRect.height) * 8)));
        return gridCoordsToSquare(row, col, orientation);
      }
      if (!cachedCells || cachedCells.length === 0) return pointToSquare(clientX, clientY);
      let bestSq: Square | null = null;
      let bestDistSq = Number.POSITIVE_INFINITY;
      for (let i = 0; i < cachedCells.length; i++) {
        const c = cachedCells[i];
        if (clientX >= c.left && clientX <= c.right && clientY >= c.top && clientY <= c.bottom) {
          const d = (clientX - c.cx) ** 2 + (clientY - c.cy) ** 2;
          if (d < bestDistSq) {
            bestDistSq = d;
            bestSq = c.sq;
          }
        }
      }
      return bestSq;
    };

    const flushDragFrame = () => {
      rafId = null;
      const current = dragRef.current;
      if (!current || !current.isDragging) return;

      if (ghostRef.current) {
        ghostRef.current.style.transform = `translate3d(${latestX}px, ${latestY}px, 0) translate(-50%, -50%) scale(1.08)`;
      }

      const nextHover = fastPointToSquare(latestX, latestY);
      if (nextHover !== hoverSquareRef.current) {
        hoverSquareRef.current = nextHover;
        setHoverSquare(nextHover);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;

      latestX = e.clientX;
      latestY = e.clientY;
      current.currentX = latestX;
      current.currentY = latestY;

      if (!current.isDragging) {
        const dx = latestX - current.startX;
        const dy = latestY - current.startY;
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        current.isDragging = true;
        setDrag({
          from: current.from,
          piece: current.piece,
          isDragging: true,
          squareSize: current.squareSize,
        });
      }

      if (ghostRef.current) {
        ghostRef.current.style.transform = `translate3d(${latestX}px, ${latestY}px, 0) translate(-50%, -50%) scale(1.08)`;
      }

      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushDragFrame);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      const current = dragRef.current;
      dragRef.current = null;
      hoverSquareRef.current = null;
      setDrag(null);
      setHoverSquare(null);

      if (!current) return;

      if (current.isDragging) {
        const dropSq = pointToSquare(e.clientX, e.clientY);
        if (dropSq && dropSq !== current.from) {
          if (current.piece.color !== turn && allowPremove && onQueuePremove) {
            setPremoveFrom(null);
            onQueuePremove(current.from, dropSq);
          } else {
            lastDragDropRef.current = {
              from: current.from,
              to: dropSq,
              time: performance.now(),
            };
            onAttemptMove(current.from, dropSq);
          }
        } else if (!dropSq) {
          onClearSelection();
          setPremoveFrom(null);
        }
      } else if (current.wasAlreadySelected) {
        onClearSelection();
        setPremoveFrom(null);
      }
    };

    const handleBlur = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      dragRef.current = null;
      hoverSquareRef.current = null;
      setDrag(null);
      setHoverSquare(null);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [dragActive, allowPremove, onAttemptMove, onClearSelection, onQueuePremove, orientation, pointToSquare, pov3d, turn]);

  // Right-click square highlighting & right-drag tactical arrows
  useEffect(() => {
    const onRightUp = (e: PointerEvent) => {
      if (e.button !== 2) return;
      const startSq = rightDragStartRef.current;
      rightDragStartRef.current = null;
      if (!startSq) return;
      const endSq = pointToSquare(e.clientX, e.clientY);
      if (!endSq) return;

      if (endSq === startSq) {
        setMarkedSquares((prev) => {
          const next = new Set(prev);
          if (next.has(startSq)) next.delete(startSq);
          else next.add(startSq);
          return next;
        });
      } else {
        setArrows((prev) => {
          const exists = prev.some((a) => a.from === startSq && a.to === endSq);
          return exists
            ? prev.filter((a) => !(a.from === startSq && a.to === endSq))
            : [...prev, { from: startSq, to: endSq }];
        });
      }
    };
    window.addEventListener('pointerup', onRightUp);
    return () => window.removeEventListener('pointerup', onRightUp);
  }, [pointToSquare]);

  const handleSquarePointerDown = (square: Square, e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || pendingPromotion) return;

    if (e.button === 2) {
      e.preventDefault();
      onClearSelection();
      setPremoveFrom(null);
      onCancelPremove?.();
      rightDragStartRef.current = square;
      return;
    }
    if (e.button !== 0) return;

    // Left-click clears right-click highlights/arrows
    if (markedSquares.size > 0) setMarkedSquares(new Set());
    if (arrows.length > 0) setArrows([]);

    // Premove click/drag flow while waiting for opponent's turn
    const waitingForOpponent = allowPremove && !allowedColors.includes(turn);
    if (waitingForOpponent && onQueuePremove) {
      const piece = boardPieces.get(square);
      if (premoveFrom && premoveFrom !== square) {
        e.preventDefault();
        onQueuePremove(premoveFrom, square);
        setPremoveFrom(null);
        return;
      }
      if (piece && allowedColors.includes(piece.color)) {
        e.preventDefault();
        const wasAlreadySelected = premoveFrom === square;
        setPremoveFrom(wasAlreadySelected ? null : square);
        const rect = boardRef.current?.getBoundingClientRect();
        const squareSize = rect ? rect.width / 8 : 72;
        const nextDrag: DragTracker = {
          from: square,
          piece,
          startX: e.clientX,
          startY: e.clientY,
          currentX: e.clientX,
          currentY: e.clientY,
          isDragging: false,
          wasAlreadySelected,
          squareSize,
        };
        dragRef.current = nextDrag;
        setDrag({
          from: square,
          piece,
          isDragging: false,
          squareSize,
        });
        return;
      }
      setPremoveFrom(null);
      onCancelPremove?.();
      return;
    }

    if (selectedSquare && legalTargets.has(square)) {
      e.preventDefault();
      onAttemptMove(selectedSquare, square);
      return;
    }

    const piece = boardPieces.get(square);
    const canPickPiece =
      piece !== undefined && piece.color === turn && allowedColors.includes(piece.color);

    if (canPickPiece) {
      e.preventDefault();
      const wasAlreadySelected = selectedSquare === square;
      if (!wasAlreadySelected) {
        onSelectSquare(square);
      }

      const rect = boardRef.current?.getBoundingClientRect();
      const squareSize = rect ? rect.width / 8 : 72;

      const nextDrag: DragTracker = {
        from: square,
        piece,
        startX: e.clientX,
        startY: e.clientY,
        currentX: e.clientX,
        currentY: e.clientY,
        isDragging: false,
        wasAlreadySelected,
        squareSize,
      };
      dragRef.current = nextDrag;
      setDrag({
        from: square,
        piece,
        isDragging: false,
        squareSize,
      });
      return;
    }

    onClearSelection();
  };

  useEffect(() => {
    const active = Boolean(drag?.isDragging);
    document.body.classList.toggle('dragging-piece', active);
    return () => {
      document.body.classList.remove('dragging-piece');
    };
  }, [drag?.isDragging]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || shakeKey <= 0 || reducedFx) return;
    el.classList.remove('board-impact-shake');
    const clear = () => el.classList.remove('board-impact-shake');
    const raf = window.requestAnimationFrame(() => {
      el.classList.add('board-impact-shake');
      el.addEventListener('animationend', clear, { once: true });
    });
    return () => {
      window.cancelAnimationFrame(raf);
      el.removeEventListener('animationend', clear);
    };
  }, [shakeKey, reducedFx]);

  return (
    <div
      ref={stageRef}
      data-pov={pov3d ? '3d' : '2d'}
      className="board-pov-stage relative select-none"
    >
      <div className="duel-board relative" data-pieces={pieceSet} data-board-theme={boardTheme}>
        {topEdgeSlot}
        {leftEdgeSlot}
        <div
          ref={boardRef}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (e.target !== boardRef.current) return;
            const sq = pointToSquare(e.clientX, e.clientY);
            if (sq) handleSquarePointerDown(sq, e);
          }}
          className="board-grid relative grid aspect-square w-full grid-cols-8 grid-rows-8 rounded-[4px] touch-none"
        >
          {squares.map((square, index) => {
            const row = Math.floor(index / 8);
            const col = index % 8;
            const light = isLightSquare(square);
            const piece = boardPieces.get(square);
            const isSelected = selectedSquare === square;
            const targetInfo = legalTargets.get(square);
            const isLastFrom = lastMove?.from === square;
            const isLastTo = lastMove?.to === square;
            const isCheckedKing = checkedKingSquare === square;
            const isDefeatedKing = Boolean(
              checkmateFx &&
                !reducedFx &&
                !checkmateFx.finisherActive &&
                checkmateFx.loserKingSquare === square,
            );
            const isDragOrigin = Boolean(drag?.isDragging && drag.from === square);
            const isDragHover = Boolean(drag?.isDragging && hoverSquare === square);
            const isAnimHidden = animatedDestSquares.has(square);
            const isInteractivePiece =
              !disabled &&
              piece !== undefined &&
              allowedColors.includes(piece.color) &&
              (piece.color === turn || allowPremove);
            const isMarked = markedSquares.has(square);
            const isPremoveSq =
              premoveFrom === square || premove?.from === square || premove?.to === square;

            const showRankLabel = col === 0;
            const showFileLabel = row === 7;

            return (
              <div
                key={square}
                data-square={square}
                data-interactive={isInteractivePiece ? 'true' : undefined}
                data-target={targetInfo ? 'true' : undefined}
                style={pov3d ? { zIndex: 10 + row } : undefined}
                role="button"
                tabIndex={isInteractivePiece || targetInfo ? 0 : -1}
                aria-label={
                  square +
                  (piece ? ' ' + (piece.color === 'w' ? 'White ' : 'Black ') + piece.type : '')
                }
                aria-pressed={isSelected}
                onClick={(e) => {
                  // Screen readers may synthesize clicks without pointer events.
                  if (
                    e.detail === 0 &&
                    !disabled &&
                    !pendingPromotion &&
                    (isInteractivePiece || targetInfo)
                  )
                    onSelectSquare(square);
                }}
                onKeyDown={(e) => {
                  if (
                    (e.key === 'Enter' || e.key === ' ') &&
                    !disabled &&
                    !pendingPromotion &&
                    (isInteractivePiece || targetInfo)
                  ) {
                    e.preventDefault();
                    onSelectSquare(square);
                  }
                }}
                onPointerDown={(e) => handleSquarePointerDown(square, e)}
                className={`board-sq relative flex items-center justify-center ${
                  isInteractivePiece ? 'cursor-grab' : targetInfo ? 'cursor-pointer' : 'cursor-default'
                } ${light ? 'sq-light' : 'sq-dark'}`}
              >
                {/* Warm golden highlight on last move squares */}
                {(isLastFrom || isLastTo) && (
                  <div
                    className={`pointer-events-none absolute inset-0 ${
                      isLastTo ? 'bg-[#FAD052]/40' : light ? 'bg-[#FAD052]/26' : 'bg-[#FAD052]/24'
                    }`}
                  />
                )}

                {/* Selected piece square */}
                {isSelected && (
                  <div className="pointer-events-none absolute inset-0 bg-[#FFE066] ring-3 ring-inset ring-[#bf7726]" />
                )}

                {/* Queued premove highlight */}
                {isPremoveSq && (
                  <div className="pointer-events-none absolute inset-0 bg-[#ff6b4a]/45 ring-2 ring-inset ring-[#ffd565]" />
                )}

                {/* Right-click tactical highlight */}
                {isMarked && (
                  <div className="pointer-events-none absolute inset-0 bg-[#ff4f6e]/48 ring-2 ring-inset ring-[#ff9fb0]" />
                )}

                {/* Pulsing crimson check highlight */}
                {isCheckedKing && (
                  <div className="square-in-check pointer-events-none absolute inset-0" />
                )}

                {/* Drag hover target ring */}
                {isDragHover && (
                  <div
                    className={`pointer-events-none absolute inset-0 z-10 ring-3 ring-inset ${
                      targetInfo ? 'ring-[#FFE37A] bg-[#FAD052]/25' : 'ring-white/60'
                    }`}
                  />
                )}

                {/* Legal target dot */}
                {targetInfo && !targetInfo.isCapture && (
                  <div className="pointer-events-none z-10 h-[28%] w-[28%] rounded-full bg-[#123039]/40" />
                )}

                {/* Legal capture ring */}
                {targetInfo && targetInfo.isCapture && (
                  <div className="pointer-events-none absolute inset-[6%] z-10 rounded-full border-[4px] sm:border-[5px] border-[#9d3535]/80" />
                )}

                {/* Learn Star-Collection Target */}
                {starSquares?.has(square) && (
                  <span
                    className={`learn-star-target pointer-events-none absolute inset-0 flex items-center justify-center ${
                      piece ? 'z-25 scale-75 -translate-y-[18%]' : 'z-15'
                    }`}
                    aria-label={`Star target on ${square}`}
                  >
                    <svg viewBox="0 0 40 40" className="h-[64%] w-[64%] drop-shadow-[0_3px_0_#C98A00]" aria-hidden="true">
                      <path
                        d="M20 4.5l4.6 9.3 10.3 1.5-7.45 7.25 1.76 10.25L20 27.95 10.79 32.8l1.76-10.25L5.1 15.3l10.3-1.5L20 4.5z"
                        fill="#FFD233"
                        stroke="#8A5700"
                        strokeWidth="2.6"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M18.6 9.8l-1.9 4.5-4.7.8"
                        fill="none"
                        stroke="#FFF8D6"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                )}

                {/* Piece SVG */}
                {piece && (
                  <img
                    src={getPieceAssetPath(piece.color, piece.type, pieceSet)}
                    data-color={piece.color}
                    alt={`${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}`}
                    draggable={false}
                    className={`board-piece-img pointer-events-none relative z-20 h-[91%] w-[91%] select-none object-contain ${
                      piece.color === 'w' && pieceSet === 'cburnett'
                        ? 'sepia-[0.16] brightness-[0.98]'
                        : ''
                    } ${isDefeatedKing ? 'king-topple' : ''} ${isAnimHidden ? 'invisible' : isDragOrigin ? 'opacity-25' : 'opacity-100'}`}
                  />
                )}

                {/* Crisp Board Coordinates */}
                {showRankLabel && (
                  <span
                    className={`sq-coord pointer-events-none absolute top-0.5 left-0.5 z-30 font-mono-code text-[10px] font-bold leading-none ${
                      light ? 'coord-light' : 'coord-dark'
                    }`}
                  >
                    {square[1]}
                  </span>
                )}
                {showFileLabel && (
                  <span
                    className={`sq-coord pointer-events-none absolute right-0.5 bottom-0.5 z-30 font-mono-code text-[10px] font-bold leading-none ${
                      light ? 'coord-light' : 'coord-dark'
                    }`}
                  >
                    {square[0]}
                  </span>
                )}
              </div>
            );
          })}

          {/* Move Grade Die-Cut Sticker Overlay (rendered above all squares & 3D pieces) */}
          {lastMove && grade && !onFinishVolt && !animatedDestSquares.has(lastMove.to) && (() => {
            const coords = squareToGridCoords(lastMove.to, orientation);
            return (
              <div
                className="square-grade-anchor pointer-events-none absolute"
                style={{
                  left: `${coords.col * 12.5}%`,
                  top: `${coords.row * 12.5}%`,
                  width: '12.5%',
                  height: '12.5%',
                  zIndex: 60,
                  transformStyle: pov3d ? 'preserve-3d' : undefined,
                  transform: pov3d ? 'translateZ(52px)' : undefined,
                }}
              >
                <MoveGradeBadge
                  key={`${lastMove.ply}-${grade}`}
                  grade={grade}
                  variant="board"
                  animated={!reducedFx}
                  pov3d={pov3d}
                />
              </div>
            );
          })()}

          {/* Cloud Poof Cartoon Dash & Smoke FX Layer (replaces static move arrow) */}
          {activeMoveAnim && !reducedFx && (
            <MoveDashFx
              key={activeMoveAnim.move.ply}
              move={activeMoveAnim.move}
              mode={activeMoveAnim.mode}
              orientation={orientation}
              pieceSet={pieceSet}
              trailFx={trailFx}
              pov3d={pov3d}
              onComplete={handleMoveAnimComplete}
            />
          )}

          {/* Arcade Capture Shards (GPU-composited CSS keyframes) */}
          {activePopup && popupCoords && activePopup.isCapture && !reducedFx && (
            <div
              key={activePopup.id}
              className="board-popup-upright pointer-events-none absolute z-30"
              style={{
                left: `${(popupCoords.col + 0.5) * 12.5}%`,
                top: `${(popupCoords.row + 0.5) * 12.5}%`,
              }}
            >
              {SHARD_VECTORS.map((s, i) => (
                <span
                  key={i}
                  style={
                    {
                      '--dx': `${s.dx}px`,
                      '--dy': `${s.dy}px`,
                      '--rot': `${s.rot}deg`,
                    } as CSSProperties
                  }
                  className="capture-shard absolute block h-2.5 w-3 rounded-[2px] bg-[#252D38] border border-[#FFE17A]/60"
                />
              ))}
            </div>
          )}

          {/* Smooth tactical annotation arrows + Emerald coach / Best-Move arrow (L-shaped for Knights) */}
          {(arrows.length > 0 || hintArrow) && (
            <svg
              className="board-arrows-svg pointer-events-none absolute inset-0 z-[28] h-full w-full"
              viewBox="0 0 800 800"
              shapeRendering="geometricPrecision"
              aria-hidden="true"
            >
              <defs>
                <filter id="board-arrow-shadow" x="-15%" y="-15%" width="130%" height="130%">
                  <feDropShadow
                    dx="0"
                    dy="3.5"
                    stdDeviation="3"
                    floodColor="#060c1f"
                    floodOpacity="0.42"
                  />
                </filter>
              </defs>
              {[
                ...(hintArrow ? [{ ...hintArrow, kind: 'hint' as const }] : []),
                ...arrows.map((a) => ({ ...a, kind: 'user' as const })),
              ].map((arrow) => {
                const geom = buildBoardArrowGeometry(arrow.from, arrow.to, orientation);
                const isHint = arrow.kind === 'hint';
                const fillColor = isHint ? '#5df26f' : '#ffd65a';
                const outlineColor = isHint ? '#0a2915' : '#181a2e';
                return (
                  <g
                    key={`${arrow.kind}-${arrow.from}-${arrow.to}`}
                    data-arrow-shape={geom.isKnight ? 'knight-l' : 'straight'}
                    opacity={isHint ? 0.93 : 0.9}
                    filter="url(#board-arrow-shadow)"
                  >
                    {/* Crisp rounded outer rim painted behind fill so shaft & head merge seamlessly */}
                    <path
                      d={geom.shaftPath}
                      fill="none"
                      stroke={outlineColor}
                      strokeWidth="22"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={geom.headPath}
                      fill={outlineColor}
                      stroke={outlineColor}
                      strokeWidth="5.5"
                      strokeLinejoin="round"
                    />
                    {/* Smooth vibrant fill layer */}
                    <path
                      d={geom.shaftPath}
                      fill="none"
                      stroke={fillColor}
                      strokeWidth="16.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={geom.headPath}
                      fill={fillColor}
                      stroke={fillColor}
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                    {/* Subtle glossy sheen along the arrow centerline */}
                    <path
                      d={geom.sheenPath}
                      fill="none"
                      stroke="rgba(255,255,255,0.34)"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}
            </svg>
          )}

          {pendingPromotion && (
            <PromotionPicker
              pending={pendingPromotion}
              orientation={orientation}
              pieceSet={pieceSet}
              onSelect={onConfirmPromotion}
              onCancel={onCancelPromotion}
            />
          )}
        </div>
      </div>

      <Suspense fallback={null}>
        {checkmateFx && !reducedFx && (
          <RoyalRibbon
            key={`${checkmateFx.winner}-${checkmateFx.attackerPiece}-${checkmateFx.loserKingSquare}`}
            ref={ribbonRef}
            winner={checkmateFx.winner}
            piece={checkmateFx.attackerPiece}
            settled={!checkmateFx.finisherActive}
          />
        )}

        {checkmateFx &&
          checkmateFx.finisherActive &&
          !reducedFx &&
          !activeMoveAnim &&
          onFinishCheckmate && (
            <CheckmateFinisher
              key={`${checkmateFx.attackerSquare}-${checkmateFx.loserKingSquare}-${checkmateFx.attackerPiece}`}
              attackerSquare={checkmateFx.attackerSquare}
              attackerPiece={checkmateFx.attackerPiece}
              loserKingSquare={checkmateFx.loserKingSquare}
              winner={checkmateFx.winner}
              pov3d={pov3d}
              soundEnabled={soundEnabled}
              kingSpeaking={kingSpeaking}
              onImpact={onCheckmateImpact}
              ribbonRef={ribbonRef}
              onFinish={onFinishCheckmate}
            />
          )}

        {grade === 'brilliant' &&
          onFinishVolt &&
          lastMove &&
          !activeMoveAnim &&
          !checkmateFx?.finisherActive && (
            <VoltBurst
              key={lastMove.ply}
              square={lastMove.to}
              piece={lastMove.promotion ?? lastMove.piece}
              pieceSet={pieceSet}
              onFinish={onFinishVolt}
            />
          )}
      </Suspense>

      {/* Floating Drag Ghost portaled to body so .board-pov-stage's CSS perspective never offsets position:fixed */}
      {drag?.isDragging &&
        typeof document !== 'undefined' &&
        createPortal(
          <img
            ref={ghostRef}
            src={getPieceAssetPath(drag.piece.color, drag.piece.type, pieceSet)}
            alt="Dragging piece"
            draggable={false}
            className={`pointer-events-none fixed top-0 left-0 z-[9999] select-none object-contain will-change-transform drop-shadow-[0_14px_18px_rgba(7,12,22,0.65)] ${
              drag.piece.color === 'w' && pieceSet === 'cburnett'
                ? 'sepia-[0.16] brightness-[0.98]'
                : ''
            }`}
            style={{
              width: drag.squareSize * 1.06,
              height: drag.squareSize * 1.06,
              transform: `translate3d(${dragRef.current?.currentX ?? 0}px, ${dragRef.current?.currentY ?? 0}px, 0) translate(-50%, -50%) scale(1.08)`,
            }}
          />,
          document.body,
        )}
    </div>
  );
});
