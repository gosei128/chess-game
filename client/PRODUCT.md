# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Casual gamers and friends jumping into quick, low-pressure chess matches—playing solo pass-and-play, against a local bot, or against a friend via a shareable room code—with zero account creation or rating anxiety.

## Product Purpose

Deliver a 100% pure-rules web chess application wrapped in high-energy, tactile video-game feedback (arcade capture/tactical callouts, Clash Royale–style social emotes, Best-of-3 sets, and lightweight local XP progression). Success means anyone can open a browser, enter a temporary nickname, and immediately feel the thrill of a fast, expressive match while reading the board effortlessly.

## Positioning

Never modifies standard chess rules (`chess.js` is the single source of truth). Unlike traditional serious chess portals centered on Elo ladders and study tools, or chess variants that alter piece rules, all innovation lives in presentation, real-time move/capture feedback, social emotes, and Best-of-3 match pacing.

## Operating Context

Played primarily on desktop browsers during short breaks, solo sandboxes, or live friend sessions over chat/voice. Players enter a temporary nickname (persisted in `localStorage`) and move directly from a Play Hub into a centered square 8×8 Match Arena that must fit cleanly within desktop viewport height without vertical scrolling.

## Capabilities and Constraints

- **Implemented (Milestone 1):** Play Hub (nickname + mode selection), Solo Sandbox / Pass-and-Play arena, custom 8×8 click-to-move and drag-and-drop board, inline pawn promotion picker, captured pieces & material diff, board flip / auto-flip, collapsible move log, resign/draw controls, and persisted SFX / Reduced FX preferences.
- **Planned (Milestones 2–4):** Decoupled FX event bus with move/capture animations, tactical callouts (Castle, En Passant, Promotion, Check, Fork), checkmate cinematic, procedural Web Audio SFX; 3-tier local bot (JS + Stockfish WASM worker) + 6 animated SVG emotes with 2.5s cooldown & mute + `localStorage` XP/MVP summary; Express + Socket.io friend rooms (6-char code, 5+0 / 3+0 / Untimed clocks, 45s reconnect, First-to-2 Best-of-3 sets).
- **Hard constraints:** Pure unmodified chess rules validated by `chess.js`; no authentication, OAuth, or database in v1; desktop-first centered square board fitting viewport height with no scrolling; chess piece SVGs loaded from `/public/pieces/{setName}/{color}{piece}.svg` for future skin swapping.

## Brand Commitments

- **Name:** Arcade Chess
- **Pieces:** Keep the local Wikimedia `cburnett` SVG piece set (`/public/pieces/cburnett/`) clearly legible against board squares.
- **Scope of current redesign:** Both the Play Hub (`HomeHub`) and the Match Arena (`SoloArena`, `ChessBoard`, HUD, move log, game-over modal) while preserving all existing chess functionality and constraints.

## Evidence on Hand

- Product requirements: `prd-V1.md`
- Working Milestone 1 web app: `client/src/` (`HomeHub.tsx`, `SoloArena.tsx`, `ChessBoard.tsx`, `PromotionPicker.tsx`, `PlayerCard.tsx`, `MoveHistory.tsx`, `GameOverModal.tsx`)
- Local piece assets: `client/public/pieces/cburnett/{w,b}{P,N,B,R,Q,K}.svg`
- No fabricated player counts, leaderboards, ratings, or testimonials.

## Product Principles

1. **Pure Chess Under the Hood:** Visual flair and game feel must never obscure legal moves, check status, captures, or board readability.
2. **Zero-Friction Entry:** From landing to first legal move in seconds—no login walls, no clutter, no scrolling on desktop.
3. **Expressive Feedback, Low Pressure:** Celebrate great moves, captures, and social banter while keeping progression always-up and rematch one click away.
4. **Modular Craft:** Keep presentation and FX decoupled from chess rules so upcoming bot, emote, and multiplayer milestones drop cleanly into the same arena.

## Accessibility & Inclusion

- Maintain high piece-to-square contrast for both White and Black `cburnett` pieces across all board states (last move, selection, legal hints, capture rings, check).
- Keep check, legal move targets, and active turn unmistakable at a glance.
- Preserve the user-controlled **Reduced FX** toggle for motion sensitivity alongside audio mute controls.
