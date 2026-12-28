import * as THREE from 'three';
import { makeAvatar, animate, POSE } from './avatar.js';
import { HAIRS, ACCESSORIES } from './shared.js';
import { ball, rod, pill, hoop, box, lathe, slab, place, paint, join, shade, seeded } from './kit.js';

const NEON = ['#ff2e88', '#35e6ff', '#c8ff2e', '#8b3dff', '#ff8a1f'];
const CLUB = ['#d63cff', '#3346ff', '#ff3ad6', '#7a35ff', '#1f9dff']; // the room's own violet-to-blue palette
const BLUE = '#2b5bff';
const UP = Math.PI / 2;

function painted(width, height, draw, repeat = [1, 1]) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat);
  texture.anisotropy = 4;
  return texture;
}

export function makeRoom() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05020f');
  scene.fog = new THREE.Fog('#0a0424', 28, 62);
  const random = seeded(11);

  // Physically based shading costs about 4x more on integrated graphics, so only metal and glass use it.
  const surfaces = {
    matte: new THREE.MeshLambertMaterial({ vertexColors: true }),
    gloss: new THREE.MeshPhongMaterial({ vertexColors: true, specular: '#55506a', shininess: 45 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.45, depthWrite: false }),
  };
  // Everything that never moves is collected here and merged into one mesh per surface.
  const still = { matte: [], gloss: [], metal: [], glow: [], glass: [] };
  const prop = (surface, colour, geometry, at, turn, scale) => still[surface].push(place(paint(geometry, colour), at, turn, scale));
  const add = (object, x = 0, y = 0, z = 0, parent = scene) => {
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  };
  const glow = (color, extra) => new THREE.MeshBasicMaterial({ color, ...extra });
  const mesh = (geometry, material) => new THREE.Mesh(geometry, material);

  // ---- light ----
  scene.add(new THREE.HemisphereLight('#8a78ff', '#4a1a80', 1.35));
  const front = new THREE.DirectionalLight('#d3c2ff', 0.95);
  add(front, 3, 9, 16);
  const lamps = [-7, 0, 7].map((x) => add(new THREE.PointLight('#d63cff', 80, 26), x, 5.5, -1));

  // ---- shell ----
  prop('gloss', '#0d0620', box(30, 0.2, 46), [0, -0.11, 9]);
  prop('matte', '#0c0524', box(30, 10, 0.3), [0, 5, -14.2]);
  for (const s of [-1, 1]) {
    prop('matte', '#0c0524', box(0.3, 10, 46), [s * 15.2, 5, 9]);
    prop('gloss', '#08041a', slab(0.12, 0.35, 30), [s * 15, 0.17, 1]);
  }

  // ---- dance floor ----
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1.43, 0.04, 1.43), glow('#ffffff'), 80);
  const spot = new THREE.Matrix4();
  const tint = new THREE.Color();
  for (let n = 0; n < 80; n++) {
    tiles.setMatrixAt(n, spot.makeTranslation(((n % 10) - 4.5) * 1.5, 0.01, (Math.floor(n / 10) - 3.5) * 1.5));
    tiles.setColorAt(n, tint.set('#000000'));
  }
  scene.add(tiles);
  for (const s of [-1, 1]) {
    prop('metal', '#8a86a0', slab(15.4, 0.07, 0.16, 0.02), [0, 0.02, s * 6.1]);
    prop('metal', '#8a86a0', slab(0.16, 0.07, 12.36, 0.02), [s * 7.62, 0.02, 0]);
  }

  // ---- stage and DJ booth ----
  prop('gloss', '#24133b', slab(9.4, 0.9, 3.5, 0.06), [0, 0.45, -11.8]);
  prop('metal', '#8a86a0', slab(9.5, 0.06, 3.6, 0.02), [0, 0.89, -11.8]);
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) prop('gloss', '#2b1847', slab(1.1, 0.3, 0.9, 0.03), [s * 5.2, 0.15 + i * 0.3, -11.1 - i * 0.35]);
  }
  for (let i = 0; i < 18; i++) prop('glow', i % 2 ? '#3346ff' : '#d63cff', box(0.36, 0.05, 0.02), [(i - 8.5) * 0.51, 0.7, -10.03]);
  // faceted front
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.74;
    prop('gloss', i % 2 ? '#1c1030' : '#2f1a50', slab(0.72, 1.06, 0.3, 0.03), [x, 1.44, -10.24], [i % 2 ? -0.1 : 0.06, i % 2 ? 0.16 : -0.16, 0]);
    prop('glow', CLUB[i % 5], box(0.03, 0.9, 0.03), [x + 0.37, 1.44, -10.05]);
  }
  prop('gloss', '#100818', slab(5.4, 0.08, 1.05, 0.03), [0, 2.0, -10.55]);
  prop('matte', '#100818', slab(5.2, 1.05, 0.5, 0.03), [0, 1.44, -10.6]);
  const boothStrip = add(mesh(new THREE.BoxGeometry(5.42, 0.045, 0.03), glow('#d63cff')), 0, 1.99, -10.01);

  const DESK = 2.04;
  const jogs = [-0.85, 0.85].map((x) => {
    prop('gloss', '#17171f', slab(0.72, 0.1, 0.8, 0.025), [x, DESK + 0.05, -10.55]);
    prop('metal', '#9a9ab0', rod(0.255, 0.27, 0.035, 36), [x, DESK + 0.11, -10.6]);
    prop('gloss', '#0a1a2a', slab(0.4, 0.02, 0.2, 0.01), [x, DESK + 0.125, -10.26], [0.35, 0, 0]);
    prop('glow', '#1f8fb0', box(0.35, 0.004, 0.13), [x, DESK + 0.137, -10.262], [0.35, 0, 0]);
    for (let i = 0; i < 14; i++) prop('glow', i % 3 ? '#c8ff2e' : '#ff8a1f', box(0.012, 0.004, 0.02 + ((i * 7) % 5) * 0.018), [x - 0.15 + i * 0.023, DESK + 0.14, -10.262], [0.35, 0, 0]);
    for (let i = 0; i < 8; i++) prop('glow', NEON[i % 5], slab(0.055, 0.012, 0.035, 0.005), [x - 0.27 + i * 0.077, DESK + 0.105, -10.9]);
    prop('metal', '#d0d0dd', slab(0.03, 0.03, 0.05, 0.006), [x + 0.32, DESK + 0.115, -10.75]);
    prop('matte', '#050508', box(0.012, 0.004, 0.26), [x + 0.32, DESK + 0.101, -10.72]);
    const jog = new THREE.Group();
    jog.add(mesh(join([paint(rod(0.215, 0.215, 0.02, 32), '#22232f'), place(paint(hoop(0.2, 0.008, UP * 4, 32), '#c9c9d8'), [0, 0.012, 0], [UP, 0, 0])]), surfaces.metal));
    add(mesh(new THREE.BoxGeometry(0.025, 0.006, 0.15), glow('#ff2e88')), 0, 0.013, 0.1, jog);
    return add(jog, x, DESK + 0.137, -10.6);
  });
  // mixer
  prop('gloss', '#1d1d28', slab(0.62, 0.12, 0.8, 0.025), [0, DESK + 0.06, -10.55]);
  for (let c = 0; c < 4; c++) {
    const x = -0.21 + c * 0.14;
    for (let r = 0; r < 4; r++) {
      prop('metal', r ? '#b9b9c9' : NEON[c], rod(0.019, 0.024, 0.035, 12), [x, DESK + 0.137, -10.28 - r * 0.085]);
      prop('glow', '#ffffff', box(0.005, 0.003, 0.018), [x, DESK + 0.156, -10.289 - r * 0.085]);
    }
    prop('matte', '#050508', box(0.01, 0.004, 0.16), [x, DESK + 0.121, -10.73]);
    prop('metal', '#e8e8f0', slab(0.045, 0.028, 0.026, 0.006), [x, DESK + 0.134, -10.69 - (c % 3) * 0.035]);
    for (let i = 0; i < 6; i++) prop('glow', i > 4 ? '#ff2e4e' : i > 3 ? '#ff8a1f' : '#6dff4e', box(0.02, 0.004, 0.011), [x + 0.045, DESK + 0.122, -10.62 + i * 0.018]);
  }
  // laptop and stand
  for (const s of [-1, 1]) prop('metal', '#8a86a0', rod(0.012, 0.012, 0.32, 8), [1.75 + s * 0.2, DESK + 0.15, -10.5]);
  prop('metal', '#a9a9ba', slab(0.56, 0.02, 0.38, 0.008), [1.75, DESK + 0.31, -10.55]);
  prop('metal', '#a9a9ba', slab(0.56, 0.36, 0.015, 0.007), [1.75, DESK + 0.49, -10.33], [0.22, 0, 0]);
  prop('glow', '#ff2e88', ball(0.035, 12, 8), [1.75, DESK + 0.5, -10.318], [0.22, 0, 0], [1, 1, 0.2]);
  prop('glow', '#3a4f9a', box(0.51, 0.31, 0.004), [1.75, DESK + 0.49, -10.342], [0.22, 0, 0]);
  // microphone and booth monitors
  prop('metal', '#444455', rod(0.007, 0.007, 0.42, 6), [-1.55, DESK + 0.2, -10.6], [-0.5, 0, 0.3]);
  prop('metal', '#777788', ball(0.04, 12, 8), [-1.61, DESK + 0.4, -10.7]);
  for (const s of [-1, 1]) {
    prop('matte', '#15121d', slab(0.42, 0.56, 0.38, 0.03), [s * 2.35, DESK + 0.28, -10.5], [0, Math.PI - s * 0.5, 0]);
    prop('glow', '#c8ff2e', box(0.3, 0.015, 0.01), [s * 2.35, DESK + 0.06, -10.29], [0, -s * 0.5, 0]);
  }

  // ---- screen ----
  prop('gloss', '#08050e', slab(11.8, 3.1, 0.12, 0.05), [0, 2.75, -13.95]);
  prop('metal', '#5b5670', slab(12, 0.08, 0.16, 0.03), [0, 4.33, -13.93]);
  const bars = Array.from({ length: 24 }, (_, i) => add(mesh(new THREE.BoxGeometry(0.32, 1, 0.05), glow(CLUB[i % 5])), (i - 11.5) * 0.45, 2.9, -13.84));

  // ---- speaker stacks ----
  const woofer = join([
    paint(lathe([[0.5, 0], [0.46, 0.05], [0.4, 0.03], [0.34, -0.02], [0.12, -0.12], [0, -0.1]], 32), '#2b2b36'),
    place(paint(ball(0.13, 16, 8), '#4a4a5c'), [0, -0.09, 0], [0, 0, 0], [1, 0.6, 1]),
  ]).rotateX(UP);
  const cones = [];
  for (const x of [-7, 7]) {
    for (const y of [0.85, 2.45]) {
      prop('matte', '#17131f', slab(1.9, 1.56, 1.5, 0.06), [x, y, -12]);
      prop('metal', '#77738c', hoop(0.56, 0.045, UP * 4, 36), [x, y, -11.24]);
      for (let i = 0; i < 8; i++) prop('metal', '#a5a2b8', ball(0.018, 6, 4), [x + Math.sin(i * 0.785) * 0.56, y + Math.cos(i * 0.785) * 0.56, -11.19]);
      const led = add(mesh(new THREE.TorusGeometry(0.63, 0.018, 8, 40), glow(BLUE)), x, y, -11.23);
      cones.push(led, add(mesh(woofer, surfaces.gloss), x, y, -11.22));
      for (const s of [-1, 1]) prop('metal', '#55516a', slab(0.05, 0.3, 0.12, 0.02), [x + s * 0.97, y + 0.3, -12]);
    }
    prop('matte', '#17131f', slab(1.9, 0.95, 1.3, 0.06), [x, 3.75, -12.05]);
    for (const s of [-1, 1]) {
      prop('gloss', '#0a0810', slab(0.76, 0.52, 0.06, 0.03), [x + s * 0.44, 3.75, -11.4]);
      for (let i = 0; i < 5; i++) prop('metal', '#5b5670', box(0.7, 0.018, 0.08), [x + s * 0.44, 3.57 + i * 0.09, -11.38], [0.3, 0, 0]);
    }
  }

  // ---- lighting truss with moving heads ----
  const tubeBetween = (a, b, r) => {
    const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const d = to.clone().sub(from);
    const g = paint(rod(r, r, d.length(), 6), '#9a97ad');
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    still.metal.push(g.translate(...from.add(to).multiplyScalar(0.5).toArray()));
  };
  for (const z of [-4, 4]) {
    for (const [dy, dz] of [[0, -0.2], [0, 0.2], [0.35, 0]]) tubeBetween([-14.9, 8.8 + dy, z + dz], [14.9, 8.8 + dy, z + dz], 0.035);
    for (let i = 0; i < 40; i++) {
      const x = -14.8 + i * 0.74;
      tubeBetween([x, 8.8, z - 0.2], [x + 0.37, 9.15, z], 0.014);
      tubeBetween([x + 0.37, 9.15, z], [x + 0.74, 8.8, z + 0.2], 0.014);
    }
  }
  const beamGeometry = new THREE.ConeGeometry(1.3, 9, 24, 1, true).translate(0, -4.6, 0);
  const headGeometry = join([
    paint(lathe([[0.16, -0.24], [0.2, -0.24], [0.2, -0.17], [0.17, -0.12], [0.17, 0.08], [0.13, 0.2], [0, 0.22]], 20), '#1b1a26'),
    ...[0, 1, 2, 3].map((i) => place(paint(hoop(0.172, 0.01, UP * 4, 20), '#3a3850'), [0, 0.06 - i * 0.045, 0], [UP, 0, 0])),
  ]);
  const beams = [-9, -4.5, 4.5, 9].map((x, i) => {
    prop('gloss', '#1b1a26', slab(0.42, 0.14, 0.34, 0.03), [x, 8.66, -4]);
    for (const s of [-1, 1]) prop('gloss', '#1b1a26', slab(0.05, 0.42, 0.14, 0.02), [x + s * 0.225, 8.42, -4]);
    const head = add(mesh(headGeometry, surfaces.gloss), x, 8.3, -4);
    add(mesh(new THREE.CircleGeometry(0.16, 20).rotateX(UP), glow(shade(CLUB[i], 1.5))), 0, -0.235, 0, head);
    head.add(mesh(beamGeometry, glow(CLUB[i], { transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
    return head;
  });

  const laserGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -2.5, 22)]);
  const lasers = Array.from({ length: 8 }, (_, i) =>
    add(new THREE.Line(laserGeometry, new THREE.LineBasicMaterial({ color: '#e24bff', transparent: true, opacity: 0.6 })), i < 4 ? -7 : 7, 4.5, -11.7)
  );
  for (const s of [-1, 1]) prop('gloss', '#1b1a26', slab(0.5, 0.3, 0.5, 0.04), [s * 7, 4.4, -11.95]);

  // ---- disco ball: real mirror tiles ----
  const R = 0.85;
  const rows = 17;
  const facets = [];
  for (let r = 0; r < rows; r++) {
    const lat = ((r + 0.5) / rows - 0.5) * Math.PI;
    const n = Math.max(4, Math.round(Math.cos(lat) * 34));
    for (let k = 0; k < n; k++) facets.push([lat, (k / n) * Math.PI * 2, (Math.cos(lat) * Math.PI * 2 * R) / n]);
  }
  const disco = add(new THREE.Group(), 0, 6.7, 0);
  disco.add(mesh(ball(R - 0.015, 24, 16), new THREE.MeshLambertMaterial({ color: '#191922' })));
  const mirrors = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.02), new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.06, envMapIntensity: 5 }), facets.length);
  const dummy = new THREE.Object3D();
  facets.forEach(([lat, lon, width], n) => {
    dummy.position.set(Math.cos(lat) * Math.sin(lon) * R, Math.sin(lat) * R, Math.cos(lat) * Math.cos(lon) * R);
    dummy.lookAt(dummy.position.clone().multiplyScalar(2));
    // each tile is set very slightly off true, as on a real ball, so they flash one at a time
    dummy.rotateX((random() - 0.5) * 0.12);
    dummy.rotateY((random() - 0.5) * 0.12);
    dummy.scale.set(width * 0.9, ((Math.PI * R) / rows) * 0.9, 1);
    dummy.updateMatrix();
    mirrors.setMatrixAt(n, dummy.matrix);
  });
  disco.add(mirrors);
  prop('metal', '#8a86a0', rod(0.02, 0.02, 1.4, 8), [0, 8.2, 0]);
  prop('gloss', '#1b1a26', rod(0.14, 0.18, 0.2, 16), [0, 7.62, 0]);
  for (const s of [-1, 1]) tubeBetween([0, 8.85, 0], [0, 8.8, s * 3.8], 0.02);
  const dots = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) {
    const p = new THREE.Vector3().randomDirection().multiplyScalar(9 + random() * 4);
    dots.set([p.x, -Math.abs(p.y) * 0.75, p.z], i * 3);
  }
  const specks = new THREE.BufferGeometry();
  specks.setAttribute('position', new THREE.BufferAttribute(dots, 3));
  const sparkle = add(new THREE.Points(specks, new THREE.PointsMaterial({ color: '#ffffff', size: 0.06, transparent: true, opacity: 0.8 })), 0, 6.6, 0);

  // ---- bar ----
  const BOTTLES = [
    [[0, 0], [0.05, 0], [0.055, 0.02], [0.055, 0.25], [0.045, 0.3], [0.018, 0.35], [0.018, 0.45], [0.022, 0.455], [0.022, 0.48], [0, 0.48]],
    [[0, 0], [0.07, 0], [0.075, 0.03], [0.07, 0.18], [0.03, 0.27], [0.02, 0.32], [0.02, 0.38], [0.026, 0.385], [0.026, 0.42], [0, 0.42]],
    [[0, 0], [0.045, 0], [0.045, 0.3], [0.04, 0.33], [0.016, 0.38], [0.014, 0.52], [0.02, 0.525], [0.02, 0.55], [0, 0.55]],
  ];
  const DRINKS = ['#2f9e57', '#d98a2b', '#a8321f', '#3f7fd6', '#e8d9a0', '#7a3fc4', '#e2508f'];
  prop('gloss', '#2a1238', slab(0.95, 1.1, 10, 0.04), [12.65, 0.55, 3]);
  prop('gloss', '#5a3a28', slab(1.35, 0.09, 10.3, 0.04), [12.55, 1.15, 3]);
  prop('glow', '#8b3dff', box(0.03, 0.035, 10), [12.0, 1.08, 3]);
  for (let i = 0; i < 12; i++) prop('gloss', i % 2 ? '#4a2160' : '#3a1a4e', slab(0.08, 0.86, 0.74, 0.035), [12.16, 0.58, -1.56 + i * 0.83]);
  prop('metal', '#d2a14e', rod(0.03, 0.03, 10, 10), [11.98, 0.25, 3], [UP, 0, 0]);
  for (let i = 0; i < 6; i++) prop('metal', '#d2a14e', rod(0.018, 0.018, 0.2, 8), [12.08, 0.25, -1.6 + i * 1.84], [0, 0, UP]);
  // taps
  prop('metal', '#d8d8e4', rod(0.05, 0.07, 0.34, 16), [12.75, 1.36, 1]);
  prop('metal', '#d8d8e4', pill(0.055, 0.62, 12), [12.75, 1.55, 1], [UP, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const z = 0.7 + i * 0.2;
    prop('metal', '#d8d8e4', rod(0.014, 0.018, 0.13, 8), [12.88, 1.49, z], [0, 0, 0.5]);
    prop('gloss', NEON[i], pill(0.022, 0.13, 10), [12.8, 1.7, z], [0, 0, -0.15]);
  }
  // back bar
  prop('gloss', '#1f0f30', slab(0.55, 0.95, 10, 0.03), [14.7, 0.48, 3]);
  for (const [n, y] of [1.35, 2.05, 2.75].entries()) {
    prop('gloss', '#3b2250', slab(0.42, 0.05, 9.8, 0.015), [14.75, y, 3]);
    prop('glow', CLUB[n], box(0.015, 0.025, 9.8), [14.53, y - 0.01, 3]);
    for (let i = 0; i < 30; i++) {
      if (random() < 0.12) continue;
      const colour = DRINKS[Math.floor(random() * DRINKS.length)];
      const z = -1.6 + i * 0.317;
      const kind = BOTTLES[Math.floor(random() * 3)];
      prop('gloss', colour, lathe(kind, 12), [14.72, y + 0.025, z]);
      prop('matte', '#efe6d2', rod(kind[2][0] + 0.002, kind[2][0] + 0.002, 0.08, 12), [14.72, y + 0.15, z]);
    }
  }
  const GLASS = [[0.03, 0], [0.035, 0.005], [0.043, 0.13], [0.04, 0.13], [0.032, 0.012], [0, 0.012]];
  const COUPE = [[0, 0], [0.035, 0.003], [0.005, 0.012], [0.005, 0.09], [0.06, 0.15], [0.057, 0.15], [0, 0.097]];
  const drink = (x, y, z, i) => {
    if (i % 2) {
      prop('glass', '#dff4ff', lathe(GLASS, 14), [x, y, z]);
      prop('gloss', DRINKS[i % 7], rod(0.037, 0.032, 0.085, 12), [x, y + 0.055, z]);
      prop('glow', NEON[i % 5], rod(0.004, 0.004, 0.17, 5), [x + 0.012, y + 0.12, z], [0.15, 0, -0.2]);
    } else {
      prop('glass', '#dff4ff', lathe(COUPE, 16), [x, y, z]);
      prop('gloss', DRINKS[i % 7], rod(0.045, 0.012, 0.035, 14), [x, y + 0.123, z]);
      prop('gloss', '#c8ff2e', hoop(0.018, 0.006, UP * 4, 10), [x + 0.052, y + 0.155, z]);
    }
  };
  for (let i = 0; i < 9; i++) drink(12.3 + random() * 0.4, 1.195, -1.4 + i * 1.05 + random() * 0.3, i);
  // stools
  for (let z = -1; z <= 7; z += 2) {
    prop('metal', '#b9b6cc', lathe([[0, 0], [0.24, 0], [0.24, 0.015], [0.05, 0.05], [0.028, 0.09], [0.028, 0.76], [0, 0.76]], 24), [11.45, 0, z]);
    prop('metal', '#b9b6cc', hoop(0.17, 0.013, UP * 4, 24), [11.45, 0.33, z], [UP, 0, 0]);
    for (let i = 0; i < 3; i++) prop('metal', '#b9b6cc', rod(0.009, 0.009, 0.17, 6), [11.45 + Math.sin(i * 2.1) * 0.085, 0.33, z + Math.cos(i * 2.1) * 0.085], [UP, 0, -i * 2.1]);
    prop('matte', '#d92a78', lathe([[0, 0], [0.19, 0], [0.215, 0.03], [0.215, 0.07], [0.19, 0.1], [0.1, 0.112], [0, 0.112]], 28), [11.45, 0.755, z]);
    prop('metal', '#e2bd62', hoop(0.214, 0.009, UP * 4, 28), [11.45, 0.785, z], [UP, 0, 0]);
  }
  // pendant lamps
  for (let i = 0; i < 5; i++) {
    const z = -1 + i * 2;
    prop('metal', '#444055', rod(0.008, 0.008, 3.4, 5), [12.5, 5.0, z]);
    prop('gloss', '#c0355f', lathe([[0.02, 0.2], [0.09, 0.14], [0.21, 0.01], [0.23, 0], [0.22, 0.02], [0.1, 0.16], [0.06, 0.24], [0.03, 0.26]], 24), [12.5, 3.1, z]);
    prop('glow', '#ffd9a0', ball(0.065, 12, 8), [12.5, 3.16, z]);
  }

  // ---- lounge ----
  for (const z of [-3, 3, 9]) {
    const cloth = '#7a2674';
    prop('matte', shade(cloth, 0.6), slab(1.35, 0.24, 3.9, 0.06), [-13.4, 0.25, z]);
    for (const dx of [-0.55, 0.55]) for (const dz of [-1.75, 1.75]) prop('metal', '#e2bd62', rod(0.03, 0.018, 0.15, 10), [-13.4 + dx, 0.075, z + dz]);
    for (const dz of [-1.1, 0, 1.1]) {
      prop('matte', cloth, slab(1.05, 0.24, 1.08, 0.09, 4), [-13.2, 0.45, z + dz]);
      prop('matte', shade(cloth, 1.08), slab(0.28, 0.66, 1.08, 0.12, 4), [-13.82, 0.86, z + dz], [0, 0, 0.14]);
      for (const by of [-0.12, 0.12]) for (const bz of [-0.24, 0.24]) prop('metal', '#e2bd62', ball(0.016, 6, 4), [-13.67 - by * 0.14, 0.88 + by, z + dz + bz]);
    }
    for (const s of [-1, 1]) {
      prop('matte', shade(cloth, 0.85), slab(1.3, 0.62, 0.26, 0.11, 4), [-13.38, 0.52, z + s * 1.82]);
      prop('matte', s < 0 ? '#35b8cc' : '#e8b43a', slab(0.14, 0.42, 0.42, 0.07, 4), [-13.48, 0.76, z + s * 1.36], [0.1 * s, s * 0.35, 0.35]);
    }
    // table
    prop('metal', '#b9b6cc', lathe([[0, 0], [0.26, 0], [0.26, 0.015], [0.05, 0.05], [0.03, 0.1], [0.03, 0.44], [0.12, 0.47], [0, 0.47]], 24), [-11.75, 0, z]);
    prop('gloss', '#1a0f2b', rod(0.46, 0.46, 0.03, 36), [-11.75, 0.485, z]);
    prop('glow', '#35e6ff', hoop(0.462, 0.011, UP * 4, 40), [-11.75, 0.485, z], [UP, 0, 0]);
    for (let i = 0; i < 3; i++) drink(-11.75 + Math.sin(i * 2.1) * 0.25, 0.5, z + Math.cos(i * 2.1) * 0.25, i + Math.round(z));
    prop('glass', '#ffd9a0', lathe([[0.04, 0], [0.05, 0.03], [0.045, 0.09]], 14), [-11.75, 0.5, z]);
    prop('glow', '#ffb347', ball(0.018, 8, 6), [-11.75, 0.55, z], [0, 0, 0], [1, 1.6, 1]);
  }

  // ---- the look: LED canopy, mirror-like floor, curtained walls, blue neon ----
  const soft = painted(32, 128, (pen) => {
    const across = pen.createLinearGradient(0, 0, 32, 0);
    for (const [at, a] of [[0, 0], [0.5, 1], [1, 0]]) across.addColorStop(at, 'rgba(255,255,255,' + a + ')');
    pen.fillStyle = across;
    pen.fillRect(0, 0, 32, 128);
    pen.globalCompositeOperation = 'destination-in';
    const along = pen.createLinearGradient(0, 0, 0, 128);
    for (const [at, a] of [[0, 0], [0.25, 1], [0.75, 1], [1, 0]]) along.addColorStop(at, 'rgba(0,0,0,' + a + ')');
    pen.fillStyle = along;
    pen.fillRect(0, 0, 32, 128);
  });
  const shine = (colour, opacity, map) => glow(colour, { map, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

  // radial tubes in an oval, dipping towards the rim, each mirrored as a soft streak on the floor
  const tubes = [[], [], []];
  const streaks = [];
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const at = (t, y) => new THREE.Vector3(Math.sin(a) * (2.6 + t * 6.6), y, Math.cos(a) * (2 + t * 5.2));
    for (const [from, to] of i % 2 ? [[0.02, 0.44], [0.52, 1]] : [[0.14, 0.62], [0.7, 0.98]]) {
      const [p, q] = [at(from, 7.75 - from * 0.8), at(to, 7.75 - to * 0.8)];
      const d = q.clone().sub(p);
      const tube = paint(rod(0.045, 0.045, d.length(), 6), '#ffffff');
      tube.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      tubes[i % 3].push(tube.translate(...p.add(q).multiplyScalar(0.5).toArray()));
      const mid = at((from + to) / 2, 0).multiplyScalar(0.76);
      streaks.push(place(new THREE.PlaneGeometry(0.3, (to - from) * 6.4).rotateX(-UP), [mid.x, 0.036, mid.z], [0, a, 0]));
    }
  }
  const canopy = tubes.map((list) => add(mesh(join(list), glow('#e65cff', { fog: false }))));
  add(mesh(join(streaks), shine('#b82cff', 0.65, soft)));
  for (const [rx, rz, y] of [[9.35, 7.35, 7.05], [2.45, 1.9, 7.8]]) {
    prop('metal', '#5a5480', hoop(1, 0.012, UP * 4, 96), [0, y, 0], [UP, 0, 0], [rx, rz, 6]);
    prop('metal', '#5a5480', hoop(1, 0.012, UP * 4, 96), [0, y + 0.35, 0], [UP, 0, 0], [rx, rz, 6]);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    prop('gloss', '#0b0914', rod(0.22, 0.28, 0.5, 12), [Math.sin(a) * 9.35, 6.85, Math.cos(a) * 7.35]);
    prop('glow', '#8f7bff', ball(0.09, 8, 6), [Math.sin(a) * 9.35, 6.6, Math.cos(a) * 7.35]);
  }

  for (const x of [-6.2, -2.8, 3.1, 6.4]) {
    const smear = add(mesh(new THREE.PlaneGeometry(0.9, 6), shine(x < 0 ? '#2b5bff' : '#d63cff', 0.22, soft)), x, 0.034, -2.6);
    smear.rotation.x = -UP;
  }

  // back wall: a neon sunburst over the screen, in the same style as the canopy
  const rays = [[], []];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24 - 0.5) * Math.PI; // from flat left, over the top, to flat right
    const [from, to] = [1.45, i % 2 ? 3.2 : 4.1];
    const length = to - from;
    const middle = from + length / 2;
    const ray = place(paint(pill(0.05, length, 6), '#ffffff'), [Math.sin(a) * middle * 1.35, 4.75 + Math.cos(a) * middle, -13.85], [0, 0, -Math.atan(Math.tan(a) * 1.35)]);
    rays[i % 2].push(ray);
  }
  rays.forEach((list) => canopy.push(add(mesh(join(list), glow('#e65cff', { fog: false })))));
  for (const [r, colour] of [[1.15, '#1fc8ff'], [0.75, '#7a35ff'], [0.35, '#ff3ad6']]) prop('glow', colour, hoop(r, 0.05, Math.PI, 48), [0, 4.75, -13.85], [0, 0, 0], [1.35, 1, 1]);

  // patterned carpet around the floor
  const weave = painted(128, 128, (pen) => {
    pen.fillStyle = '#10061f';
    pen.fillRect(0, 0, 128, 128);
    pen.lineWidth = 5;
    for (let y = -32; y < 160; y += 32) {
      pen.strokeStyle = '#1d0c3a';
      pen.beginPath();
      for (let x = 0; x <= 128; x += 32) pen.lineTo(x, y + (x % 64 ? 16 : 0));
      pen.stroke();
    }
  }, [16, 24]);
  const carpet = new THREE.MeshLambertMaterial({ map: weave });
  // laid in four pieces so the glossy dance floor is left bare
  for (const [w, d, x, z] of [[7.3, 44, -11.35, 8], [7.3, 44, 11.35, 8], [15.4, 7.8, 0, -10.1], [15.4, 23.8, 0, 18.1]]) {
    const g = new THREE.PlaneGeometry(w, d).rotateX(-UP).translate(x, 0.004, z);
    const uv = g.attributes.uv;
    const p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + 15) / 30, (p.getZ(i) + 14) / 44);
    add(mesh(g, carpet));
  }

  // zig-zag curtain, washed violet from below
  const curtain = (repeat) =>
    painted(128, 512, (pen) => {
      const wash = pen.createLinearGradient(0, 0, 0, 512);
      for (const [at, colour] of [[0, '#05020f'], [0.4, '#2c1470'], [0.62, '#4a25b0'], [1, '#160a40']]) wash.addColorStop(at, colour);
      pen.fillStyle = wash;
      pen.fillRect(0, 0, 128, 512);
      pen.lineWidth = 11;
      for (let x = 0; x <= 128; x += 32) {
        const pleat = pen.createLinearGradient(0, 150, 0, 420);
        pleat.addColorStop(0, 'rgba(150,120,255,0)');
        pleat.addColorStop(0.5, 'rgba(175,140,255,.6)');
        pleat.addColorStop(1, 'rgba(150,120,255,.05)');
        pen.strokeStyle = pleat;
        pen.beginPath();
        for (let y = 150; y <= 420; y += 30) pen.lineTo(x + ((y / 30) % 2 ? 13 : -13), y);
        pen.stroke();
      }
    }, [repeat, 1]);
  add(mesh(new THREE.PlaneGeometry(30, 10), glow('#ffffff', { map: curtain(16) })), 0, 5, -14.03);
  for (const s of [-1, 1]) add(mesh(new THREE.PlaneGeometry(46, 10), glow('#ffffff', { map: curtain(24) })), s * 15.03, 5, 9).rotation.y = -s * UP;

  // wavy blue neon running round the room
  const ribbon = (points, colour, radius) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    prop('glow', colour, new THREE.TubeGeometry(curve, points.length * 8, radius, 6));
  };
  const wave = (i) => Math.sin(i * 0.9) * 0.14;
  ribbon(Array.from({ length: 13 }, (_, i) => [(i - 6) * 2.5, 4.55 + wave(i), -13.75 + Math.abs(i - 6) * 0.07]), '#1fc8ff', 0.1);
  ribbon(Array.from({ length: 15 }, (_, i) => [14.85, 4.3 + wave(i), -13.5 + i * 2.1]), BLUE, 0.09);
  ribbon(Array.from({ length: 15 }, (_, i) => [-14.9, 7.3 + wave(i), -13.5 + i * 2.1]), '#d63cff', 0.09);

  // balcony along the left wall, with a glass rail and neon edges
  prop('gloss', '#0a0618', slab(1.5, 0.45, 26, 0.12), [-14.45, 4.7, 0]);
  prop('glow', BLUE, box(0.05, 0.09, 26), [-13.68, 4.7, 0]);
  prop('glow', '#7a35ff', box(0.05, 0.04, 26), [-13.72, 4.45, 0]);
  prop('glass', '#5a6bff', box(0.04, 0.85, 26), [-13.75, 5.38, 0]);
  prop('metal', '#8a86a0', rod(0.035, 0.035, 26, 8), [-13.75, 5.83, 0], [UP, 0, 0]);
  for (let z = -13; z <= 13; z += 2.6) prop('metal', '#5a5480', rod(0.03, 0.03, 0.95, 6), [-13.75, 5.35, z]);
  // stairs up to it, in the back corner
  for (let i = 0; i < 14; i++) {
    const [x, y] = [-9.6 - i * 0.34, 0.17 + i * 0.34];
    prop('gloss', '#140a2c', box(0.36, 0.1, 1.3), [x, y, -13.2]);
    prop('glow', '#3346ff', box(0.36, 0.025, 0.03), [x, y + 0.04, -12.54]);
    if (i % 3 === 0) prop('metal', '#8a86a0', rod(0.025, 0.025, 1, 6), [x, y + 0.55, -12.55]);
  }
  ribbon([[-9.6, 1.25, -12.55], [-14.02, 5.67, -12.55]], '#1fc8ff', 0.045);
  // black structural columns
  for (const [x, z] of [[-13.9, -11], [13.9, -11]]) prop('gloss', '#06040e', rod(0.28, 0.28, 10, 16), [x, 5, z]);

  // tall cocktail tables with lit tops, kept outside the walkable area
  for (const [x, z] of [[-9.4, -9.6], [-11.4, -10.6], [-12.9, -9.1], [9.4, -9.6], [11.4, -10.8], [13, -9.2], [-13.3, 14.6], [13.2, 12.4], [12.4, 15]]) {
    prop('gloss', '#08050f', rod(0.04, 0.04, 1.3, 8), [x, 0.65, z]);
    prop('metal', '#5a5480', rod(0.3, 0.34, 0.05, 20), [x, 0.03, z]);
    prop('gloss', '#120a24', slab(1.15, 0.07, 0.6, 0.02), [x, 1.33, z]);
    prop('glow', '#ffc46b', box(1.17, 0.025, 0.62), [x, 1.33, z]);
    add(mesh(new THREE.PlaneGeometry(1.8, 1.4), shine('#ff9d5c', 0.16, soft)), x, 0.02, z).rotation.x = -UP;
  }

  // white spot haze on the right
  add(mesh(new THREE.ConeGeometry(0.9, 7.5, 24, 1, true), shine('#cfd8ff', 0.13)), 9.8, 4.6, -11).material.side = THREE.DoubleSide;
  prop('glow', '#ffffff', ball(0.14, 10, 8), [9.8, 8.35, -11]);

  for (const [surface, list] of Object.entries(still)) add(mesh(join(list), surfaces[surface]));

  // ---- DJ, bartender and crowd. Seeded so every visitor sees the same people. ----
  const pick = (list) => list[Math.floor(random() * list.length)];
  const person = (x, y, z, r, dance, look) => {
    const av = makeAvatar({
      skin: pick(['#f1c7a3', '#c98e63', '#8d5a3b', '#5a3626']),
      hair: pick(['#1b1210', '#1b1210', '#6b3f1d', '#e8c56a', '#ff2e88', '#35e6ff']),
      top: pick([...NEON, '#f4f4f4', '#222233']),
      pants: pick(['#20243a', '#111111', '#3a2b50', '#2d4a6b']),
      style: Math.floor(random() * HAIRS.length),
      acc: Math.floor(random() * ACCESSORIES.length),
      ...look,
    }, true);
    add(av.root, x, y, z);
    av.root.rotation.y = r;
    const width = 0.94 + random() * 0.12;
    av.root.scale.set(width, 0.95 + random() * 0.08, width);
    return { av, dance, offset: random() };
  };
  const crowd = [
    person(0, 0.9, -11.28, 0, POSE.DJ, { acc: 3, top: '#17171f' }),
    person(13.7, 0, 3.4, -UP, 0, { top: '#f4f4f4', acc: 0 }),
    person(11.45, 0, 5, UP, POSE.STOOL),
    person(11.45, 0, 1, UP, POSE.STOOL),
    person(-13.15, 0, 4.1, UP, POSE.SOFA),
    person(-13.15, 0, 7.9, UP, POSE.SOFA),
  ];
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    const radius = 3.2 + random() * 3;
    crowd.push(person(Math.cos(angle) * radius * 1.2, 0, Math.sin(angle) * radius * 0.85 - 1, random() * Math.PI * 2, 1 + Math.floor(random() * 5)));
  }

  function update(beat) {
    const whole = Math.floor(beat);
    const pulse = 1 - (beat - whole);
    for (let n = 0; n < 80; n++) {
      const [i, j] = [n % 10, Math.floor(n / 10)];
      const k = (i * 7 + j * 13 + whole * 3 + ((i + j) % 2) * whole) % 9;
      tiles.setColorAt(n, tint.set(CLUB[k % 5]).multiplyScalar(k < 5 ? 0.04 + pulse * 0.08 : 0.012));
    }
    tiles.instanceColor.needsUpdate = true;
    lamps.forEach((l, i) => l.color.set(CLUB[(Math.floor(whole / 4) + i) % 5]));
    bars.forEach((b, i) => {
      b.scale.y = 0.2 + Math.abs(Math.sin(i * 1.7 + beat * 2.1) * Math.sin(i * 0.6 + beat)) * 1.9 * (0.4 + pulse);
    });
    cones.forEach((c, i) => (i % 2 ? c.scale.set(1, 1, 1 + pulse * pulse * 0.9) : c.scale.setScalar(1 + pulse * pulse * 0.05)));
    canopy.forEach((c, i) => c.material.color.set((whole + i) % 3 ? '#c93dff' : '#ff8cf0'));
    jogs.forEach((d) => (d.rotation.y = beat * -1.6));
    boothStrip.material.color.set(CLUB[whole % 5]);
    disco.rotation.y = beat * 0.2;
    sparkle.rotation.y = beat * 0.12;
    beams.forEach((b, i) => b.rotation.set(Math.sin(beat * 0.35 + i) * 0.55 + 0.2, 0, Math.sin(beat * 0.27 + i * 2) * 0.6));
    lasers.forEach((l, i) => {
      l.rotation.set(Math.sin(beat * 0.5) * 0.18, Math.sin(beat * 0.4 + (i % 4) * 0.5) * 0.7 + ((i % 4) - 1.5) * 0.2, 0);
      l.visible = whole % 16 >= 8;
    });
    for (const p of crowd) animate(p.av, beat + p.offset * 0.15, p.dance, false);
  }

  return { scene, update };
}
