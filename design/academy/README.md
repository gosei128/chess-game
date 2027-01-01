# Simon’s Academy scenery

The Rive scene uses the same 1200 × 820 design grid as one quarter of
`client/public/learn/journey.svg`. The script draws just the moving foreground.
The game and the standalone preview use the same four transparent WebP loops.

From the repository root, open the scene in the Rive CLI with
`rive design/academy`. Use the chapter input to isolate a loop.

| Chapter | Motion | Clip |
| --- | --- | --- |
| 0 | Preview every chapter in sequence | |
| 1 | Butterflies, birds and drifting seeds | meadow |
| 2 | Falling leaves, river ripples and shield glints | forest |
| 3 | Snow, pennants and ice glints | peaks |
| 4 | Meteors, constellation tracers and fireflies | night |

Set `cue` to a time in seconds for a still pose. Set it back to -1 for playback.
Leave `matte` off in the preview. The renderer enables it in a temporary copy.

## Rebuild

Use Node, the Rive CLI and FFmpeg with libwebp_anim on the path.

```sh
rive design/academy --verify
node design/academy/render.mjs
```

Pass one or more clip names to rebuild a subset. Each loop runs eight seconds
at 20 fps. The renderer captures black and white passes of the same Rive pose,
then uses their difference to recover transparency. No sign-in or remote service
is required. Keep the flag positions in sync with `pennants.svg`, which supplies
the still version while loading and in reduced-motion mode.

Open `client/public/learn-plan-canvas.html` for a local preview. The Learn page
additionally respects the player's Reduced FX preference. Simon and his knight
use separate transparent `simon-<clip>.webp` illustrations in `client/public/learn`.
Both views use `travelers.css` for placement and small animated details. Rebuilding
the Rive weather loops leaves the illustrations untouched.
