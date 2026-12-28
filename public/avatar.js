import * as THREE from 'three';
import * as kit from './kit.js';
const { rod, slab, place, paint, join, shade, seeded } = kit;

// The crowd is built with fewer polygons than players; everything else about it is the same.
let coarse = false;
const few = (n, least) => (coarse ? Math.max(least, Math.round(n * 0.6)) : n);
const loft = (rings, seg = 14, sub = 3, square) => kit.loft(rings, few(seg, 5), few(sub, 1), square);
const ball = (r, w = 12, h = 8) => kit.ball(r, few(w, 5), few(h, 4));
const pill = (r, h, seg = 8) => kit.pill(r, h, few(seg, 4));
const hoop = (r, tube, arc, seg = 24) => kit.hoop(r, tube, arc, few(seg, 8), few(6, 4));

// Each character is one skinned mesh (one draw call), modelled standing with arms down, facing +z.
const material = new THREE.MeshPhongMaterial({ vertexColors: true, specular: '#2a2a2a', shininess: 22 });

// name: [parent, x, y, z]. L is -x, R is +x.
const JOINTS = {
  base: [null, 0, 0, 0],
  hips: ['base', 0, 1.0, 0],
  spine: ['hips', 0, 1.12, 0],
  head: ['spine', 0, 1.62, 0],
  armL: ['spine', -0.205, 1.51, 0], foreL: ['armL', -0.205, 1.235, 0], handL: ['foreL', -0.205, 0.985, 0],
  armR: ['spine', 0.205, 1.51, 0], foreR: ['armR', 0.205, 1.235, 0], handR: ['foreR', 0.205, 0.985, 0],
  legL: ['hips', -0.1, 0.97, 0], shinL: ['legL', -0.1, 0.53, 0], footL: ['shinL', -0.1, 0.1, 0],
  legR: ['hips', 0.1, 0.97, 0], shinR: ['legR', 0.1, 0.53, 0], footR: ['shinR', 0.1, 0.1, 0],
};
const NAMES = Object.keys(JOINTS);
const ARM = [0.275, 0.25];
const LEG = [0.44, 0.43];
const { smoothstep, lerp } = THREE.MathUtils;

const shadowTexture = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const pen = c.getContext('2d');
  const g = pen.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,.75)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  pen.fillStyle = g;
  pen.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const shadowGeometry = new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2);
const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false });

function edit(g, change) {
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    change(v.fromBufferAttribute(p, i));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// ---- head and hair, modelled at true scale and enlarged slightly at the end ----
const HEAD = [
  [1.662, 0.03, 0.035, 0, 0.045], [1.676, 0.062, 0.068, 0, 0.034], [1.71, 0.091, 0.104, 0, 0.012], [1.76, 0.108, 0.122, 0, 0.002],
  [1.82, 0.115, 0.13, 0, -0.004], [1.88, 0.118, 0.136, 0, -0.01], [1.935, 0.107, 0.124, 0, -0.012], [1.972, 0.075, 0.088, 0, -0.012], [1.99, 0.022, 0.026, 0, -0.012],
];
const SKULL = new THREE.Vector3(0, 1.85, -0.01);

function headAt(y) {
  const above = HEAD.findIndex((r) => r[0] > y);
  const i = above < 0 ? HEAD.length - 1 : Math.max(1, above);
  const t = smoothstep(y, HEAD[i - 1][0], HEAD[i][0]) * 0.5 + THREE.MathUtils.clamp((y - HEAD[i - 1][0]) / (HEAD[i][0] - HEAD[i - 1][0]), 0, 1) * 0.5;
  return [1, 2, 4].map((k) => lerp(HEAD[i - 1][k], HEAD[i][k], t));
}

// Skull-shaped shell whose lower edge follows the hairline.
function shell(thickness, front = 1.915, side = 1.8, back = 1.7) {
  const unit = loft([[0, 1, 1], [1, 1, 1]], 32, 16);
  return edit(unit, (v) => {
    const azimuth = Math.atan2(v.x, v.z);
    const around = Math.abs(azimuth);
    const line = around < 1.45 ? lerp(front, side, smoothstep(around, 0.6, 1.45)) : lerp(side, back, smoothstep(around, 1.7, 2.4));
    const t = THREE.MathUtils.clamp(v.y, 0, 1);
    const centre = Math.hypot(v.x, v.z) < 0.5;
    const y = lerp(line, 1.99, 1 - (1 - t) ** 1.6);
    const [rx, rz, cz] = headAt(y);
    if (centre) v.set(0, y, cz);
    else v.set(Math.sin(azimuth) * rx, y, Math.cos(azimuth) * rz + cz);
    const out = v.clone().sub(SKULL).normalize();
    const depth = typeof thickness === 'function' ? thickness(v, out) : thickness;
    v.addScaledVector(out, t ? depth * Math.sqrt(smoothstep(t, 0, 0.3)) : -0.006);
  });
}

// A tapered lock of hair from a root point along a direction.
function lock(from, direction, length, width, curl = 0) {
  const g = loft([[0, width * 0.7, width * 0.5], [length * 0.35, width, width * 0.6, 0, curl * 0.3], [length * 0.75, width * 0.6, width * 0.4, 0, curl * 0.8], [length, 0.001, 0.001, 0, curl]], 7, 2);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
  return g.translate(from.x, from.y, from.z);
}

const onSkull = (azimuth, height, out = 0) => {
  const r = Math.cos(height);
  return new THREE.Vector3(Math.sin(azimuth) * r * (0.117 + out), SKULL.y + Math.sin(height) * (0.137 + out), SKULL.z + Math.cos(azimuth) * r * (0.134 + out));
};

function hair(style, colour) {
  const random = seeded(7 + style);
  const tones = [shade(colour, 0.82), shade(colour, 1), new THREE.Color(colour).multiplyScalar(1.3)];
  const parts = [];
  const add = (g, tone = 1) => parts.push(paint(g, tones[tone]));

  if (style === 0) {
    add(shell(0.01), 0);
    for (let i = 0; i < 90; i++) {
      const azimuth = i * 2.4;
      const height = 0.42 + 1.12 * ((i + 0.5) / 90);
      const root = onSkull(azimuth, height, -0.004);
      add(lock(root, new THREE.Vector3(root.x * 4 + (random() - 0.5) * 0.5, 0.2 + random() * 0.35, 0.8), 0.055 + random() * 0.03, 0.021, -0.012), i % 3);
    }
  } else if (style === 1) {
    add(shell((v, o) => 0.075 + 0.013 * Math.sin(o.x * 19) * Math.sin(o.y * 21 + 1) * Math.sin(o.z * 20), 1.9, 1.79, 1.7), 0);
    for (let i = 0; i < 130; i++) {
      const azimuth = i * 2.4;
      const height = -0.3 + 1.8 * ((i + 0.5) / 130);
      if (height < 0.45 && Math.abs(Math.atan2(Math.sin(azimuth), Math.cos(azimuth))) < 1.3) continue;
      add(place(ball(0.027 + random() * 0.012, 7, 5), onSkull(azimuth, height, 0.062).toArray()), i % 3);
    }
  } else if (style === 2) {
    add(shell(0.02, 1.925, 1.8, 1.68));
    for (let i = 0; i < 15; i++) {
      const a = lerp(1.25, Math.PI * 2 - 1.25, i / 14);
      const [x, z] = [Math.sin(a), Math.cos(a)];
      const low = 1.42 + random() * 0.05;
      add(loft([[low, 0.004, 0.004, x * 0.14, z * 0.15 - 0.03], [low + 0.1, 0.026, 0.02, x * 0.15, z * 0.155 - 0.025], [1.7, 0.034, 0.024, x * 0.128, z * 0.142 - 0.016], [1.86, 0.03, 0.02, x * 0.118, z * 0.132 - 0.01], [1.95, 0.01, 0.01, x * 0.07, z * 0.08 - 0.01]], 8, 3), i % 3);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) add(lock(new THREE.Vector3(s * 0.006, 1.985 - i * 0.004, 0.035 + i * 0.022), new THREE.Vector3(s, -0.62, 0.42 - i * 0.05), 0.15, 0.024, 0.03), i);
  } else if (style === 3) {
    add(shell(0.004, 1.91, 1.81, 1.72), 0);
    for (let i = 0; i < 13; i++) {
      const height = lerp(0.72, 2.85, i / 12);
      const out = new THREE.Vector3(0, Math.sin(height), Math.cos(height));
      const root = SKULL.clone().add(new THREE.Vector3(0, out.y * 0.128, out.z * 0.125));
      for (const s of [-1, 0, 1]) add(lock(root.clone().setX(s * 0.013), out.clone().add(new THREE.Vector3(s * 0.12, 0, -0.18)), (0.15 - Math.abs(i - 5) * 0.009) * (s ? 0.86 : 1), 0.022), s + 1);
    }
  } else {
    add(shell(0.012, 1.92, 1.8, 1.7));
    for (let i = 0; i < 14; i++) {
      const a = lerp(-1.5, 1.5, i / 13);
      add(lock(onSkull(a, 0.5, 0.004), new THREE.Vector3(-Math.sin(a) * 0.55, 0.75, -0.75), 0.15, 0.017, -0.045), i % 3);
    }
    add(place(ball(0.062, 14, 10), [0, 1.985, -0.085], [0.5, 0, 0], [1, 0.85, 1]));
    for (let i = 0; i < 3; i++) add(place(hoop(0.04, 0.019, Math.PI * 2, 14), [0, 1.99, -0.087], [1.2 + i * 0.5, i * 1.05, 0]), i);
    for (const s of [-1, 1]) add(lock(new THREE.Vector3(s * 0.088, 1.905, 0.075), new THREE.Vector3(s * 0.15, -1, 0.12), 0.15, 0.009, 0.01), 2);
  }
  return parts;
}

function headParts(look) {
  const parts = [];
  const add = (g, colour) => parts.push(paint(g, colour));
  const { skin } = look;
  const dark = shade(skin, 0.72);
  const lip = new THREE.Color(skin).lerp(new THREE.Color('#a03048'), 0.45);

  add(loft(HEAD, 24, 3), skin);
  for (const s of [-1, 1]) {
    add(place(ball(0.021, 12, 8), [s * 0.043, 1.832, 0.111], [0, s * 0.2, 0], [1.15, 0.86, 0.72]), '#f3efe9');
    add(place(ball(0.0115, 10, 6), [s * 0.041, 1.832, 0.1235], [0, s * 0.15, 0], [1, 1, 0.4]), '#5a3a22');
    add(place(ball(0.0062, 8, 6), [s * 0.041, 1.832, 0.1275], [0, 0, 0], [1, 1, 0.4]), '#0a0608');
    add(place(ball(0.0025, 6, 4), [s * 0.041 + 0.004, 1.8365, 0.1298]), '#ffffff');
    // eyelids: the top slice of a slightly larger eyeball
    add(place(new THREE.SphereGeometry(0.0228, 12, 5, 0, Math.PI * 2, 0, 1.05), [s * 0.043, 1.833, 0.1115], [-0.05, s * 0.2, 0], [1.17, 0.88, 0.8]), shade(skin, 0.84));
    add(place(new THREE.SphereGeometry(0.0222, 12, 4, 0, Math.PI * 2, 2.2, 0.95), [s * 0.043, 1.832, 0.1108], [0, s * 0.2, 0], [1.15, 0.8, 0.76]), skin);
    add(place(pill(0.0048, 0.036, 6), [s * 0.045, 1.866, 0.122], [0, s * 0.3, Math.PI / 2 + s * 0.02], [1.2, 1, 0.8]), shade(look.hair, 0.7));
    // ears
    add(place(ball(0.027, 10, 8), [s * 0.114, 1.815, -0.01], [0, s * 0.35, s * -0.12], [0.42, 1.15, 0.8]), skin);
    add(place(ball(0.016, 8, 6), [s * 0.1215, 1.818, -0.004], [0, s * 0.35, 0], [0.4, 1.1, 0.75]), dark);
    add(place(ball(0.0085, 8, 6), [s * 0.0115, 1.784, 0.133], [0, 0, 0], [1, 0.8, 1]), skin);
    add(place(ball(0.004, 6, 4), [s * 0.0085, 1.7785, 0.139]), shade(skin, 0.4));
    add(place(ball(0.0045, 6, 4), [s * 0.0305, 1.7435, 0.1155]), dark);
  }
  add(loft([[1.778, 0.006, 0.006, 0, 0.138], [1.788, 0.0125, 0.0135, 0, 0.137], [1.81, 0.0085, 0.011, 0, 0.132], [1.848, 0.0065, 0.007, 0, 0.121]], 10, 3), skin);
  // a slight smile: arcs of a circle centred above the mouth
  const arc = (r, tube, sweep, y, z) => place(hoop(r, tube, sweep, 14), [0, y + r, z], [0, 0, -Math.PI / 2 - sweep / 2]);
  add(arc(0.06, 0.0052, 0.78, 1.7425, 0.1175), shade(lip, 0.85));
  add(arc(0.055, 0.0068, 0.62, 1.7325, 0.1165), lip);
  add(arc(0.058, 0.0016, 0.95, 1.7385, 0.1235), '#3a141c');

  const locks = hair(look.style, look.hair);
  if (look.acc === 2) {
    // whatever the hairstyle, it has to fit under the cap
    for (const g of locks)
      edit(g, (v) => {
        const r = Math.hypot(v.x / 0.118, (v.y - SKULL.y) / 0.137, (v.z - SKULL.z) / 0.135);
        const limit = lerp(2.2, 1.02, smoothstep(v.y, 1.78, 1.89));
        if (r > limit) v.sub(SKULL).multiplyScalar(limit / r).add(SKULL);
      });
    add(shell(0.024, 1.895, 1.885, 1.865), '#c8ff2e');
    add(place(ball(0.011, 8, 6), [0, 2.016, -0.012], [0, 0, 0], [1, 0.6, 1]), '#8fbf10');
    const brim = edit(slab(0.2, 0.011, 0.13, 0.005), (v) => {
      v.x *= 1 - 0.32 * smoothstep(v.z, 0, 0.065);
      v.y -= v.x * v.x * 2.6;
    });
    add(place(brim, [0, 1.909, 0.182], [0.14, 0, 0]), '#a5dc18');
    add(place(slab(0.055, 0.032, 0.008, 0.004), [0, 1.947, 0.1425], [-0.3, 0, 0]), '#17171f');
    for (let i = 0; i < 6; i++) add(place(hoop(0.151, 0.0017, 1.05, 10), [0, 1.862, -0.011], [0, (i * Math.PI) / 3, 0.5]), '#8fbf10');
  }
  parts.push(...locks);

  if (look.acc === 1) {
    for (const s of [-1, 1]) {
      add(place(ball(0.034, 14, 8), [s * 0.043, 1.83, 0.128], [0, s * 0.24, 0], [1.08, 0.82, 0.36]), '#08080c');
      add(place(hoop(0.034, 0.0032, Math.PI * 2, 18), [s * 0.043, 1.83, 0.1335], [0, s * 0.24, 0], [1.08, 0.82, 1]), '#d9b45a');
      add(place(rod(0.003, 0.003, 0.135, 6), [s * 0.102, 1.838, 0.058], [Math.PI / 2, 0, s * 0.24]), '#d9b45a');
    }
    add(place(rod(0.003, 0.003, 0.028, 6), [0, 1.838, 0.143], [0, 0, Math.PI / 2]), '#d9b45a');
  }
  if (look.acc === 3) {
    const wide = look.style === 1 ? 0.2 : 0.146;
    const tall = (look.style === 1 ? 0.245 : 0.175) + (look.style === 4 ? 0.01 : 0);
    add(place(hoop(1, 0.075, Math.PI, 28), [0, 1.835, -0.012], [0, 0, 0], [wide, tall, 0.16]), '#1b1d2b');
    add(place(hoop(1, 0.03, Math.PI, 28), [0, 1.8365, -0.012], [0, 0, 0], [wide + 0.009, tall + 0.009, 0.26]), '#35e6ff');
    for (const s of [-1, 1]) {
      const cup = wide - 0.116;
      add(place(rod(0.042, 0.045, 0.024, 18), [s * 0.126, 1.815, -0.008], [0, 0, Math.PI / 2]), '#0c0d14');
      add(place(rod(0.037, 0.04, cup + 0.02, 18), [s * (0.13 + cup / 2), 1.815, -0.008], [0, 0, (s * -Math.PI) / 2]), '#1b1d2b');
      add(place(hoop(0.029, 0.005, Math.PI * 2, 18), [s * (0.142 + cup), 1.815, -0.008], [0, Math.PI / 2, 0]), '#35e6ff');
    }
  }
  for (const g of parts) g.translate(0, -1.62, 0).scale(1.16, 1.16, 1.16).translate(0, 1.592, 0);
  return parts;
}

// ---- body ----
function buildGeometry(look) {
  const all = [];
  // weight(y) gives how much of the vertex follows `below` instead of `bone`
  const add = (g, colour, bone, below = bone, weight = () => 0) => {
    if (colour) paint(g, colour);
    const p = g.attributes.position;
    const indices = new Uint16Array(p.count * 4);
    const weights = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const w = weight(p.getY(i));
      indices.set([NAMES.indexOf(bone), NAMES.indexOf(below)], i * 4);
      weights.set([1 - w, w], i * 4);
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    all.push(g);
  };
  const bend = (y, reach) => (v) => 1 - smoothstep(v, y - reach, y + reach);
  const { skin, top, pants } = look;
  const trim = shade(top, 0.68);
  const seam = shade(pants, 0.6);
  const waist = bend(1.12, 0.09);

  for (const g of headParts(look)) add(g, null, 'head');

  // neck, then shirt with soft folds near the waist
  add(loft([[1.5, 0.075, 0.07, 0, -0.012], [1.57, 0.057, 0.06, 0, -0.008], [1.64, 0.053, 0.058, 0, 0], [1.71, 0.056, 0.062, 0, 0.004]], 14), skin, 'spine');
  const shirt = loft([
    [0.88, 0.19, 0.138], [0.9, 0.193, 0.141], [0.98, 0.186, 0.136], [1.1, 0.166, 0.116, 0, 0.004], [1.24, 0.174, 0.119, 0, 0.008],
    [1.38, 0.198, 0.128, 0, 0.01], [1.46, 0.212, 0.116, 0, 0.002], [1.51, 0.196, 0.094, 0, -0.006], [1.55, 0.135, 0.078, 0, -0.01], [1.575, 0.082, 0.072, 0, -0.012],
  ], 26, 4, 0.88);
  edit(shirt, (v) => {
    const fold = Math.sin(v.y * 62 + v.x * 22) * 0.0035 * (1 - smoothstep(v.y, 1.08, 1.3));
    v.x *= 1 + fold * 4;
    v.z *= 1 + fold * 7;
  });
  add(shirt, top, 'spine', 'hips', waist);
  add(place(hoop(1, 0.1, Math.PI * 2, 22), [0, 1.573, -0.008], [Math.PI / 2 + 0.12, 0, 0], [0.079, 0.073, 0.1]), trim, 'spine');
  add(place(hoop(1, 0.05, Math.PI * 2, 26), [0, 0.884, 0], [Math.PI / 2, 0, 0], [0.186, 0.134, 0.16]), trim, 'hips');
  // chain
  add(place(hoop(1, 0.045, Math.PI * 2, 26), [0, 1.522, 0.046], [Math.PI / 2 + 0.6, 0, 0], [0.088, 0.125, 0.09]), '#e2bd62', 'spine');
  add(place(ball(0.015, 8, 6), [0, 1.44, 0.152], [0, 0, 0], [1, 1.2, 0.4]), '#e2bd62', 'spine');

  // pelvis
  add(loft([[0.86, 0.1, 0.09, 0, -0.005], [0.9, 0.155, 0.112, 0, -0.005], [0.97, 0.16, 0.113], [1.03, 0.148, 0.104]], 20, 3, 0.9), pants, 'hips');

  for (const [side, s] of [['L', -1], ['R', 1]]) {
    const x = s * 0.205;
    const [arm, fore, hand, leg, shin, foot] = ['arm', 'fore', 'hand', 'leg', 'shin', 'foot'].map((n) => n + side);
    const elbow = bend(1.235, 0.05);
    const sleeve = loft([[1.3, 0.056, 0.058, x], [1.325, 0.06, 0.063, x], [1.4, 0.057, 0.066, x], [1.47, 0.055, 0.068, x - s * 0.006], [1.525, 0.044, 0.055, x - s * 0.018], [1.552, 0.014, 0.02, x - s * 0.034]], 16);
    add(sleeve, top, arm);
    add(place(hoop(1, 0.09, Math.PI * 2, 18), [x, 1.304, 0], [Math.PI / 2, 0, 0], [0.055, 0.057, 0.07]), trim, arm);
    add(loft([
      [0.965, 0.021, 0.029, x], [1.0, 0.023, 0.03, x], [1.08, 0.031, 0.034, x], [1.17, 0.04, 0.04, x], [1.235, 0.036, 0.039, x, -0.003], [1.29, 0.041, 0.043, x], [1.36, 0.046, 0.049, x], [1.42, 0.04, 0.045, x],
    ], 12), skin, arm, fore, elbow);

    // hand, palm facing the thigh
    add(loft([[0.89, 0.013, 0.035, x], [0.91, 0.017, 0.041, x], [0.945, 0.018, 0.039, x], [0.985, 0.02, 0.028, x]], 12), skin, hand);
    for (let f = 0; f < 4; f++) {
      const z = 0.0285 - f * 0.019;
      const length = [0.031, 0.036, 0.033, 0.025][f];
      add(place(pill(0.0092, length, 6), [x - s * 0.001, 0.888 - length / 2, z], [0, 0, s * -0.12]), skin, hand);
      add(place(pill(0.0083, length * 0.7, 6), [x - s * 0.013, 0.877 - length * 1.42, z], [0, 0, s * -0.6]), skin, hand);
    }
    add(place(pill(0.0105, 0.04, 6), [x - s * 0.011, 0.925, 0.044], [-0.6, 0, s * -0.3]), skin, hand);
    if (s < 0) add(place(hoop(1, 0.2, Math.PI * 2, 18), [x, 1.002, 0], [Math.PI / 2, 0, 0], [0.026, 0.034, 0.045]), '#16161e', fore);
    if (s < 0) add(place(rod(0.017, 0.017, 0.012, 14), [x - 0.029, 1.002, 0], [0, 0, Math.PI / 2]), '#e2bd62', fore);

    // trouser leg, creased at the knee and gathered at the ankle
    const lx = s * 0.1;
    const cloth = loft([
      [0.085, 0.052, 0.062, lx, -0.008], [0.12, 0.056, 0.066, lx, -0.006], [0.2, 0.055, 0.064, lx, -0.008], [0.35, 0.064, 0.074, lx, -0.012], [0.47, 0.062, 0.067, lx, -0.002],
      [0.54, 0.066, 0.071, lx, 0.004], [0.62, 0.071, 0.077, lx], [0.78, 0.082, 0.092, lx], [0.9, 0.082, 0.1, lx * 0.95], [0.98, 0.058, 0.075, lx * 0.85],
    ], 16, 4);
    edit(cloth, (v) => {
      const near = Math.max(1 - Math.abs(v.y - 0.15) / 0.11, 0.8 * (1 - Math.abs(v.y - 0.53) / 0.1), 0);
      const k = 1 + Math.sin(v.y * 150 + v.z * 18) * 0.045 * near;
      v.x = lx + (v.x - lx) * k;
      v.z *= k;
    });
    add(cloth, pants, leg, shin, bend(0.53, 0.06));
    add(place(hoop(1, 0.06, Math.PI * 2, 18), [lx, 0.092, -0.008], [Math.PI / 2, 0, 0], [0.052, 0.062, 0.13]), seam, shin);
    add(place(pill(0.0028, 0.085, 5), [s * 0.13, 0.83, 0.078], [0.1, 0, s * 0.4]), seam, leg);

    // trainers: sole, upper, toe cap, tongue and laces
    const along = (rings, square) => loft(rings.map(([z, w, h, y]) => [z, w, h, 0, -y]), 14, 3, square).rotateX(Math.PI / 2).translate(lx, 0, 0);
    add(along([[-0.092, 0.03, 0.016, 0.02], [-0.075, 0.043, 0.019, 0.02], [0.02, 0.043, 0.019, 0.02], [0.11, 0.052, 0.019, 0.02], [0.17, 0.042, 0.017, 0.023], [0.192, 0.016, 0.012, 0.026]], 0.75), '#f5f5f5', foot);
    add(along([[-0.084, 0.024, 0.03, 0.06], [-0.066, 0.038, 0.044, 0.068], [0.0, 0.04, 0.05, 0.068], [0.06, 0.043, 0.035, 0.058], [0.12, 0.046, 0.024, 0.047], [0.165, 0.034, 0.016, 0.04], [0.182, 0.012, 0.008, 0.036]], 0.9), trim, foot);
    add(along([[0.115, 0.047, 0.018, 0.04], [0.15, 0.042, 0.018, 0.038], [0.184, 0.018, 0.01, 0.034]], 0.9), '#e9e9ee', foot);
    add(place(slab(0.044, 0.012, 0.075, 0.005), [lx, 0.101, 0.05], [0.52, 0, 0]), '#e9e9ee', foot);
    for (let i = 0; i < 4; i++) add(place(pill(0.0038, 0.044, 5), [lx, 0.119 - i * 0.0125, 0.034 + i * 0.019], [0, 0, Math.PI / 2 + (i % 2 ? 0.2 : -0.2)]), '#ffffff', foot);
  }
  return join(all);
}

export function makeAvatar(look, inCrowd = false) {
  coarse = inCrowd;
  const root = new THREE.Group();
  const bones = {};
  for (const name of NAMES) {
    const [parent, x, y, z] = JOINTS[name];
    const [, px, py, pz] = JOINTS[parent] || [0, 0, 0, 0];
    bones[name] = new THREE.Bone();
    bones[name].position.set(x - px, y - py, z - pz);
    if (parent) bones[parent].add(bones[name]);
  }
  const mesh = new THREE.SkinnedMesh(buildGeometry(look), material);
  mesh.add(bones.base);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(Object.values(bones)));
  // fixed bounds roomy enough for every pose, so three.js never has to skin vertices on the CPU to find them
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 1.6);
  const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
  shadow.position.y = 0.045;
  root.add(mesh, shadow);
  return {
    root,
    bones,
    dispose() {
      mesh.geometry.dispose();
      mesh.skeleton.dispose();
    },
  };
}

// ---- posing: hands and feet are given targets, elbows and knees follow ----
const v = Array.from({ length: 8 }, () => new THREE.Vector3());
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const flat = new THREE.Quaternion();
const e = new THREE.Euler();

// sign +1 folds the lower bone backwards (knee), -1 forwards (elbow). pole is where the joint points.
function reach(upper, lower, [l1, l2], target, pole, sign) {
  const [n, p, up, x, y, z] = v;
  n.copy(target).sub(upper.position);
  const length = THREE.MathUtils.clamp(n.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.001);
  n.normalize();
  p.copy(pole).addScaledVector(n, -pole.dot(n)).normalize();
  const a = Math.acos((l1 * l1 + length * length - l2 * l2) / (2 * l1 * length));
  up.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(p, Math.sin(a));
  y.copy(up).negate();
  z.copy(p).addScaledVector(up, -p.dot(up)).normalize().multiplyScalar(sign);
  x.crossVectors(y, z);
  upper.quaternion.setFromRotationMatrix(m4.makeBasis(x, y, z));
  lower.rotation.x = sign * (Math.PI - Math.acos((l1 * l1 + l2 * l2 - length * length) / (2 * l1 * l2)));
}

const target = new THREE.Vector3();
const pole = new THREE.Vector3();
const inverse = new THREE.Matrix4();

// out / up / forward are measured from the shoulder
function hand(b, i, out, up, forward, poleOut = 0.5, poleUp = -0.6, poleForward = -0.6) {
  const s = i ? 1 : -1;
  const side = i ? 'R' : 'L';
  const arm = b['arm' + side];
  target.set(s * out, up, forward).add(arm.position);
  reach(arm, b['fore' + side], ARM, target, pole.set(s * poleOut, poleUp, poleForward), -1);
}

// Foot position on the floor. tip > 0 points the toes down.
function foot(b, i, x, up, forward, tip = 0, turn = 0.15) {
  const s = i ? 1 : -1;
  const side = i ? 'R' : 'L';
  const [leg, shin, end] = [b['leg' + side], b['shin' + side], b['foot' + side]];
  b.hips.updateMatrix();
  target.set(s * x, 0.1 + up, forward).applyMatrix4(inverse.copy(b.hips.matrix).invert());
  reach(leg, shin, LEG, target, pole.set(s * 0.22, 0, 1), 1);
  q.copy(b.hips.quaternion).multiply(leg.quaternion).multiply(shin.quaternion).invert();
  end.quaternion.copy(q).multiply(flat.setFromEuler(e.set(tip, s * turn, 0)));
}

const ROBOT = [
  // spine turn, head turn, then left and right hand: out, up, forward
  [0.35, -0.6, 0.02, 0.0, 0.42, 0.12, -0.36, 0.2],
  [0.0, 0.5, 0.36, 0.2, 0.05, 0.3, -0.2, 0.18],
  [-0.35, 0.6, 0.12, -0.36, 0.2, 0.02, 0.0, 0.42],
  [0.0, -0.5, 0.3, -0.2, 0.18, 0.36, 0.2, 0.05],
];

// Poses beyond the six player dances, for the regulars only.
export const POSE = { DJ: 6, STOOL: 7, SOFA: 8 };

// beat is a running count of musical beats, so everyone moves on the same clock.
export function animate(av, beat, dance, walking, air = 0) {
  const b = av.bones;
  const dip = 0.5 + 0.5 * Math.cos(beat * Math.PI * 2); // 1 on the beat
  const sway = Math.sin(beat * Math.PI);
  const both = [0, 1];
  const hips = (x, y, z = 0) => b.hips.position.set(x, 1 + y, z);
  b.base.rotation.y = 0;
  b.base.position.y = air;
  b.hips.rotation.set(0, 0, 0);
  b.spine.rotation.set(0, 0, 0);
  b.head.rotation.set(0, 0, 0);

  if (walking) {
    const f = beat * 6;
    hips(0, -0.07 + Math.abs(Math.sin(f)) * 0.05);
    b.hips.rotation.y = Math.cos(f) * 0.12;
    b.spine.rotation.set(0.16, -Math.cos(f) * 0.28, 0);
    b.head.rotation.set(-0.1, Math.cos(f) * 0.14, 0);
    for (const i of both) {
      const g = f + i * Math.PI;
      const lift = Math.max(0, -Math.sin(g));
      foot(b, i, 0.085, lift * 0.24, Math.cos(g) * 0.34 - 0.03, Math.cos(g) > 0 ? -0.25 * Math.cos(g) : -0.8 * Math.cos(g), 0.05);
      hand(b, i, 0.05, -0.27, 0.13 - Math.cos(g) * 0.24, 0.25, -0.3, -1);
    }
  } else if (dance === 1) {
    hips(sway * 0.03, -0.04 - dip * 0.09, -0.02);
    b.spine.rotation.set(0.08 + dip * 0.08, sway * 0.22, 0);
    b.head.rotation.x = dip * 0.22 - 0.05;
    for (const i of both) {
      const up = Math.max(0, i ? sway : -sway);
      foot(b, i, 0.16, up * 0.07, 0.02, up * 0.35, 0.3);
      hand(b, i, 0.05, -0.2 + (i ? sway : -sway) * 0.1, 0.27 + (i ? sway : -sway) * 0.06, 0.8, -0.6, -0.3);
    }
  } else if (dance === 2) {
    hips(sway * 0.07, -0.03 - dip * 0.06);
    b.hips.rotation.z = sway * 0.06;
    b.spine.rotation.set(-0.06, 0, -sway * 0.16);
    b.head.rotation.set(-0.18 + dip * 0.14, 0, sway * 0.1);
    for (const i of both) {
      foot(b, i, 0.17, 0, 0, 0, 0.3);
      hand(b, i, 0.13 + (i ? sway : -sway) * 0.1, 0.42 + dip * 0.05, 0.08, 1, 0.1, 0.1);
    }
  } else if (dance === 3) {
    hips(0, -0.08 - dip * 0.03);
    b.spine.rotation.set(0.12, Math.cos(beat * Math.PI) * 0.2, 0);
    b.head.rotation.x = dip * 0.12;
    for (const i of both) {
      const g = beat * Math.PI + i * Math.PI;
      const lift = Math.max(0, -Math.sin(g));
      foot(b, i, 0.1, lift * 0.24, Math.cos(g) * 0.24, lift * 0.4, 0.1);
      hand(b, i, 0.05, -0.24 + Math.abs(Math.cos(g)) * 0.05, 0.16 - Math.cos(g) * 0.2, 0.4, -0.3, -1);
    }
  } else if (dance === 4) {
    const c = (beat / 4) % 1;
    const flow = Math.sin(c * Math.PI) ** 2;
    b.base.rotation.y = smoothstep(c, 0.08, 0.92) * Math.PI * 2;
    hips(0, -0.03 - (1 - flow) * dip * 0.08);
    b.spine.rotation.set(0, -flow * 0.25, 0);
    b.head.rotation.y = flow * 0.4;
    for (const i of both) {
      foot(b, i, 0.13, Math.max(0, i ? sway : -sway) * 0.09 * flow, 0, 0, 0.2);
      hand(b, i, lerp(0.1, 0.46, flow), lerp(-0.3, 0.06, flow), lerp(0.25, 0.08, flow), 0.4, -0.8, -0.4);
    }
  } else if (dance === 5) {
    const step = Math.floor(beat);
    const snap = smoothstep(beat - step, 0, 0.22);
    const [from, to] = [ROBOT[(step + 3) % 4], ROBOT[step % 4]];
    const p = to.map((value, k) => lerp(from[k], value, snap));
    hips(0, -0.05 - (step % 2 ? snap : 1 - snap) * 0.03);
    b.spine.rotation.y = p[0];
    b.head.rotation.y = p[1];
    for (const i of both) {
      foot(b, i, 0.14, 0, 0);
      hand(b, i, p[2 + i * 3], p[3 + i * 3], p[4 + i * 3], 1, -0.2, -0.2);
    }
  } else if (dance === POSE.DJ) {
    const hype = smoothstep(Math.sin((beat * Math.PI) / 16), 0.3, 0.6);
    hips(sway * 0.02, -0.03 - dip * 0.04);
    b.spine.rotation.set(0.14 - hype * 0.12, sway * 0.08, 0);
    b.head.rotation.set(0.2 - hype * 0.3 + dip * 0.15, sway * 0.1, 0);
    for (const i of both) foot(b, i, 0.14, 0, 0);
    hand(b, 0, 0.12 + sway * 0.03, -0.3, 0.36, 0.8, -0.3, -0.5);
    hand(b, 1, lerp(0.14, 0.12, hype), lerp(-0.3, 0.42 + dip * 0.05, hype), lerp(0.36, 0.14, hype), 1, -0.1, -0.2);
  } else if (dance === POSE.STOOL) {
    hips(0, 0.01);
    b.spine.rotation.set(0.14, sway * 0.04, 0);
    b.head.rotation.set(dip * 0.06, Math.sin(beat * 0.25) * 0.5, 0);
    for (const i of both) foot(b, i, 0.13, 0.26, 0.26, 0.1);
    hand(b, 0, 0.02, -0.22, 0.42);
    hand(b, 1, 0.04, -0.2 + 0.03 * sway, 0.42);
  } else if (dance === POSE.SOFA) {
    hips(0, -0.37);
    b.spine.rotation.set(-0.16, 0, 0);
    b.head.rotation.set(0.12 + dip * 0.08, Math.sin(beat * 0.2) * 0.5, 0);
    for (const i of both) foot(b, i, 0.15, i ? Math.abs(sway) * 0.03 : 0, 0.48, i ? -Math.abs(sway) * 0.12 : 0, 0.2);
    hand(b, 0, 0.03, -0.38, 0.27);
    hand(b, 1, 0.42, -0.02, -0.12, 0.2, -1, 0);
  } else {
    hips(sway * 0.015, -0.001 - dip * 0.005);
    b.hips.rotation.z = sway * 0.025;
    b.spine.rotation.set(0.02, sway * 0.04, -sway * 0.03);
    b.head.rotation.x = dip * 0.09;
    for (const i of both) {
      foot(b, i, 0.115, 0, 0, 0, 0.22);
      hand(b, i, 0.085, -0.507 + dip * 0.006, 0.035, 0.3, 0, -1);
    }
  }
  // mid-jump: tuck the legs and throw the arms out
  if (air > 0)
    for (const i of both) {
      foot(b, i, 0.13, air * 0.4, 0.06, air * 0.6);
      hand(b, i, 0.25, -0.1 + air * 0.4, 0.15, 0.8, -0.4, -0.3);
    }
}
