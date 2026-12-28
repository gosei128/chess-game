# Royal Forge

The **Royal Forge** artboard plays **Temper** once at 60 fps for 234 frames.
The Rive timeline drives the game’s canvas and live result labels. The canvas
uses the same King’s Mint art as the player’s rank badge.

| Rive node | X | Y |
| --- | --- | --- |
| Crucible | Previous coin spin | Heat |
| Die | Rim assembly | King stamp |
| Gilding | Wing assembly | Crown or upper rim drop |
| Camera | Zoom | Vertical position |
| Reveal | Rank label | Gleam |

The stamp lands at frame 112 and the final piece at frame 161.
The result stays visible for 750 ms after the last frame.

## Editing the motion

From the repository root, run `rive design/royal-forge/rive --verify` to check the
scene and `python design/royal-forge/export.py` to regenerate
`client/src/assets/royal-forge.riv` locally. The exporter writes the five nodes
and their position tracks, including the cubic easing curves, in Rive v7 format.
The view model and state machine in the source are for sampling the scene
with the CLI. The game plays the linear animation directly.

The artwork and effects are in `client/src/components/hud/royalForgeRuntime.ts`.
`RoyalForge.tsx` handles sound, dismissal and reduced motion. `SoloArena.tsx`
opens it when the player's settled Elo crosses a division or rank boundary.
