// The foam wall: an extruded slab with the hole cut through it, painted per
// theme, with marquee bulbs and a mirrored copy for the floor reflection.
import * as THREE from 'three';
import { WX, WY, clamp, seeded, canvas2d, canvasTexture, FONT, starShape } from './common.js';

export const DEPTH = 1.15;
const BEVEL = 0.1;
const TEX_W = 1024;
const MAX_BULBS = 80;

// union of the hole masks on the 320x180 grid
export function unionMask(holes, out) {
  out.fill(0);
  let raster = null;
  for (const hole of holes) {
    if (hole.mask && hole.mask.length === out.length) {
      for (let i = 0; i < out.length; i++) if (hole.mask[i]) out[i] = 255;
    } else {
      raster ||= canvas2d(320, 180)[1];
      raster.clearRect(0, 0, 320, 180);
      raster.beginPath();
      for (const c of hole.contours) c.forEach((p, i) => raster[i ? 'lineTo' : 'moveTo'](p[0] * 320, p[1] * 180));
      raster.fill();
      const d = raster.getImageData(0, 0, 320, 180).data;
      for (let i = 0; i < out.length; i++) if (d[i * 4 + 3] > 127) out[i] = 255;
    }
  }
  return out;
}

export function bounds(contour) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of contour) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

// Trace loops around a mask. Used when two holes overlap and need merging.
function traceMask(mask, w, h) {
  const seen = new Uint8Array(w * h), loops = [];
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const comp = new Int32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!at(x, y) || seen[y * w + x]) continue;
    // flood the component so it is only traced once
    let top = 0; comp[top++] = y * w + x; seen[y * w + x] = 1;
    while (top) {
      const i = comp[--top], cx = i % w, cy = (i / w) | 0;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx, ny = cy + dy, j = ny * w + nx;
        if (at(nx, ny) && !seen[j]) { seen[j] = 1; comp[top++] = j; }
      }
    }
    const pts = [];
    let px = x, py = y, dir = 6;
    for (let step = 0; step < 6000; step++) {
      pts.push([(px + 0.5) / w, (py + 0.5) / h]);
      let found = false;
      for (let k = 0; k < 8; k++) {
        const d = (dir + 6 + k) % 8, nx = px + dirs[d][0], ny = py + dirs[d][1];
        if (at(nx, ny)) { px = nx; py = ny; dir = d; found = true; break; }
      }
      if (!found || (px === x && py === y)) break;
    }
    const slim = pts.filter((_, i) => i % 3 === 0);
    if (slim.length > 5) loops.push(slim);
  }
  return loops;
}

// loops to cut, in frame space
export function cutLoops(holes, mask) {
  const boxes = holes.map(h => h.contours.map(bounds));
  for (let i = 0; i < holes.length; i++) for (let j = i + 1; j < holes.length; j++)
    for (const a of boxes[i]) for (const b of boxes[j])
      if (a[0] < b[2] + 0.012 && b[0] < a[2] + 0.012 && a[1] < b[3] && b[1] < a[3]) {
        // boxes touch: check the pixels before merging
        const na = holes[i].mask, nb = holes[j].mask;
        if (na && nb && na.some((v, k) => v && nb[k])) return traceMask(mask, 320, 180);
      }
  return holes.flatMap(h => h.contours).filter(c => c.length > 2);
}

let noise = null;
function noiseCanvas() {
  if (noise) return noise;
  const [c, g] = canvas2d(256, 256), r = seeded(7);
  const img = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const v = r() > 0.5 ? 255 : 0;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = r() * 22;
  }
  g.putImageData(img, 0, 0);
  // little foam pores
  for (let i = 0; i < 260; i++) {
    const x = r() * 256, y = r() * 256, s = 1 + r() * 2.6;
    g.fillStyle = 'rgba(0,0,0,0.10)'; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); g.arc(x, y + s * 0.8, s * 0.7, 0, 7); g.fill();
  }
  return (noise = c);
}

const PAINT = {
  neon(g, W, H, t, r) {
    base(g, W, H, '#3a1a86', '#1d0b52');
    stripes(g, W, H, 'rgba(255,47,160,0.55)', 46, 120, -0.6);
    stripes(g, W, H, 'rgba(41,224,255,0.20)', 12, 120, -0.6, 66);
    for (let i = 0; i < 46; i++) star(g, r() * W, r() * H, 5 + r() * 14, i % 3 ? t.c : t.b, r() * 6);
    border(g, W, H, [t.a, t.c]);
  },
  winter(g, W, H, t, r) {
    base(g, W, H, '#8fd8ff', '#2f6fd0');
    stripes(g, W, H, 'rgba(255,255,255,0.20)', 60, 150, 0.6);
    for (let i = 0; i < 34; i++) flake(g, r() * W, r() * H, 8 + r() * 24);
    border(g, W, H, ['#e8424f', '#ffffff']);
    drip(g, W, 40, '#ffffff', r);
  },
  candy(g, W, H, t, r) {
    base(g, W, H, '#ff8cc3', '#ff4f9a');
    stripes(g, W, H, 'rgba(255,255,255,0.42)', 52, 112, -0.75);
    const cols = ['#ffd447', '#45d6c8', '#ffffff', '#9b6bff', '#ff6b4a'];
    g.lineCap = 'round'; g.lineWidth = 9;
    for (let i = 0; i < 130; i++) {
      const x = r() * W, y = r() * H, a = r() * 6.3;
      g.strokeStyle = cols[(r() * cols.length) | 0];
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 16, y + Math.sin(a) * 16); g.stroke();
    }
    border(g, W, H, ['#45d6c8', '#ffffff']);
    drip(g, W, 46, '#fff3dc', r);
  },
  space(g, W, H, t, r) {
    base(g, W, H, '#4b3aa8', '#181450');
    const cw = W / 7, ch = H / 4;
    g.lineWidth = 4;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 7; x++) {
      g.fillStyle = `rgba(255,255,255,${r() * 0.07})`; g.fillRect(x * cw, y * ch, cw, ch);
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.strokeRect(x * cw, y * ch, cw, ch);
      g.fillStyle = 'rgba(190,220,255,0.55)';
      for (const [dx, dy] of [[12, 12], [cw - 12, 12], [12, ch - 12], [cw - 12, ch - 12]]) {
        g.beginPath(); g.arc(x * cw + dx, y * ch + dy, 4, 0, 7); g.fill();
      }
    }
    for (let i = 0; i < 40; i++) star(g, r() * W, r() * H, 3 + r() * 9, i % 3 ? '#ffffff' : t.c, r() * 6);
    border(g, W, H, ['#ffb347', '#1b1740']);
  },
};

function base(g, W, H, top, bottom) {
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, top); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
}
function stripes(g, W, H, color, width, gap, slant, offset = 0) {
  g.fillStyle = color;
  for (let x = -H + offset; x < W + H; x += gap) {
    g.beginPath();
    g.moveTo(x, 0); g.lineTo(x + width, 0); g.lineTo(x + width + slant * H, H); g.lineTo(x + slant * H, H);
    g.fill();
  }
}
function border(g, W, H, [a, b]) {
  const t = 26;
  g.fillStyle = a;
  g.fillRect(0, 0, W, t); g.fillRect(0, H - t, W, t); g.fillRect(0, 0, t, H); g.fillRect(W - t, 0, t, H);
  g.strokeStyle = b; g.lineWidth = 14; g.setLineDash([30, 30]);
  g.strokeRect(t / 2, t / 2, W - t, H - t);
  g.setLineDash([]);
  g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 6; g.strokeRect(t + 3, t + 3, W - 2 * t - 6, H - 2 * t - 6);
}
function drip(g, W, depth, color, r) {
  g.fillStyle = color;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, depth * 0.6);
  for (let x = W; x > 0; x -= 64) {
    const d = depth * (0.5 + r() * 1.1);
    g.bezierCurveTo(x - 12, d * 0.4, x - 8, d, x - 30, d);
    g.bezierCurveTo(x - 52, d, x - 44, depth * 0.5, x - 64, depth * 0.55);
  }
  g.lineTo(0, 0); g.fill();
}
function star(g, x, y, s, color, rot) {
  g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = color; g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, rr = i % 2 ? s * 0.45 : s;
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.fill(); g.restore();
}
function flake(g, x, y, s) {
  g.save(); g.translate(x, y); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = Math.max(2, s * 0.12); g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    g.moveTo(0, 0); g.lineTo(0, -s);
    g.moveTo(0, -s * 0.55); g.lineTo(s * 0.22, -s * 0.78);
    g.moveTo(0, -s * 0.55); g.lineTo(-s * 0.22, -s * 0.78);
    g.rotate(Math.PI / 3);
  }
  g.stroke(); g.restore();
}

export class Wall {
  constructor(scene, renderer) {
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.mirror = new THREE.Group();
    this.group.visible = this.mirror.visible = false;
    scene.add(this.group, this.mirror);
    this.mask = new Uint8Array(320 * 180);
    [this.canvas, this.g] = canvas2d(TEX_W, 576);
    this.tex = this.makeTex();
    this.side = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 256, 256);
      g.drawImage(noiseCanvas(), 0, 0); g.drawImage(noiseCanvas(), 0, 0);
    }, true);
    this.capMat = new THREE.MeshLambertMaterial({ map: this.tex, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: 0.2 });
    this.sideMat = new THREE.MeshLambertMaterial({ map: this.side, vertexColors: true, emissive: 0x222222 });
    this.mCap = new THREE.MeshBasicMaterial({ map: this.tex, color: 0x707070 });
    this.mSide = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x606060 });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), [this.capMat, this.sideMat]);
    this.mmesh = new THREE.Mesh(this.mesh.geometry, [this.mCap, this.mSide]);
    this.mesh.frustumCulled = this.mmesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.mirror.add(this.mmesh);

    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial(), MAX_BULBS);
    this.bulbs.frustumCulled = false;
    this.bulbs.count = 0;
    this.group.add(this.bulbs);
    this.bulbA = new THREE.Color(); this.bulbB = new THREE.Color();
    this.tmpC = new THREE.Color(); this.tmpM = new THREE.Matrix4();
    this.rect = { l: -9, r: 9, b: 0, t: 9.6, W: 18, H: 9.6 };
    this.floor = 0.72;
  }

  makeTex() {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  build({ holes = [], colors = [], number, title }, theme, floorY) {
    this.floor = floorY;
    const mask = unionMask(holes, this.mask);
    const loops = cutLoops(holes, mask).map(c => c.map(([x, y]) => [WX(x), WY(y)]));
    let l = -9.1, r = 9.1, b = floorY, t = 9.7;
    for (const loop of loops) for (const [x, y] of loop) {
      l = Math.min(l, x - 0.45); r = Math.max(r, x + 0.45);
      b = Math.min(b, y); t = Math.max(t, y + 0.55);
    }
    b -= 0.28;
    const rect = this.rect = { l, r, b, t, W: r - l, H: t - b };

    const shape = new THREE.Shape();
    shape.moveTo(l + BEVEL, b + BEVEL); shape.lineTo(r - BEVEL, b + BEVEL);
    shape.lineTo(r - BEVEL, t - BEVEL); shape.lineTo(l + BEVEL, t - BEVEL);
    shape.closePath();
    for (const loop of loops) {
      const path = new THREE.Path();
      let px = Infinity, py = Infinity, n = 0;
      for (const [x, y] of loop) {
        if (Math.hypot(x - px, y - py) < 0.05) continue;
        path[n++ ? 'lineTo' : 'moveTo'](x, y); px = x; py = y;
      }
      if (n > 2) { path.closePath(); shape.holes.push(path); }
    }
    const V = (x, y) => new THREE.Vector2(x, y);
    const UV = {
      generateTopUV: (_, v, a, c, d) => [a, c, d].map(i => V((v[i * 3] - l) / rect.W, (v[i * 3 + 1] - b) / rect.H)),
      generateSideWallUV: (_, v, a, c, d, e) => [a, c, d, e].map(i => V((v[i * 3] + v[i * 3 + 1]) * 0.4, v[i * 3 + 2] * 0.4)),
    };
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: DEPTH - BEVEL * 2, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL,
      bevelOffset: -BEVEL, bevelSegments: 2, curveSegments: 4, UVGenerator: UV,
    });
    // outer edge grows back out to the rect; put the front face at z = 0
    geo.translate(0, 0, -(DEPTH - BEVEL));
    this.paintSides(geo, holes, colors, theme);
    this.mesh.geometry.dispose();
    this.mesh.geometry = this.mmesh.geometry = geo;

    this.paint(loops, holes, colors, number, title, theme);
    this.placeBulbs(theme);
  }

  paintSides(geo, holes, colors, theme) {
    const p = geo.attributes.position, col = new Float32Array(p.count * 3);
    const hc = holes.map((h, i) => new THREE.Color(colors[i] || theme.colors.b));
    const boxes = holes.map(h => {
      const bb = h.contours.map(bounds);
      return [WX(Math.min(...bb.map(v => v[0]))), WX(Math.max(...bb.map(v => v[2])))];
    });
    const edge = new THREE.Color(theme.colors.a), c = new THREE.Color(), rc = this.rect;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const outer = x < rc.l + 0.2 || x > rc.r - 0.2 || y > rc.t - 0.2;
      let best = -1, bd = 1e9;
      for (let k = 0; k < boxes.length; k++) {
        const d = Math.abs(x - (boxes[k][0] + boxes[k][1]) / 2);
        if (d < bd) { bd = d; best = k; }
      }
      c.copy(outer || best < 0 ? edge : hc[best]);
      const d = clamp(-z / DEPTH);                     // 0 front, 1 back
      const band = d > 0.42 && d < 0.6 ? 1 : 0;        // painted stripe inside the hole
      const k = 1.1 - d * 0.72;
      col[i * 3] = (c.r * (1 - band) + band) * k;
      col[i * 3 + 1] = (c.g * (1 - band) + band) * k;
      col[i * 3 + 2] = (c.b * (1 - band) + band) * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }

  paint(loops, holes, colors, number, title, theme) {
    const { l, b, W, H } = this.rect;
    const th = Math.round(TEX_W * H / W);
    if (this.canvas.height !== th) {
      this.canvas.height = th;
      this.tex.dispose();                               // size changed: new GPU storage
    }
    const g = this.g, S = TEX_W / W;
    const px = X => (X - l) * S, py = Y => th - (Y - b) * S;
    g.save();
    (theme.paint || PAINT[theme.id])(g, TEX_W, th, theme.colors, seeded(31 + (number | 0) * 17), { base, stripes, border, drip, star });
    g.fillStyle = g.createPattern(noiseCanvas(), 'repeat');
    g.fillRect(0, 0, TEX_W, th);

    const path = () => {
      g.beginPath();
      for (const loop of loops) {
        loop.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](px(x), py(y)));
        g.closePath();
      }
    };
    // hole trim: shadow, white band, hole colour
    g.lineJoin = 'round';
    path();
    g.strokeStyle = 'rgba(0,0,0,0.30)'; g.lineWidth = 0.95 * S; g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = 0.68 * S; g.stroke();
    holes.forEach((hole, i) => {
      g.beginPath();
      for (const c of hole.contours) {
        c.forEach(([x, y], k) => g[k ? 'lineTo' : 'moveTo'](px(WX(x)), py(WY(y))));
        g.closePath();
      }
      g.strokeStyle = colors[i] || theme.colors.b; g.lineWidth = 0.44 * S; g.stroke();
    });
    path();
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 0.22 * S; g.setLineDash([2, 0.3 * S]); g.lineCap = 'round'; g.stroke();
    g.setLineDash([]);

    this.paintLabels(g, th, S, number, title, theme);
    g.restore();
    this.tex.needsUpdate = true;
    this.renderer.initTexture(this.tex);
  }

  // big number badge and title, tucked where the hole leaves most room
  paintLabels(g, th, S, number, title, theme) {
    const { l, b, W } = this.rect;
    // keep labels on the part of the wall that stands above the floor
    const vh = Math.min(th, th - (this.floor - b) * S);
    const free = (x, y, r) => {
      let hit = 0;
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
        const X = l + (x + i / 4 * r) / S, Y = b + (th - (y + j / 4 * r)) / S;
        const mx = ((X / 16 + 0.5) * 320) | 0, my = ((1 - Y / 9) * 180) | 0;
        if (mx >= 0 && my >= 0 && mx < 320 && my < 180 && this.mask[my * 320 + mx]) hit++;
      }
      return hit;
    };
    let badge = null;
    if (number !== undefined && number !== null && number !== '') {
      const r = 92;
      const spots = [[0.15, 0.3], [0.85, 0.3], [0.15, 0.68], [0.85, 0.68], [0.5, 0.2]];
      let best = 0, score = 1e9;
      spots.forEach(([u, v], i) => {
        const s = free(u * TEX_W, v * vh, r * 1.3) * 10 + i;
        if (s < score) { score = s; best = i; }
      });
      badge = spots[best];
      const x = badge[0] * TEX_W, y = badge[1] * vh;
      g.save(); g.translate(x, y);
      g.fillStyle = 'rgba(0,0,0,0.3)'; burst(g, 8, 14, r * 1.34, r * 1.1);
      g.fillStyle = theme.colors.c; burst(g, 0, 0, r * 1.34, r * 1.1);
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
      g.lineWidth = 12; g.strokeStyle = '#241046'; g.stroke();
      const text = String(number);
      g.font = `900 ${text.length > 1 ? 118 : 150}px ${FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillText(text, 6, 16);
      g.lineWidth = 16; g.strokeStyle = '#241046'; g.strokeText(text, 0, 8);
      g.fillStyle = theme.colors.a; g.fillText(text, 0, 8);
      g.restore();
    }
    if (title) {
      const text = String(title).toUpperCase();
      g.font = `900 60px ${FONT}`;
      const tw = Math.min(330, g.measureText(text).width), pw = tw + 54, ph = 86;
      const spots = [[0.83, 0.15], [0.17, 0.15], [0.83, 0.84], [0.17, 0.84], [0.5, 0.11]];
      let best = 0, score = 1e9;
      spots.forEach(([u, v], i) => {
        if (badge && Math.abs(u - badge[0]) < 0.2 && Math.abs(v - badge[1]) < 0.25) return;
        const x = u * TEX_W, y = v * vh;
        const s = (free(x - pw / 3, y, ph / 2) + free(x, y, ph / 2) + free(x + pw / 3, y, ph / 2)) * 10 + i;
        if (s < score) { score = s; best = i; }
      });
      const x = clamp(spots[best][0] * TEX_W, pw / 2 + 36, TEX_W - pw / 2 - 36), y = spots[best][1] * vh;
      g.save(); g.translate(x, y); g.rotate(spots[best][0] > 0.5 ? 0.035 : -0.035);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.roundRect(-pw / 2 + 7, -ph / 2 + 10, pw, ph, 30); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(-pw / 2, -ph / 2, pw, ph, 30); g.fill();
      g.lineWidth = 9; g.strokeStyle = '#241046'; g.stroke();
      g.fillStyle = '#241046'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 0, 4, tw);
      g.restore();
    }
  }

  placeBulbs(theme) {
    const { l, r, b, t } = this.rect;
    const m = this.tmpM, pts = [];
    const step = 0.82;
    const nx = Math.round((r - l) / step), ny = Math.round((t - b) / step);
    for (let i = 0; i <= nx; i++) pts.push([l + (r - l) * i / nx, t]);
    for (let i = ny - 1; i >= 0; i--) pts.push([r, b + (t - b) * i / ny]);
    for (let i = 1; i < ny; i++) pts.push([l, b + (t - b) * i / ny]);
    const n = Math.min(pts.length, MAX_BULBS);
    for (let i = 0; i < n; i++) {
      m.makeTranslation(pts[i][0], pts[i][1], 0.02);
      this.bulbs.setMatrixAt(i, m);
      this.bulbs.setColorAt(i, this.tmpC.setRGB(1, 1, 1));
    }
    this.bulbs.count = n;
    this.bulbs.instanceMatrix.needsUpdate = true;
    this.bulbA.set(theme.colors.c); this.bulbB.set(theme.colors.b);
  }

  show(on) { this.group.visible = this.mirror.visible = on; }
  setZ(z) { this.group.position.z = this.mirror.position.z = z; }

  update(time, floorY) {
    if (!this.group.visible) return;
    this.mirror.scale.y = -1;
    this.mirror.position.y = 2 * floorY;
    const phase = (time * 9) | 0;
    for (let i = 0; i < this.bulbs.count; i++) {
      const k = (i + phase) % 4;
      this.tmpC.copy(k < 2 ? this.bulbA : this.bulbB).multiplyScalar(k === 0 || k === 2 ? 2.6 : 0.8);
      this.bulbs.setColorAt(i, this.tmpC);
    }
    this.bulbs.instanceColor.needsUpdate = true;
  }
}

function burst(g, x, y, outer, inner) {
  g.beginPath();
  for (let i = 0; i < 36; i++) {
    const a = i * Math.PI / 18, r = i % 2 ? inner : outer;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.fill();
}

// ---- silly shapes for the attract mode --------------------------------

function shapeLoop(fn, n = 90) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = fn(i / n * Math.PI * 2);
    // centred where the menu camera flies through; y is up here
    out.push([0.5 + x / 16, 0.42 - y / 9]);
  }
  return out;
}

export const SILLY = [
  { title: 'Star', fn: a => { const s = starShape(5.2, 0.55).getPoints(); const k = a / (Math.PI * 2) * 10, i = k | 0, f = k - i; const p = s[i % 10], q = s[(i + 1) % 10]; return [p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f - 0.2]; } },
  { title: 'Heart', fn: a => [Math.pow(Math.sin(a), 3) * 4.6, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 0.26 + 0.2] },
  { title: 'Cloud', fn: a => { const r = 3.3 + Math.abs(Math.sin(a * 4)) * 0.8; return [Math.cos(a) * r * 1.35, Math.sin(a) * r * 0.85]; } },
  { title: 'Kitty', fn: a => { const d = Math.atan2(Math.sin(a - 0.82), Math.cos(a - 0.82)), e = Math.atan2(Math.sin(a - 2.32), Math.cos(a - 2.32)); const r = 3.6 + 1.7 * Math.max(0, 1 - Math.abs(d) * 3) + 1.7 * Math.max(0, 1 - Math.abs(e) * 3); return [Math.cos(a) * r * 1.15, Math.sin(a) * r - 0.3]; } },
  { title: 'Flower', fn: a => { const r = 3.5 + Math.sin(a * 6) * 0.9; return [Math.cos(a) * r, Math.sin(a) * r]; } },
  { title: 'Ghost', fn: a => { const c = Math.cos(a), s = Math.sin(a); return s >= 0 ? [c * 3.5, s * 3.8 + 0.3] : [c * 3.5, -Math.min(1, -s * 3) * (3.4 + 0.6 * Math.sin(c * 12)) + 0.3]; } },
];

export function sillyHole(i) {
  const s = SILLY[i % SILLY.length];
  return { title: s.title, hole: { contours: [shapeLoop(s.fn)], gems: [] } };
}
