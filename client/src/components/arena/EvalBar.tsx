import { memo } from 'react';
import type { PieceColor } from '@arcade-chess/shared';
import { evalToWhitePercent, formatEvalLabel, type PositionEval } from '../../lib/pgn';

interface EvalBarProps {
  evaluation: PositionEval;
  orientation: PieceColor;
  analyzing?: boolean;
}

export const EvalBar = memo(function EvalBar({ evaluation, orientation, analyzing = false }: EvalBarProps) {
  const whitePct = evalToWhitePercent(evaluation);
  const whiteAhead = evaluation.mateIn !== null ? evaluation.mateIn > 0 : evaluation.scoreCp >= 0;
  const label = analyzing ? '…' : formatEvalLabel(evaluation);

  return (
    <div
      className={'eval-bar' + (orientation === 'b' ? ' flipped' : '')}
      role="meter"
      aria-label={`Engine evaluation ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePct)}
      title={`Engine evaluation: ${label} (+ favors White, - favors Black)`}
    >
      <div className="eval-fill" style={{ height: `${whitePct}%` }} />
      <span className={'eval-label ' + (whiteAhead ? 'white-lead' : 'black-lead')}>
        {label}
      </span>
    </div>
  );
});
