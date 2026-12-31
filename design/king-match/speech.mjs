// Build Rive speech performances from the shipped recordings. Run with Node, Rive and FFmpeg.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('.', import.meta.url));
const output = fileURLToPath(new URL('../../client/public/king/', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'king-talk-'));
const fps = 30;
// Pose boundaries, duration, then mouth shapes placed at the recorded syllables.
// O rounds the lips, M closes them, A is open, E is broad and H is a breath.
const tracks = {
  start: [18,20.1,2.1,'0.31O 0.56M 0.8O 1.1E'],
  open: [18,20.1,2.1,'0.22A 0.42O 0.61M 0.74E'],
  think: [1.14,2.65,1.5,'0.22H 0.55O 0.88H'],
  check: [2.65,4.39,1.65,'0.19H 0.39E 0.58A 0.73M'],
  take: [2.65,4.39,1.8,'0.2A 0.4M 0.62E 0.81M 1.04A 1.26E'],
  crown: [6.19,7.97,1.8,'0.14M 0.26A 0.43M 0.61A 0.82O 1.01H'],
  streak: [11.66,14.01,2.35,'0.10A 0.2H 0.37A 0.55E 0.66M 0.77O 0.92A 1.03H'],
  queen: [7.97,9.78,1.8,'0.11M 0.26A 0.45M 0.59O 0.81E 1.06E'],
  pawn: [4.39,6.19,2.65,'0.15H 0.35O 0.64H 0.78M 0.99A 1.1M 1.27A 1.44H 1.57A 1.73M 1.98O 2.21H'],
  rook: [9.78,11.66,1.93,'0.07A 0.25H 0.43E 0.55H 0.66E 0.77M 0.91A 1.07H 1.22O 1.4H'],
  bishop: [9.78,11.66,2.7,'0.19H 0.4A 0.65H 0.83M 1.02E 1.14H 1.28O 1.43M 1.55A 1.72M 1.86E 2.05O 2.21M'],
  knight: [9.78,11.66,1.8,'0.12M 0.28A 0.42H 0.52M 0.77A 0.97E'],
  mate: [14.01,18,4,'0.23O 0.41E 0.62M 0.82A 1.09E 1.31H'],
  win: [2.65,4.39,2.15,'0.1A 0.22H 0.32A 0.55H 0.7M 0.92O 1.12H 1.34A 1.51E 1.73M'],
  draw: [0,1.14,2,'0.25A 0.36H 0.53E 0.67H 0.77E 0.91M 1.12A 1.4E'],
  loss: [4.39,6.19,1.83,'0.18E 0.41O 0.56H 0.72A 0.93M 1.11E 1.3H'],
  intro: [18,20.1,2.1,''],
};
const shapes = { O:[.76,1], M:[0,0], A:[1,0], E:[.6,0], H:[.26,.21] };
const lerp = (x,y,f) => x+(y-x)*f;
const table = [];
const cuts = [];
for (const [name,[start,end,duration,score]] of Object.entries(tracks)) {
  const count = Math.round(fps*duration);
  const samples = score ? execFileSync('ffmpeg',['-v','error','-i',join(output,'voice',name+'.mp3'),
    '-ac','1','-ar','12000','-f','f32le','pipe:1']) : Buffer.alloc(0);
  const pcm = new Float32Array(samples.buffer,samples.byteOffset,samples.length/4);
  const keys = [[-.05,0,0],...Array.from(score.matchAll(/([\d.]+)([A-Z])/g),
    ([,time,letter]) => [Number(time),...shapes[letter]]),[duration,0,0]];
  const power = Array.from({length:count},(_,frame)=>{
    const segment = pcm.subarray(Math.max(0,400*frame-220),400*frame+620);
    return Math.sqrt(segment.reduce((sum,x)=>sum+x*x,0)/(segment.length||1));
  });
  const peak = Math.max(.001,...power);
  cuts.push({name,first:table.length,count});
  for(let i=0;i<count;i++) {
    const t=i/fps;
    const k=keys.findIndex(([at])=>at>t);
    const [a,x,y]=keys[k-1], [b,u,v]=keys[k];
    const f=(t-a)/(b-a);
    const energy=(power[i]*2+(power[i-1]||0)+(power[i+1]||0))/(4*peak);
    const strength=Math.min(1,Math.sqrt(energy*7));
    const jaw=(lerp(x,u,f)*.72+Math.sqrt(energy)*.48)*strength;
    const round=lerp(y,v,f)*strength;
    const body = name==='mate' ? (t<1.65 ? t*.71 : lerp(1.1715,3.984,(t-1.65)/2.35)) : (end-start)*i/count;
    table.push([start+body,Math.min(1,jaw),round,score?1:0].map(n=>n.toFixed(4)).join(','));
  }
}
const script = readFileSync(join(project,'King.luau'),'utf8')
  .replace('-- VOICE_TIMELINE', 'local i=math.min(math.floor(self.time*30+.5),#timeline/4-1)*4+1\n    t=timeline[i]')
  .replace('-- VOICE_POSE','a.aperture=timeline[i+1];a.roundness=timeline[i+2];a.speaking=timeline[i+3]>0')
  .replace('(self.time+dt)%20.1','self.time+dt');
try {
  for(const file of ['scene.rml','rive.yaml']) copyFileSync(join(project,file),join(temp,file));
  writeFileSync(join(temp,'King.luau'),'local timeline={\n'+table.join(',\n')+'}\n'+script);
  writeFileSync(join(temp,'frames.txt'),table.map((_,i)=>(i?'advance 2\n':'')+'screenshot r'+i+'.png').join('\n'));
  execFileSync('rive',[temp,'--commands=frames.txt'],{cwd:temp,stdio:['ignore','ignore','inherit']});
  mkdirSync(join(output,'speech'),{recursive:true});
  for (const {name,first,count} of cuts) {
    const rows=Math.ceil(count/8);
    const filter='format=rgba,colorkey=0x132126:0.014:0.075,scale=224:210:flags=lanczos,format=bgra';
    const intro=name==='intro';
    execFileSync('ffmpeg',['-v','error','-y','-framerate','30','-start_number',String(first),'-i',join(temp,'r%d.png'),
      '-vf',intro?filter:filter+',tile=8x'+rows+':nb_frames='+count+':color=black@0',
      '-frames:v',intro?String(count):'1','-c:v',intro?'libwebp_anim':'libwebp','-loop','1','-quality','82',
      join(output,'speech',name+'.webp')]);
    console.log(name,count);
  }
} finally {
  rmSync(temp,{recursive:true,force:true});
}
