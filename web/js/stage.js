// The 3D game-show stage: camera, foam walls, live cutouts and effects.
import * as THREE from 'three';
import { WX, WY, FX, FY, WALL_FAR, clamp, lerp, damp, rand } from './stage/common.js';
import { Post } from './stage/post.js';
import { World, THEMES } from './stage/themes.js';
import { Wall, bounds, sillyHole, unionMask } from './stage/wall.js';
import { Chunks } from './stage/chunks.js';
import { Players } from './stage/players.js';
import { Guide } from './stage/guide.js';
import { FXKit } from './stage/fx.js';

const CAM_Z = 14.5;        // camera distance from the player plane
const CAM_Y = 5.7;         // camera height; the lens is shifted to keep the plane centred

export class Stage {
  static THEMES = THEMES.map(({ id, name, emoji, colors }) => ({ id, name, emoji, colors }));

  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.info.autoReset = false;
    r.setClearColor(0x000000, 1);
    if (getComputedStyle(canvas).position === 'static') {
      Object.assign(canvas.style, { position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', display: 'block' });
    }
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.4, 700);
    this.post = new Post(r);
    this.world = new World(this.scene);
    this.wall = new Wall(this.scene, r);
    this.demo = null;                       // attract-mode wall, made on first use
    this.chunks = new Chunks(this.scene, this.wall.tex);
    this.players = new Players(this.scene);
    this.fx = new FXKit(this.scene);
    this.guide = new Guide(this.scene, this.fx);

    this.time = 0; this.realTime = 0;
    this.floorY = WY(0.92); this.floorTo = this.floorY;
    this.progress = 0; this.lastProgress = 0; this.speed = 0;
    this.spec = null;                       // last setWall argument
    this.smashed = false;
    this.trauma = 0; this.flashA = 0;
    this.menu = false; this.menuT = 0; this.menuN = 0;
    this.holeX = [0, 0];
    this.order = [0, 1];
    this.heat = [0, 0]; this.heatTo = [0, 0];
    this.holeMask = new Uint8Array(320 * 180);
    this.slow = 0; this.lastFrame = 0; this.maxRatio = 1.5;
    this.dustClock = 0;
    this.v = new THREE.Vector3();

    this.theme = THEMES[0];
    this.world.setTheme(this.theme);
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    if (window.ResizeObserver) new ResizeObserver(this.resize).observe(canvas);
    this.resize();
    this.updateCamera(0);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, this.maxRatio);
    this.w = w; this.h = h;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    const bw = Math.round(w * ratio), bh = Math.round(h * ratio);
    this.post.setSize(bw, bh);

    // the whole 16x9 player plane fills 90% of the tighter direction
    const aspect = w / h, half = Math.max(4.5 / 0.9, 8 / 0.9 / aspect);
    const cam = this.camera;
    cam.fov = 2 * Math.atan(half / CAM_Z) * 180 / Math.PI;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[9] = cam.projectionMatrix.elements[5] * (4.5 - CAM_Y) / CAM_Z;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.post.final.uniforms.uVanish.value.set(0.5, 0.5 - cam.projectionMatrix.elements[9] / 2);
    this.fx.setPointScale(bh / (2 * half / CAM_Z));
    this.rect = this.canvas.getBoundingClientRect();
  }

  setTheme(id) {
    const t = THEMES.find(t => t.id === id);
    if (!t || t === this.theme) return;
    this.theme = t;
    this.world.setTheme(t);
    if (this.spec && !this.smashed) {
      this.wall.build(this.spec, t, this.floorY);
      this.guide.build(this.spec.holes, this.spec.colors, t);
    }
    if (this.menu) this.nextDemo();
  }

  setFloor(y) {
    if (!Number.isFinite(y)) return;
    this.floorTo = WY(clamp(y, 0.55, 0.995));
  }

  setPlayers(canvas, labels, w, h, people) {
    this.players.set(canvas, labels, w, h, people);
  }

  setWall({ holes = [], colors = [], number, title } = {}) {
    if (this.menu) this.setMenu(false);
    const list = holes.filter(h => h && h.contours?.length).slice(0, 2);
    const spec = this.spec = { holes: list, colors: list.map((_, i) => colors[i] || this.theme.colors.b), number, title };
    this.floorY = this.floorTo;
    this.wall.build(spec, this.theme, this.floorY);
    this.guide.build(list, spec.colors, this.theme);
    this.chunks.reset();
    this.smashed = false;
    this.setProgress(0);
    this.lastProgress = 0;
    this.wall.show(true);
    this.heat = [0, 0]; this.heatTo = [0, 0];
    list.forEach((h, i) => {
      const bb = h.contours.map(bounds);
      this.holeX[i] = (Math.min(...bb.map(b => b[0])) + Math.max(...bb.map(b => b[2]))) / 2;
    });
    // left/right split used to decide whose heat applies to a pixel
    let split = 2;
    this.order = [0, 1];
    if (list.length === 2) {
      split = (this.holeX[0] + this.holeX[1]) / 2;
      if (this.holeX[0] > this.holeX[1]) this.order = [1, 0];
    }
    this.players.setHoles(unionMask(list, this.holeMask), split);
  }

  setProgress(p) {
    this.progress = clamp(p, 0, 1.35);
    if (!this.spec || this.smashed) return;
    this.wall.setZ(WALL_FAR * (1 - this.progress));
    this.wall.show(this.progress < 1.34);
  }

  setGuide(alpha) { this.guide.alpha = clamp(alpha || 0); }

  setFit(i, fit) {
    if (!fit) return;
    this.guide.setFit(i, fit);
    if (i === 0 || i === 1) this.heatTo[i] = clamp(fit.heat || 0);
  }

  holeCentre(i) {
    const h = this.spec?.holes[i];
    if (!h) return { x: 0, y: 4.5 };
    const bb = h.contours.map(bounds);
    return {
      x: WX(this.holeX[i]),
      y: WY((Math.min(...bb.map(b => b[1])) + Math.max(...bb.map(b => b[3]))) / 2),
    };
  }

  whoosh(i = 0, stars = 1) {
    const c = this.holeCentre(i);
    const color = this.spec?.colors[i] || this.theme.colors.c;
    stars = clamp(stars | 0, 0, 3);
    this.fx.cannons(this.floorY, stars, c.x);
    this.fx.bursts.add(c.x, c.y, stars >= 3 ? '#ffd23f' : color, stars >= 3 ? 9 : 6.5);
    this.fx.sparkle(c.x, c.y, -0.5, 30 + stars * 25, '#ffffff', 11);
    this.guide.reward(c.x, c.y, stars);
    if (i === 0) this.world.react('pass', stars);
    this.flash(stars >= 3 ? '#fff2b0' : '#ffffff', 0.14 + stars * 0.07);
    this.shake(0.12 + stars * 0.05);
  }

  smash({ x = 0.5, y = 0.5 } = {}) {
    if (!this.spec || this.smashed) return;
    const X = WX(x), Y = WY(y);
    const z = Math.min(this.wall.group.position.z, 0.2);
    const c = this.theme.colors;
    this.smashed = true;
    this.world.react('smash');
    this.wall.show(false);
    this.guide.clear();
    this.heatTo = [0, 0];
    this.chunks.burst(this.wall, z, X, Y, [c.a, c.b, c.c, '#ffffff', c.a]);
    this.fx.puff(X, Y, z, 50, 1.6);
    for (let k = -6; k <= 6; k += 3) this.fx.puff(k, this.floorY + 0.6, z, 8, 1.2);
    this.fx.sparkle(X, Y, z + 0.5, 60, c.c, 13);
    this.fx.bursts.add(X, Y, c.c, 5);
    this.flash('#ffffff', 0.4);
    this.shake(0.85);
  }

  clearWall() {
    this.spec = null;
    this.smashed = false;
    this.wall.show(false);
    this.guide.clear();
    this.chunks.clear();
    this.heatTo = [0, 0];
  }

  shake(amount) { this.trauma = Math.min(1, Math.max(this.trauma, amount)); }

  flash(color, amount = 0.5) {
    this.post.final.uniforms.uFlashColor.value.set(color || '#ffffff');
    this.flashA = clamp(amount, 0, 0.8);
  }

  setMenu(on) {
    on = !!on;
    if (on === this.menu) return;
    this.menu = on;
    if (on) {
      this.clearWall();
      this.chunks.reset();
      this.demo ||= new Wall(this.scene, this.renderer);
      this.menuT = 2.2;
      this.nextDemo();
    } else {
      this.demo?.show(false);
    }
  }

  nextDemo() {
    const t = this.theme, cols = [t.colors.b, t.colors.c, t.colors.a];
    const { hole, title } = sillyHole(this.menuN);
    this.demo.build({ holes: [hole], colors: [cols[this.menuN % 3]], title, number: this.menuN % 9 + 1 }, t, this.floorY);
    this.demo.setZ(WALL_FAR);
    this.demo.show(true);
  }

  project(x, y) {
    this.camera.updateMatrixWorld();
    const v = this.v.set(WX(x), WY(y), 0).project(this.camera);
    return { x: this.rect.left + (v.x + 1) / 2 * this.w, y: this.rect.top + (1 - v.y) / 2 * this.h };
  }

  photo() {
    this.draw();
    const out = document.createElement('canvas');
    out.width = 960; out.height = 540;
    const src = this.canvas, k = src.width / this.w;
    // a 16:9 window around the player plane
    const a = this.project(0, 0), b = this.project(1, 1);
    let cw = (b.x - a.x) * k * 1.04;
    cw = Math.min(cw, src.width, src.height * 16 / 9);
    const ch = cw * 9 / 16;
    const cx = ((a.x + b.x) / 2 - this.rect.left) * k, cy = ((a.y + b.y) / 2 - this.rect.top) * k;
    const sx = clamp(cx - cw / 2, 0, src.width - cw), sy = clamp(cy - ch / 2, 0, src.height - ch);
    out.getContext('2d').drawImage(src, sx, sy, cw, ch, 0, 0, 960, 540);
    return out;
  }

  draw() {
    this.renderer.info.reset();
    this.post.render(this.scene, this.camera);
  }

  update(dt = 1 / 60, realDt = dt) {
    dt = clamp(dt, 0, 0.05);
    realDt = clamp(realDt, 0, 0.05);
    this.time += dt;
    this.realTime += realDt;
    this.watchSpeed();
    const time = this.time;
    this.floorY = damp(this.floorY, this.floorTo, 4, realDt);
    const fy = this.floorY;

    if (this.menu) this.updateMenu(dt);

    // how fast the wall is closing in
    const rate = this.spec && !this.smashed && dt > 0 ? (this.progress - this.lastProgress) / dt : 0;
    this.lastProgress = this.progress;
    const near = clamp((this.progress - 0.3) / 0.6);
    const want = this.menu ? 0.18 : clamp(rate * 2.6) * (0.25 + 0.75 * near) * (this.progress < 1.3 ? 1 : 0);
    this.speed = damp(this.speed, want, 8, realDt);

    this.world.update(dt, time, fy);
    this.wall.update(time, fy);
    this.demo?.update(time, fy);
    this.chunks.update(dt, fy, this.players);
    this.dustClock -= dt;
    if (this.chunks.impacts > 3 && this.dustClock <= 0) {
      this.dustClock = 0.09;
      this.fx.puff(rand(-7, 7), fy + 0.3, rand(-0.5, 1), 3, 0.5);
    }
    this.guide.update(dt, time);
    this.fx.update(dt, fy, this.speed);

    const pu = this.players.u;
    pu.uFloor.value = fy;
    pu.uTime.value = this.realTime;
    for (let i = 0; i < 2; i++) this.heat[i] = damp(this.heat[i], this.heatTo[i], 12, realDt);
    const order = this.order;
    pu.uHeatA.value = this.heat[order[0]];
    pu.uHeatB.value = this.spec?.holes.length === 2 ? this.heat[order[1]] : this.heat[order[0]];

    const fu = this.world.floorMat.uniforms;
    for (let i = 0; i < 4; i++) {
      const p = this.players.info[i], s = fu.uShadow.value[i];
      if (p) {
        const half = clamp((p.x1 - p.x0) * 8 * 0.75, 0.7, 2.6);
        s.set(WX((p.x0 + p.x1) / 2), half, 0, 1);
        fu.uShadowCol.value[i].copy(p.color);
      } else s.w = 0;
    }
    const wallOn = this.spec && !this.smashed && this.wall.group.visible;
    fu.uWall.value = wallOn ? clamp(this.progress * 2.5) : 0;
    fu.uWallZ.value = this.wall.group.position.z;
    if (this.menu && this.demo) {
      fu.uWall.value = 0.6;
      fu.uWallZ.value = this.demo.group.position.z;
    }

    this.updateCamera(realDt);
    const u = this.post.final.uniforms;
    this.flashA = Math.max(0, this.flashA - realDt * 1.7);
    u.uFlash.value = this.flashA;
    u.uSpeed.value = this.speed;
    u.uTime.value = this.realTime;
    this.draw();
  }

  updateMenu(dt) {
    const LOOP = 7;
    this.menuT += dt;
    if (this.menuT > LOOP) {
      this.menuT -= LOOP;
      this.menuN++;
      this.nextDemo();
    }
    const p = this.menuT / LOOP * 1.36;
    this.demo.setZ(WALL_FAR * (1 - p));
    this.demo.show(p < 1.34);
  }

  updateCamera(dt) {
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const s = this.trauma * this.trauma, t = this.realTime;
    const cam = this.camera;
    let x = 0, y = CAM_Y, z = CAM_Z, roll = 0, yaw = 0;
    if (this.menu) {
      x = Math.sin(t * 0.31) * 1.1;
      y += Math.sin(t * 0.23) * 0.35;
      yaw = Math.sin(t * 0.31) * 0.035;
      roll = Math.sin(t * 0.19) * 0.012;
    }
    x += (Math.sin(t * 47) + Math.sin(t * 29 + 1.3)) * 0.22 * s;
    y += (Math.sin(t * 53 + 2) + Math.sin(t * 31)) * 0.18 * s;
    roll += Math.sin(t * 37 + 4) * 0.028 * s;
    cam.position.set(x, y, z);
    cam.rotation.set(0, yaw, roll);
  }

  // drop the render scale if the machine cannot keep up
  watchSpeed() {
    const now = performance.now(), gap = now - this.lastFrame;
    this.lastFrame = now;
    if (gap > 200 || gap < 2) return;
    this.slow = Math.max(0, this.slow + (gap > 24 ? gap / 1000 : -gap / 2000));
    if (this.slow > 3 && this.maxRatio > 1) {
      this.maxRatio = this.maxRatio > 1.25 ? 1.25 : 1;
      this.slow = 0;
      this.resize();
    }
  }
}
