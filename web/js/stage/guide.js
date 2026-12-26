// Glowing hole outlines at the player plane, the bobbing star gems, and the
// big reward stars.
import * as THREE from 'three';
import { WX, WY, clamp, damp, starGeometry } from './common.js';

const VERT = `
attribute float side, dist; varying float vS, vD;
void main(){ vS = side; vD = dist; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

const FRAG = `
uniform vec3 uColor; uniform float uAlpha, uTime, uOk;
varying float vS, vD;
void main(){
  float s = abs(vS);
  float core = 1.0 - smoothstep(0.20, 0.27, s);
  float edge = (1.0 - smoothstep(0.38, 0.46, s)) * (1.0 - core);
  float halo = pow(max(0.0, 1.0 - s), 2.0);
  float march = smoothstep(0.55, 0.95, sin(vD*5.0 - uTime*7.0));
  float a = clamp(core + edge*0.75 + halo*(0.5+0.35*uOk)*(1.0-core)*(1.0-edge), 0.0, 1.0);
  vec3 col = uColor*(1.25 + march*1.3 + uOk*0.5)*core + vec3(0.02,0.01,0.06)*edge*0.75 + uColor*halo*(0.6+0.4*uOk)*(1.0-core)*(1.0-edge);
  gl_FragColor = vec4(col*uAlpha, a*uAlpha);
}`;

function ribbon(contours, width) {
  const pos = [], side = [], dist = [], idx = [];
  let base = 0;
  for (const c of contours) {
    const n = c.length;
    if (n < 3) continue;
    const P = c.map(([x, y]) => [WX(x), WY(y)]);
    let d = 0;
    for (let i = 0; i <= n; i++) {
      const a = P[(i - 1 + n) % n], b = P[i % n], e = P[(i + 1) % n];
      let ax = b[0] - a[0], ay = b[1] - a[1], bx = e[0] - b[0], by = e[1] - b[1];
      const al = Math.hypot(ax, ay) || 1, bl = Math.hypot(bx, by) || 1;
      ax /= al; ay /= al; bx /= bl; by /= bl;
      let mx = -(ay + by), my = ax + bx;
      const ml = Math.hypot(mx, my) || 1;
      mx /= ml; my /= ml;
      const miter = Math.min(1.6, 1 / Math.max(0.3, Math.abs(mx * -ay + my * ax)));
      const w = width / 2 * miter;
      if (i) d += al;
      pos.push(b[0] + mx * w, b[1] + my * w, 0, b[0] - mx * w, b[1] - my * w, 0);
      side.push(1, -1);
      dist.push(d, d);
      if (i < n) idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
    }
    base += (n + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
  g.setAttribute('dist', new THREE.Float32BufferAttribute(dist, 1));
  g.setIndex(idx);
  return g;
}

const MAX_GEMS = 12;
const AMBER = new THREE.Color('#ffb200');
const GREEN = new THREE.Color('#2bff77');
const GOLD = new THREE.Color('#ffc61a');

export class Guide {
  constructor(scene, fx) {
    this.fx = fx;
    this.alpha = 0; this.shown = 0;
    this.lines = [0, 1].map(() => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uTime: { value: 0 }, uOk: { value: 0 } },
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      mesh.position.z = 0.08;
      mesh.renderOrder = 26;
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { mesh, base: new THREE.Color(), fit: null };
    });
    const geo = starGeometry(1);
    const make = (mat, count, order) => {
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.frustumCulled = false; m.renderOrder = order; m.count = 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < count; i++) m.setColorAt(i, GOLD);
      scene.add(m);
      return m;
    };
    const basic = extra => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, ...extra });
    this.gemBack = make(new THREE.MeshBasicMaterial({ color: 0x1a0a30, transparent: true }), MAX_GEMS, 27);
    this.gemMesh = make(basic(), MAX_GEMS, 28);
    this.prize = make(basic({ depthTest: false }), 3, 30);
    this.gems = [];
    this.prizeT = -1; this.prizeN = 0; this.prizeX = 0; this.prizeY = 0;
    this.o = new THREE.Object3D();
    this.c = new THREE.Color();
  }

  build(holes, colors, theme) {
    this.gems.length = 0;
    this.lines.forEach((line, i) => {
      const hole = holes[i];
      line.fit = null;
      line.mesh.visible = false;
      line.mesh.geometry.dispose();
      line.mesh.geometry = hole ? ribbon(hole.contours, 0.44) : new THREE.BufferGeometry();
      line.on = !!hole;
      if (!hole) return;
      line.base.set(colors[i] || theme.colors.b);
      line.mesh.material.uniforms.uColor.value.copy(line.base);
      line.mesh.material.uniforms.uOk.value = 0;
      (hole.gems || []).forEach((g, k) => {
        if (this.gems.length < MAX_GEMS) this.gems.push({ hole: i, k, x: WX(g.x), y: WY(g.y), on: false, pop: 0 });
      });
    });
  }

  clear() {
    this.gems.length = 0;
    this.gemMesh.count = this.gemBack.count = 0;
    for (const l of this.lines) { l.on = false; l.mesh.visible = false; l.fit = null; }
  }

  setFit(i, fit) {
    const line = this.lines[i];
    if (!line || !line.on) return;
    line.fit = fit;
    for (const gem of this.gems) {
      if (gem.hole !== i) continue;
      const on = !!fit.gems?.[gem.k];
      if (on && !gem.on) {
        gem.pop = 1;
        if (this.shown > 0.2) this.fx.sparkle(gem.x, gem.y, 0.5, 14, '#fff3a0', 3.2);
      }
      gem.on = on;
    }
  }

  reward(x, y, stars) { this.prizeT = 0; this.prizeN = clamp(stars | 0, 0, 3); this.prizeX = x; this.prizeY = y; }

  update(dt, time) {
    this.shown = damp(this.shown, this.alpha, 14, dt);
    const a = this.shown, o = this.o;
    for (const line of this.lines) {
      line.mesh.visible = line.on && a > 0.01;
      if (!line.on) continue;
      const u = line.mesh.material.uniforms;
      u.uAlpha.value = a; u.uTime.value = time;
      if (line.fit) {
        const ok = line.fit.ok ? 1 : 0;
        u.uOk.value = damp(u.uOk.value, ok, 12, dt);
        u.uColor.value.lerp(ok ? GREEN : AMBER, 1 - Math.exp(-12 * dt));
      }
    }
    const show = a > 0.02 ? this.gems.length : 0;
    this.gemMesh.count = this.gemBack.count = show;
    for (let i = 0; i < show; i++) {
      const g = this.gems[i];
      g.pop = Math.max(0, g.pop - dt * 2.2);
      const s = (g.on ? 0.32 : 0.25) * (1 + Math.sin(g.pop * Math.PI) * 0.8) * Math.min(1, a * 1.6);
      o.position.set(g.x, g.y + Math.sin(time * 3 + i * 1.7) * 0.09, 0.35);
      o.rotation.set(0, Math.sin(time * 2.2 + i) * 0.55, g.on ? time * 1.8 : Math.sin(time * 1.5 + i) * 0.2);
      o.scale.setScalar(s);
      o.updateMatrix();
      this.gemMesh.setMatrixAt(i, o.matrix);
      o.position.z -= 0.08; o.scale.setScalar(s * 1.28); o.scale.z = s * 0.4;
      o.updateMatrix();
      this.gemBack.setMatrixAt(i, o.matrix);
      this.gemMesh.setColorAt(i, g.on ? this.c.setRGB(0.3, 1.45, 0.42) : this.c.copy(GOLD).multiplyScalar(1.15));
    }
    if (show) {
      this.gemMesh.instanceMatrix.needsUpdate = this.gemBack.instanceMatrix.needsUpdate = true;
      this.gemMesh.instanceColor.needsUpdate = true;
    }
    this.gemMesh.material.opacity = this.gemBack.material.opacity = Math.min(1, a * 1.5);

    if (this.prizeT < 0) { this.prize.count = 0; return; }
    this.prizeT += dt;
    const t = this.prizeT;
    if (t > 2.4) { this.prizeT = -1; this.prize.count = 0; return; }
    this.prize.count = this.prizeN;
    for (let i = 0; i < this.prizeN; i++) {
      const off = i - (this.prizeN - 1) / 2;
      const k = clamp((t - i * 0.16) / 0.55);
      const e = 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);   // overshoot
      const tx = this.prizeX * 0.35 + off * 1.9, ty = 8.2 - Math.abs(off) * 0.4;
      const sy = Math.max(this.prizeY, ty - 2);                 // start above the face
      o.position.set(this.prizeX + (tx - this.prizeX) * e, sy + (ty - sy) * e, 1.2);
      o.rotation.set(0, (1 - k) * 9 + Math.sin(time * 2 + i) * 0.25, -off * 0.16);
      o.scale.setScalar((k > 0 ? 0.15 + 0.55 * e : 0) * clamp((2.4 - t) / 0.35));
      o.updateMatrix();
      this.prize.setMatrixAt(i, o.matrix);
      this.prize.setColorAt(i, this.c.setRGB(1.15, 0.7, 0.04));
    }
    this.prize.instanceMatrix.needsUpdate = this.prize.instanceColor.needsUpdate = true;
  }
}
