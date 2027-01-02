import { SimonCanvas } from './SimonCanvas';
import { drawSimonBoard, type SimonScene } from './simonScene';

interface SimonBoardProps {
  scene: SimonScene;
  reduced: boolean;
}

export function SimonBoard({ scene, reduced }: SimonBoardProps) {
  return (
    <SimonCanvas
      scene={scene}
      draw={drawSimonBoard}
      reduced={reduced}
      width={368}
      height={432}
      className="block h-auto w-[min(184px,44vw,30dvh)] shrink-0"
    />
  );
}

export function SimonLoading({ reduced, children }: { reduced: boolean; children: string }) {
  return (
    <div className="subpage-loading content-center gap-4" role="status">
      <SimonBoard scene="arranging" reduced={reduced} />
      {children}
    </div>
  );
}
