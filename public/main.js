import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeAvatar, animate, POSE } from './avatar.js';
import { makeRoom } from './room.js';
import { makeHouse, BPM } from './music.js';
import { BOUNDS, DANCES, HAIRS, ACCESSORIES, SEATS, clamp } from './shared.js';

const $ = (id) => document.getElementById(id);
const beatNow = () => (Date.now() / 1000) * (BPM / 60);
const makeRenderer = (canvas, options) => {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, ...options });
  r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  return r;
};
// Soft studio reflections, so metal, glass and skin have something to catch.
function reflect(renderer, scene, intensity) {
  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = intensity;
  generator.dispose();
}
function fit(renderer, camera) {
  const { clientWidth: w, clientHeight: h } = renderer.domElement;
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x === w && size.y === h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// ---- character customiser ----
const look = { skin: '#c98e63', hair: '#1b1210', top: '#ff2e88', pants: '#20243a', style: 0, acc: 0 };
try {
  Object.assign(look, JSON.parse(localStorage.getItem('nite.look')));
  $('name').value = localStorage.getItem('nite.name') || '';
} catch {}

const OPTIONS = [
  ['Skin', 'skin', ['#f1c7a3', '#e0ac80', '#c98e63', '#8d5a3b', '#5a3626']],
  ['Hair colour', 'hair', ['#1b1210', '#6b3f1d', '#e8c56a', '#c2321f', '#ff2e88', '#35e6ff', '#f4f4f4']],
  ['Hair style', 'style', HAIRS],
  ['Top', 'top', ['#ff2e88', '#35e6ff', '#c8ff2e', '#8b3dff', '#ff8a1f', '#f4f4f4', '#17171f']],
  ['Trousers', 'pants', ['#20243a', '#111111', '#3a2b50', '#2d4a6b', '#f4f4f4', '#7a1f3d']],
  ['Extra', 'acc', ACCESSORIES],
];

const previewRenderer = makeRenderer($('preview'), { alpha: true });
const previewScene = new THREE.Scene();
const previewCamera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
previewCamera.position.set(0, 1.5, 5);
previewCamera.lookAt(0, 1.1, 0);
previewScene.add(new THREE.HemisphereLight('#ffffff', '#6a3a90', 1.3));
for (const [colour, power, x, y, z] of [['#fff1e0', 2.2, 2, 3, 4], ['#ff2e88', 3, -4, 2, -3], ['#35e6ff', 2.5, 4, 2, -3]]) {
  const light = new THREE.DirectionalLight(colour, power);
  light.position.set(x, y, z);
  previewScene.add(light);
}
let previewAvatar;

function dress() {
  if (previewAvatar) {
    previewScene.remove(previewAvatar.root);
    previewAvatar.dispose();
  }
  previewAvatar = makeAvatar(look);
  previewScene.add(previewAvatar.root);
}

for (const [label, key, values] of OPTIONS) {
  const set = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = label;
  const row = document.createElement('div');
  row.className = 'choices';
  values.forEach((value, i) => {
    const isColour = value.startsWith('#');
    const choice = isColour ? value : i;
    const b = document.createElement('button');
    b.type = 'button';
    if (isColour) {
      b.className = 'swatch';
      b.style.background = value;
      b.setAttribute('aria-label', `${label} ${i + 1}`);
    } else b.textContent = value;
    b.setAttribute('aria-pressed', look[key] === choice);
    b.onclick = () => {
      look[key] = choice;
      for (const other of row.children) other.setAttribute('aria-pressed', other === b);
      dress();
    };
    row.append(b);
  });
  set.append(legend, row);
  $('options').append(set);
}
dress();

let inside = false;
previewRenderer.setAnimationLoop(() => {
  fit(previewRenderer, previewCamera);
  const beat = beatNow();
  animate(previewAvatar, beat, 1, false);
  previewAvatar.root.rotation.y = Math.sin(beat * 0.3) * 0.7;
  previewRenderer.render(previewScene, previewCamera);
});

// ---- entering ----
let house;
let muted = false;
let socket;

$('joinForm').onsubmit = (event) => {
  event.preventDefault();
  const name = $('name').value.trim() || 'Guest';
  try {
    localStorage.setItem('nite.look', JSON.stringify(look));
    localStorage.setItem('nite.name', name);
  } catch {}
  // Created inside the click so the browser lets it play.
  house = makeHouse();
  house.resume();
  event.submitter && (event.submitter.disabled = true);
  connect(name);
};

function send(msg) {
  if (socket?.readyState === 1) socket.send(JSON.stringify(msg));
}

function connect(name) {
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  socket.onopen = () => send({ t: 'join', name, look });
  socket.onmessage = (e) => handle(JSON.parse(e.data));
  socket.onclose = (e) => {
    alert(e.reason || 'Lost connection to the club. Reload to get back in.');
    location.reload();
  };
}

// ---- the club ----
const people = new Map();
let myId = null;
let club, renderer, camera;
let yaw = 0;
let pitch = 0.16; // near eye level, so the ceiling is in view
let distance = 10;
let target = null;
const held = new Set();

function addPerson(p) {
  const av = makeAvatar(p.look);
  av.root.position.set(p.x, 0, p.z);
  av.root.rotation.y = p.r;
  club.scene.add(av.root);
  const tag = document.createElement('div');
  tag.className = p.id === myId ? 'tag me' : 'tag';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.hidden = true;
  const label = document.createElement('b');
  label.textContent = p.name;
  tag.append(bubble, label);
  $('tags').append(tag);
  people.set(p.id, { ...p, av, tag, bubble, timer: 0, walking: false, jumpAt: 0, air: 0 });
  count();
}

function count() {
  $('count').textContent = `${people.size} ${people.size === 1 ? 'person' : 'people'} + the regulars`;
}

function handle(m) {
  if (m.t === 'welcome') {
    myId = m.id;
    enter();
    m.players.forEach(addPerson);
    setDance(0);
  } else if (m.t === 'joined') addPerson(m.player);
  else if (m.t === 'left') {
    const p = people.get(m.id);
    if (!p) return;
    club.scene.remove(p.av.root);
    p.av.dispose();
    p.tag.remove();
    clearTimeout(p.timer);
    people.delete(m.id);
    count();
  } else if (m.t === 'move') Object.assign(people.get(m.id) || {}, { x: m.x, z: m.z, r: m.r });
  else if (m.t === 'dance') Object.assign(people.get(m.id) || {}, { d: m.d });
  else if (m.t === 'sit') seated(m);
  else if (m.t === 'jump') Object.assign(people.get(m.id) || {}, { jumpAt: performance.now() });
  else if (m.t === 'chat') say(m.id, m.text);
  else if (m.t === 'songs') setSongs(m);
  else if (m.t === 'notice') $('notice').textContent = m.text;
}

function seated({ id, seat, x, z, r }) {
  const p = people.get(id);
  if (!p) return;
  Object.assign(p, { seat, x, z, r, asked: false });
  if (seat === null) return;
  p.jumpAt = 0;
  p.walking = false;
  p.av.root.position.set(x, 0, z);
  p.av.root.rotation.y = r;
  if (id === myId) {
    target = null;
    held.clear();
  }
}

// The closest free seat within reach, or -1.
function seatInReach(me) {
  const taken = new Set([...people.values()].map((p) => p.seat));
  let best = -1;
  let bestDistance = 1.8;
  SEATS.forEach(({ stand }, i) => {
    const d = Math.hypot(stand.x - me.x, stand.z - me.z);
    if (!taken.has(i) && d < bestDistance) [best, bestDistance] = [i, d];
  });
  return best;
}

function askSeat(seat) {
  const me = people.get(myId);
  if (!me || me.asked) return;
  me.asked = true;
  send({ t: 'sit', seat });
}

function toggleSit() {
  const me = people.get(myId);
  if (!me) return;
  if (me.seat !== null) return askSeat(null);
  const seat = seatInReach(me);
  if (seat >= 0) askSeat(seat);
}

function jump() {
  const me = people.get(myId);
  if (!me || me.seat !== null || me.air > 0) return;
  me.jumpAt = performance.now();
  send({ t: 'jump' });
}

function showSit(me) {
  const seat = me.seat ?? seatInReach(me);
  const label = me.seat !== null ? 'Stand up (E)' : seat < 0 ? '' : `Sit at the ${SEATS[seat].kind} (E)`;
  const button = $('sit');
  if (button.textContent !== label) button.textContent = label;
  // over the free seat, or down by your feet once you are on it, clear of your name
  if (label) point.set(SEATS[seat].x, me.seat === null ? 1.5 : 0.25, SEATS[seat].z).project(camera);
  button.hidden = !label || point.z >= 1;
  if (button.hidden) return;
  const { clientWidth: w, clientHeight: h } = renderer.domElement;
  button.style.transform = `translate(${((point.x + 1) / 2) * w}px, ${((1 - point.y) / 2) * h}px) translate(-50%, -50%)`;
}

function say(id, text) {
  const p = people.get(id);
  if (!p) return;
  p.bubble.textContent = text;
  p.bubble.hidden = false;
  $('log').textContent = `${p.name} says: ${text}`;
  clearTimeout(p.timer);
  p.timer = setTimeout(() => (p.bubble.hidden = true), 4000 + text.length * 50);
}

function enter() {
  inside = true;
  previewRenderer.setAnimationLoop(null);
  previewRenderer.dispose();
  previewRenderer.forceContextLoss();
  $('door').hidden = true;
  $('hud').hidden = false;
  club = makeRoom();
  renderer = makeRenderer($('club'));
  reflect(renderer, club.scene, 0.3);
  camera = new THREE.PerspectiveCamera(55, 1, 0.1, 80);
  let last = performance.now();
  let frames = 0;
  let spent = 0;
  let sent = 0;
  let sentState = '';

  renderer.setAnimationLoop((time) => {
    // Below about 40 fps, trade a little sharpness for smoothness. Long gaps are a hidden tab, not a slow one.
    if (time - last < 200) {
      frames++;
      spent += time - last;
    }
    if (frames === 60) {
      if (spent / frames > 25 && renderer.getPixelRatio() > 0.75) renderer.setPixelRatio(Math.max(0.75, renderer.getPixelRatio() * 0.85));
      frames = spent = 0;
    }
    const dt = Math.min((time - last) / 1000, 0.1);
    last = time;
    fit(renderer, camera);
    const beat = beatNow();
    const me = people.get(myId);
    if (me) walk(me, dt);

    for (const p of people.values()) {
      const pos = p.av.root.position;
      const dx = p.x - pos.x;
      const dz = p.z - pos.z;
      if (p !== me) {
        p.walking = Math.hypot(dx, dz) > 0.05;
        const k = 1 - Math.exp(-12 * dt);
        pos.x += dx * k;
        pos.z += dz * k;
      } else pos.set(p.x, 0, p.z);
      const t = (time - p.jumpAt) / 600;
      p.air = p.jumpAt && t > 0 && t < 1 ? 2.8 * t * (1 - t) : 0;
      const turn = Math.atan2(Math.sin(p.r - p.av.root.rotation.y), Math.cos(p.r - p.av.root.rotation.y));
      p.av.root.rotation.y += turn * (1 - Math.exp(-14 * dt));
      const pose = p.seat === null ? p.d : SEATS[p.seat].kind === 'bar' ? POSE.STOOL : POSE.SOFA;
      animate(p.av, beat, pose, p.walking, p.air);
    }

    if (me && me.seat === null && time - sent > 80) {
      const state = `${me.x.toFixed(2)},${me.z.toFixed(2)},${me.r.toFixed(2)}`;
      if (state !== sentState) {
        send({ t: 'move', x: me.x, z: me.z, r: me.r });
        sent = time;
        sentState = state;
      }
    }

    if (me) {
      const flat = Math.cos(pitch) * distance;
      camera.position.set(clamp(me.x + Math.sin(yaw) * flat, -13.4, 13.4), 1.2 + Math.sin(pitch) * distance, Math.max(-13.5, me.z + Math.cos(yaw) * flat));
      camera.lookAt(me.x, 1.4, me.z);
    }
    club.update(beat);
    renderer.render(club.scene, camera);
    placeTags();
    if (me) showSit(me);
  });
}

function walk(me, dt) {
  const pressed = (...codes) => codes.some((c) => held.has(c));
  let side = pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft');
  let ahead = pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown');
  let x = 0;
  let z = 0;
  if (side || ahead) {
    target = null;
    x = side * Math.cos(yaw) - ahead * Math.sin(yaw);
    z = -side * Math.sin(yaw) - ahead * Math.cos(yaw);
  } else if (target) {
    x = target.x - me.x;
    z = target.z - me.z;
    if (Math.hypot(x, z) < 0.15) target = null;
  }
  if (me.seat !== null) {
    // Trying to walk gets you up; you move once the server agrees.
    me.walking = false;
    if (x || z) askSeat(null);
    return;
  }
  const length = Math.hypot(x, z);
  me.walking = length > 0 && Boolean(side || ahead || target);
  if (!me.walking) return;
  me.x = clamp(me.x + (x / length) * 4.5 * dt, BOUNDS.minX, BOUNDS.maxX);
  me.z = clamp(me.z + (z / length) * 4.5 * dt, BOUNDS.minZ, BOUNDS.maxZ);
  me.r = Math.atan2(x, z);
}

const point = new THREE.Vector3();
function placeTags() {
  const { clientWidth: w, clientHeight: h } = renderer.domElement;
  for (const p of people.values()) {
    const height = p.seat !== null && SEATS[p.seat].kind === 'table' ? 1.9 : 2.3;
    point.copy(p.av.root.position).setY(height + p.air).project(camera);
    p.tag.style.visibility = point.z < 1 ? 'visible' : 'hidden';
    p.tag.style.transform = `translate(${((point.x + 1) / 2) * w}px, ${((1 - point.y) / 2) * h}px) translate(-50%, -100%)`;
  }
}

// ---- controls ----
DANCES.forEach((name, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = `${i + 1} ${name}`;
  b.onclick = () => setDance(i);
  $('dances').append(b);
});

function setDance(i) {
  const me = people.get(myId);
  if (me) me.d = i;
  if (i && me && me.seat !== null) askSeat(null);
  target = null;
  [...$('dances').children].forEach((b, n) => b.setAttribute('aria-pressed', n === i));
  send({ t: 'dance', d: i });
}

const typing = () => document.activeElement?.tagName === 'INPUT';
addEventListener('keydown', (e) => {
  if (!inside || e.ctrlKey || e.metaKey || e.altKey) return;
  if (typing()) {
    if (e.key === 'Escape') document.activeElement.blur();
    return;
  }
  if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    $('chat').focus();
  } else if (/^[1-6]$/.test(e.key)) setDance(e.key - 1);
  else if (e.code === 'Space') {
    if (e.target.tagName === 'BUTTON') return; // Space presses the focused button
    e.preventDefault();
    if (!e.repeat) jump();
  } else if (e.code === 'KeyE') {
    if (!e.repeat) toggleSit();
  }
  else {
    held.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  }
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
addEventListener('focusin', () => typing() && held.clear());

$('sit').onclick = toggleSit;
// A mouse click must not leave a button focused, or Space and Enter would press it again.
$('hud').addEventListener('click', (e) => e.detail && e.target.closest('button')?.blur());

function collapse(closed) {
  $('dj').classList.toggle('closed', closed);
  $('djToggle').textContent = closed ? 'Show' : 'Hide';
  $('djToggle').setAttribute('aria-expanded', !closed);
  try {
    localStorage.setItem('nite.djClosed', closed ? '1' : '');
  } catch {}
}
$('djToggle').onclick = () => collapse(!$('dj').classList.contains('closed'));
try {
  collapse(Boolean(localStorage.getItem('nite.djClosed')));
} catch {}

$('chatForm').onsubmit = (e) => {
  e.preventDefault();
  const text = $('chat').value.trim();
  if (text) send({ t: 'chat', text });
  $('chat').value = '';
  $('chat').blur();
};

$('songForm').onsubmit = (e) => {
  e.preventDefault();
  if (!$('song').value.trim()) return;
  send({ t: 'request', url: $('song').value });
  $('song').value = '';
  $('song').blur();
};

// drag to look, tap to walk
let drag = null;
const ray = new THREE.Raycaster();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
$('club').addEventListener('pointerdown', (e) => {
  document.activeElement?.blur();
  drag = { x: e.clientX, y: e.clientY, moved: 0 };
  $('club').setPointerCapture(e.pointerId);
});
$('club').addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) };
  yaw -= dx * 0.006;
  pitch = clamp(pitch + dy * 0.004, 0.1, 1.1);
});
$('club').addEventListener('pointerup', (e) => {
  if (drag && drag.moved < 6) {
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
    const hit = ray.ray.intersectPlane(floor, new THREE.Vector3());
    if (hit) target = { x: clamp(hit.x, BOUNDS.minX, BOUNDS.maxX), z: clamp(hit.z, BOUNDS.minZ, BOUNDS.maxZ) };
  }
  drag = null;
});
$('club').addEventListener('pointercancel', () => (drag = null));
$('club').addEventListener('wheel', (e) => (distance = clamp(distance + e.deltaY * 0.01, 4, 15)), { passive: true });

// ---- music ----
let song = null;
let yt = null;
let ytReady = false;
let loaded = null;
let failed = null; // a song this player cannot play: keep the house mix on meanwhile

function setSongs({ now, queue }) {
  if (now?.id !== song?.id) {
    song = now && { ...now, startedAt: Date.now() - now.elapsed * 1000 };
    $('nowText').textContent = song ? `Requested by ${song.by}` : 'House mix by the DJ';
  }
  $('queue').replaceChildren(
    ...queue.map((q) => {
      const li = document.createElement('li');
      li.textContent = `youtu.be/${q.video} · ${q.by}`;
      return li;
    })
  );
  playSong();
}

function playSong() {
  house.on = !muted && (!song || failed === song.id);
  $('playerWrap').hidden = !song;
  if (!song) {
    loaded = null;
    if (ytReady) yt.stopVideo();
    return;
  }
  if (!yt) return loadYouTube();
  if (!ytReady) return;
  muted ? yt.mute() : yt.unMute();
  if (loaded === song.id) return;
  loaded = song.id;
  yt.loadVideoById({ videoId: song.video, startSeconds: (Date.now() - song.startedAt) / 1000 });
}

function loadYouTube() {
  yt = {};
  window.onYouTubeIframeAPIReady = () => {
    const finished = () => loaded && send({ t: 'ended', id: loaded });
    yt = new window.YT.Player('player', {
      playerVars: { playsinline: 1 },
      events: {
        onReady: () => {
          ytReady = true;
          playSong();
        },
        onStateChange: (e) => {
          if (e.data === window.YT.PlayerState.ENDED) finished();
          if (e.data === window.YT.PlayerState.PLAYING) {
            const title = yt.getVideoData().title;
            if (title && song) $('nowText').textContent = `${title} · requested by ${song.by}`;
          }
        },
        onError: (e) => {
          // Only errors that hit everyone may skip the song for the room.
          if (![2, 100, 101, 150].includes(e.data)) {
            $('notice').textContent = 'Your player could not play this one.';
            failed = loaded;
            return playSong();
          }
          $('notice').textContent = 'That video cannot be played here, skipping it.';
          finished();
        },
      },
    });
  };
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = () => {
    yt = null;
    house.on = !muted;
    $('notice').textContent = 'Could not reach YouTube.';
  };
  document.head.append(script);
}

$('mute').onclick = () => {
  muted = !muted;
  $('mute').textContent = muted ? 'Sound off' : 'Sound on';
  $('mute').setAttribute('aria-pressed', muted);
  playSong();
};
