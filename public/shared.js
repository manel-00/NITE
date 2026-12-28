// Used by both the server and the browser.
export const BOUNDS = { minX: -11, maxX: 11, minZ: -8, maxZ: 13 };
export const DANCES = ['Chill', 'Bounce', 'Hands up', 'Shuffle', 'Spin', 'Robot'];
export const HAIRS = ['Short', 'Afro', 'Long', 'Mohawk', 'Bun'];
export const ACCESSORIES = ['None', 'Shades', 'Cap', 'Headphones'];
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Free seats. The regulars' places are not listed. `stand` is where you get up to.
const seat = (kind, x, z) => ({ kind, x, z, r: Math.PI / 2, stand: { x: kind === 'bar' ? 10.7 : -11, z } });
export const SEATS = [
  ...[-1, 3, 7].map((z) => seat('bar', 11.45, z)),
  ...[-4.1, -3, -1.9, 1.9, 3, 9, 10.1].map((z) => seat('table', -13.15, z)),
];

export function youtubeId(input) {
  if (typeof input !== 'string') return null;
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.slice(1);
  else if (host === 'youtube.com') id = url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
