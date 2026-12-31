# King

Edit the character and motion in `King.luau`. The Rive scene is 576 × 540.
Set `reaction` to 0 for the 20.1-second preview loop. Values 1 through 9 play
idle, thinking, laugh, pawn, check, queen, rook, streak and mate in order.
Reaction 10 plays the hand-rubbing greeting. Set `cue` to a time in seconds
to inspect a pose, then back to -1 to play.

## Rebuild the game art

Run these commands from the repository root with Node, Rive CLI and FFmpeg
with libwebp support on the path.

```sh
rive design/king-match --verify
node design/king-match/render.mjs
node design/king-match/speech.mjs
```

The renderer samples at 60 fps. Keep the scene's backdrop enabled for
rendering. FFmpeg removes the solid background before scaling each clip.
To reuse a previous render, pass the directory containing r0.png through
r1079.png as the first argument to render.mjs.

The client loads the portrait and individual transparent WebP clips from
`client/public/king`. No signed Rive file or online service is required for
playback. If the timeline changes, update the clip boundaries in render.mjs
and the frame counts in `client/src/lib/kingReactions.ts` together.

## Voice and lip sync

The 16 English clips under `client/public/king/voice` use Roderich from
ElevenLabs. The speech renderer reads each MP3 and blends the measured
energy with the timed mouth shapes in `speech.mjs`. After replacing a line,
adjust its syllable times there and keep the duration in sync with the
frame count in `performances` in `kingReactions.ts`.

The renderer samples the Rive rig at 30 fps and packs each line into an
eight-column WebP sheet. `KingPerformance` draws the frame selected by the
Web Audio playback clock. The separate animated `speech/intro.webp` plays
when sound is off. These assets can be rebuilt offline.
