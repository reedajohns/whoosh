// Hawaiʻi: golden hour on the beach. Lēʻahi to the right, pleated Koʻolau cliffs to the
// left, a runway of wet sand, turquoise sea, palms, lei garlands, honu and a humpback.
import * as THREE from 'three';

// ---------------------------------------------------------------- sky

const SKY_LIB = `
vec3 hawaii_c(float r, float g, float b){ return pow(vec3(r,g,b)/255.0, vec3(2.2)); }
float hawaii_fbm(vec2 p){ return vn(p)*0.55 + vn(p*2.3+5.0)*0.3 + vn(p*5.1+9.0)*0.15; }
float hawaii_seg(float x, float x0, float y0, float x1, float y1, float y){
  return (x >= x0 && x < x1) ? mix(y0, y1, (x-x0)/(x1-x0)) : y; }
// crater ridge: long climb, pointed summit at the sea end, dipping rim
float hawaii_leahi(float a){
  float y = -0.02;
  y = hawaii_seg(a, 0.085, 0.000, 0.150, 0.016, y);
  y = hawaii_seg(a, 0.150, 0.016, 0.215, 0.046, y);
  y = hawaii_seg(a, 0.215, 0.046, 0.262, 0.098, y);
  y = hawaii_seg(a, 0.262, 0.098, 0.285, 0.083, y);
  y = hawaii_seg(a, 0.285, 0.083, 0.330, 0.069, y);
  y = hawaii_seg(a, 0.330, 0.069, 0.385, 0.078, y);
  y = hawaii_seg(a, 0.385, 0.078, 0.430, 0.068, y);
  y = hawaii_seg(a, 0.430, 0.068, 0.500, 0.071, y);
  y = hawaii_seg(a, 0.500, 0.071, 0.600, 0.040, y);
  y = hawaii_seg(a, 0.600, 0.040, 0.850, 0.022, y);
  y = hawaii_seg(a, 0.850, 0.022, 1.300, 0.000, y);
  return y;
}
`;

const SKY = `
    float sunAz = -0.25;
    col = mix(hawaii_c(255.,208.,150.), hawaii_c(255.,160.,150.), smoothstep(0.0, 0.08, el));
    col = mix(col, hawaii_c(214.,170.,200.), smoothstep(0.06, 0.135, el));
    col = mix(col, hawaii_c(112.,190.,214.), smoothstep(0.11, 0.2, el));
    col = mix(col, hawaii_c(44.,128.,196.), smoothstep(0.19, 0.36, el));
    vec2 sd = (sp - vec2(sunAz, 0.112)) * vec2(1.0, 1.15);
    float sr = length(sd);
    col += hawaii_c(255.,190.,100.) * (exp(-sr*11.0)*0.55 + exp(-sr*3.5)*0.14);
    col = mix(col, vec3(1.35, 1.02, 0.55), smoothstep(0.036, 0.031, sr));
    // drifting clouds, lit gold and pink from below
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      vec2 p = vec2(az*(5.0+fi*2.0) + uTime*(0.018+fi*0.012) + fi*17.0, el*(30.0+fi*14.0));
      float n = hawaii_fbm(p), low = hawaii_fbm(p + vec2(0.0, 0.7));
      float c = smoothstep(0.54, 0.74, n) * smoothstep(0.055+fi*0.02, 0.12+fi*0.02, el);
      float under = clamp((n - low)*4.0 + 0.45, 0.0, 1.0);
      vec3 cc = mix(hawaii_c(255.,236.,226.), hawaii_c(255.,150.,140.), under);
      cc = mix(cc, hawaii_c(255.,208.,130.), exp(-sr*5.0));
      col = mix(col, cc, c*(0.85 - fi*0.25));
    }
    // a gentle rainbow
    float rr = length((sp - vec2(0.09, -0.09)) * vec2(0.92, 1.0));
    float band = (rr - 0.292)/0.0058;
    if (band > 0.0 && band < 6.0) {
      vec3 bow = band<1.0 ? vec3(0.45,0.2,0.85) : band<2.0 ? vec3(0.1,0.35,0.95) : band<3.0 ? vec3(0.12,0.75,0.45) : band<4.0 ? vec3(0.95,0.9,0.15) : band<5.0 ? vec3(1.0,0.45,0.05) : vec3(0.95,0.1,0.15);
      float soft = smoothstep(0.0, 1.2, band)*smoothstep(6.0, 4.8, band);
      col = mix(col, bow, 0.36*soft*smoothstep(0.03, 0.1, el));
    }
    // Koʻolau: two ranks of pleated green cliffs
    float left = smoothstep(-0.06, -0.21, az);
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      float big = vn(vec2(az*8.0 + fi*4.3, 1.7 + fi*5.0));
      float jag = 1.0 - abs(vn(vec2(az*34.0 + fi*7.0, 3.0))*2.0 - 1.0);
      float top = left * ((0.058 - fi*0.028) + (0.085 - fi*0.035)*big + 0.02*jag*jag + 0.005*vn(vec2(az*120.0, fi)));
      top += smoothstep(-0.55, -0.9, az)*0.02;
      top *= 1.0 - 0.42*exp(-pow((az+0.25)/0.055, 2.0));      // a saddle for the sun to sit in
      if (el < top && az < -0.06) {
        float deep = clamp((top - el)/0.075, 0.0, 1.0);
        float u = az + 0.022*vn(vec2(az*13.0, el*22.0 + fi*3.0)) - (top-el)*0.09;
        float pleat = vn(vec2(u*(70.0 + fi*25.0), el*9.0))*0.75 + vn(vec2(u*190.0, el*30.0))*0.25;
        float lit = smoothstep(0.36, 0.66, pleat);
        vec3 m = i == 0 ? mix(hawaii_c(84.,120.,140.), hawaii_c(122.,152.,132.), lit)
                        : mix(hawaii_c(26.,92.,78.), hawaii_c(104.,150.,72.), lit);
        m = mix(m, hawaii_c(255.,196.,120.), lit*smoothstep(0.018, 0.0, top-el)*(0.12 + 0.25*fi));
        m = mix(m, hawaii_c(190.,184.,190.), (i == 0 ? 0.2 : 0.0) + 0.24*deep*(1.0-fi*0.7));
        col = mix(m, hawaii_c(150.,190.,196.), smoothstep(0.014, 0.0, el)*0.6);
      }
    }
    // Lēʻahi
    float ld = hawaii_leahi(az + 0.018)*1.18 + 0.004*(vn(vec2(az*75.0, 2.0))-0.5);
    if (el < ld) {
      float h = ld - el;
      float u = az + (az < 0.244 ? 0.85 : -0.55)*h + 0.018*vn(sp*vec2(26.0,40.0));
      float gully = vn(vec2(u*62.0, el*7.0))*0.72 + vn(vec2(u*170.0, el*20.0))*0.28;
      float lit = smoothstep(0.34, 0.68, gully);
      vec3 m = mix(hawaii_c(142.,92.,92.), hawaii_c(222.,152.,96.), lit);
      float green = smoothstep(0.62, 0.2, el/max(ld, 0.001) + 0.45*(vn(sp*vec2(55.0,90.0))-0.5));
      m = mix(m, mix(hawaii_c(60.,110.,82.), hawaii_c(128.,150.,76.), lit), green);
      m += hawaii_c(255.,200.,120.) * smoothstep(0.006, 0.0, h) * 0.3;
      col = mix(m, hawaii_c(150.,190.,196.), smoothstep(0.014, 0.0, el)*0.55);
    }
    // thin surf line under the land
    col = mix(col, hawaii_c(255.,240.,225.), smoothstep(0.0025, 0.0, abs(el - 0.0015)) * step(0.075, abs(az)) * 0.28 * smoothstep(0.3, 0.7, vn(vec2(az*40.0, uTime*0.3))));
`;

// ---------------------------------------------------------------- ground

const GROUND_LIB = `
vec3 hawaii_g(float r, float g, float b){ return pow(vec3(r,g,b)/255.0, vec3(2.2)); }
`;

const GROUND = `
    float t = uTime;
    float ax = abs(x);
    float sunx = -(14.5 - z) * 0.258;        // where the low sun's reflection falls
    if (road > 0.5) {
      float grain = vn(vec2(x, z)*7.0)*0.5 + vn(vec2(x, z)*17.0)*0.5;
      float wet = vn(vec2(x*0.34, z*0.17 + 3.0)) * 0.65 + vn(vec2(x*0.9, z*0.5))*0.35;
      col = mix(hawaii_g(207.,150.,92.), hawaii_g(236.,187.,120.), smoothstep(0.3, 0.75, wet));
      col *= 0.93 + 0.14*grain*smoothstep(45.0, 8.0, -z);
      // the sky mirrored in the wet patches
      float sheen = smoothstep(0.56, 0.3, wet);
      vec3 mirror = mix(hawaii_g(255.,166.,150.), hawaii_g(112.,196.,214.), smoothstep(-34.0, 4.0, z));
      col = mix(col, mirror, sheen*0.34);
      float ripple = sin(z*3.3 + vn(vec2(x*0.7, z*0.4))*7.0);
      col *= 1.0 + 0.045*ripple*(1.0-sheen);
      float dx = (x - sunx)/(1.4 - z*0.03);
      col += hawaii_g(255.,208.,130.) * exp(-dx*dx) * (0.12 + 0.4*sheen) * smoothstep(2.0, -30.0, z);
      // little waves lapping in from both sides
      float lap = 0.5 + 0.5*sin(t*1.25 + z*0.21 + (x > 0.0 ? 2.4 : 0.0));
      float line = 8.95 - lap*0.95 + 0.34*sin(z*1.15 + x) + 0.3*vn(vec2(z*1.7, t*0.4));
      float water = smoothstep(line - 0.08, line + 0.08, ax);
      col = mix(col, col*0.86, smoothstep(line - 1.1, line, ax));
      col = mix(col, hawaii_g(106.,205.,196.), water*0.62);
      float foam = smoothstep(0.2, 0.03, abs(ax - line)) + 0.6*water*smoothstep(0.62, 0.8, vn(vec2(x*3.0, z*2.2 - t)));
      col = mix(col, hawaii_g(255.,248.,236.), clamp(foam, 0.0, 1.0)*0.92);
      alpha = 0.84 + 0.1*(1.0-sheen);
    } else {
      float out_ = ax - 9.4;
      col = mix(hawaii_g(74.,206.,190.), hawaii_g(12.,150.,170.), smoothstep(0.5, 7.0, out_));
      col = mix(col, hawaii_g(8.,100.,150.), smoothstep(8.0, 30.0, out_));
      float warp = vn(vec2(x*0.16, z*0.12 + t*0.1));
      float swell = sin(z*0.85 + warp*7.0 + t*0.9);
      col *= 0.9 + 0.15*swell;
      col = mix(col, hawaii_g(150.,224.,214.), smoothstep(0.55, 1.0, swell)*0.3);
      // rolling foam lines
      float roll = fract((ax - 9.4)*0.19 + t*0.11 + vn(vec2(z*0.22, x*0.05))*0.55);
      float crest = smoothstep(0.095, 0.0, abs(roll - 0.5)) * smoothstep(0.34, 0.6, vn(vec2(z*0.5 + t*0.15, x*0.4)));
      col = mix(col, hawaii_g(244.,252.,246.), crest*0.85*smoothstep(62.0, 20.0, -z));
      float shore = smoothstep(0.75, 0.1, out_ - 0.35*sin(z*1.15 + t*1.3));
      col = mix(col, hawaii_g(240.,250.,240.), shore*0.75);
      // warm sky on the far water, and sun glitter
      col = mix(col, hawaii_g(20.,128.,166.), smoothstep(24.0, 70.0, -z)*0.45);
      float path = exp(-pow((x - sunx)/(2.4 - z*0.07), 2.0));
      vec2 gp = vec2(x*2.2, z*1.1);
      float tw = step(0.8, h21(floor(gp))) * (0.5 + 0.5*sin(t*4.0 + h21(floor(gp)+2.0)*30.0));
      float dot_ = smoothstep(0.45, 0.12, length((fract(gp)-0.5)*vec2(0.7, 1.4)));
      col += hawaii_g(255.,214.,140.) * (path*(0.18 + 1.6*tw*dot_) + 0.35*step(0.96, h21(floor(gp)+7.0))*tw*dot_);
      alpha = 0.96;
    }
`;

// ---------------------------------------------------------------- wall paint

function petals(g, x, y, s, rot, color, deep, heart) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(s * 0.95, -s * 0.5, s * 1.18, -s * 0.12, s * 0.92, s * 0.08);
    g.bezierCurveTo(s * 1.12, s * 0.42, s * 0.62, s * 0.68, 0, 0);
    g.fill();
    g.strokeStyle = deep; g.lineWidth = s * 0.035; g.lineCap = 'round';
    for (const a of [-0.2, 0.05, 0.3]) {
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.35, s * a * 0.3, s * 0.68, s * a); g.stroke();
    }
    g.rotate(Math.PI * 2 / 5);
  }
  g.fillStyle = deep; g.beginPath(); g.arc(0, 0, s * 0.22, 0, 7); g.fill();
  g.strokeStyle = heart; g.lineWidth = s * 0.09; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.45, -s * 0.34, s * 0.72, -s * 0.62); g.stroke();
  g.fillStyle = heart;
  for (const [dx, dy] of [[0.72, -0.62], [0.6, -0.68], [0.8, -0.5], [0.58, -0.54], [0.7, -0.44]]) {
    g.beginPath(); g.arc(s * dx, s * dy, s * 0.065, 0, 7); g.fill();
  }
  g.restore();
}

function monstera(g, x, y, s, rot, color, vein) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.fillStyle = color;
  // two halves, each with deep slits cut from the edge
  for (const m of [1, -1]) {
    g.save(); g.scale(1, m);
    g.beginPath(); g.moveTo(-s, 0);
    g.bezierCurveTo(-s * 1.15, s * 0.5, -s * 0.8, s * 0.82, -s * 0.5, s * 0.78);
    g.lineTo(-s * 0.3, s * 0.3); g.lineTo(-s * 0.24, s * 0.84);
    g.bezierCurveTo(0, s * 0.9, s * 0.08, s * 0.85, s * 0.16, s * 0.8);
    g.lineTo(s * 0.2, s * 0.26); g.lineTo(s * 0.42, s * 0.7);
    g.bezierCurveTo(s * 0.55, s * 0.62, s * 0.62, s * 0.56, s * 0.68, s * 0.5);
    g.lineTo(s * 0.6, s * 0.18);
    g.bezierCurveTo(s * 0.9, s * 0.34, s * 1.05, s * 0.12, s * 1.2, 0);
    g.closePath(); g.fill();
    g.restore();
  }
  g.strokeStyle = vein; g.lineWidth = s * 0.055; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-s * 0.92, 0); g.lineTo(s * 1.05, 0);
  for (const [a, b] of [[-0.55, 0.55], [-0.08, 0.6], [0.33, 0.45]]) for (const m of [1, -1]) {
    g.moveTo(a * s - s * 0.12, 0); g.quadraticCurveTo(a * s + s * 0.08, m * b * s * 0.3, a * s + s * 0.14, m * b * s);
  }
  g.stroke(); g.restore();
}

function palmLeaf(g, x, y, s, rot, color) {
  g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = color;
  for (let i = 0; i < 13; i++) {
    const t = i / 13, X = t * s * 2, Y = -Math.sin(t * Math.PI) * s * 0.28, L = s * 0.62 * Math.sin((t * 0.82 + 0.14) * Math.PI);
    for (const m of [1, -1]) {
      g.beginPath(); g.moveTo(X, Y);
      g.quadraticCurveTo(X + L * 0.35, Y + m * L * 0.6, X + L * 0.75, Y + m * L);
      g.quadraticCurveTo(X + L * 0.6, Y + m * L * 0.45, X + s * 0.17, Y);
      g.fill();
    }
  }
  g.strokeStyle = color; g.lineWidth = s * 0.06; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s, -s * 0.56, s * 2.05, 0); g.stroke();
  g.restore();
}

function lei(g, x, y, s, rot, color) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    g.beginPath(); g.ellipse(s * 0.5, 0, s * 0.55, s * 0.36, 0.2, 0, 7); g.fill();
    g.rotate(Math.PI * 2 / 5);
  }
  g.fillStyle = '#ffc229'; g.beginPath(); g.arc(0, 0, s * 0.3, 0, 7); g.fill();
  g.restore();
}

function paint(g, W, H, t, r, kit) {
  kit.base(g, W, H, '#1c98a8', '#105f8c');
  kit.stripes(g, W, H, 'rgba(255,255,255,0.055)', 58, 150, -0.35);
  // foliage behind, flowers in front, laid out on a loose grid so it repeats evenly
  const cols = 6, rows = Math.max(3, Math.round(H / 170));
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const x = (i + (j % 2) * 0.5) * W / cols + (r() - 0.5) * 50, y = j * H / rows + (r() - 0.5) * 50;
    if ((i + j) % 2) monstera(g, x, y, 76 + r() * 18, r() * 6.3, '#17805f', 'rgba(150,235,180,0.45)');
    else palmLeaf(g, x - 60, y + 30, 70 + r() * 16, -0.9 + r() * 1.8, '#38a86a');
  }
  const tones = [['#ff6f61', '#c22f4c', '#ffd85a'], ['#ff8fba', '#d2417a', '#ffe07a'], ['#ffb13d', '#e2622a', '#fff0a0']];
  let k = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++, k++) {
    const x = (i + 0.3 + (j % 2) * 0.5) * W / cols + (r() - 0.5) * 36, y = (j + 0.55) * H / rows + (r() - 0.5) * 36;
    if (k % 2 === 0) {
      const [a, b, c] = tones[(k >> 1) % 3];
      petals(g, x, y, 52 + r() * 16, r() * 6.3, a, b, c);
    } else lei(g, x, y, 25 + r() * 7, r() * 6.3, r() < 0.5 ? '#fff6e4' : '#ffe1ec');
  }
  // rolling wave along the foot of the board
  const wave = (y, h, color, phase) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) {
      const u = ((x + phase) % 128) / 128;
      g.lineTo(x, y - Math.pow(Math.sin(u * Math.PI), 2) * h);
    }
    g.lineTo(W, H); g.fill();
  };
  wave(H - 70, 34, 'rgba(255,246,230,0.9)', 0);
  wave(H - 56, 34, '#35c4c4', 10);
  wave(H - 30, 26, '#0f6f9e', 70);
  // bamboo frame with blossoms
  const e = 30;
  g.fillStyle = '#d99a48';
  g.fillRect(0, 0, W, e); g.fillRect(0, H - e, W, e); g.fillRect(0, 0, e, H); g.fillRect(W - e, 0, e, H);
  g.fillStyle = 'rgba(255,236,180,0.65)';
  g.fillRect(0, 6, W, 7); g.fillRect(0, H - e + 6, W, 7); g.fillRect(6, 0, 7, H); g.fillRect(W - e + 6, 0, 7, H);
  g.fillStyle = 'rgba(110,60,20,0.55)';
  for (let x = 90; x < W; x += 116) { g.fillRect(x, 0, 6, e); g.fillRect(x + 50, H - e, 6, e); }
  for (let y = 80; y < H; y += 104) { g.fillRect(0, y, e, 6); g.fillRect(W - e, y + 40, e, 6); }
  g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 6; g.strokeRect(e + 3, e + 3, W - 2 * e - 6, H - 2 * e - 6);
  for (const [x, y] of [[e, e], [W - e, e], [e, H - e], [W - e, H - e]]) {
    petals(g, x, y, 40, x + y, '#ff6f61', '#c22f4c', '#ffd85a');
  }
}

// ---------------------------------------------------------------- scenery

// Join parts [geometry, colour | (x,y,z)=>colour | null, matrix, tint] into one vertex-coloured
// mesh. A null colour keeps the part's own vertex colours; tint multiplies them.
function merge(parts) {
  const pos = [], nrm = [], col = [], c = new THREE.Color();
  for (const [geo, color, matrix, tint] of parts) {
    const k = tint ? new THREE.Color(tint) : null;
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position;
    const at = [];
    for (let i = 0; i < p.count; i++) at.push([p.getX(i), p.getY(i), p.getZ(i)]);
    if (matrix) g.applyMatrix4(matrix);
    for (let i = 0; i < p.count; i++) {
      if (color === null) c.fromBufferAttribute(g.attributes.color, i);
      else c.set(typeof color === 'function' ? color(...at[i]) : color);
      if (k) c.multiply(k);
      col.push(c.r, c.g, c.b);
    }
    pos.push(...g.attributes.position.array); nrm.push(...g.attributes.normal.array);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const M = (x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

const hex = s => new THREE.Color(s);
const mix = (a, b, k) => hex(a).lerp(hex(b), Math.max(0, Math.min(1, k)));

// triangles from a list of points
function tris(list) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3));
  g.computeVertexNormals();
  return g;
}

// one palm frond along +x, unit length: an arching rib with a comb of leaflets
function frondGeometry() {
  const rib = t => [t, 0.42 * t - 0.62 * t * t, 0];
  const list = [], N = 17;
  for (let i = 0; i < N; i++) {
    const t = 0.05 + i / N * 0.93, a = rib(t), b = rib(t + 0.052);
    const len = 0.31 * Math.sin((t * 0.83 + 0.12) * Math.PI);
    for (const s of [1, -1]) {
      const tip = [t + 0.13, a[1] - len * 0.5, s * len * 0.9];
      const mid = [t + 0.1, a[1] - len * 0.1, s * len * 0.55];
      list.push(a, mid, b, a, tip, mid);
    }
    list.push([a[0], a[1] + 0.016, 0], b, [a[0], a[1], 0.014], [a[0], a[1] + 0.016, 0], [a[0], a[1], -0.014], b);
  }
  return merge([[tris(list), (x, y, z) => Math.abs(z) < 0.02 ? '#c9c45a' : mix('#1f7a3c', '#a6cf34', Math.abs(z) * 3.4 + x * 0.25)]]);
}

// curved trunk, unit height, leaning toward +x by 1 at the top
function trunkGeometry() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 9, 26, true);
  g.translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i), ring = (t * 26 + 0.5) % 2 < 1 ? 1.13 : 0.9;
    const rad = (0.27 - 0.14 * t + 0.15 * Math.pow(1 - t, 8)) * ring;
    p.setXYZ(i, p.getX(i) * rad + Math.pow(t, 2.1), t, p.getZ(i) * rad);
  }
  g.computeVertexNormals();
  return merge([[g, (x, y) => (Math.round(y * 26) % 2 ? '#c08a52' : '#7d5332')]]);
}

// a flat petal in the xy plane pointing along +x, slightly cupped
function petal(len, wide, cup) {
  const out = [[0, 0], [0.45, -0.46], [0.82, -0.5], [1, -0.18], [0.93, 0.02], [1, 0.26], [0.78, 0.5], [0.4, 0.4]];
  const v = out.map(([u, w]) => [u * len, w * wide, cup * u * u]);
  const mid = [len * 0.55, 0, cup * 0.18];
  const list = [];
  for (let i = 0; i < v.length; i++) list.push(mid, v[i], v[(i + 1) % v.length]);
  return tris(list);
}

// facing +z, radius 1
function hibiscusGeometry() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    parts.push([petal(1, 1.15, 0.34), (x, y) => (x < 0.34 ? '#7a2038' : x < 0.62 ? '#e9c8d0' : '#ffffff'),
      M(0, 0, i * 0.012, 1, 1, 1, 0, 0, i / 5 * Math.PI * 2)]);
  }
  parts.push([new THREE.CylinderGeometry(0.035, 0.06, 0.9, 5), '#ffe066', M(0.14, 0.16, 0.38, 1, 1, 1, 0.9, 0, -0.6)]);
  for (const [x, y, z] of [[0.34, 0.42, 0.68], [0.24, 0.46, 0.64], [0.42, 0.33, 0.66]]) parts.push([new THREE.IcosahedronGeometry(0.09, 0), '#ffd400', M(x, y, z)]);
  return merge(parts);
}

function plumeriaGeometry() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    parts.push([petal(1, 0.82, 0.3), (x) => (x < 0.3 ? '#ffb000' : x < 0.6 ? '#ffe27a' : '#ffffff'), M(0, 0, i * 0.018, 1, 1, 1, 0.2, 0, a)]);
  }
  return merge(parts);
}

// split leaf lying along +x
function leafGeometry() {
  const half = [[0, 0], [0.05, 0.3], [0.2, 0.42], [0.3, 0.16], [0.38, 0.48], [0.55, 0.46], [0.56, 0.14], [0.68, 0.4], [0.82, 0.3], [0.8, 0.09], [1, 0]];
  const list = [];
  for (const s of [1, -1]) for (let i = 0; i < half.length - 1; i++) {
    const [u0, w0] = half[i], [u1, w1] = half[i + 1];
    const z = (u, w) => 0.28 * u - 0.4 * u * u - w * 0.18;
    list.push([(u0 + u1) / 2, 0, z((u0 + u1) / 2, 0)], [u0, s * w0, z(u0, w0)], [u1, s * w1, z(u1, w1)]);
  }
  return merge([[tris(list), (x, y) => (Math.abs(y) < 0.01 ? '#8ccf4e' : mix('#1d7a45', '#3fae52', x))]]);
}

function surfboardGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.36, 0.05, 0.56, 1.1, 0.52, 2.0);
  s.bezierCurveTo(0.48, 3.0, 0.2, 3.7, 0, 3.9);
  s.bezierCurveTo(-0.2, 3.7, -0.48, 3.0, -0.52, 2.0);
  s.bezierCurveTo(-0.56, 1.1, -0.36, 0.05, 0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 14 });
  g.translate(0, 0, -0.05);
  return g;
}

// stripe, chevron and flower that sit on a board's face
function boardDecor() {
  const bar = new THREE.PlaneGeometry(1, 1);
  const parts = [
    [bar, '#fff6e4', M(0, 1.95, 0.122, 0.09, 3.4, 1)],
    [bar, '#fff6e4', M(-0.2, 1.18, 0.124, 0.55, 0.17, 1, 0, 0, -0.5)],
    [bar, '#fff6e4', M(0.2, 1.18, 0.124, 0.55, 0.17, 1, 0, 0, 0.5)],
    [bar, '#fff6e4', M(-0.2, 0.86, 0.124, 0.5, 0.09, 1, 0, 0, -0.5)],
    [bar, '#fff6e4', M(0.2, 0.86, 0.124, 0.5, 0.09, 1, 0, 0, 0.5)],
    [new THREE.CircleGeometry(0.09, 12), '#ffd23f', M(0, 2.55, 0.14)],
  ];
  for (let i = 0; i < 5; i++) parts.push([new THREE.CircleGeometry(0.17, 14), '#fff6e4', M(Math.cos(i * 1.2566) * 0.2, 2.55 + Math.sin(i * 1.2566) * 0.2, 0.13)]);
  return merge(parts);
}

// honu shell with its plates, plus skirt; head is toward +x
function shellGeometry() {
  const g = new THREE.SphereGeometry(1, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
  const p = g.attributes.position;
  const seeds = [[0, 0], [0.5, 0], [-0.5, 0], [0.25, 0.46], [-0.25, 0.46], [0.25, -0.46], [-0.25, -0.46], [0.75, 0.38], [0.75, -0.38], [-0.75, 0.38], [-0.75, -0.38], [0, 0.82], [0, -0.82], [0.95, 0], [-0.95, 0], [0.55, 0.75], [-0.55, 0.75], [0.55, -0.75], [-0.55, -0.75]];
  const plate = (x, y, z) => {
    let a = 9, b = 9;
    for (const [sx, sz] of seeds) {
      const d = Math.hypot(x - sx, z - sz);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    if (y < 0.12) return '#c9b25c';
    return b - a < 0.09 ? '#c2b45e' : mix('#2f6b3c', '#76973c', 1 - a * 3);
  };
  const col = [];
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const c = hex(plate(x, y, z));
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  g.scale(1.15, 0.52, 0.95);
  g.computeVertexNormals();
  g.deleteAttribute('uv');
  return g;
}

function headGeometry() {
  const s = new THREE.SphereGeometry(1, 16, 12);
  return merge([
    [s, '#8fae5e', M(0.3, 0.06, 0, 0.45, 0.2, 0.22, 0, 0, 0.3)],
    [s, (x, y) => (y > 0.45 ? '#6f9448' : '#b9cf7c'), M(0.72, 0.24, 0, 0.4, 0.31, 0.32)],
    [s, '#ffffff', M(0.86, 0.34, 0.24, 0.11)], [s, '#ffffff', M(0.86, 0.34, -0.24, 0.11)],
    [s, '#14202a', M(0.91, 0.35, 0.3, 0.068)], [s, '#14202a', M(0.91, 0.35, -0.3, 0.068)],
    [s, '#ffffff', M(0.945, 0.375, 0.355, 0.022)], [s, '#ffffff', M(0.945, 0.375, -0.355, 0.022)],
  ]);
}

// one flipper reaching along +z from the shoulder, or along -z for the other side
function flipperGeometry(side = 1) {
  const s = new THREE.Shape();
  s.moveTo(-0.18, 0);
  s.bezierCurveTo(0.3, 0.2, 0.42, 0.8, -0.05, 1.3);
  s.bezierCurveTo(-0.42, 1.42, -0.4, 0.5, -0.3, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 10 });
  g.rotateX(Math.PI / 2);
  if (side < 0) {
    // mirror the shape and its triangle order, so the light falls on it correctly
    g.scale(1, 1, -1);
    const list = g.index ? g.index.array : null, pos = g.attributes.position;
    if (list) for (let i = 0; i < list.length; i += 3) [list[i], list[i + 1]] = [list[i + 1], list[i]];
    else for (const a of Object.values(g.attributes)) for (let i = 0; i < pos.count; i += 3) for (let c = 0; c < a.itemSize; c++) {
      const u = i * a.itemSize + c, v = u + a.itemSize; [a.array[u], a.array[v]] = [a.array[v], a.array[u]];
    }
    g.computeVertexNormals();
  }
  return merge([[g, (x, y) => mix('#5d8540', '#a9c268', Math.sin(x * 16) * Math.sin(y * 13) * 2)]]);
}

// outrigger canoe with a crab-claw sail, bow toward +x
function canoeGeometry() {
  const hull = new THREE.SphereGeometry(1, 20, 12);
  const p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setXYZ(i, x * 4.2, Math.min(y, 0.15) * 0.75 + Math.pow(Math.abs(x), 4) * 0.8, p.getZ(i) * 0.6);
  }
  hull.computeVertexNormals();
  const rod = new THREE.CylinderGeometry(1, 1, 1, 6);
  const sail = [];
  const top = [1.6, 6.2, 0], foot = [0.2, 0.9, 0], end = [-3.4, 4.6, 0];
  const edge = [[1.6, 6.2, 0], [0.2, 4.9, 0.25], [-1.4, 4.35, 0.3], [-3.4, 4.6, 0]];
  for (let i = 0; i < edge.length - 1; i++) sail.push(foot, edge[i], edge[i + 1]);
  return merge([
    [hull, (x, y) => (y > 0.0 ? '#ffd27a' : y > -0.45 ? '#b8532f' : '#7a3320')],
    [hull, '#8a3c24', M(0, -0.1, 2.3, 0.72, 0.5, 0.5)],
    [rod, '#6a3a22', M(1.3, 0.34, 1.15, 0.08, 2.5, 0.08, Math.PI / 2)],
    [rod, '#6a3a22', M(-1.3, 0.34, 1.15, 0.08, 2.5, 0.08, Math.PI / 2)],
    [rod, '#6a3a22', M((foot[0] + top[0]) / 2, (foot[1] + top[1]) / 2, 0, 0.09, 5.5, 0.09, 0, 0, -0.26)],
    [rod, '#6a3a22', M((foot[0] + end[0]) / 2, (foot[1] + end[1]) / 2, 0, 0.08, 5.2, 0.08, 0, 0, 0.77)],
    [tris(sail), (x, y) => (Math.floor(y * 1.3) % 3 === 0 ? '#e85a3c' : '#ffb25c')],
  ]);
}

// humpback: nose toward +x, about 9 long
function whaleGeometry() {
  const prof = [[-4.6, 0.16], [-3.8, 0.34], [-2.6, 0.72], [-1.0, 1.22], [0.6, 1.42], [2.0, 1.3], [3.2, 0.98], [4.0, 0.62], [4.45, 0.28], [4.55, 0.01]];
  const body = new THREE.LatheGeometry(prof.map(([y, r]) => new THREE.Vector2(r, y)), 28);
  body.rotateZ(-Math.PI / 2);
  body.scale(1, 1, 0.9);
  body.computeVertexNormals();
  const flat = (pts, depth) => {
    const s = new THREE.Shape();
    pts.forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y));
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.06, bevelSegments: 1 });
    g.translate(0, 0, -depth / 2);
    return g;
  };
  const back = '#2f5f8e', white = '#eef6fa';
  const skin = (x, y, z) => {
    if (y < -0.25 - 0.18 * Math.sin(x * 1.3) && x > -1.6) return Math.abs(Math.sin(Math.atan2(z, -y) * 9)) < 0.35 ? '#9fbccd' : white;
    return mix(back, '#4f86b4', y * 0.6);
  };
  // the long white-edged flippers and the fluke
  const fin = flat([[0.3, 0], [-0.5, -1.4], [-1.9, -3.1], [-2.15, -2.95], [-1.5, -1.6], [-0.9, 0]], 0.14);
  const fluke = flat([[0.4, 0], [-0.5, 0.9], [-1.5, 2.1], [-1.25, 0.9], [-0.95, 0], [-1.25, -0.9], [-1.5, -2.1], [-0.5, -0.9]], 0.14);
  const ball = new THREE.SphereGeometry(1, 12, 10);
  const finSkin = (x, y) => (Math.abs(y) > 1.7 ? white : '#4a7397');
  return merge([
    [body, skin],
    [fin, finSkin, M(1.3, -0.55, 1.05, 1, 1, 1, -0.95, 0, 0)],
    [fin, finSkin, M(1.3, -0.55, -1.05, 1, 1, 1, 0.95, 0, 0)],
    [fluke, (x, y) => (x < -1.05 ? white : back), M(-4.4, 0, 0, 1, 1, 1, Math.PI / 2)],
    [flat([[0.3, 0], [-0.55, 0.62], [-0.7, 0]], 0.1), back, M(-1.7, 0.98, 0)],
    [ball, '#ffffff', M(2.8, 0.12, 0.99, 0.2)], [ball, '#ffffff', M(2.8, 0.12, -0.99, 0.2)],
    [ball, '#0d1b2a', M(2.86, 0.12, 1.12, 0.12)], [ball, '#0d1b2a', M(2.86, 0.12, -1.12, 0.12)],
  ]);
}

// droplets thrown up and pulled back down, all on the GPU
function droplets(n, make, size) {
  const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), more = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const d = make(i);
    pos.set(d.p, i * 3); vel.set(d.v, i * 3); more.set([d.delay, d.size], i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('vel', new THREE.BufferAttribute(vel, 3));
  g.setAttribute('more', new THREE.BufferAttribute(more, 2));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uAge: { value: 9 }, uOrigin: { value: new THREE.Vector3() }, uScale: { value: 1 }, uSize: { value: size } },
    vertexShader: `attribute vec3 vel; attribute vec2 more; uniform float uAge, uScale, uSize; uniform vec3 uOrigin; varying float vA;
      void main(){
        float a = uAge - more.x;
        vec3 p = uOrigin + (position + vel*max(a,0.0) + vec3(0.0,-6.5,0.0)*a*a) * uScale;
        vec4 mv = modelViewMatrix*vec4(p,1.0);
        gl_Position = projectionMatrix*mv;
        vA = step(0.0, a) * smoothstep(1.5, 0.7, a) * step(uOrigin.y - 0.4, p.y);
        gl_PointSize = vA > 0.0 ? min(48.0, uSize*more.y*uScale / -mv.z) : 0.0;
      }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.25,d)*vA*0.92; if (a<0.02) discard;
      gl_FragColor = vec4(mix(vec3(0.55,0.86,0.9), vec3(1.1), smoothstep(0.35,0.0,length(gl_PointCoord-vec2(0.4,0.35)))), a); }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.visible = false;
  pts.renderOrder = 2;
  return pts;
}

// the two walls of water that stand up beside the runway after a smash
function waveMesh() {
  const list = [], uvs = [], NZ = 60, NY = 7;
  for (const s of [-1, 1]) for (let i = 0; i < NZ; i++) for (let j = 0; j < NY; j++) {
    const quad = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]];
    for (const [a, b] of quad) { list.push(s, 0, 2 - a / NZ * 50); uvs.push(a / NZ, b / NY); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uRise: { value: 0 }, uAge: { value: 0 }, uFloorY: { value: 0 } },
    vertexShader: `uniform float uRise, uAge, uFloorY; varying vec2 vUv; varying float vZ;
      void main(){
        vUv = uv; vZ = position.z;
        float s = position.x, h = uv.y;
        float crest = 0.8 + 0.2*sin(position.z*0.34 + uAge*6.0) + 0.06*sin(position.z*1.1 - uAge*5.0);
        // the lip rolls over toward the runway and stays outside it
        vec3 p = vec3(s*(12.0 - 1.6*h*h*uRise), uFloorY + sin(h*2.15)*2.9*crest*uRise, position.z);
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0);
      }`,
    fragmentShader: `uniform float uRise, uAge; varying vec2 vUv; varying float vZ;
      void main(){
        float h = vUv.y;
        vec3 c = mix(vec3(0.005,0.17,0.3), vec3(0.04,0.56,0.55), h);
        float curl = sin(h*17.0 + sin(vZ*0.7)*2.0 - uAge*10.0);
        c = mix(c, vec3(0.45,0.88,0.86), smoothstep(0.55, 1.0, curl)*0.55);
        float foam = smoothstep(0.7, 0.84, h + 0.07*sin(vZ*2.2 + uAge*4.0) + 0.04*abs(sin(vZ*4.7)));
        c = mix(c, vec3(1.05,1.08,1.0), foam);
        float a = (0.7 + 0.25*h) * smoothstep(0.0,0.2,uRise) * smoothstep(0.0,0.08,vUv.x) * smoothstep(1.0,0.75,vUv.x);
        gl_FragColor = vec4(c, a);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1;
  return mesh;
}

function build(group, r, kit) {
  const { instances, place, COL } = kit;
  const soft = (emissive, opts = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive, ...opts });
  // petals keep some of their own colour in shade
  const bloom = k => {
    const m = soft('#000000');
    m.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${k.toFixed(2)};`);
    };
    m.customProgramCacheKey = () => 'hawaii-bloom-' + k;
    return m;
  };
  const flowerMat = bloom(0.32);
  // everything that stands still is collected here and drawn in one go, heights from the floor
  const still = [];
  const put = (geo, color, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, tint) =>
    still.push([geo, color, M(x, y, z, sx, sy, sz, rx, ry, rz), tint]);
  const hibGeo = hibiscusGeometry(), plumGeo = plumeriaGeometry();
  const HIB = ['#ff3f5e', '#ff7ab0', '#ffb12e', '#ff5a3c'];
  const PLUM = ['#fffaf0', '#ffc1d9', '#fff2a8', '#ff9d8a'];

  // ---- palms on sandbars
  const PALMS = [
    // x, z, height, lean toward outside (+) or inside (-)
    [-13.6, -10, 9.6, -0.9], [14.4, -13, 11.6, -1.6], [-17.5, -19, 13.6, -2.4], [19, -24, 9.4, 1.6],
    [-21, -30, 9.8, 2.2], [23, -37, 13.4, -2.8], [-25, -44, 12.6, -2.6], [27, -50, 9.2, 1.8],
    [-28, -60, 11, 1.6], [34, -66, 12, -2], [-31, -30, 12, -2], [32, -54, 13, -2],
  ].map(([x, z, h, lean]) => ({ x, z, h, lean: lean * Math.sign(x), p: r() * 7, s: 0.95 + r() * 0.25 }));
  const FR = 11;
  const fronds = instances(group, frondGeometry(), bloom(0.17), PALMS.length * FR);
  const trunk = trunkGeometry(), nut = new THREE.SphereGeometry(0.34, 10, 8);
  for (const p of PALMS) {
    // the trunk leans along its local +x; thickness scales with the lean
    const l = Math.abs(p.lean);
    put(trunk, null, p.x, -0.2, p.z, l, p.h, l, 0, p.lean < 0 ? Math.PI : 0);
    for (let k = 0; k < 3; k++) put(nut, '#8a6a28', p.x + p.lean + Math.cos(k * 2.1) * 0.32, p.h - 0.5, p.z + Math.sin(k * 2.1) * 0.32 + 0.15);
  }
  const frondSet = [];
  for (const [n, p] of PALMS.entries()) for (let i = 0; i < FR; i++) {
    const upper = i % 3 === 0;
    frondSet.push({ p, yaw: i / FR * Math.PI * 2 + r() * 0.35 + n, pitch: upper ? 0.55 + r() * 0.35 : -0.14 + r() * 0.36,
      len: (upper ? 3.4 : 4.3) + r() * 0.7, ph: r() * 7 });
  }

  // sandbars under the palms, boards and flowers
  const BARS = [...PALMS.map(p => [p.x, p.z, 2.6]),
    [-13.2, -11, 2.1], [13.6, -7.5, 1.7], [13, -21, 2.2], [-12.8, -32, 2.2], [-12.4, -44, 1.9], [12.4, -38, 1.9]];
  const dome = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  for (const [x, z, k] of BARS) put(dome, '#f0c079', x, -0.12, z, k, k * 0.26, k * 0.75);
  // ---- torches
  const TORCH = [-5, -14, -25, -38, -54].flatMap((z, i) => [[-10.75, z, i], [10.75, z, i + 0.5]]);
  const pole = merge([
    [new THREE.CylinderGeometry(0.09, 0.12, 2.7, 7), (x, y) => (Math.abs((y + 1.35) % 0.66 - 0.33) < 0.05 ? '#7a4a20' : '#d79a46'), M(0, 1.35, 0)],
    [new THREE.CylinderGeometry(0.3, 0.14, 0.52, 9), (x, y) => (Math.abs(y) < 0.08 ? '#e8b45a' : '#8a5424'), M(0, 2.9, 0)],
  ]);
  for (const [x, z] of TORCH) put(pole, null, x, -0.2, z);
  const drop = new THREE.LatheGeometry([[0, 0], [0.24, 0.1], [0.3, 0.28], [0.21, 0.55], [0.09, 0.8], [0, 1.05]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
  const flameGeo = merge([[drop, (x, y) => mix('#ff5a10', '#ffd040', 1 - y * 1.1)]]);
  const flames = instances(group, flameGeo, new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.9, 1.7, 1.4) }), TORCH.length);

  // ---- surfboards
  const BOARDS = [
    [-11.7, -10.5, '#ff5d73', 0.14, 1.1], [-13.1, -11.2, '#ffb627', -0.06, 1.25], [12.6, -7, '#17c3b2', -0.13, 1.05], [14, -7.6, '#ff6f61', 0.06, 0.95],
    [11.8, -21, '#22b8e0', -0.1, 1.1], [13.1, -21.6, '#ff7ab0', 0.09, 1.25], [-11.8, -32, '#ffb627', 0.12, 1.15], [-13, -32.5, '#8f6bff', -0.06, 1.0],
  ];
  const board = surfboardGeometry(), art = boardDecor();
  for (const [x, z, color, lean, k] of BOARDS) {
    const yaw = -Math.sign(x) * 0.42;
    put(board, color, x, -0.25, z, k, k, k, 0, yaw, lean);
    put(art, null, x, -0.25, z, k, k, k, 0, yaw, lean);
  }
  // ---- flower clumps with split leaves
  const CLUMPS = [[12.2, -3.5], [-12.2, -14.5], [12.4, -17], [-13.6, -8], [-11.8, -27], [11.8, -37], [-11.8, -40], [13, -48], [-12.6, -54], [14, -16]];
  const leaf = leafGeometry();
  CLUMPS.forEach(([x, z], n) => {
    for (let i = 0; i < 7; i++) {
      const size = 1.3 + r() * 0.8;
      put(leaf, null, x + (r() - 0.5) * 0.6, 0.2 + r() * 0.3, z + (r() - 0.5) * 0.8, size, size, size, -1.25, 0, i / 7 * Math.PI * 2 + r() * 0.65);
    }
    const spots = [[0, 1.35, 0.75], [-0.75, 0.75, 0.6], [0.72, 0.8, 0.55], [0.2, 0.55, 0.85], [-0.3, 1.0, 0.35]];
    spots.forEach(([dx, dy, size], i) => {
      const k = size * (0.9 + r() * 0.3);
      put(hibGeo, null, x + dx, dy, z + 0.5 + r() * 0.3 - i * 0.02, k, k, k, (r() - 0.5) * 0.24 - 0.1, -Math.sign(x) * 0.35, r() * 7,
        HIB[(n + i * (i > 2 ? 1 : 0)) % 4]);
    });
  });
  // ---- lei garlands across the runway, hung from bamboo posts
  const LEIS = [[-8, 14.1, 1.7], [-24, 14.2, 2.2], [-44, 15, 2.6]];
  const PER = 78, HALF = 14.2;
  const DRIFT = 46, BURST = 90;
  const DRIFT0 = LEIS.length * PER, BURST0 = DRIFT0 + DRIFT;
  const blooms = instances(group, plumGeo, flowerMat, BURST0 + BURST);
  const leiSet = [];
  LEIS.forEach(([z, y, sag], n) => {
    const colors = [[0, 0, 1, 1], [2, 2, 3, 3], [0, 0, 3, 3]][n];
    for (let i = 0; i < PER; i++) {
      const u = (i + 0.5) / PER, x = (u * 2 - 1) * HALF;
      const hang = Math.sin(u * Math.PI);
      leiSet.push({ x, y: y - hang * sag + (i % 2 ? 0.13 : -0.13), z: z + (i % 3) * 0.14, hang, ph: n * 1.7,
        s: 0.37 + r() * 0.08, roll: r() * 7, rx: (r() - 0.5) * 0.7, ry: (r() - 0.5) * 0.7 });
      blooms.setColorAt(n * PER + i, COL.set(PLUM[colors[(i / 3 | 0) % 4]]));
    }
  });
  const bamboo = new THREE.CylinderGeometry(0.17, 0.22, 1, 8);
  for (const [z, y] of LEIS) for (const s of [-1, 1]) put(bamboo, '#c78c42', s * (HALF + 0.05), (y - 0.3) / 2, z, 1, y + 0.2, 1);
  // ---- honu
  const HONU = [[-11.4, -7, 1.4], [11.7, -12, 1.45], [-11.8, -21, 1.3], [12, -30, 1.4]]
    .map(([x, z, s], i) => ({ x, z, s, p: i * 2.1 + r(), side: Math.sign(x) }));
  const turtleMat = soft('#141c08');
  const shells = instances(group, shellGeometry(), turtleMat, HONU.length);
  const heads = instances(group, headGeometry(), turtleMat, HONU.length);
  const flips = [1, -1].map(side => instances(group, flipperGeometry(side), turtleMat, HONU.length * 2));

  // ---- outrigger canoe out on the water
  put(canoeGeometry(), null, -26, 0.3, -54, 1.3, 1.3, 1.3, 0, -0.22);

  const scenery = new THREE.Mesh(merge(still), bloom(0.2));
  group.add(scenery);

  // ---- blossoms on the breeze
  const driftSet = Array.from({ length: DRIFT }, (_, i) => {
    blooms.setColorAt(DRIFT0 + i, COL.set(PLUM[i % 4]));
    return { x: r() * 44 - 22, y: r() * 15, z: -4 - r() * 36, s: 0.2 + r() * 0.14, p: r() * 7, v: 0.35 + r() * 0.5 };
  });

  // ---- reactions
  const whale = new THREE.Mesh(whaleGeometry(), soft('#0c2236'));
  whale.visible = false;
  whale.frustumCulled = false;
  group.add(whale);
  const splash = droplets(300, i => {
    const second = i >= 150, a = r() * Math.PI * 2, rad = r() * 1.6, up = 3 + r() * r() * 7;
    return { p: [Math.cos(a) * rad + (second ? 3.2 : 0), 0, Math.sin(a) * rad], v: [Math.cos(a) * (0.8 + r() * 2.6), up * (second ? 1.05 : 1), Math.sin(a) * 1.5],
      delay: (second ? 1.75 : 0.05) + r() * 0.2, size: 0.4 + r() * r() * 1.6 };
  }, 520);
  const spray = droplets(360, i => {
    const s = i % 2 ? 1 : -1;
    return { p: [s * (10.6 + r() * 0.5), 1 + r() * 1.5, 1 - r() * 40], v: [-s * r() * 0.5 + s * r() * 1.2, 2.5 + r() * 5, (r() - 0.5) * 1.5],
      delay: r() * 0.5, size: 0.4 + r() * 1.1 };
  }, 330);
  group.add(splash, spray);
  const wave = waveMesh();
  group.add(wave);

  const burstSet = Array.from({ length: BURST }, (_, i) => {
    const s = i % 2 ? 1 : -1;
    blooms.setColorAt(BURST0 + i, COL.set(i % 3 ? PLUM[i % 4] : HIB[i % 4]));
    return { x: s * (11 + r() * 0.8), y: 0.5 + r() * 2, z: -3 - r() * 20, vx: s * (r() * 2.4 - 0.7), vy: 7 + r() * 8, p: r() * 7, s: 0.3 + r() * 0.28, d: r() * 0.35 };
  });

  let whaleAge = 9, whaleSide = 1, whaleSize = 1, burstAge = 9, burstN = BURST, smashAge = 9, passes = 0;

  const tick = (time, dt, fy) => {
    scenery.position.y = fy;

    frondSet.forEach((f, i) => {
      const p = f.p, breeze = Math.sin(time * 1.15 + p.p) * 0.055 + Math.sin(time * 2.3 + f.ph) * 0.025;
      place(fronds, i, p.x + p.lean, fy - 0.15 + p.h, p.z, f.len * p.s, f.len * p.s, f.len * p.s,
        0, f.yaw + Math.sin(time * 0.8 + f.ph) * 0.05, f.pitch + breeze);
    });
    fronds.instanceMatrix.needsUpdate = true;

    TORCH.forEach(([x, z, p], i) => {
      const f = Math.sin(time * 11 + p * 5) * 0.5 + Math.sin(time * 17.3 + p * 3) * 0.5;
      place(flames, i, x, fy + 2.9, z, 1.15 - f * 0.12, 1.1 + f * 0.28, 1.15 - f * 0.12, 0, time + p, Math.sin(time * 4 + p * 7) * 0.14);
    });
    flames.instanceMatrix.needsUpdate = true;

    leiSet.forEach((f, i) => {
      const sw = Math.sin(time * 0.9 + f.ph) * f.hang;
      place(blooms, i, f.x, f.y + fy - 0.72 + Math.abs(sw) * 0.05,  // ends stay on their posts
         f.z + sw * 0.3, f.s, f.s, f.s, f.rx, f.ry, f.roll);
    });

    // honu paddle along, lift their heads now and then, and duck for a smash
    const duck = smashAge < 2.2 ? Math.min(1, smashAge * 5, (2.2 - smashAge) * 2.5) : 0;
    HONU.forEach((h, i) => {
      const t = time * 0.34 + h.p;
      const x = h.x + Math.sin(t * 0.7) * 0.25 * h.side, z = h.z + Math.sin(t) * 1.6;
      // heading swings between facing the runway and facing the camera
      const yaw = -Math.PI / 2 + h.side * (-0.55 - 0.25 * Math.cos(t));
      const c = Math.cos(yaw), s = Math.sin(yaw), k = h.s;
      const y = fy + 0.3 + Math.sin(time * 1.7 + h.p) * 0.07 - duck * 0.75;
      const peek = Math.max(0, Math.sin(time * 0.75 + h.p * 2));
      const at = (lx, lz) => [x + (lx * c + lz * s) * k, z + (-lx * s + lz * c) * k];
      place(shells, i, x, y, z, k, k, k, 0, yaw, 0);
      const [hx, hz] = at(0.82 - duck * 0.5, 0);
      place(heads, i, hx, y + 0.04 + peek * 0.22 * k, hz, k, k, k, 0, yaw, peek * 0.38);
      const stroke = Math.sin(time * 2.2 + h.p);
      for (let j = 0; j < 4; j++) {
        const m = j % 2 ? -1 : 1, front = j < 2;
        const [fx, fz] = at(front ? 0.55 : -0.8, m * (front ? 0.62 : 0.45));
        const size = k * (front ? 1 : 0.6);
        place(flips[j % 2], i * 2 + (j >> 1), fx, y + 0.1, fz, size, size, size,
          -m * (0.1 + stroke * 0.22), yaw + m * ((front ? 0.25 : 0.7) + stroke * 0.3), 0);
      }
    });
    shells.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    for (const f of flips) f.instanceMatrix.needsUpdate = true;

    driftSet.forEach((b, i) => {
      const y = fy + 0.5 + ((b.y - time * b.v) % 15 + 15) % 15;
      const x = ((b.x + time * 0.55 + Math.sin(time * 0.8 + b.p) * 0.9 + 22) % 44 + 44) % 44 - 22;
      place(blooms, DRIFT0 + i, x, y, b.z, b.s, b.s, b.s, Math.sin(time * 1.3 + b.p) * 0.9, Math.sin(time + b.p) * 0.9, time * 0.6 + b.p);
    });

    // the humpback leaps, twists and falls back
    if (whaleAge < 3.6) {
      whaleAge += dt;
      const u = Math.max(0, Math.min(1, whaleAge / 2.3)), s = whaleSide, k = whaleSize;
      const wx = s * 11.8, wz = -34;
      whale.visible = whaleAge > 0 && u < 1;
      const up = Math.sin(u * Math.PI);
      whale.position.set(wx - s * (u * 3.4 - 0.4), fy - 4.6 * k + Math.pow(up, 0.7) * 11.5 * k, wz);
      // yaw turns it to face inward, then it tips from nose-up to its back
      whale.rotation.set(0, s > 0 ? Math.PI + 0.25 : -0.25, 1.38 - u * u * 1.5, 'YZX');
      whale.rotateX(u * u * 2.1);
      whale.scale.setScalar(1.12 * k);
      splash.visible = whaleAge > 0;
      splash.material.uniforms.uAge.value = whaleAge;
      splash.material.uniforms.uScale.value = k;
      splash.material.uniforms.uOrigin.value.set(wx, fy, wz + 1);
      splash.scale.x = 1;
      if (whaleAge >= 3.6) whale.visible = splash.visible = false;
    }
    if (burstAge < 9) burstAge += dt;
    burstSet.forEach((b, i) => {
      const a = Math.max(0, burstAge - b.d), shown = burstAge < 2.8 && i < burstN && a > 0;
      const k = shown ? b.s * Math.min(1, a * 6) * Math.min(1, (2.8 - burstAge) * 2) : 0;
      const fall = 1 - Math.exp(-a * 1.9);
      place(blooms, BURST0 + i, b.x + b.vx * fall * 1.3 + Math.sin(a * 4 + b.p) * 0.2, fy + b.y + b.vy * fall - a * a * 1.1, b.z, k, k, k,
        Math.sin(a * 3 + b.p), Math.cos(a * 2 + b.p), a * 2.4 + b.p);
    });
    blooms.instanceMatrix.needsUpdate = true;
    if (smashAge < 2.4) {
      smashAge += dt;
      const on = smashAge < 2.4;
      wave.visible = spray.visible = on;
      wave.material.uniforms.uRise.value = Math.max(0, Math.sin(Math.min(1, smashAge / 2.2) * Math.PI));
      wave.material.uniforms.uAge.value = smashAge;
      wave.material.uniforms.uFloorY.value = fy;
      spray.material.uniforms.uAge.value = smashAge - 0.2;
      spray.material.uniforms.uOrigin.value.set(0, fy, 0);
    }
  };

  const react = (kind, stars = 1) => {
    if (kind === 'pass') {
      const n = Math.max(1, Math.min(3, stars));
      whaleSide = passes++ % 2 ? 1 : -1;
      whaleSize = [0.78, 1, 1.22][n - 1];
      burstN = [36, 60, BURST][n - 1];
      whaleAge = -0.8;   // rises as the confetti falls
      burstAge = 0;
    } else if (kind === 'smash') {
      smashAge = 0;
    }
  };

  return { tick, react };
}

export default {
  id: 'hawaii', name: 'Hawaiʻi', emoji: '🌺',
  colors: { bg: '#093a52', a: '#ff7a68', b: '#34e3cf', c: '#ffd24a' },
  // horizon shows below the skyline, where the sea meets the air
  horizon: '#4e9db4', zenith: '#4fa9c0', floor: '#e0aa6a', fog: '#74aebb',
  beam: ['#ffd9a0', '#ff9fb0'], beamGain: 0.07, hemi: ['#fff1dc', '#5f8f96'],
  skyLib: SKY_LIB, sky: SKY, groundLib: GROUND_LIB, ground: GROUND,
  paint, build,
};
