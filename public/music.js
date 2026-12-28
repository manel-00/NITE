export const BPM = 124;

// The DJ's own house loop, synthesised so the project ships no audio files.
export function makeHouse() {
  const ctx = new AudioContext();
  const out = ctx.createGain();
  out.connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate / 5, ctx.sampleRate);
  noise.getChannelData(0).forEach((_, i, data) => (data[i] = Math.random() * 2 - 1));

  const envelope = (t, level, length) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    g.connect(out);
    return g;
  };
  const tone = (t, type, from, to, level, length) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    o.connect(envelope(t, level, length));
    o.start(t);
    o.stop(t + length);
  };
  const hiss = (t, cutoff, level, length) => {
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    s.buffer = noise;
    f.type = 'highpass';
    f.frequency.value = cutoff;
    s.connect(f).connect(envelope(t, level, length));
    s.start(t);
    s.stop(t + length);
  };

  const step = 60 / BPM / 2;
  const roots = [55, 55, 65.4, 49];
  let next = ctx.currentTime;
  let n = 0;
  setInterval(() => {
    next = Math.max(next, ctx.currentTime);
    while (next < ctx.currentTime + 0.2) {
      if (n % 2 === 0) tone(next, 'sine', 150, 45, 0.7, 0.3);
      else {
        hiss(next, 7000, 0.12, 0.06);
        tone(next, 'sawtooth', roots[Math.floor(n / 16) % 4] * 2, roots[Math.floor(n / 16) % 4], 0.12, 0.2);
      }
      if (n % 4 === 2) hiss(next, 1500, 0.25, 0.15);
      next += step;
      n++;
    }
  }, 50);

  return {
    resume: () => ctx.resume(),
    set on(value) {
      out.gain.value = value ? 0.6 : 0;
    },
  };
}
