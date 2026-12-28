import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { start } from './server.js';
import { youtubeId } from './public/shared.js';

test('youtubeId accepts YouTube links only', () => {
  assert.equal(youtubeId('https://youtu.be/dQw4w9WgXcQ?t=4'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  for (const bad of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ', 'https://youtu.be/<script>', 5, null]) assert.equal(youtubeId(bad), null);
});

test('two guests share the club', { timeout: 10000 }, async (t) => {
  const server = start(0);
  await once(server, 'listening');
  const { port } = server.address();
  const sockets = [];
  t.after(() => {
    sockets.forEach((s) => s.terminate());
    server.close();
  });

  async function guest(name) {
    const ws = new WebSocket(`ws://localhost:${port}`);
    sockets.push(ws);
    const inbox = [];
    let wake = () => {};
    ws.on('message', (d) => {
      inbox.push(JSON.parse(d));
      wake();
    });
    await once(ws, 'open');
    const next = async (type) => {
      for (;;) {
        const i = inbox.findIndex((m) => m.t === type);
        if (i >= 0) return inbox.splice(0, i + 1).at(-1);
        await new Promise((r) => (wake = r));
      }
    };
    const send = (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m));
    send({ t: 'join', name, look: { top: 'red; }', style: 99 } });
    const welcome = await next('welcome');
    await next('songs');
    return { ws, send, next, welcome };
  }

  const a = await guest('Ana');
  const b = await guest('Bo');
  assert.equal(b.welcome.players.length, 2);
  assert.equal(b.welcome.players[1].look.style, 0);
  assert.match(b.welcome.players[1].look.top, /^#/);

  for (const junk of ['not json', 'null', '[]', '{"t":"move","x":"1","z":0,"r":0}']) b.send(junk);
  b.send({ t: 'move', x: 999, z: -999, r: 1 });
  assert.deepEqual(await a.next('move'), { t: 'move', id: b.welcome.id, x: 11, z: -8, r: 1 });

  b.send({ t: 'dance', d: 3 });
  assert.equal((await a.next('dance')).d, 3);
  b.send({ t: 'chat', text: '  <b>hi</b>  ' });
  assert.equal((await a.next('chat')).text, '<b>hi</b>');
  assert.equal((await b.next('chat')).id, b.welcome.id);

  a.send({ t: 'request', url: 'https://youtu.be/dQw4w9WgXcQ' });
  const first = (await b.next('songs')).now;
  a.send({ t: 'request', url: 'https://youtu.be/aaaaaaaaaaa' });
  await b.next('songs');
  a.send({ t: 'request', url: 'https://youtu.be/bbbbbbbbbbb' });
  await b.next('songs');
  a.send({ t: 'ended', id: first.id });
  b.send({ t: 'ended', id: first.id });
  // a later message from the same socket proves both reports were processed
  b.send({ t: 'dance', d: 1 });
  await a.next('dance');
  const c = new WebSocket(`ws://localhost:${port}`);
  sockets.push(c);
  const late = [];
  c.on('message', (d) => late.push(JSON.parse(d)));
  await once(c, 'open');
  c.send(JSON.stringify({ t: 'join', name: 'Cy' }));
  while (late.length < 2) await once(c, 'message');
  assert.equal(late[1].now.video, 'aaaaaaaaaaa', 'a duplicate "ended" must not skip a song');
  assert.equal(late[1].queue.length, 1);

  b.send({ t: 'sit', seat: 0 });
  assert.equal((await a.next('sit')).seat, 0);
  assert.equal((await b.next('sit')).x, 11.45);
  a.send({ t: 'sit', seat: 0 });
  assert.equal((await a.next('sit')).seat, null, 'a taken seat is refused');
  a.send({ t: 'sit', seat: 99 });
  assert.equal((await a.next('sit')).seat, null);
  b.send({ t: 'sit', seat: null });
  assert.equal((await a.next('sit')).x, 10.7);
  b.send({ t: 'jump' });
  assert.equal((await a.next('jump')).id, b.welcome.id);

  b.ws.close();
  assert.equal((await a.next('left')).id, b.welcome.id);

  const res = await fetch(`http://localhost:${port}/..%2fserver.js`);
  assert.equal(res.status, 404);
  for (const file of ['three.module.js', 'addons/geometries/RoundedBoxGeometry.js']) assert.equal((await fetch(`http://localhost:${port}/three/${file}`)).status, 200);
  assert.equal((await fetch(`http://localhost:${port}/three/addons/..%2f..%2fpackage.json`)).status, 404);
});
