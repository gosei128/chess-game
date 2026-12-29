import { memo } from 'react';
import { MessageCircleOff, MessageCircle } from 'lucide-react';
import { ARCADE_EMOTES, type EmoteDef } from '../../lib/arcadeState';

export interface LiveQuestStatus {
  castleBeforeTen: boolean;
  knightForkExecuted: boolean;
}

export const ArcadeRightRail = memo(function ArcadeRightRail({
  muted,
  toggle,
  send,
  cooling,
}: {
  muted: boolean;
  toggle: () => void;
  send: (e: EmoteDef) => void;
  cooling: boolean;
}) {
  return (
    <div className="tray">
      <div className="rail-title">
        Emotes
        <button
          onClick={toggle}
          title={muted ? 'Unmute opponent' : 'Mute opponent'}
          aria-label={muted ? 'Unmute opponent' : 'Mute opponent'}
        >
          {muted ? <MessageCircleOff /> : <MessageCircle />}
        </button>
      </div>
      <div className="stickers">
        {ARCADE_EMOTES.map((e) => (
          <button
            key={e.id}
            data-emote={e.id}
            disabled={cooling}
            onClick={() => send(e)}
            title={e.label + ' [' + e.hotkey + ']'}
            aria-label={e.label}
          >
            <img src={e.image} alt="" loading="lazy" decoding="async" />
            <kbd>{e.hotkey}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
});
