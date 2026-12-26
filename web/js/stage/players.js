// Live player cutouts: frame texture + coverage map, soft edges, glowing rim,
// floor reflection, and a red tint on the parts that miss the hole.
import * as THREE from 'three';
import { clamp } from './common.js';

const VERT = `
uniform vec4 uBox; uniform float uFloor, uMirror;
varying vec2 vF; varying float vUp;
void main(){
  vec2 f = vec2(mix(uBox.x, uBox.z, position.x), mix(uBox.w, uBox.y, position.y));
  vec3 p = vec3((f.x-0.5)*16.0, (1.0-f.y)*9.0, 0.03);
  vUp = p.y - uFloor;
  if (uMirror > 0.5) p.y = 2.0*uFloor - p.y;
  vF = f;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = `
uniform sampler2D tFrame, tMask, tHole; uniform vec2 uTexel; uniform vec3 uCol[4];
uniform float uMirror, uHeatA, uHeatB, uSplit, uTime;
varying vec2 vF; varying float vUp;
vec4 m(vec2 o){ return texture2D(tMask, vF + o*uTexel); }
void main(){
  vec4 c = m(vec2(0.0))*2.0
    + m(vec2(1.3,0.0)) + m(vec2(-1.3,0.0)) + m(vec2(0.0,1.3)) + m(vec2(0.0,-1.3))
    + m(vec2(0.9,0.9)) + m(vec2(-0.9,0.9)) + m(vec2(0.9,-0.9)) + m(vec2(-0.9,-0.9));
  c /= 10.0;
  float cov = min(1.0, c.r+c.g+c.b+c.a);
  float a = smoothstep(0.38, 0.66, cov);
  vec4 near = vec4(0.0), far = vec4(0.0);
  if (a < 0.999) {
    for (int i = 0; i < 8; i++) {
      float an = float(i)*0.785398;
      vec2 d = vec2(cos(an), sin(an));
      near += m(d*3.4);
      far += m(d*8.0 + d.yx*1.5);
    }
    near /= 8.0; far /= 8.0;
  }
  float line = smoothstep(0.0, 0.22, min(1.0, near.r+near.g+near.b+near.a));
  float glow = min(1.0, far.r+far.g+far.b+far.a);
  float rim = (1.0-a) * clamp(line*0.95 + glow*0.55, 0.0, 1.0);
  if (a + rim < 0.004) discard;
  vec4 w = c + near + far*0.5;
  vec3 tint = (uCol[0]*w.r + uCol[1]*w.g + uCol[2]*w.b + uCol[3]*w.a) / max(0.0001, w.r+w.g+w.b+w.a);
  vec3 col = texture2D(tFrame, vec2(vF.x, 1.0-vF.y)).rgb;
  float heat = vF.x < uSplit ? uHeatA : uHeatB;
  if (heat > 0.001) {
    float out_ = 1.0 - smoothstep(0.3, 0.7, texture2D(tHole, vF).r);
    float k = out_ * heat * (0.86 + 0.1*sin(uTime*11.0));
    float stripe = step(0.5, fract((vF.x*16.0 - vF.y*9.0)*2.2 - uTime*1.6));
    vec3 hot = mix(vec3(0.72, 0.0, 0.0), vec3(1.0, 0.07, 0.03), stripe);
    col = mix(col, hot * (0.85 + 0.3*dot(col, vec3(0.3,0.6,0.1))), k);
  }
  float alpha = a + rim*(line*0.9 + 0.35*(1.0-line));
  vec3 pre = col*a + tint*(1.15 + 0.35*line)*rim*(line*0.9 + 0.35*(1.0-line));
  if (uMirror > 0.5) {
    float fade = 0.42 * clamp(1.0 - vUp/3.2, 0.0, 1.0) * step(-0.05, vUp);
    pre *= fade; alpha *= fade;
  }
  gl_FragColor = vec4(pre, alpha);
}`;

const MAX = 4;

export class Players {
  constructor(scene) {
    this.count = 0;
    this.info = [];                       // {x0,x1,y0,y1,color} in frame space
    this.mw = 0; this.mh = 0;
    this.holeData = new Uint8Array(320 * 180);
    this.holeTex = new THREE.DataTexture(this.holeData, 320, 180, THREE.RedFormat);
    this.holeTex.magFilter = this.holeTex.minFilter = THREE.LinearFilter;
    this.holeTex.needsUpdate = true;
    const shared = {
      tFrame: { value: null }, tMask: { value: null }, tHole: { value: this.holeTex },
      uTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) },
      uCol: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()] },
      uBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uFloor: { value: 0.72 },
      uHeatA: { value: 0 }, uHeatB: { value: 0 }, uSplit: { value: 2 }, uTime: { value: 0 },
    };
    this.u = shared;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0.5, 0.5, 0);
    const make = (mirror, order) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared, uMirror: { value: mirror } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        // alpha goes to 0 over the player: the bloom pass reads it as "keep clean"
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    };
    this.reflect = make(1, -6);
    this.mesh = make(0, 25);           // over sparks and dust: the player stays clear
    this.lut = new Uint32Array(256);
    this.chan = new Int8Array(256);
    this.frameTex = null;
    this.maskTex = null;
  }

  set(frame, labels, w, h, people) {
    const list = people && labels && frame ? people.slice(0, 8) : [];
    if (!list.length) {
      this.count = 0; this.info.length = 0;
      this.mesh.visible = this.reflect.visible = false;
      return;
    }
    if (!this.maskTex || this.mw !== w || this.mh !== h) {
      this.maskTex?.dispose();
      this.mw = w; this.mh = h;
      this.maskData = new Uint32Array(w * h);
      this.maskTex = new THREE.DataTexture(new Uint8Array(this.maskData.buffer), w, h, THREE.RGBAFormat);
      this.maskTex.magFilter = this.maskTex.minFilter = THREE.LinearFilter;
      this.u.tMask.value = this.maskTex;
      this.u.uTexel.value.set(1 / w, 1 / h);
    }
    if (!this.frameTex || this.frameTex.image !== frame || this.fw !== frame.width || this.fh !== frame.height) {
      this.frameTex?.dispose();
      this.frameTex = new THREE.CanvasTexture(frame);
      this.frameTex.colorSpace = THREE.SRGBColorSpace;
      this.frameTex.minFilter = THREE.LinearFilter;
      this.frameTex.generateMipmaps = false;
      this.fw = frame.width; this.fh = frame.height;
      this.u.tFrame.value = this.frameTex;
    }
    this.frameTex.needsUpdate = true;

    this.lut.fill(0); this.chan.fill(-1);
    for (let i = 0; i < list.length; i++) {
      const c = Math.min(i, MAX - 1), label = list[i].label & 255;
      if (!label) continue;
      this.lut[label] = (255 << (8 * c)) >>> 0;
      this.chan[label] = c;
      this.u.uCol.value[c].set(list[i].color || '#ffffff');
    }
    const n = Math.min(list.length, MAX);
    if (!this.box || this.box.length !== MAX) this.box = Array.from({ length: MAX }, () => [0, 0, 0, 0]);
    for (const b of this.box) { b[0] = w; b[1] = h; b[2] = -1; b[3] = -1; }
    const data = this.maskData, lut = this.lut, chan = this.chan;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const l = labels[i];
        data[i] = lut[l];
        if (l && chan[l] >= 0) {
          const b = this.box[chan[l]];
          if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x;
          if (y < b[1]) b[1] = y; if (y > b[3]) b[3] = y;
        }
      }
    }
    this.maskTex.needsUpdate = true;

    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    this.info.length = 0;
    for (let c = 0; c < n; c++) {
      const b = this.box[c];
      if (b[2] < 0) continue;
      const p = { x0: b[0] / w, y0: b[1] / h, x1: (b[2] + 1) / w, y1: (b[3] + 1) / h, color: this.u.uCol.value[c] };
      this.info.push(p);
      x0 = Math.min(x0, p.x0); y0 = Math.min(y0, p.y0); x1 = Math.max(x1, p.x1); y1 = Math.max(y1, p.y1);
    }
    this.count = this.info.length;
    const on = this.count > 0;
    this.mesh.visible = this.reflect.visible = on;
    if (on) this.u.uBox.value.set(clamp(x0 - 0.025), clamp(y0 - 0.04), clamp(x1 + 0.025), clamp(y1 + 0.04));
  }

  // true when a frame-space point is on a player
  hit(x, y) {
    if (!this.count || x < 0 || y < 0 || x >= 1 || y >= 1) return false;
    return this.maskData[((y * this.mh) | 0) * this.mw + ((x * this.mw) | 0)] !== 0;
  }

  setHoles(mask, split) {
    this.holeData.set(mask);
    this.holeTex.needsUpdate = true;
    this.u.uSplit.value = split;
  }
}
