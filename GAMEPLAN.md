                      # Chess game review and implementation plan

## Implementation status

The release, match, account, reward and restart recovery changes are in place. Browser tests now cover multiplayer recovery and Second Shot is available after single games against King Simon.

| Area | Implemented | Remaining |
| --- | --- | --- |
| Release | Shared build prerequisites, Docker config, generated-file exclusions, missing asset 404s, reload screen and a CI container smoke test | Run the workflow with Docker. Confirm the provenance of legacy records before any migration or cleanup of Git history |
| Matches | Cumulative increments, bounded lag refunds, bare-king timeout draws, single-game forfeits after four plies, reconnect resync, first-to-two scoring and comeback tracking | Test physical Wi-Fi and mobile network handoffs on separate devices |
| Restart recovery | SQLite snapshots, automatic seat recovery, paused clocks, result retries and King Simon move recovery | Exercise a rolling deployment with a single active owner and a mounted volume |
| Accounts | Per-player saves and replays, session checks on account requests, stale cache protection, sync retries and logout errors | Exercise switching between two registered accounts in the browser. Unattributed legacy browser records stay untouched and are excluded from automatic imports |
| Rewards | Server-verified match and puzzle receipts, achievement bonuses, UTC quest eligibility, duplicate protection, rollback and retry | Load-test concurrent King Simon games and tune engine capacity |
| Standings and puzzles | House rivals excluded, full pool counts, alternate mates, rotating daily tactic, first-clear payouts and server-timed Rush answers | Separate house practice list |

### Browser checks and Second Shot

Run `npm run build` followed by `npm run test:browser` from the repository root with Chrome installed. Set `BROWSER_CHANNEL=msedge` to use Edge. The test uses a temporary SQLite database and isolated guest sessions. It covers joining a friend room, keyboard moves, reload, a simulated connection loss, restarting the server on the same database, resignation and one result per player. The solo test scripts Simon's replies to make the missed mate reproducible.

The default client build enables Second Shot. Set `VITE_SECOND_SHOT=off` before building to disable scanning or `VITE_SECOND_SHOT=control` to scan without showing offers. Use the default build for the browser test. Each browser keeps anonymous local counts under `arcade-chess:second-shot:<mode>:<event>`. Compare eligible games per 100 completed singles and rematches within two minutes per eligible game across builds. Opening, attempting, solving before reveal and revealing each count once per game. No counters are uploaded. Games left before analysis completes have no eligibility determination.

### Match recovery

- Run one active server against the same persistent SQLite file on every start. In Docker, mount the whole `/data` directory for `/data/crown-duel.db` and its write-ahead log. Migrations 6 and 7 run automatically. The first upgrade cannot restore rooms created by older versions.
- Each online move and round change is saved before confirmation. Running clocks are checkpointed in a batch about once per second and again at graceful shutdown. A crash can give back time since the last checkpoint. Server downtime and the wait for returning players do not run down either clock.
- Keep the original tab open or reload it with the same account. The tab retains a private seat token. The server stores its hash and verifies the account. Each restored room waits up to two minutes for all occupied seats. Another restart does not extend that deadline. If a player does not return, the unfinished game closes without a forfeit. The usual 45-second rule resumes after both players return.
- Rooms already past their idle limit at startup expire. The limits are 15 minutes for invitations, 30 minutes for active games and 10 minutes for finished rounds. Matchmaking queues, spectator connections, presence and Rush runs stay in memory.
- King Simon keeps the verified move history for the existing one-hour attempt. With the board open, the next request restores the server position and a retried turn can receive the same reply. The browser still owns the local board and timer. A long interruption can fall back to private practice.
- Pending online results are saved separately from the live board. Restarting can finish an earlier round even after a rematch has begun. Each result uses the same game key on retries. Monitor `recoveringRooms`, `recoveredRooms` and `failedRoomSaves` at `/api/health`.

### Restart checks

- The production build, type checks and 145 tests passed. Tests covered account and seat ownership, clock pauses, en passant, threefold repetition, a series between rounds, neutral expiry, failed writes, rematches and a bot game across restarts.
- Two Socket.IO clients automatically rejoined the compiled server after an abrupt stop in a rated match. Four moves survived. A fifth move and a resignation settled once. After another abrupt restart the winner still had one win, 420 Elo and 400 diamonds.
- A local load test against the compiled server with a temporary SQLite file paired 100 players in 50 rooms with 10 spectators. All 100 moves were acknowledged with a 95th percentile of 41.5 ms. This short run used synthetic clients.

### Reward rules

- Quests reset at midnight UTC. The daily tactic rotates through the shared catalog. Repeating today's tactic can complete the quest. Only the first verified clear pays the puzzle reward.
- Server-confirmed games require four plies for rewards. Online rounds use the server board. King Simon uses server moves and requires a terminal board. Takebacks, offline play, local clock results, resignations against the bot and agreed bot draws count as private practice. The first 15 qualifying bot games in a rolling 24-hour window pay base diamonds. Guided openings cannot unlock Regicide.
- One Rush and one King Simon attempt can be active per account. Rush uses three hearts, a server-selected order and a three-minute deadline. Failed verification leaves personal practice scores local.
- SQLite migration 5 preserves earlier self-reported progress in legacy columns. The wallet, prior claims, earned achievements and loadout stay intact. Only verified solves and Rush results enter public puzzle rankings.
- Receipts include achievement bonuses. A transient database failure retries the same online result up to three times. If the database cannot accept a checkpoint, the server withholds confirmation and retries the save. A crash during a storage outage can still lose unconfirmed changes.

### Reward checks

- Type checks, the production build and all 137 tests passed locally. Coverage includes midnight rollover, account-scoped receipts, duplicate claims, a database reopen, forced write failures, a live match retry and bot and Rush verification.
- A compiled-server smoke test started a guest with 300 diamonds. Obsidian Gambit paid 80 and the daily claim paid 90. Retrying both left the refreshed balance at 470. The Hard engine returned a legal opening move.

### First-pass checks

- The production build, type checks and 129 tests passed locally with installed dependencies. The load test paired 50 rooms with 100 players and 10 spectators. All 100 moves were acknowledged, with a 95th percentile of 210 ms on this run.
- The built server served HTML, health and engine WASM, returned 404 for missing assets, and restored a synthetic guest after restart and after a backup restore. This was a local Node smoke test. Docker was unavailable.
- In the browser, guest entry, the empty ladder, Royal Battery Qd8# and saved completion after reload worked. The final change to hide the repeat diamond label was made after the browser check.

## Original review

**Recommendation** · Fix clocks, account isolation and the release build first. Then ship **Second Shot**, a short challenge made from a game the player just finished. Keep standard chess, guest play and one-click rematches.

This is a planning review of the working tree based on `6a995ba`, including uncommitted changes. The original [brief](prd-V1.md) and [product notes](client/PRODUCT.md) predate much of the app. The current game already has guest and registered accounts, friend rooms, matchmaking, rated series, escalating clocks, spectators, a shop, puzzles, lessons and interactive replay. Update the product notes to reflect those decisions before expanding the scope again.

## The twist · Second Shot

You just lost to King Simon. On the result screen he says, **“You had me on move 17. Can you find it?”** Tap **Take another shot**. The board returns to your position before move 17. It hides the arrows, evaluation, move list and reply. Find any checkmate in one. Then compare your original move with the finish you found, or tap **Rematch**. The result you earned stays on your record.

The hook is personal. A loss hands the player something specific they can try again immediately. The existing What-If board already supports exploring arbitrary lines. This adds a goal and a reveal to that board.

### Smallest playable version

1. Start with finished, single games against Simon. Scan the player's pre-move positions for a missed mate in one, latest first. Ignore turns where the player delivered mate. Show one challenge at most. If none qualifies, leave the existing result screen alone.
2. Reconstruct from the original start position and move history. Inspect legal moves with `chess.js` in a worker. Use the position before the move, the player's color, original move including promotion, and move number. Keep this immutable and separate from the live game. Cancel work on rematch or navigation.
3. Reuse [replay controls](client/src/components/arena/ReviewReplayDialog.tsx) and the existing promotion picker. Check the submitted legal move with `isCheckmate()`. A miss offers **Try again** or **Show finish**. Preserve keyboard input, sound and reduced-motion settings. A worker failure must leave Review and Rematch usable.
4. No clock, Elo, currency, streak changes, quest events or second match record. Keep the feature out of active games and between rounds. Later, both friends could solve the same position privately after a completed set and reveal their moves together.

**First test position** · [Royal Battery](client/src/lib/puzzles.ts#L59) has three mates from f6. Qd8#, Qg7# and Qh8# must all win. Test a non-mating check, Black to move, underpromotion, no eligible turn, and rematch during analysis. Assert the original history, result and balances never change.

**Pilot decision** · Start behind a switch. Count eligible games per 100 completed bot singles, offers opened, attempted, solved without reveal, and rematches within two minutes. Compare rematches with eligible games where the offer was hidden. If chances are rare, try a second objective such as saving a threatened queen with a verified line. If many open but few attempt, fix the prompt first. Record aggregate events without player names or move histories.

## What to implement first

The order below is the proposed delivery sequence. **Reproduced** means a local check demonstrated the behavior. **Code review** identifies a path to test before assuming how often it affects players.

### 1. Make the next release reproducible

- **Reproduced in a matching file layout** · [Dockerfile](Dockerfile#L7) copies the workspaces but omits `tsconfig.base.json`. All three extend it. TypeScript reports `TS5083`. Copy it before the build. Exclude tracked `*.tsbuildinfo` from build inputs and stop tracking generated compiler state. Build shared before starting the standalone server or its tests on a clean checkout because [shared](shared/package.json) resolves runtime imports to `dist`.
- **Reproduced** · The [production fallback](server/src/index.ts) returns HTTP 200 and HTML for a missing JavaScript asset. Restrict fallback to document navigation, return 404 for missing chunks and workers, and provide a retry screen for failed lazy imports. Preserve a seated player's reconnect state across a reload.
- **Code review** · Git tracks `server/data/accounts.json` with legacy account fields including `secret`. The current migration skips seeds and does not use that field for authentication. Confirm provenance, remove live data from tracking, keep synthetic migration fixtures and check whether any old values remain in use.

**Done when** a fresh checkout builds and starts in CI, the actual container serves health, HTML and the engine with correct content types, a missing asset returns 404, and the SQLite volume survives a restart. Include a restore drill using a disposable copy.

### 2. Protect match outcomes

- **Reproduced** · With a 3+2 clock, zero elapsed time and `clientLagMs: 0`, playing e4 e5 Nf3 Nc6 leaves both players at **182 seconds** instead of **184**. [Lag compensation](server/src/rooms.ts#L200) caps the entire balance at the initial time before adding the increment. Bound only the lag refund by elapsed time and the existing 150 ms limit. Keep all banked time. Test both colors, repeated fast moves, no lag field, reconnect and flag fall.
- **Code review** · [Disconnect expiry](server/src/rooms.ts#L1033) settles open rated series but closes a rated single without a result. Define a separate single-game policy. Proposed default is an abort before four plies, then a loss for deliberate exit or expiry of the 45-second grace period. A server restart or both players dropping should trigger recovery or a neutral cancellation. Test that only one result reaches history and Elo.
- **Code review** · [Room actions](client/src/hooks/useFriendRoom.ts#L166) ignore most rejection reasons and the queued move's acknowledgement. On timeout or stale position, fetch the current board before enabling another move. Show “Position updated. Choose your move again.” Never replay a move into a new round. Cancel pending joins even if guest setup finishes after cancellation.
- **Product decision** · Draws can extend a series beyond round three. Label it **First to 2 wins** and explain that draws replay with swapped colors. Base deciding-round messaging and comeback awards on the score and actual round history. Test draw, loss, win, win and a drawn deciding game.

### 3. Keep progress with the correct player

- **Reproduced** · An older request completed after cache invalidation and overwrote a newer value in [queryCache](client/src/lib/queryCache.ts#L39). Include viewer identity in private keys. Only the current request may write or clear its pending entry. Invalidate pending work on prefix clears too.
- **Code review** · [Account hydration](client/src/App.tsx#L516) merges prior local progress into the next session. [Sign-out](client/src/App.tsx#L1057) leaves progression and [local replays](client/src/lib/matchArchive.ts) on shared keys. Separate storage by account, reset memory on identity change and migrate guest data only on an explicit upgrade of that guest. Preserve device-wide accessibility preferences.
- **Code review** · A failed progress read still marks hydration complete. The save marker advances before the server acknowledges success. Keep unsaved changes pending, retry after reconnect with backoff, and prevent stale responses from updating the new account. Handle failed logout explicitly.

**Done when** two accounts in one browser cannot inherit each other's unlocks, puzzles, scores, replays or private standings. Test delayed responses, login during a save, offline changes, failed logout and an upgrade that keeps the guest's progress exactly once.

### 4. Make rewards and standings believable

- **Code review** · [Quest claims](server/src/store.ts#L1444) check the date format and duplicate claims without checking the active day or completion. [The client](client/src/App.tsx#L876) celebrates before confirmation. Define a server reset time, return the next reset and claimed IDs, and validate eligible events before crediting. Reconcile duplicate claims and failed requests. Test midnight with the app left open.
- **Code review** · The arena adds move and tactic XP through visual effects, while [online settlement](server/src/store.ts#L1255) pays fixed XP. Bot results, achievement events and Rush scores also rely on client reports. Introduce a single per-player reward receipt keyed by game or attempt. Render the confirmed delta. Keep unverified practice scores private and separate from spendable balances. Use validated puzzle attempts for public scores. Preserve the existing bot payout cap.
- **Reproduced** · A fresh database reported zero registered humans and five leaderboard entries, all seeded. [Standings](client/src/components/pages/CollectionPages.tsx#L278) can label these “Verified Players.” Keep House Rivals in a separate practice section. Exclude them from podiums, rank counts and search results for real players. Show a genuine empty state. Count all eligible players rather than just returned rows.

**Done when** a retry, duplicate tab or reconnect cannot pay twice, the result screen matches the refreshed wallet, and a new database shows an empty competitive ladder.

### 5. Fix puzzles and pilot Second Shot

- **Reproduced by enumerating legal moves** · [Puzzle validation](client/src/components/pages/PuzzlePage.tsx#L465) accepts only the authored move in Royal Battery. Two valid mates enter the wrong-answer path and can cost a Rush heart. Share a goal checker with Second Shot. For longer tactics, validate the required objective and allowed replies separately.
- **Code review** · The Rush interval restarts on score changes and ticks once per callback. Use an absolute deadline so rapid solves and background tabs cannot stretch three minutes. The 12 tactical puzzles repeat in Rush. Separate practice repeats from first-clear rewards, and define a real daily selection since every tactical solve currently advances the daily quest.

## Engineering baseline

Keep the current React, Socket.IO, SQLite and shared chess stack for the pilot. Extract small units as the fixes land.

| Boundary | Responsibility | Failure test |
| --- | --- | --- |
| Shared chess | Goal checks, series state, clock arithmetic and timeout policy | Test a flag fall against a bare king, promotions, repetition, draws and color swaps |
| Server | Validate events, settle matches once and return receipts | Simulate database failure at settlement. Return a recoverable error and reconcile once |
| Client | Separate session, sync, arena and review state. Keep rewards independent of animation | Two browser contexts play through reload, spectator join, rematch and failed worker load |
| Operations | Track move acknowledgement latency, rejected actions, recovery success, failed saves and settlement errors | Drain rooms before deployment. Test restart during a rated game and restore a backup |

Rooms, matchmaking and presence live in process memory. Stay on one active room owner for now. Before running multiple instances, design room routing, shared presence and durable match recovery. SQLite on a mounted volume alone cannot restore a live board.

## Pre-implementation verification record

- All **109 tests** passed locally (12 shared, 65 client, 32 server). The workspace build and type checks passed in an isolated source copy using installed dependencies.
- The local in-memory load script paired 100 players into 50 rooms with 10 spectators. All 100 moves were acknowledged. The 95th percentile was 272 ms. This covered two moves per room on one machine. Repeat with authenticated sessions, longer games, reconnects and simultaneous finishes before sizing production.
- A local production-server smoke check verified the home page, health endpoint, leaderboard and engine WASM. Docker was unavailable. The missing base config was reproduced with TypeScript using the Dockerfile's copy layout. A fresh offline Windows install also stopped at the native SQLite build because Visual Studio C++ tools were unavailable.
- No live deployment, browser playthrough or production account data was used for testing. Browser, restart and failure scenarios above remain acceptance tests for implementation.
