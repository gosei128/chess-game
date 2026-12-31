// node design/reward-icons.mjs streak | diamond
import { mkdirSync, writeFileSync } from 'node:fs';
import { group, shape, tracks, format } from './rive-vector.mjs';

const kind = process.argv[2];
if (!['streak', 'diamond'].includes(kind)) throw Error('Specify streak or diamond');
const fire = kind === 'streak';

function polygon(name, color, points) {
  const path = points.slice(0,2);
  for (let i=2; i<points.length; i+=2) {
    const next = points.slice(i,i+2);
    path.push(...path.slice(-2), ...next, ...next);
  }
  return shape(name,color,path);
}
function glint(color, radius) {
  const star = [0,-10, 1,-3,2,-1,9,0, 2,1,1,3,0,10,
    -1,3,-2,1,-9,0, -2,-1,-1,-3,0,-10];
  return shape('Light',color,star.map(v=>v*radius/10));
}
function flame() {
  // Each color layer rocks around the same low anchor, with a slight phase lag.
  const silhouette = [
    63,120, 23,120,4,79,27,48, 30,43,35,38,41,34,
    41,46,44,51,47,52, 42,30,62,23,55,6,
    75,9,94,32,91,55, 95,52,99,44,99,38,
    126,72,110,120,63,120
  ];
  const body = [
    shape('Burnt orange rim','A93112',silhouette),
    shape('Tangerine', [58,15,55,114,'FF8726','F34213'],[
      63,114, 29,114,13,80,32,52, 34,50,35,49,36,48,
      37,57,45,65,54,66, 45,42,66,32,63,15,
      80,23,90,45,82,69, 91,66,97,60,100,54,
      112,80,102,114,63,114
    ]),
    shape('Sunny side','FFB01F',[
      66,111, 39,112,26,90,35,68, 38,77,45,79,49,80,
      44,63,69,57,65,34, 82,47,86,65,82,79, 88,77,92,70,93,66,
      102,92,86,111,66,111
    ]),
    group('Hearth',[
      shape('Lemon', [0,-42,0,2,'FFEB49','FFF78D'],[
        0,0, -20,-1,-25,-18,-15,-33, -13,-28,-10,-26,-9,-25,
        -9,-33,1,-38,0,-50, 11,-42,20,-27,19,-16, 18,-5,10,0,0,0
      ])
    ],{scaleY:[[0,.6],[17,1.08],[31,.86],[54,1],[60,1],[83,.74],[105,1.05],[132,.85],[157,1.08],[180,1]],
       rotation:[[60,0],[90,.1],[120,-.08],[150,.05],[180,0]]},{x:64,y:110}),
    shape('Highlight','FFFDF1',[64,107, 53,106,56,96,66,86, 67,94,72,96,72,101, 72,105,68,107,64,107])
  ];
  return group('Fire',body,{}, {x:-64,y:-67});
}

function jewel() {
  return group('Brilliant cut',[
    polygon('Cobalt bezel','123888',[5,49,30,17,98,17,123,49,123,56,68,115,60,115,5,56]),
    polygon('Pavilion',[0,50,0,105,'21C7FF','1554E6'],[13,51,115,51,64,108]),
    polygon('Left facet','0C88F9',[12,51,44,51,64,108]),
    polygon('Right facet','174AD8',[116,51,84,51,64,108]),
    polygon('Prism','6BE9FF',[41,50,86,50,64,105]),
    polygon('Center facet',[55,53,64,96,'27CDFF','1680FE'],[48,54,80,54,64,103]),
    polygon('Crown','54DEFF',[12,51,33,24,95,24,116,51]),
    polygon('Left table','BDFFFF',[12,51,33,24,43,51]),
    polygon('Blue fire','149CFF',[33,24,64,24,43,51]),
    polygon('Skylight','B7FFFF',[43,51,64,24,85,51]),
    polygon('Right table','32AFFF',[64,24,95,24,85,51]),
    polygon('Right edge','1672F2',[95,24,116,51,85,51]),
    polygon('Ice edge','D0FFFF',[12,50,116,50,112,54,16,54]),
    polygon('Reflection','FFFFFF',[21,44,34,27,38,32,28,44])
  ],{}, {x:-64,y:-67});
}

const accents = [];
if (fire) {
  for (const [x,y,r,delay] of [[14,29,9,2],[92,12,7,5],[111,32,9,0],[28,16,6,8],[113,92,7,5],[10,79,6,6]]) {
    const flicker = [[0,0],[9+delay,0],[18+delay,1],[41+delay,0]];
    accents.push(group('Ember',[glint(delay%2 ? 'F54F12':'FFAE09',r)], {
      scaleX:flicker,scaleY:flicker,x:[[9,64],[22+delay,x],[42+delay,x+5]],
      y:[[9,78],[22+delay,y],[42+delay,y-13]]
    },{scaleX:0,scaleY:0}));
  }
} else {
  for (const [x,y,r,d] of [[30,35,18,0],[94,46,13,14]]) {
    const shine=[[0,0],[9+d,0],[18+d,1],[35+d,0],[90+d,0],[102+d,1],[121+d,0]];
    accents.push(group('Glint',[glint('FFFFFF',r)],{scaleX:shine,scaleY:shine,
      rotation:[[9,0],[48,1.55],[90,0],[138,1.55]]},{x,y,scaleX:0,scaleY:0}));
  }
}
const icon=group('Pop',[fire ? flame() : jewel()],{
  scaleX:[[0,.78],[7,1.07],[16,.93],[25,1.05],[37,.97],[53,1],[60,1],[94,.96],[123,1],[155,.98],[180,1]],
  scaleY:[[0,.8],[7,.68],[16,1.075],[25,.94],[37,1.02],[53,1],[60,1],[87,fire?.91:1],[112,1],[149,fire?.94:1],[180,1]],
  y:[[0,74],[7,81],[16,65],[25,70],[37,66],[53,67],[60,67],[89,70],[123,67],[150,69],[180,67]],
  rotation:[[0,0],[8,-.18],[17,.1],[27,-.08],[48,0],[60,0],[89,.05],[120,-.04],[156,.04],[180,0]]
},{x:64,y:67});
const rml=`<Rive version="1" kind="fragment">
<Artboard name="${kind}" width="128" height="128" defaultStateMachineId="0:3">
${accents.join('\n')}
${icon}
<LinearAnimation name="Celebrate" id="0:2" duration="180" fps="60">
${tracks.join('\n')}
</LinearAnimation>
<StateMachine name="Play" id="0:3">
<StateMachineLayer name="Icon">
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
const dir=new URL('./'+kind+'/rive/',import.meta.url);
mkdirSync(dir,{recursive:true});
writeFileSync(new URL('scene.rml',dir),format(rml));
writeFileSync(new URL('rive.yaml',dir),'name: '+kind+'\nmain: '+kind+'\n');
