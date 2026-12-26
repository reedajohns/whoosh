// K-Pop Hunters: a night concert over a lantern-lit city, under a shield of woven light.
// All designs here are original.

const BPM = 128;

// ---- shared GLSL ------------------------------------------------------

// The magic shield: two families of fine threads that cross into a net, with a
// scalloped lower hem. It is highest and faintest in the middle, behind the player.
const SHIELD = `
vec3 hunters_thread(float k, vec3 A, vec3 B, vec3 C){
  k = fract(k)*3.0;
  return k < 1.0 ? mix(A, B, k) : k < 2.0 ? mix(B, C, k-1.0) : mix(C, A, k-2.0);
}
vec3 hunters_shield(vec2 sp, float t, vec3 A, vec3 B, vec3 C){
  float az = sp.x, el = sp.y;
  float wob = 0.0045*sin(az*13.0 - t*1.3) + 0.0025*sin(az*29.0 + el*17.0 + t*0.9);
  float hem = 0.150 - 0.17*az*az + wob;
  float e = el - hem + 0.020*abs(sin(az*14.0));
  if (e < -0.04) return vec3(0.0);
  float calm = mix(0.22, 1.0, smoothstep(0.12, 0.48, abs(az)));
  float y = el + wob*1.7;
  // the net is woven around a point below the stage, so it curves like a dome
  vec2 q = vec2(az, y + 0.42);
  float ang = atan(q.x, q.y), rad = length(q);
  float bend = 0.10*sin(ang*9.0 + rad*14.0) + 0.06*sin(ang*21.0 - rad*11.0 + t*0.4);
  float s1 = ang*6.4 + rad*9.5 + bend, s2 = ang*6.4 - rad*9.5 - bend*0.8;
  float d1 = abs(fract(s1) - 0.5)/13.8, d2 = abs(fract(s2) - 0.5)/13.8;
  float l1 = exp(-d1*d1*1100000.0) + 0.14*exp(-d1*250.0);
  float l2 = exp(-d2*d2*1100000.0) + 0.14*exp(-d2*250.0);
  float g1 = 0.55 + 0.75*pow(0.5+0.5*sin(y*60.0 - t*2.2 + floor(s1)*2.4), 6.0);
  float g2 = 0.55 + 0.75*pow(0.5+0.5*sin(y*55.0 - t*1.8 + floor(s2)*1.7), 6.0);
  float inside = smoothstep(0.0, 0.025, e);
  vec3 col = hunters_thread(az*0.75 - t*0.04, A, B, C)*l1*g1*0.55
           + hunters_thread(az*0.75 + 0.45 + t*0.03, A, B, C)*l2*g2*0.55;
  // bright beads where two threads tie
  float knot = exp(-(d1*d1 + d2*d2)*260000.0);
  col += vec3(1.0, 0.92, 0.85)*knot*(0.45 + 0.9*pow(0.5+0.5*sin(t*2.6 + floor(s1)*7.0 + floor(s2)*3.0), 4.0));
  col *= inside*(1.0 - 0.55*smoothstep(0.04, 0.17, e));
  // the hem: a doubled cord of light
  float h = exp(-e*e*260000.0) + 0.45*exp(-(e-0.009)*(e-0.009)*400000.0) + 0.14*exp(-abs(e)*140.0);
  col += hunters_thread(az*0.9 - t*0.06 + 0.1, A, B, C)*h*0.95;
  return col*calm;
}
`;

const SKY_LIB = SHIELD + `
// one row of city blocks: x = lit window, y = inside the silhouette
vec2 hunters_city(vec2 sp, float n, float base, float amp, float seed, float t){
  float u = sp.x*n + seed, id = floor(u), f = fract(u);
  float h = base + amp*h21(vec2(id, seed));
  float cap = h21(vec2(id, seed+2.0));
  if (cap > 0.7) h += 0.006*step(0.3, f)*step(f, 0.7);
  float inb = step(sp.y, h) * step(0.06, f);
  vec2 w = vec2(sp.x*260.0, sp.y*300.0), c = floor(w), q = fract(w);
  float on = step(0.70, h21(c + seed)) * step(0.25, q.x)*step(q.x, 0.8) * step(0.3, q.y)*step(q.y, 0.75);
  on *= 0.65 + 0.35*sin(t*1.4 + h21(c)*40.0);
  return vec2(on * step(sp.y, h - 0.005), inb);
}
`;

const SKY = `
    col = mix(uHorizon, uZenith, smoothstep(0.0, 0.22, el));
    col = mix(col, vec3(0.012,0.012,0.09), smoothstep(0.18, 0.4, el));
    float hz_n = vn(sp*vec2(5.0, 14.0) + vec2(uTime*0.01, 0.0))*0.65 + vn(sp*vec2(13.0, 36.0))*0.35;
    col += vec3(0.16, 0.03, 0.24) * smoothstep(0.45, 0.85, hz_n) * smoothstep(0.02, 0.1, el);
    col += uA * 0.20 * exp(-abs(el - 0.035)*24.0);
    col += vec3(stars(sp*95.0, 0.055, uTime)) * smoothstep(0.07, 0.16, el) * 0.9;
    // a big soft moon
    vec2 m = sp - vec2(-0.355, 0.168);
    float mr = length(m);
    col += vec3(0.75, 0.45, 0.95) * (exp(-mr*15.0)*0.24 + exp(-mr*48.0)*0.1);
    float disc = smoothstep(0.066, 0.0625, mr);
    if (disc > 0.0) {
      float craters = vn(m*55.0 + 3.0)*0.65 + vn(m*140.0)*0.35;
      vec3 face = mix(vec3(0.98, 0.86, 0.82), vec3(0.62, 0.48, 0.74), smoothstep(0.45, 0.75, craters)*0.7);
      face *= 1.0 - 0.28*smoothstep(0.02, 0.068, length(m - vec2(-0.016, 0.016)));
      col = mix(col, face*0.84, disc);
    }
    vec3 net = hunters_shield(sp, uTime, uA, uB, uC);
    col = col*(1.0 - 0.6*disc*clamp(net.r+net.g+net.b, 0.0, 1.0)) + net*(1.0 - 0.55*disc);
    // far mountains
    float mt = 0.032 + 0.022*vn(vec2(az*7.0 + 2.0, 0.5)) + 0.006*vn(vec2(az*30.0, 1.5));
    if (el < mt) col = mix(vec3(0.13,0.035,0.25), vec3(0.24,0.07,0.36), smoothstep(mt-0.02, mt, el));
    // far city
    vec2 c1 = hunters_city(sp, 58.0, 0.016, 0.026, 5.0, uTime);
    col = mix(col, vec3(0.10,0.028,0.21), c1.y);
    col += c1.x*c1.y * mix(vec3(0.9,0.5,0.95), vec3(0.35,0.75,0.95), h21(floor(sp*90.0))) * 0.55;
    // the hill and its needle tower
    float tx = az - 0.262;
    float hill = 0.078*exp(-tx*tx*70.0) + 0.004*vn(vec2(az*90.0, 3.0)) - 0.006;
    if (el < hill) {
      col = mix(vec3(0.045,0.014,0.13), vec3(0.16,0.05,0.28), smoothstep(hill-0.012, hill, el));
      vec2 hc = floor(sp*vec2(230.0, 280.0));
      col += step(0.955, h21(hc)) * vec3(1.0,0.7,0.4) * 0.6 * step(el, hill - 0.008);
    }
    float ax = abs(tx);
    float shaft = step(ax, 0.0042 - 0.012*max(0.0, el-0.07)) * step(0.064, el) * step(el, 0.158);
    float pod = max(step(length(vec2(tx*1.0, (el-0.158)*1.9)), 0.019), step(ax, 0.010)*step(0.166, el)*step(el, 0.178));
    float needle = step(ax, 0.0014) * step(0.17, el) * step(el, 0.222);
    float tower = max(max(shaft, pod), needle);
    col = mix(col, vec3(0.26,0.11,0.45), tower);
    col += tower * step(abs(el-0.158), 0.0024) * uB * 1.5;
    col += tower * step(abs(el-0.149), 0.0016) * uA * 1.3;
    col += shaft * uA * 0.35 * step(0.6, fract(el*95.0 - uTime*0.8));
    col += uB * exp(-length(vec2(tx, el-0.158))*70.0) * 0.22;
    col += vec3(1.6,0.35,0.55) * exp(-length(vec2(tx, el-0.224))*420.0) * (0.6+0.4*sin(uTime*3.0));
    // near city
    vec2 c2 = hunters_city(sp, 31.0, 0.004, 0.022 + 0.016*smoothstep(0.2, 0.55, abs(az)), 11.0, uTime);
    col = mix(col, vec3(0.032,0.008,0.085), c2.y);
    col += c2.x*c2.y * mix(vec3(1.0,0.72,0.35), vec3(1.0,0.45,0.75), h21(floor(sp*70.0))) * 0.75;
`;

const GROUND = `
    float beat = uTime*${(BPM / 60).toFixed(5)};
    float kick = exp(-fract(beat)*3.5);
    col = uFloor;
    float ax = abs(x);
    if (road > 0.5) {
      // equaliser bars that grow in from both edges; the middle stays dark and calm
      float rz = z/1.5, row = floor(rz), fz = fract(rz);
      float side = x < 0.0 ? 0.0 : 37.0;
      float st = beat*2.0, k = floor(st);
      float lv = mix(h21(vec2(row + side, k)), h21(vec2(row + side, k+1.0)), smoothstep(0.0, 0.7, fract(st)));
      float wave = 0.5 + 0.5*sin(row*0.55 + beat*1.5708);
      float len = 0.55 + 3.4*lv*lv + 1.3*wave;
      float inward = 9.12 - ax, seg = inward/0.6, si = floor(seg), sf = fract(seg);
      float aaz = fwidth(rz)*1.2 + 0.001, aax = fwidth(seg) + 0.001;
      float led = smoothstep(0.14-aaz, 0.14+aaz, fz)*smoothstep(0.86+aaz, 0.86-aaz, fz)
                * smoothstep(0.10-aax, 0.10+aax, sf)*smoothstep(0.90+aax, 0.90-aax, sf);
      float u = clamp(si*0.6/5.2, 0.0, 1.0);
      vec3 lc = u < 0.5 ? mix(uB, uA, u*2.0) : mix(uA, uC, u*2.0 - 1.0);
      float lit = step(0.0, si) * step(si*0.6, len);
      float tip = lit * step(len, si*0.6 + 0.6);
      float soften = 1.0 - 0.55*smoothstep(25.0, 60.0, -z);
      col += lc * led * (lit*(0.30 + 0.20*kick) + tip*0.75 + 0.018*step(0.0, si)*step(si, 8.0)) * soften;
      // diamonds of light travelling away from the players on every bar
      float dp = fract((-z + ax*1.1)/11.0 - beat*0.25);
      float ring = exp(-pow((dp-0.5)*26.0, 2.0)) + 0.35*exp(-pow((dp-0.58)*40.0, 2.0));
      col += mix(uA, uB, step(0.5, fract((-z + ax*1.1)/22.0 - beat*0.125))) * ring * 0.20 * smoothstep(5.4, 3.0, ax);
      // glossy tile seams and soft reflections of the lights overhead
      float seam = max(gridLine(x/3.0, 0.006), gridLine(z/3.0, 0.006));
      col += vec3(0.10,0.05,0.22)*seam*smoothstep(55.0, 10.0, -z);
      float gl = vn(vec2(x*1.3, z*0.07 + uTime*0.12));
      col += mix(uA, uB, vn(vec2(x*0.35, 2.0))) * smoothstep(0.55, 0.95, gl) * 0.07 * smoothstep(2.0, -12.0, z);
      alpha = 0.86;
    } else {
      col = vec3(0.018,0.007,0.05);
      vec2 g = vec2(x, z)*1.1, id = floor(g);
      float dot_ = smoothstep(0.2, 0.05, length(fract(g)-0.5)) * step(0.86, h21(id));
      col += mix(uA, uB, step(0.5, h21(id+3.0))) * dot_ * (0.15 + 0.35*kick) * smoothstep(60.0, 20.0, -z);
      col += uA*0.10*smoothstep(11.0, 9.4, ax)*(0.7 + 0.3*kick);
      alpha = 0.95;
    }
`;

// ---- foam wall art ----------------------------------------------------

function paint(g, W, H, t, r, kit) {
  const TAU = Math.PI * 2;
  kit.base(g, W, H, '#4b249a', '#1f0d4d');
  // soft colour clouds
  for (const [x, y, rad, col] of [[0.12, 0.2, 0.34, '255,70,180'], [0.86, 0.8, 0.36, '60,220,255'], [0.55, 0.1, 0.3, '150,90,255'], [0.3, 0.95, 0.3, '255,80,190']]) {
    const gr = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, rad * W);
    gr.addColorStop(0, `rgba(${col},0.34)`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  // bold slashes, pink and cyan
  const slash = (x, w, col) => {
    g.fillStyle = col; g.beginPath();
    g.moveTo(x + w, 0); g.lineTo(x + w * 1.55, 0); g.lineTo(x - H * 0.55 + w * 0.3, H); g.lineTo(x - H * 0.55, H); g.fill();
  };
  slash(W * 0.22, 74, 'rgba(255,63,180,0.55)'); slash(W * 0.22 + 138, 18, 'rgba(255,215,106,0.55)');
  slash(W * 0.93, 80, 'rgba(60,215,255,0.46)'); slash(W * 0.93 + 148, 18, 'rgba(255,255,255,0.28)');
  // ribbons of light
  g.lineCap = 'round';
  const ribbon = (y, amp, phase, col) => {
    for (const [lw, a] of [[34, 0.12], [14, 0.3], [4, 0.85]]) {
      g.strokeStyle = `rgba(${col},${a})`; g.lineWidth = lw; g.beginPath();
      for (let x = -20; x <= W + 20; x += 16) {
        const u = x / W;
        g.lineTo(x, y * H + Math.sin(u * TAU * 1.3 + phase) * amp + Math.sin(u * TAU * 2.9 + phase * 2) * amp * 0.3);
      }
      g.stroke();
    }
  };
  ribbon(0.27, 46, 0.6, '255,110,205');
  ribbon(0.72, 54, 3.4, '105,230,255');
  ribbon(0.80, 36, 4.6, '255,220,130');
  // glitter
  for (let i = 0; i < 900; i++) {
    g.fillStyle = ['rgba(255,255,255,0.5)', 'rgba(255,150,220,0.55)', 'rgba(140,235,255,0.55)', 'rgba(255,225,140,0.5)'][i % 4];
    const s = 1.5 + r() * 2.6;
    g.fillRect(r() * W, r() * H, s, s);
  }
  // scattered motifs on a jittered grid, so they never pile up
  const moon = (s, col) => {
    g.fillStyle = col; g.beginPath();
    g.arc(0, 0, s, Math.PI * 0.32, Math.PI * 1.68);
    g.bezierCurveTo(-s * 0.35, -s * 0.55, -s * 0.35, s * 0.55, Math.cos(Math.PI * 0.32) * s, Math.sin(Math.PI * 0.32) * s);
    g.fill();
  };
  const note = (s, col) => {
    g.fillStyle = g.strokeStyle = col; g.lineWidth = s * 0.17;
    const head = (x, y) => { g.beginPath(); g.ellipse(x, y, s * 0.34, s * 0.25, -0.4, 0, TAU); g.fill(); };
    head(-s * 0.42, s * 0.55); head(s * 0.5, s * 0.38);
    g.beginPath(); g.moveTo(-s * 0.13, s * 0.5); g.lineTo(-s * 0.13, -s * 0.5); g.lineTo(s * 0.79, -s * 0.68); g.lineTo(s * 0.79, s * 0.34); g.stroke();
    g.lineWidth = s * 0.3; g.beginPath(); g.moveTo(-s * 0.13, -s * 0.46); g.lineTo(s * 0.79, -s * 0.64); g.stroke();
  };
  const twinkle = (s, col) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, -s);
    for (const [x, y] of [[s, 0], [0, s], [-s, 0], [0, -s]]) g.quadraticCurveTo(0, 0, x, y);
    g.fill();
  };
  const heart = (s, col) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, s * 0.8);
    g.bezierCurveTo(-s * 1.3, -s * 0.1, -s * 0.65, -s, 0, -s * 0.35);
    g.bezierCurveTo(s * 0.65, -s, s * 1.3, -s * 0.1, 0, s * 0.8);
    g.fill();
  };
  const cols = ['#ff6cc4', '#6fe6ff', '#ffd76a', '#e9ddff'];
  const nx = 8, ny = 4;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = (i + j * 3) % 5, col = cols[(i * 3 + j) % 4];
    g.save();
    g.translate((i + 0.5 + (r() - 0.5) * 0.6) * W / nx, (j + 0.5 + (r() - 0.5) * 0.55) * H / ny);
    g.rotate((r() - 0.5) * 0.7);
    g.shadowColor = col; g.shadowBlur = 14;
    const s = 17 + r() * 13;
    if (k === 0) moon(s * 1.15, '#ffe39a');
    else if (k === 1) note(s, col);
    else if (k === 2) twinkle(s * 1.1, col);
    else if (k === 3) kit.star(g, 0, 0, s * 0.8, col, 0);
    else heart(s * 0.85, col);
    g.restore();
  }
  kit.border(g, W, H, ['#ff4fb8', '#8ff0ff']);
}

// ---- scenery shaders --------------------------------------------------

// distance haze shared by all the scenery
const HAZE = 'vec3 haze(vec3 c, float depth){ return mix(c, vec3(0.052,0.010,0.135), smoothstep(30.0, 115.0, depth)*0.86); }';

const BUILDING_V = `
attribute vec3 color; attribute vec4 extra;   // extra: glow, pattern, u, v
varying vec3 vC, vN; varying vec4 vE; varying float vD, vY;
void main(){
  vC = color; vE = extra; vN = normal; vY = position.y;
  vec4 w = modelMatrix*vec4(position,1.0);
  vD = -w.z;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
const BUILDING_F = `
uniform float uTime, uFlicker;
varying vec3 vC, vN; varying vec4 vE; varying float vD, vY;
${HAZE}
void main(){
  vec3 n = normalize(vN);
  float up = max(n.y, 0.0), front = max(n.z, 0.0), side = abs(n.x);
  vec3 col = vC*(0.42 + 0.55*up + 0.34*front + 0.18*side);
  col += vec3(0.07,0.015,0.13)*(1.0-up);
  if (vE.y > 0.5 && vE.y < 1.5) {                 // rows of curved roof tiles
    float f = fract(vE.z*2.1);
    float rib = 1.0 - abs(f-0.5)*2.0;
    col *= 0.55 + 0.9*smoothstep(0.1, 0.9, rib);
    col *= 0.82 + 0.18*step(0.18, fract(vE.w*6.0));
    col += vec3(0.20,0.05,0.34)*(1.0 - vE.w)*rib;
  } else if (vE.y > 1.5) {                        // paper lattice windows
    vec2 g = vec2(vE.z*1.05, vE.w);
    vec2 f = fract(g);
    float pane = step(0.14, f.x)*step(f.x, 0.86)*step(0.14, vE.w)*step(vE.w, 0.86);
    float bars = max(step(abs(f.x-0.5), 0.035), step(abs(fract(vE.w*3.2)-0.5), 0.07));
    float warm = 0.75 + 0.25*sin(floor(g.x)*5.3 + uTime*0.7);
    vec3 lamp = mix(vec3(1.0,0.42,0.40), vec3(1.0,0.74,0.36), fract(floor(g.x)*0.37))*warm;
    col = mix(col, lamp*(1.0 - 0.6*bars)*uFlicker, pane);
  }
  col += vC*vE.x*uFlicker;
  gl_FragColor = vec4(haze(col, vD), 1.0);
}`;

const CROWD_V = `
attribute vec4 seat; attribute vec2 fan;   // seat: x, riser height, z, side    fan: phase, shade
uniform float uTime, uFloorY, uJump, uStick;
uniform vec3 uCols[4];
varying vec3 vC; varying float vD, vH;
void main(){
  float beat = uTime*${(BPM / 60).toFixed(5)};
  float hop = pow(abs(sin(beat*3.14159 + fan.x*0.5)), 2.0)*0.12;
  hop += uJump*abs(sin(uTime*7.5 + fan.x))*1.15;
  vec3 p = position;
  vec3 base = vec3(seat.x, uFloorY + seat.y + hop, seat.z);
  if (uStick > 0.5) {
    // the whole crowd swings together, one swing per beat
    float a = sin(beat*3.14159 + seat.z*0.11)*0.55 + uJump*sin(uTime*9.0 + seat.z)*0.3;
    float c = cos(a), s = sin(a);
    p.xy = vec2(p.x*c + p.y*s, -p.x*s + p.y*c);
    base += vec3(-seat.w*0.30, 1.28, 0.25);
    float wave = beat*0.25 - seat.z*0.028;
    int k = int(mod(floor(wave), 4.0));
    vec3 from = uCols[int(mod(float(k+3), 4.0))];
    vC = mix(from, uCols[k], smoothstep(0.0, 0.18, fract(wave))) * (1.25 + 0.45*exp(-fract(beat)*4.0) + uJump);
    vH = 1.0;
  } else {
    vH = position.y;
    vC = mix(vec3(0.030,0.008,0.085), vec3(0.075,0.018,0.17), fan.y);
  }
  vec4 w = vec4(base + p, 1.0);
  vD = -w.z;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
const CROWD_F = `
uniform float uStick;
varying vec3 vC; varying float vD, vH;
${HAZE}
void main(){
  vec3 col = vC;
  if (uStick < 0.5) col += vec3(0.20,0.05,0.34)*smoothstep(0.75, 1.3, vH);
  gl_FragColor = vec4(haze(col, vD), 1.0);
}`;

const LANTERN_V = `
attribute vec3 color; attribute float glowK;
attribute vec4 at;   // hanging point and size
uniform float uTime, uFloorY, uBright;
varying vec3 vC; varying float vD;
void main(){
  float a = sin(uTime*1.7 + at.x*1.3 + at.z*0.7)*0.11;
  vec3 p = position*at.w;
  float c = cos(a), s = sin(a);
  p.xy = vec2(p.x*c - p.y*s, p.x*s + p.y*c);
  vec3 wp = p + vec3(at.x, uFloorY + at.y, at.z);
  vec3 tint = fract(at.x*0.71 + at.z*0.37) < 0.5 ? vec3(1.0,0.20,0.34) : vec3(1.0,0.55,0.20);
  float side = 0.55 + 0.45*max(0.0, dot(normalize(normal), normalize(vec3(-0.3,0.2,1.0))));
  vC = glowK > 0.5 ? tint*side*(1.35 + 0.25*sin(uTime*3.0 + at.z))*uBright + vec3(0.35,0.2,0.08)*pow(side, 4.0) : color;
  vD = -wp.z;
  gl_Position = projectionMatrix*viewMatrix*vec4(wp, 1.0);
}`;
const PLAIN_F = `
varying vec3 vC; varying float vD;
${HAZE}
void main(){ gl_FragColor = vec4(haze(vC, vD), 1.0); }`;

const SCREEN_V = `
attribute float kind;
uniform float uFloorY;
varying vec2 vUv; varying float vK, vD;
void main(){
  vUv = uv; vK = kind;
  vec4 w = modelMatrix*instanceMatrix*vec4(position,1.0);
  w.y += uFloorY;
  vD = -w.z;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
const SCREEN_F = `
uniform float uTime, uFlicker, uCheer; uniform vec3 uA, uB, uC;
varying vec2 vUv; varying float vK, vD;
${HAZE}
float heart(vec2 p){ p.x = abs(p.x); p.y += 0.25;
  vec2 q = vec2(p.x, p.y - sqrt(p.x)*0.62); return length(q) - 0.5; }
void main(){
  float beat = uTime*${(BPM / 60).toFixed(5)};
  vec2 uv = vUv, p = (uv - 0.5)*vec2(1.0, 1.9);
  vec3 col = mix(vec3(0.07,0.01,0.20), vec3(0.20,0.02,0.30), uv.y);
  float k = mod(vK + floor(beat/16.0), 3.0);
  if (uCheer > 0.5) k = 1.0;
  if (k < 0.5) {                       // equaliser
    float c = floor(uv.x*7.0);
    float lv = 0.2 + 0.65*abs(sin(beat*1.6 + c*2.1)*sin(beat*0.7 + c*5.0));
    float on = step(uv.y, lv) * step(0.18, fract(uv.x*7.0)) * step(0.25, fract(uv.y*18.0));
    col = mix(col, mix(uB, mix(uA, uC, smoothstep(0.55, 0.85, uv.y)), smoothstep(0.15, 0.55, uv.y))*1.15, on);
  } else if (k < 1.5) {                // beating hearts
    float d = heart(p*(2.7 - 0.3*exp(-fract(beat)*4.0)));
    float rings = step(0.55, fract(d*2.2 - beat));
    col = mix(col, mix(uA, uB, rings)*0.34, step(0.0, d));
    col = mix(col, uA*1.35, smoothstep(0.03, -0.03, d));
    col = mix(col, vec3(1.3,1.0,1.2), smoothstep(0.06, 0.0, abs(d+0.02)));
  } else {                             // spinning light burst with a crescent
    float a = atan(p.y, p.x), r = length(p);
    col = mix(col, mix(uA, uB, 0.5 + 0.5*sin(r*9.0 - beat*3.14))*0.75, step(0.0, sin(a*10.0 + beat*1.2)));
    float moon = step(length(p), 0.27) * step(0.23, length(p - vec2(0.13, 0.08)));
    col = mix(col, vec3(0.08,0.01,0.2), smoothstep(0.38, 0.30, r));
    col = mix(col, uC*1.4, moon);
  }
  vec2 led = fract(uv*vec2(30.0, 57.0)) - 0.5;
  col *= 1.0 - 0.35*smoothstep(0.3, 0.5, max(abs(led.x), abs(led.y)));
  float frame = step(0.46, abs(uv.x-0.5)) + step(0.478, abs(uv.y-0.5));
  col = mix(col, mix(uA, uB, 0.5+0.5*sin(uv.y*6.0 - beat*2.0))*1.7, min(frame, 1.0));
  gl_FragColor = vec4(haze(col*uFlicker, vD), 1.0);
}`;

const LASER_V = `
attribute vec4 src;   // source point and fan position
attribute float tone;
uniform float uTime, uBoost; uniform vec3 uA, uB, uC;
varying vec3 vC; varying vec2 vUv;
void main(){
  float beat = uTime*${(BPM / 60).toFixed(5)};
  float side = sign(src.x);
  float open = 0.075 + 0.045*sin(beat*0.3927 + side) + uBoost*0.05;
  float a = side*(0.20 + 0.14*sin(uTime*0.31 + src.z*0.1)) + src.w*open;
  vec2 dir = vec2(sin(a), cos(a)), nrm = vec2(dir.y, -dir.x);
  float len = position.y*62.0;
  vec3 p = src.xyz + vec3(dir*len + nrm*position.x*(0.05 + position.y*0.5), 0.0);
  vC = tone < 0.5 ? uA : tone < 1.5 ? uB : uC;
  vC *= (0.20 + 0.10*exp(-fract(beat)*3.0))*(1.0 + uBoost*1.6);
  vUv = vec2(position.x, position.y);
  gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.0);
}`;
const LASER_F = `
varying vec3 vC; varying vec2 vUv;
void main(){
  float across = 1.0 - abs(vUv.x)*2.0;
  float k = (across*across*0.55 + smoothstep(0.72, 1.0, across)) * (1.0 - vUv.y) * smoothstep(0.0, 0.03, vUv.y);
  gl_FragColor = vec4(vC*k, 1.0);
}`;

const IMP_V = `
attribute vec3 color; attribute float glowK;
varying vec3 vC, vN, vV; varying float vG, vD, vY;
void main(){
  vC = color; vG = glowK; vY = position.y;
  vec4 w = modelMatrix*instanceMatrix*vec4(position,1.0);
  vN = normalize(mat3(instanceMatrix)*normal);
  vV = cameraPosition - w.xyz;
  vD = -w.z;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
const IMP_F = `
varying vec3 vC, vN, vV; varying float vG, vD, vY;
${HAZE}
void main(){
  vec3 n = normalize(vN), v = normalize(vV);
  vec3 col = vC;
  if (vG < 0.01) {
    float key = max(0.0, dot(n, normalize(vec3(-0.35, 0.75, 0.55))));
    float rim = pow(1.0 - max(0.0, dot(n, v)), 2.2);
    col *= 0.55 + 0.7*key + 0.15*max(0.0, vY);
    col += rim*mix(vec3(0.95,0.25,0.85), vec3(0.3,0.8,1.0), smoothstep(-0.3, 0.5, n.x))*0.85;
  } else col *= vG;
  gl_FragColor = vec4(haze(col, vD*0.6), 1.0);
}`;

const BURST_V = `
attribute vec4 seed; attribute float who;
uniform vec4 uImp[24];   // position and pop time
uniform float uTime, uScale;
uniform vec3 uA, uB, uC;
varying vec3 vC; varying float vA, vShape, vSpin;
void main(){
  vec4 im = uImp[int(who)];
  float age = uTime - im.w;
  float life = 1.1 + seed.w*0.8;
  if (age < 0.0 || age > life) { gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; return; }
  float k = age/life;
  float ang = seed.x*6.2832, spd = 1.2 + seed.y*2.6;
  float go = 1.0 - exp(-age*3.2);
  vec3 p = im.xyz + vec3(cos(ang)*spd*go, sin(ang)*spd*go + age*age*0.9, (seed.z-0.5)*1.5*go);
  vec4 mv = viewMatrix*vec4(p,1.0);
  gl_Position = projectionMatrix*mv;
  vShape = step(0.55, seed.w);
  vSpin = (seed.z-0.5)*0.8*sin(age*5.0);
  float size = (vShape > 0.5 ? 0.62 : 0.72) * (0.55 + seed.y*0.7) * min(1.0, age*9.0);
  gl_PointSize = size*uScale / -mv.z;
  vC = vShape > 0.5 ? mix(uA, vec3(1.0,0.55,0.8), seed.z)*1.35 : (seed.x < 0.33 ? uB : seed.x < 0.66 ? uC : vec3(1.0))*1.7;
  vA = 1.0 - smoothstep(0.6, 1.0, k);
}`;
const BURST_F = `
varying vec3 vC; varying float vA, vShape, vSpin;
void main(){
  vec2 p = (gl_PointCoord - 0.5)*2.0; p.y = -p.y;
  float c = cos(vSpin), s = sin(vSpin); p = mat2(c, -s, s, c)*p;
  float m;
  if (vShape > 0.5) {
    vec2 q = p*1.25; q.x = abs(q.x); q.y += 0.12;
    m = smoothstep(0.08, -0.04, length(vec2(q.x, q.y - sqrt(q.x)*0.62)) - 0.58);
  } else {
    float d = sqrt(abs(p.x)) + sqrt(abs(p.y));
    m = smoothstep(1.05, 0.8, d);
  }
  if (m*vA < 0.02) discard;
  gl_FragColor = vec4(vC, m*vA);
}`;

const WAVE_V = 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }';
// a ring of extra light that runs out across the shield
const SKY_WAVE_F = `
uniform float uAge, uTime; uniform vec3 uA, uB, uC;
varying vec3 vW;
${SHIELD}
void main(){
  vec3 d = normalize(vW - cameraPosition);
  vec2 sp = vec2(atan(d.x, -d.z), d.y);
  float r = length(vec2(sp.x, (sp.y - 0.08)*1.7));
  float off = r - uAge*0.62;
  float band = exp(-off*off*170.0) + 0.45*exp(-(off+0.13)*(off+0.13)*300.0);
  if (band < 0.02) discard;
  float fade = 1.0 - smoothstep(0.9, 1.45, uAge);
  vec3 col = hunters_shield(sp, uTime, uA, uB, uC)*1.5;
  col += hunters_thread(r*2.2 - uTime*0.2, uA, uB, uC)*0.16*smoothstep(0.05, 0.14, sp.y);
  gl_FragColor = vec4(col*band*fade, 1.0);
}`;
// the same ring running down the runway
const ROAD_WAVE_F = `
uniform float uAge; uniform vec3 uA, uB, uC;
varying vec3 vW;
void main(){
  float d = -vW.z + abs(vW.x)*0.7 - (uAge*52.0 - 4.0);
  float band = exp(-d*d*0.22);
  float b2 = exp(-(d+5.0)*(d+5.0)*0.5), b3 = exp(-(d+9.0)*(d+9.0)*0.9);
  vec3 col = uC*band + uA*b2*0.8 + uB*b3*0.7;
  vec2 g = abs(fract(vW.xz/vec2(0.6, 0.75)) - 0.5);
  float led = step(max(g.x, g.y), 0.38);
  float fade = (1.0 - smoothstep(1.0, 1.5, uAge)) * smoothstep(9.3, 8.6, abs(vW.x));
  gl_FragColor = vec4(col*(0.25 + 0.75*led)*fade*0.46, 1.0);
}`;

// ---- geometry ----------------------------------------------------------

function build(group, r, kit) {
  const { THREE, instances, place, COL } = kit;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const rgb = hex => new THREE.Color(hex);

  // collects many shapes into one geometry, each with a colour and a glow or pattern
  function bag() {
    const pos = [], nrm = [], col = [], ext = [];
    const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = V(0, 0, 0), e = new THREE.Euler(), q = new THREE.Quaternion();
    return {
      add(geo, color, { at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], glow = 0, pat = 0, uv } = {}) {
        const g = geo.index ? geo.toNonIndexed() : geo.clone();
        m.compose(V(...at), q.setFromEuler(e.set(...rot)), V(...scale));
        nm.getNormalMatrix(m);
        const p = g.attributes.position, n = g.attributes.normal, c = rgb(color);
        for (let i = 0; i < p.count; i++) {
          const [u, w] = uv ? uv(g, i) : [0, 0];
          v.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(v.x, v.y, v.z);
          v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nrm.push(v.x, v.y, v.z);
          col.push(c.r, c.g, c.b);
          ext.push(glow, pat, u, w);
        }
        g.dispose();
      },
      geometry(glowName = 'extra') {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        if (glowName === 'extra') g.setAttribute('extra', new THREE.Float32BufferAttribute(ext, 4));
        else g.setAttribute(glowName, new THREE.Float32BufferAttribute(ext.filter((_, i) => i % 4 === 0), 1));
        return g;
      },
    };
  }

  const box = new THREE.BoxGeometry(1, 1, 1);
  const tube = (pts, rad, seg = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, rad, 5);

  // a curved tiled roof: swooping slopes, corners that flick upward
  function roof(B, x, y, z, W, D, H, trim, yaw) {
    const NU = 20, NV = 7;
    const point = (u, v, side) => {
      const corner = Math.pow(Math.abs(u), 3.2);
      return V(
        u * W / 2 * (1 - 0.34 * v) * (1 + 0.07 * corner * (1 - v)),
        H * Math.pow(v, 1.6) + corner * H * 0.52 * (1 - v * 0.55),
        side * D / 2 * (1 - v) * (1 + 0.1 * corner),
      );
    };
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const world = p => V(x + p.x * c + p.z * s, y + p.y, z - p.x * s + p.z * c);
    for (const side of [1, -1]) {
      const pos = [], uvs = [], idx = [];
      for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
        const u = i / NU * 2 - 1, v = j / NV, p = point(u, v, side);
        pos.push(p.x, p.y, p.z); uvs.push(u * W / 2, v);
      }
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const a = j * (NU + 1) + i, b = a + 1, d = a + NU + 1, f = d + 1;
        if (side > 0) idx.push(a, b, d, b, f, d); else idx.push(a, d, b, b, d, f);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      B.add(g, '#3a2a86', { at: [x, y, z], rot: [0, yaw, 0], pat: 1, uv: (gg, i) => [gg.attributes.uv.getX(i), gg.attributes.uv.getY(i)] });
      g.dispose();
    }
    // gable ends
    for (const u of [-1, 1]) {
      const pos = [];
      for (let j = 0; j < NV; j++) {
        const a = point(u, j / NV, 1), b = point(u, j / NV, -1), d = point(u, (j + 1) / NV, 1), f = point(u, (j + 1) / NV, -1);
        const tri = u > 0 ? [a, b, d, b, f, d] : [a, d, b, b, d, f];
        for (const p of tri) pos.push(p.x, p.y, p.z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      B.add(g, '#4a2470', { at: [x, y, z], rot: [0, yaw, 0] });
      g.dispose();
    }
    // lines of light along the eave and ridge: the shape that reads from far away
    const line = (v, side, rad, color, glow, lift) => {
      const pts = [];
      for (let i = 0; i <= 14; i++) { const p = point(i / 7 - 1, v, side); p.y += lift; pts.push(world(p)); }
      const g = tube(pts, rad);
      B.add(g, color, { glow });
      g.dispose();
    };
    line(0, 1, 0.085, trim, 1.15, 0.02);
    line(0, 1, 0.14, '#2a1760', 0, -0.17);
    line(1, 1, 0.19, '#6a48c0', 0, 0.06);
    line(1, 1, 0.045, trim, 0.9, 0.27);
    const knob = new THREE.SphereGeometry(0.17, 8, 6);
    for (const u of [-1, 1]) {
      for (const v of [0, 1]) {
        const p = world(point(u, v, 1));
        B.add(knob, '#ffd76a', { at: [p.x, p.y + 0.12 + v * 0.14, p.z], glow: 0.9 });
      }
    }
    knob.dispose();
    return [world(point(-1, 0, 1)), world(point(1, 0, 1))];
  }

  // ---- hanok houses on stone terraces, both sides -----------------------
  const ground = bag();
  const hang = [];          // lantern hooks: x, height above floor, z, size
  const perches = [];       // imps peeking from behind roofs
  const TRIMS = ['#ff4fb8', '#5ee7ff', '#ffc85a'];
  const houses = [
    // x, z, floor of the house, width, upper storey
    [17.4, -8.5, 2.2, 7.4, false], [16.4, -21, 3.7, 8.6, true], [13.6, -41, 2.6, 7.6, true],
    [23.5, -36, 6.0, 9, false], [18, -58, 4.6, 9.5, true], [31, -60, 8, 10, false], [28, -16, 4.6, 8, true],
  ];
  for (const s of [-1, 1]) {
    houses.forEach(([hx, z0, base0, w, two], i) => {
      const x = s * (hx + (r() - 0.5) * 1.2), z = z0 + (r() - 0.5) * 2 - (s > 0 ? 2.5 : 0);
      const base = base0 + (r() - 0.5) * 0.8, yaw = -s * 0.22, d = 4.2;
      const trim = TRIMS[(i + (s > 0 ? 1 : 0)) % 3];
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const at = (lx, ly, lz) => [x + lx * c + lz * sn, ly, z - lx * sn + lz * c];
      // terrace
      ground.add(box, '#2b1558', { at: at(0, base / 2 - 0.3, 0), rot: [0, yaw, 0], scale: [w * 0.92, base + 0.6, d] });
      ground.add(box, '#7a3aa8', { at: at(0, base + 0.08, 0.1), rot: [0, yaw, 0], scale: [w * 0.96, 0.2, d + 0.35], glow: 0.12 });
      // house with lattice windows and red columns
      const bw = w * 0.72, bh = 2.0;
      const lattice = (g, k) => [Math.abs(g.attributes.normal.getZ(k)) > 0.5 ? (g.attributes.position.getX(k) + 0.5) * bw : 0.02,
        Math.abs(g.attributes.normal.getY(k)) > 0.5 ? 0 : g.attributes.position.getY(k) + 0.5];
      ground.add(box, '#52205e', { at: at(0, base + bh / 2 + 0.15, 0), rot: [0, yaw, 0], scale: [bw, bh, d * 0.62], pat: 2, uv: lattice });
      for (let k = 0; k <= 4; k++) {
        ground.add(box, '#c8306e', { at: at((k / 4 - 0.5) * bw, base + bh / 2 + 0.15, d * 0.33), rot: [0, yaw, 0], scale: [0.22, bh, 0.22], glow: 0.14 });
      }
      let y = base + bh + 0.1;
      let tips = roof(ground, ...at(0, y, 0), w, d + 1.3, two ? 1.35 : 2.1, trim, yaw);
      for (const p of tips) hang.push([p.x, p.y - 0.25, p.z + 0.1, 0.95]);
      let ridge = y + (two ? 1.35 : 2.1);
      if (two) {
        const uw = w * 0.42;
        const lat2 = (g, k) => [Math.abs(g.attributes.normal.getZ(k)) > 0.5 ? (g.attributes.position.getX(k) + 0.5) * uw : 0.02,
          Math.abs(g.attributes.normal.getY(k)) > 0.5 ? 0 : g.attributes.position.getY(k) + 0.5];
        ground.add(box, '#52205e', { at: at(0, y + 1.55, 0), rot: [0, yaw, 0], scale: [uw, 1.25, d * 0.4], pat: 2, uv: lat2 });
        y += 2.1;
        roof(ground, ...at(0, y, 0), w * 0.66, d * 0.8, 1.6, TRIMS[(i + 2) % 3], yaw);
        ridge = y + 1.6;
      }
      if (i < 3 || i === 4) {
        const off = -s * w * (i % 2 ? 0.12 : -0.14);
        const p = at(off, ridge + 0.15, -0.7);
        perches.push({ x: p[0], y: p[1], z: p[2], s: i === 0 ? 1.0 : i === 4 ? 1.35 : 1.15, roof: true, side: s });
      }
    });
    // stands for the LED screens
    for (const [x, z, h] of [[12.5, -29, 2.6]]) {
      for (const dx of [-1.1, 1.1]) ground.add(box, '#2c1866', { at: [s * x + dx, h / 2, z - 0.35], scale: [0.28, h, 0.28] });
      ground.add(box, '#1a0c40', { at: [s * x, h + 3.05, z - 0.3], scale: [3.5, 6.4, 0.25] });
    }
    // posts that carry the lantern garlands
    let prev = null;
    for (let k = 0; k < 6; k++) {
      const z = -3 - k * 9.5, x = s * 14.0, h = 4.7;
      ground.add(box, '#3b1c70', { at: [x, h / 2, z], scale: [0.22, h, 0.22] });
      ground.add(box, '#ffc85a', { at: [x, h + 0.1, z], scale: [0.36, 0.2, 0.36], glow: 0.8 });
      if (prev !== null) {
        const pts = [];
        for (let j = 0; j <= 10; j++) pts.push(V(x, h - Math.sin(j / 10 * Math.PI) * 1.0, prev + (z - prev) * j / 10));
        const g = tube(pts, 0.035, 14);
        ground.add(g, '#12072c');
        g.dispose();
        for (let j = 1; j < 5; j++) hang.push([x, h - Math.sin(j / 5 * Math.PI) * 1.0 - 0.02, prev + (z - prev) * j / 5, 0.68]);
      }
      prev = z;
    }
  }

  const uFlicker = { value: 1 }, uFloorY = { value: 0.72 }, uTime = { value: 0 };
  const uA = { value: rgb('#ff5fc0') }, uB = { value: rgb('#5ee7ff') }, uC = { value: rgb('#ffd76a') };
  const shader = (vertexShader, fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...extra });
  const mesh = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    group.add(m);
    return m;
  };

  const buildingMat = shader(BUILDING_V, BUILDING_F, { uTime, uFlicker });
  const village = mesh(ground.geometry(), buildingMat);

  // ---- overhead truss arches -------------------------------------------
  const sky = bag();
  const lamps = [], charms = [];
  for (const [z, top, n] of [[-14, 11.4, 0]]) {
    const curve = x => top + 0.95 * (1 - (x / 17) ** 2);
    const lo = [], hi = [];
    for (let i = 0; i <= 28; i++) { const x = -17 + i * 34 / 28; lo.push(V(x, curve(x), z)); hi.push(V(x, curve(x) + 0.55, z)); }
    for (const pts of [lo, hi]) {
      const g = tube(pts, 0.075, 56);
      sky.add(g, '#8a6ad0', { glow: 0.18 });
      g.dispose();
    }
    for (let i = 0; i < 28; i++) {
      const a = i % 2 ? hi[i] : lo[i], b = i % 2 ? lo[i + 1] : hi[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      sky.add(box, '#6a4ab0', { at: [(a.x + b.x) / 2, (a.y + b.y) / 2, z], rot: [0, 0, Math.atan2(dy, dx)], scale: [Math.hypot(dx, dy), 0.07, 0.07], glow: 0.1 });
    }
    for (const x of [-17, 17]) sky.add(box, '#4a2c90', { at: [x, (top + 0.5) / 2, z], scale: [0.34, top + 0.5, 0.34], glow: 0.08 });
    for (let i = 0; i < 12; i++) {
      const x = -13.75 + i * 2.5;
      lamps.push([x, curve(x) - 0.1, z + 0.1, i + n * 3]);
      sky.add(box, '#24104f', { at: [x, curve(x) - 0.05, z], scale: [0.42, 0.26, 0.42] });
    }
    for (const x of [-8.2, -3, 3, 8.2]) charms.push([x, curve(x) - 0.72, z, n]);
  }
  mesh(sky.geometry(), buildingMat);

  const lampMesh = instances(group, new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial(), lamps.length);
  lamps.forEach(([x, y, z], i) => { place(lampMesh, i, x, y - 0.14, z); lampMesh.setColorAt(i, COL.set('#ffffff')); });

  // crescent charms on threads, slowly turning
  const moonShape = new THREE.Shape();
  moonShape.absarc(0, 0, 0.62, Math.PI * 0.30, Math.PI * 1.70, false);
  moonShape.bezierCurveTo(-0.2, -0.33, -0.2, 0.33, Math.cos(Math.PI * 0.3) * 0.62, Math.sin(Math.PI * 0.3) * 0.62);
  const moonGeo = new THREE.ExtrudeGeometry(moonShape, { depth: 0.1, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
  moonGeo.translate(0.05, 0, -0.05);
  const charmBag = bag();
  charmBag.add(moonGeo, '#ffffff', { rot: [0, 0, -0.35] });
  charmBag.add(new THREE.OctahedronGeometry(0.17), '#ffffff', { at: [0.36, 0.02, 0] });
  charmBag.add(box, '#8070a8', { at: [0, 0.85, 0], scale: [0.025, 0.9, 0.025] });
  const charmGeo = charmBag.geometry('none');
  const charmMesh = instances(group, charmGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), charms.length);
  charms.forEach((c, i) => charmMesh.setColorAt(i, COL.set(TRIMS[i % 3]).multiplyScalar(1.25)));

  // ---- the crowd and their light sticks ---------------------------------
  const seats = [], fans = [];
  for (const s of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 30; k++) {
        const z = 1.5 - k * 1.75 - r() * 0.5 - row * 0.4;
        seats.push(s * (10.8 + row * 1.15 + r() * 0.3), row * 0.5 + r() * 0.18, z, s);
        fans.push(r() * 6.3, r());
      }
    }
  }
  const nFans = seats.length / 4;
  const fanBag = bag();
  fanBag.add(new THREE.CapsuleGeometry(0.33, 0.38, 3, 8), '#ffffff', { at: [0, 0.42, 0] });
  fanBag.add(new THREE.SphereGeometry(0.27, 10, 8), '#ffffff', { at: [0, 1.06, 0] });
  const stickGeoSrc = new THREE.CapsuleGeometry(0.07, 0.5, 2, 6);
  stickGeoSrc.translate(0, 0.45, 0);
  const instanced = (src, count, attrs) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = src.index;
    for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    for (const k in attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(attrs[k][0]), attrs[k][1]));
    g.instanceCount = count;
    return g;
  };
  const uJump = { value: 0 };
  const uCols = { value: ['#ff3fb4', '#3fd9ff', '#ffc53d', '#9b6bff'].map(rgb) };
  for (const [src, stick] of [[fanBag.geometry('none'), 0], [stickGeoSrc, 1]]) {
    mesh(instanced(src, nFans, { seat: [seats, 4], fan: [fans, 2] }),
      shader(CROWD_V, CROWD_F, { uTime, uFloorY, uJump, uStick: { value: stick }, uCols }));
  }

  // ---- paper lanterns -----------------------------------------------------
  const lan = bag();
  lan.add(new THREE.SphereGeometry(0.34, 12, 9), '#ffffff', { at: [0, -0.5, 0], scale: [1, 1.12, 1], glow: 1 });
  const cap = new THREE.CylinderGeometry(0.17, 0.17, 0.1, 10);
  lan.add(cap, '#c79438', { at: [0, -0.13, 0] });
  lan.add(cap, '#c79438', { at: [0, -0.87, 0] });
  lan.add(box, '#ffc85a', { at: [0, -1.06, 0], scale: [0.07, 0.28, 0.07] });
  lan.add(box, '#3a2060', { at: [0, -0.04, 0], scale: [0.03, 0.14, 0.03] });
  const uBright = { value: 1 };
  mesh(instanced(lan.geometry('glowK'), hang.length, { at: [hang.flat(), 4] }), shader(LANTERN_V, PLAIN_F, { uTime, uFloorY, uBright }));

  // ---- LED screens ----------------------------------------------------------
  const screenGeo = new THREE.PlaneGeometry(1, 1);
  screenGeo.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array([0, 1]), 1));
  const uCheer = { value: 0 };
  const screens = instances(group, screenGeo, shader(SCREEN_V, SCREEN_F, { uTime, uFloorY, uFlicker, uCheer, uA, uB, uC }), 2);
  [[-12.5, -29, 2.6], [12.5, -29, 2.6]].forEach(([x, z, h], i) => {
    place(screens, i, x, h + 3.05, z + 0.14, 3.2, 6.1, 1, 0, -Math.sign(x) * 0.12);
  });

  // ---- laser fans -------------------------------------------------------------
  const beam = new THREE.PlaneGeometry(1, 1, 1, 1);
  beam.translate(0, 0.5, 0);
  const src = [], tone = [];
  for (const [x, y, z] of [[-24, 2, -66], [24, 2, -66], [-17, 3, -52], [17, 3, -52]]) {
    for (let k = -2; k <= 2; k++) { src.push(x, y, z, k); tone.push((k + 2 + (z < -60 ? 1 : 0)) % 3); }
  }
  const uBoost = { value: 0 };
  const lasers = mesh(instanced(beam, tone.length, { src: [src, 4], tone: [tone, 1] }),
    shader(LASER_V, LASER_F, { uTime, uBoost, uA, uB, uC }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  lasers.renderOrder = -1;

  // ---- shadow imps ------------------------------------------------------------
  const imp = bag();
  const ball = new THREE.SphereGeometry(1, 20, 14), small = new THREE.SphereGeometry(1, 12, 9);
  const BODY = '#4a209a';
  imp.add(ball, BODY, { scale: [1.02, 0.94, 0.9] });
  imp.add(new THREE.ConeGeometry(0.3, 0.55, 12), BODY, { at: [0, 0.98, -0.05], rot: [0, 0, 0.12] });   // a soft top tuft
  for (const s of [-1, 1]) {
    // stubby horns with round tips
    imp.add(new THREE.CylinderGeometry(0.09, 0.2, 0.42, 10), '#ff9ad8', { at: [s * 0.58, 0.84, 0.05], rot: [0, 0, -s * 0.55] });
    imp.add(small, '#ffc4e8', { at: [s * 0.69, 1.02, 0.05], scale: [0.105, 0.105, 0.105] });
    imp.add(small, '#fff3c0', { at: [s * 0.37, 0.13, 0.74], scale: [0.29, 0.33, 0.2], glow: 1.25 });
    imp.add(small, '#1a0536', { at: [s * 0.34, 0.1, 0.92], scale: [0.15, 0.18, 0.08], glow: 1 });
    imp.add(small, '#ffffff', { at: [s * 0.34 - 0.06, 0.19, 0.995], scale: [0.058, 0.058, 0.03], glow: 1.7 });
    imp.add(small, '#ff6cb8', { at: [s * 0.62, -0.2, 0.68], rot: [0, s * 0.72, 0], scale: [0.16, 0.09, 0.05], glow: 0.85 });
    // little paws
    imp.add(small, '#6a35c4', { at: [s * 0.56, -0.66, 0.66], scale: [0.25, 0.19, 0.22] });
  }
  // goofy open grin with one tooth
  imp.add(new THREE.CircleGeometry(0.25, 16, Math.PI, Math.PI), '#ff8fce', { at: [0, -0.2, 0.905], rot: [-0.12, 0, 0], glow: 0.9 });
  imp.add(box, '#ffffff', { at: [-0.09, -0.245, 0.925], rot: [-0.12, 0, 0], scale: [0.1, 0.11, 0.03], glow: 1 });
  const impGeo = imp.geometry('glowK');
  ball.dispose(); small.dispose();

  // runway-side imps pop up between the crowd and the stage edge
  for (const [x, z, s] of [[10.55, -6.5, 0.8], [-10.55, -9.5, 0.85], [10.6, -17, 0.8], [-10.6, -23, 0.85], [10.6, -33, 0.95], [-10.6, -40, 0.95]]) {
    perches.push({ x, y: 1.55, z, s, roof: false, side: Math.sign(x) });
  }
  perches.forEach((p, i) => { p.phase = r() * 6.3; p.i = i; });
  const impMesh = instances(group, impGeo, shader(IMP_V, IMP_F, {}), perches.length);

  // hearts and sparkles for when the imps pop
  const PER = 16, nB = perches.length * PER;
  const seed = new Float32Array(nB * 4), who = new Float32Array(nB);
  for (let i = 0; i < nB; i++) {
    who[i] = i / PER | 0;
    seed.set([(i % PER + r()) / PER, r(), r(), r()], i * 4);
  }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nB * 3), 3));
  bg.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  bg.setAttribute('who', new THREE.BufferAttribute(who, 1));
  const uImp = { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, -99, 0, -99)) };
  const uScale = { value: 1000 };
  const burst = new THREE.Points(bg, shader(BURST_V, BURST_F, { uImp, uTime, uScale, uA, uB, uC }, { transparent: true, depthWrite: false }));
  burst.frustumCulled = false;
  burst.renderOrder = 2;
  burst.visible = false;
  burst.onBeforeRender = (renderer, scene, camera) => {
    const t = renderer.getRenderTarget();
    uScale.value = (t ? t.height : 900) * 0.5 * camera.projectionMatrix.elements[5];
  };
  group.add(burst);

  // ---- the pass wave ------------------------------------------------------------
  const uAge = { value: 0 };
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const skyWave = mesh(new THREE.PlaneGeometry(190, 70), shader(WAVE_V, SKY_WAVE_F, { uAge, uTime, uA, uB, uC }, additive));
  skyWave.position.set(0, 35, -100);
  skyWave.renderOrder = -3;
  const road = new THREE.PlaneGeometry(18.6, 76);
  road.rotateX(-Math.PI / 2);
  road.translate(0, 0, -36);
  const roadWave = mesh(road, shader(WAVE_V, ROAD_WAVE_F, { uAge, uA, uB, uC }, additive));
  roadWave.renderOrder = -4;
  skyWave.visible = roadWave.visible = false;

  // ---- animation ------------------------------------------------------------------
  let now = 0, passAt = -99, smashAt = -99, pending = null;
  const lampCols = ['#ff3fb4', '#5ee7ff', '#ffd76a'].map(rgb);
  const smooth = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const POP = 0.55, AWAY = 4.2;   // seconds: cheer before popping, then time hidden

  function tick(time, dt, fy) {
    now = time;
    if (pending === 'pass') {
      passAt = time;
      for (const p of perches) uImp.value[p.i].w = time + POP + (p.i % 7) * 0.06;
    } else if (pending === 'smash') smashAt = time;
    pending = null;

    uTime.value = time;
    uFloorY.value = fy;
    village.position.y = fy;
    const beat = time * BPM / 60;
    const age = time - passAt, hit = time - smashAt;
    const cheer = age >= 0 && age < 2.4;
    uAge.value = age - 0.3;
    skyWave.visible = roadWave.visible = age >= 0.3 && age < 1.85;
    roadWave.position.y = fy + 0.015;
    uJump.value = cheer ? smooth(age / 0.15) * (1 - smooth((age - 1.5) / 0.9)) : 0;
    uBoost.value = uJump.value;
    uCheer.value = cheer ? 1 : 0;
    burst.visible = age >= 0 && age < 4;
    const giggle = hit >= 0 && hit < 2.2 ? smooth(hit / 0.12) * (1 - smooth((hit - 1.4) / 0.8)) : 0;
    uFlicker.value = 1 - 0.3 * giggle * (0.5 - 0.5 * Math.cos(hit * 10));   // slow and soft, safe for sensitive eyes
    uBright.value = uFlicker.value * (1 + uJump.value * 0.5);

    for (let i = 0; i < lamps.length; i++) {
      const k = lamps[i][3];
      const on = ((k + (beat * 2 | 0)) % 4) === 0;
      COL.copy(lampCols[(k + (beat / 4 | 0)) % 3]).multiplyScalar((on ? 2.6 : 0.9) * uFlicker.value + uJump.value);
      lampMesh.setColorAt(i, COL);
    }
    lampMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < charms.length; i++) {
      const [x, y, z] = charms[i];
      place(charmMesh, i, x, y, z, 1.1, 1.1, 1.1, 0, Math.sin(time * 0.7 + i * 1.7) * 1.1, Math.sin(time * 1.3 + i) * 0.07);
    }
    charmMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < perches.length; i++) {
      const p = perches[i];
      // a slow peek up and down, plus a sway in time with the music
      const peek = smooth(0.62 + 0.75 * Math.sin(time * 0.55 + p.phase));
      const sway = Math.sin(beat * Math.PI * 0.5 + (p.i % 2) * Math.PI);
      let y = (p.roof ? p.y - 0.75 * p.s + peek * 1.0 * p.s : p.y - 1.0 + peek * 1.0) + fy + Math.abs(sway) * 0.1;
      let sx = p.s * (1 + 0.04 * Math.exp(-(beat % 1) * 5)), sy = p.s * (1 - 0.04 * Math.exp(-(beat % 1) * 5));
      let x = p.x + sway * 0.16 * p.s, roll = -sway * 0.14;
      if (giggle > 0) {
        const w = Math.sin(hit * 19 + p.phase);
        y += giggle * (0.55 + Math.abs(Math.sin(hit * 9.5 + p.phase)) * 0.75);
        sx *= 1 + giggle * 0.16 * w;
        sy *= 1 - giggle * 0.16 * w;
        roll += giggle * Math.sin(hit * 12 + p.phase) * 0.3;
      }
      // a ducked roof imp shrinks away, so no eyes poke through the tiles
      if (p.roof) { const k = Math.max(smooth(peek / 0.45), giggle); sx *= k; sy *= k; }
      const a = age - POP - (p.i % 7) * 0.06;
      if (age >= 0 && a < AWAY + 0.8) {
        let k = 1;
        if (a < 0) {
          // jump up in surprise before the pop
          const up = smooth(age / 0.3);
          y += up * 0.9; k = 1 + up * 0.15;
        } else if (a < 0.18) k = 1.15 + Math.sin(a / 0.18 * Math.PI) * 0.45 - smooth(a / 0.18) * 1.15;
        else if (a < AWAY) k = 0;
        else {
          const back = smooth((a - AWAY) / 0.8);
          k = back; y -= (1 - back) * 0.8;
        }
        sx *= k; sy *= k;
        if (a < 0.05) uImp.value[p.i].set(x, y, p.z + 0.5, uImp.value[p.i].w);
      }
      place(impMesh, i, x, y, p.z, sx, sy, sx, 0, -p.side * 0.38, roll);
    }
    impMesh.instanceMatrix.needsUpdate = true;
  }

  function react(kind) {
    pending = kind;
    if (kind === 'pass') passAt = now;
  }

  return { tick, react };
}

export default {
  id: 'hunters', name: 'K-Pop Hunters', emoji: '💜', colors: { bg: '#170735', a: '#ff5fc0', b: '#5ee7ff', c: '#ffd76a' },
  horizon: '#5c1a78', zenith: '#120a44', floor: '#0b0520', fog: '#3a1466', beam: ['#ff5fc0', '#5ee7ff'], beamGain: 0.09,
  hemi: ['#f4eaff', '#6a35a0'],
  skyLib: SKY_LIB, sky: SKY, groundLib: '', ground: GROUND,
  paint,
  build,
};
