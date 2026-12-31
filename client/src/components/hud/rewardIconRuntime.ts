import diamond from '../../assets/diamond.riv?url';
import streak from '../../assets/streak.riv?url';
import { riveTimeline } from '../../lib/riveTimeline';

export const rewards = {
  diamond: riveTimeline(diamond, 'diamond', 'Celebrate'),
  streak: riveTimeline(streak, 'streak', 'Celebrate'),
};
