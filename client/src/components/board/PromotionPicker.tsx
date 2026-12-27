import { useEffect } from 'react';
import {
  PROMOTION_PIECES,
  getPieceAssetPath,
  squareToGridCoords,
  type PendingPromotion,
  type PieceColor,
  type PromotionPiece,
} from '@arcade-chess/shared';

interface PromotionPickerProps {
  pending: PendingPromotion;
  orientation: PieceColor;
  pieceSet: string;
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

const PIECE_LABELS: Record<PromotionPiece, string> = {
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
};

export function PromotionPicker({
  pending,
  orientation,
  pieceSet,
  onSelect,
  onCancel,
}: PromotionPickerProps) {
  const { row, col } = squareToGridCoords(pending.to, orientation);
  const opensDownward = row === 0;
  const pieces = opensDownward ? PROMOTION_PIECES : [...PROMOTION_PIECES].reverse();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="promotion-overlay absolute inset-0 z-30 bg-[#0E1726]/65"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-label="Choose pawn promotion piece"
        className="absolute flex flex-col overflow-hidden rounded-xl border-2 border-[#F6C544] bg-[#233367] shadow-[0_14px_32px_rgba(6,11,20,0.68)]"
        style={{
          left: `${col * 12.5}%`,
          width: '12.5%',
          height: '50%',
          ...(opensDownward ? { top: 0 } : { bottom: 0 }),
        }}
      >
        {pieces.map((piece) => (
          <button
            key={piece}
            type="button"
            title={`Promote to ${PIECE_LABELS[piece]}`}
            aria-label={`Promote to ${PIECE_LABELS[piece]}`}
            onClick={() => onSelect(piece)}
            className="group relative flex min-h-0 flex-1 cursor-pointer items-center justify-center border-b border-[#3B5172] last:border-b-0 bg-[#fff1d6] transition-colors hover:bg-[#ffdc66] focus:bg-[#ffdc66] focus:outline-none"
          >
            <img
              src={getPieceAssetPath(pending.color, piece, pieceSet)}
              alt={PIECE_LABELS[piece]}
              draggable={false}
              className="promo-piece h-[82%] w-[82%] select-none object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:scale-108"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
