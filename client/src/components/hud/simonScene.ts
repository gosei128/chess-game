// Canvas port of design/simon-board/Simon.luau. Keep the 736 × 864 artboard,
// cubic control points and four-second choreography in the same units.
type Context = CanvasRenderingContext2D;
export type SimonScene = 'arranging' | 'review';
const { sin, cos, PI: pi } = Math;
const ink = '#60043e',
  white = '#ffffff',
  blue = '#3584df',
  navy = '#2372c7',
  pink = '#fa9990';
const cream = '#fff5dc',
  sage = '#90a779',
  gold = '#ffc400',
  orange = '#ffa509',
  lemon = '#ffdf54';
const rose = '#fb8081',
  blush = '#ff6478';

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function beat(t: number, start: number, peak: number, end: number) {
  return ease((t - start) / (peak - start)) * (1 - ease((t - peak) / (end - peak)));
}

// Alternating seconds and values. Equal consecutive values hold a pose.
function key(t: number, frames: number[]) {
  if (t <= frames[0]) return frames[1];
  for (let i = 2; i < frames.length; i += 2) {
    if (t < frames[i]) {
      const f = ease((t - frames[i - 2]) / (frames[i] - frames[i - 2]));
      return frames[i - 1] + (frames[i + 1] - frames[i - 1]) * f;
    }
  }
  return frames[frames.length - 1];
}

function push(ctx: Context, x: number, y: number, angle = 0, sx = 1, sy = sx) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(sx, sy);
}

function pivot(ctx: Context, x: number, y: number, angle: number, sx = 1, sy = sx) {
  push(ctx, x, y, angle, sx, sy);
  ctx.translate(-x, -y);
}

function cubic(ctx: Context, v: number[]) {
  ctx.beginPath();
  ctx.moveTo(v[0], v[1]);
  for (let i = 2; i < v.length; i += 6) {
    ctx.bezierCurveTo(v[i], v[i + 1], v[i + 2], v[i + 3], v[i + 4], v[i + 5]);
  }
}

function shape(ctx: Context, color: string, v: number[]) {
  cubic(ctx, v);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function line(ctx: Context, color: string, v: number[], width: number) {
  cubic(ctx, v);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function poly(ctx: Context, color: string, v: number[]) {
  ctx.beginPath();
  ctx.moveTo(v[0], v[1]);
  for (let i = 2; i < v.length; i += 2) ctx.lineTo(v[i], v[i + 1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function oval(ctx: Context, color: string, x: number, y: number, a: number, b: number) {
  const u = 0.552285 * a,
    h = 0.552285 * b;
  ctx.beginPath();
  ctx.moveTo(x - a, y);
  ctx.bezierCurveTo(x - a, y - h, x - u, y - b, x, y - b);
  ctx.bezierCurveTo(x + u, y - b, x + a, y - h, x + a, y);
  ctx.bezierCurveTo(x + a, y + h, x + u, y + b, x, y + b);
  ctx.bezierCurveTo(x - u, y + b, x - a, y + h, x - a, y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function board(ctx: Context) {
  const rim = [
    166, 619, 158, 630, 138, 630, 138, 664, 138, 693, 135, 713, 158, 732, 225, 784, 322, 872, 377, 908, 397,
    925, 425, 925, 445, 909, 520, 850, 612, 776, 666, 730, 688, 712, 682, 686, 682, 662, 681, 629, 655, 619,
    643, 611,
  ];
  shape(ctx, '#718c61', rim);
  const top = [
    166, 613, 221, 568, 334, 477, 384, 447, 403, 436, 420, 436, 439, 449, 516, 505, 609, 580, 661, 625, 686,
    645, 683, 671, 661, 693, 591, 752, 492, 833, 438, 871, 421, 885, 400, 884, 382, 871, 310, 815, 211, 735,
    158, 692, 135, 673, 130, 640, 166, 613,
  ];
  shape(ctx, sage, top);
  ctx.save();
  ctx.clip();
  for (let row = 0; row <= 3; row++) {
    for (let col = 0; col <= 3; col++) {
      if ((row + col) % 2 === 1) {
        const x = 410 + (col - row) * 70;
        const y = 439 + (col + row) * 55;
        poly(ctx, cream, [x, y, x + 70, y + 55, x, y + 110, x - 70, y + 55]);
      }
    }
  }
  oval(ctx, '#2a3b2330', 508, 527, 204, 94);
  ctx.restore();
}

// Each piece has its origin at the contact point so a lift never moves its shadow.
function piece(
  ctx: Context,
  kind: 'pawn' | 'bishop' | 'rook' | 'knight' | 'queen',
  dark: boolean,
  x: number,
  y: number,
  s: number,
  angle = 0,
) {
  const side = dark ? '#203341' : '#ead6b1';
  const face = dark ? '#354957' : '#fff2d5';
  const mid = dark ? '#293b47' : '#e8d6b3';
  const shine = dark ? '#4b6370' : '#fff5d9';
  push(ctx, x, y, angle, s, Math.abs(s));
  oval(ctx, side, 0, -13, 30, 18);
  poly(ctx, side, [-30, -22, 30, -22, 30, -13, -30, -13]);
  oval(ctx, face, 0, -22, 30, 18);
  if (kind === 'knight') {
    shape(
      ctx,
      mid,
      [
        -26, -26, -36, -58, -36, -110, -2, -110, 15, -111, 14, -94, 35, -82, 46, -72, 38, -52, 25, -57, 18,
        -59, 13, -64, 9, -64, 7, -50, 20, -41, 24, -25, 21, -12, -19, -10, -26, -26,
      ],
    );
    shape(ctx, mid, [0, -102, 8, -111, 15, -124, 17, -113, 20, -105, 19, -95, 18, -89]);
    oval(ctx, side, 6, -81, 3.6, 5);
    line(ctx, side, [-12, -67, -10, -59, 2, -57, 9, -64], 3);
    shape(ctx, face, [-28, -83, -24, -104, -11, -108, 2, -106, -9, -101, -18, -93, -28, -83]);
  } else {
    shape(
      ctx,
      mid,
      [
        -21, -25, -24, -35, -12, -36, -14, -66, -6, -82, 7, -82, 14, -66, 12, -33, 25, -35, 21, -25, 14, -15,
        -13, -15, -21, -25,
      ],
    );
    oval(ctx, face, 0, -56, 20, 11);
    oval(ctx, mid, 0, -62, 20, 11);
    if (kind === 'pawn') {
      oval(ctx, mid, 0, -77, 21, 21);
      oval(ctx, shine, -7, -84, 6, 6);
    } else if (kind === 'bishop') {
      shape(
        ctx,
        mid,
        [-19, -77, -20, -94, -5, -100, 0, -108, 9, -96, 21, -92, 19, -77, 16, -58, -15, -58, -19, -77],
      );
      line(ctx, '#9c9b72', [2, -82, 3, -85, 10, -94, 13, -99], 5);
      oval(ctx, face, 0, -109, 7, 7);
    } else {
      const rook = kind === 'rook';
      const h = rook ? -92 : -108;
      shape(ctx, mid, [
        -17,
        -69,
        -17,
        -80,
        -27,
        h + 20,
        -27,
        h,
        -16,
        h - 14,
        16,
        h - 14,
        27,
        h,
        27,
        h + 15,
        17,
        -82,
        17,
        -69,
        8,
        -61,
        -8,
        -61,
        -17,
        -69,
      ]);
      oval(ctx, face, 0, h, 27, 14);
      for (let j = 0; j <= 7; j++) {
        const a = (j * pi) / 4;
        const px = 22 * cos(a),
          py = h + 10 * sin(a);
        if (rook) {
          push(ctx, px, py, a * 0.14);
          poly(ctx, mid, [-7, -7, 7, -7, 7, 5, -7, 5]);
          poly(ctx, shine, [-7, -7, 4, -9, 8, -5, -3, -3]);
          ctx.restore();
        } else {
          oval(ctx, mid, px, py - 4, 7, 8);
        }
      }
      if (!rook) {
        oval(ctx, shine, 0, h - 11, 8, 8);
      }
    }
  }
  ctx.restore();
}

function chest(ctx: Context) {
  poly(ctx, '#aa6a3a', [179, 440, 254, 393, 289, 452, 207, 487]);
  poly(ctx, '#ce8b50', [179, 437, 255, 393, 288, 442, 209, 486]);
  poly(ctx, '#a76534', [190, 439, 252, 403, 276, 440, 213, 475]);
  poly(ctx, '#955329', [190, 439, 252, 403, 256, 412, 196, 447]);
  poly(ctx, '#b67540', [215, 478, 282, 442, 330, 478, 257, 539, 216, 511]);
  poly(ctx, '#df9c59', [257, 505, 329, 469, 330, 508, 257, 539]);
  poly(ctx, '#854c27', [215, 477, 282, 444, 325, 472, 256, 505]);
  piece(ctx, 'pawn', false, 268, 490, 0.48, 0.62);
  piece(ctx, 'pawn', true, 278, 517, 0.53, -0.74);
  poly(ctx, '#b67540', [215, 477, 257, 505, 257, 539, 216, 511]);
  poly(ctx, '#d79353', [257, 505, 329, 468, 330, 506, 257, 539]);
  piece(ctx, 'queen', true, 231, 525, 0.41, -1.86);
}

function crown(ctx: Context, sway: number) {
  pivot(ctx, 500, 282, sway);
  shape(
    ctx,
    orange,
    [
      406, 143, 403, 130, 437, 120, 453, 119, 468, 117, 462, 141, 468, 150, 480, 149, 490, 149, 498, 149, 501,
      140, 497, 114, 515, 118, 538, 121, 560, 121, 558, 136, 558, 146, 556, 152, 555, 157, 564, 159, 574, 162,
      582, 164, 587, 154, 585, 134, 601, 140, 620, 147, 645, 164, 638, 179, 626, 215, 612, 262, 604, 281, 577,
      320, 430, 300, 417, 262,
    ],
  );
  shape(
    ctx,
    gold,
    [
      405, 142, 417, 150, 431, 148, 437, 160, 438, 177, 441, 184, 442, 192, 451, 196, 462, 198, 471, 198, 475,
      187, 474, 156, 488, 159, 503, 161, 532, 161, 540, 167, 549, 171, 536, 194, 539, 209, 555, 212, 575, 208,
      581, 207, 586, 192, 590, 176, 597, 174, 607, 172, 630, 170, 640, 165, 632, 198, 619, 234, 612, 257, 580,
      294, 435, 282, 415, 244,
    ],
  );
  line(ctx, lemon, [409, 141, 413, 129, 440, 125, 454, 123], 8);
  line(
    ctx,
    lemon,
    [409, 141, 416, 152, 434, 148, 435, 161, 438, 174, 436, 192, 441, 194, 451, 198, 459, 200, 469, 201],
    9,
  );
  line(ctx, lemon, [484, 164, 501, 166, 527, 167, 538, 171], 9);
  line(
    ctx,
    lemon,
    [
      543, 213, 557, 214, 577, 212, 583, 211, 588, 204, 591, 186, 596, 179, 600, 177, 625, 176, 634, 167, 638,
      162, 614, 148, 599, 144,
    ],
    9,
  );
  line(ctx, lemon, [511, 121, 526, 121, 545, 126, 553, 128], 7);
  push(ctx, 499, 237, 0.15);
  shape(
    ctx,
    '#37d2b8',
    [
      -19, 3, -23, -1, -21, -4, -16, -8, -10, -12, -3, -21, 1, -21, 6, -21, 16, -8, 20, -4, 23, 0, 18, 5, 15,
      8, 9, 13, 4, 21, 0, 21, -4, 21, -15, 7, -19, 3,
    ],
  );
  ctx.restore();
  ctx.restore();
}

function body(ctx: Context, s: number) {
  push(ctx, 699, 480, 0.09 * sin(2 * s));
  shape(
    ctx,
    blue,
    [0, -8, 42, -4, 95, 15, 100, 45, 102, 75, 69, 77, 52, 64, 46, 59, 64, 55, 59, 46, 41, 52, 18, 59, 0, 54],
  );
  poly(ctx, pink, [17, 9, 75, 30, 63, 52, 10, 39]);
  ctx.restore();
  shape(
    ctx,
    blue,
    [494, 382, 655, 217, 802, 388, 730, 508, 770, 584, 642, 620, 597, 582, 514, 551, 474, 457, 494, 382],
  );
  shape(
    ctx,
    '#1a65ba',
    [
      635, 328, 740, 370, 716, 468, 691, 503, 708, 522, 708, 538, 704, 555, 694, 518, 671, 489, 652, 467, 704,
      429, 665, 349, 635, 328,
    ],
  );
  line(ctx, '#165cb6', [708, 553, 718, 545, 729, 526, 732, 517], 4);
}

function drop(ctx: Context, x: number, y: number, a: number, k: number) {
  if (k < 0.01) {
    return;
  }
  push(ctx, x, y, a, k, k);
  shape(ctx, '#a7e0fa', [0, 0, -9, -18, -17, -39, 0, -39, 16, -39, 11, -17, 0, 0]);
  ctx.restore();
}

function face(ctx: Context, s: number, review: boolean, look: number) {
  const blink = 1 - 0.97 * beat(s, 4.3, 4.54, 4.78);
  oval(ctx, pink, 374, 371, 29, 32);
  shape(
    ctx,
    ink,
    [
      365, 352, 342, 259, 417, 219, 501, 239, 604, 243, 680, 258, 655, 374, 635, 449, 646, 523, 579, 568, 525,
      608, 415, 598, 379, 525, 347, 466, 360, 430, 365, 352,
    ],
  );
  oval(ctx, pink, 637, 414, 32, 32);
  shape(ctx, ink, [617, 372, 642, 368, 631, 418, 626, 454, 624, 476, 599, 454, 593, 436]);
  shape(
    ctx,
    pink,
    [
      370, 418, 372, 366, 370, 322, 416, 303, 470, 339, 494, 337, 558, 331, 588, 330, 600, 363, 613, 389, 605,
      490, 578, 522, 531, 534, 520, 594, 460, 540, 430, 543, 406, 544, 400, 520, 402, 501, 380, 481, 368, 446,
      370, 418,
    ],
  );
  crown(ctx, 0.035 * sin(2 * s - 0.4));
  shape(
    ctx,
    ink,
    [430, 298, 446, 245, 533, 268, 519, 323, 508, 374, 433, 345, 460, 311, 449, 314, 437, 307, 430, 298],
  );
  line(ctx, '#480331', [452, 319, 457, 291, 498, 302, 484, 325], 7);
  push(ctx, 571, 467, -0.4);
  oval(ctx, blush, 0, 0, 22, 14);
  ctx.restore();
  oval(ctx, blush, 386, 417, 16, 14);
  line(ctx, rose, [497, 355, 495, 364, 496, 368, 500, 373], 5);
  if (review) {
    line(ctx, ink, [392, 338, 414, 325, 429, 330, 442, 348], 22);
    line(ctx, ink, [503, 398, 520, 403, 534, 401, 548, 391], 22);
    line(ctx, '#e87074', [514, 421, 505, 425, 500, 430, 498, 437, 511, 430, 532, 429, 546, 433], 7);
    oval(ctx, white, 405, 414, 35, 51 * blink);
    oval(ctx, ink, 400 + look * 6, 423, 17, 23 * blink);
    line(ctx, '#bc4961', [452, 504, 458, 494, 469, 496, 480, 508], 7);
    shape(ctx, ink, [425, 522, 460, 503, 476, 540, 530, 533, 508, 579, 431, 559, 425, 522]);
  } else {
    line(ctx, ink, [398, 348, 413, 350, 425, 346, 436, 336], 22);
    line(ctx, ink, [519, 358, 529, 372, 541, 381, 556, 382], 22);
    oval(ctx, white, 416, 403, 31, 42 * blink);
    oval(ctx, white, 519, 427, 38, 40 * blink);
    oval(ctx, ink, 413 + look * 11, 403 + 23 * blink, 5.5, 6 * blink);
    oval(ctx, ink, 507 + look * 11, 427 + 20 * blink, 5.5, 6 * blink);
    pivot(ctx, 465, 478, 0, 1, 1 + 0.09 * sin(4 * s));
    shape(
      ctx,
      '#940854',
      [412, 507, 418, 441, 524, 466, 521, 531, 519, 579, 477, 526, 444, 532, 418, 536, 410, 528, 412, 507],
    );
    shape(ctx, '#fc3171', [459, 534, 469, 512, 493, 507, 519, 519, 530, 584, 480, 531, 459, 534]);
    shape(ctx, white, [428, 470, 442, 473, 470, 485, 486, 498, 454, 504, 427, 494, 428, 470]);
    ctx.restore();
    drop(ctx, 590, 389 + 9 * sin(2 * s), pi, 0.85);
  }
  pivot(ctx, 452, 454, 0.035 * sin(2 * s + 0.6));
  shape(
    ctx,
    ink,
    [
      454, 447, 422, 435, 405, 452, 391, 434, 383, 421, 369, 435, 376, 452, 382, 479, 433, 490, 453, 474, 477,
      505, 532, 518, 542, 488, 549, 467, 525, 458, 525, 473, 506, 485, 491, 444, 454, 447,
    ],
  );
  oval(ctx, blush, 455, 443, 22, 14);
  ctx.restore();
}

function sleeve(ctx: Context, x: number, y: number, left: boolean) {
  if (left) {
    line(ctx, navy, [461, 446, 422, 445, x + 52, y - 67, x, y], 105);
    line(ctx, blue, [461, 431, 425, 428, x + 47, y - 74, x, y - 11], 104);
  } else {
    line(ctx, navy, [633, 427, 687, 502, 644, 584, x, y], 118);
    line(ctx, blue, [637, 421, 685, 481, 648, 576, x, y - 9], 121);
  }
}

function hand(ctx: Context, x: number, y: number, left: boolean, open: number) {
  if (!left) {
    push(ctx, x, y);
    shape(
      ctx,
      pink,
      [
        -35, -34, 2, -45, 40, -33, 44, -4, 47, 12, 40, 31, 28, 40, 14, 56, 7, 40, 10, 34, -1, 54, -17, 42,
        -11, 29, -22, 45, -36, 33, -27, 17, -22, 8, -10, -6, -10, -12, -21, -18, -31, 8, -42, 4, -56, -3, -37,
        -19, -36, -21, -61, -24, -49, -35, -35, -34,
      ],
    );
    line(ctx, rose, [11, 34, 15, 27, 18, 21, 21, 20], 3);
    line(ctx, rose, [-10, 29, -7, 23, -4, 18, 0, 15], 3);
    line(ctx, rose, [-37, -20, -30, -24, -23, -27, -15, -26], 3);
    ctx.restore();
    return;
  }
  push(ctx, x, y, 0.28);
  shape(
    ctx,
    pink,
    [
      -58, 27, -35, -4, -46, -37, -5, -46, 44, -57, 64, -7, 53, 14, 48, 25, 36, 21, 32, -6, 10, -14, -3, 16,
      -13, 31, -20, 42, -33, 33, -34, 28, -55, 52, -71, 41, -58, 27,
    ],
  );
  line(ctx, pink, [-31, 3, -38, 18, -29, 31, -14, 32], 22);
  line(ctx, rose, [-32, 5, -34, 14, -31, 24, -28, 26], 3);
  line(ctx, pink, [-12, 2, -17, 19, -9, 29, 10 - open * 9, 33], 24);
  line(ctx, rose, [-14, 4, -17, 20, -10, 26, -6, 28], 3);
  ctx.restore();
}

// Lift first, travel horizontally, then land. Fingers settle a beat after the foot.
function arrange(ctx: Context, t: number, s: number) {
  const queenTravel = key(t, [0, 0, 0.14, 0, 0.72, 1, 1.92, 1, 2.55, 0, 4, 0]);
  const knightTravel = key(t, [0, 0, 1, 0, 1.57, 1, 2.9, 1, 3.5, 0, 4, 0]);
  const queenLift = beat(t, 0.04, 0.39, 0.81) + beat(t, 1.82, 2.22, 2.64);
  const knightLift = beat(t, 0.88, 1.25, 1.66) + beat(t, 2.79, 3.18, 3.62);
  const queenX = 338 - 65 * queenTravel,
    queenY = 664 - 54 * queenTravel;
  const knightX = 554 + 65 * knightTravel,
    knightY = 724 - 55 * knightTravel;
  const queenHeight = queenLift * 42,
    knightHeight = knightLift * 39;
  const tilt = -0.14 + 0.23 * queenTravel + 0.06 * sin(2 * pi * queenTravel);
  const leftX = queenX + 108 * sin(tilt) - 19,
    leftY = queenY - 111 * cos(tilt) - queenHeight;
  const rightX = knightX + 35,
    rightY = knightY - 86 - knightHeight;
  sleeve(ctx, leftX + 14, leftY - 15, true);
  sleeve(ctx, rightX + 8, rightY - 11, false);
  const look = key(t, [0, -1, 0.57, -1, 0.85, 1, 1.5, 1, 1.78, -1, 2.42, -1, 2.75, 1, 3.45, 1, 3.83, -1]);
  push(ctx, look * 9, 5 * sin(2 * s) - 8 * (queenLift + knightLift));
  pivot(ctx, 509, 412, 0.045 * look + 0.023 * sin(4 * s));
  face(ctx, s, false, look);
  ctx.restore();
  ctx.restore();
  for (let i = 0; i <= 3; i++) {
    const f = (t + i * 0.51) % 1;
    const right = i >= 2;
    const dir = right ? 1 : -1;
    const row = i % 2;
    drop(
      ctx,
      (right ? 666 : 334) + dir * 32 * f,
      311 + row * 42 - 19 * f + (right ? -31 : 0),
      dir * (1.04 + 0.44 * row),
      Math.max(0, sin(pi * f)) * (1 + row * 0.22),
    );
  }
  oval(ctx, '#27332028', queenX + 3, queenY + 4, 28 - 8 * queenLift, 14 - 4 * queenLift);
  oval(ctx, '#27332028', knightX + 3, knightY + 4, 28 - 8 * knightLift, 14 - 4 * knightLift);
  piece(ctx, 'queen', false, queenX, queenY - queenHeight, 0.99, tilt);
  piece(ctx, 'knight', true, knightX, knightY - knightHeight, -1, 0);
  hand(ctx, leftX, leftY, true, 1 - queenLift);
  hand(ctx, rightX, rightY, false, 1 - knightLift);
}

function arrow(ctx: Context, t: number) {
  const progress = key(t, [0, 1, 0.38, 1, 0.64, 0, 1.18, 0, 2.27, 1, 4, 1]);
  for (let i = 0; i <= 4; i++) {
    const a = i / 5;
    const b = a + 0.11;
    const k = ease((progress - a) * 8);
    if (k > 0.01) {
      const x = 375 + 79 * a,
        y = 620 - 14 * sin(pi * a);
      const xx = 375 + 79 * b,
        yy = 620 - 14 * sin(pi * b);
      line(ctx, cream, [x, y, x, y, xx, yy, xx, yy], 5 * k);
    }
  }
  if (progress > 0.91) {
    line(ctx, cream, [441, 621, 446, 621, 451, 621, 455, 621, 455, 617, 454, 614, 453, 611], 5);
  }
}

function reviewPose(ctx: Context, t: number, s: number) {
  const scan = key(t, [0, 0, 0.62, -1, 1.12, -1, 2.28, 1, 2.92, 1, 3.64, 0, 4, 0]);
  const dx = 18 * scan,
    dy = 7 * sin(2 * s);
  const tilt = 0.1 * sin(s);
  const cx = 400 + dx,
    cy = 418 + dy;
  const hx = cx - 98 * cos(tilt) - 95 * sin(tilt),
    hy = cy - 98 * sin(tilt) + 95 * cos(tilt);
  sleeve(ctx, hx + 12, hy - 9, true);
  push(ctx, 8 + dx * 0.48, dy * 0.46);
  pivot(ctx, 492, 416, 0.028 * scan);
  face(ctx, s, true, scan);
  ctx.restore();
  ctx.restore();
  // Chin supported by the near hand, with the index finger following the beard.
  push(ctx, 0, dy * 0.38);
  shape(
    ctx,
    navy,
    [498, 550, 579, 527, 666, 593, 675, 570, 681, 678, 595, 659, 518, 635, 495, 625, 488, 576, 498, 550],
  );
  shape(
    ctx,
    blue,
    [508, 556, 563, 528, 606, 575, 667, 559, 663, 683, 599, 658, 518, 632, 502, 614, 494, 569, 508, 556],
  );
  line(ctx, '#1865b9', [516, 553, 554, 552, 589, 559, 611, 573], 5);
  shape(
    ctx,
    pink,
    [
      492, 539, 487, 510, 532, 493, 525, 533, 523, 546, 545, 573, 525, 601, 515, 628, 438, 609, 451, 580, 446,
      575, 442, 569, 450, 559, 403, 548, 413, 518, 443, 525, 461, 530, 478, 541, 492, 539,
    ],
  );
  line(ctx, rose, [490, 536, 490, 518, 509, 506, 520, 515], 4);
  ctx.restore();

  // Loupe. The iris moves relative to the rim, with the highlight on the glass.
  push(ctx, cx, cy, tilt);
  line(ctx, orange, [-47, 45, -62, 62, -88, 87, -110, 110], 25);
  line(ctx, '#d68d00', [-57, 57, -65, 65, -82, 82, -108, 108], 29);
  oval(ctx, '#fda705', 3, 1, 70, 68);
  oval(ctx, gold, 0, 0, 68, 68);
  oval(ctx, '#e8f9fb', 0, 0, 55, 55);
  shape(
    ctx,
    '#f3ccd2',
    [-54, -6, -48, -34, -36, -45, -17, -51, -39, -30, -27, 21, -9, 54, -34, 49, -59, 31, -54, -6],
  );
  const blink = 1 - 0.97 * beat(s, 4.3, 4.54, 4.78);
  push(ctx, 6 + scan * 12, 11 + 6 * cos(2 * s), -tilt, 1, blink);
  oval(ctx, '#4c6374', 0, 0, 19, 25);
  oval(ctx, white, -10, -12, 7, 9);
  ctx.restore();
  line(ctx, '#ffffffbb', [-46, -15, -42, -29, -34, -36, -19, -42], 8);
  line(ctx, lemon, [-49, -39, -24, -72, 19, -73, 44, -47], 5);
  push(ctx, -96, 95, -0.04);
  shape(
    ctx,
    pink,
    [
      -38, 10, -44, -14, -14, -43, 0, -39, 13, -34, 37, -14, 38, -3, 42, 8, 37, 15, 29, 19, 28, 28, 22, 33,
      12, 33, 2, 54, -36, 38, -38, 10,
    ],
  );
  line(ctx, rose, [8, -12, 11, -5, 20, 2, 30, 4], 4);
  line(ctx, rose, [-11, 9, -5, 18, 5, 24, 14, 24], 4);
  ctx.restore();
  ctx.restore();
}

export function drawSimonBoard(ctx: Context, scene: SimonScene, seconds: number) {
  const t = seconds % 4;
  const s = (t * pi) / 2;
  const { width, height } = ctx.canvas;
  ctx.save();
  ctx.resetTransform();
  ctx.clearRect(0, 0, width, height);
  ctx.scale(width / 736, height / 864);
  ctx.translate(-100, -84);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  chest(ctx);
  board(ctx);
  body(ctx, s);
  if (scene === 'review') {
    arrow(ctx, t);
    piece(ctx, 'knight', true, 205, 676, 1);
    piece(ctx, 'queen', true, 340, 676, 0.95);
    reviewPose(ctx, t, s);
  } else {
    piece(ctx, 'rook', true, 204, 679, 1);
    arrange(ctx, t, s);
  }
  piece(ctx, 'pawn', true, 479, 679, 0.85);
  piece(ctx, 'pawn', false, 266, 734, 0.85);
  piece(ctx, 'bishop', false, 411, 737, 0.98);
  piece(ctx, 'pawn', true, 338, 788, 0.91);
  piece(ctx, 'pawn', false, 486, 787, 0.85);
  piece(ctx, 'rook', false, 411, 854, 1);
  ctx.restore();
}
