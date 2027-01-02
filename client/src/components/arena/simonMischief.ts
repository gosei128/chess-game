// Shared vector artwork for the two Rive artboards and the cropped tutor on the board.
// Positions are in the original 864 x 1152 illustration space.
import type { Prank } from '../../lib/kingReactions';
export const duration = 2.8;

// Each segment has its own attack and release. Held values give the joke time to read.
function ramp(t: number, a: number, b: number) {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
function beat(t: number, a: number, b: number, c: number, d: number) {
  return ramp(t, a, b) - ramp(t, c, d);
}

export function acting(action: Prank, t: number) {
  const laugh = action === 'bellyLaugh';
  const inhale = beat(t, 0.08, 0.235, 0.25, 0.39);
  const burst = (s: number) =>
    laugh
      ? beat(s, 0.25, 0.395, 0.46, 0.68) +
        0.77 * beat(s, 0.645, 0.735, 0.79, 0.965) +
        0.55 * beat(s, 0.94, 1.03, 1.055, 1.27) +
        0.84 * beat(s, 1.39, 1.51, 1.58, 1.85)
      : 0;
  const lean = (s: number) => (laugh ? beat(s, 0.235, 0.49, 1.62, 2.26) : 0);
  const chuckle = burst(t);
  const laughPose = lean(t);
  const tease = laugh ? 0 : beat(t, 0.23, 0.54, 1.52, 1.95);
  const tug = laugh ? 0 : beat(t, 0.54, 0.655, 1.44, 1.69);
  const flick = laugh
    ? 0
    : beat(t, 0.64, 0.735, 0.76, 0.91) -
      0.62 * beat(t, 0.91, 1.04, 1.08, 1.25) +
      0.34 * beat(t, 1.22, 1.35, 1.37, 1.51);
  const recover = beat(t, 1.81, 2.13, 2.15, 2.59);
  const bounce = laugh ? 0 : beat(t, 0.28, 0.41, 0.45, 0.62) - 0.55 * beat(t, 0.61, 0.71, 0.74, 0.9);
  return {
    inset: 0,
    inhale,
    chuckle,
    laughPose,
    tease,
    tug,
    flick,
    angle: -0.5 * laughPose - 0.085 * chuckle + 0.06 * inhale + 0.04 * recover + 0.065 * bounce - 0.028 * tug,
    dx: -49 * laughPose - 14 * chuckle + 9 * inhale + 8 * tug,
    dy: 29 * inhale - 14 * laughPose - 27 * chuckle + 9 * recover - 18 * bounce + 6 * tug,
    crown: 0.17 * (laughPose - lean(t - 0.065)) + 0.066 * (chuckle - burst(t - 0.08)) - 0.09 * bounce,
    drag: 17 * (chuckle - burst(t - 0.085)) + 10 * (beat(t, 0.1, 0.27, 0.31, 0.48) - inhale) + 8 * bounce,
    blink: beat(t, 10 / 60, 13 / 60, 0.25, 20 / 60) + beat(t, 1.91, 2.005, 2.035, 2.155),
    look: beat(t, 0.015, 0.11, 0.42, 0.63) - 0.52 * beat(t, 1.51, 1.68, 1.77, 1.94),
    squint: laugh ? beat(t, 0.225, 0.32, 1.89, 2.03) : 0,
    jaw: laugh ? 0.52 * beat(t, 0.265, 0.425, 1.69, 2.02) + 0.54 * chuckle : 0,
    teeth: laugh ? beat(t, 0.30, 0.40, 1.74, 1.84) : 0,
    point: laugh ? beat(t, 0.32, 0.57, 1.59, 2.12) : 0,
    finger: laugh ? 0 : beat(t, 0.18, 0.51, 1.56, 1.97),
    tongue: laugh ? 0 : beat(t, 0.545, 0.68, 1.42, 1.65) + 0.15 * flick,
    tears: laugh ? beat(t, 0.39, 0.53, 1.57, 1.87) : 0,
    spray: laugh ? beat(t, 0.45, 0.92, 1.12, 1.68) : 0,
    marks: burst(t - 0.035),
  };
}
type Acting = ReturnType<typeof acting>;
type Transform = [number, number, number?, number?, number?];
export type Part =
  | { name: string; color: string; path: number[] }
  | {
      name: string;
      parts: Part[];
      move: (p: Acting) => Transform;
    };
const skin = 'fa978f',
  blush = 'fb687b',
  hair = '60043e',
  curl = '480031',
  blue = '3483dd',
  sleeve = '2373c8',
  sash = '185caa',
  crease = 'e97d77',
  milk = 'ffffff',
  water = 'a7e3fa';

function shape(name: string, color: string, ...path: number[]): Part {
  return { name, color, path };
}
function oval(name: string, color: string, x: number, y: number, w: number, h = w) {
  const a = w * 0.552285,
    b = h * 0.552285;
  return shape(
    name,
    color,
    x - w,
    y,
    x - w,
    y - b,
    x - a,
    y - h,
    x,
    y - h,
    x + a,
    y - h,
    x + w,
    y - b,
    x + w,
    y,
    x + w,
    y + b,
    x + a,
    y + h,
    x,
    y + h,
    x - a,
    y + h,
    x - w,
    y + b,
    x - w,
    y,
  );
}
function joint(name: string, move: (p: Acting) => Transform, ...parts: Part[]): Part {
  return { name, move, parts };
}
function bar(name: string, color: string, x: number, y: number, length: number, width: number, angle = 0) {
  const r = width / 2,
    a = r * 0.552285;
  return joint(
    name,
    () => [x, y, angle],
    shape(
      'Contour',
      color,
      0,
      -r,
      0,
      -r,
      length,
      -r,
      length,
      -r,
      length + a,
      -r,
      length + r,
      -a,
      length + r,
      0,
      length + r,
      a,
      length + a,
      r,
      length,
      r,
      length,
      r,
      0,
      r,
      0,
      r,
      -a,
      r,
      -r,
      a,
      -r,
      0,
      -r,
      -a,
      -a,
      -r,
      0,
      -r,
    ),
  );
}
function arc(name: string, color: string, x: number, y: number, angle: number, scale: number) {
  return joint(
    name,
    () => [x, y, angle, scale, scale],
    shape(
      'Arc',
      color,
      -28, 9,
      -30, -27, 30, -27, 28, 9,
      28, 17, 18, 17, 18, 9,
      18, -13, -18, -13, -18, 9,
      -18, 17, -28, 17, -28, 9,
    ),
  );
}

const crown = joint(
  'Crown',
  (p) => [0, -196 + p.drag, p.crown],
  shape(
    'Gold',
    'ffc300',
    -116, 21,
    -116, 21, -154, -109, -154, -109,
    -159, -124, -151, -129, -141, -131,
    -141, -131, -104, -142, -104, -142,
    -94, -145, -88, -141, -85, -132,
    -85, -132, -74, -99, -74, -99,
    -63, -101, -51, -103, -40, -104,
    -40, -104, -40, -140, -40, -140,
    -40, -151, -34, -155, -26, -155,
    -26, -155, 26, -155, 26, -155,
    34, -155, 40, -151, 40, -140,
    40, -140, 40, -104, 40, -104,
    51, -103, 63, -101, 74, -99,
    74, -99, 85, -132, 85, -132,
    88, -141, 94, -145, 104, -142,
    104, -142, 141, -131, 141, -131,
    151, -129, 159, -124, 154, -109,
    154, -109, 116, 21, 116, 21,
    56, 58, -56, 58, -116, 21,
  ),
  shape(
    'Rim',
    'ffa609',
    -123, -5,
    -44, -34, 44, -34, 123, -5,
    123, -5, 110, 36, 110, 36,
    52, 57, -52, 57, -110, 36,
    -110, 36, -123, -5, -123, -5,
  ),
  joint(
    'Emerald',
    () => [0, -71, 0.7854],
    shape(
      'Jewel',
      '20cdb7',
      -20, -15,
      -20, -20, -15, -20, -15, -20,
      -15, -20, 15, -20, 15, -20,
      20, -20, 20, -15, 20, -15,
      20, -15, 20, 15, 20, 15,
      20, 20, 15, 20, 15, 20,
      15, 20, -15, 20, -15, 20,
      -20, 20, -20, 15, -20, 15,
      -20, 15, -20, -15, -20, -15,
    ),
  ),
);

function eye(side: number) {
  const left = side === -1;
  return joint(
    left ? 'Left eye' : 'Right eye',
    (p) => [side * (45 + 9 * p.squint), 3 + (left ? 5 * p.tug : 0) - 9 * p.squint],
    joint(
      'Open',
      (p) => [0, 0, 0, 1, Math.max(0.001, (1 - p.squint) * (1 - p.blink) * (left ? 1 : 1 - 0.42 * p.tease))],
      oval('White', milk, 0, 0, 38, 42),
      joint(
        'Gaze',
        (p) => [-side * 8 + 10 * p.look + 3 * p.tease, 7 - 5 * p.tease],
        oval('Iris', '464546', 0, 0, 16, 21),
      ),
    ),
    joint(
      'Closed',
      (p) => [0, -1, 0, 1, Math.max(0.001, p.squint, p.blink)],
      arc('Smile crease', 'd76b65', 0, 0, 0, 1),
    ),
    joint(
      'Eyebrow',
      (p) => [
        0,
        -58 + (left ? -9 : 33) * (1 - p.squint) + 15 * p.inhale - 10 * p.chuckle - (left ? 11 : 0) * p.tease,
        side * 0.11 * p.squint,
        0.91,
        left ? 1 : 1 - 0.24 * p.tease,
      ],
      shape(
        'Brow',
        hair,
        -43, -4,
        -17, -34, 25, -29, 43, -8,
        57, 10, 35, 31, 18, 17,
        6, 7, -11, 7, -20, 18,
        -36, 35, -61, 14, -43, -4,
      ),
    ),
  );
}

const mouth = joint(
  'Expression',
  (p) => [0, 31 - 14 * p.laughPose],
  shape('Moustache', hair, 0, 1, 43, 12, 108, 12, 107, 50, 107, 96, -64, 85, -93, 68, -137, 24, -59, 18, 0, 1),
  joint(
    'Smirk',
    (p) => [-6, 54, -0.05, 1, 1 - ramp(p.jaw + p.tongue, 0, 0.15)],
    arc('Grin', blush, 0, 0, Math.PI, 0.96),
  ),
  joint(
    'Laugh',
    (p) => [0, 18 + 35 * (1 - ramp(p.jaw, 0, 0.48)), 0, ramp(p.jaw, 0, 0.36), p.jaw],
    shape(
      'Open mouth',
      'ac2428',
      -76, 23,
      -74, -13, -38, 8, 0, 8,
      49, 8, 75, -12, 76, 22,
      88, 122, 25, 140, -28, 123,
      -65, 110, -84, 55, -76, 23,
    ),
    // Close the teeth inside the mouth before it becomes too small to read.
    joint(
      'Laugh interior',
      (p) => [0, 64 * (1 - p.teeth), 0, p.teeth, p.teeth],
      shape('Upper teeth', milk, -58, 6, -28, 7, 21, 14, 58, 6, 60, 26, 52, 29, 27, 29, -8, 31, -64, 32, -58, 6),
      shape('Tongue', 'fb4e60', -53, 103, -29, 66, 22, 67, 50, 106, 24, 135, -25, 136, -53, 103),
      shape(
        'Lower teeth',
        milk,
        -54, 104,
        -46, 90, -32, 113, 3, 112,
        37, 113, 46, 91, 55, 104,
        44, 133, -23, 145, -54, 104,
      ),
    ),
  ),
  joint(
    'Raspberry',
    (p) => [0, 46, 0.13 * p.flick, 0.001 + Math.min(1, p.tongue * 3), 0.001 + p.tongue],
    shape(
      'Tongue',
      'fb4e60',
      -35, 24,
      -19, 21, -7, 12, 0, 4,
      9, 14, 20, 20, 35, 24,
      35, 24, 35, 49, 35, 49,
      35, 94, -35, 94, -35, 49,
      -35, 49, -35, 24, -35, 24,
    ),
    bar('Fold', 'e13f51', 0, 11, 35, 9, 1.571),
  ),
  oval('Nose', blush, 0, 0, 23),
);

function tear(side: number, fly: boolean) {
  return joint(
    fly ? 'Flying tear' : 'Tear',
    (p) => {
      const s = fly ? p.spray * 0.71 : p.tears;
      return [
        side * (90 + (fly ? 55 + 71 * p.spray : 0)),
        6 + (fly ? -28 - 22 * p.spray : 0),
        side * (fly ? -0.3 : 0.19),
        side * s,
        s,
      ];
    },
    shape('Droplet', water, 0, 0, 24, -20, 44, -23, 45, -7, 47, 9, 26, 10, 0, 0),
  );
}
const head = joint(
  'Head',
  (p) => [432 + p.dx, 456 + p.dy, p.angle, 1 + 0.025 * p.inhale, 1 - 0.061 * p.inhale + 0.025 * p.chuckle],
  oval('Ear', skin, -173, -17, 38, 37),
  oval('Ear', skin, 173, -17, 38, 37),
  crown,
  shape(
    'Beard',
    hair,
    -176, -54,
    -200, -136, -139, -226, -50, -185,
    -3, -215, 18, -200, 50, -185,
    99, -202, 117, -180, 126, -167,
    173, -158, 191, -110, 176, -54,
    181, -23, 181, 29, 181, 154,
    181, 233, 101, 265, 0, 265,
    -101, 265, -181, 233, -181, 154,
    -181, 29, -181, -23, -176, -54,
  ),
  shape(
    'Face',
    skin,
    -159, 24,
    -159, 20, -159, -22, -159, -27,
    -159, -95, -114, -139, -52, -139,
    0, -136, 20, -139, 47, -139,
    117, -140, 159, -90, 159, -27,
    159, -27, 159, 24, 159, 24,
    159, 65, 128, 90, 96, 91,
    96, 91, -95, 91, -95, 91,
    -131, 91, -159, 64, -159, 24,
  ),
  joint(
    'Curl',
    (p) => [0, -148, 0.07 * p.chuckle - 0.05 * p.inhale],
    shape(
      'Quiff',
      hair,
      -61, -10,
      -51, -67, 18, -81, 48, -38,
      70, -5, 51, 36, 14, 35,
      -9, 35, -23, 21, -16, 5,
      -31, 3, -49, 2, -61, -10,
    ),
    shape(
      'Ringlet',
      curl,
      -26, 6,
      -24, -30, 35, -33, 20, 3,
      15, 11, 7, 5, 11, -1,
      17, -21, -13, -19, -17, 8,
      -20, 8, -22, 7, -26, 6,
    ),
  ),
  joint(
    'Features',
    (p) => [8 * p.look, -14 * p.chuckle + 8 * p.inhale],
    oval('Cheek', blush, -114, 45, 26, 18),
    oval('Cheek', blush, 114, 45, 26, 18),
    joint('Pulled eyelid', (p) => [-59, 24, 0, p.tug, p.tug], oval('Lid', 'ed787e', 0, 0, 33, 26)),
    eye(-1),
    eye(1),
    mouth,
    tear(-1, false),
    tear(1, false),
    tear(-1, true),
    tear(1, true),
  ),
);

function arm(name: string, color: string, width: number, ends: (p: Acting) => number[]) {
  return joint(
    name,
    (p) => {
      const [x, y, u, v] = ends(p);
      return [x, y, Math.atan2(v - y, u - x), Math.hypot(v - y, u - x) / 100, 1];
    },
    bar('Sleeve', color, 0, 0, 100, width),
  );
}
const leftWrist = (p: Acting) => [
  340 - 81 * p.finger + 19 * p.laughPose,
  704 - 136 * p.finger + 17 * p.tug + 76 * p.laughPose - 14 * p.chuckle,
];
const rightWrist = (p: Acting) => [
  524 + 154 * p.point + 128 * p.tease - p.inset,
  704 - 88 * p.point - 28 * p.chuckle + 77 * p.tease,
];
const leftElbow = (p: Acting) => [251 - 58 * p.finger + 13 * p.laughPose, 721 - 51 * p.finger + 22 * p.laughPose];
const rightElbow = (p: Acting) => [
  613 - 36 * p.point + 57 * p.tease,
  721 - 79 * p.point - 16 * p.chuckle - 17 * p.tease,
];
const hips = joint(
  'Robe',
  (p) => [432 + 23 * p.laughPose, 947, -0.11 * p.laughPose, 1, 1 - 0.018 * p.inhale],
  shape(
    'Coat',
    blue,
    -181, -323,
    -85, -374, 85, -374, 181, -323,
    181, -323, 181, -32, 181, -32,
    181, 10, 70, 28, 0, 28,
    -70, 28, -181, 10, -181, -32,
    -181, -32, -181, -323, -181, -323,
  ),
  shape(
    'Lapel',
    sleeve,
    -130, -266,
    -130, -266, -39, -152, -39, -152,
    -39, -152, -6, -140, -6, -140,
    -6, -140, 0, 28, 0, 28,
    0, 28, -44, 28, -44, 28,
    -44, 28, -44, -101, -44, -101,
    -44, -101, 111, -270, 111, -270,
    111, -270, -130, -266, -130, -266,
  ),
  shape(
    'Collar',
    skin,
    -60, -250,
    -60, -250, 0, -181, 0, -181,
    0, -181, 60, -250, 60, -250,
    60, -250, -60, -250, -60, -250,
  ),
  ...[-1, 1].map((s) =>
    joint(
      'Pocket',
      () => [s * 125, -54, s * -0.18],
      bar('Patch', sleeve, -15, 7, 30, 41),
      shape(
        'Pocket lip',
        sleeve,
        -35, -32,
        -35, -32, 35, -32, 35, -32,
        35, -32, 35, 0, 35, 0,
        35, 0, -35, 0, -35, 0,
        -35, 0, -35, -32, -35, -32,
      ),
    ),
  ),
  shape(
    'Belt',
    sash,
    -181, -166,
    -76, -125, 76, -125, 181, -166,
    190, -166, 189, -136, 181, -134,
    80, -94, -80, -94, -181, -134,
    -189, -136, -190, -166, -181, -166,
  ),
  bar('Tie', sash, -20, -111, 59, 30, 1.84),
  bar('Tie', sash, 20, -111, 59, 30, 1.29),
  bar('Knot', '2168b8', -5, -119, 10, 44),
);

const leftHand = joint(
  'Cheek hand',
  (p) => [...(leftWrist(p) as [number, number]), -0.58 * p.finger + 0.25 * p.laughPose],
  oval('Palm', skin, 53, -9, 58, 48),
  joint('Thumb', (p) => [26, -27, -0.98 + 0.45 * p.finger], bar('Thumb', skin, 0, 0, 46, 29)),
  joint('Index', (p) => [66, -27, 0.33 * p.finger, 1 + 0.2 * p.finger, 1], bar('Finger', skin, 0, 0, 38, 31)),
  bar('Middle', skin, 63, -3, 43, 29),
  bar('Little', skin, 60, 22, 36, 27),
  bar('Cuff', blue, -2, -39, 72, 40, 1.36),
);
const rightHand = joint(
  'Pointing hand',
  (p) => [...(rightWrist(p) as [number, number]), -2.77 + 2.51 * p.point - 1.38 * p.tease - 0.07 * p.chuckle],
  oval('Palm', skin, 52, 0, 54, 49),
  bar('Finger', skin, 66, -9, 27, 35),
  bar('Finger', skin, 65, 20, 24, 31),
  joint('Point', (p) => [58, -33, 0, 0.51 + 1.55 * p.point, 1], bar('Index', skin, 0, 0, 35, 31)),
  bar('Thumb', skin, 57, -35, 33, 34, 1.24),
  shape('Knuckle', crease, 39, -22, 43, 13, 80, 15, 76, -22, 84, 19, 34, 17, 39, -22),
  shape('Fold', crease, 53, 3, 64, 5, 79, 10, 98, 4, 92, 15, 54, 13, 53, 3),
  bar('Cuff', blue, -3, -33, 69, 40, 1.57),
);
const ticks = (x: number, y: number, angle: number) =>
  joint(
    'Laughter lines',
    (p) => [x, y, angle, p.marks, p.marks],
    arc('Echo', 'f9bfc4', 0, 0, 0, 1.26),
    arc('Echo', 'f9bfc4', 0, 22, 0, 1.51),
  );

const elbowLines = ticks(156, 750, -1.55);
export const parts: Part[] = [
  bar('Shadow', 'e8e8e8', 282, 1028, 300, 36),
  ...[-1, 1].map((side) =>
    joint(
      'Foot',
      () => [432 + side * 53, 1009],
      shape(
        'Ankle',
        skin,
        -32, -68,
        -32, -68, 32, -68, 32, -68,
        32, -68, 32, 6, 32, 6,
        32, 6, -32, 6, -32, 6,
        -32, 6, -32, -68, -32, -68,
      ),
      bar('Sole', blue, -31, 8, 62, 17),
      shape(
        'Slipper',
        blue,
        0,
        10,
        side * 3,
        -44,
        side * 76,
        -38,
        side * 78,
        4,
        side * 78,
        19,
        side * 62,
        16,
        side * 55,
        16,
        side * 55,
        16, 0,
        16, 0, 16, 0, 16, 0,
        10, 0, 10,
      ),
    ),
  ),
  hips,
  arm('Right upper arm', sleeve, 99, (p) => [557, 655, ...rightElbow(p)]),
  arm('Left upper arm', sleeve, 96, (p) => [301, 655, ...leftElbow(p)]),
  head,
  arm('Right forearm', sleeve, 90, (p) => [...rightElbow(p), ...rightWrist(p)]),
  arm('Left forearm', sleeve, 92, (p) => [...leftElbow(p), ...leftWrist(p)]),
  rightHand,
  leftHand,
  ticks(473, 176, 0.57),
  elbowLines,
];

const paths = new WeakMap<Part, Path2D>();
function render(c: CanvasRenderingContext2D, part: Part, p: Acting) {
  if ('parts' in part) {
    const [x, y, a = 0, w = 1, h = 1] = part.move(p);
    if (!w || !h) return;
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.scale(w, h);
    for (const child of part.parts) render(c, child, p);
    c.restore();
    return;
  }
  let path = paths.get(part);
  if (!path) {
    const v = part.path;
    path = new Path2D();
    path.moveTo(v[0], v[1]);
    for (let i = 2; i < v.length; i += 6)
      path.bezierCurveTo(v[i], v[i + 1], v[i + 2], v[i + 3], v[i + 4], v[i + 5]);
    path.closePath();
    paths.set(part, path);
  }
  c.fillStyle = '#' + part.color;
  c.fill(path);
}

export function drawPrank(c: CanvasRenderingContext2D, p: Acting, board = false) {
  // Leave room for the speech tail and the board rim in the portrait crop.
  const frame = board ? { ...p, inset: 49 * p.point } : p;
  for (const part of parts) {
    if (board && part === elbowLines) continue;
    render(c, part, frame);
  }
}
