// The four pairs of guardians that stand beside the outer gates: lions in the east, horses in the south, tigers in the west,
// elephants in the north (sources in docs/references/landmarks.md). Lion, horse and tiger are modelled after photographs of the
// painted figures; of the elephants none was found, they are plain stone. Riders, companions and religious marks are left out.
// Local frame: facing +z on y = 0; one forepaw is raised on the side of negative x.

import { Figure } from './figure.js';
import { tintFor, turned } from './ornament.js';
import { cross, normalize, sub } from '../shared/mesh_builder.js';

/** Which guardian stands at which gate. published */
export const GUARDIANS = Object.freeze({ east: 'lion', south: 'horse', west: 'tiger', north: 'elephant' });

/** Paint, a little faded. */
const PALETTE = Object.freeze({
  lion: Object.freeze({ body: 0xdfe6ec, shade: 0xa9c6da, hair: 0x4a2a1a, gold: 0xc4893a, dark: 0x23232a, red: 0xb03a30, eye: 0x4f83a6, claw: 0xd8a83e }),
  tiger: Object.freeze({ body: 0xb58d50, shade: 0xcdc3b0, hair: 0x29231f, gold: 0xb98c3c, dark: 0x201c1a, red: 0x6b2c27, eye: 0xa3a45c, claw: 0xd9d0bf }),
  horse: Object.freeze({ body: 0xe8ecf2, shade: 0xc9d2de, hair: 0x6d6a70, gold: 0xc98a3c, dark: 0x2c2a2e, red: 0xb8493a, eye: 0x2c2a2e, claw: 0x4c484c }),
  elephant: Object.freeze({ body: 0xb7b0a6, shade: 0xa59d93, hair: 0xb7b0a6, gold: 0xcfc8ba, dark: 0x8f887e, red: 0xb7b0a6, eye: 0x4c4742, claw: 0xd8d2c6 }),
});
/** What is left of red, green and blue in the deepest folds: old paint is bluish there on the lions, brown with dirt on the others. */
const FOLD = Object.freeze({ lion: [0.4, 0.5, 0.58], tiger: [0.34, 0.27, 0.2], horse: [0.38, 0.41, 0.46], elephant: [0.38, 0.36, 0.34] });
/** Cement that shows where the paint has come off. */
const BARE = tintFor('plaster', 0x958d81);
const HEIGHT = Object.freeze({ lion: 2.02, tiger: 1.75, horse: 2.2, elephant: 1.55 });
/** Height of a guardian in metres at scale 1. */
export const guardianSize = (kind) => HEIGHT[kind];

const ROUGH = [[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1]];

/**
 * @param {0 | 1 | 2} lod
 * @param {{material?: string, color?: number, body?: number}} [o] color: everything in this one colour (carved stone); body: colour of the coat
 */
export function guardian(mb, kind, lod, { material = 'plaster', color, body, frontManeTrial = false } = {}) {
  const paint = (name) => color ?? (name === 'body' ? body : undefined) ?? PALETTE[kind][name];
  if (lod === 2) {
    mb.box(material, -0.34, 0, -0.7, 0.34, 1.0, 0.5, { faces: 'xXyz', color: paint('body') });
    mb.box(material, -0.32, 1.0, -0.05, 0.32, HEIGHT[kind], 0.6, { faces: 'xXyzZ', color: paint(kind === 'lion' ? 'gold' : 'body') });
    return;
  }
  const figure = new Figure({ material, lod, paint });
  const { mb: own, limb, ball, dome } = figure;
  const pair = (fn) => [1, -1].forEach(fn);
  const g = { figure, mb: own, material, lod, paint, limb, ball, dome, pair, frontManeTrial: frontManeTrial && kind === 'lion' && lod === 0 };
  if (kind === 'horse') horse(g);
  else if (kind === 'elephant') elephant(g);
  else if (kind === 'tiger') tiger(g);
  else lion(g);
  figure.into(mb, FOLD[kind], color === undefined && kind !== 'elephant' ? BARE : null);
}

/** Small sitting lion for the foot of a crown stone, 2 m high at scale 1: body, mane and crown, no face. */
export function roofLion(mb, { material = 'plaster', color } = {}) {
  const c = PALETTE.lion;
  const limb = (points, radii) => mb.tube(material, points, radii, 5, { color: color ?? c.body, caps: true });
  const ball = ([x, y, z], [rx, ry, rz], paint) => mb.within([rx, 0, 0, x, 0, ry, 0, y, 0, 0, rz, z], () => mb.lathe(material, ROUGH, 5, { smooth: true, color: color ?? paint }));
  limb([[0, 0.3, -0.72], [0, 0.62, -0.2], [0, 0.9, 0.2]], [0.3, 0.42, 0.38]);
  for (const s of [1, -1]) {
    ball([s * 0.28, 0.3, -0.35], [0.24, 0.33, 0.4], c.body);
    limb([[s * 0.27, 0.85, 0.22], [s * 0.27, 0, 0.44]], [0.18, 0.17]);
  }
  ball([0, 1.05, 0.12], [0.5, 0.44, 0.42], c.gold);
  ball([0, 1.22, 0.36], [0.31, 0.32, 0.3], c.body);
  mb.lathe(material, [[0, 1.42], [0.34, 1.42], [0.4, 1.72], [0, HEIGHT.lion]], 6, { smooth: true, color: color ?? c.gold });
}

/** Trunk, legs and tail of a big cat that sits upright and raises one forepaw. */
function sitting({ limb, ball, pair, lod }, tail) {
  const fine = lod === 0;
  limb([[0, 0.36, -0.72], [0, 0.5, -0.5], [0, 0.66, -0.12], [0, 0.84, 0.12]], [0.22, 0.36, 0.41, 0.36]);
  ball([0, 0.7, 0.18], [0.41, 0.33, 0.31]);
  pair((s) => {
    ball([s * 0.3, 0.33, -0.38], [0.21, 0.33, 0.38], 'body', 0.95);
    if (fine) ball([s * 0.18, 0.67, 0.36], [0.2, 0.18, 0.17]);
    paw({ limb, ball, fine }, s * 0.36, 0, 0.0, s > 0 ? 0.13 : 0.12, 3);
  });
  // The leg he stands on and the raised one.
  limb([[0.28, 0.86, 0.2], [0.27, 0.5, 0.36], [0.26, 0.1, 0.4]], [0.18, 0.155, 0.15]);
  paw({ limb, ball, fine }, 0.26, 0, 0.46, 0.17, 4);
  limb([[-0.34, 0.84, 0.2], [-0.4, 0.58, 0.4], [-0.45, 0.8, 0.56], [-0.46, 0.9, 0.6]], [0.17, 0.13, 0.1, 0.09]);
  ball([-0.46, 0.95, 0.63], [0.11, 0.12, 0.1]);
  if (!fine) return;
  for (let k = -1; k <= 1; k++) {
    ball([-0.46 + k * 0.07, 0.92, 0.71], [0.038, 0.075, 0.045]);
    ball([-0.46 + k * 0.07, 0.85, 0.74], [0.02, 0.035, 0.02], 'claw');
  }
  limb([[0, 0.3, -0.86], [0.12, 0.55, -1.0], [0.16, 0.95, -0.92], [0.05, 1.12, -0.78]], [0.06, 0.05, 0.05, 0.09], tail, 6);
}

function lion(g) {
  const { figure, mb, lod, ball, pair } = g;
  sitting(g, 'hair');
  mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0.08], () => {
    ball([0, 1.24, 0.24], [0.33, 0.33, 0.29]);
    ball([0, 1.05, 0.5], [0.17, 0.13, 0.19]);
    pair((s) => ball([s * 0.4, 1.4, 0.18], [0.06, 0.12, 0.08]));
    if (lod === 0) face(g);
  });
  mane(g, lod === 0);
  figure.shape([0, 1.04, 0.09], [0.5, 0.34, 0.42]); // the mane, for the shade under it
}

/** Knitted brows over narrow eyes, a broad muzzle, a mouth wide open with four fangs; stripes painted on the plaster. */
function tiger(g) {
  const { limb, ball, dome, pair, lod } = g;
  sitting(g, 'body');
  ball([0, 1.27, 0.27], [0.3, 0.28, 0.28]);
  pair((s) => {
    ball([s * 0.19, 1.13, 0.36], [0.15, 0.17, 0.15]);
    ball([s * 0.08, 1.11, 0.6], [0.1, 0.08, 0.115], 'shade');
    ball([s * 0.245, 1.5, 0.22], [0.075, 0.09, 0.035]);
  });
  if (lod) return ball([0, 0.97, 0.52], [0.14, 0.07, 0.15], 'shade');
  // Folds of skin over the ribs and at the shoulder.
  pair((s) => limb([[s * 0.3, 1.02, 0.02], [s * 0.4, 0.86, 0.06], [s * 0.4, 0.66, 0.14]], [0.06, 0.09, 0.04]));
  limb([[0, 1.42, 0.49], [0, 1.28, 0.58], [0, 1.18, 0.665]], [0.05, 0.065, 0.055]);
  ball([0, 1.175, 0.705], [0.055, 0.034, 0.03], 'dark');
  ball([0, 0.915, 0.52], [0.135, 0.055, 0.15], 'shade');
  ball([0, 1.0, 0.535], [0.12, 0.085, 0.14], 'red', 0.5);
  ball([0, 0.955, 0.6], [0.06, 0.03, 0.09], 'red'); // tongue
  pair((s) => {
    limb([[s * 0.04, 1.335, 0.56], [s * 0.13, 1.385, 0.515], [s * 0.235, 1.435, 0.4]], [0.036, 0.047, 0.02]);
    limb([[s * 0.075, 1.37, 0.575], [s * 0.15, 1.42, 0.535], [s * 0.225, 1.45, 0.44]], [0.008, 0.013, 0.005], 'dark', 5);
    dome([s * 0.13, 1.305, 0.525], [0.064, 0.036, 0.035], 'dark');
    dome([s * 0.13, 1.302, 0.54], [0.048, 0.022, 0.03], 'shade');
    dome([s * 0.12, 1.302, 0.557], [0.021, 0.021, 0.018], 'eye');
    dome([s * 0.118, 1.302, 0.567], [0.009, 0.013, 0.012], 'dark');
    for (const k of [0, 1, 2]) limb([[s * (0.095 + 0.028 * k), 1.135 - 0.03 * k, 0.695 - 0.012 * k], [s * (0.15 + 0.02 * k), 1.14 - 0.04 * k, 0.655 - 0.012 * k]], [0.007, 0.004], 'dark', 4); // whiskers
    ball([s * 0.245, 1.495, 0.246], [0.045, 0.06, 0.02], 'red');
    limb([[s * 0.075, 1.055, 0.675], [s * 0.07, 0.975, 0.68]], [0.017, 0.004], 'claw', 5);
    limb([[s * 0.06, 0.945, 0.635], [s * 0.06, 1.015, 0.645]], [0.015, 0.003], 'claw', 5);
    limb([[s * 0.022, 1.06, 0.7], [s * 0.022, 1.03, 0.7]], [0.018, 0.012], 'claw', 5);
  });
  stripes(g);
}

function paw({ limb, ball, fine }, x, y, z, half, toes) {
  ball([x, y + 0.085, z], [half * 1.15, 0.1, 0.2]);
  if (!fine) return;
  for (let k = 0; k < toes; k++) {
    const dx = (k - (toes - 1) / 2) * ((2 * half) / toes) * 1.12;
    const dz = z + 0.17 - Math.abs(k - (toes - 1) / 2) * 0.025;
    ball([x + dx, y + 0.055, dz], [half / toes + 0.012, 0.055, 0.07]);
    limb([[x + dx, y + 0.06, dz + 0.055], [x + dx, y + 0.02, dz + 0.1]], [0.024, 0.008], 'claw', 5);
  }
}

function face({ limb, ball, dome, pair }) {
  limb([[0, 1.38, 0.49], [0, 1.24, 0.555], [0, 1.12, 0.65], [0, 1.045, 0.71], [0, 1.0, 0.71]], [0.025, 0.045, 0.062, 0.058, 0.03], 'body', 8); // ridge of the nose
  ball([0, 1.005, 0.75], [0.042, 0.03, 0.025], 'dark');
  ball([0, 0.93, 0.44], [0.28, 0.075, 0.18]); // lower jaw
  ball([0, 0.965, 0.5], [0.26, 0.035, 0.185], 'red', 0.9); // open mouth
  ball([0, 0.9, 0.67], [0.07, 0.08, 0.025], 'red'); // tongue
  pair((s) => {
    ball([s * 0.085, 1.065, 0.66], [0.062, 0.05, 0.065]); // nostrils
    dome([s * 0.145, 1.27, 0.475], [0.085, 0.085, 0.05], 'red');
    dome([s * 0.145, 1.27, 0.487], [0.072, 0.072, 0.05], 'shade');
    dome([s * 0.14, 1.27, 0.517], [0.047, 0.047, 0.028], 'eye');
    dome([s * 0.138, 1.27, 0.533], [0.021, 0.021, 0.018], 'dark');
    limb([[s * 0.04, 1.36, 0.525], [s * 0.13, 1.41, 0.5], [s * 0.23, 1.39, 0.43], [s * 0.29, 1.32, 0.36]], [0.012, 0.017, 0.015, 0.008], 'dark', 5);
    // Broad cheeks and a thick moustache that ends in a curl beside the eye.
    ball([s * 0.17, 1.1, 0.38], [0.17, 0.16, 0.17]);
    limb([[s * 0.02, 0.985, 0.73], [s * 0.12, 0.985, 0.69], [s * 0.22, 1.045, 0.58], [s * 0.285, 1.15, 0.48], [s * 0.3, 1.24, 0.43], [s * 0.265, 1.265, 0.455]], [0.03, 0.065, 0.09, 0.06, 0.022, 0.008], 'dark', 8);
    ball([s * 0.415, 1.4, 0.235], [0.035, 0.09, 0.05], 'red');
  });
}

/** Mane of carved locks in rows, with a hem that hangs in points over the chest, and a flaring crown with a stepped tip. */
function mane({ mb, material, paint, limb, ball, frontManeTrial = false }, fine) {
  if (!fine) {
    ball([0, 1.05, 0.1], [0.5, 0.42, 0.42], 'hair');
    mb.lathe(material, [[0.32, 1.45], [0.4, 1.74], [0.16, 1.77], [0, HEIGHT.lion]], 7, { smooth: true, color: paint('gold') });
    return;
  }
  // A shell of revolution around the neck: [radius, height]. In front it only reaches up to the chin.
  const shell = [[0.4, 0.66], [0.47, 0.76], [0.52, 0.92], [0.5, 1.1], [0.43, 1.3], [0.35, 1.48]];
  const radius = (y) => {
    const i = Math.max(0, Math.min(shell.length - 2, shell.findIndex(([, h]) => h > y) - 1));
    const [[r0, y0], [r1, y1]] = [shell[i], shell[i + 1]];
    return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  };
  const low = (a) => 0.69 + 0.13 * Math.abs(Math.sin(3.5 * a)) ** 0.7;
  const high = (a) => 1.46 - 0.5 * Math.exp(-((a / 1.0) ** 4));
  const out = (a, y, d) => {
    const r = radius(y) + d;
    return [Math.sin(a) * r, y, 0.1 + Math.cos(a) * r * (Math.cos(a) > 0 ? 1.02 : 0.86)];
  };
  const steps = 42;
  for (let k = 0; k < steps; k++) {
    const [a0, a1] = [-Math.PI + (k / steps) * 2 * Math.PI, -Math.PI + ((k + 1) / steps) * 2 * Math.PI];
    const at = (a, t) => out(a, low(a) + t * (high(a) - low(a)), 0);
    for (let i = 0; i < 3; i++) mb.quad(material, at(a0, i / 3), at(a1, i / 3), at(a1, (i + 1) / 3), at(a0, (i + 1) / 3), { color: paint('hair'), ao: 0.8 });
    // Its inside, which shows between the ears and the crown from the other side.
    if (Math.abs(a0) > 0.5) mb.quad(material, at(a1, 0.3), at(a0, 0.3), at(a0, 1), at(a1, 1), { color: paint('hair'), ao: 0.5 });
  }
  ball([0, 1.17, 0.13], [0.46, 0.35, 0.26], 'hair', 0.6); // dark ground between the face and the mane
  // Locks: folded leaves that hang down, each row over the one below.
  const count = 26;
  const w = (Math.PI / count) * 0.88;
  for (let row = 0; row < 7; row++) {
    const top = 0.93 + row * 0.085;
    for (let k = 0; k < count; k++) {
      const a = -Math.PI + ((k + (row % 2 ? 0.5 : 0)) / count) * 2 * Math.PI;
      if (top > high(a) + 0.03) continue;
      const tip = Math.max(low(a) + 0.01, top - 0.17);
      const half = top - (top - tip) * 0.55;
      const [root, end, rib] = [out(a, top, 0.012), out(a + 0.04, tip, 0.03), out(a, half, 0.052)];
      const [left, right] = [out(a - w, half, 0.01), out(a + w, half, 0.01)];
      // 2016 public front view of Ananta Bikram supports curved, individually modeled gold-on-dark carved locks.
      // Keep the original back/side leaves, original crown/paint, raised paw, body shape, feet and pedestal.
      // Do not add the omitted sacred mark or infer unseen back geometry. Only the visible front arc changes.
      if (frontManeTrial && Math.abs(a) < 1.18 && top-tip > .075) {
        roundedFrontLock(mb, material, paint('gold'), out, a, w, top, tip, root, end);
      } else {
        for (const [p, q, r] of [[root, left, rib], [root, rib, right], [left, end, rib], [rib, end, right]]) mb.tri(material, p, q, r, { color: paint('gold') });
      }
    }
  }
  limb(Array.from({ length: 43 }, (_, k) => {
    const a = -Math.PI + (k / 42) * 2 * Math.PI;
    return out(a, low(a), 0.012);
  }), 0.02, 'gold', 4);
  // Crown.
  mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.95, 0.2], () => {
    const rim = (rows, name) => turned(mb, material, rows, { segments: 24, color: paint(name) });
    const carved = (rows, ribs) => turned(mb, material, rows, { ribs, perRib: 2, depth: 0.08, color: paint('gold'), creviced: 0.6, stain: 0.75 });
    carved([[0.325, 1.44, 0.7], [0.335, 1.47], [0.358, 1.575]], 30);
    rim([[0.3, 1.57, 0.5], [0.372, 1.58], [0.372, 1.61], [0.32, 1.625]], 'hair');
    carved([[0.35, 1.595, 0.8], [0.4, 1.74]], 30);
    rim([[0.33, 1.735, 0.5], [0.408, 1.745], [0.4, 1.77], [0.12, 1.77, 0.7]], 'hair');
    let y = 1.755;
    for (const [r0, r1, h] of [[0.2, 0.14, 0.07], [0.165, 0.105, 0.06], [0.125, 0.07, 0.055]]) {
      carved([[r0 * 0.85, y, 0.5], [r0, y + 0.015], [r1, y + h]], 14);
      y += h;
    }
    turned(mb, material, [[0.05, y - 0.01], [0.06, y + 0.025], [0, HEIGHT.lion]], { segments: 8, color: paint('claw') });
  });
}

/** Original rounded low relief for one front-view mane lock. Not a geometry scan or image texture.
 * Same root/tip, angular envelope and at most .052m relief above the unchanged base shell.
 * Shared vertex normals round the middle; smooth shape rather than the previous triangular flat planes.
 */
function roundedFrontLock(mb, material, color, out, a, w, top, tip, root, end) {
  const positions=[...root],uvs=[0,top],indices=[];
  const rows=[.25,.55,.82],columns=[-1,-.5,0,.5,1];
  for(const t of rows){
    const y=top-(top-tip)*t, width=w*Math.sin(Math.PI*t)**.9;
    const drift=t>.55?.04*(t-.55)/.45:0, base=.012+(.03-.012)*t;
    for(const u of columns){
      const d=base+(.052-base)*Math.sin(Math.PI*t)*(1-u*u);
      const angular=a+drift+u*width;
      positions.push(...out(angular,y,d));
      uvs.push(u*width*.5,y);
    }
  }
  const bottom=positions.length/3;positions.push(...end);uvs.push(0,tip);
  for(let j=0;j<4;j++)indices.push(0,1+j,2+j);
  for(let i=0;i<rows.length-1;i++){
    const start=1+i*5,next=start+5;
    for(let j=0;j<4;j++)indices.push(start+j,next+j,start+j+1,start+j+1,next+j,next+j+1);
  }
  const last=1+(rows.length-1)*5;
  for(let j=0;j<4;j++)indices.push(last+j,bottom,last+j+1);
  // Winding and averaged normals are computed per indexed original curved patch, not swapped from old flat facets.
  const vertex=k=>positions.slice(k*3,k*3+3),normals=new Array(positions.length).fill(0);
  for(let j=0;j<indices.length;j+=3){
    let [i,k,l]=indices.slice(j,j+3);const p=vertex(i),q=vertex(k),r=vertex(l);
    let n=cross(sub(q,p),sub(r,p));
    // The radial direction has no vertical component; it points away from the fixed shell.
    if(n[0]*Math.sin(a)+n[2]*Math.cos(a)<0){[k,l]=[l,k];indices[j+1]=k;indices[j+2]=l;n=n.map(x=>-x);}
    for(const v of [i,k,l])for(let k=0;k<3;k++)normals[v*3+k]+=n[k];
  }
  for(let i=0;i<normals.length;i+=3){const n=normalize(normals.slice(i,i+3));normals.splice(i,3,...n);}
  mb.emit(material,{positions,normals,uvs,indices},{color});
}


function stripes({ limb, figure: { stroke }, pair }) {
  stroke([[0, 1.55, 0.3], [0, 1.45, 0.5]], 0.016, 'hair');
  pair((s) => {
    const rows = (list, half) => list.forEach((points) => stroke(points.map(([x, y, z]) => [s * x, y, z]), half, 'hair'));
    rows([[[0.05, 1.56, 0.26], [0.085, 1.47, 0.46]], [[0.14, 1.53, 0.24], [0.17, 1.45, 0.42]], [[0.28, 1.34, 0.24], [0.25, 1.24, 0.46]], [[0.32, 1.22, 0.3], [0.25, 1.13, 0.49]], [[0.31, 1.08, 0.32], [0.2, 1.02, 0.46]]], 0.02);
    rows([0.86, 0.75, 0.64].map((y) => [[0.05, y - 0.03, 0.52], [0.18, y, 0.52], [0.31, y + 0.05, 0.42]]), 0.022);
    rows([[0.9, 0.52, -0.5], [1.0, 0.62, -0.33], [1.08, 0.68, -0.16], [1.12, 0.76, 0.0]].map(([top, low, z]) => [[0.03, top, z - 0.03], [0.26, (top + low) / 2 + 0.1, z], [0.4, low, z + 0.09]]), 0.03);
    rows([0.58, 0.45, 0.32, 0.19].map((y) => [[0.4, y + 0.07, -0.66], [0.52, y, -0.42], [0.47, y - 0.05, -0.14]]), 0.026);
  });
  for (const y of [0.56, 0.45, 0.34, 0.23]) stroke([[0.12, y + 0.02, 0.36], [0.2, y - 0.01, 0.54], [0.34, y - 0.01, 0.54], [0.43, y + 0.02, 0.36]], 0.022, 'hair');
  for (const [y, z] of [[0.78, 0.26], [0.68, 0.34], [0.58, 0.42]]) stroke([[-0.52, y, z - 0.1], [-0.5, y - 0.03, z + 0.12], [-0.32, y - 0.05, z + 0.14]], 0.02, 'hair');
  for (const [a, b] of [[[0.075, 0.45, -0.95], [0.105, 0.52, -0.985]], [[0.128, 0.63, -0.985], [0.135, 0.71, -0.97]], [[0.147, 0.82, -0.945], [0.156, 0.9, -0.93]], [[0.09, 1.06, -0.83], [0.05, 1.12, -0.78]]]) limb([a, b], [0.057, 0.057], 'hair', 6);
}

/** Rearing horse. A plain block carries the weight in place of the figure that crouches under the real one. */
function horse({ mb, material, lod, paint, limb, ball, pair }) {
  const fine = lod === 0;
  limb([[0, 0.72, -0.62], [0, 0.95, -0.42], [0, 1.18, -0.08], [0, 1.42, 0.2]], [0.2, 0.29, 0.27, 0.24]);
  ball([0, 1.36, 0.2], [0.23, 0.27, 0.22]);
  limb([[0, 1.45, 0.18], [0, 1.72, 0.32], [0, 1.95, 0.42]], [0.22, 0.16, 0.12]); // neck
  limb([[0, 2.0, 0.36], [0, 1.88, 0.62], [0, 1.72, 0.84]], [0.125, 0.105, 0.07]); // head
  mb.box(material, -0.16, 0, -0.18, 0.16, 0.98, 0.14, { faces: 'xXzZ', color: paint('shade'), ao: 0.8 });
  pair((s) => {
    limb([[s * 0.17, 0.82, -0.48], [s * 0.2, 0.48, -0.36], [s * 0.2, 0.24, -0.52], [s * 0.2, 0.04, -0.46]], [0.18, 0.11, 0.065, 0.075]);
    ball([s * 0.2, 0.05, -0.42], [0.08, 0.05, 0.11], 'claw');
    limb([[s * 0.17, 1.3, 0.26], [s * 0.2, 1.34, 0.6], [s * 0.19, 1.05, 0.72 + s * 0.05], [s * 0.19, 0.96, 0.66 + s * 0.05]], [0.12, 0.075, 0.05, 0.055]);
    ball([s * 0.19, 0.92, 0.64 + s * 0.05], [0.06, 0.05, 0.07], 'claw');
    limb([[s * 0.07, 2.02, 0.36], [s * 0.08, HEIGHT.horse, 0.38]], [0.04, 0.008], 'body', 5); // ear
    if (!fine) return;
    ball([s * 0.095, 1.93, 0.56], [0.022, 0.03, 0.035], 'eye');
    ball([s * 0.05, 1.74, 0.87], [0.018, 0.02, 0.02], 'dark');
  });
  if (!fine) return;
  // Mane, tail and harness.
  for (let k = 0; k < 7; k++) {
    const t = k / 6;
    ball([0, 1.62 + t * 0.46, 0.06 + t * 0.24], [0.045, 0.08, 0.075], 'hair');
  }
  limb([[0, 0.92, -0.78], [0, 0.86, -0.95], [0, 0.45, -0.98], [0, 0.18, -0.9]], [0.05, 0.09, 0.08, 0.03], 'hair', 7);
  const ring = (cy, cz, rx, tilt, r, name) => limb(Array.from({ length: 13 }, (_, k) => {
    const a = (k / 12) * 2 * Math.PI;
    return [Math.cos(a) * rx, cy + Math.sin(a) * rx * Math.cos(tilt), cz + Math.sin(a) * rx * Math.sin(tilt)];
  }), r, name, 5);
  ring(1.52, 0.22, 0.225, -0.75, 0.03, 'red');
  ring(1.44, 0.2, 0.25, -0.75, 0.022, 'gold');
  ring(1.84, 0.7, 0.098, -1.0, 0.014, 'red');
  ring(1.96, 0.47, 0.125, -1.0, 0.014, 'red');
  for (let k = -3; k <= 3; k++) ball([k * 0.065, 1.36 - Math.abs(k) * -0.015, 0.42 - Math.abs(k) * 0.02], [0.022, 0.035, 0.022], 'gold');
}

/** Standing elephant of plain stone. */
function elephant({ mb, lod, limb, ball, pair }) {
  limb([[0, 0.86, -0.74], [0, 0.92, -0.4], [0, 0.94, 0.05], [0, 0.94, 0.4]], [0.25, 0.44, 0.45, 0.35]);
  pair((s) => {
    for (const z of [-0.45, 0.28]) {
      limb([[s * 0.25, 0.75, z], [s * 0.26, 0.1, z], [s * 0.26, 0, z]], [0.17, 0.14, 0.16]);
      if (lod === 0) for (const dx of [-0.08, 0, 0.08]) ball([s * 0.26 + dx, 0.035, z + 0.15 - Math.abs(dx) * 0.4], [0.03, 0.035, 0.02], 'claw');
    }
    mb.within([Math.cos(0.5), 0, s * Math.sin(0.5), s * 0.3, 0, 1, 0, 0, -s * Math.sin(0.5), 0, Math.cos(0.5), 0.6], () => ball([0, 1.05, -0.16], [0.035, 0.31, 0.25], 'body', 0.9));
    if (lod) return;
    ball([s * 0.2, 1.17, 0.845], [0.022, 0.022, 0.022], 'eye');
    limb([[s * 0.13, 0.88, 0.84], [s * 0.17, 0.76, 1.02], [s * 0.15, 0.82, 1.14]], [0.035, 0.03, 0.012], 'claw', 6);
  });
  ball([0, 1.12, 0.64], [0.27, 0.32, 0.29]);
  pair((s) => ball([s * 0.11, 1.38, 0.58], [0.13, 0.15, 0.14]));
  limb([[0, 1.0, 0.84], [0, 0.7, 1.0], [0, 0.36, 1.0], [0, 0.16, 1.1], [0, 0.2, 1.14]], [0.15, 0.11, 0.08, 0.055, 0.04]);
  if (lod) return;
  limb([[0, 0.95, -0.95], [0, 0.7, -1.03], [0, 0.4, -1.0]], [0.04, 0.03, 0.035], 'body', 6);
}
