// Confetti, streamers, sparks, dust, light bursts and speed streaks.
// Everything is pooled: nothing is allocated while the game runs.
import * as THREE from 'three';
import { rand, clamp } from './common.js';

const CONFETTI = 1400, STREAMERS = 36, NODES = 16, SPARKS = 1400, DUST = 260;
const PARTY = ['#ff2f7e', '#ffd23f', '#29e0ff', '#56f07a', '#a46bff', '#ff8a1f', '#ffffff'].map(c => new THREE.Color(c));

const PVERT = `
attribute float size; attribute vec4 rgba; varying vec4 vC; uniform float uScale;
void main(){
  vC = rgba;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(256.0, size * uScale / max(0.1, -mv.z));
  if (rgba.a <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const PFRAG = `
varying vec4 vC; uniform float uSoft;
void main(){
  vec2 p = gl_PointCoord*2.0-1.0;
  float d = length(p);
  float a = uSoft > 0.5 ? smoothstep(1.0, 0.2, d) : smoothstep(1.0, 0.0, d);
  if (uSoft < 0.5) a = max(a*a, 0.8*max(0.0, 1.0 - 9.0*abs(p.x*p.y) - d*0.7));
  if (a < 0.01) discard;
  gl_FragColor = vec4(vC.rgb, vC.a*a);
}`;

class Cloud {
  constructor(scene, n, additive) {
    this.n = n; this.next = 0;
    this.pos = new Float32Array(n * 3); this.rgba = new Float32Array(n * 4); this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.size0 = new Float32Array(n); this.a0 = new Float32Array(n); this.grav = new Float32Array(n);
    this.drag = additive ? 1.6 : 2.6; this.additive = additive;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('rgba', new THREE.BufferAttribute(this.rgba, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 900 }, uSoft: { value: additive ? 0 : 1 } },
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    this.alive = 0;
    this.points.visible = false;
    scene.add(this.points);
  }

  add(x, y, z, vx, vy, vz, color, gain, alpha, size, life, grav) {
    const i = this.next; this.next = (i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.rgba[i * 4] = color.r * gain; this.rgba[i * 4 + 1] = color.g * gain; this.rgba[i * 4 + 2] = color.b * gain;
    this.a0[i] = alpha; this.size0[i] = size; this.life[i] = this.max[i] = life; this.grav[i] = grav;
    this.alive = Math.max(this.alive, life);
  }

  update(dt) {
    if (this.alive <= 0) { this.points.visible = false; return; }
    this.alive -= dt;
    this.points.visible = true;
    const drag = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.rgba[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3, f = clamp(this.life[i] / this.max[i]);
      this.vel[k] *= drag; this.vel[k + 2] *= drag;
      this.vel[k + 1] = this.vel[k + 1] * drag - this.grav[i] * dt;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.rgba[i * 4 + 3] = this.a0[i] * Math.min(1, f * 1.8);
      this.size[i] = this.size0[i] * (this.additive ? 0.4 + 0.6 * f : 1.9 - f);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.rgba.needsUpdate = a.size.needsUpdate = true;
  }
}

class Confetti {
  constructor(scene) {
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x555555 });
    // let the paper glow in its own colour so it reads on dark stages
    mat.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * 0.55;');
    };
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.3), mat, CONFETTI);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < CONFETTI; i++) this.mesh.setColorAt(i, PARTY[0]);
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.d = new Float32Array(CONFETTI * 10);   // pos, vel, phase, spin, life, size
    this.next = 0; this.used = 0; this.alive = 0;
    this.o = new THREE.Object3D();
  }

  add(x, y, z, vx, vy, vz, color, life) {
    const i = this.next; this.next = (i + 1) % CONFETTI;
    this.used = Math.max(this.used, i + 1);
    const d = this.d, k = i * 10;
    d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = vx; d[k + 4] = vy; d[k + 5] = vz;
    d[k + 6] = rand(0, 6.28); d[k + 7] = rand(4, 13) * (Math.random() < 0.5 ? -1 : 1);
    d[k + 8] = life; d[k + 9] = rand(0.7, 1.35);
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor.needsUpdate = true;
    this.alive = Math.max(this.alive, life);
  }

  update(dt, floorY) {
    if (this.alive <= 0) { this.mesh.count = 0; this.used = this.next = 0; return; }
    this.alive -= dt;
    const d = this.d, o = this.o, drag = Math.exp(-2.1 * dt);
    for (let i = 0; i < this.used; i++) {
      const k = i * 10;
      let s = 0;
      if (d[k + 8] > 0) {
        d[k + 8] -= dt;
        s = d[k + 9] * clamp(d[k + 8] / 0.4);
        d[k + 6] += d[k + 7] * dt;
        if (d[k + 1] > floorY + 0.03) {
          d[k + 3] = d[k + 3] * drag + Math.sin(d[k + 6] * 0.7) * 2.2 * dt;
          d[k + 4] = d[k + 4] * drag - 7.5 * dt;
          d[k + 5] *= drag;
          d[k] += d[k + 3] * dt; d[k + 1] += d[k + 4] * dt; d[k + 2] += d[k + 5] * dt;
          o.rotation.set(d[k + 6], d[k + 6] * 0.6, d[k + 6] * 0.35);
        } else {
          d[k + 1] = floorY + 0.03;
          o.rotation.set(-Math.PI / 2, 0, d[k + 7]);
        }
      }
      o.position.set(d[k], d[k + 1], d[k + 2]);
      o.scale.setScalar(s);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.count = this.used;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

class Streamers {
  constructor(scene) {
    const verts = STREAMERS * NODES * 2;
    this.pos = new Float32Array(verts * 3);
    const col = new Float32Array(verts * 3), idx = [];
    for (let s = 0; s < STREAMERS; s++) {
      const c = PARTY[s % 6];
      for (let n = 0; n < NODES; n++) {
        const v = (s * NODES + n) * 2, shade = n % 2 ? 1.25 : 0.85;
        col.set([c.r * shade, c.g * shade, c.b * shade, c.r * shade, c.g * shade, c.b * shade], v * 3);
        if (n < NODES - 1) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.node = new Float32Array(STREAMERS * NODES * 3);
    this.head = new Float32Array(STREAMERS * 8);   // vel, phase, age, life
    this.life = new Float32Array(STREAMERS);
    this.next = 0; this.clock = 0;
  }

  add(x, y, z, vx, vy, vz) {
    const s = this.next; this.next = (s + 1) % STREAMERS;
    for (let n = 0; n < NODES; n++) this.node.set([x, y, z], (s * NODES + n) * 3);
    this.head.set([vx, vy, vz, rand(0, 6), 0, 0, 0, 0], s * 8);
    this.life[s] = rand(2.2, 3);
  }

  update(dt) {
    let any = false;
    for (let s = 0; s < STREAMERS; s++) if (this.life[s] > 0) any = true;
    this.mesh.visible = any;
    if (!any) return;
    this.clock += dt;
    const shift = this.clock > 0.028;
    if (shift) this.clock = 0;
    const node = this.node, pos = this.pos;
    for (let s = 0; s < STREAMERS; s++) {
      const h = s * 8, base = s * NODES * 3;
      if (this.life[s] > 0) {
        this.life[s] -= dt;
        this.head[h + 3] += dt * 11;
        const drag = Math.exp(-1.7 * dt);
        this.head[h] *= drag; this.head[h + 2] *= drag;
        this.head[h + 1] = this.head[h + 1] * drag - 9 * dt;
        if (shift) node.copyWithin(base + 3, base, base + (NODES - 1) * 3);
        node[base] += (this.head[h] + Math.sin(this.head[h + 3]) * 2.4) * dt;
        node[base + 1] += this.head[h + 1] * dt;
        node[base + 2] += (this.head[h + 2] + Math.cos(this.head[h + 3]) * 2.4) * dt;
      }
      const fade = clamp(this.life[s] / 0.6);
      for (let n = 0; n < NODES; n++) {
        const k = base + n * 3, v = (s * NODES + n) * 6;
        const w = 0.09 * fade * (1 - n / NODES * 0.6);
        const tw = Math.sin(this.head[h + 3] - n * 0.8);
        pos[v] = node[k] - w * tw; pos[v + 1] = node[k + 1] - w; pos[v + 2] = node[k + 2];
        pos[v + 3] = node[k] + w * tw; pos[v + 4] = node[k + 1] + w; pos[v + 5] = node[k + 2];
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

const RAYS = `
uniform float uT, uA; uniform vec3 uColor; varying vec2 vUv;
void main(){
  vec2 p = vUv*2.0-1.0; float r = length(p), a = atan(p.y,p.x);
  float rays = pow(0.5+0.5*sin(a*14.0 + uT*3.0), 3.0) + 0.6*pow(0.5+0.5*sin(a*9.0 - uT*4.0), 4.0);
  float ring = smoothstep(0.09, 0.0, abs(r - uT*1.1)) * (1.0-uT);
  float v = (rays*0.55*smoothstep(1.0,0.15,r) + exp(-r*r*9.0)*0.8 + ring*2.0) * uA;
  gl_FragColor = vec4(uColor*v*smoothstep(1.0,0.8,r), 1.0);
}`;

class Bursts {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(2, 2);
    this.list = [0, 1].map(() => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: RAYS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        uniforms: { uT: { value: 0 }, uA: { value: 0 }, uColor: { value: new THREE.Color() } },
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false; m.renderOrder = 5;          // under the player
      scene.add(m);
      return { m, t: 2, size: 1 };
    });
    this.next = 0;
  }
  add(x, y, color, size) {
    const b = this.list[this.next]; this.next = 1 - this.next;
    b.t = 0; b.size = size; b.m.position.set(x, y, -0.6);
    b.m.material.uniforms.uColor.value.set(color);
    b.m.visible = true;
  }
  update(dt) {
    for (const b of this.list) {
      if (!b.m.visible) continue;
      b.t += dt / 1.1;
      if (b.t >= 1) { b.m.visible = false; continue; }
      const u = b.m.material.uniforms;
      u.uT.value = b.t;
      u.uA.value = Math.min(1, b.t * 9) * Math.pow(1 - b.t, 1.6) * 1.3;
      b.m.scale.setScalar(b.size * (0.45 + 0.75 * Math.sqrt(b.t)));
    }
  }
}

// streaks rushing past the sides while the wall closes in
function streaks(scene) {
  const n = 90;
  const box = new THREE.BoxGeometry(0.028, 0.028, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = box.index;
  g.setAttribute('position', box.attributes.position);
  const off = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    off.set([side * rand(8.6, 15), rand(0.5, 11), rand(0, 1), rand(0.6, 1.4)], i * 4);
  }
  g.setAttribute('off', new THREE.InstancedBufferAttribute(off, 4));
  g.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uRun: { value: 0 }, uA: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: `attribute vec4 off; uniform float uRun; varying float vA;
      void main(){
        float k = fract(off.z + uRun*off.w);
        vec3 p = position * vec3(1.0,1.0,2.0+off.w*4.0) + vec3(off.x, off.y, mix(-60.0, 10.0, k));
        vA = smoothstep(0.0,0.3,k)*(1.0-smoothstep(0.85,1.0,k)) * (position.z+0.5);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0);
      }`,
    fragmentShader: 'uniform vec3 uColor; uniform float uA; varying float vA; void main(){ gl_FragColor = vec4(uColor*1.6, vA*uA); }',
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}

export class FXKit {
  constructor(scene) {
    this.confetti = new Confetti(scene);
    this.streamers = new Streamers(scene);
    this.sparks = new Cloud(scene, SPARKS, true);
    this.dust = new Cloud(scene, DUST, false);
    this.bursts = new Bursts(scene);
    this.streaks = streaks(scene);
    this.c = new THREE.Color();
    this.later = Array.from({ length: 12 }, () => ({ t: -1, x: 0, y: 0, z: 0, c: 0 }));
  }

  setPointScale(px) { this.sparks.mat.uniforms.uScale.value = this.dust.mat.uniforms.uScale.value = px; }

  sparkle(x, y, z, n, color, speed = 4) {
    this.c.set(color);
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.283), s = rand(0.3, 1) * speed;
      this.sparks.add(x, y, z, Math.cos(a) * s, Math.sin(a) * s, rand(-1, 1), this.c, 2.6, 1, rand(0.18, 0.5), rand(0.4, 1), 3);
    }
  }

  puff(x, y, z, n, spread, color = '#f4ecff') {
    this.c.set(color);
    for (let i = 0; i < n; i++) {
      this.dust.add(x + rand(-spread, spread), y + rand(-spread, spread) * 0.6, z + rand(-0.6, 0.6),
        rand(-3, 3), rand(-0.5, 2.5), rand(-1, 3), this.c, 0.9, rand(0.18, 0.4), rand(0.9, 2), rand(0.6, 1.5), -0.6);
    }
  }

  cannons(floorY, stars, tx) {
    const n = 140 + stars * 150;
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < n / 2; i++) {
        const power = rand(8, 24);
        const ang = rand(0.95, 1.45);
        this.confetti.add(side * 8.2 + rand(-0.3, 0.3), floorY + 0.2, rand(-1.5, 0.8),
          -side * Math.cos(ang) * power + rand(-1, 1), Math.sin(ang) * power, rand(-3, 3), PARTY[(Math.random() * PARTY.length) | 0], rand(2.2, 3.8));
      }
      for (let i = 0; i < 4 + stars * 3; i++) {
        this.streamers.add(side * 8.3, floorY + 0.3, rand(-1, 1), -side * rand(2, 9), rand(12, 20), rand(-3, 3));
      }
      this.sparkle(side * 8.2, floorY + 0.4, 0, 30, '#ffd23f', 9);
    }
    // a shower from the hole itself, behind the player
    for (let i = 0; i < 60 + stars * 40; i++) {
      this.confetti.add(tx + rand(-1.5, 1.5), 5 + rand(-1, 2), -1.5,
        rand(-9, 9), rand(0, 12), rand(-5, 2), PARTY[(Math.random() * PARTY.length) | 0], rand(1.8, 3));
    }
    if (stars >= 3) for (let i = 0; i < 7; i++) {
      const f = this.later[i];
      f.t = 0.15 + i * 0.22; f.x = rand(3, 8) * (i % 2 ? 1 : -1); f.y = rand(6.5, 8.8); f.z = rand(-4, -1); f.c = i % 6;
    }
  }

  firework(x, y, z, color) {
    for (let i = 0; i < 90; i++) {
      const a = rand(0, 6.283), u = rand(-1, 1), s = Math.sqrt(1 - u * u), v = rand(5.5, 7);
      this.sparks.add(x, y, z, Math.cos(a) * s * v, u * v, Math.sin(a) * s * v, color, 3, 1, rand(0.2, 0.4), rand(0.8, 1.4), 4);
    }
  }

  update(dt, floorY, speed) {
    for (const f of this.later) {
      if (f.t < 0) continue;
      f.t -= dt;
      if (f.t < 0) this.firework(f.x, f.y, f.z, PARTY[f.c]);
    }
    this.confetti.update(dt, floorY);
    this.streamers.update(dt);
    this.sparks.update(dt);
    this.dust.update(dt);
    this.bursts.update(dt);
    const u = this.streaks.material.uniforms;
    u.uRun.value += dt * (0.25 + speed * 1.1);
    u.uA.value = speed * 0.45;
    this.streaks.visible = speed > 0.02;
  }
}
