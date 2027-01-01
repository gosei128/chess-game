import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, CircleAlert, Crown, Lightbulb, RotateCcw, Trophy, X } from 'lucide-react';
import type { Highlight } from '../../lib/simonReview';
import { Dialog } from '../hud/NavOverlays';
import './SimonReview.css';

const categories = {
  good: { title: 'Good move', plural: 'Good moves', Icon: Trophy, reaction: 'laugh' },
  missed: { title: 'Missed opportunity', plural: 'Missed opportunities', Icon: Lightbulb, reaction: 'thinking' },
  mistake: { title: 'Mistake', plural: 'Mistakes', Icon: CircleAlert, reaction: 'check' },
} as const;

interface Props {
  board: ReactNode;
  moments: Highlight[] | null;
  index: number;
  retry: boolean;
  solved: boolean;
  revealed: boolean;
  attempted?: string;
  reduced: boolean;
  visit: (index: number, retry?: boolean) => void;
  onReplay: () => void;
  onClose: () => void;
  onReveal: () => void;
  onBoardReview?: () => void;
}

export function SimonReview({
  board, moments, index, retry, solved, attempted, revealed, reduced,
  visit, onReplay, onClose, onReveal, onBoardReview,
}: Props) {
  const total = moments?.length ?? 0;
  const moment = moments?.[index];
  const move = moment?.move;
  const finished = total > 0 && index === total;
  const category = moment && categories[moment.kind];
  const practicing = retry && !solved;
  const tone = solved || finished ? 'good' : practicing ? 'missed' : moment?.kind;
  const reaction = reduced ? 'portrait' : tone ? categories[tone].reaction : 'thinking';
  const heading = !moments ? 'Finding highlights…' : !total ? 'Full replay ready'
    : finished ? 'Review complete' : revealed ? 'Simon’s move' : solved ? 'You found it!'
    : practicing ? 'Find a better move' : category?.title;
  const message = !moments ? 'I’m checking your moves for tactics worth a second look.'
    : !total ? 'No standout tactics this time. We can still explore every move together.'
    : finished ? 'That’s the last highlight. Pick a category to revisit a moment, or explore the whole game.'
    : solved ? (revealed ? 'I’d play ' : 'Nice work! You played ') + attempted + ' instead of ' + move?.san + '.'
    : attempted ? attempted + ' wasn’t the move I had in mind. Give it another try!'
    : practicing ? (moment?.kind === 'missed' ? moment.message : 'You played ' + move?.san + ' here. Can you find my alternative?')
    : moment?.message;

  return (
    <Dialog title="Review with King Simon" onClose={onClose} className="simon-review" hideHeader>
      <div className="simon-tour" data-tone={tone} data-board={Boolean(moment)}>
        <div className="simon-top">
          <h2><Crown /> King Simon’s review</h2>
          <button type="button" aria-label="Close review" className="sheet-close" onClick={onClose}><X /></button>
        </div>
        {moment && <div className="simon-board studio-board-frame">{board}</div>}
        {moment && move && (
          <div className="simon-progress">
            <b>{retry && !attempted ? (move.color === 'w' ? 'White to move' : 'Black to move') :
              move.moveNumber + (move.color === 'w' ? '. ' : '… ') + (attempted ?? move.san)}</b>
            <progress aria-label="Highlight progress" value={index + 1} max={total} />
            <span>{index + 1} / {total}</span>
          </div>
        )}
        <div className="simon-feedback" role="status" aria-atomic="true">
          <picture key={index + reaction}>
            <source media="(prefers-reduced-motion: reduce)" srcSet="/king/portrait.webp" />
            <img src={'/king/' + reaction + '.webp'} alt="" />
          </picture>
          <div><h3>{heading}</h3><p>{message}</p></div>
        </div>
        {total > 0 && (
          <div className="simon-categories" aria-label="Jump to a highlight">
            {(['good', 'missed', 'mistake'] as const).map(kind => {
              const { Icon, plural } = categories[kind];
              const found = moments!.filter(m => m.kind === kind);
              const next = found.find(m => m.ply > (moment?.ply ?? 0)) ?? found[0];
              return (
                <button key={kind} data-tone={kind} aria-pressed={kind === moment?.kind}
                  disabled={!next} onClick={() => visit(moments!.indexOf(next))}>
                  <span><Icon />{found.length}</span>{plural}
                </button>
              );
            })}
          </div>
        )}
        <div className="simon-actions">
          {moment ? <>
            <button className="soft" aria-label="Previous highlight" disabled={!index} onClick={() => visit(index - 1)}><ChevronLeft /></button>
            {moment.solution && !solved ? <>
              {!retry ? <button className="simon-primary" onClick={() => visit(index, true)}><RotateCcw /> Fix move</button>
                : attempted ? <button className="simon-primary" onClick={() => visit(index, true)}>Try again</button>
                : <button className="simon-primary" onClick={onReveal}><Lightbulb /> Show move</button>}
              <button className="soft" aria-label="Next highlight" onClick={() => visit(index + 1)}><ChevronRight /></button>
            </> : (
              <button className="simon-primary" onClick={() => visit(index + 1)}>
                {index + 1 === total ? 'Finish review' : 'Next highlight'} <ChevronRight />
              </button>
            )}
          </> : <button className="simon-primary" onClick={onReplay}>Full replay <ChevronRight /></button>}
        </div>
        <div className="simon-links">
          {practicing && attempted && <button onClick={onReveal}>Show move</button>}
          {retry && <button onClick={() => visit(index)}>Original move</button>}
          {moment && <button onClick={onReplay}>Full replay</button>}
          {onBoardReview && !retry && <button onClick={onBoardReview}>Board review</button>}
        </div>
      </div>
    </Dialog>
  );
}
