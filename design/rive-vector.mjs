// Rive RML helpers for single-artboard vector projects.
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
      const interpolationType = i === frames.length - 1 ? 'hold' : Array.isArray(mode) ? 'cubic' : mode;
      const curve = Array.isArray(mode) ? tag('CubicEaseInterpolator', {
        x1: round(mode[0]), y1: round(mode[1]), x2: round(mode[2]), y2: round(mode[3]),
      }) : ease;
      return tag('KeyFrameDouble', { frame, value: round(value), interpolationType },
        interpolationType === 'cubic' ? curve : '');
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

export {group, shape, tracks, round};
export function format(scene) {
  let indent = 0;
  const rml = scene.split('\n').map(line => {
    if (line.startsWith('</')) indent--;
    const out = '  '.repeat(indent) + line;
    if (!line.startsWith('</') && !line.endsWith('/>')) indent++;
    return out;
  }).join('\n');
  return rml + '\n';
}
