import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { getKingSpeech, speechFrame, subscribeKingSpeech, type KingSpeech } from '../../lib/kingSpeech';

export function useKingSpeech() {
  return useSyncExternalStore(subscribeKingSpeech, getKingSpeech, () => null);
}

// Draw to the audio clock so frame drops never shift the lips behind the words.
export function KingPerformance({ speech, className }: { speech: KingSpeech; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let previous = -1;
    function draw() {
      const frame = speechFrame(speech.name, speech.elapsed());
      if (ctx && frame !== previous) {
        ctx.clearRect(0, 0, 224, 210);
        ctx.drawImage(speech.sheet, (frame % 8) * 224, Math.floor(frame / 8) * 210,
          224, 210, 0, 0, 224, 210);
        previous = frame;
      }
      raf = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(raf);
  }, [speech]);
  return <canvas className={className} width={224} height={210} ref={ref} aria-hidden="true" data-speaking={speech.name} />;
}
