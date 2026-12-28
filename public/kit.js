// Small modelling kit: every shape becomes an indexed, vertex-coloured geometry so shapes can be merged.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function seeded(seed) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

export const shade = (colour, k) => {
  const c = new THREE.Color(colour);
  return k > 1 ? c.lerp(new THREE.Color('#ffffff'), k - 1) : c.multiplyScalar(k);
};

const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

// A smooth skin over a stack of ellipses. rings: [y, radiusX, radiusZ, centreX, centreZ], lowest first.
// square < 1 makes the ellipses boxier.
export function loft(rings, seg = 14, sub = 3, square = 1) {
  const at = (i, k) => rings[Math.min(rings.length - 1, Math.max(0, i))][k] ?? 0;
  const pos = [];
  const index = [];
  const curve = (v) => Math.sign(v) * Math.abs(v) ** square;
  const rows = (rings.length - 1) * sub + 1;
  for (let r = 0; r < rows; r++) {
    const i = Math.min(Math.floor(r / sub), rings.length - 2);
    const t = r / sub - i;
    const [y, rx, rz, cx, cz] = [0, 1, 2, 3, 4].map((k) => spline(at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k), t));
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(cx + curve(Math.sin(a)) * Math.max(rx, 0.0005), y, cz + curve(Math.cos(a)) * Math.max(rz, 0.0005));
    }
  }
  for (let r = 0; r < rows - 1; r++)
    for (let j = 0; j < seg; j++) {
      const [a, b] = [r * seg + j, r * seg + ((j + 1) % seg)];
      index.push(a, b, a + seg, b, b + seg, a + seg);
    }
  const top = (rows - 1) * seg;
  const [low, high] = [rings[0], rings.at(-1)];
  pos.push(low[3] ?? 0, low[0], low[4] ?? 0, high[3] ?? 0, high[0], high[4] ?? 0);
  const centre = rows * seg;
  for (let j = 0; j < seg; j++) {
    const k = (j + 1) % seg;
    index.push(centre, k, j, centre + 1, top + j, top + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export const ball = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);
export const rod = (r1, r2, h, seg = 12) => new THREE.CylinderGeometry(r1, r2, h, seg);
export const pill = (r, h, seg = 8) => new THREE.CapsuleGeometry(r, h, 3, seg);
export const hoop = (r, tube, arc = Math.PI * 2, seg = 24, around = 6) => new THREE.TorusGeometry(r, tube, around, seg, arc);
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// points run up the outside and back down the inside
export const lathe = (points, seg = 16) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg);
export function slab(w, h, d, r = 0.03, seg = 2) {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  return g;
}

const matrix = new THREE.Matrix4();
const quaternion = new THREE.Quaternion();
const euler = new THREE.Euler();
export function place(g, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0], [sx, sy, sz] = [1, 1, 1]) {
  return g.applyMatrix4(matrix.compose(new THREE.Vector3(x, y, z), quaternion.setFromEuler(euler.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
}

export function paint(g, colour) {
  const c = new THREE.Color(colour);
  const n = g.attributes.position.count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
  g.deleteAttribute('uv');
  return g;
}

export function join(list) {
  const merged = mergeGeometries(list);
  if (!merged) throw new Error('Shapes could not be merged');
  list.forEach((g) => g.dispose());
  return merged;
}
