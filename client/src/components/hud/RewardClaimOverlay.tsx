import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  subscribeRewardClaims,
  type RewardBurstRequest,
  type RewardKind,
} from '../../lib/rewardFxBus';
import { soundEngine } from '../../lib/sfx';

const TWO_PI = Math.PI * 2;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInQuad = (t: number) => t * t;
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

interface VortexToken {
  kind: RewardKind;
  value: number;
  totalAmount: number;
  idx: number;
  total: number;
  sx: number;
  sy: number;
  bx: number;
  by: number;
  tx: number;
  ty: number;
  targetEl: HTMLElement | null;
  swirlSign: 1 | -1;
  delay: number;
  popDur: number;
  holdDur: number;
  flyDur: number;
  age: number;
  spinPhase: number;
  size: number;
  x: number;
  y: number;
  scale: number;
  spin: number;
  rot: number;
  trail: Array<{ x: number; y: number }>;
  leveledUp?: boolean;
  newLevel?: number;
  onChunk?: (kind: RewardKind, delta: number, done: boolean) => void;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  dur: number;
  color: string;
}

interface Ring {
  x: number;
  y: number;
  r: number;
  maxR: number;
  age: number;
  dur: number;
  color: string;
}

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  dur: number;
  big?: boolean;
}

function drawCoinToken(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  spinScaleX: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(Math.max(0.18, Math.abs(spinScaleX)), 1);

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TWO_PI);
  ctx.fillStyle = '#F5A623';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#6B3E04';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.74, 0, TWO_PI);
  ctx.fillStyle = '#FFD449';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#D98213';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-radius * 0.2, -radius * 0.22, radius * 0.28, Math.PI * 0.9, Math.PI * 1.85);
  ctx.strokeStyle = '#FFF7C2';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.fillStyle = '#A45E08';
  ctx.fillRect(-radius * 0.12, -radius * 0.36, radius * 0.24, radius * 0.72);
  ctx.restore();
}

function drawGemToken(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  angle: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const s = radius / 10;

  ctx.beginPath();
  ctx.moveTo(-5.5 * s, -7.5 * s);
  ctx.lineTo(5.5 * s, -7.5 * s);
  ctx.lineTo(10 * s, -1.8 * s);
  ctx.lineTo(0, 9.5 * s);
  ctx.lineTo(-10 * s, -1.8 * s);
  ctx.closePath();
  ctx.fillStyle = '#39B9F8';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#0B3E66';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-3.4 * s, -1.8 * s);
  ctx.lineTo(0, -7.5 * s);
  ctx.lineTo(3.4 * s, -1.8 * s);
  ctx.closePath();
  ctx.fillStyle = '#B8ECFF';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-10 * s, -1.8 * s);
  ctx.lineTo(10 * s, -1.8 * s);
  ctx.moveTo(-3.4 * s, -1.8 * s);
  ctx.lineTo(0, 9.5 * s);
  ctx.lineTo(3.4 * s, -1.8 * s);
  ctx.strokeStyle = 'rgba(205, 243, 255, 0.78)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
}

function drawXpToken(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  angle: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const grad = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius * 1.45);
  grad.addColorStop(0, 'rgba(134, 255, 196, 0.95)');
  grad.addColorStop(0.55, 'rgba(56, 217, 150, 0.55)');
  grad.addColorStop(1, 'rgba(56, 217, 150, 0)');
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.45, 0, TWO_PI);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.44;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#5BF2A8';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#0D5C38';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.28, 0, TWO_PI);
  ctx.fillStyle = '#F2FFF8';
  ctx.fill();
  ctx.restore();
}

function isElementVisible(el: HTMLElement): boolean {
  if (el.closest('[hidden]')) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function resolveTarget(
  kind: RewardKind,
  preferDialog: boolean,
): { x: number; y: number; el: HTMLElement | null } {
  const query = `[data-reward-target="${kind}"]`;
  const candidates: HTMLElement[] = [];

  if (preferDialog) {
    const openDialog = document.querySelector('dialog[open]');
    if (openDialog) {
      candidates.push(...Array.from(openDialog.querySelectorAll<HTMLElement>(query)));
    }
  }
  candidates.push(...Array.from(document.querySelectorAll<HTMLElement>(query)));

  for (const el of candidates) {
    if (!isElementVisible(el)) continue;
    const r = el.getBoundingClientRect();
    // Aim at the icon on the left side of coin/gem pills, or the progress fill on XP bars.
    if (kind === 'xp') {
      const prog = el.tagName === 'PROGRESS' ? el : el.querySelector<HTMLElement>('progress');
      if (prog && isElementVisible(prog)) {
        const pr = prog.getBoundingClientRect();
        const max = Number((prog as HTMLProgressElement).max) || 100;
        const val = Number((prog as HTMLProgressElement).value) || 0;
        const frac = clamp01(val / max);
        return {
          x: pr.left + Math.max(14, Math.min(pr.width - 10, pr.width * frac)),
          y: pr.top + pr.height / 2,
          el,
        };
      }
    }
    return {
      x: r.left + Math.min(22, r.width * 0.35),
      y: r.top + r.height / 2,
      el,
    };
  }

  // Fallback to visible Sidebar profile card so tokens still land on a real HUD anchor.
  const fallbackProfile = document.querySelector<HTMLElement>('[data-reward-target="xp"]');
  if (fallbackProfile && isElementVisible(fallbackProfile)) {
    const r = fallbackProfile.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, el: fallbackProfile };
  }

  return {
    x: kind === 'xp' ? 96 : window.innerWidth - (kind === 'coins' ? 170 : 90),
    y: kind === 'xp' ? window.innerHeight - 64 : 36,
    el: null,
  };
}

function pulseTargetElement(el: HTMLElement | null, kind: RewardKind, timers: WeakMap<HTMLElement, number>) {
  if (!el) return;
  const cls = `reward-hit-${kind}`;
  const prev = timers.get(el);
  if (prev) window.clearTimeout(prev);
  el.classList.remove('reward-hit-pulse', 'reward-hit-coins', 'reward-hit-gems', 'reward-hit-xp');
  window.requestAnimationFrame(() => {
    el.classList.add('reward-hit-pulse', cls);
    const t = window.setTimeout(() => {
      el.classList.remove('reward-hit-pulse', cls);
    }, 200);
    timers.set(el, t);
  });
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Full-viewport Canvas2D reward claim overlay implementing Variation C — Magnetic Swirl Vortex.
 * Dormant with zero rAF loop and hidden top-layer popover whenever idle.
 */
export function RewardClaimOverlay({
  soundEnabled,
  reducedFx,
}: {
  soundEnabled: boolean;
  reducedFx: boolean;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const soundRef = useRef(soundEnabled);
  const reducedRef = useRef(reducedFx);
  soundRef.current = soundEnabled;
  reducedRef.current = reducedFx;

  useEffect(() => {
    const layer = layerRef.current;
    const canvas = canvasRef.current;
    if (!layer || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tokens: VortexToken[] = [];
    const sparks: Spark[] = [];
    const rings: Ring[] = [];
    const floaters: Floater[] = [];
    const pulseTimers = new WeakMap<HTMLElement, number>();
    const waveTimers = new Set<number>();

    let rafId: number | null = null;
    let lastNow = 0;
    let active = false;
    let dpr = 1;
    let vw = window.innerWidth;
    let vh = window.innerHeight;

    const supportsPopover = typeof layer.showPopover === 'function';

    const syncCanvasSize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
    };

    const showLayer = () => {
      if (active) return;
      active = true;
      syncCanvasSize();
      layer.dataset.active = 'true';
      if (supportsPopover) {
        try {
          if (layer.matches(':popover-open')) layer.hidePopover();
          layer.showPopover();
        } catch {
          // Fallback to fixed z-index positioning if popover fails
        }
      }
    };

    const hideLayer = () => {
      if (!active) return;
      active = false;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      delete layer.dataset.active;
      if (supportsPopover) {
        try {
          if (layer.matches(':popover-open')) layer.hidePopover();
        } catch {
          // Ignore
        }
      }
    };

    const spawnWave = (
      kind: RewardKind,
      amount: number,
      origin: { x: number; y: number },
      req: RewardBurstRequest,
    ) => {
      if (amount <= 0) return;
      showLayer();
      soundEngine.playRewardPop(soundRef.current, kind);

      const target = resolveTarget(kind, Boolean(req.preferDialog));
      const color =
        kind === 'coins' ? '#FFD449' : kind === 'gems' ? '#58CEFF' : '#5BF2A8';

      rings.push({
        x: origin.x,
        y: origin.y,
        r: 10,
        maxR: 48,
        age: 0,
        dur: 0.34,
        color,
      });

      const count =
        kind === 'coins'
          ? Math.min(14, Math.max(7, Math.round(amount / 12)))
          : kind === 'gems'
            ? Math.min(10, Math.max(6, Math.round(amount / 2)))
            : Math.min(12, Math.max(7, Math.round(amount / 10)));

      const perChunk = Math.floor(amount / count);
      const remainder = amount - perChunk * count;

      for (let i = 0; i < count; i++) {
        const value = perChunk + (i === count - 1 ? remainder : 0);
        const ringAngle = (i / count) * TWO_PI + (kind === 'gems' ? 0.42 : kind === 'xp' ? 0.85 : 0);
        const ringR = 38 + (i % 2) * 14;
        const bx = origin.x + Math.cos(ringAngle) * ringR;
        const by = origin.y + Math.sin(ringAngle) * ringR * 0.74 - 16;

        tokens.push({
          kind,
          value,
          totalAmount: amount,
          idx: i,
          total: count,
          sx: origin.x,
          sy: origin.y,
          bx,
          by,
          tx: target.x,
          ty: target.y,
          targetEl: target.el,
          swirlSign: i % 2 === 0 ? 1 : -1,
          delay: i * 0.018,
          popDur: 0.16,
          holdDur: 0.11,
          flyDur: 0.38,
          age: 0,
          spinPhase: ringAngle,
          size: kind === 'coins' ? 10 : kind === 'gems' ? 9.2 : 8.8,
          x: origin.x,
          y: origin.y,
          scale: 0.5,
          spin: 1,
          rot: 0,
          trail: [],
          leveledUp: req.leveledUp,
          newLevel: req.newLevel,
          onChunk: req.onChunk,
        });
      }

      if (rafId === null) {
        lastNow = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onTokenArrive = (tok: VortexToken) => {
      const isLast = tok.idx === tok.total - 1;
      tok.onChunk?.(tok.kind, tok.value, isLast);
      soundEngine.playRewardTick(soundRef.current, tok.kind, tok.idx, tok.total);
      pulseTargetElement(tok.targetEl, tok.kind, pulseTimers);

      const color =
        tok.kind === 'coins' ? '#FFE26A' : tok.kind === 'gems' ? '#7CE0FF' : '#74FFBA';

      for (let s = 0; s < 5; s++) {
        const a = Math.random() * TWO_PI;
        const spd = 44 + Math.random() * 82;
        sparks.push({
          x: tok.tx,
          y: tok.ty,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: 2.1 + Math.random() * 2.2,
          age: 0,
          dur: 0.28 + Math.random() * 0.14,
          color,
        });
      }

      if (isLast) {
        rings.push({
          x: tok.tx,
          y: tok.ty,
          r: 7,
          maxR: 32,
          age: 0,
          dur: 0.3,
          color,
        });

        const label =
          tok.kind === 'coins'
            ? `+${tok.totalAmount}`
            : tok.kind === 'gems'
              ? `+${tok.totalAmount}`
              : `+${tok.totalAmount} XP`;

        const clampedX = Math.max(48, Math.min(vw - 48, tok.tx + 22));
        const clampedY = Math.max(28, Math.min(vh - 24, tok.ty + 18));
        floaters.push({
          x: clampedX,
          y: clampedY,
          text: label,
          color,
          age: 0,
          dur: 0.85,
        });

        if (tok.kind === 'xp' && tok.leveledUp) {
          soundEngine.playLevelUp(soundRef.current);
          floaters.push({
            x: Math.max(76, Math.min(vw - 76, tok.tx + 28)),
            y: Math.max(42, tok.ty - 14),
            text: `LEVEL ${tok.newLevel ?? ''}!`.trim(),
            color: '#FFE566',
            age: 0,
            dur: 1.25,
            big: true,
          });
          for (let s = 0; s < 18; s++) {
            const a = Math.random() * TWO_PI;
            const spd = 65 + Math.random() * 125;
            sparks.push({
              x: tok.tx,
              y: tok.ty,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              r: 2.8 + Math.random() * 2.5,
              age: 0,
              dur: 0.52 + Math.random() * 0.24,
              color: s % 2 === 0 ? '#FFE566' : '#5BF2A8',
            });
          }
        }
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      // Update & draw rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.age += dt;
        if (r.age >= r.dur) {
          rings.splice(i, 1);
          continue;
        }
        const p = clamp01(r.age / r.dur);
        const curR = r.r + (r.maxR - r.r) * easeOutCubic(p);
        ctx.save();
        ctx.beginPath();
        ctx.arc(r.x, r.y, curR, 0, TWO_PI);
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = (1 - p) * 0.78;
        ctx.lineWidth = Math.max(1, 3.5 * (1 - p));
        ctx.stroke();
        ctx.restore();
      }

      // Update & draw Magnetic Swirl Vortex tokens + trails
      for (let i = tokens.length - 1; i >= 0; i--) {
        const t = tokens[i];
        t.age += dt;
        const local = t.age - t.delay;
        if (local < 0) continue;

        let done = false;
        if (local < t.popDur) {
          const p = easeOutBack(local / t.popDur);
          t.x = t.sx + (t.bx - t.sx) * p;
          t.y = t.sy + (t.by - t.sy) * p;
          t.scale = 0.5 + 0.6 * clamp01(p);
        } else if (local < t.popDur + t.holdDur) {
          const hp = (local - t.popDur) / t.holdDur;
          t.x = t.bx;
          t.y = t.by - Math.sin(hp * Math.PI) * 5;
          t.scale = 1.12;
        } else {
          const fp = clamp01((local - t.popDur - t.holdDur) / t.flyDur);
          const e = easeInQuad(fp);
          const dx = t.tx - t.bx;
          const dy = t.ty - t.by;
          const perpX = -dy * 0.26 * t.swirlSign * Math.sin(fp * Math.PI);
          const perpY = dx * 0.14 * t.swirlSign * Math.sin(fp * Math.PI);
          t.x = t.bx + dx * e + perpX;
          t.y = t.by + dy * e + perpY;
          t.scale = 1.12 - 0.4 * fp;
          t.rot = fp * 5 * t.swirlSign;
          t.trail.push({ x: t.x, y: t.y });
          if (t.trail.length > 6) t.trail.shift();
          if (fp >= 1) done = true;
        }
        t.spin = Math.cos(t.spinPhase + local * 15);

        if (done) {
          onTokenArrive(t);
          tokens.splice(i, 1);
          continue;
        }

        if (t.trail.length > 1) {
          ctx.save();
          ctx.beginPath();
          for (let k = 0; k < t.trail.length; k++) {
            const pt = t.trail[k];
            if (k === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.strokeStyle =
            t.kind === 'coins'
              ? 'rgba(255, 218, 92, 0.58)'
              : t.kind === 'gems'
                ? 'rgba(104, 218, 255, 0.58)'
                : 'rgba(98, 245, 174, 0.58)';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.restore();
        }

        const r = t.size * t.scale;
        if (t.kind === 'coins') drawCoinToken(ctx, t.x, t.y, r, t.spin);
        else if (t.kind === 'gems') drawGemToken(ctx, t.x, t.y, r, t.rot);
        else drawXpToken(ctx, t.x, t.y, r, t.rot);
      }

      // Update & draw sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += dt;
        if (s.age >= s.dur) {
          sparks.splice(i, 1);
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 0.92;
        s.vy *= 0.92;
        const p = clamp01(s.age / s.dur);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (1 - p * 0.4), 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }

      // Update & draw floating badges
      for (let i = floaters.length - 1; i >= 0; i--) {
        const f = floaters[i];
        f.age += dt;
        if (f.age >= f.dur) {
          floaters.splice(i, 1);
          continue;
        }
        f.y -= 28 * dt;
        const p = clamp01(f.age / f.dur);
        const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = f.big
          ? '900 16px system-ui, -apple-system, sans-serif'
          : '800 14px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#09112B';
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.restore();
      }

      if (
        tokens.length > 0 ||
        sparks.length > 0 ||
        rings.length > 0 ||
        floaters.length > 0 ||
        waveTimers.size > 0
      ) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
        hideLayer();
      }
    };

    const unsubscribe = subscribeRewardClaims((req) => {
      if (reducedRef.current || prefersReducedMotion()) {
        if (req.coins) req.onChunk?.('coins', req.coins, true);
        if (req.gems) req.onChunk?.('gems', req.gems, true);
        if (req.xp) req.onChunk?.('xp', req.xp, true);
        return;
      }

      const baseOrigin = req.origin ?? { x: window.innerWidth * 0.5, y: window.innerHeight * 0.55 };
      const queue: Array<{ kind: RewardKind; amount: number; dx: number; delayMs: number }> = [];
      let delayMs = 0;

      if (req.coins && req.coins > 0) {
        queue.push({ kind: 'coins', amount: req.coins, dx: -14, delayMs });
        delayMs += 85;
      }
      if (req.gems && req.gems > 0) {
        queue.push({ kind: 'gems', amount: req.gems, dx: 0, delayMs });
        delayMs += 85;
      }
      if (req.xp && req.xp > 0) {
        queue.push({ kind: 'xp', amount: req.xp, dx: 14, delayMs });
      }

      for (const item of queue) {
        if (item.delayMs === 0) {
          spawnWave(item.kind, item.amount, { x: baseOrigin.x + item.dx, y: baseOrigin.y }, req);
        } else {
          const timer = window.setTimeout(() => {
            waveTimers.delete(timer);
            spawnWave(item.kind, item.amount, { x: baseOrigin.x + item.dx, y: baseOrigin.y }, req);
          }, item.delayMs);
          waveTimers.add(timer);
        }
      }
    });

    const onResize = () => {
      if (active) syncCanvasSize();
    };
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      unsubscribe();
      window.removeEventListener('resize', onResize);
      for (const t of waveTimers) window.clearTimeout(t);
      waveTimers.clear();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      hideLayer();
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={layerRef}
      popover="manual"
      className="reward-fx-toplayer"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="reward-fx-canvas" />
    </div>,
    document.body,
  );
}
