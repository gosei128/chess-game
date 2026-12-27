# Chess Arcade design canvas

**Crown Duel is now implemented.** See the [current design guide](../client/DESIGN.md). Start with `npm run dev` from the repository root. Use Play hub to change modes. A friend must open a URL on the same reachable server. Room codes live in memory until the session ends.

The original canvas compared three proposals for the same game. Each shows White to play after **5…Bh5** in a tied best-of-three set. Names, clocks, rewards and room codes are illustrative. The artwork, typefaces and chess pieces come from the project.

**My pick is Crown Duel.** A player looking up from the position sees the opponent, their own clock and the stakes of the round. Save the longer explanations from Pawn Pals for bot games and the full scoresheet from Club Table for review.

## Crown Duel

![Two player pennants frame a green and cream chessboard. The final-round score sits above it.](concepts/crown-duel.png)

Each player gets a pennant. The opponent’s last moves sit on the left, your reactions on the right. A gold ribbon marks the deciding game. During the opening rounds, use the same space for the round number so the board stays still. Anchor reactions to the sender’s pennant.

**Trade-off** — The pennants need room. On phones, fold them into player rows and give the board the full width.

## Club Table

![A walnut chessboard flanked by player rows, with a cream scoresheet on the right.](concepts/club-table.png)

Keep the players and clocks at the edges of the board. The latest move on the scoresheet matches the board highlight. At game end, the sheet can expand into a review with previous and next controls. This design works especially well for players who want to reconstruct a sequence.

**Trade-off** — The series score is easier to miss. Keep the round visible when switching from moves to review.

## Pawn Pals

![A talking pawn summarizes the last move beside a lilac board and a three-round path.](concepts/pawn-pals.png)

Give the bot a voice. A short sentence identifies the piece and destination while three markers track the set. In a friend game, use this space for reactions. Reserve suggestions about better moves for after the game.

**Trade-off** — Commentary takes space and can distract experienced players. Let them collapse it and keep the move list one tap away.

## Crown Duel on a phone

| Play hub | Friend room | Match | Result |
| --- | --- | --- | --- |
| ![Nickname and three ways to play](concepts/play-hub.png) | ![Create or join a room](concepts/friend-room.png) | ![Mobile board and controls](concepts/match.png) | ![Series win and rematch](concepts/result.png) |

## How it carries through the project

| Surface | Proposed behavior |
| --- | --- |
| Play hub | Reuse the saved nickname. Put bot difficulty, pass-and-play auto-flip and friend invites behind their respective choices. Keep the last mode easy to repeat. |
| Friend rooms | A host chooses single game or best of three, then 3 minutes, 5 minutes or untimed. Show a six-character code and a copy-link action. Keep the nickname and code after a failed join. If a player drops, show reconnect status in their clock row. |
| Board | Fit the square board to the smaller of the available width and height. Keep tap, drag, flip and promotion. Highlight a selected square with an outline, legal moves with dots, captures with rings and check with a king highlight plus text. |
| Match feedback | Use one short callout at a time above the board. Prioritize checkmate, check, then other tactical events. Leave the position readable with Reduced FX enabled. Keep the six reactions, cooldown and mute control together. |
| Progress and collections | Show level and XP in the header. Group quests, emote previews, shop and leaderboard mockups under the hub outside live play. Keep sound and Reduced FX accessible during play. |
| Between rounds | Show the score by player name, then swap colors. A tied set gets the gold final-round ribbon. Offer Next round until someone wins the set. |
| Result | Show the winner or draw, reason, series score, MVP piece and XP earned. Keep Rematch primary. View board returns to the final position. |

## Visual system for Crown Duel

| Role | Choice |
| --- | --- |
| Arena and controls | Midnight #121C44, indigo #253F87, raised button #354983 |
| Board | Cream #FFF1D6, jade #609888, selection #FFDC66 |
| Feedback | Lime #B9FB80 for the active clock, coral #FF797B for check, gold #FFCA53 for primary actions |
| Type | Fredoka for names and round titles, Rubik for controls, Chivo Mono for clocks and moves |
| Motion | Glide pieces for about 150 ms. Let reactions pop in once and disappear after 2.5 seconds. Reduced FX keeps the same text and state cues without movement. |

## References

The proposals draw on [Chess.com’s legal move indicators](https://support.chess.com/en/articles/8708625-how-do-i-turn-on-off-the-legal-moves-dots-on-the-board), [Clash Royale’s emote and mute controls](https://support.supercell.com/clash-royale/en/articles/emotes-5.html) and [Duolingo’s explanations of key moves](https://blog.duolingo.com/chess-game-review/). The layouts are original explorations. The original exploratory images above are kept for comparison.
