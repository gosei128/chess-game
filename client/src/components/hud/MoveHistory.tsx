import { memo, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, SkipBack, SkipForward } from 'lucide-react';
import { getPieceAssetPath, type MoveRecord } from '@arcade-chess/shared';
import { PIECE_DISPLAY_NAMES } from '../../lib/boardArrows';
import { annotations, type MoveQuality } from '../../lib/moveQuality';
import { MoveGradeBadge } from './MoveGradeBadge';

interface MoveHistoryProps {
  moves: MoveRecord[];
  grades?: Record<number, MoveQuality>;
  pieceSet: string;
  reviewPly?: number | null;
  onSelectPly?: (ply: number | null) => void;
  columns?: { white: string; black: string };
  hideScrubBar?: boolean;
}

export const MoveHistory = memo(function MoveHistory({
  moves,
  grades = {},
  pieceSet,
  reviewPly = null,
  onSelectPly,
  columns,
  hideScrubBar = false,
}: MoveHistoryProps) {
  const log = useRef<HTMLDivElement>(null);
  const totalPlies = moves.length;
  const activePly = reviewPly === null ? totalPlies : reviewPly;

  useEffect(() => {
    if (log.current && reviewPly === null) {
      log.current.scrollTop = log.current.scrollHeight;
    }
  }, [moves.length, reviewPly]);

  function jumpTo(ply: number) {
    if (!onSelectPly) return;
    if (ply >= totalPlies) onSelectPly(null);
    else onSelectPly(Math.max(0, ply));
  }

  return (
    <div className={'notation-wrap' + (columns ? ' ledger-mode' : '')}>
      {columns && (
        <div className="notation-head" aria-hidden="true">
          <span>#</span>
          <span>
            <i className="disc w" />
            <b>{columns.white}</b>
          </span>
          <span>
            <i className="disc b" />
            <b>{columns.black}</b>
          </span>
        </div>
      )}
      <div className="notation" ref={log}>
        {!moves.length && (
          <div className="first-move">
            <img src={getPieceAssetPath('w', 'p', pieceSet)} alt="" />
            White moves first
          </div>
        )}
        {moves
          .filter((m) => m.color === 'w')
          .map((m, i) => (
            <div key={m.ply} className="notation-row">
              <span>{m.moveNumber}.</span>
              {[m, moves[i * 2 + 1]].map((move, j) =>
                move ? (
                  <button
                    key={j}
                    type="button"
                    className={
                      'move-cell' + (move.ply === activePly ? ' recent' : '')
                    }
                    onClick={() => jumpTo(move.ply)}
                    aria-label={`Jump to move ${move.moveNumber} ${move.color === 'w' ? 'White' : 'Black'} ${PIECE_DISPLAY_NAMES[move.piece]} ${move.san} ${annotations[grades[move.ply]]?.label ?? ''}`.trim()}
                    title={`${move.color === 'w' ? 'White' : 'Black'} ${PIECE_DISPLAY_NAMES[move.piece]} · ${move.san}${annotations[grades[move.ply]]?.label ? ` · ${annotations[grades[move.ply]].label}` : ''}`}
                    aria-current={move.ply === activePly ? 'step' : undefined}
                  >
                    <img
                      className="move-piece-icon"
                      src={getPieceAssetPath(move.color, move.piece, pieceSet)}
                      alt=""
                      draggable={false}
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="move-san">{move.san}</span>
                    {grades[move.ply] && (
                      <MoveGradeBadge grade={grades[move.ply]} variant="inline" />
                    )}
                  </button>
                ) : (
                  <span key={j} />
                ),
              )}
            </div>
          ))}
      </div>

      {onSelectPly && !hideScrubBar && totalPlies > 0 && (
        <div className="scrub-bar" role="group" aria-label="Move history navigation">
          <button
            type="button"
            disabled={activePly <= 0}
            onClick={() => jumpTo(0)}
            title="Start of game"
            aria-label="Start of game"
          >
            <SkipBack />
          </button>
          <button
            type="button"
            disabled={activePly <= 0}
            onClick={() => jumpTo(activePly - 1)}
            title="Previous move"
            aria-label="Previous move"
          >
            <ChevronLeft />
          </button>
          <button
            type="button"
            disabled={reviewPly === null}
            onClick={() => jumpTo(activePly + 1)}
            title="Next move"
            aria-label="Next move"
          >
            <ChevronRight />
          </button>
          <button
            type="button"
            disabled={reviewPly === null}
            onClick={() => onSelectPly(null)}
            title="Jump to live position"
            aria-label="Jump to live position"
          >
            <SkipForward />
          </button>
        </div>
      )}
    </div>
  );
});
