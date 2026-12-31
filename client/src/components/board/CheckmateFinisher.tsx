import { useEffect, useRef, type RefObject } from 'react';
import type { RibbonHandle } from './RoyalRibbon';
import type { PieceColor, PieceType, Square } from '@arcade-chess/shared';
import { soundEngine } from '../../lib/sfx';
import {
  CHECKMATE_DURATION_SEC,
  drawCheckmateScene,
  getFinisherForPiece,
  type CheckmateSceneInput,
} from './checkmateScene';

export interface CheckmateFinisherProps {
  attackerSquare: Square;
  attackerPiece: PieceType;
  loserKingSquare: Square;
  winner: PieceColor;
  pov3d: boolean;
  soundEnabled: boolean;
  kingSpeaking: boolean;
  onImpact?: () => void;
  ribbonRef: RefObject<RibbonHandle | null>;
  onFinish: (skipped?: boolean) => void;
}

export function CheckmateFinisher({
  attackerSquare,
  attackerPiece,
  loserKingSquare,
  winner,
  pov3d,
  soundEnabled,
  kingSpeaking,
  onImpact,
  ribbonRef,
  onFinish,
}: CheckmateFinisherProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onImpactRef = useRef(onImpact);
  const onFinishRef = useRef(onFinish);
  const soundEnabledRef = useRef(soundEnabled);
  const kingSpeakingRef = useRef(kingSpeaking);
  kingSpeakingRef.current = kingSpeaking;
  onImpactRef.current = onImpact;
  onFinishRef.current = onFinish;
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    const surface = canvasRef.current;
    if (!surface) return;
    const ctx = surface.getContext('2d');
    const stage = surface.closest('.board-pov-stage');
    const attackerImg = stage?.querySelector<HTMLImageElement>(
      `[data-square="${attackerSquare}"] .board-piece-img`,
    );
    const kingImg = stage?.querySelector<HTMLImageElement>(
      `[data-square="${loserKingSquare}"] .board-piece-img`,
    );

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!ctx || !attackerImg || !kingImg || reduced.matches) {
      soundEngine.playCheckmate(soundEnabledRef.current, kingSpeakingRef.current);
      onFinishRef.current();
      return;
    }

    const spec = getFinisherForPiece(attackerPiece);
    let rafId = 0;
    let finished = false;
    let hiddenNodes: HTMLImageElement[] = [];

    const finish = (skipped = false) => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(rafId);
      for (const el of hiddenNodes) el.style.removeProperty('visibility');
      hiddenNodes = [];
      onFinishRef.current(skipped);
    };

    const start = () => {
      const bounds = surface.getBoundingClientRect();
      const atkRect = attackerImg.getBoundingClientRect();
      const kingRect = kingImg.getBoundingClientRect();
      if (!bounds.width || !bounds.height || !atkRect.width || !kingRect.width) {
        soundEngine.playCheckmate(soundEnabledRef.current, kingSpeakingRef.current);
        finish();
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      surface.width = Math.round(bounds.width * dpr);
      surface.height = Math.round(bounds.height * dpr);

      const unit = Math.max(36, (atkRect.width + kingRect.width) * 0.5);
      const sceneInput: CheckmateSceneInput = {
        width: bounds.width,
        height: bounds.height,
        unit,
        pov3d,
        winner,
        spec,
        attacker: {
          x: atkRect.left + atkRect.width * 0.5 - bounds.left,
          y: atkRect.top + atkRect.height * 0.5 - bounds.top,
          footY: atkRect.bottom - bounds.top - atkRect.height * 0.04,
          size: atkRect.width,
        },
        king: {
          x: kingRect.left + kingRect.width * 0.5 - bounds.left,
          y: kingRect.top + kingRect.height * 0.5 - bounds.top,
          footY: kingRect.bottom - bounds.top - kingRect.height * 0.04,
          size: kingRect.width,
        },
        attackerImg,
        kingImg,
      };

      // Hide live DOM sprites while the canvas animates them so there is no double-render
      attackerImg.style.visibility = 'hidden';
      kingImg.style.visibility = 'hidden';
      hiddenNodes = [attackerImg, kingImg];

      let lastTs = performance.now();
      let simT = 0;
      let playedWhoosh = false;
      let playedImpact = false;
      let playedBanner = false;

      const tick = (now: number) => {
        if (finished) return;
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;

        // Micro-hitstop slow-down right on the impact frame for arcade punch
        const inHitstop = simT >= spec.impactTime && simT < spec.impactTime + 0.065;
        simT += dt * (inHitstop ? 0.36 : 1);

        if (!playedWhoosh && simT >= spec.whooshTime) {
          playedWhoosh = true;
          soundEngine.playFinisherWhoosh(soundEnabledRef.current, spec.kind);
        }
        if (!playedImpact && simT >= spec.impactTime) {
          playedImpact = true;
          soundEngine.playFinisherImpact(soundEnabledRef.current, spec.kind);
          onImpactRef.current?.();
        }
        const bannerTime = simT - spec.impactTime - 0.44;
        if (bannerTime >= 0) {
          if (!playedBanner) {
            playedBanner = true;
            soundEngine.playFinisherBanner(soundEnabledRef.current, kingSpeakingRef.current);
          }
          ribbonRef.current?.showAt(bannerTime);
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawCheckmateScene(ctx, sceneInput, Math.min(simT, CHECKMATE_DURATION_SEC));

        if (simT >= CHECKMATE_DURATION_SEC) {
          finish();
          return;
        }
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    };

    const waitImagesAndStart = () => {
      const ready = attackerImg.complete && kingImg.complete;
      if (ready) {
        rafId = requestAnimationFrame(start);
        return;
      }
      const onReady = () => {
        if (attackerImg.complete && kingImg.complete) {
          attackerImg.removeEventListener('load', onReady);
          kingImg.removeEventListener('load', onReady);
          rafId = requestAnimationFrame(start);
        }
      };
      attackerImg.addEventListener('load', onReady);
      kingImg.addEventListener('load', onReady);
    };

    const skip = () => finish(true);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        skip();
      }
    };

    waitImagesAndStart();
    window.addEventListener('keydown', onKeyDown, true);
    reduced.addEventListener('change', skip);

    return () => {
      finished = true;
      cancelAnimationFrame(rafId);
      for (const el of hiddenNodes) el.style.removeProperty('visibility');
      window.removeEventListener('keydown', onKeyDown, true);
      reduced.removeEventListener('change', skip);
    };
  }, [attackerSquare, attackerPiece, loserKingSquare, winner, pov3d, ribbonRef]);

  return (
    <button
      className="checkmate-finisher-overlay"
      type="button"
      onClick={() => onFinishRef.current(true)}
      aria-label="Checkmate! Skip finisher animation"
    >
      <canvas ref={canvasRef} />
    </button>
  );
}
