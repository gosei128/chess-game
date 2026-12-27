import { useEffect, useRef } from 'react';
import type { MoveRecord } from '@arcade-chess/shared';

export function MoveHistory({ moves }: { moves: MoveRecord[] }) {
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [moves.length]);
  return (
    <div className="notation" ref={log}>
      {!moves.length && (
        <div className="first-move">
          <img src="/pieces/cburnett/wP.svg" alt="" />
          White moves first
        </div>
      )}
      {moves
        .filter((m) => m.color === 'w')
        .map((m, i) => (
          <div key={m.ply} className="notation-row">
            <span>{m.moveNumber}.</span>
            {[m, moves[i * 2 + 1]].map((move, j) => (
              <b key={j} className={move?.ply === moves.length ? 'recent' : ''}>
                {move?.san}
              </b>
            ))}
          </div>
        ))}
    </div>
  );
}
