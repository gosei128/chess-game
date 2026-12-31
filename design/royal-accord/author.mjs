// Author the hand silhouettes, Bézier handles and motion as native Rive objects.
// Run with Node from any directory. Coordinates use the reference's 1344px width.
import { writeFileSync } from 'node:fs';

import { group, shape, tracks, format, round } from '../rive-vector.mjs';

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
function hand(right, grip = true) {
  const contour = (name, color, open, closed) => shape(name, color, open, grip ? closed : null);
  const skin = right ? coral : peach;
  const crease = right ? 'DF7666' : 'EB907A';
  // The answering thumb wraps OVER the other hand, with the palm behind it.
  const palm = contour('Palm and extended fingers', skin, [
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
  const underside = contour('Heel of palm',right?'EC8973':'F4AA94',[
    300,329, 291,384,290,454,313,472, 351,509,394,513,443,518,
    473,522,540,548,566,534, 560,565,499,546,464,539,
    410,529,379,543,321,504, 313,499,303,499,286,497, 273,454,276,384,300,329
  ],[
    300,329, 290,384,294,454,315,465, 363,494,391,487,447,508,
    472,519,512,551,539,537, 523,569,491,544,455,528,
    418,509,385,508,325,495, 313,495,300,498,286,497, 273,454,276,384,300,329
  ]);
  const details = [
    contour('Index fold',crease, [600,396, 576,390,492,388,501,377, 507,370,580,386,600,396],
      [653,430, 617,414,558,369,566,365, 572,360,632,412,653,430]),
    contour('Middle fold',crease,[600,458, 565,451,488,441,495,433, 498,425,572,444,600,458],
      [605,474, 576,461,529,423,534,417, 541,412,587,459,605,474]),
    contour('Ring fold',crease,[548,505, 531,503,474,491,477,484, 481,477,537,498,548,505],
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
const approach = [[0,-395],[19,9],[36,0],[49,36],[65,150],[144,150,'hold'],[150,0],[240,0],[300,6],[360,0]];
const answer = [[0,1720],[6,1720],[27,1337],[36,1344],[49,1280],[65,1194],[144,1194,'hold'],[150,1344],[240,1344],[300,1356],[360,1344]];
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
     [150,280],[240,280],[300,273],[360,280]],
  rotation:[[36,0],[64,-.018],[75,.028],[88,-.035],[101,.021],[113,-.016],[127,0],[240,0],[300,.011],[360,0]],
  opacity:[[0,1,'hold'],[150,0,'hold'],[240,1]]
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

// A separate open-palm rig puts orange in front for the slap. The cuff
// follows the forearm, while the palm can whip around the wrist independently.
// Each key is frame, wrist x/y, forearm angle, wrist bend, palm width/height.
function slapArm(right, poses) {
  const channel = index => poses.map(([frame, ...pose]) => [
    frame, pose[index], frame >= 167 && frame < 171 ? 'linear' : 'cubic'
  ]);
  const pivot = {x:-290, y:-410};
  const fabric = group('Forearm', [sleeve(right)], {}, pivot);
  const palm = group('Wrist', [
    group('Open palm', [shape('Thumb',right ? coral : peach,raised), hand(right,false)], {}, pivot)
  ], {rotation:channel(3), scaleX:channel(4), scaleY:channel(5)});
  return group(right ? 'Swat' : 'Double take', [fabric,palm],
    {x:channel(0), y:channel(1), rotation:channel(2)}, {scaleX:right ? -1 : 1});
}

const swat = slapArm(true, [
  [150,1054,312, 0,0,1,1],
  [156,1017,333,-.04,.04,1,1],
  [165,1153,282,.17,-.14,.94,1],
  [167,1142,276,.17,-.12,.96,1],
  [169,1015,248,.11,-.07,1.07,.95],
  [171,843,259,-.04,.05,1.12,.90],
  [173,836,266,-.045,.05,1.09,.88],
  [179,750,334,-.13,.10,1.01,1.02],
  [188,906,292,.025,-.03,.98,1],
  [196,866,322,-.02,.03,1,1],
  // A smaller fake-out sends the returning fingertips scurrying away.
  [205,960,283,.16,-.11,.98,1],
  [211,786,312,-.04,.03,1.04,.98],
  [219,947,298,.015,-.035,1,1],
  [228,999,314,0,0,1,1]
]);
const recoil = slapArm(false, [
  [150,290,312,0,0,1,1],
  [165,320,304,-.02,-.04,1,1],
  [169,335,297,-.03,-.05,1,1],
  [171,301,326,.08,.12,.90,.88],
  [173,298,331,.08,.12,.90,.88],
  [179,15,438,.27,.28,1.08,.91],
  [186,-193,402,.20,-.09,1,1],
  [195,-80,349,-.05,-.12,.99,1],
  [202,-120,395,.10,.12,1,1],
  [208,-102,372,.03,-.04,1,1],
  [220,-464,420,.04,-.12,1,1]
]);

// The impact holds for two frames, then breaks into flying stars.
function points(count, outer, inner) {
  const path = [];
  for (let i=0; i<=count*2; i++) {
    const a = i * Math.PI/count - Math.PI/2;
    const r = i%2 ? inner : outer;
    const x = round(Math.cos(a)*r), y = round(Math.sin(a)*r);
    if (i) path.push(...path.slice(-2),x,y);
    path.push(x,y);
  }
  return path;
}
const flashScale = [[169,0],[172,1],[175,.88],[181,0]];
const flash = group('Smack', [
  shape('Burst edge','FF8C1D',points(11,224,130)),
  shape('Lemon burst','FFDE42',points(11,198,114)),
  shape('Core','FFF5AF',points(11,135,80))
], {scaleX:flashScale,scaleY:flashScale,rotation:[[169,-.14],[181,.14]]}, {x:495,y:273});
const stars = [
  [346,114,204,170,32], [521,90,410,200,41], [644,157,590,220,23],
  [375,414,312,492,24], [621,422,536,489,29]
].map(([x,y,endX,endY,size], i) => {
  const out = 195+i*2;
  const pop = [[171,0],[178+i,1],[out,0]];
  return group('Seeing stars',[
    shape('Rim','EB8716',points(5,size,size*.55)),
    shape('Star','FFDA32',points(5,size*.76,size*.40))
  ],{
    x:[[171,491],[179+i,x],[out,endX]],
    y:[[171,265],[179+i,y],[out,endY]],
    rotation:[[171,0],[out,i%2 ? 4 : -4]], scaleX:pop,scaleY:pop
  });
});
const slap = group('Decline', [flash,recoil,swat,...stars],
  {opacity:[[0,0,'hold'],[150,1,'hold'],[240,0]]}, {opacity:0});

const scene = `<Rive version="1" kind="fragment">
<Artboard width="1344" height="560" name="Royal Accord" defaultStateMachineId="0:3">
${sparks.join('\n')}
${slap}
${shake}
<LinearAnimation name="Agreement" id="0:2" duration="360" fps="60">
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
writeFileSync(new URL('./rive/scene.rml',import.meta.url),format(scene));

