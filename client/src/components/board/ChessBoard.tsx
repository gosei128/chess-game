import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  getBoardSquares,
  getPieceAssetPath,
  gridCoordsToSquare,
  isLightSquare,
  squareToGridCoords,
  type PendingPromotion,
  type PieceColor,
  type PieceType,
  type PromotionPiece,
  type Square,
} from '@arcade-chess/shared';
import type { BoardPieceCell, LastMoveInfo, LegalTargetInfo } from '../../hooks/useChessGame';
import { PromotionPicker } from './PromotionPicker';

export interface BoardPopupFx {
  id: number;
  square: Square;
  label: string;
  variant: 'xp' | 'check' | 'tactic';
  isCapture?: boolean;
}

interface ChessBoardProps {
  boardPieces: Map<Square, BoardPieceCell>;
  turn: PieceColor;
  orientation: PieceColor;
  pieceSet: string;
  selectedSquare: Square | null;
  legalTargets: Map<Square, LegalTargetInfo>;
  lastMove: LastMoveInfo | null;
  checkedKingSquare: Square | null;
  pendingPromotion: PendingPromotion | null;
  activePopup: BoardPopupFx | null;
  shakeKey: number;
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

function buildMoveTrailPath(
  from: Square,
  to: Square,
  piece: PieceType,
  orientation: PieceColor,
): { pathD: string; arrowPoints: string } {
  const f = squareToGridCoords(from, orientation);
  const t = squareToGridCoords(to, orientation);

  const fx = (f.col + 0.5) * 100;
  const fy = (f.row + 0.5) * 100;
  const tx = (t.col + 0.5) * 100;
  const ty = (t.row + 0.5) * 100;

  // Shorten endpoint slightly so arrowhead sits cleanly beneath the landing piece
  const headInset = 24;

  if (piece === 'n') {
    // Rounded 90-degree L-path (vertical leg first if vertical span is larger, else horizontal first)
    const verticalFirst = Math.abs(ty - fy) >= Math.abs(tx - fx);
    const cornerX = verticalFirst ? fx : tx;
    const cornerY = verticalFirst ? ty : fy;

    const r = 20;
    const dx1 = Math.sign(cornerX - fx);
    const dy1 = Math.sign(cornerY - fy);
    const dx2 = Math.sign(tx - cornerX);
    const dy2 = Math.sign(ty - cornerY);

    const endX = tx - dx2 * headInset;
    const endY = ty - dy2 * headInset;

    const p1x = cornerX - dx1 * r;
    const p1y = cornerY - dy1 * r;
    const p2x = cornerX + dx2 * r;
    const p2y = cornerY + dy2 * r;

    const pathD = `M ${fx} ${fy} L ${p1x} ${p1y} Q ${cornerX} ${cornerY} ${p2x} ${p2y} L ${endX} ${endY}`;

    // Arrowhead pointing along (dx2, dy2)
    const tipX = tx - dx2 * 10;
    const tipY = ty - dy2 * 10;
    const baseX = tipX - dx2 * 22;
    const baseY = tipY - dy2 * 22;
    const px = -dy2 * 15;
    const py = dx2 * 15;

    return {
      pathD,
      arrowPoints: `${tipX},${tipY} ${baseX + px},${baseY + py} ${baseX - px},${baseY - py}`,
    };
  }

  const dx = tx - fx;
  const dy = ty - fy;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;

  const endX = tx - ux * headInset;
  const endY = ty - uy * headInset;
  const tipX = tx - ux * 8;
  const tipY = ty - uy * 8;
  const baseX = tipX - ux * 22;
  const baseY = tipY - uy * 22;
  const px = -uy * 15;
  const py = ux * 15;

  return {
    pathD: `M ${fx} ${fy} L ${endX} ${endY}`,
    arrowPoints: `${tipX},${tipY} ${baseX + px},${baseY + py} ${baseX - px},${baseY - py}`,
  };
}

export function ChessBoard({
  boardPieces,
  turn,
  orientation,
  pieceSet,
  selectedSquare,
  legalTargets,
  lastMove,
  checkedKingSquare,
  pendingPromotion,
  activePopup,
  shakeKey,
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

  const squares = useMemo(() => getBoardSquares(orientation), [orientation]);

  const moveTrail = useMemo(() => {
    if (!lastMove) return null;
    return buildMoveTrailPath(lastMove.from, lastMove.to, lastMove.piece, orientation);
  }, [lastMove, orientation]);

  const popupCoords = useMemo(() => {
    if (!activePopup) return null;
    return squareToGridCoords(activePopup.square, orientation);
  }, [activePopup, orientation]);

  const pointToSquare = useCallback(
    (clientX: number, clientY: number): Square | null => {
      const el = boardRef.current;
      if (!el) return null;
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
    [orientation],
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
          onAttemptMove(current.from, dropSq);
        } else if (!dropSq) {
          onClearSelection();
        }
      } else if (current.wasAlreadySelected) {
        onClearSelection();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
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
      className={`relative select-none ${shakeKey > 0 && !reducedFx ? 'board-impact-shake' : ''}`}
    >
      <div className="duel-board relative">
        <div
          ref={boardRef}
          onContextMenu={(e) => e.preventDefault()}
          className="relative grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-[4px] border border-[#3B2616] shadow-[inset_0_2px_6px_rgba(12,8,5,0.45)] touch-none"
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
            const isDragOrigin = Boolean(drag?.isDragging && drag.from === square);
            const isDragHover = Boolean(drag?.isDragging && hoverSquare === square);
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
                className={`relative flex items-center justify-center ${
                  isInteractivePiece || targetInfo ? 'cursor-pointer' : 'cursor-default'
                } ${light ? 'bg-[#fff1d6]' : 'bg-[#609888]'}`}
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
                    className={`pointer-events-none relative z-20 h-[91%] w-[91%] select-none object-contain transition-opacity duration-75 ${
                      piece.color === 'w'
                        ? 'sepia-[0.16] brightness-[0.98] drop-shadow-[0_2px_2px_rgba(20,30,44,0.38)]'
                        : 'drop-shadow-[0_2px_3px_rgba(10,16,26,0.48)]'
                    } ${isDragOrigin ? 'opacity-25' : 'opacity-100'}`}
                  />
                )}

                {/* Crisp Board Coordinates */}
                {showRankLabel && (
                  <span
                    className={`pointer-events-none absolute top-0.5 left-0.5 z-30 font-mono-code text-[10px] font-bold leading-none ${
                      light ? 'text-[#3F7A65]' : 'text-[#EDE7DA]'
                    }`}
                  >
                    {square[1]}
                  </span>
                )}
                {showFileLabel && (
                  <span
                    className={`pointer-events-none absolute right-0.5 bottom-0.5 z-30 font-mono-code text-[10px] font-bold leading-none ${
                      light ? 'text-[#3F7A65]' : 'text-[#EDE7DA]'
                    }`}
                  >
                    {square[0]}
                  </span>
                )}
              </div>
            );
          })}

          {/* Glowing Golden Move Path Arrow Overlay (sits under pieces z-15 so pieces stay readable) */}
          {moveTrail && !reducedFx && (
            <svg
              key={lastMove?.ply}
              viewBox="0 0 800 800"
              className="pointer-events-none absolute inset-0 z-15 h-full w-full trail"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="arcadeMoveGold" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFE98A" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#F5A623" stopOpacity="0.96" />
                </linearGradient>
                <filter id="goldTrailGlow" x="-25%" y="-25%" width="150%" height="150%">
                  <feGaussianBlur stdDeviation="7" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {/* Soft outer aura */}
              <path
                d={moveTrail.pathD}
                fill="none"
                stroke="#FDE047"
                strokeWidth="22"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.34"
                filter={reducedFx ? undefined : 'url(#goldTrailGlow)'}
              />
              {/* Crisp golden shaft */}
              <path
                d={moveTrail.pathD}
                fill="none"
                stroke="url(#arcadeMoveGold)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Inner highlight core */}
              <path
                d={moveTrail.pathD}
                fill="none"
                stroke="#FFF7CC"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.85"
              />
              {/* Arrowhead */}
              <polygon
                points={moveTrail.arrowPoints}
                fill="#FFE066"
                stroke="#D48414"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </svg>
          )}

          {/* Arcade Capture Burst + Floating +10 XP / Tactical Callout */}
          <AnimatePresence>
            {activePopup && popupCoords && (
              <div
                key={activePopup.id}
                className="pointer-events-none absolute z-30"
                style={{
                  left: `${(popupCoords.col + 0.5) * 12.5}%`,
                  top: `${(popupCoords.row + 0.5) * 12.5}%`,
                }}
              >
                {/* Golden radiant impact burst & dark shatter shards on captures */}
                {activePopup.isCapture && !reducedFx && (
                  <>
                    <motion.div
                      initial={{ scale: 0.3, opacity: 0.95 }}
                      animate={{ scale: 1.85, opacity: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 h-16 w-16 rounded-full"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(255,244,179,0.95) 0%, rgba(247,197,68,0.65) 45%, rgba(247,197,68,0) 75%)',
                      }}
                    />
                    {SHARD_VECTORS.map((s, i) => (
                      <motion.span
                        key={i}
                        initial={{ x: 0, y: 0, scale: 1, opacity: 1, rotate: 0 }}
                        animate={{ x: s.dx, y: s.dy, scale: 0.4, opacity: 0, rotate: s.rot }}
                        transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 block h-2.5 w-3 rounded-[2px] bg-[#252D38] border border-[#FFE17A]/60"
                      />
                    ))}
                  </>
                )}
              </div>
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

      {/* Floating Drag Ghost */}
      {drag?.isDragging && (
        <img
          src={getPieceAssetPath(drag.piece.color, drag.piece.type, pieceSet)}
          alt="Dragging piece"
          draggable={false}
          className="pointer-events-none fixed z-50 select-none object-contain drop-shadow-[0_14px_18px_rgba(7,12,22,0.65)]"
          style={{
            width: drag.squareSize * 1.06,
            height: drag.squareSize * 1.06,
            left: drag.currentX,
            top: drag.currentY,
            transform: 'translate(-50%, -50%) scale(1.08)',
          }}
        />
      )}
    </div>
  );
}
