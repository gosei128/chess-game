import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, Handshake, X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { soundEngine } from '../../lib/sfx';
import type { DrawPhase } from '../arena/useDrawOffer';
import type { accord } from './royalAccordRuntime';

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
    <div
      className={cn(
        'relative isolate overflow-hidden rounded-[inherit]',
        compact
          ? 'px-0 pt-[7px] pb-0'
          : 'px-0 py-[clamp(16px,4cqw,24px)] max-h-[450px]:py-[9px]',
      )}
    >
      {incoming && (
        <div className="mx-3 font-sans text-[clamp(13px,3cqw,16px)] leading-[1.3] font-extrabold [overflow-wrap:anywhere] text-cobalt-lip">
          {opponent} offers a draw
        </div>
      )}
      {confirm && (
        <div className="mx-3 font-sans text-[clamp(13px,3cqw,16px)] leading-[1.3] font-extrabold [overflow-wrap:anywhere] text-cobalt-lip">
          Playing against {opponent}
        </div>
      )}
      <h2
        className={cn(
          'mt-1 mb-0 font-display leading-[1.08] font-normal tracking-[0.02em] text-ink',
          compact ? 'text-[21px]' : 'text-[clamp(28px,7cqw,42px)]',
        )}
      >
        {title}
      </h2>
      {failed ? (
        <Handshake className="mx-auto my-6 size-[72px] text-amber" aria-hidden="true" />
      ) : (
        <canvas
          width={1344}
          height={560}
          aria-hidden="true"
          ref={canvas}
          className={cn(
            'block aspect-[1344/560] h-auto w-full',
            incoming && 'cursor-grab touch-none active:cursor-grabbing',
          )}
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
            <p className="m-0 flex items-center justify-center gap-1.5 font-sans text-[clamp(12px,3.2cqw,15px)] leading-[1.3] font-bold text-muted [&_svg]:size-[1.2em] [&_svg]:stroke-[3] [&_svg]:text-cobalt">
              <ArrowLeft aria-hidden="true" /> Drag the orange sleeve left to accept
            </p>
          )}
          <div className="mx-[5cqw] mt-[18px] mb-[5px] flex justify-center gap-[3cqw] max-h-[450px]:mt-2">
            <button
              className="soft min-h-[45px] flex-1 gap-[1.1cqw] px-[1cqw] py-0 font-sans text-[clamp(12px,3.2cqw,15px)] leading-[1.15] font-extrabold active:enabled:translate-y-1 active:enabled:shadow-none [&_svg]:size-[1em]"
              onClick={() => props.onAnswer(false)}
            >
              <X />
              {confirm ? 'Keep playing' : 'Decline'}
            </button>
            <button
              className="primary min-h-[45px] flex-1 gap-[1.1cqw] !border-mint !bg-mint px-[1cqw] py-0 font-sans text-[clamp(12px,3.2cqw,15px)] leading-[1.15] font-extrabold !text-white !shadow-lip-mint active:enabled:translate-y-1 active:enabled:!shadow-none [&_svg]:size-[1em]"
              onClick={() => props.onAnswer(true)}
            >
              <Check />
              {confirm ? 'Offer draw' : 'Shake hands'}
            </button>
          </div>
        </>
      )}
      {accepted && <p className="m-0 text-[27px] font-bold text-mint-lip">½ – ½</p>}
    </div>
  );
  return createPortal(
    compact ? (
      <div
        className={cn(
          'pointer-events-none fixed top-[max(12px,env(safe-area-inset-top))] left-1/2 z-[1500] -translate-x-1/2 rounded-[22px] border-2 border-sand bg-surface p-0 text-center font-display text-ink shadow-lip [container-type:inline-size]',
          outgoing ? 'w-[min(68vw,272px)]' : 'w-[min(78vw,350px)]',
        )}
        role="status"
      >
        {content}
      </div>
    ) : (
      <dialog
        className="!w-[min(94vw,580px)] !rounded-[22px] !border-2 !border-sand !bg-surface !p-0 text-center font-display text-ink !shadow-lip [container-type:inline-size] max-h-[450px]:!w-[min(93vw,96dvh)]"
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
