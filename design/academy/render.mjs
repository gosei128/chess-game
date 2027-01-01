// Run from the repository root. Pass chapter names to regenerate only those clips.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const output = fileURLToPath(new URL('../../client/public/learn/', import.meta.url));
const chapters = ['meadow', 'forest', 'peaks', 'night'];
const fps = 20;
const frames = 8 * fps;
const temp = mkdtempSync(join(tmpdir(), 'academy-'));
const selected = process.argv.slice(2);

// The Rive CLI composites its screenshots on an opaque surface. For each
// pixel, white-pass minus black-pass = 1 - alpha. Recover straight RGB last.
const filter = [
  '[0:v]format=gbrp,split[top][bottom]',
  '[top]crop=iw:ih/2:0:0,split[black][rgb]',
  '[bottom]crop=iw:ih/2:0:ih/2[white]',
  '[white][black]blend=all_mode=difference,negate,split[mask][opacity]',
  '[opacity]extractplanes=g[alpha]',
  '[rgb][mask]blend=all_mode=divide[straight]',
  '[straight][alpha]alphamerge,format=bgra',
].join(';');

try {
  for (const file of ['rive.yaml','Weather.luau']) copyFileSync(join(dir,file),join(temp,file));
  const source = readFileSync(join(dir,'scene.rml'),'utf8');
  const commands = Array.from({length:frames},(_,i) =>
    (i ? 'advance ' + (60/fps) + '\n' : '') + 'screenshot r' + i + '.png');
  writeFileSync(join(temp,'frames.txt'),commands.join('\n'));

  for (const name of selected.length ? selected : chapters) {
    const chapter = chapters.indexOf(name) + 1;
    if (!chapter) throw new Error('Unknown chapter ' + name);
    const scene = source.replace('width="1200" height="820"','width="960" height="1312"')
      .replace('name="matte" propertyValue="false"','name="matte" propertyValue="true"')
      .replace('name="chapter" propertyValue="0"','name="chapter" propertyValue="' + chapter + '"');
    writeFileSync(join(temp,'scene.rml'),scene);
    execFileSync('rive',[temp,'--commands=frames.txt'],{cwd:temp,stdio:['ignore','ignore','inherit']});
    const clip = join(temp,name + '.webp');
    execFileSync('ffmpeg',['-v','error','-framerate',String(fps),'-i',join(temp,'r%d.png'),
      '-filter_complex',filter,'-frames:v',String(frames),'-c:v','libwebp_anim',
      '-loop','0','-quality','86','-compression_level','3',clip],{stdio:'inherit'});
    copyFileSync(clip,join(output,name + '.webp'));
    console.log(name,statSync(clip).size,'bytes');
  }
} finally {
  rmSync(temp,{recursive:true,force:true});
}
