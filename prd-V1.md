# Product Requirements Document (PRD) — Arcade Chess (v1.0 MVP)

## 1. Product Vision

A web-based, 100% pure-rules chess application wrapped in a high-energy, low-pressure video game experience (Clash Royale emotes + arcade visual/audio juice + Best-of-3 sets).
**Core Rule:** Never modify standard chess rules. All innovation lives in presentation, feedback, social emotes, and match structure.

## 2. v1.0 Goals & Testing Philosophy

- **Ship a playable, testable boilerplate fast**—polished feel on the board, zero bloat around accounts/auth.
- **Playable solo and with friends immediately:** Support playing alone (Pass-and-Play / vs. Local Bot) and playing with a friend via a shareable room code.
- **No login required for v1:** Players enter a temporary nickname; progression (XP/Level) persists in `localStorage`.

## 3. Target Tech Stack (v1 Boilerplate)

- **Frontend:** React + TypeScript + Vite + Tailwind CSS + Framer Motion (animations/juice).
- **Chess Engine & Rules:** `chess.js` (move validation, FEN, game state, capture/check/castling detection).
- **Board UI:** Custom 8x8 CSS Grid component (click-to-move + drag-and-drop) using open-source SVG chess pieces (Wikimedia `cburnett` SVGs stored locally in `/public/pieces/`).
- **Local Bot:** Simple selectable difficulty (Level 1: Random/Capture-biased bot; Level 2: `stockfish` lite-single WASM running in a Web Worker).
- **Audio:** Web Audio API / Howler.js with lightweight synthesized or free SFX (move, capture slam, check heartbeat, emote pop, checkmate fanfare).
- **Multiplayer (Friend Rooms):** Node.js + Express + Socket.io (authoritative room state on server using `chess.js` to validate moves and broadcast emotes).

## 4. Core Features (v1 Scope)

### A. Game Modes

1. **Solo Sandbox / Pass-and-Play:** Control both White and Black locally (ideal for testing animations, tactics, and checkmate FX).
2. **Vs. Bot (Local):** Play against a local AI opponent with selectable difficulty and reactive emote bubbles.
3. **Play with a Friend (Room Code):**
   - Host creates a room → gets a 6-character code / invite link.
   - Choose format: **Single Match** or **Best of 3 (Bo3)**, plus time control (5 min, 3 min, or Untimed).
   - **Bo3 Logic:** Automatically swaps White/Black between rounds, tracks series score (e.g., `1 - 0`), and triggers a **"FINAL ROUND"** banner if tied `1 - 1`.

### B. In-Game "Juice" & Effects (Pure Chess, High Feedback)

- **Move & Capture FX:** Smooth piece gliding; captures trigger piece-specific impact feedback (screen shake for Rook/Queen, shockwave ring for Knight, particle burst on capture square).
- **Tactical & Event Callouts:** Animated arcade toast/banner when a player executes:
  - Castling (`CASTLE!`)
  - En Passant (`EN PASSANT!`)
  - Pawn Promotion (`PROMOTION!`)
  - Check (`CHECK!` + pulsing red highlight on the threatened King)
  - Basic Fork detection (piece simultaneously attacks 2+ higher-value/undefended pieces → `FORK!`)
- **Checkmate Cinematic:** Brief slow-motion/impact pause, enemy King topple/shatter animation, and victory banner.

### C. Clash Royale–Style Emotes

- **Emote Tray:** Single toggle button near the board opening a 6-slot emote picker (animated piece icons/SVGs + quick text callouts: _"Good luck!"_, _"Nice move!"_, _"Oops..."_, _"Well played!"_).
- **Display:** Pops up in a speech bubble next to the player's avatar with a distinct SFX.
- **Anti-Spam Guardrails:** 2.5-second cooldown per emote + 1-tap **Mute Opponent Emotes** toggle.

### D. Lightweight Progression (LocalStorage for v1)

- **Always-Up XP Bar:** Award XP at the end of every match (win or loss) for moves played, captures made, and special events (castling/promotion/win).
- **Account Level & Tier Badge:** Simple level counter (Lv. 1, Lv. 2...) and RPG rank badge (e.g., _Wood → Iron → Tactician_).
- **Post-Game Summary Card:** Displays series/match result, **MVP Piece** (piece type with the most captures), XP gained bar, and a 1-click **Rematch** button.

## 5. Technical & Design Constraints

- **Single Source of Truth:** All legal moves, turn state, and game-over states MUST be validated by `chess.js` (on the server for multiplayer rooms; client-side for solo/bot).
- **Asset Architecture:** Store all chess piece SVGs in `/public/pieces/{setName}/{color}{piece}.svg` (e.g., `wK.svg`, `bQ.svg`) so custom skins can be swapped later without touching board logic.
- **Modular FX Layer:** Keep visual effects (screen shake, particles, banners) decoupled from chess state by firing a clean event bus (e.g., `onCapture`, `onCheck`, `onCastle`, `onEmote`).
- **Responsive Layout:** Must be cleanly playable on desktop browsers first, with a centered square board that scales to viewport height without scrolling.

## 6. Explicitly Out of Scope for v1 (Do NOT Build Yet)

- User authentication, passwords, or OAuth.
- Database persistence (PostgreSQL/MongoDB/Supabase) — use in-memory rooms on the server + `localStorage` on the client.
- Public matchmaking queue / global leaderboards / Elo rating system.
- Unlockable store, Piece Mastery trees, or Daily Quests.
- Spectator mode or Escalating Bo3 speed ladders (save for v1.5).

## 7. Build Order / Milestones

1. **Milestone 1 (Core Board + Solo):** Vite/React setup, `chess.js` integration, custom 8x8 grid with open-source SVGs, legal move highlights, Pass-and-Play mode.
2. **Milestone 2 (Juice + SFX):** Framer Motion animations, capture screen shake/particles, Check/Checkmate/Castle callouts, Web Audio SFX.
3. **Milestone 3 (Bot + Emotes + Local XP):** Local bot opponent, 6-slot emote tray with cooldown/mute, post-game RPG summary card with `localStorage` XP.
4. **Milestone 4 (Friend Rooms + Bo3):** Express + Socket.io server with room codes, synced moves, synced emotes, and Best-of-3 round transitions.
