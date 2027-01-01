import { findSecondShot, type ShotHistory } from './secondShot';

self.onmessage = (event: MessageEvent<ShotHistory>) => {
  try {
    self.postMessage(findSecondShot(event.data));
  } catch {
    self.postMessage(null);
  }
};
