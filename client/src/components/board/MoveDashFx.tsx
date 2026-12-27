import { useEffect, useRef } from 'react';
import {
  getPieceAssetPath,
  squareToGridCoords,
  type PieceColor,
  type PieceType,
  type Square,
  type TrailFxId,
} from '@arcade-chess/shared';
import type { LastMoveInfo } from '../../hooks/useChessGame';

export type MoveAnimMode = 'full-dash' | 'drop-only';

interface MoveDashFxProps {
  move: LastMoveInfo;
  mode: MoveAnimMode;
  orientation: PieceColor;
  pieceSet: string;
  trailFx?: TrailFxId;
  pov3d: boolean;
  onComplete: (ply: number) => void;
}

const TRAIL_PALETTES: Record<
  TrailFxId,
  { fill: string; stroke: string; ring: string; captureRing: string; starFill: string; starStroke: string }
> = {
  cloud: {
    fill: '#FFF8EA',
    stroke: '#7C91C4',
    ring: '#FFF8EA',
    captureRing: '#FFD565',
    starFill: '#FFE47A',
    starStroke: '#BB651A',
  },
  gold: {
    fill: '#FFF0A3',
    stroke: '#C46F14',
    ring: '#FFD565',
    captureRing: '#FFE985',
    starFill: '#FFE066',
    starStroke: '#9E4B08',
  },
  frost: {
    fill: '#DDF8FF',
    stroke: '#2F82D6',
    ring: '#9EE8FF',
    captureRing: '#6CD4FF',
    starFill: '#B8F2FF',
    starStroke: '#17549E',
  },
};

interface PuffSpec {
  offBack: number;
  offSide: number;
  r: number;
  driftBack: number;
  driftY: number;
  delay: number;
}

interface ActorSpec {
  id: 'main' | 'castle-rook';
  from: Square;
  to: Square;
  color: PieceColor;
  piece: PieceType;
  isKnight: boolean;
}

const TAKEOFF_PUFFS: readonly PuffSpec[] = [
  { offBack: 8, offSide: -22, r: 24, driftBack: 26, driftY: -18, delay: 0.0 },
  { offBack: 18, offSide: 18, r: 22, driftBack: 32, driftY: -10, delay: 0.03 },
  { offBack: 12, offSide: -2, r: 28, driftBack: 20, driftY: -30, delay: 0.02 },
  { offBack: 32, offSide: -12, r: 16, driftBack: 38, driftY: -16, delay: 0.07 },
  { offBack: 30, offSide: 12, r: 15, driftBack: 36, driftY: 6, delay: 0.09 },
];

const TRAIL_FRACS = [0.22, 0.45, 0.68] as const;

// Snappy Arcade (~260ms core dash to touchdown, smoke finishes dissipating by ~460ms)
const TIMING_FULL = {
  windup: 40,
  dash: 205,
  settle: 165,
  total: 470,
};

const TIMING_DROP = {
  settle: 175,
  total: 320,
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

function svgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function makeStarburstPath(
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number,
): string {
  let d = '';
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / spikes - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
  }
  return d + 'Z';
}

export function getAnimatedDestSquares(move: LastMoveInfo): Square[] {
  const squares: Square[] = [move.to];
  if (move.isCastle) {
    const rank = move.color === 'w' ? '1' : '8';
    squares.push((move.isCastle === 'kingside' ? `f${rank}` : `d${rank}`) as Square);
  }
  return squares;
}

function buildActors(move: LastMoveInfo): ActorSpec[] {
  const actors: ActorSpec[] = [
    {
      id: 'main',
      from: move.from,
      to: move.to,
      color: move.color,
      piece: move.promotion ?? move.piece,
      isKnight: move.piece === 'n',
    },
  ];

  if (move.isCastle) {
    const rank = move.color === 'w' ? '1' : '8';
    const rookFrom = (move.isCastle === 'kingside' ? `h${rank}` : `a${rank}`) as Square;
    const rookTo = (move.isCastle === 'kingside' ? `f${rank}` : `d${rank}`) as Square;
    actors.push({
      id: 'castle-rook',
      from: rookFrom,
      to: rookTo,
      color: move.color,
      piece: 'r',
      isKnight: false,
    });
  }

  return actors;
}

function getPieceFilterClass(color: PieceColor, pieceSet: string): string {
  if (color === 'w') {
    return pieceSet !== 'cburnett'
      ? 'drop-shadow-[0_2px_2px_rgba(20,30,44,0.34)]'
      : 'sepia-[0.16] brightness-[0.98] drop-shadow-[0_2px_2px_rgba(20,30,44,0.38)]';
  }
  return 'drop-shadow-[0_2px_3px_rgba(10,16,26,0.44)]';
}

export function MoveDashFx({
  move,
  mode,
  orientation,
  pieceSet,
  trailFx = 'cloud',
  pov3d,
  onComplete,
}: MoveDashFxProps) {
  const palette = TRAIL_PALETTES[trailFx] ?? TRAIL_PALETTES.cloud;
  const svgRef = useRef<SVGSVGElement>(null);
  const actorWrapRefs = useRef<Array<HTMLDivElement | null>>([]);
  const actorInnerRefs = useRef<Array<HTMLDivElement | null>>([]);
  const victimRef = useRef<HTMLDivElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const actors = buildActors(move);
  const capturedColor: PieceColor = move.color === 'w' ? 'b' : 'w';
  const victimSquare: Square | null = move.captured
    ? move.isEnPassant
      ? (`${move.to[0]}${move.from[1]}` as Square)
      : move.to
    : null;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const coords = actors.map((a) => {
      const f = squareToGridCoords(a.from, orientation);
      const t = squareToGridCoords(a.to, orientation);
      const fx = (f.col + 0.5) * 100;
      const fy = (f.row + 0.5) * 100;
      const tx = (t.col + 0.5) * 100;
      const ty = (t.row + 0.5) * 100;
      const dx = tx - fx;
      const dy = ty - fy;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const px = -uy;
      const py = ux;
      const squaresMoved = dist / 100;
      return { ...a, fx, fy, tx, ty, dx, dy, dist, ux, uy, px, py, squaresMoved };
    });

    const victimCoords = victimSquare ? squareToGridCoords(victimSquare, orientation) : null;
    const vx0 = victimCoords ? (victimCoords.col + 0.5) * 100 : 0;
    const vy0 = victimCoords ? (victimCoords.row + 0.5) * 100 : 0;

    const uprightPrefix = pov3d ? 'translateZ(2px) rotateX(-21deg) translateY(-9%) scale(1.07) ' : '';
    const isDropOnly = mode === 'drop-only';
    const totalMs = isDropOnly ? TIMING_DROP.total : TIMING_FULL.total;

    let rafId = 0;
    const start = performance.now();

    const renderFrame = (now: number) => {
      const elapsed = now - start;
      svg.innerHTML = '';

      for (let i = 0; i < coords.length; i++) {
        const a = coords[i];
        const wrapEl = actorWrapRefs.current[i];
        const innerEl = actorInnerRefs.current[i];
        const dirSign = a.dx >= 0 ? 1 : -1;

        if (isDropOnly) {
          // Drop-only: snappy landing squash-bounce + skid puffs + shock ring
          const pSettle = clamp01(elapsed / TIMING_DROP.settle);
          const decay = Math.exp(-4.8 * pSettle);
          const osc = Math.sin(pSettle * Math.PI * 2.1);
          const sx = 1 + 0.2 * decay * osc;
          const sy = 1 - 0.2 * decay * osc;
          const rotDeg = dirSign * 4 * decay * Math.cos(pSettle * Math.PI * 2);

          if (wrapEl) {
            wrapEl.style.left = `${(a.tx / 800) * 100 - 6.25}%`;
            wrapEl.style.top = `${(a.ty / 800) * 100 - 6.25}%`;
          }
          if (innerEl) {
            innerEl.style.transform = `${uprightPrefix}rotate(${rotDeg.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
          }

          // Landing skid puffs & shock ring
          const lp = clamp01(elapsed / 250);
          if (lp < 1) {
            const grow = easeOutCubic(lp);
            const op = 1 - lp;

            [-1, 1].forEach((side) => {
              const lx = a.tx + side * (16 + 24 * grow);
              const ly = a.ty + 26 - 10 * grow;
              const lr = 14 * (0.6 + 0.62 * grow);
              svg.appendChild(
                svgEl('circle', {
                  cx: lx.toFixed(1),
                  cy: ly.toFixed(1),
                  r: lr.toFixed(1),
                  fill: palette.fill,
                  stroke: palette.stroke,
                  'stroke-width': 2.5,
                  'fill-opacity': (op * 0.88).toFixed(2),
                  'stroke-opacity': (op * 0.62).toFixed(2),
                }),
              );
            });

            svg.appendChild(
              svgEl('ellipse', {
                cx: a.tx.toFixed(1),
                cy: (a.ty + 28).toFixed(1),
                rx: (18 + 34 * grow).toFixed(1),
                ry: (6 + 11 * grow).toFixed(1),
                fill: 'none',
                stroke: move.captured ? palette.captureRing : palette.ring,
                'stroke-width': (4 * op).toFixed(1),
                'stroke-opacity': (op * 0.78).toFixed(2),
              }),
            );

            if (move.captured && i === 0) {
              const outerR = 54 * (0.45 + 0.75 * grow);
              const innerR = outerR * 0.48;
              svg.appendChild(
                svgEl('path', {
                  d: makeStarburstPath(vx0, vy0, 9, outerR, innerR),
                  fill: palette.starFill,
                  stroke: palette.starStroke,
                  'stroke-width': 3,
                  'fill-opacity': (op * 0.84).toFixed(2),
                  'stroke-opacity': (op * 0.88).toFixed(2),
                }),
              );
            }
          }

          if (victimRef.current && move.captured && i === 0) {
            const vp = clamp01(elapsed / 155);
            victimRef.current.style.opacity = String((1 - vp).toFixed(2));
            victimRef.current.style.transform = `translate(${(a.ux * 34 * vp).toFixed(1)}px, ${(-28 * vp).toFixed(1)}px) rotate(${(dirSign * 42 * vp).toFixed(1)}deg) scale(${(1 - 0.45 * vp).toFixed(2)})`;
          }

          continue;
        }

        // Full Cloud Poof dash
        const pWind = clamp01(elapsed / TIMING_FULL.windup);
        const pDash = clamp01((elapsed - TIMING_FULL.windup) / TIMING_FULL.dash);
        const pSettle = clamp01(
          (elapsed - TIMING_FULL.windup - TIMING_FULL.dash) / TIMING_FULL.settle,
        );

        const easedDash = easeOutQuart(pDash);
        const curX = a.fx + a.dx * easedDash;
        const curY = a.fy + a.dy * easedDash;

        // Expressive cartoon hop arc scaled cleanly to board size
        let arcLiftPct = 0;
        if (pDash > 0 && pDash < 1) {
          const hopPeak = a.isKnight
            ? 42
            : Math.min(28, 14 + a.squaresMoved * 3.5);
          arcLiftPct = Math.sin(pDash * Math.PI) * hopPeak;
        }

        let sx = 1;
        let sy = 1;
        let rotDeg = 0;

        if (elapsed < TIMING_FULL.windup) {
          const w = Math.sin(pWind * Math.PI);
          sx = 1 + 0.18 * w;
          sy = 1 - 0.18 * w;
          rotDeg = -dirSign * 7 * w;
        } else if (pDash < 1) {
          const mid = Math.sin(pDash * Math.PI);
          sx = 1 - 0.14 * mid;
          sy = 1 + 0.18 * mid;
          rotDeg = dirSign * 10 * mid;
        } else if (pSettle < 1) {
          const decay = Math.exp(-4.6 * pSettle);
          const osc = Math.sin(pSettle * Math.PI * 2.2);
          sx = 1 + 0.21 * decay * osc;
          sy = 1 - 0.21 * decay * osc;
          rotDeg = dirSign * 6 * decay * Math.cos(pSettle * Math.PI * 2);
        }

        if (wrapEl) {
          wrapEl.style.left = `${(curX / 800) * 100 - 6.25}%`;
          wrapEl.style.top = `${(curY / 800) * 100 - 6.25}%`;
        }
        if (innerEl) {
          innerEl.style.transform = `${uprightPrefix}translateY(${(-arcLiftPct).toFixed(1)}%) rotate(${rotDeg.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
        }

        // 1) Takeoff chunky comic smoke cloud
        if (elapsed > TIMING_FULL.windup * 0.45) {
          const pSmoke = clamp01((elapsed - TIMING_FULL.windup * 0.45) / 310);
          const puffScale = i === 0 ? 1 : 0.78;
          for (const pf of TAKEOFF_PUFFS) {
            const lp = clamp01((pSmoke - pf.delay) / (1 - pf.delay));
            if (lp <= 0 || lp >= 1) continue;
            const grow = easeOutCubic(lp);
            const cx =
              a.fx -
              a.ux * pf.offBack +
              a.px * pf.offSide -
              a.ux * pf.driftBack * grow;
            const cy =
              a.fy +
              22 -
              a.uy * pf.offBack +
              a.py * pf.offSide +
              (pf.driftY - a.uy * pf.driftBack * 0.4) * grow;
            const r = pf.r * puffScale * (0.45 + 0.78 * grow);
            const op = (1 - Math.pow(lp, 1.5)) * 0.95;

            svg.appendChild(
              svgEl('circle', {
                cx: cx.toFixed(1),
                cy: cy.toFixed(1),
                r: r.toFixed(1),
                fill: palette.fill,
                stroke: palette.stroke,
                'stroke-width': 3,
                'fill-opacity': op.toFixed(2),
                'stroke-opacity': (op * 0.7).toFixed(2),
              }),
            );
          }
        }

        // 2) Trailing cartoon micro-puffs along the dash path (replaces old golden arrow)
        if (elapsed > TIMING_FULL.windup && a.squaresMoved >= 1.2) {
          TRAIL_FRACS.forEach((frac, idx) => {
            if (pDash <= frac) return;
            const local = clamp01((elapsed - TIMING_FULL.windup - TIMING_FULL.dash * frac) / 225);
            if (local >= 1) return;
            const sideShift = idx % 2 === 0 ? -12 : 12;
            const bx = a.fx + a.dx * frac + a.px * sideShift;
            const by = a.fy + a.dy * frac + a.py * sideShift - local * 18;
            const r = (9.5 + idx * 1.8) * (0.65 + 0.65 * easeOutCubic(local));
            svg.appendChild(
              svgEl('circle', {
                cx: bx.toFixed(1),
                cy: by.toFixed(1),
                r: r.toFixed(1),
                fill: palette.fill,
                stroke: palette.stroke,
                'stroke-width': 2.2,
                'fill-opacity': (0.9 * (1 - local)).toFixed(2),
                'stroke-opacity': (0.58 * (1 - local)).toFixed(2),
              }),
            );
          });
        }

        // 3) Landing skid puffs + ground shock ellipse + capture starburst
        const landingStart = TIMING_FULL.windup + TIMING_FULL.dash * 0.84;
        if (elapsed > landingStart) {
          const lp = clamp01((elapsed - landingStart) / 230);
          if (lp < 1) {
            const grow = easeOutCubic(lp);
            const op = 1 - lp;

            [-1, 1].forEach((side) => {
              const lx = a.tx + side * (16 + 24 * grow);
              const ly = a.ty + 26 - 10 * grow;
              const lr = 14.5 * (0.6 + 0.65 * grow);
              svg.appendChild(
                svgEl('circle', {
                  cx: lx.toFixed(1),
                  cy: ly.toFixed(1),
                  r: lr.toFixed(1),
                  fill: palette.fill,
                  stroke: palette.stroke,
                  'stroke-width': 2.5,
                  'fill-opacity': (op * 0.88).toFixed(2),
                  'stroke-opacity': (op * 0.62).toFixed(2),
                }),
              );
            });

            svg.appendChild(
              svgEl('ellipse', {
                cx: a.tx.toFixed(1),
                cy: (a.ty + 28).toFixed(1),
                rx: (18 + 34 * grow).toFixed(1),
                ry: (6 + 11 * grow).toFixed(1),
                fill: 'none',
                stroke: move.captured && i === 0 ? palette.captureRing : palette.ring,
                'stroke-width': (4 * op).toFixed(1),
                'stroke-opacity': (op * 0.78).toFixed(2),
              }),
            );

            if (move.captured && i === 0) {
              const outerR = 56 * (0.45 + 0.75 * grow);
              const innerR = outerR * 0.48;
              svg.appendChild(
                svgEl('path', {
                  d: makeStarburstPath(vx0, vy0, 9, outerR, innerR),
                  fill: palette.starFill,
                  stroke: palette.starStroke,
                  'stroke-width': 3,
                  'fill-opacity': (op * 0.84).toFixed(2),
                  'stroke-opacity': (op * 0.88).toFixed(2),
                }),
              );
            }
          }
        }

        // Capture victim knock-out right at impact
        if (victimRef.current && move.captured && i === 0) {
          const hitAt = TIMING_FULL.windup + TIMING_FULL.dash * 0.76;
          if (elapsed >= hitAt) {
            const vp = clamp01((elapsed - hitAt) / 145);
            victimRef.current.style.opacity = String((1 - vp).toFixed(2));
            victimRef.current.style.transform = `translate(${(a.ux * 34 * vp).toFixed(1)}px, ${(-28 * vp).toFixed(1)}px) rotate(${(dirSign * 42 * vp).toFixed(1)}deg) scale(${(1 - 0.45 * vp).toFixed(2)})`;
          }
        }
      }

      if (elapsed < totalMs) {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        svg.innerHTML = '';
        onCompleteRef.current(move.ply);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [move.ply, mode, orientation, pov3d, trailFx]);

  const pieceSizeClass = pieceSet === 'porcelain' ? 'h-[98%] w-[98%]' : 'h-[91%] w-[91%]';
  const victimCoords = victimSquare ? squareToGridCoords(victimSquare, orientation) : null;

  return (
    <div
      className="move-dash-layer pointer-events-none absolute inset-0 z-25"
      data-anim-ply={move.ply}
      data-anim-mode={mode}
      aria-hidden="true"
    >
      {/* Cartoon smoke puffs, trailing clouds & starburst SVG */}
      <svg
        ref={svgRef}
        viewBox="0 0 800 800"
        className="move-dash-svg pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      />

      {/* Captured victim piece knocked away on impact */}
      {move.captured && victimCoords && (
        <div
          ref={victimRef}
          className="move-dash-victim pointer-events-none absolute flex items-center justify-center"
          style={{
            width: '12.5%',
            height: '12.5%',
            left: `${victimCoords.col * 12.5}%`,
            top: `${victimCoords.row * 12.5}%`,
            zIndex: 2,
          }}
        >
          <div className="move-dash-piece-inner flex h-full w-full items-center justify-center">
            <img
              src={getPieceAssetPath(capturedColor, move.captured, pieceSet)}
              alt=""
              draggable={false}
              className={`${pieceSizeClass} select-none object-contain ${getPieceFilterClass(capturedColor, pieceSet)}`}
              style={
                pov3d
                  ? {
                      transformOrigin: '50% 87%',
                      transform: 'translateZ(2px) rotateX(-21deg) translateY(-9%) scale(1.07)',
                    }
                  : undefined
              }
            />
          </div>
        </div>
      )}

      {/* Animated moving piece(s) — main piece + Rook on castling */}
      {actors.map((actor, idx) => {
        const startCoords = squareToGridCoords(
          mode === 'drop-only' ? actor.to : actor.from,
          orientation,
        );
        return (
          <div
            key={actor.id}
            ref={(el) => {
              actorWrapRefs.current[idx] = el;
            }}
            className="move-dash-actor pointer-events-none absolute flex items-center justify-center"
            style={{
              width: '12.5%',
              height: '12.5%',
              left: `${startCoords.col * 12.5}%`,
              top: `${startCoords.row * 12.5}%`,
              zIndex: 6,
            }}
          >
            <div
              ref={(el) => {
                actorInnerRefs.current[idx] = el;
              }}
              className="move-dash-piece-inner flex h-full w-full items-center justify-center"
              style={{
                transformOrigin: '50% 87%',
                transform: pov3d
                  ? 'translateZ(2px) rotateX(-21deg) translateY(-9%) scale(1.07)'
                  : undefined,
              }}
            >
              <img
                src={getPieceAssetPath(actor.color, actor.piece, pieceSet)}
                alt=""
                draggable={false}
                className={`${pieceSizeClass} select-none object-contain ${getPieceFilterClass(actor.color, pieceSet)}`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
