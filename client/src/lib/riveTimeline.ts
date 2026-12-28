import { RuntimeLoader } from '@rive-app/canvas';
import wasmUrl from '@rive-app/canvas/rive.wasm?url';

// Use the game's own Vite assets, including when deployed under a base path.
RuntimeLoader.setWasmUrl(wasmUrl);
RuntimeLoader.setWasmFallbackUrl(null);

async function loadFile(url: string) {
  const [runtime, response] = await Promise.all([
    RuntimeLoader.awaitInstance(),
    fetch(url),
  ]);
  if (!response.ok) throw new Error(`Rive asset returned ${response.status}`);
  const file = await runtime.load(new Uint8Array(await response.arrayBuffer()), undefined, false);
  return { runtime, file };
}

// Share the immutable file across rematches, never the mutable artboard or timeline.
export function riveTimeline(url: string, board: string, clip: string) {
  let loading: ReturnType<typeof loadFile> | undefined;
  const preload = () => (loading ??= loadFile(url).catch((error) => {
    loading = undefined;
    throw error;
  }));
  return {
    preload,
    // Motion-only artboards drive the game's own renderer through their nodes.
    async create(canvas?: HTMLCanvasElement) {
      return createPlayer(await preload(), canvas, board, clip);
    },
  };
}

function createPlayer(
  { runtime, file }: Awaited<ReturnType<typeof loadFile>>,
  canvas: HTMLCanvasElement | undefined,
  board: string,
  clip: string,
) {
  const artboard = file.artboardByName(board);
  // Rive 2.61 exposes frame metadata on the timeline, despite typing it on the instance.
  const timeline = artboard.animationByName(clip);
  const { duration: frames, fps } = timeline as typeof timeline & { duration: number; fps: number };
  if (!frames || !fps) {
    artboard.delete();
    throw new Error(`Missing ${board} timeline metadata`);
  }
  const animation = new runtime.LinearAnimationInstance(timeline, artboard);
  const renderer = canvas ? runtime.makeRenderer(canvas) : null;
  const duration = frames / fps;
  let previous = -1;
  return {
    artboard,
    duration,
    draw(seconds: number) {
      const time = Math.min(seconds, duration);
      if (previous === time) return;
      previous = time;
      animation.time = time;
      animation.advance(0);
      animation.apply(1);
      artboard.advance(0);
      if (!canvas || !renderer) return;
      renderer.beginFrame();
      renderer.save();
      renderer.align(
        runtime.Fit.contain,
        runtime.Alignment.center,
        { minX: 0, minY: 0, maxX: canvas.width, maxY: canvas.height },
        artboard.bounds,
      );
      artboard.draw(renderer);
      renderer.restore();
      renderer.flush();
      runtime.resolveAnimationFrame();
    },
    dispose() {
      animation.delete();
      artboard.delete();
      renderer?.delete();
    },
  };
}
