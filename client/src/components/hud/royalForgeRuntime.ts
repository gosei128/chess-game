import url from '../../assets/royal-forge.riv?url';
import wingUrl from '../../assets/forge-wing.webp';
import { riveTimeline } from '../../lib/riveTimeline';
import { rankCoinUrl } from './RankBadge';
import { ratingToTier } from '@arcade-chess/shared';

const forge = riveTimeline(url, 'Royal Forge', 'Temper');
const { cos, sin, abs, min, max, PI: pi } = Math;
const tau = 2 * pi;
const clamp = (n: number) => max(0, min(1, n));
const fract = (n: number) => n - Math.floor(n);
const rand = (i: number) => fract(sin(i * 40.893 + 34.83) * 19827.19);

async function image(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

export async function createForge(
  canvas: HTMLCanvasElement,
  headline: HTMLElement,
  caption: HTMLElement,
  before: number,
  after: number,
) {
  const [previous, medal, wing] = await Promise.all([
    image(rankCoinUrl(before)),
    image(rankCoinUrl(after)),
    image(wingUrl),
    forge.preload(),
  ]);
  const grandmaster = ratingToTier(after) === 'GRANDMASTER';
  const silverEdge = /^(SILVER|DIAMOND|PLATINUM)/.test(ratingToTier(before));
  const g = canvas.getContext('2d')!;
  const coinLayer = document.createElement('canvas');
  coinLayer.width = coinLayer.height = 232;
  const cc = coinLayer.getContext('2d')!;
  // Precompute the masks and heated silhouette once for all eight rim pieces.
  cc.clearRect(0, 0, 232, 232);
  cc.drawImage(medal, 0, 0, 232, 232);
  cc.save();
  cc.globalCompositeOperation = 'source-in';
  cc.fillStyle = '#ff7c17';
  cc.fillRect(0, 0, 232, 232);
  cc.restore();
  const wingMask = new Path2D(
    'M17 340 Q8 299 22 280 Q56 247 42 210 Q35 181 63 164 Q124 117 135 37 Q141 30 154 45 Q178 69 171 118 L184 100 Q211 145 193 194 L201 187 Q210 241 166 257 L185 259 Q166 312 126 302 L141 311 Q121 339 79 317 L71 313 L48 316 Z',
  );
  const cuts = [
    'M0 255 L228 262 L228 390 L0 390 Z',
    'M0 165 L228 88 L228 263 L0 256 Z',
    'M0 0 H228 V90 L0 167 Z',
  ].map((path) => new Path2D(path));
  // The signet and the crown have their own dies.
  // For the uncrowned coins, the last piece to lock is the top rim.
  const crown = grandmaster
    ? new Path2D(
        'M180 127 L171 105 L151 73 Q148 62 161 55 Q154 35 173 31 Q192 26 198 49 L228 43 L232 32 Q215 7 251 1 Q282 7 267 33 L274 44 L309 50 Q310 27 334 31 Q355 40 347 52 Q376 66 349 85 L318 132 Q246 113 180 127 Z',
      )
    : new Path2D('M137 0 H375 L330 91 Q250 58 182 91 Z');
  const king = new Path2D();
  king.addPath(
    new Path2D(
      'M231 126 L262 126 L261 145 L278 145 L278 179 L261 174 L261 187 Q298 189 306 205 L280 249 Q291 268 272 270 Q276 301 303 331 Q316 339 307 352 Q323 361 310 383 L181 384 Q165 375 179 354 Q169 344 185 326 Q213 304 216 268 Q197 258 212 246 L185 204 Q193 191 229 188 L229 175 L213 176 L214 144 L230 146 Z',
    ),
    grandmaster ? new DOMMatrix() : new DOMMatrix().translate(-52, -96).scale(1.2, 1.3),
  );
  function mapMedal() {
    g.scale(0.455, 0.455);
    g.translate(-256, -256);
  }
  function paint(temperature: number) {
    g.drawImage(medal, 0, 0, 512, 512);
    if (temperature > 0.001) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha *= clamp(temperature);
      g.drawImage(coinLayer, 0, 0, 512, 512);
      g.restore();
    }
  }
  function crownSocket() {
    if (!grandmaster) return;
    const metal = g.createLinearGradient(0, 42, 0, 133);
    (
      [
        ['#7b310b', 0],
        ['#fff1ac', 0.11],
        ['#fba431', 0.17],
        ['#652400', 0.24],
        ['#160e13', 0.29],
        ['#322124', 0.7],
        ['#a0511b', 0.8],
        ['#f9b83c', 0.86],
        ['#950e13', 0.9],
      ] as const
    ).forEach(([color, pos]) => metal.addColorStop(pos, color));
    g.fillStyle = metal;
    g.beginPath();
    g.arc(248, 269, 225, pi * 1.373, pi * 1.627);
    g.arc(248, 269, 137, pi * 1.627, pi * 1.373, true);
    g.closePath();
    g.fill();
  }

  const player = await forge.create();
  const { artboard } = player;
  const crucible = artboard.node('Crucible'),
    die = artboard.node('Die'),
    gilding = artboard.node('Gilding');
  const camera = artboard.node('Camera'),
    reveal = artboard.node('Reveal');

  // Turn the previous badge on a reeded metal edge before it melts.
  function turn(spin: number) {
    const angle = spin * 1.5 * pi;
    const face = abs(cos(angle)),
      edge = sin(angle) * 12;
    const metal = g.createLinearGradient(0, -109, 0, 109);
    const stops = silverEdge
      ? ['#595464', '#fafaff', '#837f89', '#f6f1ff', '#504455']
      : ['#854411', '#fff7ac', '#b36013', '#ffd263', '#72320b'];
    stops.forEach((c, i) => metal.addColorStop(i / 4, c));
    g.fillStyle = metal;
    for (let j = 0; j < 100; j++) {
      const y = (j / 100 - 0.5) * 216;
      const x = -Math.sign(edge) * face * Math.sqrt(109 ** 2 - y * y);
      g.fillRect(x - abs(edge), y, 2 * abs(edge), 1.96);
    }
    g.drawImage(previous, edge - face * 116, -116, face * 232, 232);
  }
  function glow(x: number, y: number, r: number, color: string, power: number) {
    if (power <= 0) return;
    g.save();
    g.globalAlpha = clamp(power);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, color + '00');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
  }
  function star(x: number, y: number, r: number, rot: number, a: number, color: string) {
    if (a <= 0 || r <= 0) return;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalAlpha = clamp(a);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, -r);
    for (let k = 0; k < 4; k++) {
      g.quadraticCurveTo(r * 0.11, -r * 0.11, r * 0.76, 0);
      g.rotate(pi / 2);
    }
    g.closePath();
    g.fill();
    g.restore();
  }
  function loop(
    x: number,
    y: number,
    rx: number,
    ry: number,
    color: string,
    alpha: number,
    stroke = 2,
    angle = 0,
  ) {
    if (alpha <= 0 || rx <= 0 || ry <= 0) return;
    g.save();
    g.globalAlpha = clamp(alpha);
    g.strokeStyle = color;
    g.lineWidth = stroke;
    g.beginPath();
    g.ellipse(x, y, rx, ry, angle, 0, tau);
    g.stroke();
    g.restore();
  }
  function draw(seconds: number) {
    player.draw(seconds);
    const dpr = min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr),
      h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const unit = h / 460;
    g.resetTransform();
    g.clearRect(0, 0, w, h);
    g.setTransform(unit, 0, 0, unit, w / 2 - 360 * unit, 0);
    // Effects share the artboard's frame clock. The ten animated node
    // coordinates control the physical assembly and the live rank text.
    const f = Math.round(seconds * 60);
    const { x: spin, y: heat } = crucible,
      { x: rim, y: stamp } = die,
      { x: open, y: drop } = gilding;
    const { x: scale, y } = camera,
      { x: title, y: gleam } = reveal;
    const p = (a: number, b: number) => clamp((f - a) / (b - a)),
      pulse = (t: number, width: number) => Math.exp(-(((f - t) / width) ** 2));
    const impact = pulse(41, 4) * 0.8 + pulse(112, 3) * 0.77 + pulse(161, 5);
    const molten = p(20, 42) * (1 - p(90, 119)),
      shine = sin(gleam * pi);
    const text = p(182, 196);
    headline.style.opacity = String(text);
    headline.style.transform = 'translateY(' + (text - 1) * 15 + 'px)';
    caption.style.opacity = String(clamp(title));
    caption.style.transform = 'translateY(' + (1 - title) * 22 + 'px) scale(' + (0.64 + 0.36 * title) + ')';
    const shake = impact * 3.6;
    g.save();
    g.translate(360 + sin(f * 4.2) * shake, y + cos(2.5 * f) * shake);
    g.globalCompositeOperation = 'lighter';
    const bloom = 0.28 + 0.42 * heat + 0.23 * open;
    glow(0, 10, 244, '#ff4c09', bloom);
    glow(0, 10, 165, '#ff9e24', 0.3 + impact * 0.6 + 0.23 * open);
    // Light from the forge mouth and the engraved concentric dies.
    for (let k = 0; k < 32; k++) {
      const theta = (k * tau) / 32 + 0.04 * gleam + 0.4 * spin;
      g.save();
      g.rotate(theta);
      const beam = g.createLinearGradient(54, 0, 250 + rand(k) * 175, 0);
      beam.addColorStop(0, '#ffe293');
      beam.addColorStop(1, '#ff652600');
      g.globalAlpha = (0.06 + impact * 0.52 + 0.17 * open) * (0.4 + 0.6 * rand(k + 3));
      g.fillStyle = beam;
      g.beginPath();
      g.moveTo(16, 0);
      g.lineTo(435, -rand(k) * 40 - 3);
      g.lineTo(435, 5 + rand(k) * 6);
      g.fill();
      g.restore();
    }
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      for (let k = 0; k < 3; k++) {
        g.save();
        g.rotate((k % 2 ? -0.7 : 1) * (0.2 + spin * 0.5 + 0.34 * rim + 0.11 * open));
        g.strokeStyle = '#f6a45b';
        g.lineWidth = k === 1 ? 2 : 0.8;
        g.globalAlpha = 0.16 + 0.15 * heat;
        for (let n = 0; n < 6; n++) {
          g.beginPath();
          g.arc(0, 8, 140 + k * 17, (n * pi) / 3 + 0.07, (n * pi) / 3 + 0.9);
          g.stroke();
        }
        g.restore();
      }
      g.restore();
    }
    for (let k = 0; k < 56; k++) {
      g.save();
      g.rotate((k * tau) / 56 + spin * 0.6 + rim * 0.28);
      g.fillStyle = '#ffd77a';
      g.globalAlpha = 0.18 + 0.37 * heat;
      g.fillRect(159, -0.85, k % 7 === 0 ? 9 : 3, 1.7);
      g.restore();
    }
    for (let k = 0; k < 94; k++) {
      const n = rand(k + 107),
        z = fract(rand(k * 11 + 2) + f * (0.001 + 0.0019 * n));
      const sx = (rand(k * 7) - 0.5) * 790 + sin(5 * z + k) * 21,
        sy = 278 - 520 * z;
      g.save();
      g.translate(sx, sy);
      g.rotate(0.18 * sin(k + z * 9));
      g.fillStyle = k % 4 ? '#ff792a' : '#ffde8b';
      g.globalAlpha = (0.15 + 0.62 * n) * sin(pi * z) * (0.6 + 0.4 * sin(f * 0.09 + k) ** 2);
      g.fillRect(-n, 0, 1.2 + n, 1 + n * 4);
      g.restore();
    }
    g.save();
    g.translate(0, 141);
    g.scale(1, 0.1);
    glow(0, 0, 249, '#ff8029', 0.38 + 0.45 * heat);
    g.restore();
    g.globalCompositeOperation = 'source-over';
    g.save();
    g.scale(scale, scale);
    if (f < 44) {
      g.save();
      g.rotate(-0.15 * sin(spin * pi));
      g.globalAlpha = 1 - p(36, 44);
      turn(spin);
      g.globalCompositeOperation = 'lighter';
      glow(0, 0, 148, '#ff670d', heat * 0.82);
      g.restore();
    }
    if (f >= 25) {
      g.save();
      g.translate(0, 10);
      const poolSize = 96 * p(25, 50);
      if (poolSize > 0 && f < 122) {
        g.save();
        g.beginPath();
        for (let k = 0; k <= 112; k++) {
          const a = (k * tau) / 112,
            rad = poolSize + (4 * sin(a * 11 + f * 0.19) + 3 * cos(a * 6 - f * 0.13)) * molten;
          g.lineTo(cos(a) * rad, sin(a) * rad);
        }
        g.closePath();
        g.clip();
        const lava = g.createRadialGradient(-12, -11, 0, 0, 0, 102);
        lava.addColorStop(0, '#fffacc');
        lava.addColorStop(0.36, '#ffb421');
        lava.addColorStop(0.84, '#e84505');
        lava.addColorStop(1, '#fff585');
        g.fillStyle = lava;
        g.fillRect(-112, -112, 224, 224);
        for (let k = 0; k < 40; k++) {
          g.save();
          g.rotate(f * 0.021 * (k % 2 ? 1 : -1) + k * 2.4);
          g.beginPath();
          g.arc(0, 0, rand(k) * 96, 0, 0.3 + rand(k + 2) * 1.1);
          g.lineWidth = 1 + rand(k + 20) * 3;
          g.strokeStyle = k % 2 ? '#fff8b85e' : '#ec53083b';
          g.stroke();
          g.restore();
        }
        g.globalAlpha = p(69, 109);
        g.fillStyle = '#950719';
        g.fillRect(-112, -112, 224, 224);
        g.restore();
      }
      g.restore();
      // Wing sections strike in opposed pairs, then unfold around the rim.
      if (open > 0)
        for (const side of [-1, 1]) {
          for (let k = 0; k < 3; k++) {
            const u = clamp((open * 42 - k * 9) / 24),
              s = u * u,
              dist = (1 - s) * 133;
            if (u === 0) continue;
            g.save();
            g.scale(side, 1);
            g.translate(76 + dist, 72 + (1 - s) * (k - 1) * 154);
            g.rotate(0.42 + (1 - s) * 0.65 - 0.24 * p(158, 183));
            g.scale(0.58, 0.56);
            g.translate(-23, -307);
            g.globalAlpha = clamp(u * 4);
            g.clip(wingMask);
            g.clip(cuts[k]);
            g.drawImage(wing, 0, 0);
            g.globalAlpha = clamp((1 - u) * 0.7 + pulse(129 + k * 9, 4) * 0.95 + impact * 0.2);
            g.fillStyle = '#ffac46';
            g.globalCompositeOperation = 'lighter';
            g.fillRect(0, 0, 218, 370);
            g.restore();
          }
        }
      if (rim > 0 && f < 115) {
        for (let k = 0; k < 8; k++) {
          const a = (tau * (k + 0.5)) / 8,
            offset = [0, 2, 2, 0, 1, 3, 3, 1][k] * 7;
          const u = clamp((rim * 56 - offset) / 35),
            v = 1 - u * u * u;
          if (!u) continue;
          g.save();
          g.translate(0, 10);
          g.rotate(v * 0.64);
          g.translate(cos(a) * v * 198, sin(a) * v * 198);
          g.globalAlpha = clamp(4 * u);
          const wedge = new Path2D();
          wedge.arc(0, 0, 106, a - pi / 8 - 0.008, a + pi / 8 + 0.008);
          wedge.arc(0, 0, 66, a + pi / 8 + 0.008, a - pi / 8 - 0.008, true);
          wedge.closePath();
          g.save();
          g.clip(wedge);
          g.translate(0, -10);
          mapMedal();
          crownSocket();
          const outer = new Path2D();
          outer.rect(-8, -8, 528, 528);
          outer.addPath(crown);
          g.clip(outer, 'evenodd');
          paint(heat * 0.85 + v * 0.3);
          g.restore();
          g.globalCompositeOperation = 'lighter';
          g.lineWidth = 1 + 3 * molten;
          g.strokeStyle = '#ffb539';
          g.globalAlpha *= clamp(molten * 1.18);
          g.stroke(wedge);
          g.restore();
        }
      }
      if (f >= 94 && f < 164) {
        g.save();
        g.globalAlpha = p(94, 112);
        mapMedal();
        crownSocket();
        const outer = new Path2D();
        outer.rect(0, 0, 512, 512);
        outer.addPath(crown);
        if (f < 112) outer.addPath(king);
        g.clip(outer, 'evenodd');
        if (grandmaster) g.clip(new Path2D('M34 92 Q255 48 481 92 L495 510 H18 Z'));
        paint(heat * 0.46);
        g.restore();
      }
      if (f > 81 && f < 126) {
        g.save();
        g.globalAlpha = p(81, 93);
        g.translate(0, -(1 - stamp) * 34);
        g.scale(1 + (1 - stamp) * 0.85, 1 + (1 - stamp) * 0.85);
        g.shadowColor = '#ff9e28';
        g.shadowBlur = 18;
        mapMedal();
        g.clip(king);
        paint(0.1 + 0.76 * (1 - stamp) + pulse(112, 5));
        g.restore();
      }
      if (drop > 0 && f < 164) {
        g.save();
        g.translate(0, -96 - (1 - drop) * 115);
        const k = 1 + 0.32 * (1 - drop);
        g.scale(k, k);
        g.translate(0, 96);
        g.globalAlpha = p(129, 144);
        mapMedal();
        g.clip(crown);
        paint(impact * 0.9);
        g.restore();
      }
      if (f >= 164) {
        cc.clearRect(0, 0, 232, 232);
        cc.drawImage(medal, 0, 0, 232, 232);
        cc.save();
        cc.globalCompositeOperation = 'source-atop';
        const d = gleam * 412 - 86,
          light = cc.createLinearGradient(d - 35, 99, d + 38, 149);
        light.addColorStop(0, '#fff9d600');
        light.addColorStop(0.48, '#fffee6b5');
        light.addColorStop(1, '#fff9d600');
        cc.fillStyle = light;
        cc.fillRect(0, 0, 232, 232);
        cc.restore();
        g.drawImage(coinLayer, -116, -116);
      }
    }
    g.restore();
    g.globalCompositeOperation = 'lighter';
    glow(0, 0, 157, '#ff9122', impact * 0.84);
    glow(0, 0, 99, '#fff3b4', impact * 0.79);
    glow(0, -81, 95, '#fff5c4', pulse(161, 4));
    for (const t of [41, 112, 161]) {
      const k = p(t, t + 30);
      if (k > 0 && k < 1) {
        const r = 66 + 235 * (1 - (1 - k) ** 2);
        loop(0, 5, r, r, '#ffcd6a', 0.86 * (1 - k) ** 2, 3.3 * (1 - k) + 0.6);
        g.save();
        g.scale(1, 0.055);
        glow(0, 0, 435, '#ffab33', 0.83 * (1 - k) ** 3);
        g.restore();
      }
    }
    // Sparks follow a short ballistic arc from each impact.
    for (const instant of [41, 73, 80, 87, 94, 112, 129, 138, 147, 161]) {
      const life = (f - instant) / 60;
      if (life < 0 || life > 1.23) continue;
      const big = instant === 161 || instant === 112 || instant === 41;
      for (let k = 0; k < (big ? 80 : 24); k++) {
        const id = instant * 99 + k,
          a = tau * rand(id);
        const span = 0.3 + 0.82 * rand(id + 1),
          fade = clamp(1 - life / span);
        if (!fade) continue;
        const vel = 135 + rand(id + 4) * (big ? 535 : 265);
        const side = k % 2 ? -1 : 1;
        const vx = cos(a) * vel,
          vy = sin(a) * vel - 104;
        const ox = big ? 0 : side * (instant > 120 ? 96 : 64);
        const oy = instant === 161 ? -76 : big ? 0 : (rand(id + 6) - 0.5) * 96;
        const travel = (1 - Math.exp(-1.8 * life)) / 1.8;
        const xx = ox + vx * travel,
          yy = oy + vy * travel + 255 * life * life;
        const tail = 0.009 + 0.024 * rand(id + 3);
        g.save();
        g.globalAlpha = fade * clamp((163 - yy) / 46);
        g.lineCap = 'round';
        g.lineWidth = 0.7 + rand(id + 7) * 1.9;
        g.strokeStyle = k % 4 ? '#ff8828' : '#ffde80';
        g.beginPath();
        g.moveTo(xx, yy);
        g.lineTo(xx - vx * tail * fade, yy - (vy + 510 * life) * tail * fade);
        g.stroke();
        g.restore();
      }
    }
    for (const [dx, dy, r] of [
      [-65, -72, 11],
      [45, -91, 8],
      [-162, -23, 7],
      [91, 42, 9],
      [165, -58, 6],
    ]) {
      star(dx, dy, r * (1 + shine * 0.84), 0.24, p(172, 197), '#ffefad');
    }
    g.restore();
  }

  return { duration: player.duration, draw, dispose: player.dispose };
}
