# King Stomp

The editable Rive scene lives in `rive/scene.rml`. Run `rive design/king-stomp/rive --verify` from the repository root to check it. The client loads `client/src/assets/king-stomp.riv` with the angle images embedded. The small static trophy is `client/src/assets/king-score.webp`.

The **King Stomp** artboard plays **Collect** once at 60 fps. The King node uses 13 rendered views of the gold chess piece for the turn, then holds the front view for the landing. Its scale, tilt and hover are animated on the timeline.

Two nodes give the game normalized values for positioning the artboard on different screen sizes.

| Channel | Frames | Effect |
| --- | --- | --- |
| Flight.x | 0–25 | Move from the losing king to the center of the board |
| Flight.y | 53–67 | Move above the winner’s next empty slot |
| Strike.x | 67–77 | Drop into the slot |
| Strike.y | 0–77 | Darken the arena during the hover |

`KingStomp.tsx` measures the live board and visible player card. At impact it reveals the point, plays the stomp sound when enabled and gives the slot a short bounce. The game result already includes the point before playback begins, so skipping and reduced motion show the same score.
