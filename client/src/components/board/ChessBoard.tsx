import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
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
import { annotations, type MoveQuality } from '../../lib/moveQuality';
import { VoltBurst } from './VoltBurst';
import { MoveDashFx, getAnimatedDestSquares, type MoveAnimMode } from './MoveDashFx';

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
  pendingPromotion: PendingPromotion | null;
  activePopup: BoardPopupFx | null;
  shakeKey: number;
  pov3d?: boolean;
  reducedFx?: boolean;
  disabled?: boolean;
  allowedColors?: PieceColor[];
  onSelectSquare: (square: Square) => void;
  onAttemptMove: (from: Square, to: Square) => boolean;
  onConfirmPromotion: (piece: PromotionPiece) => void;
  onCancelPromotion: () => void;
  onClearSelection: () => void;
}

interface ActiveDrag {
  from: Square;
  piece: { color: PieceColor; type: PieceType };
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  isDragging: boolean;
  wasAlreadySelected: boolean;
  squareSize: number;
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

export function ChessBoard({
  boardPieces,
  turn,
  orientation,
  pieceSet,
  boardTheme = 'emerald',
  trailFx = 'cloud',
  selectedSquare,
  legalTargets,
  lastMove,
  grade,
  onFinishVolt,
  checkedKingSquare,
  checkmateFx = null,
  pendingPromotion,
  activePopup,
  shakeKey,
  pov3d = true,
  reducedFx = false,
  disabled = false,
  allowedColors = ['w', 'b'],
  onSelectSquare,
  onAttemptMove,
  onConfirmPromotion,
  onCancelPromotion,
  onClearSelection,
}: ChessBoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<ActiveDrag | null>(null);
  const [hoverSquare, setHoverSquare] = useState<Square | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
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

  const checkmateKingCoords = useMemo(() => {
    if (!checkmateFx) return null;
    return squareToGridCoords(checkmateFx.loserKingSquare, orientation);
  }, [checkmateFx, orientation]);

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

  useEffect(() => {
    if (!drag) return;

    const handlePointerMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;

      const dx = e.clientX - current.startX;
      const dy = e.clientY - current.startY;
      const exceeded = current.isDragging || Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX;

      const updated: ActiveDrag = {
        ...current,
        currentX: e.clientX,
        currentY: e.clientY,
        isDragging: exceeded,
      };
      dragRef.current = updated;
      setDrag(updated);

      if (exceeded) {
        setHoverSquare(pointToSquare(e.clientX, e.clientY));
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      setHoverSquare(null);

      if (!current) return;

      if (current.isDragging) {
        const dropSq = pointToSquare(e.clientX, e.clientY);
        if (dropSq && dropSq !== current.from) {
          lastDragDropRef.current = {
            from: current.from,
            to: dropSq,
            time: performance.now(),
          };
          onAttemptMove(current.from, dropSq);
        } else if (!dropSq) {
          onClearSelection();
        }
      } else if (current.wasAlreadySelected) {
        onClearSelection();
      }
    };

    const handleBlur = () => {
      dragRef.current = null;
      setDrag(null);
      setHoverSquare(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [Boolean(drag), onAttemptMove, onClearSelection, pointToSquare]);

  const handleSquarePointerDown = (square: Square, e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || pendingPromotion) return;

    if (e.button === 2) {
      onClearSelection();
      return;
    }
    if (e.button !== 0) return;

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

      const nextDrag: ActiveDrag = {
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
      setDrag(nextDrag);
      return;
    }

    onClearSelection();
  };

  return (
    <div
      key={shakeKey > 0 && !reducedFx ? `shake-${shakeKey}` : 'board-steady'}
      data-pov={pov3d ? '3d' : '2d'}
      className={`board-pov-stage relative select-none ${shakeKey > 0 && !reducedFx ? 'board-impact-shake' : ''}`}
    >
      <div className="duel-board relative" data-pieces={pieceSet} data-board-theme={boardTheme}>
        <div
          ref={boardRef}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (e.target !== boardRef.current) return;
            const sq = pointToSquare(e.clientX, e.clientY);
            if (sq) handleSquarePointerDown(sq, e);
          }}
          className="board-grid relative grid aspect-square w-full grid-cols-8 grid-rows-8 rounded-[4px] border border-[#3B2616] shadow-[inset_0_2px_6px_rgba(12,8,5,0.45)] touch-none"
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
              checkmateFx && !reducedFx && checkmateFx.loserKingSquare === square,
            );
            const isDragOrigin = Boolean(drag?.isDragging && drag.from === square);
            const isDragHover = Boolean(drag?.isDragging && hoverSquare === square);
            const isAnimHidden = animatedDestSquares.has(square);
            const isInteractivePiece =
              !disabled &&
              piece !== undefined &&
              piece.color === turn &&
              allowedColors.includes(piece.color);

            const showRankLabel = col === 0;
            const showFileLabel = row === 7;

            return (
              <div
                key={square}
                data-square={square}
                data-interactive={isInteractivePiece ? 'true' : undefined}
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
                  isInteractivePiece || targetInfo ? 'cursor-pointer' : 'cursor-default'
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
                  <div className="pointer-events-none absolute inset-0 bg-[#ffdc66] ring-3 ring-inset ring-[#bf7726]" />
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

                {/* Piece SVG */}
                {piece && (
                  <img
                    src={getPieceAssetPath(piece.color, piece.type, pieceSet)}
                    alt={`${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}`}
                    draggable={false}
                    className={`board-piece-img pointer-events-none relative z-20 h-[91%] w-[91%] select-none object-contain ${
                      piece.color === 'w'
                        ? pieceSet !== 'cburnett'
                          ? 'drop-shadow-[0_2px_2px_rgba(20,30,44,0.34)]'
                          : 'sepia-[0.16] brightness-[0.98] drop-shadow-[0_2px_2px_rgba(20,30,44,0.38)]'
                        : 'drop-shadow-[0_2px_3px_rgba(10,16,26,0.44)]'
                    } ${isDefeatedKing ? 'king-topple' : ''} ${isAnimHidden ? 'invisible' : isDragOrigin ? 'opacity-25' : 'opacity-100'}`}
                  />
                )}

                {isLastTo && grade && !onFinishVolt && !isAnimHidden && (
                  <b className={'square-grade board-popup-upright ' + grade}
                    role="img" aria-label={annotations[grade].label} title={annotations[grade].label}>
                    {annotations[grade].symbol}
                  </b>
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

          {/* Arcade Capture Shards */}
          <AnimatePresence>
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
                  <motion.span
                    key={i}
                    initial={{ x: 0, y: 0, scale: 1, opacity: 1, rotate: 0 }}
                    animate={{ x: s.dx, y: s.dy, scale: 0.4, opacity: 0, rotate: s.rot }}
                    transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 block h-2.5 w-3 rounded-[2px] bg-[#252D38] border border-[#FFE17A]/60"
                  />
                ))}
              </div>
            )}
          </AnimatePresence>

          {/* Checkmate Cinematic: Defeated King Shatter + CHECKMATE! Slam Banner */}
          <AnimatePresence>
            {checkmateFx && checkmateKingCoords && !reducedFx && (
              <>
                <div
                  key="cm-burst"
                  className="board-popup-upright pointer-events-none absolute z-30"
                  style={{
                    left: `${(checkmateKingCoords.col + 0.5) * 12.5}%`,
                    top: `${(checkmateKingCoords.row + 0.5) * 12.5}%`,
                  }}
                >
                  <motion.div
                    initial={{ scale: 0.25, opacity: 1 }}
                    animate={{ scale: 2.4, opacity: 0 }}
                    transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 h-24 w-24 rounded-full"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(255,245,180,0.98) 0%, rgba(255,184,48,0.75) 45%, rgba(221,53,93,0) 75%)',
                    }}
                  />
                  {SHARD_VECTORS.map((s, i) => (
                    <motion.span
                      key={i}
                      initial={{ x: 0, y: 0, scale: 1.2, opacity: 1, rotate: 0 }}
                      animate={{
                        x: s.dx * 1.55,
                        y: s.dy * 1.55,
                        scale: 0.3,
                        opacity: 0,
                        rotate: s.rot * 2,
                      }}
                      transition={{ duration: 0.78, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 block h-3 w-3.5 rounded-[3px] bg-[#FFD565] border-2 border-[#090F24]"
                    />
                  ))}
                </div>
                <motion.div
                  key="cm-banner"
                  initial={{ scale: 0.45, opacity: 0, rotate: -6 }}
                  animate={{ scale: 1, opacity: 1, rotate: -2 }}
                  exit={{ scale: 1.12, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                  className="checkmate-banner pointer-events-none absolute inset-0 z-40 flex items-center justify-center"
                >
                  <div className="checkmate-slam">
                    <span>CHECKMATE!</span>
                    <small>{checkmateFx.winner === 'w' ? 'White wins' : 'Black wins'}</small>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>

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

      {grade === 'brilliant' && onFinishVolt && lastMove && !activeMoveAnim && (
        <VoltBurst key={lastMove.ply} square={lastMove.to}
          piece={lastMove.promotion ?? lastMove.piece} pieceSet={pieceSet} onFinish={onFinishVolt} />
      )}

      {/* Floating Drag Ghost portaled to body so .board-pov-stage's CSS perspective never offsets position:fixed */}
      {drag?.isDragging &&
        typeof document !== 'undefined' &&
        createPortal(
          <img
            src={getPieceAssetPath(drag.piece.color, drag.piece.type, pieceSet)}
            alt="Dragging piece"
            draggable={false}
            className={`pointer-events-none fixed top-0 left-0 z-[9999] select-none object-contain drop-shadow-[0_14px_18px_rgba(7,12,22,0.65)] ${
              drag.piece.color === 'w' && pieceSet === 'cburnett'
                ? 'sepia-[0.16] brightness-[0.98]'
                : ''
            }`}
            style={{
              width: drag.squareSize * 1.06,
              height: drag.squareSize * 1.06,
              transform: `translate3d(${drag.currentX}px, ${drag.currentY}px, 0) translate(-50%, -50%) scale(1.08)`,
            }}
          />,
          document.body,
        )}
    </div>
  );
}
