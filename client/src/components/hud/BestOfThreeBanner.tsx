import { memo } from 'react';
import { Trophy, Swords } from 'lucide-react';

interface Props {
  series: boolean;
  round: number;
  rival: number;
  player: number;
  callout?: string;
}
export const BestOfThreeBanner = memo(function BestOfThreeBanner({ series, round, rival, player, callout }: Props) {
  const final = rival === 1 && player === 1;
  return (
    <div className={'banner' + (final ? ' final' : '')} aria-live="polite">
      {series && <strong data-wins="rival" aria-label={'Opponent wins ' + rival}>{rival}</strong>}
      <div key={callout || round} className="ribbon">
        {series ? <Trophy /> : <Swords />}
        {callout || (!series ? 'Single game' : final ? 'Final round' : 'Round ' + round)}
      </div>
      {series && <strong data-wins="player" aria-label={'Your wins ' + player}>{player}</strong>}
    </div>
  );
});
