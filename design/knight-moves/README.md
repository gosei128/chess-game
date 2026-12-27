# Knight ultimates

[Open the player](index.html) or watch the [synchronized comparison](previews/ultimates.mp4). Anime is on the left and Cartoon on the right. Both versions use the same knight moves and release timing as [Volt](previews/Volt.mp4).

- [Anime](previews/Anime.mp4) cuts from the knight on the board to its eye as it opens. The horse rears into the lightning on a Brilliant move and bows on a Blunder.
- [Cartoon](previews/Cartoon.mp4) gives a winged pony a short windup. A Brilliant move launches it with star eyes. A Blunder leaves it dizzy.

[Ultimates.luau](rive/Ultimates.luau) draws the two animated characters and their effects. [Elements.luau](rive/Elements.luau) handles the transition from the board to the character and back.

## Elemental knight

Open [the elemental player](elements.html) to watch each animation or [compare all three in sync](previews/elements.mp4). The three-second Brilliant example starts with Nf7+. The Blunder example starts at three seconds with Nd4. Both are staged and silent. No chess engine or match clock is involved.

| Artboard | Brilliant | Blunder |
| --- | --- | --- |
| Gale | The camera circles the knight as wind lifts it. | The spiral collapses and leaves drop to the board. |
| Volt | The camera closes on the eye before lightning shoots out. | The discharge grounds at the base. |
| Frost | The viewpoint lowers as ice rises from the square. | The ice splits and falls away. |

The [Rive scene](rive/scene.rml) uses [Elements.luau](rive/Elements.luau) for the camera, power effects and playfield. The board squares are projected in perspective. The knight remains the game's original front-facing Porcelain sprite. [Stage.luau](rive/Stage.luau) holds the two positions, timing, badges and shared drawing functions.

The [earlier studies](originals.html) use [Duel.luau](rive/Duel.luau). Each of the eight artboards runs independently. The HTML players show recordings of the native Rive renderer.

## Preview and render

Run from this directory with Rive CLI 1.16.0. Close one preview window before launching another.

```powershell
rive rive --artboard=Anime
rive rive --artboard=Cartoon
rive rive --artboard=Gale
rive rive --artboard=Volt
rive rive --artboard=Frost
```

Check the project without a window.

```powershell
rive rive --verify
rive inspect rive --json
rive rive --artboard=Gale --advance=90 --screenshot=rive/build/hero.png
```

With FFmpeg installed, run `./render.ps1 -Ultimates` to render the new pair. Run `./render.ps1` in PowerShell to replace the elemental clips, poster and comparison. Use `./render.ps1 -Original` for the earlier set. The script records every second native frame at 30 fps. It keeps intermediate frames in the ignored `rive/build` directory.

Local playback works without signing in. Exporting signed scripts for a web runtime requires Rive login and publishing. This preview is separate from the game.
