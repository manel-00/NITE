# NITE

A 3D multiplayer club in the browser: dress up, walk in, dance, chat in speech bubbles, request YouTube songs.

    npm install
    npm start      # http://localhost:3000
    npm test

To host it, run `npm start` on any Node host that supports WebSockets (Render works). It reads `PORT`.

Controls: WASD / arrows or tap the floor to walk, drag to look, scroll to zoom, 1-6 to dance, Enter to chat.

Limits: one room, 50 people, state lives in memory. Songs are cut off after 10 minutes. No moderation tools.
