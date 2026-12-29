import url from '../../assets/royal-accord.riv?url';
import { riveTimeline } from '../../lib/riveTimeline';
import type { Pose } from './royalAccordArt';

const scene = riveTimeline(url, 'Royal Accord', 'Agreement');

export async function createAccord() {
  const player = await scene.create();
  const reach = player.artboard.node('Invitation');
  const shake = player.artboard.node('Shake');
  const grip = player.artboard.node('Grip');
  const finish = player.artboard.node('Finish');
  const slap = player.artboard.node('Slap');
  return {
    dispose: player.dispose,
    sample(frame: number): Pose {
      player.draw(frame / 60);
      return {
        offer: reach.x,
        meet: reach.y,
        rock: shake.x,
        bounce: shake.y,
        curl: grip.x,
        size: grip.y,
        spark: finish.x,
        result: finish.y,
        slapX: slap.x,
        slapY: slap.y,
      };
    },
  };
}
