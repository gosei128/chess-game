import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import type { DrawPhase } from '../arena/useDrawOffer';
import { soundEngine } from '../../lib/sfx';
import { accordArt, type Pose } from './royalAccordArt';
import type { createAccord } from './royalAccordRuntime';
import './RoyalAccord.css';

interface Props {
  phase: DrawPhase;
  offerer: string;
  reducedFx: boolean;
  soundEnabled: boolean;
  onAnswer: (accept: boolean) => void;
  onFinish: () => void;
}
const openHands: Pose = {
  offer: 1,
  meet: 0,
  rock: 0,
  bounce: 0,
  curl: 0,
  size: 1,
  spark: 0,
  result: 0,
  slapX: 161,
  slapY: 10,
};

export function RoyalAccord(props: Props) {
  const { phase, offerer, reducedFx } = props;
  const incoming = phase === 'incoming';
  const outgoing = phase === 'outgoing';
  const slap = phase === 'declined';
  const accepted = phase === 'accepted';
  const latest = useRef(props);
  latest.current = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<{ id: number; x: number; progress: number } | null>(null);
  const [hidden, setHidden] = useState(false);
  const [reduce, setReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const still = reducedFx || reduce;
  const compact = outgoing || slap;

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduce(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, [compact]);

  useEffect(() => {
    gesture.current = null;
    if (incoming) return;
    // The offerer can keep playing or withdraw from the arena while waiting.
    // Network state, never an animation callback, decides the match.
    const timer = window.setTimeout(
      () => {
        if (outgoing) setHidden(true);
        else latest.current.onFinish();
      },
      outgoing ? 1900 : still ? 700 : slap ? 1000 : 2150,
    );
    return () => clearTimeout(timer);
  }, [incoming, outgoing, slap, still]);

  const tucked = hidden && outgoing;
  useEffect(() => {
    if (tucked || !canvas.current) return;
    const paint = accordArt(canvas.current);
    const fallback = accepted ? { ...openHands, curl: 1, result: 1 } : openHands;
    const drawStatic = () => paint(fallback, false, 0, 0, incoming);
    drawStatic();
    const observer = new ResizeObserver(drawStatic);
    observer.observe(canvas.current);
    let cancelled = false;
    let raf = 0;
    let instance: Awaited<ReturnType<typeof createAccord>> | undefined;
    const start = performance.now();
    let hit = false;
    async function play() {
      const { createAccord } = await import('./royalAccordRuntime');
      if (cancelled) return;
      const player = await createAccord();
      if (cancelled) return player.dispose();
      instance = player;
      observer.disconnect();
      const first = slap ? 180 : accepted ? 42 : 0;
      const end = slap ? 236 : accepted ? 168 : 42;
      const origin = incoming || outgoing ? performance.now() : start;
      function tick(now: number) {
        if (cancelled) return;
        const frame = Math.min(end, first + Math.max(0, now - origin) * 0.06);
        const idle = frame === 42 && !accepted ? Math.sin((now - origin) * 0.00265) : 0;
        const drag = gesture.current?.progress ?? 0;
        paint(player.sample(frame), slap, idle, drag, incoming);
        if (slap && !hit && frame >= 196) {
          hit = true;
          soundEngine.playFinisherImpact(latest.current.soundEnabled, 'strike');
        }
        if (frame < end || incoming || outgoing) raf = requestAnimationFrame(tick);
      }
      tick(performance.now());
    }
    if (!still) void play().catch(drawStatic);
    return () => {
      cancelled = true;
      observer.disconnect();
      cancelAnimationFrame(raf);
      instance?.dispose();
    };
  }, [incoming, outgoing, accepted, slap, still, tucked]);

  if (tucked) return null;
  const title = incoming
    ? 'Shake on it?'
    : accepted
      ? 'Draw agreed'
      : slap
        ? 'Draw declined'
        : 'Draw offered';
  const content = (
    <div className="accord-stage">
      {incoming && <div className="accord-kicker">{offerer} offers a draw</div>}
      <h2>{title}</h2>
      <canvas
        aria-hidden="true"
        ref={canvas}
        onPointerDown={(event) => {
          if (!incoming || !event.isPrimary || event.button !== 0) return;
          const box = event.currentTarget.getBoundingClientRect();
          if (event.clientX < box.left + box.width / 2) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          gesture.current = { id: event.pointerId, x: event.clientX, progress: 0 };
        }}
        onPointerMove={(event) => {
          const drag = gesture.current;
          if (!drag || drag.id !== event.pointerId) return;
          drag.progress = Math.max(
            0,
            Math.min(1, (drag.x - event.clientX) / (event.currentTarget.clientWidth * 0.23)),
          );
        }}
        onPointerUp={(event) => {
          const drag = gesture.current;
          if (!drag || drag.id !== event.pointerId) return;
          gesture.current = null;
          if (incoming && drag.x - event.clientX >= event.currentTarget.clientWidth * 0.17)
            props.onAnswer(true);
        }}
        onLostPointerCapture={() => {
          gesture.current = null;
        }}
      />
      {incoming && (
        <>
          <p>Slide your glove left to accept</p>
          <div className="accord-actions">
            <button className="soft" onClick={() => props.onAnswer(false)}>
              <X />
              Decline
            </button>
            <button className="primary" onClick={() => props.onAnswer(true)}>
              <Check />
              Shake hands
            </button>
          </div>
        </>
      )}
      {accepted && <p>½ – ½</p>}
    </div>
  );
  return createPortal(
    compact ? (
      <div className={'royal-accord accord-notice ' + phase} role="status">
        {content}
      </div>
    ) : (
      <dialog
        className={'royal-accord ' + phase}
        ref={dialog}
        aria-label={title}
        onClick={() => {
          if (accepted) props.onFinish();
        }}
        onCancel={(event) => {
          event.preventDefault();
          if (incoming) props.onAnswer(false);
          else props.onFinish();
        }}
      >
        {content}
      </dialog>
    ),
    document.body,
  );
}
