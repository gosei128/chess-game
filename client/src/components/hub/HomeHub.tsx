import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  FileUp,
  Gamepad2,
  Gift,
  Globe,
  History,
  Link,
  LogIn,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  Swords,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  getPieceAssetPath,
  KING_RATINGS,
  type AccountProfile,
  type BoardThemeId,
  type FriendEntry,
  type GameMode,
  type MatchOptions,
  type MatchSummary,
  type PieceColor,
} from "@arcade-chess/shared";
import type { FriendRoom } from "../../hooks/useFriendRoom";
import { usePresence } from "../../hooks/usePresence";
import type { ArcadeProfile } from "../../lib/arcadeState";
import { PIECE_SETS } from "../../lib/preferences";
import { loadDefeatedBots } from "../../lib/botEngine";
import { KingPerformance, useKingSpeech } from "../arena/KingPerformance";
import { frames, kingVoices, performances } from "../../lib/kingReactions";
import { loadKingSheet } from "../../lib/kingSpeech";
import { soundEngine } from "../../lib/sfx";
import "../../styles/king.css";
import { getOpeningById } from "../../lib/openingLessons";
import { fetchMatchHistory, fetchMatchReplay } from "../../lib/accountClient";
import {
  findArchivedMatch,
  loadArchivedMatches,
  type ArchivedMatch,
} from "../../lib/matchArchive";
import { parsePgnOrFen } from "../../lib/pgn";
import {
  DiamondIcon,
  WinStreakFlameIcon,
} from "../hud/ArcadeIcons";
import { InlineRank } from "../hud/RankBadge";
import {
  QUEST_DEFS,
  SHOP_CATALOG,
  type ProgressionState,
  type QuestId,
} from "../../lib/progression";
import { getElementCenter, type RewardOrigin } from "../../lib/rewardFxBus";
import type { PreferencesProps, Section } from "../hud/TopNavBar";
import type { AuthModalMode } from "../hud/AuthModal";
import type { SocialTab } from "../hud/SocialArenaModal";
import { Dialog } from "../hud/NavOverlays";
import { ImportAnalysisDialog } from "../arena/ImportAnalysisDialog";
import { FriendsHubCard } from "./FriendsHubCard";
import "../../styles/play-lobby.css";

const SocialArenaModal = lazy(() =>
  import("../hud/SocialArenaModal").then((m) => ({
    default: m.SocialArenaModal,
  })),
);
const ReviewReplayDialog = lazy(() =>
  import("../arena/ReviewReplayDialog").then((m) => ({
    default: m.ReviewReplayDialog,
  })),
);

export const defaults: MatchOptions = {
  mode: "bot",
  series: true,
  escalating: false,
  rated: false,
  seconds: 300,
  difficulty: "Medium",
};

interface Props extends PreferencesProps {
  initialCode: string;
  initialQueue?: "normal" | "rated";
  friend: FriendRoom;
  onLaunch: (options: MatchOptions) => void;
  profile: ArcadeProfile;
  account: AccountProfile | null;
  progression: ProgressionState;
  equippedOpeningId?: string | null;
  onEquipOpening?: (id: string | null) => void;
  onOpenTrapPicker?: () => void;
  onClaimQuest: (id: QuestId, origin?: RewardOrigin) => void;
  onOpenSection: (section: Section) => void;
  onOpenAuth: (mode: AuthModalMode) => void;
  onViewPlayer?: (idOrUsername: string) => void;
  friendsRefresh?: number;
  onFriendsChanged?: () => void;
  trapMastery?: Record<string, number>;
  onChallengeFriend?: (
    target: FriendEntry,
    options?: Partial<MatchOptions>,
  ) => void;
  onCancelOutgoingInvite?: () => void;
  outgoingInviteMessage?: string;
  incomingChallengeCount?: number;
}

interface SpeedPreset {
  seconds: MatchOptions["seconds"];
  increment: NonNullable<MatchOptions["increment"]>;
  label: string;
  onlineOnly?: boolean;
  offlineOnly?: boolean;
}

const SPEED_PRESETS: ReadonlyArray<SpeedPreset> = [
  { seconds: 600, increment: 0, label: "10mins" },
  { seconds: 600, increment: 5, label: "10|5" },
  { seconds: 300, increment: 0, label: "5min" },
  { seconds: 300, increment: 3, label: "5|3" },
  { seconds: 180, increment: 0, label: "3mins" },
  { seconds: 180, increment: 2, label: "3|2" },
  { seconds: 60, increment: 0, label: "1mins" },
  { seconds: 0, increment: 0, label: "Untimed", offlineOnly: true },
];

function getSpeedCategory(
  seconds: MatchOptions["seconds"],
): "Untimed" | "Bullet" | "Blitz" | "Rapid" {
  if (seconds === 0) return "Untimed";
  if (seconds === 60) return "Bullet";
  if (seconds <= 300) return "Blitz";
  return "Rapid";
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

const MATCH_MODES: ReadonlyArray<{
  id: "single" | "bo3" | "escalating";
  label: string;
  sub: string;
  series: boolean;
  escalating: boolean;
}> = [
  { id: "single", label: "Single", sub: "1 Game", series: false, escalating: false },
  { id: "bo3", label: "First to 2 wins", sub: "Swap on draws", series: true, escalating: false },
  { id: "escalating", label: "Escalating", sub: "5→3→1m", series: true, escalating: true },
];

const DIFFICULTIES: ReadonlyArray<{
  value: MatchOptions["difficulty"];
  label: string;
}> = [
  { value: "Easy", label: "Easy" },
  { value: "Medium", label: "Med" },
  { value: "Hard", label: "Hard" },
  { value: "Master", label: "Master" },
  { value: "Grandmaster", label: "GM" },
];

// Portrait windows in the original 1152 × 864 illustration. Clip the paper
// around each silhouette so the card color shows through without tinting eyes.
const PORTRAITS = {
  hood: {
    viewBox: "78 8 494 584",
    outline: `M146 608 Q157 584 168 582 L176 566
      C151 522 172 489 205 436 Q216 420 233 411
      C194 395 152 361 160 320 C164 295 179 269 188 240
      C154 233 141 207 173 185 C230 152 269 110 321 110
      C368 110 414 141 447 174 C477 205 476 243 491 295
      C506 348 516 386 431 418 L430 425
      C460 462 499 518 496 550 Q495 587 461 605 Z`,
  },
  detective: {
    viewBox: "578 -30 480 567",
    outline: `M665 552 C598 525 677 429 715 399
      Q671 337 675 333 Q678 326 700 314 L696 295
      C588 305 601 277 685 239 C687 187 693 125 707 113
      C725 96 759 114 790 102 C825 80 848 60 871 86
      Q889 106 918 179 C1016 168 1023 196 929 234
      L932 262 Q962 263 963 273 Q961 303 935 372
      C974 395 1019 480 1017 510 Q1017 528 1002 554 Z`,
  },
};

function ChallengerPortrait({
  character,
}: {
  character: keyof typeof PORTRAITS;
}) {
  const clipId = useId();
  const { viewBox, outline } = PORTRAITS[character];
  return (
    <svg
      className="pennant-art challenger-portrait"
      viewBox={viewBox}
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={outline} />
        </clipPath>
      </defs>
      <image
        href="/assets/lobby-challengers.png"
        width="1152"
        height="864"
        clipPath={`url(#${clipId})`}
      />
    </svg>
  );
}

interface HubMatchRow {
  id: string;
  outcome: "win" | "loss" | "draw";
  opponent: string;
  subtitle: string;
  badge: string;
  badgeTone: "up" | "down" | "neutral";
  finishedAt: number;
  savedReplay: ArchivedMatch | null;
  serverMatchId?: string;
  isWhite?: boolean;
  canReview: boolean;
}

export function HomeHub({
  initialCode,
  initialQueue,
  friend,
  onLaunch,
  profile,
  account,
  progression,
  equippedOpeningId = null,
  onEquipOpening,
  onOpenTrapPicker,
  onClaimQuest,
  onOpenSection,
  onOpenAuth,
  onViewPlayer,
  friendsRefresh: externalFriendsRefresh = 0,
  onFriendsChanged,
  trapMastery = {},
  onChallengeFriend,
  onCancelOutgoingInvite,
  outgoingInviteMessage = "",
  incomingChallengeCount = 0,
  preferences,
  onUpdatePreferences,
}: Props) {
  const [options, setOptions] = useState<MatchOptions>(() =>
    initialCode || initialQueue
      ? { ...defaults, mode: "friend", rated: initialQueue === "rated" }
      : defaults,
  );
  const [quickMatchTab, setQuickMatchTab] = useState(Boolean(initialQueue));
  const [sideChoice, setSideChoice] = useState<"w" | "random" | "b">("w");
  const [queueElapsed, setQueueElapsed] = useState(0);
  const [code, setCode] = useState(initialCode);
  const [copied, setCopied] = useState("");
  const [streakOpen, setStreakOpen] = useState(false);
  const streak = Math.max(profile.winStreak, profile.botWinStreak);
  const [importOpen, setImportOpen] = useState(false);
  const [socialModal, setSocialModal] = useState<SocialTab | null>(null);
  const [localFriendsRefresh, setLocalFriendsRefresh] = useState(0);
  const combinedFriendsRefresh = externalFriendsRefresh + localFriendsRefresh;
  const [questPage, setQuestPage] = useState(0);

  // Live Match History state (server matches + local replay archive)
  const [serverMatches, setServerMatches] = useState<MatchSummary[]>([]);
  const [archivedMatches, setArchivedMatches] = useState<ArchivedMatch[]>(() =>
    loadArchivedMatches(account?.id ?? null),
  );
  const [reviewMatch, setReviewMatch] = useState<ArchivedMatch | null>(null);
  const [loadingReplayId, setLoadingReplayId] = useState<string | null>(null);

  const defeatedBots = useMemo(
    () => new Set(loadDefeatedBots(account?.id ?? null)),
    [account?.id, progression.totalWins],
  );

  const refreshHubHistory = useCallback(async () => {
    setArchivedMatches(loadArchivedMatches(account?.id ?? null));
    if (!account) {
      setServerMatches([]);
      return;
    }
    const rows = await fetchMatchHistory();
    setServerMatches(rows);
  }, [account]);

  useEffect(() => {
    void refreshHubHistory();
  }, [refreshHubHistory, account?.updatedAt, progression.totalWins]);

  const recentDuels = useMemo<HubMatchRow[]>(() => {
    const usedLocalIds = new Set<string>();
    const rows: HubMatchRow[] = [];

    for (const m of serverMatches) {
      const isWhite = Boolean(account && m.whiteId === account.id);
      const opp = isWhite ? m.blackName : m.whiteName;
      const won =
        (isWhite && m.winner === "w") || (!isWhite && m.winner === "b");
      const draw = m.winner === "draw";
      const before = isWhite ? m.whiteEloBefore : m.blackEloBefore;
      const after = isWhite ? m.whiteEloAfter : m.blackEloAfter;
      const delta =
        m.rated && before !== null && after !== null ? after - before : null;
      const moveCount = Math.ceil(m.plyCount / 2);
      const saved = findArchivedMatch({
        whiteName: m.whiteName,
        blackName: m.blackName,
        plyCount: m.plyCount,
        finishedAt: m.finishedAt,
      }, account?.id ?? null);
      if (saved) usedLocalIds.add(saved.id);

      rows.push({
        id: `srv-${m.id}`,
        outcome: draw ? "draw" : won ? "win" : "loss",
        opponent: opp,
        subtitle: `${m.pool.toUpperCase()} · ${moveCount}m · ${formatRelativeTime(m.finishedAt)}`,
        badge:
          delta !== null
            ? `${delta > 0 ? `+${delta}` : delta}`
            : m.ratedSeriesRound != null
              ? `R${m.ratedSeriesRound}`
              : "Normal",
        badgeTone: delta !== null ? (delta >= 0 ? "up" : "down") : "neutral",
        finishedAt: m.finishedAt,
        savedReplay: saved,
        serverMatchId: m.id,
        isWhite,
        canReview: Boolean(saved || m.plyCount > 0),
      });
    }

    for (const g of archivedMatches) {
      if (usedLocalIds.has(g.id)) continue;
      const won = g.result.winner === g.playerColor;
      const draw = g.result.winner === "draw";
      const opp = g.playerColor === "w" ? g.blackName : g.whiteName;
      const moveCount = Math.ceil(g.moves.length / 2);
      const modeTag =
        g.mode === "bot"
          ? "Vs King Simon"
          : g.mode === "solo"
            ? "Couch 2P"
            : "PvP";

      rows.push({
        id: `loc-${g.id}`,
        outcome: draw ? "draw" : won ? "win" : "loss",
        opponent: opp,
        subtitle: `${g.opening ?? modeTag} · ${moveCount}m · ${formatRelativeTime(g.finishedAt)}`,
        badge: modeTag,
        badgeTone: won ? "up" : "neutral",
        finishedAt: g.finishedAt,
        savedReplay: g,
        canReview: g.moves.length > 0,
      });
    }

    return rows.sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 3);
  }, [serverMatches, archivedMatches, account]);

  function handleOpenReplay(row: HubMatchRow) {
    if (row.savedReplay) {
      setReviewMatch(row.savedReplay);
      return;
    }
    if (!row.serverMatchId) return;
    setLoadingReplayId(row.id);
    void fetchMatchReplay(row.serverMatchId).then((replay) => {
      setLoadingReplayId(null);
      if (!replay) return;
      const parsed = parsePgnOrFen(replay.pgn);
      if (!parsed.ok) return;
      setReviewMatch({
        id: replay.id,
        whiteName: replay.whiteName,
        blackName: replay.blackName,
        playerColor: row.isWhite ? "w" : "b",
        mode: "friend",
        rated: replay.rated,
        opening: parsed.data.opening,
        eco: parsed.data.eco,
        result: {
          winner: replay.winner,
          reason: replay.reason as ArchivedMatch["result"]["reason"],
        },
        moves: parsed.data.moves,
        finishedAt: replay.finishedAt,
      });
    });
  }

  const QUESTS_PER_HUB_PAGE = 2;
  const orderedQuests = useMemo(() => {
    const rank = (id: QuestId, target: number) => {
      const done = (progression.questProgress[id] ?? 0) >= target;
      const claimed = progression.claimedQuests.includes(id);
      if (done && !claimed) return 0;
      if (!claimed) return 1;
      return 2;
    };
    return [...QUEST_DEFS].sort(
      (a, b) => rank(a.id, a.target) - rank(b.id, b.target),
    );
  }, [progression.questProgress, progression.claimedQuests]);
  const questTotalPages = Math.max(
    1,
    Math.ceil(orderedQuests.length / QUESTS_PER_HUB_PAGE),
  );
  const safeQuestPage = Math.min(questPage, questTotalPages - 1);
  const visibleHubQuests = orderedQuests.slice(
    safeQuestPage * QUESTS_PER_HUB_PAGE,
    safeQuestPage * QUESTS_PER_HUB_PAGE + QUESTS_PER_HUB_PAGE,
  );

  const room = friend.room;
  const queued = Boolean(friend.queueStatus?.queued);
  const { presence, refreshPresence } = usePresence(
    !room && !queued,
    account?.id,
  );
  const rated = room?.rated ?? friend.queueStatus?.rated ?? options.rated;
  const matchType = rated ? "Rated" : "Normal";
  const name = preferences.nickname.trim() || "Sam";
  const currentSet =
    PIECE_SETS.find((s) => s.id === preferences.pieceSet) ?? PIECE_SETS[0];

  function handleSpectateRoom(roomCode: string) {
    setSocialModal(null);
    void friend.enter(
      name,
      { ...options, mode: "friend", rated: false },
      roomCode,
    );
  }

  function handleChallengeFriend(target: FriendEntry) {
    setSocialModal(null);
    setQuickMatchTab(false);
    const resolvedColor: PieceColor =
      sideChoice === "random" ? (Math.random() < 0.5 ? "w" : "b") : sideChoice;
    const nextOpts: MatchOptions = {
      ...options,
      mode: "friend",
      seconds: options.seconds || 300,
      playerColor: resolvedColor,
    };
    setOptions(nextOpts);
    onChallengeFriend?.(target, nextOpts);
  }

  const pendingSocialAlerts =
    (presence?.pendingFriendRequests ?? 0) + incomingChallengeCount;
  const presenceTooltip = presence
    ? `${presence.online} larpers online · ${presence.playing} playing · ${presence.queued} in queue — Click for Live Matches & Friends`
    : "Live Arena & Friends";

  useEffect(() => {
    if (!queued) {
      setQueueElapsed(0);
      return;
    }
    const start = friend.queueStatus?.startedAt ?? Date.now();
    const tick = () =>
      setQueueElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [queued, friend.queueStatus?.startedAt]);

  function selectMode(mode: GameMode | "quick") {
    if (room || queued) friend.leave();
    setCopied("");
    if (mode === "quick") {
      setQuickMatchTab(true);
      setOptions((prev) => ({
        ...prev,
        mode: "friend",
        seconds: prev.seconds || 300,
      }));
      return;
    }
    setQuickMatchTab(false);
    setOptions((prev) => ({
      ...prev,
      mode,
      seconds: mode === "solo" ? 0 : prev.seconds || 300,
    }));
  }

  function cyclePieceSet() {
    const idx = PIECE_SETS.findIndex((s) => s.id === preferences.pieceSet);
    const next = PIECE_SETS[(idx + 1) % PIECE_SETS.length];
    onUpdatePreferences({ pieceSet: next.id });
  }

  const ownedBoardThemes = SHOP_CATALOG.filter(
    (item) =>
      item.category === "boards" && progression.ownedIds.includes(item.id),
  );
  const currentBoardTheme =
    ownedBoardThemes.find(
      (t) => t.value === (preferences.boardTheme ?? "ivory"),
    ) ?? ownedBoardThemes[0];

  function cycleBoardTheme() {
    if (ownedBoardThemes.length < 2) {
      onOpenSection("Shop");
      return;
    }
    const idx = ownedBoardThemes.findIndex(
      (t) => t.value === (preferences.boardTheme ?? "ivory"),
    );
    const next = ownedBoardThemes[(idx + 1) % ownedBoardThemes.length];
    onUpdatePreferences({ boardTheme: next.value as BoardThemeId });
  }

  function cycleSideChoice() {
    setSideChoice((prev) =>
      prev === "w" ? "random" : prev === "random" ? "b" : "w",
    );
  }

  function selectMatchMode(modeId: "single" | "bo3" | "escalating") {
    if (modeId === "single") {
      setOptions({ ...options, series: false, escalating: false });
    } else if (modeId === "bo3") {
      setOptions({ ...options, series: true, escalating: false });
    } else {
      setOptions({
        ...options,
        series: true,
        escalating: true,
        seconds: 300,
        increment: 0,
      });
    }
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      window.prompt("Copy this invitation", value);
    }
  }

  function handlePrimaryPlay() {
    if (quickMatchTab) {
      void friend.joinQueue(name, { ...options, mode: "friend" });
      return;
    }
    const resolvedColor: PieceColor =
      sideChoice === "random" ? (Math.random() < 0.5 ? "w" : "b") : sideChoice;
    if (options.mode === "friend") {
      void friend.enter(name, { ...options, playerColor: resolvedColor }, null);
    } else if (options.mode === "bot") {
      onLaunch({ ...options, playerColor: resolvedColor });
    } else {
      onLaunch(options);
    }
  }

  function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6 || friend.connecting) return;
    void friend.enter(name, { ...options, mode: "friend", rated: false }, code);
  }

  const activeRival: "bot" | "friend" | "quick" | "solo" = quickMatchTab
    ? "quick"
    : options.mode;

  const speedCategory =
    options.series && options.escalating
      ? "Escalating"
      : getSpeedCategory(options.seconds);
  const timeSummary =
    options.series && options.escalating
      ? "5→3→1m"
      : options.seconds === 0
        ? "Untimed"
        : options.increment
          ? `${options.seconds / 60}|${options.increment}`
          : `${options.seconds / 60}m`;
  const timeBadgeSummary =
    options.series && options.escalating
      ? "5m→3m→1m"
      : options.seconds === 0
        ? "Untimed"
        : `${timeSummary} ${speedCategory}`;
  const formatSummary = !options.series
    ? "Single"
    : options.escalating
      ? "5→3→1m"
      : "First to 2 wins";
  const kingRating = KING_RATINGS[options.difficulty];
  const previewIndex = useRef(0);
  const speech = useKingSpeech();
  const previewEnabled =
    activeRival === "bot" &&
    preferences.soundEnabled &&
    preferences.volume !== 0;
  const reducedMotion =
    preferences.reducedFx ||
    (typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const kingSpeakingOnCard = Boolean(speech && previewEnabled && !reducedMotion);
  const [kingIdleBeat, setKingIdleBeat] = useState<number | null>(null);
  const kingIdleCountRef = useRef(0);

  useEffect(() => {
    if (reducedMotion || kingSpeakingOnCard) {
      setKingIdleBeat(null);
      return;
    }
    if (kingIdleBeat !== null) {
      const done = window.setTimeout(
        () => setKingIdleBeat(null),
        Math.ceil((frames.idle * 1000) / 60),
      );
      return () => window.clearTimeout(done);
    }
    const delay = kingIdleCountRef.current === 0 ? 450 : 2600;
    const next = window.setTimeout(() => {
      kingIdleCountRef.current += 1;
      setKingIdleBeat(kingIdleCountRef.current);
    }, delay);
    return () => window.clearTimeout(next);
  }, [kingIdleBeat, kingSpeakingOnCard, reducedMotion]);

  useEffect(() => {
    if (!previewEnabled) return;
    void loadKingSheet(kingVoices[previewIndex.current % kingVoices.length]);
    return () => soundEngine.stopKing();
  }, [previewEnabled]);
  const showSideChoice = activeRival === "bot" || activeRival === "friend";
  const visibleSpeeds = SPEED_PRESETS.filter(
    (p) => !(quickMatchTab && p.offlineOnly),
  );

  const ctaConfig = useMemo(() => {
    if (activeRival === "quick") {
      return {
        tone: "crimson" as const,
        xp: "+40 XP",
        label: friend.connecting
          ? "Joining Queue…"
          : `Find ${rated ? "Rated" : "Online"} Match · ${timeSummary}`,
      };
    }
    if (activeRival === "friend") {
      return {
        tone: "emerald" as const,
        xp: "+30 XP",
        label: friend.connecting
          ? "Creating Room…"
          : `Play a Friend · ${options.series ? formatSummary : timeSummary}`,
      };
    }
    if (activeRival === "bot") {
      return {
        tone: "gold" as const,
        xp: "+25 XP",
        label: `Challenge King Simon · ${timeSummary}`,
      };
    }
    return {
      tone: "blue" as const,
      xp: "+15 XP",
      label: `Start Couch 2P · ${timeSummary}`,
    };
  }, [
    activeRival,
    friend.connecting,
    rated,
    timeSummary,
    options.series,
    formatSummary,
  ]);

  const tauntBanner = useMemo(() => {
    if (activeRival === "bot") {
      const beaten = defeatedBots.has(options.difficulty);
      return {
        speaker: `King Simon (${kingRating} Elo):`,
        quote: beaten
          ? `You took one crown, ${name}—dare to play a ${formatSummary.toLowerCase()} rematch?`
          : `Beat my ${options.difficulty} defense to claim crown ${Math.min(DIFFICULTIES.length, defeatedBots.size + 1)} of ${DIFFICULTIES.length}!`,
        tag: `${defeatedBots.size}/${DIFFICULTIES.length} WON`,
      };
    }
    if (activeRival === "friend") {
      return {
        speaker: "Friend:",
        quote: `Spin up a ${formatSummary} invite link—or paste your friend’s 6-char room code!`,
        tag: `${matchType.toUpperCase()} · ${options.series ? "FIRST TO 2" : "1V1"}`,
      };
    }
    if (activeRival === "quick") {
      const qCount = presence?.queued ?? 0;
      return {
        speaker: "Detective:",
        quote:
          qCount > 0
            ? `${qCount} duelist${qCount === 1 ? "" : "s"} waiting in matchmaking—win the duel to climb!`
            : `Queue into live ${timeBadgeSummary} matchmaking and battle for Season Elo.`,
        tag: rated ? "RATED PVP" : "CASUAL PVP",
      };
    }
    return {
      speaker: "Couch 2P:",
      quote: preferences.autoFlipSolo
        ? "Pass & Play on one device—board flips automatically after each turn."
        : "Pass & Play on one device—shared tabletop view for two players.",
      tag: "SAME DEVICE",
    };
  }, [
    activeRival,
    defeatedBots,
    options.difficulty,
    options.series,
    kingRating,
    name,
    formatSummary,
    matchType,
    presence?.queued,
    timeBadgeSummary,
    rated,
    preferences.autoFlipSolo,
  ]);

  const equippedTrap = getOpeningById(equippedOpeningId);
  const isRatedSetup =
    (activeRival === "friend" || activeRival === "quick") &&
    Boolean(options.rated);

  return (
    <main className="dash-page">
      <div className="dash-shell">
        {/* Compact Dashboard Header */}
        <header className="dash-header">
          <div className="dash-heading">
            <h1>Welcome, {name}</h1>
            <p className="dash-rank-line">
              <InlineRank rating={account?.rating ?? profile.rating} />
              {account
                ? ` · ${account.rating}${account.provisional ? "?" : ""} Elo`
                : ""}
              {account?.kind === "guest" ? " (Guest)" : ""}
            </p>
          </div>
          <div className="dash-balances" aria-label="Player balances">
            <button
              type="button"
              className="presence-text-link"
              onClick={() =>
                setSocialModal(pendingSocialAlerts > 0 ? "friends" : "live")
              }
              title={presenceTooltip}
              aria-label={presenceTooltip}
            >
              <span>
                {presence ? `${presence.online} online` : "Live arena"}
              </span>
              {pendingSocialAlerts > 0 && (
                <em className="presence-alert-badge">{pendingSocialAlerts}</em>
              )}
            </button>
            <button
              type="button"
              className={
                "hud-pill account-pill" +
                (account?.kind === "registered" ? " signed" : "")
              }
              onClick={() => {
                if (account?.kind === "registered") {
                  onOpenSection("Profile");
                } else {
                  onOpenAuth(account?.kind === "guest" ? "register" : "login");
                }
              }}
              title={
                account?.kind === "registered"
                  ? `Signed in as @${account.username} · Open Profile & Match History`
                  : "Sign in or save your Guest Elo & cosmetics"
              }
            >
              {account?.kind === "registered" ? (
                <>
                  <ShieldCheck />
                  <span>
                    @{account.username} · {account.rating}
                  </span>
                </>
              ) : (
                <>
                  <LogIn />
                  <span>
                    {account?.kind === "guest" ? "Save Elo" : "Sign In"}
                  </span>
                </>
              )}
            </button>
            <button
              type="button"
              className="hud-pill streak"
              onClick={() => setStreakOpen(true)}
              title="Win streaks"
              aria-label={`Win streaks, ${streak} wins`}
            >
              <WinStreakFlameIcon value={streak} />
              <span>{streak}</span>
            </button>
            <button
              type="button"
              className="hud-pill diamonds"
              data-reward-target="diamonds"
              onClick={() => onOpenSection("Shop")}
              title="Diamonds"
              aria-label={`${profile.diamonds} diamonds, open shop`}
            >
              <DiamondIcon value={profile.diamonds} />
              <span>{profile.diamonds.toLocaleString()}</span>
            </button>
            <button
              type="button"
              className="hud-pill dash-sound"
              onClick={() =>
                onUpdatePreferences({ soundEnabled: !preferences.soundEnabled })
              }
              aria-label={
                preferences.soundEnabled ? "Mute sound" : "Enable sound"
              }
              title={preferences.soundEnabled ? "Mute sound" : "Enable sound"}
            >
              {preferences.soundEnabled ? <Volume2 /> : <VolumeX />}
            </button>
          </div>
        </header>

        {/* PENNANT STAGE SPLIT: Left Challenger Pennant Deck + Right Match History & Quests Rail */}
        <section className="pennant-stage-split">
          {/* LEFT: Play Chess Challenger Pennant Stage (Zero "Your Board") */}
          <div className="dash-card duel-stage-card">
            <div className="dash-card-head">
              <h2>
                <Swords />
                Play Chess
              </h2>
              <div className="duel-head-pills">
                {activeRival === "friend" && !queued && !room && (
                  <button
                    type="button"
                    className="duel-head-pill"
                    onClick={() => setSocialModal("friends")}
                    title="Challenge an online friend directly"
                  >
                    <UserPlus />
                    Friends
                  </button>
                )}
                <button
                  type="button"
                  className={
                    "duel-head-pill" + (activeRival === "solo" ? " active" : "")
                  }
                  aria-pressed={activeRival === "solo"}
                  disabled={friend.connecting}
                  onClick={() => selectMode("solo")}
                  title="Pass & Play for two players on this device"
                >
                  <Gamepad2 />
                  Local 2P
                </button>
              </div>
            </div>

            {/* Reactive Rival Speech-Bubble Banner */}

            {/* 3 Stitched Crown Duel Rival Pennants: King · Friend · Anyone */}
            <div
              className="pennant-deck"
              role="tablist"
              aria-label="Choose your challenger"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeRival === "bot"}
                aria-pressed={activeRival === "bot"}
                data-accent="gold"
                className={
                  "pennant-card" + (activeRival === "bot" ? " active" : "")
                }
                disabled={friend.connecting}
                onClick={() => selectMode("bot")}
              >
                <span className="pennant-rod" aria-hidden="true" />
                <span className="pennant-top-badge gold">
                  <Trophy />
                  {defeatedBots.size}/{DIFFICULTIES.length}
                </span>
                <div className="pennant-art-well">
                  {kingSpeakingOnCard && speech ? (
                    <KingPerformance className="pennant-art" speech={speech} />
                  ) : kingIdleBeat !== null ? (
                    <img
                      key={`king-idle-${kingIdleBeat}`}
                      src="/king/idle.webp"
                      alt=""
                      draggable={false}
                      className="pennant-art"
                    />
                  ) : (
                    <img
                      key="king-portrait"
                      src="/king/portrait.webp"
                      alt=""
                      draggable={false}
                      className="pennant-art"
                    />
                  )}
                </div>
                <div className="pennant-plate">
                  <strong>King Simon</strong>
                  <small>
                    {options.difficulty} · {kingRating} Elo
                  </small>
                </div>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeRival === "friend"}
                aria-pressed={activeRival === "friend"}
                data-accent="emerald"
                className={
                  "pennant-card" + (activeRival === "friend" ? " active" : "")
                }
                disabled={friend.connecting}
                onClick={() => selectMode("friend")}
              >
                <span className="pennant-rod" aria-hidden="true" />
                <span className="pennant-top-badge violet">
                  <Users />
                  {options.series ? "First to 2" : "1v1"}
                </span>
                <div className="pennant-art-well">
                  <ChallengerPortrait character="hood" />
                </div>
                <div className="pennant-plate">
                  <strong>Friend</strong>
                  <small>Invite or Code</small>
                </div>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeRival === "quick"}
                aria-pressed={activeRival === "quick"}
                data-accent="crimson"
                className={
                  "pennant-card" + (activeRival === "quick" ? " active" : "")
                }
                disabled={friend.connecting}
                onClick={() => selectMode("quick")}
              >
                <span className="pennant-rod" aria-hidden="true" />
                <span className="pennant-top-badge live">
                  <i className="pennant-live-dot" aria-hidden="true" />
                  {(presence?.queued ?? 0) > 0
                    ? `${presence!.queued} Queued`
                    : `${presence?.online ?? 1} Live`}
                </span>
                <div className="pennant-art-well">
                  <ChallengerPortrait character="detective" />
                </div>
                <div className="pennant-plate">
                  <strong>Anyone</strong>
                  <small>Online Match</small>
                </div>
              </button>
            </div>

            {/* Active Queue / Waiting Room OR Always-Visible 1-Row Morphing Pill Strip */}
            {queued ? (
              <div className="dash-room-wait loadout-wait-box">
                <p className="dash-well-lbl">
                  {matchType} match · {rated ? "Ranked PvP" : "No Elo change"}
                </p>
                <div className="queue-radar" role="status">
                  <Globe className="queue-spin" />
                  <strong>Finding opponent… {queueElapsed}s</strong>
                  <small>
                    {timeBadgeSummary} · {formatSummary} ·{" "}
                    {friend.queueStatus?.waitingCount ?? 1} in queue
                  </small>
                </div>
                <button
                  type="button"
                  className="danger"
                  onClick={() => friend.cancelQueue()}
                >
                  <X />
                  Cancel search
                </button>
              </div>
            ) : room ? (
              <div className="dash-room-wait loadout-wait-box">
                <p className="dash-well-lbl">
                  {matchType} room · You play{" "}
                  {room.options.playerColor === "b" ? "Black" : "White"}
                </p>
                <button
                  type="button"
                  className="room-code"
                  onClick={() => copy(room.code, "Code")}
                  aria-label={"Copy room code " + room.code}
                >
                  {room.code}
                  {copied === "Code" ? <Check /> : <Copy />}
                </button>
                <p role="status" className="dash-room-status">
                  {friend.offline
                    ? "Reconnecting…"
                    : outgoingInviteMessage ||
                      "Waiting for your friend to join…"}
                </p>
                <div className="room-wait-actions">
                  <button
                    type="button"
                    className="primary"
                    onClick={() =>
                      copy(
                        location.origin +
                          location.pathname +
                          "?room=" +
                          room.code,
                        "Link",
                      )
                    }
                  >
                    <Link />
                    {copied === "Link"
                      ? "Invite link copied!"
                      : "Copy invite link"}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      if (onCancelOutgoingInvite) onCancelOutgoingInvite();
                      else friend.leave();
                      setCopied("");
                    }}
                  >
                    <X />
                    Cancel room
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Always-Visible Morphing Pill Strip */}
                <div className="morph-loadout-strip" inert={friend.connecting}>
                  {/* Morphing Left Group: King Difficulty OR Speed Presets */}
                  {activeRival === "bot" && (
                    <div
                      className="morph-pill-group tier-choices"
                      role="group"
                      aria-label="King Simon difficulty"
                    >
                      <span className="morph-lbl">Difficulty</span>
                      {DIFFICULTIES.map((d) => {
                        const elo = KING_RATINGS[d.value];
                        const beaten = defeatedBots.has(d.value);
                        return (
                          <button
                            key={d.value}
                            type="button"
                            className={"morph-pill" + (beaten ? " beaten" : "")}
                            aria-pressed={options.difficulty === d.value}
                            title={`${d.value} · ${elo} Elo${beaten ? " · Defeated" : ""}`}
                            onClick={() =>
                              setOptions({ ...options, difficulty: d.value })
                            }
                          >
                            {beaten && <Check className="beaten-ico" />}
                            <span>{d.label}</span>
                            <small>{elo}</small>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div
                    className="morph-pill-group speed-choices"
                    role="group"
                    aria-label="Time control"
                  >
                    <span className="morph-lbl">Time control</span>
                    {(activeRival === "bot"
                      ? SPEED_PRESETS.filter((p) => p.increment === 0)
                      : visibleSpeeds
                    ).map((t) => {
                      const active =
                        !(options.series && options.escalating) &&
                        options.seconds === t.seconds &&
                        (options.increment ?? 0) === t.increment;
                      return (
                        <button
                          key={`${t.seconds}-${t.increment}`}
                          type="button"
                          className="morph-pill mono"
                          aria-pressed={active}
                          onClick={() =>
                            setOptions({
                              ...options,
                              escalating: false,
                              seconds: t.seconds,
                              increment: t.increment,
                            })
                          }
                        >
                          <span>{t.label}</span>
                          <small>
                            {t.seconds
                              ? getSpeedCategory(t.seconds)
                              : "No clock"}
                          </small>
                        </button>
                      );
                    })}
                  </div>

                  {/* Mode: 3 Explicit Options (Single · First to 2 wins · Escalating) */}
                  <div
                    className="morph-pill-group mode-choices"
                    role="group"
                    aria-label="Match mode"
                  >
                    <span className="morph-lbl">Mode</span>
                    {MATCH_MODES.map((m) => {
                      const active =
                        m.id === "single"
                          ? !options.series
                          : m.id === "bo3"
                            ? Boolean(options.series && !options.escalating)
                            : Boolean(options.series && options.escalating);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          className="morph-pill"
                          aria-pressed={active}
                          onClick={() => selectMatchMode(m.id)}
                        >
                          <span className="mode-pill-title">
                            {m.id !== "single" && <Crown />}
                            {m.label}
                          </span>
                          <small>{m.sub}</small>
                        </button>
                      );
                    })}
                  </div>

                  {/* Bottom Modifiers: Rated/Auto-Flip + Side */}
                  {(activeRival === "friend" ||
                    activeRival === "quick" ||
                    activeRival === "solo" ||
                    showSideChoice) && (
                    <div
                      className="morph-pill-group morph-modifiers"
                      role="group"
                      aria-label="Match rules"
                    >
                      {(activeRival === "friend" || activeRival === "quick") && (
                        <div className="morph-mod-cluster">
                          <span className="morph-inline-lbl">Stakes</span>
                          <button
                            type="button"
                            className="morph-pill"
                            aria-pressed={!options.rated}
                            onClick={() =>
                              setOptions({ ...options, rated: false })
                            }
                            title="Normal match — no Elo change"
                          >
                            <ShieldCheck />
                            Normal
                          </button>
                          <button
                            type="button"
                            className="morph-pill"
                            aria-pressed={Boolean(options.rated)}
                            onClick={() =>
                              setOptions({ ...options, rated: true })
                            }
                            title="Rated match — counts toward your PvP Elo"
                          >
                            <Trophy />
                            Rated
                          </button>
                        </div>
                      )}

                      {activeRival === "solo" && (
                        <button
                          type="button"
                          className="morph-pill"
                          aria-pressed={preferences.autoFlipSolo}
                          onClick={() =>
                            onUpdatePreferences({
                              autoFlipSolo: !preferences.autoFlipSolo,
                            })
                          }
                          title="Flip board automatically after each move"
                        >
                          <RotateCcw />
                          {preferences.autoFlipSolo
                            ? "Auto-Flip On"
                            : "Auto-Flip Off"}
                        </button>
                      )}

                      {showSideChoice && (
                        <div className="morph-mod-cluster">
                          <span className="morph-inline-lbl">Play as</span>
                          <button
                            type="button"
                            className="morph-pill side-cycle-pill"
                            data-side={sideChoice}
                            onClick={cycleSideChoice}
                            title={`Play as ${sideChoice === "w" ? "White" : sideChoice === "b" ? "Black" : "Random"} (click to cycle)`}
                            aria-label={`Play as ${sideChoice === "w" ? "White" : sideChoice === "b" ? "Black" : "Random"}`}
                          >
                            {sideChoice === "random" ? (
                              <span className="side-random-badge">
                                <Shuffle className="side-random-ico" />
                                <span className="side-cycle-label">Random</span>
                              </span>
                            ) : (
                              <>
                                <span className="side-chip-frame">
                                  <img
                                    className="side-chip-piece"
                                    src={getPieceAssetPath(
                                      sideChoice,
                                      "k",
                                      preferences.pieceSet,
                                    )}
                                    alt=""
                                    draggable={false}
                                  />
                                </span>
                                <span className="side-cycle-label">
                                  {sideChoice === "w" ? "White" : "Black"}
                                </span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Full-Width Beveled "+XP" Primary Play CTA */}
                <button
                  type="button"
                  className="xp-play-cta"
                  data-tone={ctaConfig.tone}
                  disabled={friend.connecting}
                  onClick={handlePrimaryPlay}
                >
                  <span className="xp-play-label">{ctaConfig.label}</span>
                  <span className="xp-play-stamp">{ctaConfig.xp}</span>
                </button>
              </>
            )}

            {friend.problem && (
              <p className="error" role="alert">
                {friend.problem}
              </p>
            )}

            {/* Bottom Utility Strip: Opening Trap + Relocated Board Theme & Piece Style Pills */}
            <footer
              className="duel-utility-strip"
              aria-label="Loadout and board appearance"
            >
              <div className="duel-util-left">
                {equippedTrap ? (
                  <div
                    className={
                      "util-trap-pill" + (isRatedSetup ? " muted" : "")
                    }
                  >
                    <img
                      src={getPieceAssetPath(
                        equippedTrap.side,
                        "n",
                        preferences.pieceSet,
                      )}
                      alt=""
                      draggable={false}
                    />
                    <span className="util-trap-text">
                      <strong>{equippedTrap.name}</strong>
                      <small>
                        {isRatedSetup
                          ? "Off in Rated"
                          : showSideChoice && sideChoice !== equippedTrap.side
                            ? `Plays as ${equippedTrap.side === "w" ? "White" : "Black"}`
                            : (trapMastery[equippedTrap.id] ?? 0) > 0
                              ? `Trap Ready · Sprung ${trapMastery[equippedTrap.id]}×`
                              : "Trap Ready"}
                      </small>
                    </span>
                    {!isRatedSetup && showSideChoice && sideChoice !== equippedTrap.side && (
                      <button
                        type="button"
                        className="util-mini-action"
                        onClick={() => setSideChoice(equippedTrap.side)}
                        title={`Switch Play As to ${equippedTrap.side === "w" ? "White" : "Black"} for this trap`}
                      >
                        Match {equippedTrap.side === "w" ? "White" : "Black"}
                      </button>
                    )}
                    {onOpenTrapPicker && (
                      <button
                        type="button"
                        className="util-mini-action"
                        onClick={onOpenTrapPicker}
                      >
                        Swap
                      </button>
                    )}
                    {onEquipOpening && (
                      <button
                        type="button"
                        className="util-mini-action icon"
                        onClick={() => onEquipOpening(null)}
                        aria-label="Unequip trap"
                        title="Unequip trap"
                      >
                        <X />
                      </button>
                    )}
                  </div>
                ) : onOpenTrapPicker ? (
                  <button
                    type="button"
                    className="util-pill"
                    onClick={onOpenTrapPicker}
                  >
                    <span>Equip Opening Trap</span>
                    <ChevronRight />
                  </button>
                ) : null}
              </div>

              <div className="duel-util-right">
                <button
                  type="button"
                  className="util-pill"
                  onClick={cycleBoardTheme}
                  title={
                    ownedBoardThemes.length > 1
                      ? "Cycle unlocked board themes"
                      : "Unlock more board themes in Shop"
                  }
                >
                  <span
                    className="util-board-swatch"
                    style={{
                      background: currentBoardTheme?.swatch?.[1] ?? "#B67D4B",
                    }}
                    aria-hidden="true"
                  />
                  <span>
                    {currentBoardTheme?.value === "ivory"
                      ? "Ivory"
                      : (currentBoardTheme?.name.split(" ")[0] ?? "Ivory")}{" "}
                    Board
                  </span>
                </button>
                <button
                  type="button"
                  className="util-pill"
                  onClick={cyclePieceSet}
                  title="Switch chess piece style"
                >
                  <img
                    src={getPieceAssetPath("w", "n", preferences.pieceSet)}
                    alt=""
                    draggable={false}
                    className="util-piece-ico"
                  />
                  <span>{currentSet.label.split(" ")[0]}</span>
                </button>
              </div>
            </footer>
          </div>

          {/* RIGHT COLUMN: Friends & Player Search + Live Match History + Daily Quests */}
          <aside
            className="pennant-right-rail"
            aria-label="Friends, match history, and daily quests"
          >
            {/* Friends & Live Player Search Card */}
            <FriendsHubCard
              account={account}
              refreshSignal={combinedFriendsRefresh}
              onViewProfile={(idOrUsername) => onViewPlayer?.(idOrUsername)}
              onChallengeFriend={handleChallengeFriend}
              onSpectate={handleSpectateRoom}
              onOpenAuth={onOpenAuth}
              onFriendsChanged={() => {
                setLocalFriendsRefresh((n) => n + 1);
                onFriendsChanged?.();
                void refreshPresence();
              }}
            />

            {/* Live Match History Card with PGN / FEN Link */}
            <div className="dash-card dash-history-card">
              <div className="dash-card-head">
                <h2>
                  <History />
                  Match History
                </h2>
                <div className="duel-head-pills">
                  <button
                    type="button"
                    className="duel-head-pill gold-txt"
                    onClick={() => setImportOpen(true)}
                    title="Paste any PGN or FEN to analyze with Stockfish 19"
                  >
                    <FileUp />
                    PGN / FEN
                  </button>
                  <button
                    type="button"
                    className="duel-head-pill"
                    onClick={() => onOpenSection("Profile")}
                    title="Open full Profile & Match History"
                  >
                    All
                    <ArrowUpRight />
                  </button>
                </div>
              </div>

              {recentDuels.length === 0 ? (
                <div className="hub-history-empty">
                  <Trophy />
                  <div>
                    <strong>No duels recorded yet</strong>
                    <p>
                      Challenge King Simon, a friend, or an online rival—your
                      recent results and 1-click Stockfish reviews appear here.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="hub-history-list">
                  {recentDuels.map((row) => (
                    <div key={row.id} className="hub-history-row">
                      <span className={"hub-wl-badge " + row.outcome}>
                        {row.outcome === "win"
                          ? "W"
                          : row.outcome === "loss"
                            ? "L"
                            : "D"}
                      </span>
                      <div className="hub-history-meta">
                        <strong>vs {row.opponent}</strong>
                        <small>{row.subtitle}</small>
                      </div>
                      <div className="hub-history-right">
                        <span className={"hub-delta-tag " + row.badgeTone}>
                          {row.badge}
                        </span>
                        {row.canReview && (
                          <button
                            type="button"
                            className="hub-review-btn"
                            disabled={loadingReplayId === row.id}
                            onClick={() => handleOpenReplay(row)}
                            title="Open Stockfish 19 Post-Game Review"
                            aria-label={`Review match against ${row.opponent}`}
                          >
                            <BarChart3 />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Daily Quests + Quick 6-Char Room Code Join Card */}
            <div className="dash-card dash-quests-join-card">
              <div className="dash-card-head">
                <div className="dash-quests-title inline-flex items-baseline gap-2">
                  <h2 title="Resets at midnight UTC">Daily Quests</h2>
                  <small>
                    {(() => {
                      const claimable = QUEST_DEFS.filter(
                        (q) =>
                          (progression.questProgress[q.id] ?? 0) >= q.target &&
                          !progression.claimedQuests.includes(q.id),
                      ).length;
                      if (claimable > 0) return `${claimable} Ready`;
                      return `${progression.claimedQuests.length}/${QUEST_DEFS.length}`;
                    })()}
                  </small>
                </div>
                {questTotalPages > 1 && (
                  <div
                    className="dash-quest-pager inline-flex items-center gap-1"
                    role="navigation"
                    aria-label="Daily quests pages"
                  >
                    <button
                      type="button"
                      className="dash-pager-btn !w-7 !h-7 !min-h-7 !p-0 rounded-lg"
                      disabled={safeQuestPage <= 0}
                      onClick={() => setQuestPage((p) => Math.max(0, p - 1))}
                      aria-label="Previous quests"
                    >
                      <ChevronLeft />
                    </button>
                    <span
                      className="dash-pager-label min-w-[32px] text-center font-mono text-xs font-bold"
                      aria-live="polite"
                    >
                      {safeQuestPage + 1}/{questTotalPages}
                    </span>
                    <button
                      type="button"
                      className="dash-pager-btn !w-7 !h-7 !min-h-7 !p-0 rounded-lg"
                      disabled={safeQuestPage >= questTotalPages - 1}
                      onClick={() =>
                        setQuestPage((p) =>
                          Math.min(questTotalPages - 1, p + 1),
                        )
                      }
                      aria-label="Next quests"
                    >
                      <ChevronRight />
                    </button>
                  </div>
                )}
              </div>

              <div className="hub-quest-stack">
                {visibleHubQuests.map((q) => {
                  const current = Math.min(
                    q.target,
                    progression.questProgress[q.id] ?? 0,
                  );
                  const completed = current >= q.target;
                  const claimed = progression.claimedQuests.includes(q.id);
                  const pct = Math.round((current / q.target) * 100);

                  return (
                    <div
                      key={q.id}
                      className={
                        "dash-quest-item" +
                        (claimed ? " claimed" : completed ? " done" : "")
                      }
                    >
                      <div className="dash-quest-info">
                        <div className="dash-quest-top">
                          <h3>{q.title}</h3>
                          <span className="dash-quest-count">
                            {current}/{q.target}
                          </span>
                        </div>
                        <progress
                          value={pct}
                          max={100}
                          aria-label={`${q.title} progress`}
                        />
                        <div className="dash-quest-rewards">
                          {(claimed || completed) && <span>+{q.xp} XP</span>}
                          <span title="Diamonds">
                            <DiamondIcon />+{q.diamonds}
                          </span>
                        </div>
                      </div>

                      {claimed ? (
                        <strong className="claimed" aria-label="Claimed">
                          <Check />
                        </strong>
                      ) : completed ? (
                        <button
                          type="button"
                          className="primary dash-quest-claim"
                          onClick={(e) =>
                            onClaimQuest(
                              q.id,
                              getElementCenter(e.currentTarget),
                            )
                          }
                        >
                          <Gift />
                          Claim
                        </button>
                      ) : (
                        <strong>+{q.xp} XP</strong>
                      )}
                    </div>
                  );
                })}
              </div>

              <form className="hub-join-strip" onSubmit={handleJoinSubmit}>
                <div className="dash-join-row">
                  <input
                    aria-label="Friend room code"
                    autoComplete="off"
                    placeholder="ROOM CODE"
                    maxLength={6}
                    value={code}
                    onChange={(e) =>
                      setCode(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                      )
                    }
                  />
                  <button
                    type="submit"
                    className="soft dash-join-btn"
                    disabled={
                      code.length !== 6 || friend.connecting || queued || !!room
                    }
                  >
                    {friend.connecting ? "Joining…" : "Join"}
                  </button>
                </div>
              </form>
            </div>
          </aside>
        </section>
      </div>

      {streakOpen && (
        <Dialog
          title="Your streaks"
          className="!w-[min(410px,94vw)]"
          onClose={() => setStreakOpen(false)}
        >
          <div className="text-center [&_.reward-icon]:mx-auto [&_.reward-icon]:-mt-2.5 [&_.reward-icon]:mb-[5px] [&_.reward-icon]:block [&_.reward-icon]:size-[116px]">
            <WinStreakFlameIcon celebrate />
            <strong className="font-display text-[28px] leading-[1.15] font-normal text-ink">
              {streak ? streak + (streak === 1 ? " win" : " wins") + " in a row" : "Start a win streak"}
            </strong>
            <p className="mx-auto mt-1.5 mb-0 max-w-[30ch]">
              {streak ? "Keep winning to grow your streak." : "Win a match against the King or another player."}
            </p>
          </div>
          <dl className="mt-0 mb-1 flex divide-x-2 divide-sand rounded-[14px] border-2 border-sand bg-surface-2 py-3 text-center">
            <div className="flex-1">
              <dt className="font-sans text-[11px] leading-[1.3] font-extrabold text-muted uppercase">Players</dt>
              <dd className="mt-1 ml-0 font-display text-[25px] leading-none font-normal text-ink">{profile.winStreak}</dd>
            </div>
            <div className="flex-1">
              <dt className="font-sans text-[11px] leading-[1.3] font-extrabold text-muted uppercase">Vs King</dt>
              <dd className="mt-1 ml-0 font-display text-[25px] leading-none font-normal text-ink">{profile.botWinStreak}</dd>
            </div>
            <div className="flex-1">
              <dt className="font-sans text-[11px] leading-[1.3] font-extrabold text-muted uppercase">Puzzles</dt>
              <dd className="mt-1 ml-0 font-display text-[25px] leading-none font-normal text-ink">{progression.puzzleStreak}</dd>
            </div>
          </dl>
        </Dialog>
      )}
      {friend.ratedInvite && (
        <Dialog title="Join a rated room?" onClose={friend.leave}>
          <p>
            Room {friend.ratedInvite} affects your PvP rank. In best of three,
            Elo changes once when a player wins twice.
          </p>
          <button
            className="primary"
            onClick={() =>
              friend.enter(
                name,
                { ...options, mode: "friend", rated: true },
                friend.ratedInvite,
              )
            }
          >
            <Trophy /> Join Rated
          </button>
          <button className="soft" onClick={friend.leave}>
            Cancel
          </button>
        </Dialog>
      )}

      {importOpen && (
        <ImportAnalysisDialog
          preferences={preferences}
          onClose={() => setImportOpen(false)}
        />
      )}

      {reviewMatch && (
        <Suspense fallback={null}>
          <ReviewReplayDialog
            match={reviewMatch}
            preferences={preferences}
            onClose={() => setReviewMatch(null)}
          />
        </Suspense>
      )}

      {socialModal && (
        <Suspense fallback={null}>
          <SocialArenaModal
            initialTab={socialModal}
            account={account}
            presence={presence}
            onClose={() => setSocialModal(null)}
            onSpectate={handleSpectateRoom}
            onChallengeFriend={handleChallengeFriend}
            onOpenAuth={onOpenAuth}
            onPresenceDirty={() => {
              setLocalFriendsRefresh((n) => n + 1);
              onFriendsChanged?.();
              void refreshPresence();
            }}
          />
        </Suspense>
      )}
    </main>
  );
}
