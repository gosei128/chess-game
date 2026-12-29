import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CursorStyleId } from '@arcade-chess/shared';

type CursorVisualState = 'default' | 'pointer' | 'grab' | 'grabbing' | 'disabled' | 'wait';

type ActivePack = Exclude<CursorStyleId, 'system'>;

interface PackSpriteConfig {
  default: { src: string; hx: number; hy: number };
  pointer: { src: string; hx: number; hy: number };
  grab: { src: string; hx: number; hy: number };
  grabbing: { src: string; hx: number; hy: number };
  disabled: { src: string; hx: number; hy: number };
  wait: { src: string; hx: number; hy: number };
}

const SPRITE_SIZE = 38;
const SCALE = SPRITE_SIZE / 32;

function packConfig(pack: ActivePack, defH: [number, number], ptrH: [number, number]): PackSpriteConfig {
  return {
    default: { src: `/cursors/${pack}/default.svg`, hx: defH[0] * SCALE, hy: defH[1] * SCALE },
    pointer: { src: `/cursors/${pack}/pointer.svg`, hx: ptrH[0] * SCALE, hy: ptrH[1] * SCALE },
    grab: { src: `/cursors/${pack}/grab.svg`, hx: 16 * SCALE, hy: 16 * SCALE },
    grabbing: { src: `/cursors/${pack}/grabbing.svg`, hx: 16 * SCALE, hy: 16 * SCALE },
    disabled: { src: `/cursors/${pack}/not-allowed.svg`, hx: defH[0] * SCALE, hy: defH[1] * SCALE },
    wait: { src: '/cursors/arcade-glove/wait.svg', hx: 16 * SCALE, hy: 16 * SCALE },
  };
}

const PACKS: Record<ActivePack, PackSpriteConfig> = {
  'arcade-glove': packConfig('arcade-glove', [7, 3], [12, 2]),
  'royal-gauntlet': packConfig('royal-gauntlet', [6, 3], [12, 2]),
  'ink-quill': packConfig('ink-quill', [4, 3], [4, 3]),
  'star-wand': packConfig('star-wand', [8, 8], [8, 8]),
};

function detectCursorState(target: EventTarget | null): CursorVisualState {
  if (document.body.classList.contains('dragging-piece')) return 'grabbing';
  const el = target instanceof Element ? target : null;
  if (!el) return 'default';
  if (el.closest('[data-cursor-zone="wait"], .queue-radar')) return 'wait';
  if (el.closest('button:disabled, [aria-disabled="true"], [data-zone="disabled"]')) {
    return 'disabled';
  }
  if (el.closest('[data-square][data-interactive="true"], [data-zone="grab"]')) {
    return 'grab';
  }
  if (
    el.closest(
      'button, a, select, input[type="checkbox"], [role="button"], [role="tab"], [role="switch"], [data-square][data-target="true"], [data-zone="pointer"]',
    )
  ) {
    return 'pointer';
  }
  return 'default';
}

export function ArcadeCursorOverlay({
  style,
  reducedFx,
}: {
  style: CursorStyleId;
  reducedFx: boolean;
}) {
  const [finePointer, setFinePointer] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches,
  );
  const layerRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const fxLayerRef = useRef<HTMLDivElement>(null);
  const enabled = style !== 'system' && !reducedFx && finePointer;

  useEffect(() => {
    const mq = window.matchMedia('(pointer: fine)');
    const onChange = () => setFinePointer(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!enabled) {
      delete document.documentElement.dataset.animatedCursor;
      delete document.documentElement.dataset.dialogCursorFallback;
      return;
    }
    document.documentElement.dataset.animatedCursor = 'true';
    const layer = layerRef.current;
    const root = rootRef.current;
    const tiltEl = tiltRef.current;
    const fxLayer = fxLayerRef.current;
    if (!layer || !root || !tiltEl || !fxLayer) return;

    const supportsPopover = typeof layer.showPopover === 'function';

    const promoteTopLayer = () => {
      if (supportsPopover) {
        try {
          if (layer.matches(':popover-open')) {
            layer.hidePopover();
          }
          layer.showPopover();
        } catch {
          // Ignore transient popover state errors during unmount
        }
      } else {
        const hasOpenDialog = Boolean(document.querySelector('dialog[open]'));
        if (hasOpenDialog) {
          document.documentElement.dataset.dialogCursorFallback = 'true';
        } else {
          delete document.documentElement.dataset.dialogCursorFallback;
        }
      }
    };

    promoteTopLayer();

    // Watch only for native <dialog> open attribute toggles (zero cost on normal DOM mutations)
    const dialogObserver = new MutationObserver((records) => {
      let touchedDialog = false;
      for (const rec of records) {
        if ((rec.target as Element)?.tagName === 'DIALOG') {
          touchedDialog = true;
          break;
        }
      }
      if (!touchedDialog) return;
      const hasOpenDialog = Boolean(document.querySelector('dialog[open]'));
      if (hasOpenDialog) {
        promoteTopLayer();
        window.requestAnimationFrame(promoteTopLayer);
      } else if (!supportsPopover) {
        delete document.documentElement.dataset.dialogCursorFallback;
      }
    });
    dialogObserver.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    });

    let visible = false;
    let lastX = 0;
    let lastY = 0;
    let trailAcc = 0;
    let tilt = 0;
    let targetTilt = 0;
    let rafId: number | null = null;
    let clickRafId: number | null = null;
    let clickTimer: number | null = null;
    let currentState: CursorVisualState = 'default';
    let lastStateTarget: EventTarget | null = null;
    let isDraggingPiece = document.body.classList.contains('dragging-piece');

    const updateTiltLoop = () => {
      tilt += (targetTilt - tilt) * 0.24;
      targetTilt *= 0.82;
      if (Math.abs(tilt) < 0.15 && Math.abs(targetTilt) < 0.15) {
        tilt = 0;
        tiltEl.style.transform = 'rotate(0deg)';
        rafId = null;
        return;
      }
      tiltEl.style.transform = `rotate(${tilt.toFixed(1)}deg)`;
      rafId = window.requestAnimationFrame(updateTiltLoop);
    };

    const spawnFx = (x: number, y: number, kind: 'burst' | 'trail') => {
      if (fxLayer.childElementCount > 14) {
        fxLayer.firstElementChild?.remove();
      }
      const node = document.createElement('span');
      node.className = `arcade-cursor-${kind} pack-${style}`;
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
      if (kind === 'trail') {
        const angle = Math.round(Math.random() * 360);
        node.style.setProperty('--angle', `${angle}deg`);
      }
      fxLayer.appendChild(node);
      window.setTimeout(() => node.remove(), kind === 'burst' ? 420 : 460);
    };

    const syncState = (target: EventTarget | null, force = false) => {
      if (isDraggingPiece) {
        if (currentState !== 'grabbing') {
          currentState = 'grabbing';
          root.dataset.state = 'grabbing';
        }
        return;
      }
      if (!force && target === lastStateTarget) return;
      lastStateTarget = target;
      const next = detectCursorState(target);
      if (next !== currentState) {
        currentState = next;
        root.dataset.state = next;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const x = e.clientX;
      const y = e.clientY;
      root.style.transform = `translate3d(${x}px, ${y}px, 0)`;

      if (!visible) {
        visible = true;
        root.dataset.visible = 'true';
        lastX = x;
        lastY = y;
      }

      const dx = x - lastX;
      const dy = y - lastY;
      lastX = x;
      lastY = y;

      // Subtle velocity tilt gives a lively hand-drawn animation feel
      targetTilt = Math.max(-15, Math.min(15, dx * 0.85));
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateTiltLoop);
      }

      syncState(e.target);

      // Trail sparkles for Crown Wand or while dragging any chess piece
      const dist = Math.hypot(dx, dy);
      if (style === 'star-wand' || currentState === 'grabbing') {
        trailAcc += dist;
        if (trailAcc >= 38) {
          trailAcc = 0;
          spawnFx(x, y, 'trail');
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      root.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      if (!visible) {
        visible = true;
        root.dataset.visible = 'true';
      }
      syncState(e.target, true);
      root.classList.remove('clicking');
      if (clickRafId !== null) window.cancelAnimationFrame(clickRafId);
      clickRafId = window.requestAnimationFrame(() => {
        clickRafId = null;
        root.classList.add('clicking');
      });
      if (clickTimer) window.clearTimeout(clickTimer);
      clickTimer = window.setTimeout(() => root.classList.remove('clicking'), 240);
      spawnFx(e.clientX, e.clientY, 'burst');
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      syncState(e.target, true);
    };

    const hideCursor = () => {
      visible = false;
      lastStateTarget = null;
      root.dataset.visible = 'false';
    };

    // Observe body.dragging-piece so grabbing state switches immediately even before move
    const bodyObserver = new MutationObserver(() => {
      isDraggingPiece = document.body.classList.contains('dragging-piece');
      lastStateTarget = null;
      if (isDraggingPiece) {
        currentState = 'grabbing';
        root.dataset.state = 'grabbing';
      } else if (currentState === 'grabbing') {
        currentState = 'default';
        root.dataset.state = 'default';
      }
    });
    bodyObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    document.addEventListener('pointerleave', hideCursor);
    window.addEventListener('blur', hideCursor);

    return () => {
      delete document.documentElement.dataset.animatedCursor;
      delete document.documentElement.dataset.dialogCursorFallback;
      dialogObserver.disconnect();
      if (supportsPopover) {
        try {
          if (layer.matches(':popover-open')) layer.hidePopover();
        } catch {
          // Ignore
        }
      }
      bodyObserver.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (clickRafId !== null) window.cancelAnimationFrame(clickRafId);
      if (clickTimer) window.clearTimeout(clickTimer);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointerleave', hideCursor);
      window.removeEventListener('blur', hideCursor);
    };
  }, [enabled, style]);

  if (!enabled) return null;

  const pack = PACKS[style as ActivePack] ?? PACKS['arcade-glove'];

  return createPortal(
    <div
      ref={layerRef}
      popover="manual"
      className="arcade-cursor-toplayer"
      aria-hidden="true"
    >
      <div ref={fxLayerRef} className="arcade-cursor-fx-layer" aria-hidden="true" />
      <div
        ref={rootRef}
        className={`arcade-cursor-overlay pack-${style}`}
        data-state="default"
        data-visible="false"
        aria-hidden="true"
      >
        <div ref={tiltRef} className="arcade-cursor-tilt">
          {(Object.keys(pack) as CursorVisualState[]).map((stateKey) => {
            const sprite = pack[stateKey];
            return (
              <img
                key={stateKey}
                src={sprite.src}
                alt=""
                width={SPRITE_SIZE}
                height={SPRITE_SIZE}
                draggable={false}
                className={`arcade-cursor-sprite sprite-${stateKey}`}
                style={{
                  transform: `translate(${-sprite.hx}px, ${-sprite.hy}px)`,
                }}
              />
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
