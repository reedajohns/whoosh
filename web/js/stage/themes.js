// The worlds: sky, floor, spotlights and scenery. Newer worlds live in their own files under worlds/.
import * as THREE from 'three';
import { seeded, canvasTexture, roundedBox, lerp } from './common.js';
import hawaii from './worlds/hawaii.js';
import hunters from './worlds/hunters.js';

const EXTRA = [hawaii, hunters];   // each brings its own sky and ground shader code, wall paint and scenery

export const THEMES = [
  { id: 'neon', name: 'Game Show', emoji: '🎤', colors: { bg: '#14062e', a: '#ff2fa0', b: '#29e0ff', c: '#ffd23f' },
    horizon: '#5b1a78', zenith: '#0b0322', floor: '#1a0b3d', fog: '#35125c', beam: ['#ff2fa0', '#29e0ff'], beamGain: 0.34, hemi: ['#ffffff', '#6a3a9a'] },
  { id: 'winter', name: 'Snowy Night', emoji: '❄️', colors: { bg: '#07162f', a: '#6fd6ff', b: '#9dffc4', c: '#ffd98a' },
    horizon: '#245a86', zenith: '#040c22', floor: '#9cc4ea', fog: '#1d4670', beam: ['#8fd8ff', '#b4ffe0'], beamGain: 0.16, hemi: ['#dceeff', '#4a6a9a'] },
  { id: 'candy', name: 'Candy Land', emoji: '🍭', colors: { bg: '#ff9fcf', a: '#ff4f9a', b: '#45d6c8', c: '#ffd447' },
    horizon: '#ffd3c4', zenith: '#6fb8f2', floor: '#f27fb8', fog: '#f7bcd2', beam: ['#ffffff', '#ffe27a'], beamGain: 0.05, hemi: ['#ffffff', '#d97aa8'] },
  { id: 'space', name: 'Outer Space', emoji: '🚀', colors: { bg: '#050519', a: '#8b6bff', b: '#3ee6ff', c: '#ffb347' },
    horizon: '#24186a', zenith: '#02020c', floor: '#0c0c2e', fog: '#120e3c', beam: ['#8b6bff', '#3ee6ff'], beamGain: 0.24, hemi: ['#e6e0ff', '#3b2c86'] },
  ...EXTRA,
];
const extraCode = key => EXTRA.map((w, i) => ` else if (uTheme == ${4 + i}) {\n${w[key]}\n  }`).join('');

const NOISE = `
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
`;

const SKY = `
uniform int uTheme; uniform float uTime; uniform vec3 uHorizon, uZenith, uA, uB, uC;
varying vec3 vDir;
${NOISE}
float stars(vec2 p, float density, float t){
  vec2 g = floor(p), f = fract(p)-0.5;
  float h = h21(g);
  if (h < 1.0-density) return 0.0;
  vec2 o = (vec2(h21(g+3.1), h21(g+7.7))-0.5)*0.6;
  return smoothstep(0.16, 0.0, length(f-o)) * (0.55+0.45*sin(t*2.5+h*40.0));
}
${EXTRA.map(w => w.skyLib || '').join('\n')}
void main(){
  vec3 d = normalize(vDir);
  float az = atan(d.x, -d.z), el = d.y;
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.3, el));
  vec2 sp = vec2(az, el);
  if (uTheme == 0) {
    vec2 q = sp - vec2(0.0, 0.035);
    float r = length(q), a = atan(q.y, q.x);
    float rays = smoothstep(0.0, 0.25, sin(a*22.0 + uTime*0.35));
    col = mix(col, uA*0.45, rays * smoothstep(0.75, 0.1, r)*0.55);
    float sun = smoothstep(0.175, 0.170, r);
    float cut = el < 0.1 ? step(0.45, fract(el*55.0 - uTime*0.6)) : 1.0;
    col = mix(col, mix(uA, uC, smoothstep(-0.02, 0.19, el)), sun*cut);
    col += uA * exp(-r*7.0)*0.35;
    col += vec3(stars(sp*90.0, 0.05, uTime)) * smoothstep(0.08, 0.2, el);
    float sk = step(0.02, h21(vec2(floor(az*38.0), 1.0))) * (0.012 + 0.05*h21(vec2(floor(az*38.0), 4.0)) * smoothstep(0.12,0.45,abs(az)));
    if (el < sk) {
      col = vec3(0.012,0.004,0.035);
      vec2 w = vec2(az*38.0*3.0, el*260.0);
      col += uB*0.7*step(0.82, h21(floor(w))) * step(0.3, fract(w.x)) * step(0.35, fract(w.y));
    }
  } else if (uTheme == 1) {
    col += vec3(stars(sp*110.0, 0.09, uTime)) * smoothstep(0.03, 0.12, el);
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float base = 0.10 + fi*0.045 + 0.045*sin(az*(3.0+fi) + uTime*(0.12+fi*0.05)) + 0.03*vn(vec2(az*6.0+uTime*0.1, fi*7.0));
      float up = el - base;
      float band = up > 0.0 ? exp(-up*17.0) : exp(up*90.0);
      float curtain = 0.45 + 0.55*vn(vec2(az*38.0 + fi*11.0 + uTime*0.35, uTime*0.15));
      col += mix(vec3(0.05,0.85,0.45), vec3(0.3,0.35,0.95), clamp(up*9.0 + fi*0.2, 0.0, 1.0)) * band*curtain*(0.5-fi*0.1);
    }
    vec2 m = sp - vec2(-0.34, 0.19);
    float moon = smoothstep(0.034, 0.031, length(m));
    col = mix(col, vec3(0.6,0.65,0.76)*(0.85+0.3*vn(m*180.0)), moon);
    col += vec3(0.5,0.65,0.9)*exp(-length(m)*24.0)*0.18;
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      float ridge = 0.022 + (1.0-fi)*0.022 + 0.055*vn(vec2(az*(7.0+fi*5.0) + fi*9.0, 0.0)) * (0.35+smoothstep(0.05,0.5,abs(az))) - fi*0.012;
      if (el < ridge) {
        col = mix(vec3(0.07,0.17,0.33), vec3(0.025,0.07,0.17), fi);
        float snow = smoothstep(0.016, 0.002, ridge - el - 0.004*vn(sp*160.0));
        col = mix(col, vec3(0.45,0.62,0.85)*(1.0-fi*0.45), snow);
      }
    }
  } else if (uTheme == 2) {
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      vec2 p = vec2(az*7.0 + uTime*(0.05+fi*0.03) + fi*13.0, el*19.0 - fi*3.0);
      float c = vn(p)*0.65 + vn(p*2.6)*0.35;
      col = mix(col, mix(vec3(1.0,0.93,0.96), vec3(1.0,0.62,0.82), fi), smoothstep(0.55,0.75,c)*smoothstep(0.03,0.1,el));
    }
    vec2 q = sp - vec2(0.0, -0.03);
    float r = length(q*vec2(1.0,1.1));
    float band = (r - 0.17)/0.011;
    if (band > 0.0 && band < 5.0 && el > 0.0) {
      vec3 bow = band<1.0 ? vec3(0.45,0.2,0.9) : band<2.0 ? vec3(0.1,0.65,0.85) : band<3.0 ? vec3(0.25,0.8,0.3) : band<4.0 ? vec3(1.0,0.72,0.05) : vec3(0.95,0.12,0.3);
      col = mix(col, bow, 0.6);
    }
    float hill = 0.02 + 0.03*abs(sin(az*7.0+1.0)) + 0.015*abs(sin(az*17.0));
    if (el < hill) col = mix(vec3(0.25,0.66,0.55), vec3(0.95,0.5,0.7), step(0.022, el + 0.01*sin(az*30.0)));
  } else if (uTheme == 3) {
    float n = vn(sp*6.0 + vec2(uTime*0.012,0.0))*0.55 + vn(sp*14.0)*0.3 + vn(sp*31.0)*0.15;
    col += uA * pow(n, 3.0) * 0.85 + vec3(0.9,0.2,0.55)*pow(vn(sp*4.5+7.0),4.0)*0.35;
    col += vec3(stars(sp*75.0, 0.1, uTime)) + vec3(0.7,0.85,1.0)*stars(sp*170.0+3.0, 0.14, uTime*0.7)*0.7;
    float ss = fract(uTime*0.11);
    vec2 m = sp - vec2(0.55 - ss*1.6, 0.24 - ss*0.25);
    float tail = dot(m, normalize(vec2(1.0,0.156)));
    float across = abs(dot(m, normalize(vec2(-0.156,1.0))));
    if (tail > 0.0) col += vec3(0.8,0.95,1.0) * smoothstep(0.0022,0.0,across) * exp(-tail*16.0) * step(ss,0.6);
  }${extraCode('sky')}
  if (el < 0.0) col = mix(uHorizon, uZenith, clamp(-el*4.0, 0.0, 0.7));
  gl_FragColor = vec4(col, 1.0);
}`;

const FLOOR_V = `
varying vec3 vP;
void main(){ vec4 w = modelMatrix*vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;

const FLOOR = `
uniform int uTheme; uniform float uTime, uWallZ, uWall;
uniform vec3 uFloor, uFog, uA, uB, uC;
uniform vec4 uShadow[4]; uniform vec3 uShadowCol[4];
uniform vec3 uPool[2];
varying vec3 vP;
${NOISE}
float gridLine(float x, float w){ float f = abs(fract(x-0.5)-0.5); float a = fwidth(x); return 1.0 - smoothstep(w - a, w + a, f); }
${EXTRA.map(w => w.groundLib || '').join('\n')}
void main(){
  float x = vP.x, z = vP.z;
  vec3 col = uFloor;
  float alpha = 0.86;
  float road = smoothstep(9.4, 9.2, abs(x));       // the runway the wall rides on
  if (uTheme == 0) {
    float g = max(gridLine(x/2.3, 0.016), gridLine((z - uTime*1.6)/2.3, 0.016));
    col = mix(col, uA*1.25, g*0.8);
    float check = mod(floor(x/2.3) + floor((z-uTime*1.6)/2.3), 2.0);
    col += check*0.012;
  } else if (uTheme == 1) {
    float n = vn(vec2(x, z)*0.45)*0.6 + vn(vec2(x,z)*1.7)*0.4;
    col = mix(uFloor*0.55, uFloor, n);
    col = mix(col, vec3(0.22,0.46,0.75), road*0.45);
    vec2 cell = floor(vec2(x,z)*5.0);
    float tw = step(0.985, h21(cell)) * pow(0.5+0.5*sin(uTime*3.0 + h21(cell+2.0)*30.0), 6.0);
    col += tw*1.6 * smoothstep(0.4, 0.1, length(fract(vec2(x,z)*5.0)-0.5));
    alpha = mix(0.95, 0.74, road);
  } else if (uTheme == 2) {
    float check = mod(floor(x/2.2) + floor((z - uTime*1.2)/2.2), 2.0);
    col = mix(vec3(0.86,0.2,0.46), vec3(1.0,0.72,0.82), check);
    if (road < 0.5) {
      col = mix(vec3(0.12,0.56,0.46), vec3(0.22,0.66,0.52), step(0.5, fract((z - uTime*1.2)/4.4)));
      // sprinkles scattered over the mint frosting
      vec2 s = vec2(x, z - uTime*1.2)*1.5, sid = floor(s), f = fract(s) - 0.5;
      float an = h21(sid)*6.28;
      f = mat2(cos(an), -sin(an), sin(an), cos(an)) * f;
      float bit = step(abs(f.x), 0.22) * step(abs(f.y), 0.065) * step(0.45, h21(sid+5.0)) * smoothstep(45.0, 20.0, -z);
      col = mix(col, h21(sid+9.0) < 0.5 ? vec3(1.0,0.75,0.1) : vec3(1.0,0.9,0.95), bit);
    }
    col *= 0.9 + 0.1*vn(vec2(x,z)*3.0);
    alpha = 0.88;
  } else if (uTheme == 3) {
    vec2 p = vec2(x, z - uTime*1.4)/1.5;
    vec2 r = vec2(1.0, 1.7320508), h = r*0.5;
    vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
    vec2 gv = dot(a,a) < dot(b,b) ? a : b;
    vec2 q = abs(gv);
    float hexd = 0.5 - max(q.x, dot(q, vec2(0.5, 0.8660254)));
    col = mix(col, uA*1.1, (1.0 - smoothstep(0.02, 0.02+fwidth(hexd)*1.5, hexd))*0.62*smoothstep(48.0, 6.0, -z));
    vec2 id = floor((p-gv)*vec2(2.0, 1.1547005) + 0.5);       // one id per hexagon
    float pulse = step(0.93, h21(id)) * (0.5+0.5*sin(uTime*2.0 + (p.x-gv.x)*4.0));
    col += uB*pulse*0.14;
    alpha = 0.82;
  }${extraCode('ground')}
  // bright runway edges, running lights
  float edge = smoothstep(0.16, 0.05, abs(abs(x)-9.35));
  float dash = step(0.45, fract((z - uTime*5.0)*0.28));
  col = mix(col, (x < 0.0 ? uB : uC)*(0.7 + dash*1.5), edge);
  // where the wall is, so its arrival can be judged
  if (uWall > 0.0) {
    float dz = z - uWallZ;
    float lineGlow = exp(-dz*dz*3.0) + 0.25*exp(-abs(dz)*0.35)*step(0.0, dz);
    col += uC * lineGlow * uWall * road * 0.9;
    col *= 1.0 - 0.45*uWall*road*smoothstep(0.0, -0.2, dz)*smoothstep(-2.5, -0.2, dz);
  }
  // spotlight pools
  for (int i = 0; i < 2; i++) {
    vec2 d = (vec2(x,z) - uPool[i].xy) / vec2(3.6, 4.6);
    col += (i == 0 ? uA : uB) * exp(-dot(d,d)*1.6) * uPool[i].z;
  }
  // soft shadow and coloured ring under each player
  for (int i = 0; i < 4; i++) {
    if (uShadow[i].w <= 0.0) continue;
    vec2 d = vec2((x - uShadow[i].x)/uShadow[i].y, z/(0.85 + uShadow[i].y*0.25));
    float r = length(d);
    col *= 1.0 - 0.62*smoothstep(1.15, 0.2, r)*uShadow[i].w;
    float ring = smoothstep(0.09, 0.0, abs(r - 1.32)) + 0.3*smoothstep(0.5, 0.0, abs(r-1.32));
    col = mix(col, uShadowCol[i]*1.7, clamp(ring,0.0,1.0)*uShadow[i].w);
  }
  float far = smoothstep(18.0, 92.0, -z);
  col = mix(col, uFog, far);
  alpha = mix(alpha, 1.0, far);
  alpha = max(alpha, edge);
  alpha *= 1.0 - smoothstep(88.0, 100.0, -z);
  gl_FragColor = vec4(col, alpha);
}`;

const BEAM_V = `
varying float vH; varying vec3 vN, vV;
void main(){
  vH = uv.y;
  vec4 mv = modelViewMatrix*vec4(position,1.0);
  vN = normalize(normalMatrix*normal); vV = -mv.xyz;
  gl_Position = projectionMatrix*mv;
}`;
const BEAM_F = `
uniform vec3 uColor; uniform float uGain;
varying float vH; varying vec3 vN, vV;
void main(){
  float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
  float k = f * (0.12 + 0.88*pow(max(vH, 0.0), 1.7)) * smoothstep(0.0, 0.18, vH) * uGain;
  gl_FragColor = vec4(uColor*k, 1.0);
}`;

export class World {
  constructor(scene) {
    this.scene = scene;
    const C = () => ({ value: new THREE.Color() });
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*viewMatrix*vec4(position + cameraPosition,1.0); }',
      fragmentShader: SKY, side: THREE.BackSide, depthWrite: false,
      uniforms: { uTheme: { value: 0 }, uTime: { value: 0 }, uHorizon: C(), uZenith: C(), uA: C(), uB: C(), uC: C() },
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 100;                      // drawn after solid things, to skip hidden pixels
    scene.add(this.sky);

    this.floorMat = new THREE.ShaderMaterial({
      vertexShader: FLOOR_V, fragmentShader: FLOOR, transparent: true, depthWrite: false,
      uniforms: {
        uTheme: { value: 0 }, uTime: { value: 0 }, uWallZ: { value: -70 }, uWall: { value: 0 },
        uFloor: C(), uFog: C(), uA: C(), uB: C(), uC: C(),
        uShadow: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 1, 0, 0)) },
        uShadowCol: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
        uPool: { value: [new THREE.Vector3(), new THREE.Vector3()] },
      },
    });
    const floor = new THREE.PlaneGeometry(130, 115);
    floor.rotateX(-Math.PI / 2);
    floor.translate(0, 0, -42);
    this.floor = new THREE.Mesh(floor, this.floorMat);
    this.floor.renderOrder = -5;
    this.floor.position.y = 0.72;
    scene.add(this.floor);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444466, 1.7);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.5);
    this.sun.position.set(-5, 14, 12);
    scene.add(this.hemi, this.sun);
    scene.fog = new THREE.Fog(0x000000, 40, 170);

    // volumetric-looking spotlights
    const cone = new THREE.CylinderGeometry(0.22, 2.7, 24, 28, 1, true);
    cone.translate(0, -12, 0);
    this.beams = [[-13.5, -14, 0], [13.5, -14, 1], [-19, -34, 1], [19, -34, 0]].map(([x, z, c], i) => {
      const m = new THREE.Mesh(cone, new THREE.ShaderMaterial({
        vertexShader: BEAM_V, fragmentShader: BEAM_F, transparent: true, depthWrite: false,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uColor: C(), uGain: { value: 0.3 } },
      }));
      m.position.set(x, 17.5, z);
      m.renderOrder = -2;
      m.userData = { x, z, c, i };
      scene.add(m);
      return m;
    });
    this.props = {};
    this.active = null;
    this.tmp = new THREE.Color();
  }

  setTheme(t) {
    this.theme = t;
    const idx = THEMES.indexOf(t);
    const su = this.skyMat.uniforms, fu = this.floorMat.uniforms;
    su.uTheme.value = fu.uTheme.value = idx;
    su.uHorizon.value.set(t.horizon); su.uZenith.value.set(t.zenith);
    fu.uFloor.value.set(t.floor); fu.uFog.value.set(t.fog);
    for (const u of [su, fu]) { u.uA.value.set(t.colors.a); u.uB.value.set(t.colors.b); u.uC.value.set(t.colors.c); }
    this.scene.fog.color.set(t.fog);
    this.hemi.color.set(t.hemi[0]); this.hemi.groundColor.set(t.hemi[1]);
    for (const b of this.beams) {
      b.material.uniforms.uColor.value.set(t.beam[b.userData.c]);
      b.material.uniforms.uGain.value = t.beamGain;
    }
    if (this.active) this.active.group.visible = false;
    this.props[t.id] ||= this.make(t.id);
    this.active = this.props[t.id];
    this.active.group.visible = true;
  }

  make(id) {
    const group = new THREE.Group();
    this.scene.add(group);
    const made = (BUILD[id] || EXTRA.find(w => w.id === id).build)(group, seeded(1234 + id.length), KIT);
    return { group, ...(typeof made === 'function' ? { tick: made } : made) };
  }

  /** Tell the scenery how a wall ended: 'pass' with 1 to 3 stars, or 'smash'. */
  react(kind, stars = 0) { this.active.react?.(kind, stars); }

  update(dt, time, floorY) {
    this.skyMat.uniforms.uTime.value = time;
    this.floorMat.uniforms.uTime.value = time;
    this.floor.position.y = floorY;
    const pools = this.floorMat.uniforms.uPool.value;
    for (const b of this.beams) {
      const { x, z, i } = b.userData, s = Math.sign(x);
      const sweep = Math.sin(time * (0.5 + i * 0.07) + i * 2);
      b.rotation.z = -s * (0.28 + sweep * 0.2);
      b.rotation.x = 0.1 + Math.sin(time * 0.37 + i) * 0.16;
      if (i < 2) {
        pools[i].set(x - s * Math.tan(0.28 + sweep * 0.2) * 16.5, z + 2 - Math.sin(time * 0.37 + i) * 2, this.theme.beamGain * 0.75);
      }
    }
    this.active.tick(time, dt, floorY);
  }
}

// ---- scenery ----------------------------------------------------------

const lambert = (opts = {}) => new THREE.MeshLambertMaterial(opts);
const glow = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });

function instances(group, geo, mat, n) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.frustumCulled = false;
  group.add(m);
  return m;
}
const O = new THREE.Object3D(), COL = new THREE.Color();
function place(mesh, i, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
  O.position.set(x, y, z); O.scale.set(sx, sy, sz); O.rotation.set(rx, ry, rz);
  O.updateMatrix();
  mesh.setMatrixAt(i, O.matrix);
}
const KIT = { THREE, instances, place, glow, lambert, COL, seeded, canvasTexture, roundedBox, lerp };

const BUILD = {
  neon(group, r) {
    // arches of chasing bulbs down the runway
    const zs = [-6, -18, -30, -44, -60];
    const per = 30;
    const bulbs = instances(group, new THREE.SphereGeometry(0.2, 10, 8), glow('#ffffff'), zs.length * per);
    const tube = new THREE.TorusGeometry(12.4, 0.13, 8, 64, Math.PI);
    zs.forEach((z, a) => {
      const m = new THREE.Mesh(tube, glow(a % 2 ? '#29e0ff' : '#ff2fa0', 1.5));
      m.position.set(0, 0.6, z);
      group.add(m);
      for (let i = 0; i < per; i++) {
        const an = Math.PI * (i + 0.5) / per;
        place(bulbs, a * per + i, Math.cos(an) * 11.8, 0.6 + Math.sin(an) * 11.8, z);
        bulbs.setColorAt(a * per + i, COL.setRGB(1, 1, 1));
      }
    });
    // light towers
    const tower = instances(group, roundedBox(0.2, 3), lambert({ color: '#3a1b7a', emissive: '#1a0640' }), 12);
    const strip = instances(group, new THREE.BoxGeometry(1, 1, 1), glow('#ffffff'), 12);
    for (let i = 0; i < 12; i++) {
      const s = i % 2 ? 1 : -1, k = i >> 1;
      const x = s * (11.2 + k * 1.9), z = -3 - k * 10, h = 5 + r() * 6;
      place(tower, i, x, h / 2, z, 1.3, h, 1.3);
      place(strip, i, x - s * 0.68, h / 2, z + 0.3, 0.1, h * 0.86, 0.1);
      strip.setColorAt(i, COL.set(i % 3 === 0 ? '#ffd23f' : i % 3 === 1 ? '#29e0ff' : '#ff2fa0').multiplyScalar(2));
    }
    // audience with glow sticks
    const heads = 90;
    const body = instances(group, new THREE.CapsuleGeometry(0.38, 0.6, 4, 10), lambert({ color: '#2a0f55', emissive: '#12042c' }), heads);
    const stick = instances(group, new THREE.CapsuleGeometry(0.06, 0.5, 2, 6), glow('#ffffff'), heads);
    const fans = [];
    for (let i = 0; i < heads; i++) {
      const s = i % 2 ? 1 : -1, row = (i >> 1) % 3, k = (i >> 1) / 3 | 0;
      fans.push({ x: s * (10.6 + row * 1.35 + r() * 0.5), z: 3 - k * 2.3 - r(), y: row * 0.55, p: r() * 7, s });
      stick.setColorAt(i, COL.set(['#ff2fa0', '#29e0ff', '#ffd23f', '#56f07a'][i % 4]).multiplyScalar(2.2));
    }
    const a = new THREE.Color('#ffd23f'), b = new THREE.Color('#29e0ff');
    return (time, dt, fy) => {
      const phase = (time * 10) | 0;
      for (let i = 0; i < zs.length * per; i++) {
        const k = (i + phase) % 5;
        bulbs.setColorAt(i, COL.copy((i / per | 0) % 2 ? b : a).multiplyScalar(k < 2 ? 2.8 : 0.45));
      }
      bulbs.instanceColor.needsUpdate = true;
      for (let i = 0; i < heads; i++) {
        const f = fans[i];
        const hop = Math.max(0, Math.sin(time * 4.2 + f.p)) * 0.22;
        place(body, i, f.x, fy + 0.5 + f.y + hop, f.z);
        const wave = Math.sin(time * 4.2 + f.p) * 0.6;
        place(stick, i, f.x - f.s * 0.35 + wave * 0.3, fy + 1.5 + f.y + hop, f.z + 0.2, 1, 1, 1, 0, 0, -wave);
      }
      body.instanceMatrix.needsUpdate = stick.instanceMatrix.needsUpdate = true;
    };
  },

  winter(group, r) {
    const cone = (rad, h, y, color) => {
      const g = new THREE.ConeGeometry(rad, h, 9).toNonIndexed();
      g.translate(0, y, 0);
      return [g, color];
    };
    const merge = parts => {
      const pos = [], nrm = [], col = [];
      for (const [g, c] of parts) {
        const cc = new THREE.Color(c);
        pos.push(...g.attributes.position.array); nrm.push(...g.attributes.normal.array);
        for (let i = 0; i < g.attributes.position.count; i++) col.push(cc.r, cc.g, cc.b);
        g.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return g;
    };
    const tree = merge([
      cone(1.5, 1.7, 1.3, '#1d6a63'), cone(0.95, 0.75, 1.82, '#dff2ff'),
      cone(1.15, 1.5, 2.3, '#238074'), cone(0.72, 0.65, 2.75, '#eaf7ff'),
      cone(0.82, 1.35, 3.25, '#2a9284'), cone(0.48, 0.7, 3.6, '#ffffff'),
    ]);
    const n = 56;
    const trees = instances(group, tree, lambert({ vertexColors: true, emissive: '#0a1a30' }), n);
    const spots = [];
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1, k = i >> 1;
      const z = 2 - k * 2.6 - r() * 2;
      spots.push([s * (10.4 + r() * (2 + k * 0.45)), z, 0.7 + r() * 0.9]);
    }
    const mound = instances(group, new THREE.SphereGeometry(1, 16, 10), lambert({ color: '#cfe6ff', emissive: '#1c3660' }), 30);
    const mounds = Array.from({ length: 30 }, (_, i) => [(i % 2 ? 1 : -1) * (11 + r() * 7), 3 - (i >> 1) * 4.5 - r() * 3, 1.2 + r() * 1.8]);

    // strings of warm lights slung over the runway
    const strings = [[-9, 11.2, 2.2], [-22, 11.8, 2.8], [-38, 12.5, 3.2]];
    const per = 30;
    const bulbs = instances(group, new THREE.SphereGeometry(0.2, 10, 8), glow('#ffffff'), strings.length * per);
    const wire = [];
    strings.forEach(([z, y, sag], s) => {
      let px = null, py = null;
      for (let i = 0; i <= per; i++) {
        const u = i / per, x = lerp(-15, 15, u);
        const yy = y - Math.sin(u * Math.PI) * sag * 0.55 - Math.abs(Math.sin(u * Math.PI * 3)) * sag * 0.3;
        if (px !== null) wire.push(px, py, z, x, yy, z);
        px = x; py = yy;
        if (i < per) place(bulbs, s * per + i, x, yy - 0.22, z, 1, 1.35, 1);
        if (i < per) bulbs.setColorAt(s * per + i, COL.setRGB(1, 1, 1));
      }
    });
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#0b1730' })));

    // falling snow, moved entirely on the GPU
    const N = 1100, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos.set([(r() - 0.5) * 46, r() * 18, -r() * 46 + 8], i * 3);
      seed[i] = r();
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const snowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 } },
      vertexShader: `attribute float seed; uniform float uTime; varying float vA;
        void main(){
          vec3 p = position;
          p.y = mod(p.y - uTime*(0.7+seed*1.1), 18.0);
          p.x += sin(uTime*(0.5+seed) + seed*40.0)*0.7;
          vec4 mv = modelViewMatrix*vec4(p,1.0);
          gl_Position = projectionMatrix*mv;
          gl_PointSize = min(14.0, (60.0 + seed*90.0) / -mv.z);
          vA = 0.45 + 0.4*seed;
        }`,
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.1,d)*vA; if (a<0.02) discard; gl_FragColor = vec4(0.95,0.98,1.0,a); }',
    });
    const snow = new THREE.Points(sg, snowMat);
    snow.frustumCulled = false;
    snow.renderOrder = -1;
    group.add(snow);

    const warm = ['#ffcf6b', '#ff6b6b', '#6bd6ff', '#8dff9e'].map(c => new THREE.Color(c));
    let floorAt = -99;
    return (time, dt, fy) => {
      snowMat.uniforms.uTime.value = time;
      for (let i = 0; i < strings.length * per; i++) {
        const k = 1.5 + 1.1 * Math.sin(time * 2.4 + i * 1.9);
        bulbs.setColorAt(i, COL.copy(warm[i % 4]).multiplyScalar(k));
      }
      bulbs.instanceColor.needsUpdate = true;
      if (Math.abs(fy - floorAt) > 0.01) {
        floorAt = fy;
        spots.forEach(([x, z, s], i) => place(trees, i, x, fy - 0.3, z, s * 1.25));
        mounds.forEach(([x, z, s], i) => place(mound, i, x, fy - 0.2, z, s, s * 0.42, s));
        trees.instanceMatrix.needsUpdate = mound.instanceMatrix.needsUpdate = true;
      }
    };
  },

  candy(group, r) {
    const swirl = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
      g.translate(128, 128); g.lineCap = 'round';
      for (let arm = 0; arm < 3; arm++) {
        g.strokeStyle = arm === 0 ? '#c9c9c9' : '#ffffff';
        g.lineWidth = 30;
        g.beginPath();
        for (let t = 0; t < 1; t += 0.01) {
          const a = t * 11 + arm * Math.PI * 2 / 3, rr = t * 132;
          g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.stroke();
      }
      g.strokeStyle = '#8c8c8c'; g.lineWidth = 22; g.beginPath();
      for (let t = 0; t < 1; t += 0.01) g.lineTo(Math.cos(t * 11 + 1) * t * 132, Math.sin(t * 11 + 1) * t * 132);
      g.stroke();
    });
    const n = 14;
    const disc = new THREE.CylinderGeometry(1, 1, 0.34, 36);
    disc.rotateX(Math.PI / 2);
    const face = lambert({ map: swirl, emissive: '#555555', emissiveMap: swirl });
    const pops = instances(group, disc, [lambert({ color: '#ffffff', emissive: '#555555' }), face, face], n);
    const sticks = instances(group, new THREE.CylinderGeometry(0.13, 0.13, 1, 8), lambert({ color: '#fff6e8', emissive: '#554a40' }), n);
    const colors = ['#ff3d8b', '#22c9b9', '#ffb300', '#8a5cff', '#ff6a3d'];
    const spots = [];
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1, k = i >> 1;
      spots.push({ x: s * (10.9 + r() * 2.5 + k * 0.5), z: -2 - k * 7 - r() * 3, h: 4.5 + r() * 4.5, s: 1.1 + r() * 0.8, p: r() * 7, side: s });
      pops.setColorAt(i, COL.set(colors[i % colors.length]));
    }
    // candy canes
    const stripe = canvasTexture(64, 64, (g) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#e8203c';
      for (let x = -64; x < 128; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 16, 0); g.lineTo(x + 80, 64); g.lineTo(x + 64, 64); g.fill(); }
    }, true);
    stripe.repeat.set(9, 1);
    const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2.5, 0), new THREE.Vector3(0, 4.6, 0), new THREE.Vector3(0.5, 5.6, 0), new THREE.Vector3(1.5, 5.8, 0), new THREE.Vector3(2.2, 5.2, 0), new THREE.Vector3(2.3, 4.4, 0)];
    const caneGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.34, 10);
    const canes = instances(group, caneGeo, lambert({ map: stripe, emissive: '#444444', emissiveMap: stripe }), 10);
    const caneSpots = Array.from({ length: 10 }, (_, i) => ({ s: i % 2 ? 1 : -1, z: -6 - (i >> 1) * 11, x: 10.3 + r() }));
    // gumdrops
    const gum = instances(group, new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), lambert({ emissive: '#2a1020' }), 36);
    const gums = [];
    for (let i = 0; i < 36; i++) {
      gums.push([(i % 2 ? 1 : -1) * (10.3 + r() * 6), 3 - (i >> 1) * 3 - r() * 2, 0.45 + r() * 0.8]);
      gum.setColorAt(i, COL.set(colors[(i * 3) % colors.length]));
    }
    // cotton candy clouds
    const puffs = instances(group, new THREE.IcosahedronGeometry(1, 2), lambert({ emissive: '#6a4a5a' }), 40);
    let k = 0;
    for (const [cx, cy, cz] of [[-17, 11, -30], [16, 12.5, -38], [-10, 15, -55], [22, 9, -26], [-24, 8, -44]]) {
      for (let i = 0; i < 8; i++, k++) {
        place(puffs, k, cx + (i - 3.5) * 1.3, cy + r() * 1.3 - (Math.abs(i - 3.5) * 0.2), cz + r() * 2, 1.1 + r() * 1.1 - Math.abs(i - 3.5) * 0.12);
        puffs.setColorAt(k, COL.set(cx > 0 ? '#ffd0e6' : '#ffffff'));
      }
    }
    let floorAt = -99;
    return (time, dt, fy) => {
      for (let i = 0; i < n; i++) {
        const p = spots[i];
        const sway = Math.sin(time * 1.1 + p.p) * 0.05;
        const top = fy + p.h;
        place(pops, i, p.x + sway * p.h, top, p.z, p.s * 1.25, p.s * 1.25, p.s, 0, -p.side * 0.35, time * 0.5 * p.side);
        place(sticks, i, p.x + sway * p.h * 0.5, fy + p.h / 2, p.z - 0.2, 1, p.h, 1, 0, 0, -sway);
      }
      pops.instanceMatrix.needsUpdate = sticks.instanceMatrix.needsUpdate = true;
      if (Math.abs(fy - floorAt) > 0.01) {
        floorAt = fy;
        caneSpots.forEach((c, i) => place(canes, i, c.s * c.x, fy, c.z, 1.15, 1.15, 1.15, 0, c.s > 0 ? Math.PI : 0));
        gums.forEach(([x, z, s], i) => place(gum, i, x, fy, z, s, s * 1.15, s));
        canes.instanceMatrix.needsUpdate = gum.instanceMatrix.needsUpdate = true;
      }
    };
  },

  space(group, r) {
    const bands = (cols, seed) => canvasTexture(256, 128, (g) => {
      const q = seeded(seed);
      g.fillStyle = cols[0]; g.fillRect(0, 0, 256, 128);
      for (let y = 0; y < 128; y += 5 + q() * 14) {
        g.fillStyle = cols[(q() * cols.length) | 0];
        g.beginPath(); g.moveTo(0, y);
        for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + y) * 3);
        g.lineTo(256, y + 10); g.lineTo(0, y + 10); g.fill();
      }
      for (let i = 0; i < 26; i++) {
        g.fillStyle = 'rgba(0,0,0,0.14)';
        g.beginPath(); g.ellipse(q() * 256, q() * 128, 3 + q() * 11, 2 + q() * 7, 0, 0, 7); g.fill();
      }
    });
    const planet = (x, y, z, rad, cols, seed, ring) => {
      const tex = bands(cols, seed);
      const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 40, 24), lambert({ map: tex, emissive: '#2a2a2a', emissiveMap: tex, fog: false }));
      m.position.set(x, y, z);
      m.rotation.z = 0.3;
      group.add(m);
      if (ring) {
        const rg = new THREE.Mesh(new THREE.RingGeometry(rad * 1.35, rad * 2, 64), new THREE.MeshBasicMaterial({ color: ring, transparent: true, opacity: 0.75, side: THREE.DoubleSide, fog: false }));
        rg.rotation.x = -1.25; rg.rotation.y = 0.25;
        m.add(rg);
      }
      return m;
    };
    const planets = [
      planet(30, 21, -90, 6, ['#ff9a5c', '#ffcf8a', '#c9543f', '#ffe3b8'], 3, '#ffd9a0'),
      planet(-20, 14.5, -60, 3.2, ['#35c7ff', '#1b6fd0', '#7ee8c0', '#eaffff'], 9),
      planet(15.5, 10.5, -48, 1.4, ['#b07bff', '#7044c9', '#e0c2ff'], 17),
    ];
    // ring gates the wall flies through
    const gate = new THREE.TorusGeometry(12.6, 0.16, 10, 90);
    const gates = [-12, -28, -46, -66].map((z, i) => {
      const m = new THREE.Mesh(gate, glow(i % 2 ? '#3ee6ff' : '#8b6bff', 1.7));
      m.position.set(0, 2.5, z);
      group.add(m);
      return m;
    });
    const per = 16;
    const nodes = instances(group, new THREE.OctahedronGeometry(0.42), glow('#ffffff'), gates.length * per);
    for (let i = 0; i < gates.length * per; i++) nodes.setColorAt(i, COL.setRGB(1, 1, 1));
    const rock = new THREE.DodecahedronGeometry(1, 0);
    const rocks = instances(group, rock, lambert({ color: '#8a7ab8', emissive: '#1a1238', flatShading: true }), 46);
    const rk = Array.from({ length: 46 }, (_, i) => ({
      x: (i % 2 ? 1 : -1) * (11 + r() * 12), y: r() * 12, z: -r() * 55, s: 0.2 + r() * r() * 1.3, p: r() * 7, w: 0.2 + r(),
    }));
    const warm = new THREE.Color('#ffb347'), cool = new THREE.Color('#3ee6ff');
    return (time) => {
      planets.forEach((p, i) => { p.rotation.y = time * (0.05 + i * 0.03); });
      let k = 0;
      for (let g = 0; g < gates.length; g++) {
        for (let i = 0; i < per; i++, k++) {
          const a = i / per * Math.PI * 2 + time * 0.25 * (g % 2 ? 1 : -1);
          place(nodes, k, Math.cos(a) * 12.6, 2.5 + Math.sin(a) * 12.6, gates[g].position.z, 1, 1, 1, time, a);
          const on = ((i + (time * 8 | 0)) % 4) === 0;
          nodes.setColorAt(k, COL.copy(on ? warm : cool).multiplyScalar(on ? 3 : 0.8));
        }
      }
      nodes.instanceMatrix.needsUpdate = nodes.instanceColor.needsUpdate = true;
      for (let i = 0; i < rk.length; i++) {
        const o = rk[i];
        place(rocks, i, o.x, o.y + Math.sin(time * 0.5 + o.p) * 0.5, o.z, o.s, o.s * 0.8, o.s, time * o.w * 0.4, time * o.w * 0.6, o.p);
      }
      rocks.instanceMatrix.needsUpdate = true;
    };
  },
};
