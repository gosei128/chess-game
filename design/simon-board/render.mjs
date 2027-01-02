import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep the editable rig shared, but ship each performance as a standalone file.
const dir = fileURLToPath(new URL('.', import.meta.url));
const output = fileURLToPath(new URL('../../client/src/assets/', import.meta.url));
const scene = readFileSync(join(dir, 'scene.rml'), 'utf8');
const boards = process.argv.length > 2 ? process.argv.slice(2) : ['Arranging', 'Review'];

for (const board of boards) {
  if (!['Arranging', 'Review'].includes(board)) throw new Error('Unknown artboard ' + board);
  const name = 'simon-' + board.toLowerCase();
  const project = join(dir, 'build', name);
  mkdirSync(project, { recursive: true });
  const single = scene.replace(/<Artboard\b[^>]*>[\s\S]*?<\/Artboard>/g, tag =>
    tag.includes('name="' + board + '"') ? tag : '');
  writeFileSync(join(project, 'scene.rml'), single);
  writeFileSync(join(project, 'rive.yaml'), 'name: ' + name + '\nmain: ' + board + '\n');
  copyFileSync(join(dir, 'Simon.luau'), join(project, 'Simon.luau'));
  execFileSync('rive', [project, '--publish=local'], { stdio: 'inherit' });
  copyFileSync(join(project, 'build', name + '.riv'), join(output, name + '.riv'));
}
