# Simon’s puzzle reactions

Laugh and Tease are two independent 864 × 1152 Rive projects. Each contains a 168-frame timeline at 60 fps and a Play state machine. Both are one-shot performances.

- **Laugh** starts with a breath, then four uneven bursts. The finger follows the head turn, and the crown settles after the body.
- **Tease** starts with a sidelong glance. Simon pulls down his eyelid, sticks out his tongue, and releases the pose with a blink.

Run `rive design/simon-mischief/laugh` or `rive design/simon-mischief/tease` from the repository root to preview the editable projects. The standalone exports are `simon-laugh.riv` and `simon-tease.riv`. They carry the workspace plan’s splash screen.

## Editing

The vector paths and timing curves live in [simonMischief.ts](../../client/src/components/arena/simonMischief.ts). The game draws them directly on Canvas and shortens the pointing gesture to leave space for the speech bubble. In the puzzle solver the second miss triggers Tease, and the third triggers Laugh. The count resets after a correct move or a new puzzle. Neither reaction delays a move.

Run these commands from the root to regenerate both RML timelines and verify them. Regeneration overwrites manual edits in the two scene files.

```sh
node design/simon-mischief/author.mjs
rive design/simon-mischief/laugh --verify
rive design/simon-mischief/tease --verify
```

Use `--publish=local` in place of `--verify` to create new exports under each project's `build/` directory. Copy the updated files here alongside this README.
