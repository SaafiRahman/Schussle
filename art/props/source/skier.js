import * as THREE from 'three';

export const PART_COLORS = {
  jacket: '#4F8BFF', pants: '#1B2A5C', helmet: '#FFD21F', hat: '#FFD21F',
  boot_L: '#FFD21F', boot_R: '#FFD21F', ski_L: '#FFD21F', ski_R: '#FFD21F',
  goggles_frame: '#1FD1FF', goggles_lens: '#14203D', goggles_strap: '#14203D',
  mittens: '#1B2A5C', skin: '#F2B98F', hair: '#7A3E22'
};

export const outlineUniforms = { uThick: { value: 0.002 }, uColor: { value: new THREE.Color('#14203D') } };
let _outline = null;
export function outlineMaterial() {
  if (!_outline) _outline = new THREE.ShaderMaterial({
    name: 'outline', uniforms: outlineUniforms, side: THREE.BackSide,
    vertexShader: `uniform float uThick;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  mv.xyz += n * uThick * (-mv.z);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform vec3 uColor;
void main(){
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
}`
  });
  return _outline;
}

let _grad = null;
export function toonGradient() {
  if (!_grad) {
    _grad = new THREE.DataTexture(new Uint8Array([95, 165, 255]), 3, 1, THREE.RedFormat);
    _grad.minFilter = _grad.magFilter = THREE.NearestFilter;
    _grad.generateMipmaps = false; _grad.needsUpdate = true;
  }
  return _grad;
}

const matCache = {};
function material(part, toon) {
  const k = part + (toon ? '#t' : '#s');
  if (!matCache[k]) {
    const color = new THREE.Color(PART_COLORS[part]);
    const m = toon ? new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() })
      : new THREE.MeshStandardMaterial({ color, roughness: part === 'goggles_lens' ? 0.25 : 0.62, metalness: 0 });
    m.name = part; matCache[k] = m;
  }
  return matCache[k];
}

function roundedCone(rb, rt, h, b) {
  const V = THREE.Vector2, pts = [];
  const phi = Math.atan2(rb - rt, h), c = Math.cos(phi), s = Math.sin(phi), y0 = -h / 2;
  pts.push(new V(0, y0));
  const bcx = Math.max(0, rb - b * (1 + s) / c), bcy = y0 + b;
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (phi + Math.PI / 2) * i / 8; pts.push(new V(bcx + b * Math.cos(a), bcy + b * Math.sin(a))); }
  let tcx = rb - (b + s * (h - b)) / c, tcy = h / 2 - b;
  if (tcx < 0) { tcx = 0; tcy = (-b + rb * c) / s - h / 2; }
  for (let i = 1; i <= 8; i++) { const a = phi + (Math.PI / 2 - phi) * i / 8; pts.push(new V(tcx + b * Math.cos(a), tcy + b * Math.sin(a))); }
  if (tcx > 0) pts.push(new V(0, tcy + b));
  return new THREE.LatheGeometry(pts, 40);
}

// flattened pill, length along +z (front), bent up at tip and kicked at tail
function skiGeometry({ len, w, t, tipLen, tipRise, tailLen, tailRise }) {
  const N = 56, M = 16, pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, z = (u - 0.5) * len, e = Math.min(u, 1 - u) * len, cap = w / 2;
    const f = e >= cap ? 1 : Math.sqrt(Math.max(0, 1 - (1 - e / cap) ** 2));
    let y = 0;
    if (z > len / 2 - tipLen) y = tipRise * ((z - (len / 2 - tipLen)) / tipLen) ** 2;
    if (z < -len / 2 + tailLen) y = tailRise * (((-len / 2 + tailLen) - z) / tailLen) ** 2;
    for (let j = 0; j < M; j++) {
      const a = 2 * Math.PI * j / M, ca = Math.cos(a), sa = Math.sin(a);
      const sx = Math.sign(ca) * Math.abs(ca) ** 0.6, sy = Math.sign(sa) * Math.abs(sa) ** 0.6;
      pos.push(sx * w / 2 * f, y + sy * t / 2 * Math.max(f, 0.35), z);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * M + j, b = i * M + (j + 1) % M, c = (i + 1) * M + j, d = (i + 1) * M + (j + 1) % M;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const geoCache = {};
export function geometry(type, d) {
  const k = type + JSON.stringify(d);
  if (geoCache[k]) return geoCache[k];
  let g;
  if (type === 'sphere') g = new THREE.SphereGeometry(d.r, 36, 24);
  else if (type === 'pill') g = new THREE.CapsuleGeometry(d.r, Math.max(0.0001, d.len - 2 * d.r), 10, 28);
  else if (type === 'cone') g = roundedCone(d.rb, d.rt, d.h, d.bevel);
  else if (type === 'torus') { g = new THREE.TorusGeometry(d.R, d.r, 20, 56); g.rotateX(Math.PI / 2); }
  else if (type === 'ski') g = skiGeometry(d);
  return (geoCache[k] = g);
}

export function toonShape(type, dims, color, name) {
  const g = geometry(type, dims);
  const m = new THREE.Mesh(g, new THREE.MeshToonMaterial({ color: new THREE.Color(color), gradientMap: toonGradient() }));
  m.name = name || type;
  m.add(new THREE.Mesh(g, outlineMaterial()));
  return m;
}

// ---------- option definitions ----------
const S = (node, name, part, type, dims, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1], extra = {}) =>
  ({ node, name, part, type, dims, pos, rot, scl, ...extra });
const SIDES = { sides: true };
const SKI = { len: 1.55, w: 0.105, t: 0.032, tipLen: 0.3, tipRise: 0.1, tailLen: 0.12, tailRise: 0.03 };

function headDefs(O, female) {
  const { r, hc } = O.head, beanie = O.hat === 'beanie', d = [];
  d.push(S('neck', 'head', 'skin', 'sphere', { r }, [0, hc, 0], [0, 0, 0], female ? [0.9, 1.1, 0.95] : [1, 1, 1]));
  const gy = beanie ? hc - 0.035 : hc - 0.012;
  if (beanie) {
    const t = -0.34, hh = 0.27, by = hc + 0.005, bz = -0.012, cy = Math.cos(t), sz = Math.sin(t);
    d.push(S('neck', 'hat', 'hat', 'cone', { rb: 0.17, rt: 0, h: hh, bevel: 0.05 }, [0, by + cy * hh / 2, bz + sz * hh / 2], [t, 0, 0]));
    d.push(S('neck', 'hat_pompom', 'hat', 'sphere', { r: 0.062 }, [0, by + cy * (hh - 0.01), bz + sz * (hh - 0.01)]));
  } else {
    d.push(S('neck', 'helmet', 'helmet', 'sphere', { r: +(r * 1.13).toFixed(3) }, [0, hc + 0.04, -0.02], [-0.42, 0, 0], [1, 0.84, 1.04]));
  }
  d.push(S('neck', 'goggles_frame', 'goggles_frame', 'torus', { R: +(r * 0.8).toFixed(3), r: +(r * 0.26).toFixed(3) }, [0, gy, +(r * 0.3).toFixed(3)], [0, 0, 0], [1, 1.4, 1]));
  d.push(S('neck', 'goggles_lens', 'goggles_lens', 'torus', { R: +(r * 0.8).toFixed(3), r: +(r * 0.15).toFixed(3) }, [0, gy, +(r * 0.45).toFixed(3)], [0, 0, 0], [1, 1.2, 1]));
  d.push(S('neck', 'goggles_strap', 'goggles_strap', 'torus', { R: +(r * 1.17).toFixed(3), r: +(r * 0.09).toFixed(3) }, [0, gy, -0.012], [0, 0, 0], [1, 1.5, 1]));
  if (female) d.push(S('neck', 'ponytail', 'hair', 'pill', { r: +(r * 0.32).toFixed(3), len: +(r * 1.6).toFixed(3) }, [0, hc - r * 0.42, -r * 1.02], [0.55, 0, 0]));
  return d;
}

function gearDefs(O) {
  const aY = O.hipY - O.L1 - O.L2;
  return [
    S('ankle', 'boot', 'boot', 'pill', { r: O.boot.r, len: O.boot.len }, [0, -aY + 0.032 + O.boot.r, O.boot.z], [Math.PI / 2, 0, 0], [1, 1, 1], { sides: true, sidePart: true }),
    S('ankle', 'ski', 'ski', 'ski', SKI, [0, -aY + SKI.t / 2, 0.03], [0, 0, 0], [1, 1, 1], { sides: true, sidePart: true })
  ];
}

export const OPTIONS = {
  A: {
    id: 'A', name: 'Bell', hipY: 0.80, hipX: 0.10, L1: 0.34, L2: 0.34, A1: 0.19, armOut: 0.72, slouch: 0,
    shoulder: [0.15, 0.50, 0], neck: [0, 0.64, 0], head: { r: 0.15, hc: 0.11 }, hat: 'helmet',
    boot: { r: 0.09, len: 0.30, z: 0.04 },
    note: 'A bell-shaped parka that flares like a skirt over stubby legs, with little penguin arms held out — it waddles even mid-air.',
    defs: () => [
      S('pelvis', 'jacket_body', 'jacket', 'cone', { rb: 0.34, rt: 0.10, h: 0.68, bevel: 0.08 }, [0, 0.30, 0], [0, 0, 0], [1, 1, 0.85]),
      S('shoulder', 'sleeve_upper', 'jacket', 'pill', { r: 0.066, len: 0.24 }, [0, -0.08, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('elbow', 'sleeve_lower', 'jacket', 'pill', { r: 0.06, len: 0.22 }, [0, -0.08, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('elbow', 'mitten', 'mittens', 'sphere', { r: 0.074 }, [0, -0.2, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('hip', 'thigh', 'pants', 'pill', { r: 0.078, len: 0.36 }, [0, -0.15, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('knee', 'shin', 'pants', 'pill', { r: 0.072, len: 0.36 }, [0, -0.16, 0], [0, 0, 0], [1, 1, 1], SIDES)
    ]
  },
  B: {
    id: 'B', name: 'Arrow', hipY: 0.92, hipX: 0.085, L1: 0.40, L2: 0.40, A1: 0.26, armOut: 0.2, slouch: 0,
    shoulder: [0.25, 0.46, 0], neck: [0, 0.54, 0], head: { r: 0.135, hc: 0.13 }, hat: 'helmet',
    boot: { r: 0.088, len: 0.34, z: 0.05 },
    note: 'A puffy inverted-cone torso — huge shoulders, pinched waist, stick legs and clown boots — so every tuck reads as a little rocket.',
    defs: () => [
      S('pelvis', 'jacket_body', 'jacket', 'cone', { rb: 0.085, rt: 0.29, h: 0.56, bevel: 0.11 }, [0, 0.27, 0], [0, 0, 0], [1, 1, 0.74]),
      S('shoulder', 'sleeve_upper', 'jacket', 'pill', { r: 0.078, len: 0.32 }, [0, -0.11, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('elbow', 'sleeve_lower', 'jacket', 'pill', { r: 0.054, len: 0.28 }, [0, -0.11, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('elbow', 'mitten', 'mittens', 'sphere', { r: 0.078 }, [0, -0.27, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('hip', 'thigh', 'pants', 'pill', { r: 0.068, len: 0.46 }, [0, -0.19, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('knee', 'shin', 'pants', 'pill', { r: 0.056, len: 0.44 }, [0, -0.19, 0], [0, 0, 0], [1, 1, 1], SIDES)
    ]
  },
  D: {
    id: 'D', name: 'Classic', hipY: 0.86, hipX: 0.095, L1: 0.37, L2: 0.37, A1: 0.25, armOut: 0.18, slouch: 0,
    shoulder: [0.21, 0.46, 0], neck: [0, 0.56, 0], head: { r: 0.145, hc: 0.12 }, hat: 'helmet',
    boot: { r: 0.088, len: 0.32, z: 0.05 },
    note: 'A straight, upright pill body with even limbs — the plain classic baseline; its charm comes from the chunky helmet, wraparound goggles and big yellow boots.',
    defs: () => [
      S('pelvis', 'jacket_body', 'jacket', 'pill', { r: 0.19, len: 0.62 }, [0, 0.27, 0], [0, 0, 0], [1.05, 1, 0.8]),
      S('shoulder', 'sleeve_upper', 'jacket', 'pill', { r: 0.066, len: 0.3 }, [0, -0.1, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('elbow', 'sleeve_lower', 'jacket', 'pill', { r: 0.058, len: 0.27 }, [0, -0.1, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('elbow', 'mitten', 'mittens', 'sphere', { r: 0.072 }, [0, -0.26, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('hip', 'thigh', 'pants', 'pill', { r: 0.076, len: 0.44 }, [0, -0.17, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('knee', 'shin', 'pants', 'pill', { r: 0.068, len: 0.42 }, [0, -0.18, 0], [0, 0, 0], [1, 1, 1], SIDES)
    ]
  },
  C: {
    id: 'C', name: 'Slouch', hipY: 0.84, hipX: 0.11, L1: 0.36, L2: 0.36, A1: 0.25, armOut: 0.2, slouch: 0.16,
    shoulder: [0.22, 0.42, 0], neck: [0, 0.52, 0.03], head: { r: 0.14, hc: 0.11 }, hat: 'beanie',
    boot: { r: 0.072, len: 0.30, z: 0.08 },
    note: 'Baggy bell-bottom pants, flared sleeves and a tall floppy cone beanie with a pompom — a laid-back park rat who happens to be on skis.',
    defs: () => [
      S('pelvis', 'jacket_body', 'jacket', 'pill', { r: 0.2, len: 0.6 }, [0, 0.25, 0], [0, 0, 0], [1.08, 1, 0.82]),
      S('shoulder', 'sleeve_upper', 'jacket', 'pill', { r: 0.072, len: 0.3 }, [0, -0.1, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('elbow', 'sleeve_cuff', 'jacket', 'cone', { rb: 0.1, rt: 0.068, h: 0.28, bevel: 0.03 }, [0, -0.13, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('elbow', 'mitten', 'mittens', 'sphere', { r: 0.065 }, [0, -0.28, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('hip', 'thigh', 'pants', 'pill', { r: 0.1, len: 0.44 }, [0, -0.16, 0], [0, 0, 0], [1, 1, 1], SIDES),
      S('knee', 'shin_flare', 'pants', 'cone', { rb: 0.145, rt: 0.095, h: 0.36, bevel: 0.04 }, [0, -0.21, 0], [0, 0, 0], [1, 1, 1], SIDES)
    ]
  }
};

export function buildSkier(id, { toon = true, female = false, pose = 'stand' } = {}) {
  const O = OPTIONS[id], N = {};
  const root = new THREE.Group(); root.name = `skidle_${O.name.toLowerCase()}${female ? '_f' : '_m'}`;
  const node = (name, parent, pos) => { const g = new THREE.Group(); g.name = name; g.position.set(...pos); parent.add(g); N[name] = g; return g; };
  node('pelvis', root, [0, O.hipY, 0]);
  node('neck', N.pelvis, O.neck);
  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    node('shoulder_' + s, N.pelvis, [O.shoulder[0] * sx, O.shoulder[1], O.shoulder[2]]);
    node('elbow_' + s, N['shoulder_' + s], [0, -O.A1, 0]);
    node('hip_' + s, N.pelvis, [O.hipX * sx, 0, 0]);
    node('knee_' + s, N['hip_' + s], [0, -O.L1, 0]);
    node('ankle_' + s, N['knee_' + s], [0, -O.L2, 0]);
  }
  const add = (d, parent, name, part, sx = 1) => {
    const mesh = new THREE.Mesh(geometry(d.type, d.dims), material(part, toon));
    mesh.name = name;
    mesh.position.set(d.pos[0] * sx, d.pos[1], d.pos[2]);
    mesh.rotation.set(d.rot[0], d.rot[1] * sx, d.rot[2] * sx);
    mesh.scale.set(...d.scl);
    mesh.userData.spec = { type: d.type, dims: d.dims, part };
    if (toon) { const o = new THREE.Mesh(mesh.geometry, outlineMaterial()); o.name = name + '_outline'; o.userData.outline = true; mesh.add(o); }
    parent.add(mesh);
  };
  for (const d of [...O.defs(), ...headDefs(O, female), ...gearDefs(O)]) {
    if (d.sides) for (const [s, sx] of [['L', 1], ['R', -1]]) add(d, N[d.node + '_' + s], d.name + '_' + s, d.sidePart ? d.part + '_' + s : d.part, sx);
    else add(d, N[d.node], d.name, d.part);
  }
  const rig = { root, N, O };
  applyPose(rig, pose);
  return rig;
}

const clamp = v => Math.max(-1, Math.min(1, v));
function ik(N, O, s, py, pz, pitch, ty, tz, extra = 0) {
  const L1 = O.L1, L2 = O.L2, dy = ty - py, dz = tz - pz;
  const D = Math.min(Math.hypot(dy, dz), (L1 + L2) * 0.9999);
  const td = Math.atan2(dz, -dy);
  const a1 = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)));
  const a2 = Math.acos(clamp((L2 * L2 + D * D - L1 * L1) / (2 * L2 * D)));
  const tT = td + a1, tS = td - a2;
  N['hip_' + s].rotation.x = -tT - pitch;
  N['knee_' + s].rotation.x = tT - tS;
  N['ankle_' + s].rotation.x = tS + extra;
}

export const POSES = ['rest', 'stand', 'tuck', 'carve', 'air', 'crash'];

export function applyPose(rig, pose) {
  const { root, N, O } = rig, L = O.L1 + O.L2, aY = O.hipY - L, sl = O.slouch || 0, P = N.pelvis;
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
  for (const n of Object.values(N)) n.rotation.set(0, 0, 0);
  const arms = (xL, zL, eL, xR, zR, eR) => {
    N.shoulder_L.rotation.set(xL, 0, zL); N.elbow_L.rotation.x = eL;
    N.shoulder_R.rotation.set(xR, 0, -zR); N.elbow_R.rotation.x = eR;
  };
  const body = (py, pz, pitch) => { P.position.set(0, py, pz); P.rotation.x = pitch; };
  let minY = 0;
  if (pose === 'rest') {
    body(O.hipY, 0, sl * 0.5); ik(N, O, 'L', O.hipY, 0, sl * 0.5, aY, 0); ik(N, O, 'R', O.hipY, 0, sl * 0.5, aY, 0);
    arms(0, O.armOut, 0, 0, O.armOut, 0); N.neck.rotation.x = -sl * 0.5;
  } else if (pose === 'stand') {
    const py = O.hipY - 0.07 * L, pz = -0.04, p = 0.2 + sl;
    body(py, pz, p); ik(N, O, 'L', py, pz, p, aY, 0.02); ik(N, O, 'R', py, pz, p, aY, 0.02);
    arms(-0.4, O.armOut, -0.6, -0.4, O.armOut, -0.6); N.neck.rotation.x = -p * 0.6;
  } else if (pose === 'tuck') {
    const py = O.hipY - 0.5 * L, pz = -0.2, p = 1.1 + sl * 0.3;
    body(py, pz, p); ik(N, O, 'L', py, pz, p, aY, 0.05); ik(N, O, 'R', py, pz, p, aY, 0.05);
    arms(-1.95, -0.3 + O.armOut * 0.35, -1.2, -1.95, -0.3 + O.armOut * 0.35, -1.2); N.neck.rotation.x = -p + 0.15;
  } else if (pose === 'carve') {
    root.rotation.set(0, -0.3, 0.42);
    const py = O.hipY - 0.22 * L, pz = -0.05, p = 0.4 + sl;
    body(py, pz, p); ik(N, O, 'L', py, pz, p, aY, -0.06); ik(N, O, 'R', py, pz, p, aY + 0.08, 0.12);
    arms(-0.3, O.armOut + 0.8, -0.5, -0.8, Math.max(0.1, O.armOut - 0.1), -0.6);
    N.neck.rotation.set(-p * 0.6, 0, -0.32);
  } else if (pose === 'air') {
    root.rotation.x = -0.15;
    const py = O.hipY - 0.1 * L, pz = 0, p = 0.3 + sl;
    body(py, pz, p); ik(N, O, 'L', py, pz, p, py - 0.62 * L, 0.12, -0.3); ik(N, O, 'R', py, pz, p, py - 0.62 * L, 0.12, -0.3);
    arms(-0.4, O.armOut + 1.05, -0.5, -0.4, O.armOut + 1.05, -0.5); N.neck.rotation.x = -0.15;
    minY = 0.55;
  } else if (pose === 'crash') {
    root.rotation.set(0.5, 0.7, 2.3);
    body(O.hipY, 0, 0.2);
    N.hip_L.rotation.set(-1.1, 0, 0.7); N.hip_R.rotation.set(0.5, 0, -0.9);
    N.knee_L.rotation.x = 0.5; N.knee_R.rotation.x = 1.3;
    N.ankle_L.rotation.set(-0.4, 0.9, 0); N.ankle_R.rotation.set(0.7, 0, 0.5);
    N.shoulder_L.rotation.set(-0.4, 0, 2.5); N.elbow_L.rotation.x = -0.9;
    N.shoulder_R.rotation.set(0.9, 0, -1.9); N.elbow_R.rotation.x = -0.3;
    N.neck.rotation.set(0.5, 0, 0.3);
    minY = 0.15;
  }
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true);
  root.position.y += minY - box.min.y;
  root.updateMatrixWorld(true);
}

export function countShapes(rig) {
  let n = 0; rig.root.traverse(o => { if (o.isMesh && o.userData.spec) n++; }); return n;
}

// Blender coords: X = skier's left, Y = back (character faces −Y), Z = up
const C = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
const Ci = C.clone().transpose();
const toB = v => [v.x, -v.z, v.y];

export function specFor(id, female = false) {
  const rig = buildSkier(id, { toon: false, female, pose: 'rest' });
  rig.root.updateMatrixWorld(true);
  const rows = [];
  rig.root.traverse(o => {
    if (!o.isMesh || !o.userData.spec) return;
    const M = C.clone().multiply(o.matrixWorld).multiply(Ci);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    M.decompose(p, q, s);
    const e = new THREE.Euler().setFromQuaternion(q, 'ZYX');
    rows.push({ name: o.name, ...o.userData.spec, color: PART_COLORS[o.userData.spec.part], pos: [p.x, p.y, p.z], rot: [e.x, e.y, e.z].map(a => THREE.MathUtils.radToDeg(a)), scale: [s.x, s.y, s.z] });
  });
  const joints = Object.entries(rig.N).map(([k, n]) => { const v = new THREE.Vector3(); n.getWorldPosition(v); return { name: k, pos: toB(v) }; });
  let top = 0; rig.root.traverse(o => { if (o.isMesh && !o.name.startsWith('ski')) { const b = new THREE.Box3().setFromObject(o, true); top = Math.max(top, b.max.y); } });
  return { rows, joints, height: top };
}
