import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, Handshake, X } from 'lucide-react';
import { soundEngine } from '../../lib/sfx';
import type { DrawPhase } from '../arena/useDrawOffer';
import type { accord } from './royalAccordRuntime';
import './RoyalAccord.css';

interface Props {
  phase: DrawPhase | 'confirm';
  opponent: string;
  reducedFx: boolean;
  soundEnabled: boolean;
  onAnswer: (accept: boolean) => void;
  onFinish: () => void;
}

const titles = {
  confirm: 'Offer a draw?',
  incoming: 'Shake on it?',
  accepted: 'Draw agreed',
  declined: 'Draw declined',
  outgoing: 'Draw offered',
};

// Rive's Agreement timeline is authored at 60 fps. Only the confirmed
// response can proceed beyond fingertip contact into the clasp.
const open = 36;
const contact = 50;
const settled = 144;
const slapStart = 150;
const slapImpact = 171;
const slapEnd = 228;
const idleStart = 240;

export function RoyalAccord(props: Props) {
  const { phase, opponent, reducedFx } = props;
  const incoming = phase === 'incoming';
  const confirm = phase === 'confirm';
  const outgoing = phase === 'outgoing';
  const declined = phase === 'declined';
  const accepted = phase === 'accepted';
  const latest = useRef(props);
  latest.current = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<{ id: number; x: number; progress: number } | null>(null);
  const reach = useRef(0);
  const [hidden, setHidden] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduce, setReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const still = reducedFx || reduce;
  const compact = outgoing || declined;
  const tucked = hidden && outgoing;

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
    if (incoming || confirm) return;
    // The game decides the outcome even if the animation fails to load.
    const timer = window.setTimeout(
      () => {
        if (outgoing) setHidden(true);
        else latest.current.onFinish();
      },
      outgoing ? 1900 : still ? 700 : declined ? 1400 : 2100,
    );
    return () => clearTimeout(timer);
  }, [incoming, confirm, outgoing, declined, still]);

  useEffect(() => {
    const surface = canvas.current;
    if (tucked || !surface || failed) return;
    let cancelled = false;
    let raf = 0;
    let instance: Awaited<ReturnType<typeof accord.create>> | undefined;
    const start = performance.now();
    const first = open + reach.current * (contact - open);

    async function play(surface: HTMLCanvasElement) {
      const { accord } = await import('./royalAccordRuntime');
      if (cancelled) return;
      const player = await accord.create(surface);
      if (cancelled) return player.dispose();
      instance = player;
      const origin = accepted || declined ? start : performance.now();
      const ctx = surface.getContext('2d')!;
      let previous = -1;
      function tick(now: number) {
        if (cancelled) return;
        const elapsed = Math.max(0, now - origin) * 0.06;
        let frame: number;
        if (still) {
          frame = accepted ? settled : declined ? 195 : open;
        } else if (accepted) {
          frame = Math.min(settled, first + elapsed);
        } else if (declined) {
          frame = Math.min(slapEnd, slapStart + elapsed);
          if (previous < slapImpact && frame >= slapImpact && frame < slapImpact + 8) {
            soundEngine.playFinisherImpact(latest.current.soundEnabled, 'strike');
          }
        } else {
          reach.current = gesture.current?.progress ?? Math.max(0, reach.current - 0.1);
          if (reach.current > 0) frame = open + reach.current * (contact - open);
          else frame = elapsed < open ? elapsed : idleStart + ((elapsed - open) % 120);
        }
        if (frame !== previous) {
          ctx.clearRect(0, 0, surface.width, surface.height);
          player.draw(frame / 60);
          previous = frame;
        }
        if (!still && !(accepted && frame === settled) && !(declined && frame === slapEnd))
          raf = requestAnimationFrame(tick);
      }
      tick(performance.now());
    }
    void play(surface).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      instance?.dispose();
    };
  }, [accepted, declined, failed, still, tucked, phase]);

  if (tucked) return null;
  const title = titles[phase];
  const content = (
    <div className="accord-stage">
      {incoming && <div className="accord-kicker">{opponent} offers a draw</div>}
      {confirm && <div className="accord-kicker">Playing against {opponent}</div>}
      <h2>{title}</h2>
      {failed ? <Handshake className="accord-fallback" aria-hidden="true" /> : (
        <canvas
          width={1344}
          height={560}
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
            const distance = (drag.x - event.clientX) / event.currentTarget.clientWidth;
            drag.progress = Math.max(0, Math.min(1, distance / 0.17));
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
      )}
      {(incoming || confirm) && (
        <>
          {incoming && !failed && (
            <p className="accord-hint"><ArrowLeft aria-hidden="true" /> Drag the orange sleeve left to accept</p>
          )}
          <div className="accord-actions">
            <button className="soft" onClick={() => props.onAnswer(false)}>
              <X />
              {confirm ? 'Keep playing' : 'Decline'}
            </button>
            <button className="primary" onClick={() => props.onAnswer(true)}>
              <Check />
              {confirm ? 'Offer draw' : 'Shake hands'}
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
        onPointerDown={() => {
          if (accepted) props.onFinish();
        }}
        onCancel={(event) => {
          event.preventDefault();
          if (incoming || confirm) props.onAnswer(false);
          else props.onFinish();
        }}
      >
        {content}
      </dialog>
    ),
    document.body,
  );
}
