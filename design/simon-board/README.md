# Simon at the chessboard

The game draws both four-second loops directly with HTML Canvas in `client/src/components/hud/simonScene.ts`. `SimonBoard.tsx` starts playback on mount and holds frame zero when reduced motion is enabled. The editable Rive reference in `Simon.luau` uses the same 736 × 864 coordinate system and timing.

- **Arranging** uses alternating hand movements to set down the queen and knight during page loads.
- **Review** follows the position through a magnifying glass while the guided review finds highlights.

From the repository root, preview either artboard with the Rive CLI.

```sh
rive design/simon-board --artboard=Arranging
rive design/simon-board --artboard=Review
```

Set the drawable's `cue` to a time in seconds to inspect a pose. Set it back to `-1` to play. The `review` input selects the performance.

## Export signed Rive files

Use `rive whoami` to check your session. If needed, run `rive login` and approve the device code in your browser.

```sh
rive design/simon-board --verify
node design/simon-board/render.mjs
```

The script creates a separate project per artboard under `build/` and uses `rive --publish=local` for server-side script signing. It writes `simon-arranging.riv` and `simon-review.riv` to `client/src/assets/`. Pass `Arranging` or `Review` to the Node command to export just one. The workspace plan determines whether the signed files display a Rive splash screen.

The signed exports are optional and independent of gameplay. When editing the Rive reference, port the changes to the Canvas drawing functions and compare matching poses using the same elapsed seconds.
