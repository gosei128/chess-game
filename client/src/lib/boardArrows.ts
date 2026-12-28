import { squareToGridCoords, type PieceColor, type PieceType, type Square } from '@arcade-chess/shared';

export interface BoardArrowGeometry {
  isKnight: boolean;
  /** Centerline path for the arrow shaft (uses smooth quadratic Bezier bend on Knight L-moves). */
  shaftPath: string;
  /** Filled arrowhead path with gently rounded tip/wings. */
  headPath: string;
  /** Subtle inner glossy highlight path along the shaft. */
  sheenPath: string;
}

export const PIECE_DISPLAY_NAMES: Record<PieceType, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

export function isKnightGridDelta(dCol: number, dRow: number): boolean {
  const adCol = Math.abs(dCol);
  const adRow = Math.abs(dRow);
  return (adCol === 1 && adRow === 2) || (adCol === 2 && adRow === 1);
}

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function buildRoundedHeadPath(
  tipX: number,
  tipY: number,
  ux: number,
  uy: number,
  headLen = 35,
  headHalf = 22.5,
): string {
  const px = -uy;
  const py = ux;
  const baseX = tipX - ux * headLen;
  const baseY = tipY - uy * headLen;
  // Slightly inset base center gives the arrowhead a sleek modern chevron contour
  const indentX = baseX + ux * 5;
  const indentY = baseY + uy * 5;
  const leftX = baseX + px * headHalf;
  const leftY = baseY + py * headHalf;
  const rightX = baseX - px * headHalf;
  const rightY = baseY - py * headHalf;

  return [
    `M ${fmt(tipX)} ${fmt(tipY)}`,
    `L ${fmt(leftX)} ${fmt(leftY)}`,
    `Q ${fmt(indentX)} ${fmt(indentY)} ${fmt(rightX)} ${fmt(rightY)}`,
    'Z',
  ].join(' ');
}

/**
 * Computes smooth SVG geometry in an 800x800 board viewBox (100 units per square).
 * Knight jumps automatically bend in a classic 2-then-1 L-shape with a smooth rounded elbow.
 */
export function buildBoardArrowGeometry(
  fromSquare: Square,
  toSquare: Square,
  orientation: PieceColor,
): BoardArrowGeometry {
  const from = squareToGridCoords(fromSquare, orientation);
  const to = squareToGridCoords(toSquare, orientation);

  const x1 = from.col * 100 + 50;
  const y1 = from.row * 100 + 50;
  const x2 = to.col * 100 + 50;
  const y2 = to.row * 100 + 50;

  const dCol = to.col - from.col;
  const dRow = to.row - from.row;
  const headLen = 35;
  const headHalf = 22.5;
  const tipInset = 7;
  const startInset = 23;
  // Tuck shaft slightly into the arrowhead base so there is never a gap
  const neckFromTip = headLen - 8;

  if (isKnightGridDelta(dCol, dRow)) {
    // Classic Chess.com / Lichess convention: travel 2 squares along the longer axis, then turn 90°
    const verticalFirst = Math.abs(dRow) === 2;
    const elbowX = verticalFirst ? x1 : x2;
    const elbowY = verticalFirst ? y2 : y1;

    const u1x = Math.sign(elbowX - x1);
    const u1y = Math.sign(elbowY - y1);
    const u2x = Math.sign(x2 - elbowX);
    const u2y = Math.sign(y2 - elbowY);

    const startX = x1 + u1x * startInset;
    const startY = y1 + u1y * startInset;

    const cornerRadius = 30;
    const bendInX = elbowX - u1x * cornerRadius;
    const bendInY = elbowY - u1y * cornerRadius;
    const bendOutX = elbowX + u2x * cornerRadius;
    const bendOutY = elbowY + u2y * cornerRadius;

    const tipX = x2 - u2x * tipInset;
    const tipY = y2 - u2y * tipInset;
    const neckX = tipX - u2x * neckFromTip;
    const neckY = tipY - u2y * neckFromTip;

    const shaftPath = [
      `M ${fmt(startX)} ${fmt(startY)}`,
      `L ${fmt(bendInX)} ${fmt(bendInY)}`,
      `Q ${fmt(elbowX)} ${fmt(elbowY)} ${fmt(bendOutX)} ${fmt(bendOutY)}`,
      `L ${fmt(neckX)} ${fmt(neckY)}`,
    ].join(' ');

    // Subtle sheen slightly inset from the ends
    const sheenStartX = x1 + u1x * (startInset + 6);
    const sheenStartY = y1 + u1y * (startInset + 6);
    const sheenEndX = neckX - u2x * 6;
    const sheenEndY = neckY - u2y * 6;
    const sheenPath = [
      `M ${fmt(sheenStartX)} ${fmt(sheenStartY)}`,
      `L ${fmt(bendInX)} ${fmt(bendInY)}`,
      `Q ${fmt(elbowX)} ${fmt(elbowY)} ${fmt(bendOutX)} ${fmt(bendOutY)}`,
      `L ${fmt(sheenEndX)} ${fmt(sheenEndY)}`,
    ].join(' ');

    return {
      isKnight: true,
      shaftPath,
      headPath: buildRoundedHeadPath(tipX, tipY, u2x, u2y, headLen, headHalf),
      sheenPath,
    };
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const effStartInset = Math.min(startInset, len * 0.25);
  const startX = x1 + ux * effStartInset;
  const startY = y1 + uy * effStartInset;
  const tipX = x2 - ux * tipInset;
  const tipY = y2 - uy * tipInset;
  const neckX = tipX - ux * neckFromTip;
  const neckY = tipY - uy * neckFromTip;

  const shaftPath = `M ${fmt(startX)} ${fmt(startY)} L ${fmt(neckX)} ${fmt(neckY)}`;
  const sheenStartX = startX + ux * 6;
  const sheenStartY = startY + uy * 6;
  const sheenEndX = neckX - ux * 6;
  const sheenEndY = neckY - uy * 6;
  const sheenPath =
    len > 65 ? `M ${fmt(sheenStartX)} ${fmt(sheenStartY)} L ${fmt(sheenEndX)} ${fmt(sheenEndY)}` : shaftPath;

  return {
    isKnight: false,
    shaftPath,
    headPath: buildRoundedHeadPath(tipX, tipY, ux, uy, headLen, headHalf),
    sheenPath,
  };
}
