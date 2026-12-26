// Shared helpers for the stage.
import * as THREE from 'three';

export const WALL_FAR = -70;
export const WX = x => (x - 0.5) * 16;
export const WY = y => (1 - y) * 9;
export const FX = X => X / 16 + 0.5;
export const FY = Y => 1 - Y / 9;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const pick = arr => arr[(Math.random() * arr.length) | 0];

export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

export function canvasTexture(w, h, draw, repeat) {
  const [c, g] = canvas2d(w, h);
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export const FONT = '"SF Pro Rounded","Arial Rounded MT Bold",ui-rounded,system-ui,sans-serif';

// five-point star outline
export function starShape(r, inner = 0.48) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * inner : r;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
  }
  s.closePath();
  return s;
}

// Chunky star with a light face and darker sides, coloured per instance.
export function starGeometry(r = 1) {
  const g = new THREE.ExtrudeGeometry(starShape(r), {
    depth: r * 0.3, bevelEnabled: true, bevelSize: r * 0.1, bevelThickness: r * 0.12, bevelSegments: 2,
  });
  g.translate(0, 0, -r * 0.15);
  const n = g.attributes.normal, col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const k = clamp(0.5 + 0.5 * n.getZ(i) + 0.22 * n.getY(i), 0.3, 1);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Box with rounded edges, used for foam blocks and props.
export function roundedBox(r = 0.14, seg = 3) {
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const p = g.attributes.position, nrm = g.attributes.normal;
  const v = new THREE.Vector3(), c = new THREE.Vector3(), lim = 0.5 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // pull the inner grid lines out to where the rounding starts
    for (const k of ['x', 'y', 'z']) if (Math.abs(v[k]) < 0.49) v[k] = Math.sign(v[k]) * lim;
    c.set(clamp(v.x, -lim, lim), clamp(v.y, -lim, lim), clamp(v.z, -lim, lim));
    v.sub(c).normalize();
    nrm.setXYZ(i, v.x, v.y, v.z);
    v.multiplyScalar(r).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
