import { memo, useEffect, useState, type ReactNode } from 'react';
import { frames, type KingClip } from '../../lib/kingReactions';
import '../../styles/king.css';

export type TutorBubbleTone = 'neutral' | 'cobalt' | 'mint' | 'amber' | 'crimson';

interface KingTutorOnBoardProps {
  pose: KingClip | 'portrait';
  poseKey: number | string;
  reduced: boolean;
  badge?: string;
  tone?: TutorBubbleTone;
  headline: string;
  meta?: string;
  message: ReactNode;
  footer?: ReactNode;
  messageKey?: string | number;
}

/**
 * Anchors King Simon directly on the opposite (back) rim of the 3D POV ChessBoard,
 * matching SoloArena's KingOpponent layout, with an expressive tactile coaching bubble.
 */
export const KingTutorOnBoard = memo(function KingTutorOnBoard({
  pose,
  poseKey,
  reduced,
  badge,
  tone = 'neutral',
  headline,
  meta,
  message,
  footer,
  messageKey,
}: KingTutorOnBoardProps) {
  const [activeClip, setActiveClip] = useState<{ clip: KingClip; id: number } | null>(() =>
    !reduced && pose !== 'portrait' ? { clip: pose, id: 0 } : null,
  );

  // Play each triggered tutor reaction for its exact frame duration
  useEffect(() => {
    if (reduced || pose === 'portrait') {
      setActiveClip(null);
      return;
    }
    setActiveClip((prev) => ({ clip: pose, id: (prev?.id ?? 0) + 1 }));
  }, [pose, poseKey, reduced]);

  // Return to portrait when a reaction finishes, then periodically blink with idle
  useEffect(() => {
    if (reduced) return;
    if (activeClip) {
      const durationMs = (frames[activeClip.clip] * 1000) / 60;
      const timer = window.setTimeout(() => setActiveClip(null), durationMs);
      return () => window.clearTimeout(timer);
    }
    const blink = window.setTimeout(
      () => setActiveClip((prev) => ({ clip: 'idle', id: (prev?.id ?? 0) + 1 })),
      4200,
    );
    return () => window.clearTimeout(blink);
  }, [activeClip, reduced]);

  const art = !reduced && activeClip ? activeClip.clip : 'portrait';
  const imgKey = activeClip ? `${art}-${activeClip.id}` : 'portrait';

  return (
    <div className="king-opponent is-tutor" data-reaction={art}>
      <img
        key={imgKey}
        src={`/king/${art}.webp`}
        alt="King Simon"
        draggable={false}
      />
      <div
        key={messageKey !== undefined ? String(messageKey) : undefined}
        className="king-speech is-tutor"
        data-tone={tone}
      >
        <svg
          className="king-bubble-tail"
          viewBox="0 0 18 20"
          fill="none"
          aria-hidden="true"
        >
          <path
            className="king-bubble-tail-fill"
            d="M18 0.5L2.6 10.3C1.2 11.2 1.6 13.8 3.5 14.3L18 17.6Z"
          />
          <path
            className="king-bubble-tail-stroke"
            d="M15.2 2.4L2.8 10.3C1.4 11.2 1.7 13.7 3.6 14.2L15.2 16.8"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="king-tutor-head">
          <div className="king-tutor-title">
            {badge && (
              <span className="king-tutor-badge" data-tone={tone}>
                {badge}
              </span>
            )}
            <strong>{headline}</strong>
          </div>
          {meta && <span className="king-tutor-meta">{meta}</span>}
        </div>
        <p className="king-tutor-msg" aria-live="polite">
          {message}
        </p>
        {footer && <div className="king-tutor-footer">{footer}</div>}
      </div>
    </div>
  );
});
