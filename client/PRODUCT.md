# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Casual players can enter as guests and play on one device, challenge King Simon, share a room code or join matchmaking. Registered players can keep progress across devices, find friends and appear on public ladders.

## Product Purpose

Make a short chess match easy to start and worth replaying. The board stays readable during captures, tactical callouts and celebrations. Players can review a finish or start another game in one click.

## Positioning

Standard chess with expressive reactions, optional rated play and short series. The first player to win two games wins a series. Draws give neither player a point. Players swap colors for each new round.

## Operating Context

Desktop browsers are the primary target. The centered 8×8 board should fit within the viewport height without scrolling. Preserve click, drag and keyboard controls, audio settings and reduced effects.

## Capabilities and Constraints

- **Play** includes pass-and-play, a local bot, friend rooms, matchmaking, spectators and rematches. Normal and Rated use separate queues.
- **Match integrity** relies on `chess.js` locally and on the room server. A rated single is at stake after four half-moves. A rated series is at stake as soon as both seats fill. A network interruption has a 45-second reconnect window.
- **Study** includes tactical puzzles, Puzzle Rush, opening and mate lessons, PGN and FEN import, and post-game analysis. Keep answers and analysis tools out of live online play.
- **Progress** includes XP, diamonds, cosmetics, achievements and quests. Device accessibility preferences are shared. Local replay history and progress belong to individual players.
- **Infrastructure** uses React, Express, Socket.IO and SQLite. Room state and presence live in one process. A restart can interrupt active matches.

## Brand Commitments

- The game is called **Chess Larpers**.
- Keep all local SVG piece sets legible against board squares.
- **Scope of current redesign:** Both the Play Hub (`HomeHub`) and the Match Arena (`SoloArena`, `ChessBoard`, HUD, move log, game-over modal) while preserving all existing chess functionality and constraints.

## Evidence on Hand

- [Original requirements](../prd-V1.md) and [current implementation plan](../GAMEPLAN.md)
- Client code in `client/src/`, game logic in `shared/src/` and multiplayer services in `server/src/`
- Local piece assets in `client/public/pieces/`
- No fabricated player counts, leaderboards, ratings, or testimonials.

## Product Principles

1. **Pure Chess Under the Hood:** Visual flair and game feel must never obscure legal moves, check status, captures, or board readability.
2. **Zero-Friction Entry:** From landing to first legal move in seconds—no login walls, no clutter, no scrolling on desktop.
3. **Expressive Feedback, Low Pressure:** Celebrate great moves, captures, and social banter while keeping progression always-up and rematch one click away.
4. **Modular Craft:** Separate presentation from chess rules so that settings and animations cannot change match outcomes.

## Accessibility & Inclusion

- Maintain high piece-to-square contrast for both White and Black `cburnett` pieces across all board states (last move, selection, legal hints, capture rings, check).
- Keep check, legal move targets, and active turn unmistakable at a glance.
- Preserve the user-controlled **Reduced FX** toggle for motion sensitivity alongside audio mute controls.
