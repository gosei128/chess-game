---
name: "Chess Arcade"
description: "Crown Duel pairs an indigo playing field with a timber board, stitched pennants and a gold round ribbon."
colors:
  deep: "#121c44"
  panel: "#24376d"
  raised: "#354d8b"
  ink-primary: "#f9fbff"
  muted: "#c2cef0"
  gold: "#ffd565"
  lime: "#b9fb80"
  danger: "#ffac9d"
  warning: "#ffc0bd"
  square-light: "#fff1d6"
  square-dark: "#609888"
  rival: "#dd355d"
  player: "#2762ce"
typography:
  display:
    fontFamily: "Lilita One, Plus Jakarta Sans, sans-serif"
    fontSize: "clamp(36px, 4.2vw, 63px)"
    fontWeight: 400
    lineHeight: 1.06
    letterSpacing: "0.015em"
  headline:
    fontFamily: "Lilita One, Plus Jakarta Sans, sans-serif"
    fontSize: "28px"
    fontWeight: 400
    lineHeight: 1.08
    letterSpacing: "0.015em"
  title:
    fontFamily: "Lilita One, Plus Jakarta Sans, sans-serif"
    fontSize: "18.5px"
    fontWeight: 400
    lineHeight: 1.12
    letterSpacing: "0.02em"
  body:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.45
  label:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.35
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "clamp(20px, min(2vw, 3.3vh), 30px)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.03em"
rounded:
  sm: "6px"
  md: "11px"
  lg: "14px"
  xl: "18px"
  sheet: "24px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "14px"
  form: "17px"
  lg: "20px"
components:
  button-primary:
    typography: "{typography.title}"
    rounded: "{rounded.lg}"
    padding: "12px 16px"
    textColor: "#3b2842"
  button-soft:
    backgroundColor: "{colors.raised}"
    typography: "{typography.title}"
    rounded: "{rounded.lg}"
    padding: "12px 16px"
  button-soft-hover:
    backgroundColor: "#435ea7"
  field:
    backgroundColor: "{colors.deep}"
    rounded: "{rounded.md}"
    padding: "12px 14px"
    typography: "{typography.body}"
  navigation:
    textColor: "{colors.muted}"
    padding: "0 11px"
  clock-active:
    backgroundColor: "{colors.lime}"
    textColor: "#193c30"
    typography: "{typography.mono}"
    padding: "11px 16px"
  clock-danger:
    backgroundColor: "{colors.danger}"
    textColor: "#511939"
  recent-move:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.deep}"
    rounded: "{rounded.sm}"
    padding: "2px"
  reward-card:
    backgroundColor: "#132451"
    rounded: "{rounded.lg}"
    padding: "15px"
  ribbon:
    rounded: "9px"
    textColor: "#432d29"
    padding: "0 22px"
  switch-on:
    backgroundColor: "{colors.lime}"
    width: "40px"
    height: "24px"
    rounded: "{rounded.lg}"
    padding: "4px"
---

# Design System: Chess Arcade

## Overview

**Creative North Star: "Crown Duel"**

Two players face each other across a warm wooden chessboard. A stitched pennant gives each seat a face, a place for reactions and a row of crowns that grows with each win. The gold ribbon above the board tells both players where they stand.

The same illustrated chess cast welcomes players in the hub and celebrates the result. The indigo field fades toward the edges so the cream and jade squares stay easy to read. The board stays square even when the players move into rows on a phone.

**Key Characteristics:**

- Red and blue pennants identify the two seats.
- A gold ribbon and paired scores track the series.
- Lime marks the running clock and progress.
- Shared chess artwork connects setup, play and results.

## Colors

Warm gold and timber stand out against cool indigo, with softer colors inside the playing grid.

### Primary

- **Gold** marks focus, crowns, the latest move and room codes. The main action grades from #ffdc72 to #ffbf42 and the ribbon from #ffe68a to #ffbd39.

### Secondary

- **Lime** fills the active clock, XP bar and enabled switches.
- **Peach** replaces lime at 20 seconds or less. **Blush** marks Resign and form errors.

### Tertiary

- **Rival red** and **player blue** form the middle folds of the two pennants. A separate black or white disc identifies piece color.

### Neutral

- **Deep indigo** anchors the masthead, inputs and score tiles. **Panel** fills sheets and **raised** carries secondary controls.
- **Ice white** carries primary text. **Mist** softens labels and supporting text.
- **Cream** and **jade** alternate on the board. A warm brown rim separates them from the field.

**The Seat Rule.** Keep pennants and scores in seat order when the board flips.

## Typography

Self-hosted Lilita One gives names, ribbons, and chunky arcade actions unmistakable poster silhouettes. Plus Jakarta Sans carries instructions, copy, and labels cleanly on deep indigo. JetBrains Mono keeps times, moves, ELO ratings, and room codes razor-sharp with tabular numerals. All three families load from /fonts/.

### Hierarchy

- **Display** scales with the hub and landing hero with slightly open tracking (`0.015em–0.02em`) so Lilita One's heavy strokes breathe. At phone widths it ranges from 27 to 36px.
- **Headline** leads sheets and dashboard cards at 1.06–1.1 line-height with balanced wrapping.
- **Title** sets action text and navigation items with `0.02em` tracking. Mode names sit above crisp 13px Plus Jakarta Sans descriptions.
- **Body and label** use 16px/1.45 base rhythm on dark indigo with `Plus Jakarta Sans` weight 500 for copy and 600–700 for labels.
- **Mono** sets clocks (`tabular-nums`, `-0.03em` tracking). Notation uses weight 600 at 12.5–15.5px. Room codes use 25px bold with `0.08em` tracking. Score tiles use Lilita One and board coordinates use Plus Jakarta Sans.

## Layout

The masthead scales from 62 to 76px. An 88px diamond repeat fades at the top and bottom of the radial field. The hub centers two columns capped at 430 and 408px with a fluid gap of 35–134px.

The arena centers a square between equal 175–290px flanks. Its side is the smallest of 820px, half the viewport width and the dynamic viewport height less the masthead and 148px. Leave 14px between stage elements, 6px between tray items and 17px between form rows.

- At 1050px wide and below, trim navigation icons and rail padding.
- At 665px tall or shorter on desktops at least 881px wide, use a 52px masthead and 7px stage gaps.
- At 880px wide or 495px tall and below, use a single stage up to 600px wide. Place a player row above and below the board. Move notation and emotes into sheets.
- At 680px wide and below, stack the hub, keep one character and use 20px sheet padding. At 365px and below, reduce padding to 16px and simplify control icons.

## Elevation & Depth

The radial light peaks at 50% across and 45% down. Translucent rails sit behind the players. A dark backdrop (#0a102bbd) separates dialogs from the match.

### Shadow Vocabulary

- **Board depth** uses a soft outer shadow (0 14px 28px #09132e55) under a beveled timber edge.
- **Sheet depth** uses a broader ambient shadow (0 20px 45px #09173c46) and a faint inset highlight.
- **Pieces** use a close drop shadow (0 2px 1px #17143142) to separate silhouettes from squares.

## Shapes

Rounded corners grow from move highlights through fields, actions, rails and sheets. The board has a 15px outer radius and 5px inner crop. Pennant edges fall to a central point from 82% height. Dashed seams and gold rods disappear on the compact 43px pennants.

## Components

### Navigation and progress

The Chess Arcade mark returns to the hub. Quests, Leaderboards, Emotes and Shop appear in the hub masthead. During play a home control takes their place. The profile combines a gold-edged avatar with a 7px XP track. At 680px and below the avatar remains while level details and the sound shortcut hide.

### Actions and fields

Gold identifies Play a bot and the main action in each form. Play a friend and Pass and play use the raised blue surface. Mode buttons pair a leading icon with a left-aligned title and description. Standard actions have a 48px minimum height. Hover lifts them 2px and brightens them by 9%. Press moves them down 2px. Disabled actions use 54% opacity.

Nickname, difficulty, format, time and join controls share a deep field with a #6079b0 border. The room code is a copy action. Keep connection status beside it and show errors in blush. Use a 3px gold focus outline with 2px offset on general controls.

### Board and score

The ribbon carries the round, final round or a temporary callout. Single games omit score tiles. Preserve the shared piece artwork and square geometry. Mark legal destinations with dots, captures with rings, selection with solid yellow and check with red. Board focus uses a 3px burnt-orange inset outline. Promotion opens a vertical set of cream choices with a gold hover or focus fill.

### Players and rails

Each pennant holds a shared emote PNG. The active character rises slightly and grows by 5%. Place the player name, turn, captured pieces and clock below. Reactions appear in a white bubble over the pennant. Compact rows keep the image and omit bubble text.

Use a three-column, two-row emote tray with numbered shortcuts and a mute control. The move list scrolls independently with a 20% number column and equal columns for White and Black. Highlight only the latest move in gold.

### Sheets and results

Setup and dialogs share a sloping blue gradient and rounded shell. Dialogs cap at 422px wide and 92dvh high. Settings combine six pennant choices, a gold selection outline and sliding switches. Use inset panels for quest details, standings, collections and rewards. Highlight the current player with #3e589b. Center result artwork at 120px above the verdict and align rewards left. Keep paired decisions equal in width.

## Do's and Don'ts

### Do:

- **Do** pair clock color with written turn status.
- **Do** reuse the shared PNGs for pennants, reactions and results.
- **Do** suppress transitions, animations and the move trail when reduced effects or reduced motion is enabled.

### Don't:

- **Don't** swap the red and blue seats when orientation changes.
- **Don't** place the six emote controls over playable squares.
- **Don't** show paired scores for a single game.
