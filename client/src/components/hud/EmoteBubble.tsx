import type { EmoteDef } from '../../lib/arcadeState';

export function EmoteBubble({ emote }: { emote: EmoteDef }) {
  return (
    <div role="status" className="bubble">
      <img src={emote.image} alt={emote.label} />
      <b>{emote.callout}</b>
    </div>
  );
}
