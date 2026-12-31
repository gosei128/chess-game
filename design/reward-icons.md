# Streak and diamond icons

The `streak` and `diamond` projects each have a 128 × 128 artboard with a
60 fps timeline named `Celebrate`. Frames 0–59 play the initial burst. Frames
60–180 loop while the counter is visible. Reduced motion and repeated shop
price tags use frame 60.

Edit the vector paths and timing in `design/reward-icons.mjs`. From the repository
root, regenerate each Rive project and its client asset with these commands.

```sh
node design/reward-icons.mjs streak
rive design/streak/rive --verify
python design/royal-forge/export.py streak

node design/reward-icons.mjs diamond
rive design/diamond/rive --verify
python design/royal-forge/export.py diamond
```

The Node commands overwrite each project's RML. Skip that step when
previewing direct RML edits. The client loads the exported timelines through
`client/src/components/hud/rewardIconRuntime.ts` and uses the SVG fallback
until the first frame is ready.
