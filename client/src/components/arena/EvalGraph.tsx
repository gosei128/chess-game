import { memo, useMemo } from 'react';
import { evalToWhitePercent, type PositionEval, type ReviewSummary } from '../../lib/pgn';

interface EvalGraphProps {
  evals: PositionEval[];
  swingTags?: ReviewSummary['swingTags'];
  activePly: number;
  onSelectPly: (ply: number) => void;
}

/**
 * Clickable advantage swing chart (SVG sparkline) for Post-Game Review.
 * Click anywhere along the chart to jump straight to that move.
 */
export const EvalGraph = memo(function EvalGraph({
  evals,
  swingTags = {},
  activePly,
  onSelectPly,
}: EvalGraphProps) {
  const width = 320;
  const height = 42;
  const count = evals.length;

  const { points, linePath, whiteArea } = useMemo(() => {
    if (count < 2) return { points: [], linePath: '', whiteArea: '' };
    const pts = evals.map((ev, i) => {
      const x = (i / (count - 1)) * width;
      const whitePct = evalToWhitePercent(ev);
      const y = height - (whitePct / 100) * height;
      return { x, y, ply: i };
    });
    const line = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    return {
      points: pts,
      linePath: line,
      whiteArea: `${line} L${width},${height} L0,${height} Z`,
    };
  }, [evals, count]);

  if (count < 2) return null;
  const active = points[Math.max(0, Math.min(count - 1, activePly))];

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ply = Math.round(ratio * (count - 1));
    onSelectPly(ply);
  }

  return (
    <div className="eval-graph-wrap">
      <svg
        className="eval-graph"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="slider"
        aria-label="Advantage swing graph — click to jump to a move"
        aria-valuemin={0}
        aria-valuemax={count - 1}
        aria-valuenow={activePly}
        onClick={handleClick}
      >
        {/* Black advantage backdrop */}
        <rect x={0} y={0} width={width} height={height} fill="#18213a" />
        {/* White advantage filled area */}
        <path d={whiteArea} fill="#f4ecd8" fillOpacity="0.92" />
        {/* Equal midline */}
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="#6b80b8"
          strokeWidth="1"
          strokeDasharray="3 3"
          opacity="0.7"
        />
        {/* Crisp contour line */}
        <path d={linePath} fill="none" stroke="#090f24" strokeWidth="1.6" />
        {/* Key moment markers (Brilliant / Blunder / Inaccuracy) */}
        {points.map((p) => {
          const tag = swingTags[p.ply];
          if (tag !== 'blunder' && tag !== 'brilliant' && tag !== 'inaccuracy') return null;
          const fill =
            tag === 'brilliant' ? '#3ad7ff' : tag === 'blunder' ? '#ff4a68' : '#ffd565';
          return (
            <circle
              key={p.ply}
              cx={p.x}
              cy={p.y}
              r={tag === 'blunder' || tag === 'brilliant' ? 3.2 : 2.3}
              fill={fill}
              stroke="#090f24"
              strokeWidth="1"
            />
          );
        })}
        {/* Active ply marker */}
        {active && (
          <>
            <line
              x1={active.x}
              y1={0}
              x2={active.x}
              y2={height}
              stroke="#ffd565"
              strokeWidth="2"
            />
            <circle
              cx={active.x}
              cy={active.y}
              r={3.8}
              fill="#ffd565"
              stroke="#090f24"
              strokeWidth="1.4"
            />
          </>
        )}
      </svg>
    </div>
  );
});
