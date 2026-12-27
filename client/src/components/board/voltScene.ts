// Port of the Volt camera and thunder paths in the Rive Elements scene.
// Stage units are relative to a 540-high frame. Effect coordinates span one tile.
const { sin, cos, PI } = Math;
const ramp = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const ease = (v: number) => v * v * (3 - 2 * v);
const out = (v: number) => 1 - (1 - v) ** 3;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
type Context = CanvasRenderingContext2D;

function glow(ctx: Context, x: number, y: number, radius: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function bolt(ctx: Context, x: number, y: number, dx: number, dy: number, seed: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let n = 1; n <= 12; n++) {
    const u = (n + sin(n * PI / 12) * .34 * sin(n * 11.14)) / 12;
    const j = sin(u * PI) * (.052 * sin(n * 8.42 + seed * .25) +
      .038 * cos(n * 17.1 + seed) + .018 * sin(n * 3.6));
    const px = x + dx * u + dy * j;
    const py = y + dy * u - dx * j;
    ctx.lineTo(px, py);
    if (n === 6 && size > .8) {
      const f = sin(seed * .1) * 1.7;
      ctx.lineTo(px + dx * .06 + dy * .083 * f, py + dy * .06 - dx * .083 * f);
      ctx.lineTo(px + dx * .19 + dy * .12 * f, py + dy * .19 - dx * .12 * f);
      ctx.moveTo(px, py);
    }
  }
  ctx.lineJoin = 'round';
  for (const [width, color] of [[.032, '#bd93ff36'], [.012, '#bd93ff'], [.0038, '#ffffff']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * size;
    ctx.stroke();
  }
}

function flare(ctx: Context, x: number, y: number, power: number) {
  ctx.save();
  ctx.globalAlpha = power;
  ctx.translate(x, y);
  glow(ctx, 0, 0, .135, '#b373ff');
  ctx.scale(power, power);
  ctx.fillStyle = '#fffaff';
  ctx.beginPath();
  ctx.moveTo(-.36, 0);
  ctx.lineTo(-.009, -.006);
  ctx.lineTo(0, -.065);
  ctx.lineTo(.009, -.006);
  ctx.lineTo(.36, 0);
  ctx.lineTo(.009, .006);
  ctx.lineTo(0, .065);
  ctx.lineTo(-.009, .006);
  ctx.fill();
  ctx.restore();
}

export interface VoltOrigin {
  x: number;
  y: number;
  size: number;
  focus: [number, number];
  porcelainKnight: boolean;
}

export function drawVolt(ctx: Context, image: HTMLImageElement, start: VoltOrigin, t: number) {
  const width = 540 * ctx.canvas.width / ctx.canvas.height;
  const scale = ctx.canvas.height / 540;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, 540);
  const track = ease(ramp(t, .27, .91)) * (1 - ease(ramp(t, 1.97, 2.52)));
  const charge = ease(ramp(t, .83, 1.29));
  const blast = out(ramp(t, 1.29, 1.69));
  const energy = charge * (1 - ease(ramp(t, 1.81, 2.20)));
  const close = 433 + charge * 484 - 514 * blast;
  const size = mix(start.size / 1.04, close, track);
  const [ex, ey] = start.focus;
  const x = mix(start.x, width / 2 - ex * 780 * charge, track);
  const y = mix(start.y, 281 - ey * (close - 421), track) - .05 * size * energy;
  const floor = .37 + .05 * energy;
  const tick = t * 15;
  const hit = ramp(t, 1.25, 1.46);

  ctx.save();
  ctx.globalAlpha = track;
  ctx.fillStyle = '#071426';
  ctx.fillRect(0, 0, width, 540);
  glow(ctx, x, y, 430, '#301956');
  // A tilted checker plane recedes beneath the piece as the camera swings past.
  ctx.save();
  ctx.translate(x, y + size * floor);
  ctx.scale(size, size * (1 - track * .59));
  ctx.rotate((.21 - .38 * blast) * track);
  ctx.fillStyle = '#e1ddff0e';
  for (let i = -5; i <= 5; i++) {
    for (let j = -5; j <= 5; j++) {
      if ((i + j) % 2 === 0) ctx.fillRect(i - .5, j - .5, 1, 1);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#d9faff70';
  for (let i = 1; i < 26; i++) {
    const px = (i * 383 - t * (11 + i % 7) * 5) % width;
    const py = (i * 271 - t * 34) % 550;
    ctx.fillRect(px, py, 1, 2 + i % 3);
    ctx.fillRect(px - 1, py + 1, 3, 1);
  }
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  if (energy > 0) {
    ctx.save();
    ctx.globalAlpha = energy;
    const pulse = .55 + .45 * sin(23 * t);
    glow(ctx, 0, .04, .5, '#b484ff');
    glow(ctx, .04, .14, .32 + pulse * .13, '#bd93ff');
    bolt(ctx, .04, .28, .22 + sin(tick) * .2, -.89, tick, .44 + .67 * hit + pulse * .33);
    if (t < 1.37) bolt(ctx, .03, .17, -.70, -.43, tick + 9, .65);
    ctx.beginPath();
    ctx.ellipse(0, floor, .34 + .68 * blast, .047 + .113 * blast, 0, 0, PI * 2);
    ctx.lineWidth = .004;
    ctx.strokeStyle = '#bd93ffa1';
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.rotate(.026 * blast * track);
  ctx.drawImage(image, -.52, -.52, 1.04, 1.04);
  if (start.porcelainKnight && energy > 0) {
    ctx.save();
    ctx.scale(1.04 / 226, 1.04 / 226);
    ctx.translate(-754, -379);
    ctx.globalAlpha = energy * .7;
    ctx.fillStyle = '#bd93ff';
    ctx.fill(new Path2D('M781 318 C822 342 795 400 811 418 C804 425 792 414 793 391 C795 365 807 344 781 318 M740 383 C751 383 766 378 770 369 C764 389 749 394 735 396 M737 471 C771 477 796 463 802 455 C809 467 785 481 737 471'));
    ctx.restore();
  }
  const eye = sin(PI * ramp(t, .96, 1.69));
  if (eye > .001) flare(ctx, ex, ey, eye);
  ctx.restore();
  if (hit > 0 && energy > 0) {
    ctx.globalAlpha = energy;
    bolt(ctx, ex, ey, -1.14 * out(hit), -.19, tick, 1.05);
    bolt(ctx, .23, .32, 1.13 * out(hit), -.33, tick + 1, .88);
  }
  ctx.restore();
  const flash = sin(PI * ramp(t, 1.25, 1.47));
  if (flash > .001) {
    ctx.save();
    ctx.globalAlpha = flash;
    glow(ctx, x, y, 630, '#bd93ff42');
    ctx.restore();
  }
}
