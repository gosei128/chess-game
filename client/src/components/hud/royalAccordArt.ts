// Royal Accord uses the same role colors for both players.
// Blue offers on the left. The red glove on the right always answers.
type Paint = string | CanvasGradient;
const tau = Math.PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
export interface Pose {
  offer: number;
  meet: number;
  rock: number;
  bounce: number;
  curl: number;
  size: number;
  spark: number;
  result: number;
  slapX: number;
  slapY: number;
}
export function accordArt(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!;
  const glow = (x: number, y: number, r: number, c: string, a = 1) => {
    const k = g.createRadialGradient(x, y, 0, x, y, r);
    k.addColorStop(0, c);
    k.addColorStop(1, c + '00');
    g.save();
    g.globalAlpha *= clamp(a);
    g.fillStyle = k;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
    g.restore();
  };
  function grad(x: number, y: number, X: number, Y: number, ...colors: string[]) {
    const k = g.createLinearGradient(x, y, X, Y);
    colors.forEach((c, j) => k.addColorStop(j / (colors.length - 1), c));
    return k;
  }
  const ink = '#151836',
    gold = () => grad(0, -52, 0, 52, '#fff7a7', '#f8a62b', '#fff7a3', '#ffbb30', '#a24b12');
  function shape(d: string | Path2D, fill: Paint | null, line: Paint | null = null, w = 2) {
    const p = typeof d === 'string' ? new Path2D(d) : d;
    if (fill) {
      g.fillStyle = fill;
      g.fill(p);
    }
    if (line) {
      g.strokeStyle = line;
      g.lineWidth = w;
      g.stroke(p);
    }
  }
  function oval(
    x: number,
    y: number,
    rx: number,
    ry: number,
    fill: Paint | null,
    line?: Paint,
    w = 2,
    rot = 0,
  ) {
    const p = new Path2D();
    p.ellipse(x, y, rx, ry, rot, 0, tau);
    shape(p, fill, line, w);
  }
  function star(x: number, y: number, r: number, c: string, a = 1) {
    g.save();
    g.translate(x, y);
    g.scale(r, r);
    g.globalAlpha *= clamp(a);
    shape('M0 -1 Q.08 -.1 .81 0 Q.08 .08 0 1 Q-.08 .08 -.81 0 Q-.08 -.08 0 -1', c);
    g.restore();
  }
  function crown(x: number, y: number, s: number) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    shape(
      'M-26 -12 L-11 -4 L0 -21 L11 -4 L26 -12 L19 12 Q0 6 -19 12Z',
      grad(0, -20, 0, 11, '#fffdd7', '#ffe36f', '#e9951d', '#ffec72'),
      '#773809',
      2,
    );
    shape('M-19 13 Q0 8 19 13', null, '#ffd564', 5);
    for (const [a, b] of [
      [-25, -12],
      [0, -21],
      [25, -12],
    ])
      oval(a, b, 3.2, 3.2, '#fff5a0', '#cc7518', 1);
    shape('M0 -7 L5 -1 0 5 -5 -1Z', '#fe553d', '#fff39d', 1.6);
    g.restore();
  }
  const cool = ['#fcffff', '#f0f6ff', '#cad7fb', '#8292c7'],
    warm = ['#fffdf8', '#fff6e9', '#f7dcca', '#bd8696'];
  const fabric = [
    ['#8fecff', '#50a1ff', '#2356d3', '#142784'],
    ['#ffad99', '#ff655b', '#d32b49', '#841946'],
  ];
  function glove(side: number) {
    const edge = side ? '#946275' : '#586fa3',
      shades = side ? warm : cool;
    const contour =
      'M-98 -28 C-70 -27 -52 -25 -38 -36 C-23 -48 -32 -78 -13 -85 C7 -92 19 -67 12 -42 Q10 -30 24 -23 L104 11 C126 21 114 48 93 42 C109 55 96 78 76 70 Q78 90 56 87 Q49 104 27 94 L-39 61 Q-60 48 -97 44 Z';
    shape(contour, grad(-15, -33, -15, 88, ...shades));
    g.save();
    g.clip(new Path2D(contour));
    shape(
      'M-90 -30 Q-38 -19 -31 -51 Q-32 -95 2 -90 Q24 -67 11 -44 Q2 -17 32 -4 L55 10 Q-10 -9 -56 13 L-93 16 Z',
      grad(0, -46, 0, 6, shades[0], shades[0], shades[0] + '00'),
    );
    const fingers = [
      [19, 10, 97, 43],
      [8, 36, 77, 70],
      [-4, 57, 56, 87],
    ];
    for (const [x, y, X, Y] of fingers) {
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(Y - y, X - x));
      const l = Math.hypot(X - x, Y - y);
      const shade = grad(0, -13, 0, 11, edge + '00', edge + '70', shades[0] + '88', shades[0] + '00');
      g.fillStyle = shade;
      g.fillRect(0, -13, l + 5, 24);
      shape('M0 0 Q18 -1 ' + (l + 2) + ' 0', null, grad(0, 0, l, 0, edge + '00', edge, edge), 2.7);
      g.restore();
    }
    shape('M-74 -21 Q-29 -16 -24 -50 Q-23 -86 -6 -78', null, '#ffffffc9', 5.4);
    shape('M26 -16 L95 14 Q108 19 108 25', null, '#ffffffdc', 4);
    if (side) {
      shape(
        'M-41 -33 Q-10 -27 11 3 Q19 17 4 30',
        null,
        grad(0, -30, 0, 29, edge + '00', edge + 'ad', edge + '00'),
        3.5,
      );
      shape('M-36 39 Q-21 29 -15 14', null, edge + '55', 3);
    } else {
      for (let n = 0; n < 3; n++) shape('M-56 ' + (n * 12 - 6) + ' q19 -3 34 1', null, edge + '52', 3.5);
    }
    g.restore();
    shape(contour, null, ink, 4.6);
  }
  function sleeve(side: number) {
    const f = fabric[side],
      silk = grad(0, -66, 0, 72, ...f);
    shape('M-1280 -90 L-496 -84 Q-213 -87 -101 -39 L-101 45 Q-271 79 -484 83 L-1280 86Z', silk, ink, 5);
    shape('M-1080 -53 Q-212 -63 -116 -32 Q-222 -44 -287 -24 L-1080 -12Z', '#ffffff2f');
    shape('M-361 65 Q-178 22 -113 27 Q-140 46 -328 70Z', '#060d4657');
    {
      shape('M-138 -43 Q-98 -52 -80 -39 L-72 40 Q-101 57 -138 46Z', grad(0, -42, 0, 49, ...cool), ink, 4);
      shape('M-152 -48 L-136 -51 L-129 49 L-150 51Z', gold(), ink, 3);
    }
    const x = -149;
    g.save();
    g.translate(x, 0);
    shape('M-68 -55 Q-40 -65 -2 -54 Q13 0 4 54 Q-29 67 -66 55 Q-81 8 -68 -55Z', silk, ink, 5);
    for (const dx of [-63, -6]) {
      g.save();
      g.translate(dx, 0);
      shape('M-7 -55 Q-1 -58 5 -56 Q16 2 9 56 L-2 58 Q5 -2 -7 -55Z', gold(), ink, 2.5);
      shape('M-4 -52 Q3 -19 2 -4', null, '#fffada', 2);
      g.restore();
    }
    oval(-30, 0, 21, 23, grad(0, -20, 0, 22, '#22244d', '#101232'), '#ffcc46', 3.4);
    crown(-30, 3, 0.57);
    g.restore();
  }
  function clasp() {
    // Both palms interlock. The far hand sits behind the ivory fingers.
    const white = grad(0, -48, 0, 65, ...cool),
      cream = grad(0, -48, 0, 56, ...warm);
    shape(
      'M-129 -28 Q-92 -24 -65 -40 Q-42 -57 -13 -46 L12 -35 L45 -49 Q68 -46 84 -34 L129 -24 L126 45 Q86 42 67 56 L21 80 Q6 87 -10 77 L-53 60 Q-79 42 -128 45Z',
      cream,
      ink,
      5,
    );
    shape(
      'M-127 -28 Q-95 -21 -57 -44 Q-34 -58 -2 -38 L69 14 Q89 31 68 44 Q68 58 50 58 Q49 71 34 71 Q31 87 14 80 L-62 45 Q-86 35 -125 43Z',
      white,
      ink,
      4,
    );
    for (let j = 0; j < 4; j++) {
      g.save();
      g.translate(11 - j * 12, -24 + j * 17);
      g.rotate(0.58);
      const length = 85 - 7 * j;
      shape(
        'M-13 0 L' +
          (length - 12) +
          ' 0 Q' +
          (length + 6) +
          ' 1 ' +
          (length + 2) +
          ' 16 Q' +
          length +
          ' 28 ' +
          (length - 15) +
          ' 28 H-4',
        grad(0, 0, 0, 28, ...cool),
        '#657399',
        2.6,
      );
      g.restore();
    }
    shape(
      'M-109 -22 Q-73 -28 -49 -43 Q-29 -50 -1 -31 L36 -3 Q33 13 19 16 Q18 38 -4 40 Q-11 53 -24 52 L-72 34 L-111 40Z',
      white,
    );
    for (let j = 0; j < 4; j++) {
      g.save();
      g.translate(-74 + j * 20, 43 + 9 * j);
      g.rotate(0.6);
      const h = [28, 36, 30, 22][j];
      shape(
        'M-12 0 V-' +
          h +
          ' Q-9 -' +
          (h + 21) +
          ' 8 -' +
          (h + 10) +
          ' Q14 -' +
          (h + 7) +
          ' 13 -' +
          (h - 1) +
          ' V0 C12 17 -10 15 -12 0Z',
        grad(-12, 0, 13, 0, ...warm),
        '#744e62',
        2.8,
      );
      shape('M-6 -6 v-' + (h - 6), null, '#fffdf7', 3);
      g.restore();
    }
    shape(
      'M128 -24 Q85 -29 55 -46 Q37 -60 6 -45 L-31 -18 C-51 -1 -31 18 -11 12 L15 -3 Q24 -7 30 1 L77 35 Q100 33 125 40',
      cream,
      '#80596d',
      3,
    );
    shape('M93 -20 Q65 -25 48 -38 Q36 -48 13 -37 L-19 -15', null, '#ffffffd6', 5);
    shape('M18 -4 Q32 -3 47 -14', null, '#bb8f87', 3);
    for (const side of [0, 1]) {
      g.save();
      if (side) g.scale(-1, 1);
      g.translate(-36, 0);
      sleeve(side);
      g.restore();
    }
  }

  function impact(spark: number, slap: boolean) {
    if (spark < 0.001) return;
    g.save();
    g.translate(slap ? -45 : 0, slap ? 7 : 0);
    glow(0, 0, 105, '#ffdf72', spark * 0.82);
    const r = 41 + (1 - spark) * 119;
    for (let n = 0; n < 16; n++) {
      g.rotate(tau / 16);
      g.globalAlpha = spark;
      if (slap) {
        g.fillStyle = n % 2 ? '#ffde53' : '#fff8cd';
        g.beginPath();
        g.moveTo(r * 0.44, -3);
        g.lineTo(r * (n % 2 ? 1.28 : 0.91), -6);
        g.lineTo(r * 0.44, 5);
        g.fill();
      } else star(r, 0, n % 2 ? 8 : 13, n % 2 ? '#fff8bd' : '#ffce41');
    }
    g.restore();
  }
  return (p: Pose, slap: boolean, idle: number, drag: number, answering: boolean) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr),
      h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const unit = Math.min(w / 660, h / 302);
    g.resetTransform();
    g.clearRect(0, 0, w, h);
    g.setTransform(unit, 0, 0, unit, w / 2, h / 2);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    glow(0, 0, 210, '#72d5ff', 0.3);
    for (const r of [111, 122, 127]) oval(0, 0, r, r, null, '#fff6b329', 1.5);
    for (let n = 0; n < 23; n++)
      star(Math.sin(n * 473) * 347, Math.cos(n * 31) * 115, 2 + (n % 4), '#fff4b6', 0.5 + 0.26 * idle);
    if (answering) {
      for (let n = -1; n <= 1; n++) {
        g.save();
        g.translate(15 * n - idle * 4, 0);
        g.globalAlpha = (0.7 + n * 0.13) * (1 - drag);
        shape('M5 -9 L-3 0 5 9', null, '#ffeb9e', 5);
        g.restore();
      }
    }
    g.save();
    g.scale(p.size, p.size);
    if (slap) {
      g.save();
      g.translate(-147 - p.meet, p.bounce);
      g.rotate(p.curl);
      glove(0);
      sleeve(0);
      g.restore();
      g.save();
      g.translate(p.slapX, p.slapY);
      g.scale(-1, 1);
      g.rotate(p.rock);
      glove(1);
      sleeve(1);
      g.restore();
    } else {
      g.rotate(p.rock);
      g.translate(0, p.bounce);
      if (p.curl > 0.82) clasp();
      else
        for (const side of [0, 1]) {
          g.save();
          if (side) g.scale(-1, 1);
          const gap = side ? 161 : 147;
          const reach = Math.max(p.meet, drag * (side ? 0.54 : 0.22));
          const retreat = (1 - p.offer) * (side ? 212 : 382);
          g.translate(-gap + (gap - 56) * reach - retreat, side ? 10 - idle * 5 : idle * 4);
          g.rotate(-0.18 * (1 - reach) + idle * 0.026);
          g.scale(1 - p.curl * 0.3, 1 - p.curl * 0.09);
          glove(side);
          sleeve(side);
          g.restore();
        }
      if (p.result > 0.01) crown(0, -85, p.result * 0.9);
    }
    g.restore();
    impact(p.spark, slap);
  };
}
