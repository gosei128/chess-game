import ribbonUrl from '../../assets/royal-ribbon.riv?url';
import { riveTimeline } from '../../lib/riveTimeline';

const ribbon = riveTimeline(ribbonUrl, 'Royal Ribbon', 'Checkmate');
export const loadRoyalRibbon = ribbon.preload;

export async function createRibbonPlayer(canvas: HTMLCanvasElement, result: string) {
  const player = await ribbon.create(canvas);
  player.artboard.textRun('Result').text = result;
  return player;
}
