// Build two editable Rive timelines using the same vector rig as the Canvas player.
import { buildSync } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { format, group, shape, tracks, round } from '../rive-vector.mjs';

const source = new URL('../../client/src/components/arena/simonMischief.ts', import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(source)], bundle: true, format: 'esm', write: false })
  .outputFiles[0].text;
const { acting, parts, duration } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
);
const frames = Math.round(duration * 60);

// Fit cubic easing to each monotonic run so timing is editable in Rive.
function simplify(values, margin) {
  const keep = new Map();
  function slope(i) {
    const a = values[i] - values[i - 1],
      b = values[i + 1] - values[i];
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  }
  function split(a, b) {
    const change = values[b] - values[a];
    const u = change ? (slope(a) * (b - a)) / change / 3 : 0;
    const v = change ? 1 - (slope(b) * (b - a)) / change / 3 : 1;
    let error = margin,
      at;
    for (let i = a + 1; i < b; i++) {
      const t = (i - a) / (b - a),
        s = 1 - t;
      const delta = Math.abs(values[i] - values[a] - change * t * (3 * s * s * u + 3 * s * t * v + t * t));
      if (delta > error) {
        error = delta;
        at = i;
      }
    }
    if (at !== undefined) {
      split(a, at);
      split(at, b);
    } else keep.set(a, change ? [1 / 3, u, 2 / 3, v] : 'hold');
  }
  let start = 0;
  for (let i = 1; i < frames; i++) {
    if (Math.sign(values[i] - values[i - 1]) !== Math.sign(values[i + 1] - values[i])) {
      split(start, i);
      start = i;
    }
  }
  split(start, frames);
  keep.set(frames, 'hold');
  return [...keep].map(([i, mode]) => [i, values[i], mode]);
}

for (const [action, name] of [
  ['bellyLaugh', 'Laugh'],
  ['tease', 'Tease'],
]) {
  tracks.length = 0;
  const poses = Array.from({ length: frames + 1 }, (_, i) => acting(action, i / 60));
  function emit(part) {
    if (part.path) return shape(part.name, part.color, part.path);
    const rows = poses.map((p) => part.move(p));
    const attrs = {},
      keys = {};
    ['x', 'y', 'rotation', 'scaleX', 'scaleY'].forEach((k, j) => {
      const values = rows.map((row) => round(row[j] ?? (j >= 3 ? 1 : 0)));
      attrs[k] = values[0];
      if (k === 'rotation') {
        for (let i = 1; i < values.length; i++) {
          const d = values[i] - values[i - 1];
          values[i] = round(values[i - 1] + Math.atan2(Math.sin(d), Math.cos(d)));
        }
      }
      // Keep the mouth interior's Y offset proportional to its two scale tracks.
      const margin = part.name === 'Laugh interior' && k === 'y'
        ? 64 * 0.035 : j < 2 ? 0.8 : part.name === 'Head' ? 0.006 : 0.035;
      if (values.some((v) => v !== values[0])) keys[k] = simplify(values, margin);
    });
    return group(part.name, part.parts.map(emit), keys, attrs);
  }
  const actor = group('Simon', parts.map(emit));
  const scene = `<Rive version="1" kind="fragment">
<Artboard name="${name}" width="864" height="1152" defaultStateMachineId="0:3">
${actor}
<LinearAnimation name="${name}" id="0:2" duration="${frames}" fps="60">
${tracks.join('\n')}
</LinearAnimation>
<StateMachine name="Play" id="0:3">
<StateMachineLayer name="Reaction">
<AnyState x="200" y="-120" />
<ExitState x="400" y="-120" />
<EntryState>
<StateTransition stateToId="0:4" />
</EntryState>
<AnimationState x="200" id="0:4" animationId="0:2" />
</StateMachineLayer>
</StateMachine>
</Artboard>
</Rive>`;
  const dir = new URL('./' + name.toLowerCase() + '/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('scene.rml', dir), format(scene));
  writeFileSync(new URL('rive.yaml', dir), 'name: simon-' + name.toLowerCase() + '\nmain: ' + name + '\n');
}
