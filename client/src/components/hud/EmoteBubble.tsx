import type { EmoteDef } from '../../lib/arcadeState';
import { AnimatedEmote } from './AnimatedEmote';

export function EmoteBubble({ emote }: { emote: EmoteDef }) {
  return (
    <div role="status" className={`bubble emote-bubble emote-bubble-${emote.id}`}>
      <AnimatedEmote emote={emote} size="bubble" />
      <b className="emote-callout">{emote.callout}</b>
    </div>
  );
}
