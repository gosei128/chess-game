import type { TutorReaction } from '../../lib/kingReactions';
import { acting, drawPrank } from './simonMischief';

type Ctx = CanvasRenderingContext2D;
const skin = '#fa978f',
  crease = '#eb7e77',
  blush = '#fb687b',
  hair = '#60043e',
  curls = '#4b0032',
  robe = '#3483dd',
  sleeve = '#2373c8',
  yellow = '#ffc300',
  cyan = '#20cdb7';

const paths = new Map<string, Path2D>();
function path(d: string) {
  let p = paths.get(d);
  if (!p) {
    p = new Path2D(d);
    paths.set(d, p);
  }
  return p;
}
function fill(c: Ctx, color: string, d: string) {
  c.fillStyle = color;
  c.fill(path(d));
}
function stroke(c: Ctx, color: string, width: number, d: string) {
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke(path(d));
}
function oval(c: Ctx, color: string, x: number, y: number, rx: number, ry = rx) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function pivot(c: Ctx, x: number, y: number, angle: number, scaleX = 1, scaleY = 1) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scaleX, scaleY);
  c.translate(-x, -y);
}
function ease(t: number) {
  const p = Math.min(1, Math.max(0, t));
  return p * p * (3 - 2 * p);
}
function pulse(t: number, start: number, peak: number, end: number) {
  return ease((t - start) / (peak - start)) * (1 - ease((t - peak) / (end - peak)));
}
function crown(c: Ctx, tilt: number) {
  pivot(c, 432, 255, tilt);
  fill(
    c,
    yellow,
    'M316 278 L278 148 Q273 132 290 128 L328 118 Q343 114 347 128 L358 161 Q375 157 392 156 V119 Q392 105 406 105 H457 Q472 105 472 119 V156 Q492 157 506 161 L517 128 Q520 114 535 118 L576 130 Q591 134 585 150 L547 280 Z',
  );
  fill(c, '#ffa609', 'M309 255 Q430 212 554 255 L540 301 H323 Z');
  pivot(c, 432, 189, Math.PI / 4);
  c.beginPath();
  c.roundRect(412, 169, 40, 40, 5);
  c.fillStyle = cyan;
  c.fill();
  c.restore();
  c.restore();
}

function head(c: Ctx, tilt: number, lean: number, crownLag: number) {
  oval(c, skin, 259, 439, 38, 37);
  oval(c, skin, 605, 439, 38, 37);
  c.save();
  c.translate(0, crownLag);
  crown(c, tilt);
  c.restore();
  fill(
    c,
    hair,
    'M256 402 C232 320 293 230 382 271 Q431 233 482 271 Q531 254 558 289 C605 298 623 346 608 402 Q613 433 613 485 V610 C613 689 533 721 432 721 C331 721 251 689 251 610 V485 Q251 434 256 402',
  );
  c.save();
  c.translate(lean, 0);
  fill(
    c,
    skin,
    'M273 480 V429 C273 361 318 317 380 317 Q433 320 479 317 C549 316 591 366 591 429 V480 C591 521 560 546 528 547 H337 C301 547 273 520 273 480',
  );
  fill(c, curls, 'M464 267 Q488 263 498 267 Q505 291 497 317 H467 Z');
  fill(c, hair, 'M371 298 C381 241 450 227 480 270 C502 303 483 344 446 343 C423 343 410 329 416 314 Z');
  stroke(c, curls, 8, 'M411 314 C413 278 462 284 448 312');
  const cheek = 501;
  oval(c, blush, 318, cheek, 26, 18);
  oval(c, blush, 545, cheek, 26, 18);
  c.restore();
}

function moustache(c: Ctx, smile: boolean) {
  fill(
    c,
    hair,
    smile
      ? 'M432 492 Q380 505 341 514 C314 524 332 561 376 562 Q414 566 432 538 Q451 565 488 562 C534 560 550 524 522 514 Q483 503 432 492'
      : 'M432 492 C396 500 333 512 326 550 L324 585 H542 L538 550 C528 509 469 502 432 492',
  );
}

// Each move gets one performance. Small, slower breaths and glances continue
// while the player studies the board, without repeating a rebuke or applause.
function sample(pose: TutorReaction, t: number) {
  const no = Number(pose === 'mistake');
  const think = Number(pose === 'missed');
  const yes = Number(pose === 'good');
  const breath = Math.sin(t * 2.06) + 0.23 * Math.sin(t * 4.12);
  const wince = no * pulse(t, 0.04, 0.22, 0.97);
  const sigh = no * pulse(t, 1.04, 1.62, 2.78);
  const shake = (v: number) =>
    no *
    (pulse(v, 0, 0.13, 0.24) * 0.19 -
      pulse(v, 0.13, 0.32, 0.57) +
      0.86 * pulse(v, 0.32, 0.56, 0.81) -
      0.55 * pulse(v, 0.56, 0.81, 1.08) +
      0.23 * pulse(v, 0.81, 1.08, 1.39) -
      0.06 * pulse(v, 1.08, 1.34, 1.62));
  const nod = (v: number) =>
    yes *
    (-0.37 * pulse(v, 0, 0.19, 0.39) +
      pulse(v, 0.19, 0.41, 0.74) -
      0.28 * pulse(v, 0.41, 0.73, 0.95) +
      0.67 * pulse(v, 0.73, 0.95, 1.31) -
      0.13 * pulse(v, 0.95, 1.31, 1.72));
  const dip = nod(t);
  const turn = shake(t);
  const tap = think * (pulse(t, 0.35, 0.55, 0.7) + 0.8 * pulse(t, 0.76, 0.94, 1.07));
  const tilt = think * (pulse(t, 0.14, 0.56, 1.63) - 0.54 * pulse(t, 1.37, 1.94, 3.27));
  const look = think * (pulse(t, 1.22, 1.4, 2.7) + 0.78 * pulse(t % 5, 3.5, 3.73, 4.67));
  const blink = pulse(t % 4.6, 1.19, 1.27, 1.39) + pulse(t % 4.6, 3.27, 3.34, 3.44);
  const lift = yes * pulse(t, 0.08, 0.66, 2.04);
  const x = 20 * turn + 4 * Math.sin(t * 1.75) + 8 * tilt;
  const y = 31 * dip + 19 * sigh - 9 * wince - 6 * breath - 7 * lift;
  return {
    no,
    think,
    yes,
    x,
    y,
    dip,
    turn,
    tap,
    tilt,
    look,
    blink,
    lift,
    sigh,
    angle: 0.079 * turn + 0.075 * tilt - 0.038 * lift + 0.012 * Math.sin(1.8 * t),
    crownAngle: 0.14 * (shake(t - 0.085) - turn) - 0.025 * tilt + 0.022 * dip,
    crownY: 31 * (nod(t - 0.09) - dip) - 6 * wince + 2 * breath,
    hands: 27 * nod(t - 0.055) - 10 * lift - 5 * breath + 10 * sigh,
    brow: -12 * tilt + 7 * look - 10 * lift + 5 * wince + 3 * breath,
    bubble: think * (1 + 0.07 * pulse(t, 0.62, 0.82, 1.07)),
    dot1: pulse(t % 4, 0.1, 0.27, 0.47),
    dot2: pulse(t % 4, 0.22, 0.39, 0.59),
    dot3: pulse(t % 4, 0.34, 0.51, 0.71),
    marks: yes * (pulse(t, 0.21, 0.44, 0.73) + pulse(t, 0.76, 0.99, 1.29)),
  };
}
type Frame = ReturnType<typeof sample>;

function curve(
  c: Ctx,
  color: string,
  width: number,
  x: number,
  y: number,
  cx: number,
  cy: number,
  endX: number,
  endY: number,
) {
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(cx, cy, endX, endY);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}

function face(c: Ctx, f: Frame) {
  const { no, think, yes, turn, dip, sigh, tilt, lift, look, blink, brow } = f;
  const lean = 19 * turn + 6 * look - 6 * tilt;
  c.save();
  c.translate(f.x, f.y);
  pivot(c, 432, 594, f.angle, 1 + dip * 0.023, 1 - dip * 0.052);
  head(c, f.crownAngle, lean * 0.43, f.crownY);
  c.translate(lean, 15 * dip + 7 * sigh - 4 * lift);

  // Both eyelids close through the same arc, even if another move interrupts a blink.
  const open = Math.max(0, 1 - yes - no) * (1 - blink);
  for (const side of [-1, 1]) {
    const cx = 432 + side * 44;
    const cy = 462 + 10 * no + 4 * yes;
    if (open > 0.14) {
      pivot(c, cx, cy, 0, 1, open);
      c.beginPath();
      c.roundRect(cx - 38, cy - 46, 76, 87, 35);
      c.fillStyle = '#fff';
      c.fill();
      c.clip();
      const gaze = think * (-16 + 30 * look) + 5 * Math.sin(f.x * 0.4);
      oval(c, '#464546', cx + gaze, cy + 10 - think * (22 - 19 * look), 16, 22);
      c.restore();
    }
    const lid = 1 - ease((open - 0.14) / 0.3);
    if (lid > 0) {
      c.save();
      c.globalAlpha = lid;
      curve(c, '#d46a69', 11, cx - 25, cy, cx, cy + 22 * no - 50 * yes + 9 * blink, cx + 25, cy);
      c.restore();
    }
  }
  curve(
    c,
    hair,
    34,
    350,
    392 + 58 * no + 27 * yes + brow,
    379,
    358 + 99 * no + 28 * yes + brow,
    412,
    380 + 82 * no + 23 * yes + brow,
  );
  curve(
    c,
    hair,
    34,
    451,
    428 + 34 * no - 40 * yes - brow * 0.35,
    481,
    446 + 11 * no - 78 * yes - brow * 0.5,
    512,
    431 + 19 * no - 26 * yes + brow * 0.4,
  );
  if (no > 0) {
    c.save();
    c.globalAlpha = no;
    stroke(c, crease, 6, 'M416 418 Q432 429 448 418');
    c.restore();
  }
  moustache(c, false);
  const smile = 1 - no - think;
  if (yes < 1) {
    c.save();
    c.globalAlpha = 1 - yes;
    curve(
      c,
      blush,
      10,
      403 - 14 * think,
      548,
      425 - 16 * think,
      520 + 62 * smile + 9 * sigh,
      451 - 20 * think,
      542 + 10 * think,
    );
    c.restore();
  }
  if (yes > 0) {
    pivot(c, 432, 539, 0, 0.68 + 0.32 * yes + 0.15 * lift, yes * (1 + 0.22 * lift - 0.15 * dip));
    fill(c, '#fff', 'M390 553 Q432 539 470 559 C448 586 409 584 390 553');
    c.restore();
    c.save();
    c.globalAlpha = yes;
    moustache(c, true);
    c.restore();
  }
  oval(c, blush, 432, 497, 23);
  c.restore();
  c.restore();
}

function accents(c: Ctx, f: Frame) {
  if (f.bubble > 0) {
    pivot(c, 216, 362, -0.055 * f.tilt, f.bubble, f.bubble);
    c.translate(-12, f.y - 12 * f.tilt);
    fill(c, '#dcf2ff', 'M137 178 H191 A64 64 0 0 1 191 306 H137 A64 64 0 0 1 137 178');
    oval(c, '#dcf2ff', 188, 336, 17);
    oval(c, '#dcf2ff', 218, 364, 10);
    [f.dot1, f.dot2, f.dot3].forEach((rise, i) => {
      oval(c, '#2cafe2', 121 + i * 22, 262 - 15 * rise, 7 + rise);
    });
    pivot(c, 197, 262, 0.14 * f.tilt, 1 + 0.16 * f.tilt, 1 + 0.16 * f.tilt);
    stroke(c, '#2cafe2', 11, 'M185 222 C188 209 209 211 209 225 C209 235 196 237 196 246');
    oval(c, '#2cafe2', 196, 262, 7);
    c.restore();
    c.restore();
  }
  if (f.marks > 0) {
    for (const side of [-1, 1]) {
      pivot(c, 432, 0, 0, side);
      c.translate(-20 * f.marks, 25 * f.dip);
      c.globalAlpha = f.marks;
      stroke(c, '#b7bdc6', 11, 'M261 267 Q222 291 221 341 M222 267 Q202 285 199 307');
      c.restore();
    }
  }
}

// Place the wrists first, then connect each to its elbow. This keeps the
// sleeves attached as the hands travel from the clasp to chin or temple.
function arms(c: Ctx, f: Frame) {
  const { no, think, hands, turn, tap, tilt } = f;
  const clasp = Math.max(0, 1 - no - think);
  const leftX = 343 - 14 * think - 39 * no;
  const leftY = 708 + hands - 31 * think + 73 * no;
  const reach = 320 * think * (1 - think);
  const rightX = 521 + 165 * think - 48 * no + 36 * tap + 22 * tilt + 13 * turn + reach;
  const rightY = 708 + hands - 231 * think - 50 * no - 15 * tap + no * 0.45 * f.y;
  for (const side of [-1, 1]) {
    const right = side === 1;
    const elbowX = 432 + side * (183 + (right ? 78 * think : 0));
    const elbowY = 725 + hands * 0.35 - (right ? 161 * think : 8 * think);
    const x = right ? rightX : leftX;
    const y = right ? rightY : leftY;
    curve(c, sleeve, 99, 432 + side * 154, 681, elbowX, elbowY - 9, elbowX, elbowY);
    curve(c, sleeve, 96, elbowX, elbowY, (elbowX + x) / 2, (elbowY + y) / 2 + 14, x, y);
  }
  // The left hand points at the beard. The other hand lifts in an arc
  // outside the cheek before the index finger taps the temple.
  c.save();
  c.translate(leftX, leftY);
  c.rotate(-0.18 * think - 0.36 * no);
  oval(c, skin, 52, -10, 62, 47);
  const point = ease(think);
  curve(c, skin, 36, 52, -32, 60, -49 + 25 * no, 67 - 28 * think, -70 + 46 * no);
  curve(c, skin, 30, 65, -34, 82 + 14 * point, -32, 85 + 48 * point, -20 - 42 * point);
  c.restore();

  c.save();
  c.translate(rightX, rightY);
  c.rotate(0.98 * no + 1.04 * think + 0.18 * tap);
  oval(c, skin, -52, -10, 60, 49);
  curve(c, skin, 38, -61, -26, -69, -46 + 26 * think, -75, -79 + 15 * no + 55 * think);
  curve(c, skin, 31, -65, -30, -91 - 17 * think, -26, -89 - 54 * think, -22 + 54 * think);
  if (think > 0) {
    c.globalAlpha = think;
    stroke(c, crease, 6, 'M-82 14 Q-76 3 -73 -10 M-53 30 Q-38 40 -32 20');
  }
  c.restore();

  if (clasp > 0) {
    c.save();
    c.translate(0, hands);
    c.globalAlpha = ease(clasp);
    stroke(
      c,
      crease,
      6,
      'M390 656 Q394 618 425 628 M429 661 Q421 611 446 611 Q465 611 462 649 M448 663 H415 C393 663 393 693 415 693 H445 C470 693 471 728 446 728 H415',
    );
    c.restore();
  }
  for (const side of [-1, 1]) {
    const right = side === 1;
    c.save();
    c.translate(right ? rightX : leftX, right ? rightY : leftY);
    c.rotate(right ? 0.98 * no + 1.04 * think : -0.18 * think - 0.36 * no);
    c.scale(-side, 1);
    stroke(c, robe, 40, 'M-6 -34 Q-6 0 12 32');
    c.restore();
  }
}

function paint(c: Ctx, f: Frame, prank?: ReturnType<typeof acting>) {
  c.save();
  c.resetTransform();
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  // Match the 224:210 speech clips. The board edge crops the bottom of the robe.
  c.scale(c.canvas.width / 800, c.canvas.height / 750);
  c.translate(-32, -32);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (prank) {
    drawPrank(c, prank, true);
    c.restore();
    return;
  }
  fill(c, robe, 'M251 624 Q431 532 613 624 V800 H251 Z');
  fill(c, sleeve, 'M316 698 L432 814 L549 698 L495 682 L432 765 L366 682 Z');
  fill(c, skin, 'M379 702 L432 766 L487 702 Z');
  face(c, f);
  arms(c, f);
  accents(c, f);
  c.restore();
}

function between<T extends Record<string, number>>(from: T, next: T, progress: number) {
  const blend = ease(progress);
  const frame: Record<string, number> = {};
  for (const key in next) frame[key] = from[key] + (next[key] - from[key]) * blend;
  return frame as T;
}

// Keep the actual last drawn joints, including mid-gesture interruptions.
// A new move (even another of the same kind) restarts only the performance.
export function createTutorAnimator() {
  let current: Frame | undefined;
  let from: Frame | undefined;
  let lastPrank: ReturnType<typeof acting> | undefined;
  let interrupted: typeof lastPrank;
  return (c: Ctx, pose: TutorReaction, seconds: number, still: boolean) => {
    if (seconds === 0) {
      from = current;
      interrupted = lastPrank;
    }
    const prank = pose === 'tease' || pose === 'bellyLaugh';
    let next = sample(pose, seconds);
    lastPrank = undefined;
    if (still) {
      next.marks = next.yes * 0.8;
      from = undefined;
      if (prank) lastPrank = acting(pose, 0.74);
    } else if (interrupted && seconds < 0.15) {
      // Retract a pointing arm before switching to a hint or a solved pose.
      lastPrank = between(interrupted, acting('tease', 0), seconds / 0.15);
      next = sample('idle', 0);
    } else if (prank && seconds >= 0.15 && seconds < 2.03) {
      lastPrank = acting(pose, seconds);
    } else if (prank && seconds >= 2.03) {
      // Match the returning blink before settling into Simon's usual idle.
      next = sample('idle', seconds - 2.03);
      next.blink = Math.max(next.blink, 1 - ease((seconds - 2.03) / .12));
      next.y += 9 * (1 - ease((seconds - 2.03) / .24));
    } else if (from && seconds < 0.3) {
      const progress = interrupted ? (seconds - .15) / .15 : seconds / (prank ? .15 : .3);
      if (prank) next.y += 17 * ease(seconds / .15);
      next = between(from, next, progress);
    }
    current = next;
    paint(c, next, lastPrank);
  };
}
