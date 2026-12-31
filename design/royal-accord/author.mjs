// Author the hand silhouettes, Bézier handles and motion as native Rive objects.
// Run with Node from any directory. Coordinates use the reference's 1344px width.
import { writeFileSync } from 'node:fs';

let nextId = 10;
const tracks = [];
const round = n => +n.toFixed(4);
const tag = (type, attrs, body = '') => {
  const fields = Object.entries(attrs).map(([k, v]) => ` ${k}="${v}"`).join('');
  return body ? `<${type}${fields}>\n${body}\n</${type}>` : `<${type}${fields} />`;
};
const ease = '<CubicEaseInterpolator x1=".36" y1="0" x2=".38" y2="1" />';
function animated(type, attrs, keys, body) {
  const id = '0:' + nextId++;
  const channels = Object.entries(keys).map(([property, frames]) => {
    const keyframes = frames.map(([frame, value, mode = 'cubic'], i) => {
      const interpolationType = i === frames.length - 1 ? 'hold' : mode;
      return tag('KeyFrameDouble', { frame, value: round(value), interpolationType },
        interpolationType === 'cubic' ? ease : '');
    });
    return tag('KeyedProperty', { property }, keyframes.join('\n'));
  });
  if (!channels.length) return tag(type, attrs, body);
  tracks.push(tag('KeyedObject', { objectId: id }, channels.join('\n')));
  return tag(type, { ...attrs, id }, body);
}

// Rive places the frontmost child first. Author each group back to front.
function group(name, children, keys = {}, attrs = {}) {
  return animated('Node', { name, ...attrs }, keys, children.reverse().join('\n'));
}
function paint(color) {
  if (typeof color === 'string') return tag('SolidColor', { colorValue: 'FF' + color });
  const [startX, startY, endX, endY, a, b] = color;
  return tag('LinearGradient', { startX, startY, endX, endY },
    [a,b].map((hex, position) => tag('GradientStop', {colorValue:'FF' + hex, position})).join('\n'));
}

// Each contour starts with a point followed by cubic segments. Convert the
// control points to Rive's local handle angles and lengths, including the seam.
function vertices(path) {
  const [x, y, ...coords] = path;
  const points = [{x, y}];
  if (coords.length % 6) throw Error('Incomplete curve');
  for (let i = 0; i < coords.length; i += 6) {
    const [a,b,c,d,x,y] = coords.slice(i, i+6);
    const p = points.at(-1);
    p.outRotation = Math.atan2(b-p.y, a-p.x);
    p.outDistance = Math.hypot(b-p.y, a-p.x);
    const q = x === points[0].x && y === points[0].y ? points[0] : {x,y};
    q.inRotation = Math.atan2(d-y, c-x);
    q.inDistance = Math.hypot(d-y, c-x);
    if (q !== points[0]) points.push(q);
  }
  return points;
}

function shape(name, color, open, closed) {
  const end = closed && vertices(closed);
  const start = vertices(open);
  if (end && start.length !== end.length) throw Error(name + ' point count');
  const points = start.map((point, i) => {
    const keys = {};
    const attrs = {};
    for (const [prop, from] of Object.entries(point)) {
      attrs[prop] = round(from);
      if (!end) continue;
      let to = end[i][prop];
      if (!Number.isFinite(to)) throw Error(name + ' handle mismatch');
      if (prop.endsWith('Rotation')) {
        const delta = to-from;
        to = from + Math.atan2(Math.sin(delta), Math.cos(delta));
      }
      if (Math.abs(from-to) > .001)
        keys[prop] = [[47,from],[65,to],[144,to,'hold'],[150,from]];
    }
    return animated('CubicDetachedVertex', attrs, keys);
  });
  return tag('Shape', {name}, tag('PointsPath', {isClosed:'true'}, points.join('\n')) +
    '\n' + tag('Fill', {}, paint(color)));
}

function sleeve(right) {
  const base = right ? 'E96828' : 'ECB334';
  const shade = right ? 'D45521' : 'DD9424';
  const deep = right ? 'BD451E' : 'CC8221';
  return group(right ? 'Tangerine' : 'Saffron', [
    shape('Sleeve', [0,252,50,521,right?'F47832':'F6BF42',base], [
      -500,221, -162,210,32,242,115,260, 142,266,204,249,242,299,
      280,297,308,303,314,316, 303,378,307,440,309,498,
      304,527,283,525,228,517, 171,569,118,528,45,542,
      -168,550,-240,574,-500,566]),
    shape('Underside',shade,[
      -500,476, -285,471,121,471,143,481, 181,478,194,466,204,451,
      249,473,278,461,307,447, 309,470,311,492,309,498,
      304,527,283,525,228,517, 171,569,118,528,45,542,
      -168,550,-240,574,-500,566]),
    shape('Cuff seam',deep,[230,312, 187,368,195,482,220,506,
      231,514,210,473,211,425, 211,356,239,302,230,312]),
    shape('Cuff lining',deep,[305,312, 274,349,269,480,289,505,
      305,525,338,334,305,312]),
  ]);
}

const peach = [481,285,428,537,'FFCCB3','FFBFA8'];
const coral = [398,283,540,506,'F7A68D','F59A82'];
function hand(right) {
  const skin = right ? coral : peach;
  const crease = right ? 'DF7666' : 'EB907A';
  // The answering thumb wraps OVER the other hand, with the palm behind it.
  const palm = shape('Palm and extended fingers', skin, [
    300,329, 324,329,320,325,338,305, 365,272,426,268,453,310,
    498,322,583,325,617,344, 644,359,637,396,600,396,
    631,401,657,407,648,438, 644,455,628,461,600,458,
    636,469,627,515,588,509, 576,508,559,506,548,505,
    579,515,572,558,526,551, 491,547,466,536,442,536,
    388,535,356,526,321,504, 313,499,303,499,286,497,
    273,454,276,384,300,329
  ], right ? [
    300,329, 324,329,318,325,348,308, 386,286,463,235,525,257,
    582,271,636,294,658,328, 678,354,665,371,652,388,
    672,404,677,424,658,443, 649,455,630,460,614,458,
    632,482,613,508,588,509, 576,508,559,506,548,505,
    569,523,539,567,507,554, 482,546,447,531,418,525,
    388,518,367,519,318,499, 311,496,301,498,286,497,
    273,454,276,384,300,329
  ] : [
    300,329, 324,327,338,308,365,292, 410,264,460,238,524,263,
    584,294,637,343,686,380, 714,401,693,449,653,430,
    678,450,666,476,649,484, 632,492,621,484,605,474,
    633,503,599,539,570,524, 557,517,547,509,537,502,
    562,526,535,562,504,550, 479,541,450,523,420,514,
    383,504,355,496,325,495, 313,495,300,498,286,497,
    273,454,276,384,300,329
  ]);
  const underside = shape('Heel of palm',right?'EC8973':'F4AA94',[
    300,329, 291,384,290,454,313,472, 351,509,394,513,443,518,
    473,522,540,548,566,534, 560,565,499,546,464,539,
    410,529,379,543,321,504, 313,499,303,499,286,497, 273,454,276,384,300,329
  ],[
    300,329, 290,384,294,454,315,465, 363,494,391,487,447,508,
    472,519,512,551,539,537, 523,569,491,544,455,528,
    418,509,385,508,325,495, 313,495,300,498,286,497, 273,454,276,384,300,329
  ]);
  const details = [
    shape('Index fold',crease, [600,396, 576,390,492,388,501,377, 507,370,580,386,600,396],
      [653,430, 617,414,558,369,566,365, 572,360,632,412,653,430]),
    shape('Middle fold',crease,[600,458, 565,451,488,441,495,433, 498,425,572,444,600,458],
      [605,474, 576,461,529,423,534,417, 541,412,587,459,605,474]),
    shape('Ring fold',crease,[548,505, 531,503,474,491,477,484, 481,477,537,498,548,505],
      [537,502, 518,494,491,476,495,471, 499,467,528,493,537,502])
  ];
  if (right) details.push(
    shape('Palm line',crease,[436,342, 441,338,441,389,489,402,
      493,404,493,411,486,409, 445,400,429,343,436,342]),
    ...[0,1,2].map(i => {
      const x = [500,494,478][i], y = [376,432,481][i];
      return shape('Knuckle line',crease,[x-1,y-17,x+6,y-18,x+8,y+21,x+1,y+18,x-4,y+17,x-8,y-15,x-1,y-17]);
    })
  );
  return group('Hand',[palm,underside,...details]);
}

const raised = [325,322, 357,266,399,283,441,215, 452,196,480,202,485,225,
  493,267,463,283,449,310, 460,328,398,361,325,322];
const nearThumb = shape('Offering thumb',peach,raised,[
  325,322, 361,293,410,273,465,238, 491,222,539,219,565,252,
  586,282,552,285,517,294, 470,312,395,356,325,322
]);
const farThumb = shape('Answering thumb',coral,raised,[
  325,323, 390,287,476,227,513,242, 538,252,624,305,604,337,
  573,383,520,329,483,319, 445,312,402,379,325,323
]);

// Open hands slide in on different beats. Each returns to the same pose at
// the start of the accept, decline and breathing sections for clean seeks.
const approach = [[0,-395],[19,9],[36,0],[49,36],[65,150],[144,150,'hold'],[150,0],[158,10],[187,-466],[202,-490,'hold'],[210,0],[270,6],[330,0]];
const answer = [[0,1720],[6,1720],[27,1337],[36,1344],[49,1280],[65,1194],[144,1194,'hold'],[150,1344],[163,1400],[188,1820],[202,1834,'hold'],[210,1344],[270,1356],[330,1344]];
const mirror = {x:1344, scaleX:-1};
const far = group('Responder', [sleeve(true),hand(true)],{x:answer},mirror);
const near = group('Offerer',[sleeve(false),nearThumb,hand(false)],{x:approach});
const thumb = group('Wrap', [
  group('Contact shade',[
    shape('Shadow','E58671',[494,325, 538,375,588,384,605,339,
      615,318,557,265,504,265, 477,264,478,307,494,325])
  ],{opacity:[[0,0],[55,0],[65,.63],[144,.63,'hold'],[150,0]]},{opacity:0}),
  farThumb,
],{x:answer},mirror);

function finger(x,y,length,angle) {
  return group('Curled finger',[
    shape('Finger shade','DB7866',[-26,0, -24,-34,24,-35,27,0,
      29,15,28,length-13,25,length, 18,length+32,-22,length+31,-26,length,
      -29,length-14,-28,10,-26,0]),
    shape('Finger',[0,0,14,length+18,'FFB399','F59880'],[-24,0, -24,-33,22,-35,24,0,
      26,14,25,length-10,22,length, 14,length+24,-19,length+24,-22,length,
      -25,length-12,-26,10,-24,0])
  ], {}, {x,y,rotation:angle});
}
const fingers = group('Closing fingers',[
  finger(-76,-40,39,.58),finger(-38,-32,56,.59),finger(2,-19,61,.59),finger(39,6,49,.60)
],{
  x:[[53,682],[65,600],[144,600,'hold'],[150,682]],
  y:[[53,532],[65,466],[144,466,'hold'],[150,532]],
  scaleY:[[53,.16],[65,1],[144,1,'hold'],[150,.16]],
  opacity:[[0,0],[54,0],[59,1],[144,1,'hold'],[150,0]]
},{opacity:0});
const shake = group('Handshake', [
  group('Hands',[far,near,thumb,fingers],{},{x:-672,y:-378})
],{
  y:[[0,303],[25,276],[36,280],[49,274],[64,287],[75,235],[88,322],[101,251],[113,301],[126,277],[140,280],
     [150,280],[162,266],[187,343],[202,343,'hold'],[210,280],[270,273],[330,280]],
  rotation:[[36,0],[64,-.018],[75,.028],[88,-.035],[101,.021],[113,-.016],[127,0],[150,0],[185,.03],[210,0],[270,.011],[330,0]]
},{x:672,y:280});

const sparks = [];
for (const [x,y,s,delay] of [[525,102,22,2],[667,57,34,0],[804,98,19,5],[450,149,14,6],[876,137,12,8]]) {
  const pop = [[0,0],[61+delay,0],[71+delay,1],[87+delay,0]];
  sparks.push(group('Glint',[
    shape('Gleam','F4AB19',[0,-s, s*.13,-s*.23,s*.18,-s*.1,s*.78,0,
      s*.18,s*.1,s*.13,s*.23,0,s, -s*.13,s*.23,-s*.18,s*.1,-s*.78,0,
      -s*.18,-s*.1,-s*.13,-s*.23,0,-s])
  ], {y:[[61+delay,y+71],[87+delay,y-32]],scaleX:pop,scaleY:pop}, {x,y,scaleX:0,scaleY:0}));
}

const scene = `<Rive version="1" kind="fragment">
<Artboard width="1344" height="560" name="Royal Accord" defaultStateMachineId="0:3">
${sparks.join('\n')}
${shake}
<LinearAnimation name="Agreement" id="0:2" duration="330" fps="60">
${tracks.join('\n')}
</LinearAnimation>
<StateMachine name="Draw" id="0:3">
<StateMachineLayer name="Response">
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
let indent = 0;
const rml = scene.split('\n').map(line => {
  if (line.startsWith('</')) indent--;
  const out = '  '.repeat(indent) + line;
  if (!line.startsWith('</') && !line.endsWith('/>')) indent++;
  return out;
}).join('\n');
writeFileSync(new URL('./rive/scene.rml',import.meta.url),rml+'\n');

