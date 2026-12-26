// Foam blocks for the smash. Each block keeps its own piece of the wall
// painting on its front face, then tumbles, bounces and fades away.
import * as THREE from 'three';
import { FX, FY, rand, roundedBox } from './common.js';
import { DEPTH } from './wall.js';

const MAX = 520;

export class Chunks {
  constructor(scene, wallTex) {
    const geo = roundedBox(0.13, 3);
    this.rects = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    geo.setAttribute('aRect', this.rects);
    const mat = new THREE.MeshLambertMaterial({ map: wallTex, emissive: 0x1c1c1c });
    mat.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aRect; varying float vFront;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFront = step(0.75, normal.z); vMapUv = aRect.xy + clamp(position.xy + 0.5, 0.0, 1.0) * aRect.zw;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFront;')
        .replace('#include <map_fragment>', '')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vFront > 0.5 ? texture2D(map, vMapUv).rgb : vColor.rgb;');
    };
    mat.customProgramCacheKey = () => 'foam-chunk';
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.mesh);
    this.p = new Float32Array(MAX * 3); this.v = new Float32Array(MAX * 3);
    this.q = new Float32Array(MAX * 4); this.w = new Float32Array(MAX * 3);
    this.s = new Float32Array(MAX * 3); this.life = new Float32Array(MAX);
    this.n = 0;
    this.o = new THREE.Object3D(); this.dq = new THREE.Quaternion(); this.axis = new THREE.Vector3();
    this.col = new THREE.Color();
    this.impacts = 0;
  }

  // wall: {rect, mask}; origin in world XY; z = wall front
  burst(wall, z, ox, oy, colors) {
    const { l, b, W, H } = wall.rect;
    let size = 0.72;
    while (Math.ceil(W / size) * Math.ceil(H / size) > MAX) size += 0.04;
    const nx = Math.ceil(W / size), ny = Math.ceil(H / size), cw = W / nx, ch = H / ny;
    const inHole = (X, Y) => {
      const mx = (FX(X) * 320) | 0, my = (FY(Y) * 180) | 0;
      return mx >= 0 && my >= 0 && mx < 320 && my < 180 && wall.mask[my * 320 + mx] > 0;
    };
    let n = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = l + (i + 0.5) * cw, y = b + (j + 0.5) * ch;
      let free = inHole(x, y) ? 0 : 2;
      for (const [dx, dy] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]])
        if (!inHole(x + dx * cw, y + dy * ch)) free++;
      if (free < 4 || n >= MAX) continue;
      const k = n * 3;
      this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z - DEPTH / 2;
      const dx = x - ox, dy = y - oy, d = Math.hypot(dx, dy) + 0.01;
      const push = 13 * Math.exp(-d / 4.5) + rand(1, 3.5);
      this.v[k] = dx / d * push * rand(0.6, 1.25) + rand(-1.5, 1.5);
      this.v[k + 1] = dy / d * push * 0.7 + rand(0.5, 5.5);
      this.v[k + 2] = rand(-3, 5) + 6 * Math.exp(-d / 3);
      this.w[k] = rand(-7, 7); this.w[k + 1] = rand(-7, 7); this.w[k + 2] = rand(-7, 7);
      this.q.set([0, 0, 0, 1], n * 4);
      this.s[k] = cw * 0.97; this.s[k + 1] = ch * 0.97; this.s[k + 2] = DEPTH * rand(0.75, 1);
      this.life[n] = rand(3.4, 4.6);
      this.rects.array.set([(i * cw) / W, (j * ch) / H, cw / W, ch / H], n * 4);
      this.col.set(colors[(Math.random() * colors.length) | 0]).multiplyScalar(rand(0.75, 1.05));
      this.mesh.setColorAt(n, this.col);
      n++;
    }
    this.n = n;
    this.mesh.count = n;
    this.rects.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
    this.write();
    return n;
  }

  clear() { for (let i = 0; i < this.n; i++) this.life[i] = Math.min(this.life[i], rand(0.1, 0.35)); }
  reset() { this.n = this.mesh.count = 0; }

  update(dt, floorY, players) {
    if (!this.n) return;
    const { p, v, w, q, s, life } = this;
    let alive = false;
    this.impacts = 0;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) continue;
      alive = true;
      life[i] -= dt;
      const k = i * 3, r = Math.min(s[k], s[k + 1]) * 0.45;
      v[k + 1] -= 19 * dt;
      p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt;
      if (p[k + 1] < floorY + r) {
        p[k + 1] = floorY + r;
        if (v[k + 1] < -3) this.impacts++;
        v[k + 1] = v[k + 1] < -1.6 ? -v[k + 1] * 0.42 : 0;
        const fr = Math.exp(-3.5 * dt);
        v[k] *= fr; v[k + 2] *= fr; w[k] *= fr; w[k + 1] *= fr; w[k + 2] *= fr;
      }
      // bounce off the player's silhouette
      if (Math.abs(p[k + 2]) < 0.9 && players.hit(FX(p[k]), FY(p[k + 1]))) {
        let cx = 0, best = 1e9;
        for (const pl of players.info) {
          const c = ((pl.x0 + pl.x1) / 2 - 0.5) * 16, d = Math.abs(p[k] - c);
          if (d < best) { best = d; cx = c; }
        }
        const side = p[k] < cx ? -1 : 1;
        v[k] = side * Math.max(Math.abs(v[k]) * 0.6, 3.5);
        v[k + 1] = Math.max(v[k + 1] * -0.35, 2.5);
        v[k + 2] += (p[k + 2] >= -0.2 ? 1 : -1) * 2.5;
        p[k] += side * 0.08;
        w[k + 2] = -side * 8;
      }
      const sp = Math.hypot(w[k], w[k + 1], w[k + 2]);
      if (sp > 0.05) {
        this.axis.set(w[k] / sp, w[k + 1] / sp, w[k + 2] / sp);
        this.dq.setFromAxisAngle(this.axis, sp * dt);
        this.o.quaternion.fromArray(q, i * 4).premultiply(this.dq).toArray(q, i * 4);
      }
    }
    if (!alive) { this.reset(); return; }
    this.write();
  }

  write() {
    const o = this.o;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3, f = Math.max(0, Math.min(1, this.life[i] / 0.45));
      o.position.set(this.p[k], this.p[k + 1], this.p[k + 2]);
      o.quaternion.fromArray(this.q, i * 4);
      o.scale.set(this.s[k] * f, this.s[k + 1] * f, this.s[k + 2] * f);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
