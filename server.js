import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import { BOUNDS, DANCES, HAIRS, ACCESSORIES, SEATS, clamp, youtubeId } from './public/shared.js';

const PUBLIC = join(import.meta.dirname, 'public');
const THREE = join(import.meta.dirname, 'node_modules', 'three', 'build');
const ADDONS = join(import.meta.dirname, 'node_modules', 'three', 'examples', 'jsm');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const MAX_PLAYERS = 50;
const MAX_QUEUE = 20;
const MAX_PER_PERSON = 3;
const MAX_SONG_MS = 10 * 60 * 1000; // livestreams never end on their own

async function serve(req, res) {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let root = PUBLIC;
    if (path.startsWith('/three/addons/')) [root, path] = [ADDONS, path.slice(13)];
    else if (path.startsWith('/three/')) [root, path] = [THREE, path.slice(6)];
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(root + sep)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : '');
const colour = (v, fallback) => (/^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const index = (v, list) => (Number.isInteger(v) && v >= 0 && v < list.length ? v : 0);

function cleanLook(l = {}) {
  return {
    skin: colour(l?.skin, '#c98e63'),
    hair: colour(l?.hair, '#1b1210'),
    top: colour(l?.top, '#ff2e88'),
    pants: colour(l?.pants, '#20243a'),
    style: index(l?.style, HAIRS),
    acc: index(l?.acc, ACCESSORIES),
  };
}

export function start(port) {
  const server = createServer(serve);
  const wss = new WebSocketServer({ server, maxPayload: 2048 });
  const players = new Map();
  let queue = [];
  let now = null;
  let nextId = 1;
  let nextSong = 1;

  const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  const broadcast = (msg, except) => {
    for (const ws of players.keys()) if (ws !== except) send(ws, msg);
  };
  const songs = () => ({
    t: 'songs',
    now: now && { id: now.id, video: now.video, by: now.by, elapsed: (Date.now() - now.at) / 1000 },
    queue: queue.map(({ video, by }) => ({ video, by })),
  });
  const advance = () => {
    const next = queue.shift();
    now = next ? { ...next, at: Date.now() } : null;
    broadcast(songs());
  };

  wss.on('connection', (ws) => {
    ws.alive = true;
    ws.on('pong', () => (ws.alive = true));
    ws.on('error', () => ws.terminate());
    let budget = 60;
    let refill = Date.now();
    let lastChat = 0;
    let lastJump = 0;

    ws.on('message', (data) => {
      const time = Date.now();
      budget = Math.min(60, budget + ((time - refill) / 1000) * 30);
      refill = time;
      if (--budget < 0) return;

      let m;
      try {
        m = JSON.parse(data);
      } catch {
        return;
      }
      if (!m || typeof m !== 'object') return;
      const me = players.get(ws);

      if (!me) {
        if (m.t !== 'join') return;
        if (players.size >= MAX_PLAYERS) return ws.close(1013, 'The club is full');
        const player = {
          id: nextId++,
          name: text(m.name, 16) || 'Guest',
          look: cleanLook(m.look),
          x: Math.random() * 6 - 3,
          z: 9 + Math.random() * 2,
          r: Math.PI,
          d: 0,
          seat: null,
        };
        players.set(ws, player);
        send(ws, { t: 'welcome', id: player.id, players: [...players.values()] });
        send(ws, songs());
        broadcast({ t: 'joined', player }, ws);
        return;
      }

      if (m.t === 'sit') {
        const taken = [...players.values()].some((p) => p !== me && p.seat === m.seat);
        if (m.seat === null && me.seat !== null) {
          Object.assign(me, SEATS[me.seat].stand, { seat: null });
        } else if (Number.isInteger(m.seat) && SEATS[m.seat] && !taken) {
          const { x, z, r } = SEATS[m.seat];
          Object.assign(me, { x, z, r, seat: m.seat });
        }
        // Always answer the sender, so a refused request is not left waiting.
        const state = { t: 'sit', id: me.id, seat: me.seat, x: me.x, z: me.z, r: me.r };
        send(ws, state);
        broadcast(state, ws);
      } else if (m.t === 'jump') {
        if (me.seat !== null || time - lastJump < 500) return;
        lastJump = time;
        broadcast({ t: 'jump', id: me.id }, ws);
      } else if (m.t === 'move') {
        if (me.seat !== null) return;
        if (![m.x, m.z, m.r].every(Number.isFinite)) return;
        me.x = clamp(m.x, BOUNDS.minX, BOUNDS.maxX);
        me.z = clamp(m.z, BOUNDS.minZ, BOUNDS.maxZ);
        me.r = m.r;
        broadcast({ t: 'move', id: me.id, x: me.x, z: me.z, r: me.r }, ws);
      } else if (m.t === 'dance') {
        me.d = index(m.d, DANCES);
        broadcast({ t: 'dance', id: me.id, d: me.d }, ws);
      } else if (m.t === 'chat') {
        const said = text(m.text, 120);
        if (!said || time - lastChat < 700) return;
        lastChat = time;
        broadcast({ t: 'chat', id: me.id, text: said });
      } else if (m.t === 'request') {
        const video = youtubeId(m.url);
        const notice = (s) => send(ws, { t: 'notice', text: s });
        if (!video) return notice('That is not a YouTube link.');
        if (queue.length >= MAX_QUEUE) return notice('The queue is full.');
        if (queue.filter((s) => s.owner === me.id).length >= MAX_PER_PERSON) return notice('You already have 3 songs waiting.');
        queue.push({ id: nextSong++, video, by: me.name, owner: me.id });
        notice('Sent to the DJ.');
        if (now) broadcast(songs());
        else advance();
      } else if (m.t === 'ended') {
        // Every client reports the end; only the first report for this song counts.
        if (now && m.id === now.id) advance();
      }
    });

    ws.on('close', () => {
      const me = players.get(ws);
      if (!me) return;
      players.delete(ws);
      broadcast({ t: 'left', id: me.id });
      if (!players.size) [queue, now] = [[], null];
    });
  });

  const ping = setInterval(() => {
    if (now && Date.now() - now.at > MAX_SONG_MS) advance();
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 30000);
  server.on('close', () => clearInterval(ping));
  server.listen(port);
  return server;
}

if (process.argv[1] === import.meta.filename) {
  const port = process.env.PORT || 3000;
  start(port);
  console.log(`NITE is open on http://localhost:${port}`);
}
