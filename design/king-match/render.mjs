// Run with Node, Rive CLI and FFmpeg. The game ships the rendered clips, so
// deployment doesn't require Rive signing credentials or runtime downloads.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('.', import.meta.url));
const output = fileURLToPath(new URL('../../client/public/king/', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'king-'));
const frames = process.argv[2] ?? temp;
const clips = {
  idle: [0, 68], thinking: [68, 159], laugh: [159, 263], pawn: [263, 371],
  check: [371, 478], queen: [478, 587], rook: [587, 700], streak: [700, 841],
  mate: [841, 1080],
};

try {
  mkdirSync(output, { recursive: true });
  if (frames === temp) {
    const commands = Array.from({ length: 1080 }, (_, i) =>
      (i ? 'advance 1\n' : '') + 'screenshot r' + i + '.png');
    writeFileSync(join(temp, 'frames.txt'), commands.join('\n'));
    execFileSync('rive', [project, '--commands=frames.txt'], { cwd: temp, stdio: 'inherit' });
  }
  // The CLI composites screenshots onto a solid surface. Remove our known
  // matte before downsampling to keep the outline smooth on every theme.
  const filter = 'format=rgba,colorkey=0x132126:0.014:0.075,scale=224:210:flags=lanczos,format=bgra';
  function encode(name, start, length) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '60', '-start_number', String(start),
      '-i', join(frames, 'r%d.png'), '-frames:v', String(length), '-vf', filter,
      '-c:v', length === 1 ? 'libwebp' : 'libwebp_anim', '-loop', '1', '-quality', '80',
      join(output, name + '.webp')]);
  }
  encode('portrait', 0, 1);
  for (const [name, [start, end]] of Object.entries(clips)) encode(name, start, end - start);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
