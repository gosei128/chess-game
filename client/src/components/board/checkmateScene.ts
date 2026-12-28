import type { PieceColor, PieceType } from '@arcade-chess/shared';

export type FinisherKind = 'stomp' | 'strike' | 'leap' | 'beam' | 'uppercut';

export interface FinisherSpec {
  kind: FinisherKind;
  title: string;
  impactTime: number;
  whooshTime: number;
  accent: string;
}

export const CHECKMATE_DURATION_SEC = 2.15;

const FINISHER_SPECS: Record<FinisherKind, FinisherSpec> = {
  stomp: {
    kind: 'stomp',
    title: 'SKY STOMP',
    whooshTime: 0.18,
    impactTime: 0.6,
    accent: '#ffd565',
  },
  strike: {
    kind: 'strike',
    title: 'ROYAL STRIKE',
    whooshTime: 0.26,
    impactTime: 0.48,
    accent: '#ff7096',
  },
  leap: {
    kind: 'leap',
    title: 'METEOR LEAP',
    whooshTime: 0.2,
    impactTime: 0.58,
    accent: '#bd93ff',
  },
  beam: {
    kind: 'beam',
    title: 'RADIANT SMITE',
    whooshTime: 0.24,
    impactTime: 0.52,
    accent: '#79eed9',
  },
  uppercut: {
    kind: 'uppercut',
    title: 'GIANT-SLAYER',
    whooshTime: 0.24,
    impactTime: 0.5,
    accent: '#b9fb80',
  },
};

export function getFinisherForPiece(piece: PieceType): FinisherSpec {
  switch (piece) {
    case 'r':
      return FINISHER_SPECS.stomp;
    case 'q':
      return FINISHER_SPECS.strike;
    case 'n':
      return FINISHER_SPECS.leap;
    case 'b':
      return FINISHER_SPECS.beam;
    case 'p':
      return FINISHER_SPECS.uppercut;
    default:
      return FINISHER_SPECS.strike;
  }
}

export interface PieceAnchor {
  x: number;
  y: number;
  footY: number;
  size: number;
}

export interface CheckmateSceneInput {
  width: number;
  height: number;
  unit: number;
  pov3d: boolean;
  winner: PieceColor;
  spec: FinisherSpec;
  attacker: PieceAnchor;
  king: PieceAnchor;
  attackerImg: HTMLImageElement;
  kingImg: HTMLImageElement;
}

const { sin, cos, PI, abs, min, max, pow, hypot, atan2 } = Math;
const clamp01 = (v: number) => max(0, min(1, v));
const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (u: number) => u * u * (3 - 2 * u);
const easeOutCubic = (u: number) => 1 - pow(1 - u, 3);
const easeInCubic = (u: number) => u * u * u;
const easeOutElastic = (u: number) => {
  if (u <= 0 || u >= 1) return u;
  return pow(2, -10 * u) * sin((u * 10 - 0.75) * ((2 * PI) / 3)) + 1;
};
const hash = (n: number) => {
  const x = sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

interface PieceDrawOpts {
  scaleX?: number;
  scaleY?: number;
  rot?: number;
  alpha?: number;
  anchorBottom?: boolean;
  glowColor?: string;
  glowBlur?: number;
}

function drawGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha = 1,
) {
  if (r <= 1 || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  size: number,
  opts: PieceDrawOpts = {},
) {
  const {
    scaleX = 1,
    scaleY = 1,
    rot = 0,
    alpha = 1,
    anchorBottom = true,
    glowColor,
    glowBlur = 0,
  } = opts;
  if (alpha <= 0.01 || size <= 1) return;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scaleX, scaleY);
  if (glowColor && glowBlur > 0) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = glowBlur;
  }
  const dy = anchorBottom ? -size * 0.88 : -size * 0.5;
  ctx.drawImage(img, -size * 0.5, dy, size, size);
  ctx.restore();
}

function drawGroundCracks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  progress: number,
  pov3d: boolean,
) {
  if (progress <= 0) return;
  const p = easeOutCubic(clamp01(progress));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, pov3d ? 0.62 : 0.88);

  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, radius * 0.92 * p);
  g.addColorStop(0, 'rgba(12, 16, 32, 0.66)');
  g.addColorStop(0.55, 'rgba(18, 24, 44, 0.28)');
  g.addColorStop(1, 'rgba(18, 24, 44, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.92 * p, 0, PI * 2);
  ctx.fill();

  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * PI * 2 + hash(i + 3) * 0.45;
    const len = radius * (0.6 + hash(i + 17) * 0.55) * p;
    const midX = cos(angle + 0.14) * len * 0.48;
    const midY = sin(angle + 0.14) * len * 0.48;
    const endX = cos(angle) * len;
    const endY = sin(angle) * len;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(midX, midY);
    ctx.lineTo(endX, endY);
    ctx.strokeStyle = 'rgba(18, 22, 38, 0.85)';
    ctx.lineWidth = Math.max(1.4, radius * 0.032 - (i % 2) * 0.8);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 220, 110, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawShockwaveRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  progress: number,
  maxR: number,
  color: string,
  thickness: number,
  pov3d: boolean,
) {
  if (progress <= 0 || progress >= 1) return;
  const p = easeOutCubic(progress);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, pov3d ? 0.58 : 0.86);
  ctx.beginPath();
  ctx.arc(0, 0, maxR * p, 0, PI * 2);
  ctx.strokeStyle = color;
  ctx.globalAlpha = (1 - progress) * 0.92;
  ctx.lineWidth = max(1, thickness * (1 - p * 0.72));
  ctx.stroke();
  ctx.restore();
}

function drawStarburst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spikes: number,
  outerR: number,
  innerR: number,
  rot: number,
  fill: string,
  stroke: string | null,
  alpha = 1,
) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * PI) / spikes;
    const px = cos(a) * r;
    const py = sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawDustAndShards(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  elapsed: number,
  unit: number,
  count: number,
  palette: readonly string[],
) {
  if (elapsed <= 0 || elapsed > 1.05) return;
  const p = clamp01(elapsed / 0.85);
  const alpha = 1 - pow(p, 1.5);
  const s = unit / 68;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * PI * 2 + hash(i * 11) * 0.5;
    const spd = (80 + hash(i * 19) * 165) * s;
    const vx = cos(ang) * spd;
    const vy = sin(ang) * spd * 0.65 - (70 + hash(i * 7) * 115) * s;
    const px = x + vx * elapsed;
    const py = y + vy * elapsed + 350 * s * elapsed * elapsed;
    const sz = (5 + hash(i * 23) * 7.5) * s * (1 - p * 0.55);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(elapsed * (i % 2 ? 9 : -9) + i);
    ctx.globalAlpha = clamp01(alpha);
    ctx.fillStyle = palette[i % palette.length];
    ctx.strokeStyle = '#0d152c';
    ctx.lineWidth = 1.5;
    if (i % 3 === 0) {
      ctx.beginPath();
      ctx.moveTo(0, -sz);
      ctx.lineTo(sz * 0.7, 0);
      ctx.lineTo(0, sz);
      ctx.lineTo(-sz * 0.7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(-sz * 0.6, -sz * 0.45, sz * 1.2, sz * 0.9);
      ctx.strokeRect(-sz * 0.6, -sz * 0.45, sz * 1.2, sz * 0.9);
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawSmokeRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  elapsed: number,
  unit: number,
  pov3d: boolean,
  count = 10,
) {
  if (elapsed <= 0 || elapsed > 0.72) return;
  const p = clamp01(elapsed / 0.72);
  const s = unit / 68;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * PI * 2 + 0.25;
    const dist = (20 + easeOutCubic(p) * 84) * s * (0.85 + hash(i + 2) * 0.3);
    const px = x + cos(a) * dist;
    const py = y + sin(a) * dist * (pov3d ? 0.52 : 0.85) - p * 14 * s;
    const r = (13 + hash(i + 9) * 10) * s * (0.65 + p * 0.72) * (1 - p * 0.55);
    ctx.globalAlpha = (1 - p) * 0.76;
    ctx.fillStyle = '#fff6e4';
    ctx.strokeStyle = '#7c91c4';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, max(1, r), 0, PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawCrownCross(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rot: number,
  scale: number,
  alpha: number,
  style: 'gold' | 'dark' | 'ivory',
) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.fillStyle = style === 'gold' ? '#ffd565' : style === 'ivory' ? '#fbf3e0' : '#4e6575';
  ctx.strokeStyle = style === 'gold' ? '#7d4a08' : style === 'ivory' ? '#8c7450' : '#1a2630';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-4.5, -13, 9, 26, 2.5);
  ctx.roundRect(-11, -7, 22, 8.5, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBolt(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  color: string,
  width: number,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = hypot(dx, dy) || 1;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  const segs = 10;
  for (let i = 1; i < segs; i++) {
    const u = i / segs;
    const amp = min(22, dist * 0.14);
    const j = sin(u * PI) * (sin(i * 7.3 + seed * 13) * amp + cos(i * 11.7 + seed * 5) * amp * 0.5);
    const nx = -dy / dist;
    const ny = dx / dist;
    ctx.lineTo(x1 + dx * u + nx * j, y1 + dy * u + ny * j);
  }
  ctx.lineTo(x2, y2);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = width * 2.6;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = max(1.2, width * 0.36);
  ctx.stroke();
  ctx.restore();
}

function drawStarFlare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha = 1,
  color = '#fff6c2',
) {
  if (alpha <= 0.01 || radius <= 1) return;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(x, y);
  drawGlow(ctx, 0, 0, radius * 1.15, '#ffd565', 0.72 * alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-radius, 0);
  ctx.lineTo(-radius * 0.12, -radius * 0.1);
  ctx.lineTo(0, -radius * 0.75);
  ctx.lineTo(radius * 0.12, -radius * 0.1);
  ctx.lineTo(radius, 0);
  ctx.lineTo(radius * 0.12, radius * 0.1);
  ctx.lineTo(0, radius * 0.75);
  ctx.lineTo(-radius * 0.12, radius * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPanicSweat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  unit: number,
  t: number,
) {
  const s = unit / 68;
  ctx.save();
  for (let i = 0; i < 2; i++) {
    const ph = (t * 4.5 + i * 0.5) % 1;
    const side = i === 0 ? -1 : 1;
    const px = x + side * (20 + ph * 15) * s;
    const py = y - 28 * s - sin(ph * PI) * 16 * s;
    ctx.globalAlpha = sin(ph * PI);
    ctx.fillStyle = '#9ee8ff';
    ctx.strokeStyle = '#19355e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(px, py, 3.6 * s, 5.8 * s, side * 0.45, 0, PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function checkmateLabel(winner: PieceColor, piece: PieceType) {
  const side = winner === 'w' ? 'WHITE WINS' : 'BLACK WINS';
  return `${side}  ·  ${getFinisherForPiece(piece).title}`;
}

function drawStomp(ctx: CanvasRenderingContext2D, input: CheckmateSceneInput, t: number) {
  const { attacker, king, attackerImg, kingImg, unit, pov3d, spec, winner } = input;
  const imp = spec.impactTime;
  const s = unit / 68;
  const crownStyle = winner === 'w' ? 'dark' : 'ivory';
  const shardPalette =
    winner === 'w'
      ? ['#ffd565', '#4e6575', '#fff1d6', '#dd355d']
      : ['#ffd565', '#fbf3e0', '#e6d6b5', '#dd355d'];

  if (t >= imp) {
    drawGroundCracks(ctx, king.x, king.y + unit * 0.14, unit * 1.45, ramp(t, imp, imp + 0.14), pov3d);
  }

  // Target shadow reticle while Rook is off-screen
  if (t >= 0.22 && t < imp) {
    const lock = ramp(t, 0.22, imp);
    const r = mix(unit * 0.16, unit * 0.72, easeInCubic(lock));
    ctx.save();
    ctx.translate(king.x, king.y + unit * 0.16);
    ctx.scale(1, pov3d ? 0.56 : 0.86);
    ctx.fillStyle = `rgba(8, 12, 26, ${0.18 + lock * 0.65})`;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd565';
    ctx.lineWidth = 2.8;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, mix(unit * 1.2, unit * 0.55, easeOutCubic(lock)), 0, PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // King
  if (t < imp) {
    const panic = ramp(t, 0.26, imp);
    const jitter = panic > 0 ? sin(t * 72) * 3.5 * s * panic : 0;
    const squish = panic > 0.5 ? 1 - (panic - 0.5) * 0.22 : 1;
    drawSprite(ctx, kingImg, king.x + jitter, king.footY, king.size, {
      scaleX: 1 + (1 - squish) * 0.8,
      scaleY: squish,
    });
    if (panic > 0.15) drawPanicSweat(ctx, king.x, king.footY - king.size * 0.45, unit, t);
  } else {
    const after = t - imp;
    if (after < 0.14) {
      drawSprite(ctx, kingImg, king.x, king.footY + 3 * s, king.size, {
        scaleX: 1.62,
        scaleY: 0.22,
      });
    } else {
      const fly = after - 0.14;
      const kx = king.x + fly * 255 * s;
      const ky = king.footY - fly * 280 * s + 440 * s * fly * fly;
      drawSprite(ctx, kingImg, kx, ky, king.size, {
        rot: fly * 11,
        scaleX: 1.08,
        scaleY: 0.65,
        alpha: 1 - ramp(fly, 0.35, 0.72),
        anchorBottom: false,
      });
    }
    const cx = king.x - after * 110 * s;
    const cy = king.footY - king.size * 0.75 - after * 270 * s + 490 * s * after * after;
    drawCrownCross(ctx, cx, cy, -after * 14, 1.05 * s, 1 - ramp(after, 0.62, 1.0), crownStyle);
  }

  // Attacker Rook
  if (t < 0.17) {
    const sq = sin(ramp(t, 0, 0.17) * PI);
    drawSprite(ctx, attackerImg, attacker.x, attacker.footY, attacker.size, {
      scaleX: 1 + sq * 0.28,
      scaleY: 1 - sq * 0.26,
    });
  } else if (t < 0.33) {
    const u = easeInCubic(ramp(t, 0.17, 0.33));
    const ry = mix(attacker.footY, -attacker.size * 1.4, u);
    ctx.save();
    const lg = ctx.createLinearGradient(attacker.x, ry, attacker.x, attacker.footY);
    lg.addColorStop(0, 'rgba(255, 240, 180, 0.78)');
    lg.addColorStop(1, 'rgba(255, 240, 180, 0)');
    ctx.fillStyle = lg;
    ctx.fillRect(attacker.x - attacker.size * 0.22, ry - 30, attacker.size * 0.44, attacker.footY - ry);
    ctx.restore();
    drawSprite(ctx, attackerImg, attacker.x, ry, attacker.size, { scaleX: 0.76, scaleY: 1.38 });
    drawSmokeRing(ctx, attacker.x, attacker.y, t - 0.17, unit, pov3d, 6);
  } else if (t < imp) {
    const drop = ramp(t, 0.44, imp);
    if (drop > 0) {
      const u = easeInCubic(drop);
      const ry = mix(-king.size * 1.4, king.footY, u);
      const dropSize = king.size * mix(1.36, 1.08, u);
      for (let g = 3; g >= 1; g--) {
        drawSprite(ctx, attackerImg, king.x, ry - g * 30 * s, dropSize, {
          scaleX: 0.82,
          scaleY: 1.34,
          alpha: 0.14 * (4 - g),
        });
      }
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 235, 160, 0.72)';
      ctx.lineWidth = 2.8 * s;
      for (let i = -2; i <= 2; i++) {
        const lx = king.x + i * 22 * s;
        ctx.beginPath();
        ctx.moveTo(lx, ry - (165 + abs(i) * 18) * s);
        ctx.lineTo(lx, ry - 26 * s);
        ctx.stroke();
      }
      ctx.restore();
      drawSprite(ctx, attackerImg, king.x, ry, dropSize, {
        scaleX: 0.8,
        scaleY: 1.32,
        glowColor: '#ffd565',
        glowBlur: 18,
      });
    }
  } else {
    const after = t - imp;
    const settle = easeOutElastic(ramp(after, 0, 0.34));
    drawShockwaveRing(ctx, king.x, king.y + unit * 0.14, after / 0.52, unit * 2.8, '#ffd565', 9 * s, pov3d);
    drawShockwaveRing(ctx, king.x, king.y + unit * 0.14, (after - 0.06) / 0.58, unit * 3.5, '#fff6d1', 4 * s, pov3d);
    drawSmokeRing(ctx, king.x, king.y + unit * 0.14, after, unit, pov3d, 12);
    drawDustAndShards(ctx, king.x, king.y, after, unit, 20, shardPalette);
    if (after < 0.14) {
      drawStarburst(ctx, king.x, king.y - 6 * s, 10, unit * 1.85, unit * 0.72, after * 6, '#fff8c8', '#ff9933', 1 - after / 0.14);
    }
    drawSprite(ctx, attackerImg, king.x, king.footY, king.size * 1.05, {
      scaleX: 1 + (1 - settle) * 0.42,
      scaleY: 1 - (1 - settle) * 0.34,
      glowColor: '#ffd565',
      glowBlur: max(0, 24 * (1 - after * 1.2)),
    });
  }
}

function drawStrike(ctx: CanvasRenderingContext2D, input: CheckmateSceneInput, t: number) {
  const { attacker, king, attackerImg, kingImg, unit, pov3d, spec, winner } = input;
  const imp = spec.impactTime;
  const s = unit / 68;
  const dx = king.x - attacker.x;
  const dy = king.footY - attacker.footY;
  const len = hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const ang = atan2(dy, dx);
  const crownStyle = winner === 'w' ? 'dark' : 'ivory';
  const shardPalette = ['#ffd565', '#ff7096', '#fff8d6', winner === 'w' ? '#4e6575' : '#e6d6b5'];

  // King
  if (t < imp) {
    const fear = ramp(t, 0.24, imp);
    drawSprite(ctx, kingImg, king.x + sin(t * 60) * 2.5 * s * fear, king.footY, king.size);
    if (fear > 0.25) drawPanicSweat(ctx, king.x, king.footY - king.size * 0.5, unit, t);
  } else {
    const after = t - imp;
    if (after < 0.1) {
      drawSprite(ctx, kingImg, king.x + ux * 8 * s, king.footY + uy * 8 * s, king.size, {
        scaleX: 0.85,
        scaleY: 1.16,
        rot: ux >= 0 ? 0.18 : -0.18,
      });
      drawGlow(ctx, king.x, king.y, unit * 1.25, 'rgba(255, 248, 220, 0.9)', 1 - after / 0.1);
    } else {
      const fly = after - 0.1;
      const kx = king.x + ux * fly * 330 * s;
      const ky = king.footY + uy * fly * 180 * s - sin(min(1, fly * 2.2) * PI) * 80 * s;
      drawSprite(ctx, kingImg, kx, ky, king.size, {
        rot: (ux >= 0 ? 1 : -1) * (0.25 + fly * 9),
        alpha: 1 - ramp(fly, 0.34, 0.72),
        anchorBottom: false,
      });
    }
    const cx = king.x - ux * after * 52 * s;
    const cy = king.footY - king.size * 0.8 - after * 245 * s + 460 * s * after * after;
    drawCrownCross(ctx, cx, cy, after * 15, 1.02 * s, 1 - ramp(after, 0.62, 1.0), crownStyle);
  }

  // Queen charge -> blitz dash -> slash
  if (t < 0.27) {
    const ch = ramp(t, 0, 0.27);
    drawGlow(ctx, attacker.x, attacker.footY - attacker.size * 0.45, unit * 1.05 * ch, '#ffd565', 0.6 * ch);
    drawSprite(ctx, attackerImg, attacker.x - ux * 10 * s * ch, attacker.footY - uy * 10 * s * ch, attacker.size, {
      rot: (ux >= 0 ? -0.14 : 0.14) * ch,
      scaleX: 1 - ch * 0.12,
      scaleY: 1 + ch * 0.14,
      glowColor: '#ffd565',
      glowBlur: 22 * ch,
    });
    drawStarFlare(ctx, attacker.x, attacker.footY - attacker.size * 0.65, 40 * s * sin(ch * PI), sin(ch * PI));
  } else if (t < imp) {
    const u = easeInCubic(ramp(t, 0.27, imp));
    const qx = mix(attacker.x, king.x, u);
    const qy = mix(attacker.footY, king.footY, u);

    ctx.save();
    const grad = ctx.createLinearGradient(attacker.x, attacker.footY - 24 * s, qx, qy - 24 * s);
    grad.addColorStop(0, 'rgba(255, 213, 101, 0)');
    grad.addColorStop(0.55, 'rgba(255, 112, 150, 0.68)');
    grad.addColorStop(1, 'rgba(255, 250, 210, 0.95)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 24 * s * (1 - u * 0.3);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(attacker.x, attacker.footY - 24 * s);
    ctx.lineTo(qx, qy - 24 * s);
    ctx.stroke();
    ctx.restore();

    for (let g = 4; g >= 1; g--) {
      const gu = max(0, u - g * 0.11);
      drawSprite(ctx, attackerImg, mix(attacker.x, king.x, gu), mix(attacker.footY, king.footY, gu), attacker.size, {
        rot: ux >= 0 ? 0.24 : -0.24,
        alpha: 0.16 * (5 - g),
        glowColor: '#ff7096',
        glowBlur: 12,
      });
    }
    drawSprite(ctx, attackerImg, qx, qy, attacker.size * 1.06, {
      rot: ux >= 0 ? 0.26 : -0.26,
      scaleX: 1.18,
      scaleY: 0.88,
      glowColor: '#ffd565',
      glowBlur: 24,
    });
  } else {
    const after = t - imp;
    const slashP = ramp(after, 0, 0.34);

    if (slashP < 1) {
      ctx.save();
      ctx.translate(king.x, king.y - 10 * s);
      ctx.rotate(ang);
      ctx.globalAlpha = 1 - slashP;
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = '#ff7096';
      ctx.shadowBlur = 18;
      ctx.lineWidth = mix(13, 1.5, slashP) * s;
      ctx.beginPath();
      ctx.moveTo(-130 * s, -48 * s);
      ctx.quadraticCurveTo(0, -10 * s, 140 * s, 44 * s);
      ctx.stroke();

      ctx.strokeStyle = '#ffd565';
      ctx.lineWidth = mix(17, 2, slashP) * s;
      ctx.beginPath();
      ctx.arc(0, 0, 72 * s, -1.2, 1.1);
      ctx.stroke();
      ctx.restore();
    }

    drawShockwaveRing(ctx, king.x, king.y, after / 0.52, unit * 2.65, '#ff7096', 8 * s, pov3d);
    drawShockwaveRing(ctx, king.x, king.y, (after - 0.05) / 0.58, unit * 3.25, '#ffd565', 4 * s, pov3d);
    drawDustAndShards(ctx, king.x, king.y - 12 * s, after, unit, 22, shardPalette);

    const settle = easeOutElastic(ramp(after, 0, 0.38));
    drawSprite(ctx, attackerImg, king.x, king.footY, king.size * 1.05, {
      rot: (1 - settle) * (ux >= 0 ? 0.25 : -0.25),
      scaleX: mix(1.22, 1, settle),
      scaleY: mix(0.84, 1, settle),
      glowColor: '#ffd565',
      glowBlur: max(0, 22 * (1 - after * 1.1)),
    });
  }
}

function drawLeap(ctx: CanvasRenderingContext2D, input: CheckmateSceneInput, t: number) {
  const { attacker, king, attackerImg, kingImg, unit, pov3d, spec, width, winner } = input;
  const imp = spec.impactTime;
  const s = unit / 68;
  const dir = king.x >= attacker.x ? 1 : -1;
  const shardPalette = ['#bd93ff', '#ffd565', '#ffffff', winner === 'w' ? '#4e6575' : '#e6d6b5'];

  if (t >= imp) {
    drawGroundCracks(ctx, king.x, king.y + unit * 0.14, unit * 1.3, ramp(t, imp, imp + 0.16), pov3d);
  }

  // King -> Smash-style spiral KO + distant star ping
  if (t < imp) {
    const panic = ramp(t, 0.26, imp);
    drawSprite(ctx, kingImg, king.x + sin(t * 68) * 3 * s * panic, king.footY, king.size);
    if (panic > 0.2) drawPanicSweat(ctx, king.x, king.footY - king.size * 0.5, unit, t);
  } else {
    const after = t - imp;
    const kx = king.x + dir * after * 320 * s;
    const ky = king.footY - after * 430 * s + 190 * s * after * after;
    const sc = max(0.08, 1 - after * 0.95);
    drawSprite(ctx, kingImg, kx, ky, king.size * sc, {
      rot: dir * after * 18,
      alpha: 1 - ramp(after, 0.52, 0.82),
      anchorBottom: false,
    });
    if (after > 0.62 && after < 1.1) {
      const ping = sin(ramp(after, 0.62, 1.1) * PI);
      const px = max(36, min(width - 36, king.x + dir * 210 * s));
      const py = max(38, king.footY - 190 * s);
      drawStarFlare(ctx, px, py, 34 * s * ping, ping, '#ffffff');
    }
  }

  // Knight windup -> towering parabolic leap -> Volt dive impact
  if (t < 0.19) {
    const w = ramp(t, 0, 0.19);
    drawSprite(ctx, attackerImg, attacker.x, attacker.footY, attacker.size, {
      rot: -dir * 0.22 * sin(w * PI),
      scaleX: 1 + 0.18 * sin(w * PI),
      scaleY: 1 - 0.18 * sin(w * PI),
    });
  } else if (t < imp) {
    const u = ramp(t, 0.19, imp);
    const nx = mix(attacker.x, king.x, smooth(u));
    const groundY = mix(attacker.footY, king.footY, smooth(u));
    const arcH = sin(u * PI) * 215 * s;
    const ny = groundY - arcH;
    const depthScale = 1 + sin(u * PI) * 0.46;

    ctx.save();
    ctx.fillStyle = `rgba(10, 14, 30, ${0.32 - sin(u * PI) * 0.16})`;
    ctx.beginPath();
    ctx.ellipse(nx, groundY - 4 * s, 26 * s * (1 - sin(u * PI) * 0.35), 10 * s, 0, 0, PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(189, 147, 255, 0.68)';
    ctx.lineWidth = 5.5 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k <= 14; k++) {
      const tu = max(0, u - (14 - k) * 0.025);
      const tx = mix(attacker.x, king.x, smooth(tu));
      const ty = mix(attacker.footY, king.footY, smooth(tu)) - sin(tu * PI) * 215 * s - 28 * s;
      if (k === 0) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.stroke();
    ctx.restore();

    drawSprite(ctx, attackerImg, nx, ny, attacker.size * depthScale, {
      rot: mix(-dir * 0.35, dir * 0.45, u),
      glowColor: '#bd93ff',
      glowBlur: 22 * sin(u * PI),
    });
  } else {
    const after = t - imp;
    drawShockwaveRing(ctx, king.x, king.y + 8 * s, after / 0.52, unit * 2.75, '#bd93ff', 9 * s, pov3d);
    drawShockwaveRing(ctx, king.x, king.y + 8 * s, (after - 0.06) / 0.58, unit * 3.4, '#ffd565', 4 * s, pov3d);
    drawSmokeRing(ctx, king.x, king.y + 8 * s, after, unit, pov3d, 10);
    drawDustAndShards(ctx, king.x, king.y, after, unit, 18, shardPalette);

    if (after < 0.28) {
      for (let b = 0; b < 4; b++) {
        const ba = b * (PI / 2) + 0.4 + after * 3;
        drawBolt(
          ctx,
          king.x,
          king.y - 16 * s,
          king.x + cos(ba) * 110 * s,
          king.y - 16 * s + sin(ba) * 72 * s,
          Math.floor(t * 24) + b * 7,
          '#bd93ff',
          3.2 * s,
        );
      }
    }

    const settle = easeOutElastic(ramp(after, 0, 0.42));
    drawSprite(ctx, attackerImg, king.x, king.footY, king.size * 1.05, {
      scaleX: mix(1.32, 1, settle),
      scaleY: mix(0.72, 1, settle),
      glowColor: '#bd93ff',
      glowBlur: max(0, 26 * (1 - after * 1.3)),
    });
  }
}

function drawBeam(ctx: CanvasRenderingContext2D, input: CheckmateSceneInput, t: number) {
  const { attacker, king, attackerImg, kingImg, unit, pov3d, spec, winner } = input;
  const imp = spec.impactTime;
  const s = unit / 68;
  const crownStyle = winner === 'w' ? 'dark' : 'ivory';
  const shardPalette = ['#79eed9', '#ffd565', '#ffffff', winner === 'w' ? '#4e6575' : '#e6d6b5'];

  const lift = t < 1.1 ? sin(min(1, t / 0.28) * PI * 0.5) * 16 * s * (1 - ramp(t, 0.88, 1.12)) : 0;
  const orbX = attacker.x;
  const orbY = attacker.footY - attacker.size * 0.72 - lift;
  const targetX = king.x;
  const targetY = king.footY - king.size * 0.36;

  // Scorch mark on King square
  if (t >= imp) {
    const scP = ramp(t, imp, imp + 0.25);
    ctx.save();
    ctx.translate(king.x, king.y + unit * 0.12);
    ctx.scale(1, pov3d ? 0.56 : 0.86);
    const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, unit * 1.05 * scP);
    sg.addColorStop(0, 'rgba(14, 18, 32, 0.78)');
    sg.addColorStop(0.55, 'rgba(121, 238, 217, 0.34)');
    sg.addColorStop(1, 'rgba(121, 238, 217, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(0, 0, unit * 1.05 * scP, 0, PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Spinning rune halo beneath levitating Bishop
  if (t < 0.95) {
    const ch = ramp(t, 0, 0.4) * (1 - ramp(t, 0.84, 0.95));
    ctx.save();
    ctx.translate(attacker.x, attacker.footY - 4 * s);
    ctx.scale(1, pov3d ? 0.52 : 0.82);
    ctx.rotate(t * 3.2);
    ctx.strokeStyle = `rgba(121, 238, 217, ${0.88 * ch})`;
    ctx.lineWidth = 3 * s;
    ctx.setLineDash([12 * s, 8 * s]);
    ctx.beginPath();
    ctx.arc(0, 0, 36 * s * ch, 0, PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawSprite(ctx, attackerImg, attacker.x, attacker.footY - lift, attacker.size, {
    glowColor: '#79eed9',
    glowBlur: t < 0.95 ? 20 : 0,
  });

  if (t < imp) {
    const ch = ramp(t, 0.05, imp);
    drawStarFlare(ctx, orbX, orbY, (24 + 24 * ch) * s, ch, '#d9ffff');
    if (t > 0.24) {
      const lock = ramp(t, 0.24, imp);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 213, 101, ${0.42 + 0.55 * lock})`;
      ctx.lineWidth = 2 * s;
      ctx.setLineDash([7 * s, 7 * s]);
      ctx.beginPath();
      ctx.moveTo(orbX, orbY);
      ctx.lineTo(targetX, targetY);
      ctx.stroke();
      ctx.restore();
    }
  }

  // King reaction & disintegration
  if (t < imp) {
    const f = ramp(t, 0.24, imp);
    drawSprite(ctx, kingImg, king.x + sin(t * 65) * 2.5 * s * f, king.footY, king.size);
    if (f > 0.2) drawPanicSweat(ctx, king.x, king.footY - king.size * 0.5, unit, t);
  } else {
    const after = t - imp;
    if (after < 0.36) {
      const heat = ramp(after, 0, 0.36);
      drawSprite(ctx, kingImg, king.x + sin(t * 95) * 6 * s, king.footY, king.size, {
        scaleX: 1 + heat * 0.16,
        scaleY: 1 - heat * 0.12,
        alpha: 1 - pow(heat, 2.2),
        glowColor: '#ffffff',
        glowBlur: 24,
      });
      drawGlow(ctx, targetX, targetY, unit * 1.15, 'rgba(255, 255, 240, 0.85)', sin(heat * PI));
    }
    const dropP = ramp(after, 0.16, 0.62);
    const cy = mix(king.footY - king.size * 0.78, king.footY - 12 * s, easeOutElastic(dropP));
    const crot = mix(0, 1.35, easeOutCubic(dropP));
    drawCrownCross(ctx, king.x + 6 * s, cy, crot, 1.02 * s, 1, crownStyle);

    if (after > 0.28) {
      const sm = ramp(after, 0.28, 1.08);
      for (let i = 0; i < 4; i++) {
        const py = king.footY - 18 * s - sm * (52 + i * 20) * s;
        const px = king.x + sin(t * 5 + i * 2) * 12 * s;
        ctx.save();
        ctx.globalAlpha = (1 - sm) * 0.45;
        ctx.fillStyle = '#d9faff';
        ctx.beginPath();
        ctx.arc(px, py, (7 + sm * 11) * s, 0, PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Diagonal orbital smite beam
  if (t >= imp && t < imp + 0.44) {
    const bp = ramp(t, imp, imp + 0.44);
    const beamW = (1 - pow(bp, 1.8)) * 40 * s;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(121, 238, 217, 0.42)';
    ctx.lineWidth = beamW * 1.9;
    ctx.beginPath();
    ctx.moveTo(orbX, orbY);
    ctx.lineTo(targetX, targetY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 213, 101, 0.9)';
    ctx.lineWidth = beamW;
    ctx.beginPath();
    ctx.moveTo(orbX, orbY);
    ctx.lineTo(targetX, targetY);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = max(2, beamW * 0.42);
    ctx.beginPath();
    ctx.moveTo(orbX, orbY);
    ctx.lineTo(targetX, targetY);
    ctx.stroke();
    ctx.restore();

    drawBolt(ctx, orbX, orbY, targetX, targetY, Math.floor(t * 30), '#79eed9', 3.4 * s);
    drawStarFlare(ctx, orbX, orbY, 42 * s * (1 - bp), 1 - bp, '#ffffff');
    drawStarburst(
      ctx,
      targetX,
      targetY,
      12,
      92 * s * (1 - bp * 0.4),
      36 * s,
      t * 7,
      '#ffffff',
      '#79eed9',
      1 - bp,
    );
  }

  if (t >= imp) {
    const after = t - imp;
    drawShockwaveRing(ctx, king.x, king.y + 6 * s, after / 0.55, unit * 2.7, '#79eed9', 8 * s, pov3d);
    drawDustAndShards(ctx, king.x, king.y - 16 * s, after, unit, 20, shardPalette);
  }
}

function drawUppercut(ctx: CanvasRenderingContext2D, input: CheckmateSceneInput, t: number) {
  const { attacker, king, attackerImg, kingImg, unit, pov3d, spec } = input;
  const imp = spec.impactTime;
  const s = unit / 68;
  const dir = king.x >= attacker.x ? 1 : -1;
  const shardPalette = ['#b9fb80', '#ffd565', '#fff8d6', '#dd355d'];

  // King -> rocketed sky-high, crown flips onto Pawn's head!
  if (t < imp) {
    drawSprite(ctx, kingImg, king.x, king.footY, king.size);
  } else {
    const after = t - imp;
    const kx = king.x + dir * after * 255 * s;
    const ky = king.footY - after * 490 * s + 390 * s * after * after;
    drawSprite(ctx, kingImg, kx, ky, king.size, {
      rot: dir * (0.4 + after * 14),
      scaleX: 0.9,
      scaleY: 1.15,
      alpha: 1 - ramp(after, 0.5, 0.85),
      anchorBottom: false,
    });
    const crownLand = ramp(after, 0.22, 0.82);
    const cx = king.x;
    const cy =
      mix(king.footY - king.size * 0.82, king.footY - attacker.size * 0.84, easeOutCubic(crownLand)) -
      sin(crownLand * PI) * 135 * s;
    drawCrownCross(ctx, cx, cy, (1 - crownLand) * 12, 0.92 * s, 1, 'gold');
  }

  // Pawn windup -> supercharged rocket uppercut -> bouncy victory hop
  if (t < 0.26) {
    const w = ramp(t, 0, 0.26);
    const hop = abs(sin(w * PI * 2)) * 12 * s;
    drawGlow(ctx, attacker.x, attacker.footY - 26 * s, 54 * s * w, '#b9fb80', 0.65 * w);
    drawSprite(ctx, attackerImg, attacker.x - dir * 10 * s * w, attacker.footY - hop, attacker.size, {
      rot: -dir * 0.2 * w,
      scaleX: 1 + 0.14 * sin(w * PI),
      scaleY: 1 - 0.14 * sin(w * PI),
      glowColor: '#ffd565',
      glowBlur: 18 * w,
    });
  } else if (t < imp) {
    const u = easeInCubic(ramp(t, 0.26, imp));
    const px = mix(attacker.x, king.x, u);
    const py = mix(attacker.footY, king.footY, u) - sin(u * PI) * 26 * s;
    drawSmokeRing(ctx, attacker.x, attacker.y, t - 0.26, unit, pov3d, 6);
    drawGlow(ctx, px, py - 24 * s, 56 * s, '#ffd565', 0.72);
    drawSprite(ctx, attackerImg, px, py, attacker.size * 1.1, {
      rot: dir * 0.32,
      scaleX: 1.24,
      scaleY: 0.84,
      glowColor: '#b9fb80',
      glowBlur: 22,
    });
  } else {
    const after = t - imp;
    drawShockwaveRing(ctx, king.x, king.y - 14 * s, after / 0.5, unit * 2.55, '#b9fb80', 8 * s, pov3d);
    drawShockwaveRing(ctx, king.x, king.y - 14 * s, (after - 0.05) / 0.55, unit * 3.2, '#ffd565', 5 * s, pov3d);
    drawDustAndShards(ctx, king.x, king.y - 20 * s, after, unit, 20, shardPalette);

    if (after < 0.18) {
      drawStarburst(
        ctx,
        king.x,
        king.y - 24 * s,
        11,
        125 * s,
        46 * s,
        after * 9,
        '#fff7b0',
        '#b9fb80',
        1 - after / 0.18,
      );
    }

    const bounce = after > 0.28 && after < 0.88 ? abs(sin((after - 0.28) * PI * 3.3)) * 20 * s : 0;
    drawSprite(ctx, attackerImg, king.x, king.footY - bounce, king.size, {
      scaleX: bounce > 4 ? 0.9 : 1.05,
      scaleY: bounce > 4 ? 1.14 : 0.96,
      glowColor: '#ffd565',
      glowBlur: 18,
    });
  }
}

export function drawCheckmateScene(
  ctx: CanvasRenderingContext2D,
  input: CheckmateSceneInput,
  t: number,
) {
  const { width, height, spec, king, unit } = input;
  const imp = spec.impactTime;
  const s = unit / 68;

  ctx.clearRect(0, 0, width, height);

  // Subtle dark dramatic spotlight vignette around the board during climax
  const dim = ramp(t, 0.14, imp) * 0.32 * (1 - ramp(t, imp + 1.0, CHECKMATE_DURATION_SEC));
  if (dim > 0.01) {
    const vg = ctx.createRadialGradient(king.x, king.y, unit * 1.1, width * 0.5, height * 0.5, max(width, height) * 0.78);
    vg.addColorStop(0, 'rgba(6, 12, 32, 0)');
    vg.addColorStop(1, `rgba(6, 12, 32, ${dim + 0.18})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, width, height);
  }

  // Impact camera shake on the VFX layer
  let shakeX = 0;
  let shakeY = 0;
  if (t >= imp && t < imp + 0.34) {
    const decay = 1 - (t - imp) / 0.34;
    const mag = 13 * decay * decay * s;
    shakeX = sin(t * 145) * mag;
    shakeY = cos(t * 172) * mag * 0.85;
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);

  switch (spec.kind) {
    case 'stomp':
      drawStomp(ctx, input, t);
      break;
    case 'strike':
      drawStrike(ctx, input, t);
      break;
    case 'leap':
      drawLeap(ctx, input, t);
      break;
    case 'beam':
      drawBeam(ctx, input, t);
      break;
    case 'uppercut':
      drawUppercut(ctx, input, t);
      break;
  }

  // Hitstop white/gold impact flash + radial anime impact lines
  if (t >= imp && t < imp + 0.095) {
    const fl = 1 - (t - imp) / 0.095;
    ctx.save();
    ctx.fillStyle = `rgba(255, 248, 210, ${fl * 0.34})`;
    ctx.fillRect(-20, -20, width + 40, height + 40);

    ctx.strokeStyle = `rgba(255, 255, 255, ${fl * 0.58})`;
    ctx.lineWidth = 2.4 * s;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * PI * 2;
      const r1 = (78 + hash(i * 5) * 42) * s;
      const r2 = max(width, height);
      ctx.beginPath();
      ctx.moveTo(king.x + cos(a) * r1, king.y + sin(a) * r1);
      ctx.lineTo(king.x + cos(a) * r2, king.y + sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}
