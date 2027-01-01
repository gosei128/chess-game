import { useCallback, useEffect, useState } from 'react';
import './AcademyClouds.css';

type Phase = 'closing' | 'covered' | 'opening';

export function useAcademyClouds(enter: () => void, reducedFx: boolean) {
  const [phase, setPhase] = useState<Phase | null>(null);
  const start = useCallback(() => {
    if (reducedFx || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      enter();
      return;
    }
    // Warm the background in parallel with the lazy page and the cloud cover.
    new Image().src = '/learn/journey.svg';
    setPhase('closing');
  }, [enter, reducedFx]);

  const reveal = useCallback(() => {
    setPhase(current => current === 'covered' ? 'opening' : current);
  }, []);

  useEffect(() => {
    if (!phase) return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const skip = () => {
      if (phase === 'closing') enter();
      setPhase(null);
    };
    if (media.matches || reducedFx) {
      skip();
      return;
    }
    // A stalled request or interrupted animation must never trap navigation.
    const timer = window.setTimeout(skip, phase === 'covered' ? 3000 : 1200);
    media.addEventListener('change', skip);
    return () => {
      window.clearTimeout(timer);
      media.removeEventListener('change', skip);
    };
  }, [phase, enter, reducedFx]);

  const overlay = phase && (
    <div className="academy-clouds" data-phase={phase} aria-hidden="true"
      onAnimationEnd={event => {
        if (event.target !== event.currentTarget) return;
        if (phase === 'closing') {
          setPhase('covered');
          enter();
        } else if (phase === 'opening') {
          setPhase(null);
        }
      }}>
      <div className="cloud-north" />
      <div className="cloud-south" />
      <div className="cloud-west" />
      <div className="cloud-east" />
    </div>
  );
  return { start, reveal, overlay, busy: !!phase };
}
