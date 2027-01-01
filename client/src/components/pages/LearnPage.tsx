import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { ArrowRight, Check, Lock, Unlock, Star, Swords, Target, ChevronRight, ChevronLeft, Trophy, Shield, Zap, Sparkles, ArrowLeft, Crown, Pause, Play } from 'lucide-react';
import { ALL_LEARN_LESSONS, LEARN_UNITS, getBoardSquares, getPieceAssetPath, isLightSquare,
  type LearnChest, type LearnLesson, type UserPreferences } from '@arcade-chess/shared';
import {
  loadLearnProgress,
  saveLearnProgress,
  type LearnProgressState,
} from '../../lib/learnProgress';
import { soundEngine } from '../../lib/sfx';
import { DiamondIcon } from '../hud/ArcadeIcons';
import { LearnLessonView } from './LearnLessonView';
import './LearnPage.css';

interface LearnPageProps {
  accountId: string | null;
  onMapReady: () => void;
  onBack: () => void;
  preferences: UserPreferences;
  onGrantReward: (xp: number, diamonds: number) => void;
  onSparWithSimon: () => void;
  onOpenPuzzles: () => void;
}

function StudyBoard({ lesson, preferences }: { lesson: LearnLesson; preferences: UserPreferences }) {
  const drill = lesson.exercises[0];
  const position = drill.kind === 'tactic' ? new Chess(drill.fen) : null;
  return (
    <div className="study-board" role="img" aria-label={drill.title + ' · starting position'}>
      {getBoardSquares(drill.orientation).map(square => {
        const piece = drill.kind === 'stars' ? drill.pieces.find(p => p.square === square) : position?.get(square);
        return (
          <span key={square} className={isLightSquare(square) ? 'light' : ''}>
            {drill.kind === 'stars' && drill.stars.includes(square) && <Star fill="#ffcf38" stroke="#8b4d00" />}
            {piece && <img src={getPieceAssetPath(piece.color, piece.type, preferences.pieceSet)} alt="" />}
          </span>
        );
      })}
    </div>
  );
}

export function LearnPage(props: LearnPageProps) {
  const { onMapReady } = props;
  useEffect(() => {
    let mounted = true;
    const map = new Image();
    map.src = '/learn/journey.svg';
    const ready = () => { if (mounted) onMapReady(); };
    void map.decode().then(ready, ready);
    return () => { mounted = false; };
  }, [onMapReady]);
  return <Academy key={props.accountId} {...props} />;
}

const symbols = {
  crown: Crown, fork: Swords, target: Target, shield: Shield,
  spark: Sparkles, trophy: Trophy, bolt: Zap,
};
const pieces = { castle: 'r', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' } as const;

function LessonMark({ icon }: Pick<LearnLesson, 'icon'>) {
  if (icon in pieces) {
    return <img src={getPieceAssetPath('w', pieces[icon as keyof typeof pieces], 'arcade')} alt="" />;
  }
  const Icon = symbols[icon as keyof typeof symbols];
  return <Icon aria-hidden="true" />;
}

const route = LEARN_UNITS.flatMap(unit => [
  ...unit.lessons.map(lesson => ({ id: lesson.id, unit, lesson })),
  { id: unit.chest.id, unit, lesson: null },
]);

const scenes = [
  { name: 'meadow', story: 'Simon carries his chess knight as a butterfly lands on its nose.' },
  { name: 'forest', story: 'Simon ducks behind his knight. The knight catches an arrow on its shield.' },
  { name: 'peaks', story: 'Simon struggles uphill while his knight rides snugly in their shared scarf.' },
  { name: 'night', story: 'Two queens welcome Simon to their realm and crown his knight.' },
];

// Show the whole landscape when it fits. On smaller screens, follow the lesson.
function routeOffset(track: HTMLElement, marker: HTMLElement) {
  const width = track.scrollWidth / LEARN_UNITS.length;
  return width <= track.clientWidth + 1
    ? Math.floor(marker.offsetLeft / width) * width
    : marker.offsetLeft - track.clientWidth / 2;
}

// Transparent loops rendered from design/academy. Keep the map and its
// controls independent of image loading, playback and reduced-motion changes.
function Landscape({ paused, chapter }: { paused: boolean; chapter: number }) {
  const layer = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState<number[]>([]);
  useEffect(() => {
    const el = layer.current!;
    if (paused) return;
    const observer = new IntersectionObserver(entries => {
      setVisible(current => {
        const next = new Set(current);
        for (const entry of entries) {
          const i = Number((entry.target as HTMLElement).dataset.scene);
          if (entry.intersectionRatio > 0) next.add(i);
          else next.delete(i);
        }
        return [...next];
      });
    }, { threshold: [0, 0.001] });
    const refresh = () => {
      observer.disconnect();
      setVisible([]);
      if (document.hidden) return;
      for (const scene of el.children) observer.observe(scene);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [paused]);

  return (
    <div className="trail-landscape" ref={layer}>
      {scenes.map(({ name, story }, i) => {
        const playing = !paused && visible.includes(i);
        return (
          <div key={name} data-scene={i}>
            {playing && <img className="trail-weather" src={'/learn/' + name + '.webp'} alt=""
              onLoad={event => { event.currentTarget.dataset.loaded = 'true'; }}
              onError={event => { event.currentTarget.hidden = true; }} />}
            <div className="trail-party" data-place={name} data-current={chapter === i + 1} data-playing={playing}>
              <img src={'/learn/simon-' + name + '.webp'} alt={story} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Academy({
  accountId,
  preferences,
  onGrantReward,
  onBack,
  onSparWithSimon,
  onOpenPuzzles,
}: LearnPageProps) {
  const [progress, setProgress] = useState<LearnProgressState>(() => loadLearnProgress(accountId));
  const [selectedStop, setSelectedStop] = useState<string | null>(null);
  const [activeLesson, setActiveLesson] = useState<LearnLesson | null>(null);
  const map = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: number; left: number; moved: boolean } | null>(null);
  const [chestToast, setChestToast] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [motion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)'));
  const [systemReduced, setSystemReduced] = useState(motion.matches);
  useEffect(() => {
    const update = () => setSystemReduced(motion.matches);
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, [motion]);

  useEffect(() => {
    saveLearnProgress(accountId, progress);
  }, [accountId, progress]);

  const completedSet = useMemo(() => new Set(progress.completedLessons), [progress.completedLessons]);
  const claimedChestSet = useMemo(() => new Set(progress.claimedChests), [progress.claimedChests]);

  // Next uncompleted lesson in order
  const nextLesson = useMemo(
    () => ALL_LEARN_LESSONS.find((l) => !completedSet.has(l.id)) ?? ALL_LEARN_LESSONS[ALL_LEARN_LESSONS.length - 1],
    [completedSet],
  );

  const isLessonUnlocked = (lessonId: string): boolean => {
    if (progress.unlockAll || completedSet.has(lessonId)) return true;
    const idx = ALL_LEARN_LESSONS.findIndex((l) => l.id === lessonId);
    if (idx <= 0) return true;
    return completedSet.has(ALL_LEARN_LESSONS[idx - 1].id);
  };

  const handleCompleteLesson = (result: {
    lessonId: string;
    flawless: boolean;
    xpEarned: number;
    diamondsEarned: number;
  }) => {
    setProgress((prev) =>
      prev.completedLessons.includes(result.lessonId)
        ? prev
        : { ...prev, completedLessons: [...prev.completedLessons, result.lessonId] },
    );
    if (result.xpEarned > 0 || result.diamondsEarned > 0) {
      onGrantReward(result.xpEarned, result.diamondsEarned);
    }
  };

  const handleClaimChest = (chest: LearnChest) => {
    if (claimedChestSet.has(chest.id)) return;
    setProgress((prev) => ({
      ...prev,
      claimedChests: [...prev.claimedChests, chest.id],
    }));
    soundEngine.playDiamondReward(preferences.soundEnabled);
    onGrantReward(chest.xpReward, chest.diamondReward);
    setChestToast(`Opened ${chest.title}! +${chest.diamondReward} Diamonds & +${chest.xpReward} XP`);
    window.setTimeout(() => setChestToast(null), 4000);
  };

  const totalCompleted = completedSet.size;
  const totalLessons = ALL_LEARN_LESSONS.length;
  const nextIndex = route.findIndex(item => item.id === nextLesson.id);
  const stop = route.find(item => item.id === selectedStop) ?? route[nextIndex];
  const { lesson, unit } = stop;
  const index = route.indexOf(stop);
  const done = !!lesson && completedSet.has(lesson.id);
  const unlocked = !!lesson && isLessonUnlocked(lesson.id);
  const previous = lesson && ALL_LEARN_LESSONS[ALL_LEARN_LESSONS.indexOf(lesson) - 1];
  const claimed = claimedChestSet.has(unit.chest.id);
  const ready = unit.lessons.every(l => completedSet.has(l.id));
  const reduced = preferences.reducedFx || systemReduced;

  function selectStop(i: number) {
    const target = route[i];
    if (!target) return;
    setSelectedStop(target.id);
    const track = map.current;
    const marker = track?.querySelectorAll<HTMLElement>('.trail-stop')[i];
    if (track && marker) {
      track.scrollTo({ left: routeOffset(track, marker), behavior: reduced ? 'instant' : 'smooth' });
    }
  }

  useLayoutEffect(() => {
    const track = map.current;
    if (!track) return;
    const center = () => {
      const selected = track.querySelector<HTMLElement>('[aria-pressed=true]');
      if (selected) track.scrollLeft = routeOffset(track, selected);
    };
    center();
    const resize = new ResizeObserver(center);
    resize.observe(track);
    // Vertical mouse wheels can traverse the same path as touch and trackpads.
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      event.preventDefault();
      track.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 30 : 1);
    };
    track.addEventListener('wheel', wheel, { passive: false });
    return () => {
      resize.disconnect();
      track.removeEventListener('wheel', wheel);
    };
  }, [activeLesson]);

  // Swiping away from a selected stop should never leave its action on screen.
  function followViewport() {
    const track = map.current;
    if (!track) return;
    const selected = track.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!selected) return;
    const x = selected.offsetLeft - track.scrollLeft;
    if (x >= 56 && x <= track.clientWidth - 56) return;
    const nearest = Math.floor((track.scrollLeft + track.clientWidth / 2) / track.scrollWidth * route.length);
    setSelectedStop(route[nearest].id);
  }

  if (activeLesson) {
    return (
      <LearnLessonView
        lesson={activeLesson}
        alreadyCompleted={completedSet.has(activeLesson.id)}
        preferences={preferences}
        onComplete={handleCompleteLesson}
        onExit={() => {
          setActiveLesson(null);
          if (ready && !claimed) setSelectedStop(unit.chest.id);
          else if (completedSet.has(activeLesson.id)) setSelectedStop(null);
        }}
      />
    );
  }

  return (
    <main className="academy" data-chapter={unit.number}>
      <link rel="stylesheet" href="/learn/travelers.css" precedence="academy" />
      <div className="trail-window" ref={map} role="region" aria-label="Academy roadmap"
        onKeyDown={event => {
          const dest = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: route.length - 1 }[event.key];
          if (dest === undefined || !route[dest]) return;
          event.preventDefault();
          event.currentTarget.querySelectorAll<HTMLButtonElement>('.trail-stop')[dest].focus({ preventScroll: true });
          selectStop(dest);
        }}
        onPointerDown={event => {
          drag.current = event.pointerType === 'mouse' && event.button === 0
            ? { start: event.clientX, left: event.currentTarget.scrollLeft, moved: false } : null;
        }}
        onPointerMove={event => {
          const pan = drag.current;
          if (!pan || !event.buttons) return;
          const dx = event.clientX - pan.start;
          if (!pan.moved && Math.abs(dx) < 6) return;
          pan.moved = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.scrollLeft = pan.left - dx;
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        onScrollEnd={followViewport}>
        <div className="trail-art">
          <Landscape paused={paused || reduced} chapter={unit.number} />
          {route.map(({id, unit: chapter, lesson: item}, i) => {
            const complete = item ? completedSet.has(id) : claimedChestSet.has(id);
            const locked = item ? !isLessonUnlocked(id) : !chapter.lessons.every(l => completedSet.has(l.id));
            const label = item ? item.shortTitle : complete ? 'Claimed' : locked ? 'Chapter chest' : 'Claim chest';
            return (
              <button key={id} className="trail-stop" aria-pressed={index === i} tabIndex={index === i ? 0 : -1}
                aria-label={chapter.title + ', ' + label + (complete ? ', completed' : locked ? ', locked' : '')}
                data-state={complete ? 'complete' : locked ? 'locked' : 'open'}
                onClick={() => selectStop(i)}>
                {nextLesson === item && !complete && <span className="trail-flag">Up next</span>}
                <span className="trail-stone">
                  {item ? <LessonMark icon={item.icon} /> : <img src="/learn/chest.svg" alt="" />}
                  {complete && <i><Check /></i>}
                  {locked && <i><Lock /></i>}
                </span>
                <span className="trail-label">{label}</span>
              </button>
            );
          })}
        </div>
      </div>
      <header>
        <button aria-label="Back to game" onClick={onBack}><ArrowLeft /></button>
        <h1>Simon’s Academy</h1>
        <div className="study-progress">
          <b>{totalCompleted} / {totalLessons} <span>lessons</span></b>
          <progress aria-label="Lessons completed" value={totalCompleted} max={totalLessons} />
        </div>
        {!reduced && (
          <button type="button" aria-label={paused ? 'Play scenery' : 'Pause scenery'}
            title={paused ? 'Play scenery' : 'Pause scenery'} onClick={() => setPaused(!paused)}>
            {paused ? <Play /> : <Pause />}
          </button>
        )}
        <div className="academy-tools">
          <button aria-pressed={progress.unlockAll} onClick={() => setProgress(prev => ({ ...prev, unlockAll: !prev.unlockAll }))}>
            {progress.unlockAll ? <Unlock /> : <Lock />} {progress.unlockAll ? 'All unlocked' : 'Unlock all'}
          </button>
          <button onClick={onSparWithSimon}><Swords /> Spar with Simon</button>
          <button onClick={onOpenPuzzles}><Target /> Puzzles</button>
        </div>
      </header>
      <div className="trail-heading">
        <span>Chapter {unit.number} of {LEARN_UNITS.length}</span>
        <h2>{unit.title}</h2>
      </div>
      <section className="trail-detail" aria-label="Selected stop" aria-live="polite">
        <div className="trail-stepper">
          <button aria-label="Previous stop" disabled={!index} onClick={() => selectStop(index - 1)}><ChevronLeft /></button>
          <span>{index + 1} / {route.length}</span>
          <button aria-label="Next stop" disabled={index === route.length - 1} onClick={() => selectStop(index + 1)}><ChevronRight /></button>
        </div>
          {!lesson ? (
            <>
              <img className="trail-loot" src="/learn/chest.svg" alt="" />
              <div>
                <h2>{unit.chest.title}</h2>
                <p>{claimed ? 'Reward collected' : ready ? 'Chapter complete!' : 'Complete all four lessons to open this chest.'}</p>
                {!claimed && <b>+{unit.chest.xpReward} XP · {unit.chest.diamondReward} diamonds</b>}
              </div>
              {ready && !claimed ?
                <button onClick={() => handleClaimChest(unit.chest)}>Claim chest <Trophy /></button> :
                <button onClick={() => selectStop(nextIndex)}>
                  {totalCompleted === totalLessons ? 'Review final exam' : 'Go to next lesson'} <ArrowRight />
                </button>}
            </>
          ) : (
            <>
              <StudyBoard lesson={lesson} preferences={preferences} />
              <div>
                <h2>{lesson.title}</h2>
                <p>{unlocked ? lesson.subtitle : 'Finish ' + previous?.title + ' to unlock this lesson.'}</p>
                <b>{lesson.exercises.length} drills {!done && <> · +{lesson.xpReward} XP · <DiamondIcon className="size-4" /> {lesson.diamondReward}</>}</b>
              </div>
              {unlocked ?
                <button onClick={() => setActiveLesson(lesson)}>{done ? 'Replay lesson' : 'Start lesson'} <ArrowRight /></button> :
                <button onClick={() => selectStop(nextIndex)}>Go to next lesson <ArrowRight /></button>}
            </>
          )}

      </section>
      <div role="status">{chestToast}</div>
    </main>
  );
}
