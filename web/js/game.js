// Game rules and flow. Vision results drive scoring; scripts are async functions running on a clock that stops when paused.
import { LINES, THEME_LINES } from './audio.js';
import { Stage } from './stage.js';
import { POSES, calibFromBox, holeFromMask, judge, mixPose, pickPoses, poseHole, rulesFor, scoreFit, standingQuality } from './shapes.js';

const STOP = Symbol('stopped');
/** How long a wall takes to arrive, compared with normal. */
const PACE = { slow: 1.4, normal: 1, fast: 0.7, turbo: 0.5 };
const FASTEST = 1.6;   // seconds; nobody can change shape in less
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const pick = a => a[Math.floor(Math.random() * a.length)];
const centre = b => (b[0] + b[2]) / 2;
const leftToRight = people => [...people].sort((a, b) => centre(a.box) - centre(b.box));
/** Where everyone else stands. An outline on top of a player is a ghost of that player, so it is left out. */
const bystanders = (people, tracks) => people.filter(p => tracks.every(t => t.label !== p.label && (Math.abs(centre(p.box) - t.cx) > 0.1 || covered(p.box, t.box) < 0.8))).map(p => ({ id: p.id, x: centre(p.box) }));
/** How much of the smaller box lies inside the other one, 0 to 1. */
const covered = (a, b) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w <= 0 || h <= 0 ? 0 : w * h / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]));
};
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('whoosh.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('whoosh.' + k, JSON.stringify(v)); } catch {} },
};

/**
 * A message that can flicker from frame to frame, made calm enough to read. It changes once the new value has
 * lasted for `hold` seconds, or once the shown one has been wrong for a second, and stays up for at least `min`.
 */
class Steady {
  constructor() { this.value = undefined; this.at = this.since = this.right = -9; }
  set(v, now, { hold = 0.3, min = 0.9 } = {}) {
    if (this.value === undefined) { this.value = v; this.at = now; }
    if (v === this.value) { this.right = now; this.next = undefined; return v; }
    if (v !== this.next) { this.next = v; this.since = now; }
    if (now - this.at >= min && (now - this.since >= hold || now - this.right >= 1)) { this.value = v; this.at = this.right = now; this.next = undefined; }
    return this.value;
  }
}

export class Game {
  constructor({ vision, stage, audio }) {
    Object.assign(this, { vision, stage, audio });
    this.run = 0; this.clock = 0; this.scale = 1; this.paused = false; this.waits = new Set();
    this.tracks = []; this.flight = null; this.photos = []; this.players = []; this.cv = false; this.view = 'boot';
    this.theme = store.get('theme', 'neon'); this.zone = { on: false, box: [0.22, 0.02, 0.78, 1], ...store.get('zone', {}) };
    vision.onResult = r => this.onVision(r);
    vision.onLink = ok => { if (!ok && this.view === 'play') this.ui.toast('Reconnecting to the camera brain...'); };
    vision.onCameraLost = () => this.cameraLost();
    navigator.mediaDevices?.addEventListener?.('devicechange', () => this.camerasChanged());
  }

  handlers() {
    const go = fn => (...a) => { this.audio.unlock(); return fn(...a); };
    return {
      mode: go(id => this.setup(id)),
      setupMode: go(id => { this.setupFor = id === 'duo' ? 2 : 1; }),
      start: go(cfg => this.start(cfg)),
      pause: go(() => this.setPaused(true)),
      resume: go(() => this.setPaused(false)),
      quit: go(() => this.home()), home: go(() => this.home()),
      again: go(() => this.start(this.cfg)),
      camera: go(id => this.openCamera(id)),
      theme: go(id => this.setTheme(id)),
      volume: go(v => { this.audio.setVolume(v); store.set('volume', v); }),
      mute: go(() => { this.audio.mute(!this.audio.muted); return this.audio.muted; }),
      skip: go(() => { this.skipped = true; }),
      shoot: go(() => { this.skipped = true; }),
      pick: go(() => (this.picking ? this.closePicker() : this.openPicker())),
      pickAt: go((x, y) => this.pickAt(x, y)), pickNumber: go(i => this.pickNumber(i)), pickAnyone: go(() => { this.lock = null; this.closePicker(); }),
      aim: go(to => this.aimCamera(to)), saveView: go(() => this.saveView()), goView: go(() => this.goView()), resetView: go(() => this.resetView()),
      width: go((id, w) => this.setWidth(id, w)), widthStep: go(d => this.stepWidth(d)), allowMove: go(() => this.allowMove()),
      introDone: go(() => store.set('introSeen', true)), pace: go(v => this.setPace(v)), zone: go(z => this.setZone(z)), controls: go(on => { store.set('controls', on); }),
      toggleCV: go(() => { this.cv = !this.cv; this.drawCV(this.vision.latest); return this.cv; }),
    };
  }

  // ---------- clock and scripting ----------
  tick(dt) {
    const g = this.paused ? 0 : dt * this.scale;
    if (!this.paused) this.clock += dt;
    this.flight?.step(g);
    for (const w of [...this.waits]) w();
    this.stage.update(g, dt);
    if (this.view === 'play') this.drawHud();
  }
  /** Resolves when test() is truthy, or after `sec` of game clock. Rejects if this run was abandoned. */
  until(test, sec = Infinity) {
    const run = this.run, end = this.clock + sec;
    return new Promise((res, rej) => {
      const w = () => {
        if (run !== this.run) { this.waits.delete(w); return rej(STOP); }
        if (this.paused) return;
        const v = test?.();
        if (v || this.clock >= end) { this.waits.delete(w); res(v); }
      };
      this.waits.add(w);
    });
  }
  wait(sec) { return this.until(null, sec); }
  abandon() { if (this.picking) { this.picking = null; this.ui.picker(null); } this.run++; this.posing = false; this.flight = null; this.watcher = null; this.redo = false; this.scale = 1; this.paused = false; this.skipped = false; this.audio.wall(null); this.audio.setIntensity(0); this.stage.clearWall(); this.stage.setGuide(0); }
  setPaused(on) {
    if (this.view !== 'play' || on === this.paused || (!on && !this.vision.stream)) return;
    this.paused = on;
    this.ui.paused(on ? { players: this.players, pace: this.cfg.pace, ramp: this.cfg.ramp, solo: this.cfg.mode === 'endless' } : null);
    if (on) this.audio.wall(null);
  }

  // ---------- screens ----------
  async boot() {
    this.setTheme(this.theme);
    this.stage.setMenu(true);
    this.audio.setVolume(store.get('volume', { music: 0.55, sfx: 0.9, voice: 1 }));
    this.ui.volume?.(store.get('volume', { sfx: 0.9 }).sfx);
    this.ui.boot({ text: 'Warming up...', sub: 'Waking up the camera brain' });
    try {
      await this.vision.waitForModel(s => { if (s === 'offline') this.ui.boot({ text: 'Looking for the game engine', sub: 'Open Play.command if its window was closed' }); });
      this.home();
    } catch (e) {
      this.ui.error({ title: 'The camera brain did not start', body: String(e.message || e), button: 'Try again', onClick: () => location.reload() });
    }
  }
  home() {
    this.abandon(); this.view = 'home'; this.tracks = []; this.lock = null;
    this.stage.setPlayers(null, null, 0, 0, []);
    this.ui.hud(null); this.stage.setMenu(true); this.audio.music('menu');
    this.ui.home({ themes: Stage.THEMES, theme: this.theme });
    if (!store.get('introSeen', false)) this.ui.intro();
  }
  setTheme(id) {
    const t = Stage.THEMES.find(t => t.id === id) || Stage.THEMES[0];
    this.theme = t.id; store.set('theme', t.id);
    this.stage.setTheme(t.id); this.audio.setTheme(t.id);
    for (const [k, v] of Object.entries(t.colors)) document.documentElement.style.setProperty('--' + k, v);
  }
  setup(mode) {
    this.view = 'setup'; this.setupFor = mode === 'duo' ? 2 : 1;
    this.ui.setup({ mode, players: store.get('players', []), walls: store.get('walls', 5), pace: store.get('pace', 'normal'), ramp: store.get('ramp', false) });
    this.openCamera().catch(() => {});  // ask early, while someone is at the keyboard
  }
  /** Opening twice at once breaks the first attempt, so everyone waiting shares one. */
  openCamera(id) {
    if (this.opening) return id ? this.opening.then(() => this.openCamera(id)) : this.opening;
    return this.opening = this.tryCamera(id).finally(() => { this.opening = null; });
  }
  async tryCamera(id) {
    const want = id || await this.bestCamera();
    try {
      try { if (id || !this.vision.stream) await this.vision.start(want); }
      catch (e) {
        if (id && this.vision.stream) { this.ui.toast('That camera did not start, so we kept this one'); return true; }
        if (!want || !['OverconstrainedError', 'NotFoundError'].includes(e.name)) throw e;
        await this.vision.start();
      }
      if (id) { store.set('cameraChoice', id); if (this.view === 'play' && this.tracks.length) this.redo = true; }
      // Camera names are only known once access is allowed, so look again for a better one.
      else if (!want) { const best = await this.bestCamera(); if (best && best !== this.vision.deviceId) await this.vision.start(best).catch(() => {}); }
      await this.showCameras();
      return true;
    } catch (e) { this.cameraProblem(e); return false; }
  }
  async showCameras() { this.ui.cameras(await listCameras(), this.vision.deviceId, this.vision.stream); this.showAim(); }
  /** The camera picked last time if it is connected, otherwise a plugged-in one before the built-in one. */
  async bestCamera() {
    const all = (await listCameras().catch(() => [])).filter(c => c.id), mine = store.get('cameraChoice');
    if (all.some(c => c.id === mine)) return mine;
    const plugged = all.filter(c => c.named && !/macbook|imac|facetime|built-?in|iphone|ipad|desk view|virtual/i.test(c.label));
    return (plugged.find(c => /obsbot/i.test(c.label)) || plugged[0])?.id;
  }
  /** Something was plugged in or pulled out. Between games, move to the best camera; during a game only refresh the list. */
  async camerasChanged() {
    if (this.view === 'boot' || this.view === 'error') return;
    if (!this.vision.stream && this.view === 'setup') return void this.openCamera();
    if (this.vision.stream && this.view !== 'play') {
      const best = await this.bestCamera();
      if (best && best !== this.vision.deviceId && this.vision.stream && !this.opening) await this.vision.start(best).catch(() => {});
    }
    await this.showCameras();
  }
  // ---------- choosing who plays, and aiming the camera ----------
  /** Hold the game and show the camera picture, so a grown-up can click the right person. */
  async openPicker() {
    if (['boot', 'error'].includes(this.view) || this.picking) return;
    if (!this.vision.stream && (!await this.openCamera() || !this.vision.stream)) return;
    if (this.picking) return;
    const held = this.view === 'play' && !this.paused;
    if (held) { this.paused = true; this.audio.wall(null); }
    const n = this.view === 'play' && this.active?.length ? this.active.length : this.view === 'setup' ? this.setupFor : 1;
    this.picking = { held, n, tracks: [], others: [], boxes: new Map() };
    this.vision.findMotor().then(() => this.showAim());
    this.showPicker();
  }
  showPicker() {
    const k = this.picking; if (!k) return;
    const names = this.view === 'play' ? (this.active || []).map(p => p.name) : [];
    this.ui.picker({ n: k.n, chosen: k.tracks.length, names, controls: store.get('controls', true) }); this.ui.zone(this.zone);
    this.showAim();
    if (this.vision.latest) this.drawPicker(this.vision.latest);
  }
  drawPicker(r) {
    const k = this.picking, on = p => k.tracks.some(t => t.label === p.label) || (!k.tracks.length && (this.lock?.tracks || this.tracks).some(t => t.label === p.label));
    k.seen = r;
    // Outlines glide, keep their number, and outlast a short dropout, so they are easy to click.
    const now = performance.now();
    for (const p of leftToRight(r.people)) {
      const key = p.id || `label${p.label}`, old = k.boxes.get(key);
      let n = old?.n; if (!n) { const used = [...k.boxes.values()].map(b => b.n); for (n = 1; used.includes(n);) n++; }
      k.boxes.set(key, { n, at: now, on: on(p), id: p.id, label: p.label, box: old ? p.box.map((v, i) => old.box[i] + (v - old.box[i]) * 0.35) : p.box });
    }
    for (const [key, b] of k.boxes) if (now - b.at > 700) k.boxes.delete(key);
    this.ui.pickerFrame(r.canvas, [...k.boxes.values()]);
  }
  /** x and y run from 0 to 1 across the picture. The body under the pointer wins, then the smallest box around it. */
  pickAt(x, y) {
    const r = this.picking?.seen; if (!r) return;
    const label = r.labels[Math.min(r.h - 1, Math.floor(y * r.h)) * r.w + Math.min(r.w - 1, Math.floor(x * r.w))];
    const size = p => (p.box[2] - p.box[0]) * (p.box[3] - p.box[1]), m = 0.02;
    const inside = [...this.picking.boxes.values()].filter(p => x >= p.box[0] - m && x <= p.box[2] + m && y >= p.box[1] - m && y <= p.box[3] + m).sort((a, b) => size(a) - size(b));
    this.choose(r.people.find(p => p.label === label) || this.fromBox(inside[0], r), r);
  }
  fromBox(b, r) { return b && r.people.find(p => (b.id ? p.id === b.id : p.label === b.label)); }
  pickNumber(i) { const k = this.picking; if (k?.seen) this.choose(this.fromBox([...k.boxes.values()].find(b => b.n === i + 1), k.seen), k.seen); }
  choose(p, r) {
    const k = this.picking; if (!p || k.tracks.some(t => t.label === p.label)) return;
    k.tracks.push({ id: p.id, label: p.label, box: p.box, cx: centre(p.box), feet: p.box[3], area: p.area, size: p.box[3] - p.box[1], seen: this.clock });
    this.audio.sfx('gem', { n: k.tracks.length });
    if (k.tracks.length < k.n) { k.others = bystanders(r.people, k.tracks); return this.showPicker(); }
    const same = this.tracks.length === k.n && k.tracks.every(t => this.tracks.some(o => o.label === t.label));
    this.lock = { who: this.view === 'play' ? this.active.map(q => q.id).join() || null : null, tracks: k.tracks.sort((a, b) => a.cx - b.cx), others: bystanders(r.people, k.tracks) };
    this.pickNo = (this.pickNo || 0) + 1;
    // A different body needs its own hole, so measure again. The wall comes back afterwards.
    if (!same && this.tracks.length && this.tracks.every(t => t.calib)) {
      this.tracks.forEach((t, i) => { const q = this.lock.tracks[i]; if (q) Object.assign(t, q, { hist: [], calib: this.posing ? measureBody(q, r) : t.calib }); });
      if (!this.posing) this.redo = true;
    }
    this.others = this.lock.others;
    this.closePicker();
  }
  closePicker() {
    const k = this.picking; if (!k) return;
    this.picking = null; this.ui.picker(null);
    if (k.held && this.paused && this.vision.stream) this.paused = false;
  }
  aimCamera(to) {
    const z = this.vision.ptz, next = {};
    // OBSBOT cameras count their turns the other way round.
    const turn = /obsbot/i.test(this.vision.stream?.getVideoTracks()[0]?.label || '') ? -1 : 1;
    // Zoomed in, the same turn moves the picture further, so take smaller steps.
    const near = z.zoom ? 1 + 2 * ((this.aimed?.zoom ?? z.zoom.value) - z.zoom.min) / (z.zoom.max - z.zoom.min) : 1;
    for (const k of ['pan', 'tilt', 'zoom']) if (z[k] && to[k] != null) {
      const from = this.aimed?.[k] ?? z[k].value, v = to.by ? from + to[k] * (k === 'pan' ? turn : 1) * Math.max(z[k].step, (z[k].max - z[k].min) / (k === 'zoom' ? 30 : 90) / (k === 'zoom' ? 1 : near)) : to[k];
      next[k] = clamp(z[k].min + Math.round((v - z[k].min) / z[k].step) * z[k].step, z[k].min, z[k].max);
    }
    if (!Object.keys(next).length) return;
    this.aimed = { ...this.aimed, ...next };
    clearTimeout(this.aimTimer); this.aimTimer = setTimeout(() => { this.aimed = null; }, 1500);
    clearTimeout(this.settleTimer); this.settleTimer = setTimeout(() => this.settled(), 700);
    this.ui.zoomed(this.aimed.zoom);
    this.vision.aim(next).catch(() => this.ui.toast('The camera did not move'));
  }
  /** The picture changed, so earlier measurements no longer count. */
  settled() {
    if (this.view !== 'play') return;
    if (this.tracks.length && this.tracks.every(t => t.calib) && !this.posing) this.redo = true;
    this.pickNo = (this.pickNo || 0) + 1;
  }
  showAim() {
    const label = this.vision.stream?.getVideoTracks()[0]?.label || '';
    this.ui.aim({ on: !!this.vision.stream, ptz: this.vision.ptz, saved: !!store.get('view', null), obsbot: /obsbot/i.test(label), fixed: this.vision.fixed, old: !this.vision.motor && !this.vision.fixed && !(this.vision.model?.version >= 2) });
  }

  // ---------- speed, and where players stand ----------
  /** Changes count from the next wall on. */
  setPace(v) {
    if (this.cfg) Object.assign(this.cfg, v);
    for (const k of ['pace', 'ramp']) if (v[k] != null) store.set(k, v[k]);
  }
  setZone(z) { Object.assign(this.zone, z); store.set('zone', this.zone); this.ui.zone(this.zone); if (this.vision.latest) this.zoned(this.vision.latest); }
  /** Leave out everyone outside the player zone. People already playing may lean or reach a little further. */
  zoned(r) {
    r.all ??= r.people;
    if (!this.zone.on) { r.people = r.all; return; }
    const z = this.zone.box, mine = [...this.tracks, ...(this.lock?.tracks || [])];
    r.people = r.all.filter(p => {
      const b = p.box, x = centre(b), y = (b[1] + b[3]) / 2, known = mine.some(t => (p.id ? t.id === p.id : Math.abs(t.cx - x) < 0.1)), m = known ? 0.1 : 0;
      const w = Math.min(b[2], z[2]) - Math.max(b[0], z[0]), h = Math.min(b[3], z[3]) - Math.max(b[1], z[1]);
      const share = w > 0 && h > 0 ? w * h / ((b[2] - b[0]) * (b[3] - b[1])) : 0;
      return share >= (known ? 0.3 : 0.5) || (x > z[0] - m && x < z[2] + m && y > z[1] - m && y < z[3] + m);
    });
  }
  async saveView() {
    await this.vision.findMotor();
    const z = this.vision.ptz, v = Object.fromEntries(Object.entries(z).filter(([, a]) => a).map(([k, a]) => [k, this.aimed?.[k] ?? a.value]));
    store.set('view', v); this.showAim(); this.ui.toast('View saved');
  }
  goView() { const v = store.get('view', null); if (v) this.aimCamera(v); }
  resetView() { const z = this.vision.ptz; this.aimCamera({ pan: z.pan && (z.pan.min + z.pan.max) / 2, tilt: z.tilt && (z.tilt.min + z.tilt.max) / 2, zoom: z.zoom?.min }); }

  // ---------- hole width ----------
  /** 1 is the normal width for a level. Smaller is tighter. It counts from the next wall on. */
  setWidth(id, w) {
    const p = this.players.find(p => p.id === id); if (!p) return;
    p.width = clamp(Math.round(w * 10) / 10, 0.4, 1.6);
    const same = q => q.name.trim().toLowerCase() === p.name.trim().toLowerCase();
    for (const q of this.cfg.players) if (q.id === id) q.width = p.width;
    store.set('players', store.get('players', []).map(q => (same(q) ? { ...q, width: p.width } : q)));
    return p.width;
  }
  stepWidth(d) {
    if (this.view !== 'play' || !this.active?.length) return;
    for (const p of this.active) this.setWidth(p.id, (p.width || 1) + d * 0.1);
    this.ui.toast(`Next holes for ${this.active.map(p => `${p.name}: ${Math.round(p.width * 100)}%`).join(', ')}`);
  }
  /** Chrome asks once before a page may move a camera. */
  async allowMove() {
    try { await this.vision.start(this.vision.deviceId, true); }
    catch { this.ui.toast('Chrome needs your OK to move the camera'); }
    await this.showCameras();
    if (!Object.values(this.vision.ptz).some(Boolean)) this.ui.toast('This camera cannot be moved from here');
  }
  /** A loose cable should not cost anyone their score: pause, and carry on when the picture is back. */
  async cameraLost() {
    const lost = this.vision.deviceId;
    this.vision.stopCamera();
    if (this.picking) { this.picking = null; this.ui.picker(null); }
    if (this.view !== 'play') return this.showCameras();
    const run = this.run;
    this.paused = true; this.audio.wall(null);
    this.ui.paused({ reason: 'The camera came unplugged. Plug it back in and we will carry on, or choose another one below.' });
    await this.showCameras();
    while (run === this.run && !this.vision.stream) {
      // Wait for the same camera. Another one sees the room differently, so that is for a grown-up to choose.
      if (!this.opening) await this.vision.start(lost).catch(() => {});
      if (!this.vision.stream) await new Promise(r => setTimeout(r, 1500));
    }
    await this.showCameras();
    if (run === this.run && this.paused) this.setPaused(false);
  }
  cameraProblem(e) {
    this.abandon(); this.view = 'error'; this.ui.hud(null);
    const m = {
      NotAllowedError: ['Camera is blocked', 'Click the camera icon in the address bar and choose Allow. On a Mac, also check System Settings, Privacy & Security, Camera.'],
      NotFoundError: ['No camera found', 'Plug in a camera, or use the one built into this computer.'],
      NotReadableError: ['The camera is busy', 'Close other apps that use the camera, such as Zoom or FaceTime.'],
    }[e.name] || ['The camera did not start', String(e.message || e)];
    this.vision.stopCamera();
    this.ui.error({ title: m[0], body: m[1], button: 'Try again', onClick: async () => { if (await this.openCamera()) this.home(); } });
  }

  // ---------- vision ----------
  onVision(r) {
    const since = Math.min(1, this.clock - (this.resultAt ?? this.clock)); this.resultAt = this.clock;
    this.resultGap = (this.resultGap ?? 0.05) * 0.6 + since * 0.4;   // seconds between camera results
    this.zoned(r);
    this.follow(r.people, r);
    if (this.lock) {
      this.lock.others = this.match(this.lock.tracks, this.lock.others, r.people, r);
      if (this.lock.tracks.some(t => this.clock - t.seen > 6)) this.lock = null;   // gone for good, so choose automatically again
    }
    if (this.picking) { if (this.picking.tracks.length) this.picking.others = this.match(this.picking.tracks, this.picking.others, r.people, r); this.drawPicker(r); }
    const shown = this.tracks.filter(t => t.label);
    if (this.view === 'play') this.stage.setPlayers(r.canvas, r.labels, r.w, r.h, shown.map(t => ({ label: t.label, color: t.player.color })));
    this.watcher?.(r);
    if (this.flight && !this.paused) this.flight.see(r);
    this.drawCV(r);
  }
  /**
   * Labels change between frames, so match each known player to the nearest silhouette of a similar size.
   * A player seen a moment ago must be close by; one who has been gone a while may come back anywhere.
   */
  follow(people, r) { this.others = this.match(this.tracks, this.others, people, r); }
  /** Updates `tracks` in place and returns where the bystanders are. */
  match(tracks, others, people, r) {
    const pairs = [], free = new Set(people);
    const take = (t, p) => {
      free.delete(p);
      Object.assign(t, { id: p.id, label: p.label, box: p.box, cx: centre(p.box), feet: p.box[3], area: t.area * 0.9 + p.area * 0.1, seen: this.clock });
      if (t.hist) {
        t.hist.push({ at: this.clock, box: p.box, cx: legsCentre(r, p) });
        while (t.hist.length && this.clock - t.hist[0].at > 1.3) t.hist.shift();
      }
    };
    // The tracker knows who is who. Guessing by place and size is only for someone it lost.
    for (const t of tracks) { t.label = 0; const p = t.id && people.find(p => p.id === t.id); if (p) take(t, p); }
    for (const t of tracks) for (const p of people) {
      if (t.label || !free.has(p) || (t.id && this.clock - t.seen < 0.25)) continue;
      const gone = this.clock - (t.seen ?? this.clock), d = Math.hypot(centre(p.box) - t.cx, (p.box[3] - t.feet) * 0.5);
      const tall = t.size ? (p.box[3] - p.box[1]) / t.size : 1, area = Math.abs(Math.log(p.area / t.area));
      const similar = gone > 8 || (tall > 0.45 && tall < 1.45);   // keeps a grown-up from taking a child's place
      const near = gone < 0.6 ? d < 0.13 : gone < 1.5 ? d < 0.3 : true;
      // Someone who was already standing there as a spectator is not the missing player.
      const watching = gone > 0 && gone < 3 && others?.some(o => (p.id ? o.id === p.id : Math.abs(o.x - centre(p.box)) < 0.07));
      if (similar && near && !watching) pairs.push([d + area * 0.2, t, p]);
    }
    for (const [, t, p] of pairs.sort((a, b) => a[0] - b[0])) if (!t.label && free.has(p)) take(t, p);
    if (!tracks.length) return [];   // nobody is known yet, so nobody is a bystander
    return tracks.every(t => t.label) ? bystanders([...free], tracks) : others;
  }
  drawCV(r) {
    if (!this.cv) return this.ui.cv({ on: false });
    const s = this.vision.stats, m = this.vision.model || {};
    this.ui.cv({
      on: true, model: m.model, device: m.device, ms: s.ms, fps: s.fps, project: (x, y) => this.stage.project(x, y),
      people: (r?.people || []).map(p => { const t = this.tracks.find(t => t.label === p.label); return { box: p.box, conf: p.conf, color: t?.player.color || '#ffffff', name: t?.player.name || 'person' }; }),
    });
  }

  // ---------- a game ----------
  async start(cfg) {
    this.cfg = cfg;
    this.remember(cfg);
    store.set('walls', cfg.walls); this.setPace({ pace: cfg.pace, ramp: cfg.ramp });
    if (cfg.theme) this.setTheme(cfg.theme);
    this.abandon();
    const run = this.run;
    if (!this.vision.stream && !await this.openCamera()) return;
    if (run !== this.run) return;
    for (const p of this.photos) URL.revokeObjectURL(p.url);
    this.photos = []; this.team = 0; this.tracks = [];
    this.players = cfg.players.map(p => ({ ...p, score: 0, stars: 0, streak: 0, hearts: cfg.mode === 'endless' ? 3 : undefined, used: [], depth: 0, width: p.width || 1 }));
    this.view = 'play'; this.stage.setMenu(false); this.audio.music('play');
    this.wallNo = 0; this.wallsTotal = cfg.walls; this.active = [];
    try {
      await this[cfg.mode]();
      this.finish();
    } catch (e) {
      if (e === STOP) return;
      console.error(e);
      this.home(); this.ui.toast('Something went wrong, so we came back here. Try again!');
    }
  }

  /** Small modes use a few of the saved players, so keep the rest of the family on the list. */
  remember({ mode, players, hard }) {
    const key = p => p.name.trim().toLowerCase(), now = players.map(({ name, emoji, color, level, width }) => ({ name, emoji, color, level, width }));
    if (mode === 'party' || mode === 'copycat') return store.set('players', now);
    const old = store.get('players', []).map(o => { const p = now.find(p => key(p) === key(o)); return p ? { ...p, level: hard ? o.level : p.level } : o; });
    store.set('players', [...old, ...now.map(p => (hard ? { ...p, level: 'wild' } : p)).filter(p => !old.some(o => key(o) === key(p)) && !/^player \d$/i.test(p.name))].slice(0, 12));
  }

  /** Turns of up to three walls, so children swap often without spending the whole time swapping. */
  async party() {
    const total = this.cfg.walls;
    for (let done = 0; done < total;) {
      const n = Math.min(total - done === 4 ? 2 : 3, total - done);
      for (const p of this.players) await this.walls([p], done, n, i => (done + i) / total);
      done += n;
    }
  }
  async duo() { await this.walls(this.players.slice(0, 2), 0, this.cfg.walls, i => i / this.cfg.walls); }
  async endless() {
    const p = this.players[0];
    this.wallsTotal = 0;
    await this.walls([p], 0, Infinity, i => clamp(i / 14), i => Math.max(0.45, 0.95 ** i), out => {
      if (!out[0].pass) { p.hearts--; if (p.hearts === 1) this.ui.toast('Last heart!'); }
      return p.hearts > 0;
    });
  }
  /** Measure, then fly `n` walls. Skipping an absent player ends a turn early; a changed camera only means measuring again. */
  async walls(players, done, n, progress, speed = () => 1, after = () => true) {
    const alone = this.cfg.mode !== 'party';
    let ready = false;
    for (let i = 0; i < n;) {
      if (!ready) {
        ready = await this.turn(players, done + i);
        if (!ready) { if (alone) continue; return; }
      }
      const out = await this.poseWall(players, done + i + 1, progress(i), speed(i));
      if (!out) { if (!this.redo && !alone) return; this.redo = false; ready = false; continue; }
      if (!after(out)) return;
      i++;
    }
  }
  async copycat() {
    const P = this.players;
    for (let w = 1; w <= this.cfg.walls; w++) {
      for (let i = 0; i < P.length; i++) {
        const maker = P[i], next = P[(i + 1) % P.length];
        const shot = await this.makePose(maker, next, w) || await this.makePose(maker, next, w);
        if (!shot || !await this.turn([next], w - 1)) continue;
        const c = this.tracks[0].calib;
        const hole = holeFromMask(moveMask(shot, c), 640, 360, 1, { pad: (next.rules = rulesFor(next)).pad, name: `${maker.name}'s pose`, emoji: maker.emoji, tip: `Copy ${maker.name}!`, calib: c });
        if (!hole) { this.ui.toast('That pose got away! Next one.'); continue; }
        if (await this.fly([next], [trimGems(hole)], w, 1)) next.depth++;
        this.redo = false;
      }
    }
  }

  async makePose(maker, next, round) {
    if (!await this.turn([maker], round - 1, `${maker.name}, make a pose!`)) return null;
    const t = this.tracks[0];
    this.skipped = false; this.posing = true;
    for (let s = 6; s > 0; s--) {
      this.ui.maker({ maker, next, seconds: s, state: s > 3 ? 'pose' : 'hold' });
      if (s <= 3) this.audio.sfx('tick');
      if (s === 6) this.audio.say('Strike a pose! Feet on the floor!');
      if (await this.until(() => this.skipped, 1)) break;
    }
    let shot = null;
    const grab = r => { if (t.label) shot = { labels: r.labels, w: r.w, h: r.h, label: t.label, calib: t.calib }; };
    this.watcher = grab;
    try { await this.until(() => shot, 5); } finally { this.watcher = null; this.posing = false; }
    if (!shot) { this.ui.clearCenter(); this.ui.toast('We could not see you. Try again!'); return null; }
    this.audio.sfx('shutter'); this.stage.flash('#ffffff', 0.8);
    this.ui.maker({ maker, next, seconds: 0, state: 'taken' });
    await this.wait(1.3); this.ui.clearCenter();
    return shot;
  }

  /** Announce who is up, then wait until they stand in view, and measure them. False means the turn was skipped. */
  async turn(players, wallsDone, title) {
    const old = this.active, before = this.tracks[0];
    const swap = old.length && players[0].id !== old[0].id && before ? { h: before.size, cx: before.cx } : null;
    if (this.lock) {
      // The chosen person stays chosen for as long as the same player is up.
      const ids = players.map(p => p.id).join();
      if (this.lock.who == null && this.lock.tracks.length === players.length) this.lock.who = ids;
      if (this.lock.who !== ids) this.lock = null;
    }
    this.active = players; this.tracks = []; this.pose = null; this.landed = false; this.stage.setGuide(0);
    const names = players.map(p => p.name).join(' and ');
    this.ui.turn({ player: players.length > 1 ? { ...players[0], name: names } : players[0], wall: wallsDone + 1, walls: this.wallsTotal });
    this.audio.sfx('join'); this.audio.say(title || LINES.turn(names), { interrupt: true });
    await this.wait(swap ? 2.6 : 2); this.ui.clearCenter();
    return this.measure(players, swap);
  }
  async measure(players, swap) {
    const n = players.length, names = players.map(p => p.name);
    let good = 0, close = 0, changed = 0, state = 'searching', samples = [], last = null, seenAt = -9, best = [], crowd = false, pickNo = this.pickNo, held = null, heldAt = 0;
    const started = this.clock;
    this.skipped = false;
    this.watcher = r => {
      const now = this.clock, dt = last == null ? 0 : Math.min(0.2, now - last); last = now;
      const lock = this.lock?.tracks.length === n ? this.lock : null;
      if (pickNo !== this.pickNo) { pickNo = this.pickNo; good = 0; samples = []; this.tracks = []; }
      if (lock) swap = null;
      best = lock ? lock.tracks.map(t => t.label && r.people.find(p => p.label === t.label)).filter(Boolean).sort((a, b) => centre(a.box) - centre(b.box)) : choosePlayers(r.people, n);
      if (!lock && r.people.some(p => p.id)) {
        // Stay with the same people unless someone else has clearly taken the spot.
        const key = best.map(p => p.id).join(), kept = held?.map(id => r.people.find(p => p.id === id));
        if (!held || held.join() === key || kept.some(p => !p)) { held = best.length === n ? best.map(p => p.id) : null; heldAt = now; }
        else if (now - heldAt < 0.8) best = kept;
        else { held = best.map(p => p.id); heldAt = now; good = 0; samples = []; }
      }
      crowd = !lock && n === 1 && r.people.some(p => p !== best[0] && p.area > best[0].area * 0.6);
      // Give children time to swap places: wait until the spot was empty or a different body stands there.
      if (swap) {
        const h = best[0] ? best[0].box[3] - best[0].box[1] : 0;
        const other = !best[0] || Math.abs(centre(best[0].box) - 0.5) > 0.24 || h < swap.h * 0.88 || h > swap.h * 1.25;
        changed = other ? changed + dt : 0;
        if (changed > (best[0] ? 0.8 : 0.4) || now - started > 9) swap = null;
        else { state = 'swap'; this.tracks = []; return; }
      }
      if (best.length < n) { state = 'searching'; if (now - seenAt > 0.4) { good = 0; samples = []; this.tracks = []; } return; }
      seenAt = now;
      if (this.tracks.length !== n) this.tracks = players.map(p => ({ player: p, hist: [] }));
      best.forEach((p, i) => Object.assign(this.tracks[i], { id: p.id, label: p.label, box: p.box, cx: centre(p.box), feet: p.box[3], area: p.area, seen: now }));
      this.others = r.people.filter(p => !best.includes(p)).map(p => ({ id: p.id, x: centre(p.box) }));
      const q = best.map(p => standingQuality(p, p.box)).find(q => !q.ok);
      // Room for both to stretch their arms without bumping.
      const gap = n > 1 ? centre(best[1].box) - centre(best[0].box) : 1, tall = best.reduce((s, p) => s + p.box[3] - p.box[1], 0) / n;
      state = q ? q.reason : gap < Math.min(0.42, 1.15 * tall * 9 / 16) ? 'crowded' : 'hold';
      // In a small room the feet never fit in the picture. Give them a moment to step back, then play from here.
      close = state === 'too_close' && best.every(p => p.box[1] > 0.02) ? close + dt : state === 'hold' ? close : 0;
      if (close > 5 && state === 'too_close') state = 'hold';
      if (state === 'hold') { good += dt; samples.push(best.map(p => measureBody(p, r))); if (samples.length > 40) samples.shift(); }
      else { good = Math.max(0, good - dt * 2); if (!good) samples = []; }
      this.lastSeen = r;
    };
    const HOLD = 1.1;
    let hint = '', saidAt = -9, swapAt = -9;
    const steady = new Steady(), alone = new Steady();
    const sides = `${names[0]} on the left, ${names[1]} on the right`;
    try {
      await this.until(() => {
        // `state` follows every camera frame; `shown` is what people read.
        const waiting = last == null && this.clock - started < 0.5;
        const shown = waiting ? 'searching' : steady.set(state, this.clock, state === 'hold' ? { hold: 0.15, min: 0.5 } : steady.value === 'hold' ? { hold: 0.5 } : undefined);
        const busy = !waiting && alone.set(crowd, this.clock);
        const text = { swap: `Swap! ${names[0]}, step in`, searching: n > 1 ? sides : `${names[0]}, step in front of the camera`, too_close: 'Take a few steps back', too_far: 'Come a little closer', off_side: 'Move to the middle', not_upright: 'Stand tall, arms by your sides', crowded: 'Spread out, arms wide!', hold: 'Perfect! Hold still' }[shown];
        const sub = shown === 'swap' ? 'Press Space when you are ready' : busy ? `Wrong person? Press P and click ${names[0]}` : shown === 'searching' && this.zone.on && this.vision.latest?.all?.length > this.vision.latest?.people.length ? 'Step into the player zone. Press P to change it' : this.clock - started > 12 && shown !== 'hold' ? (shown === 'searching' ? 'Press Space to skip this turn' : 'Press Space to play from here') : n > 1 && shown !== 'searching' ? sides : shown === 'hold' ? 'Getting your wall ready' : 'We need to see you from head to toe';
        if (!waiting) this.ui.calibrate({ title: text, sub, state: { crowded: 'off_side', swap: 'searching' }[shown] || shown, progress: clamp(good / HOLD), names: players });
        if (!waiting && shown !== 'hold' && (shown !== hint || this.clock - saidAt > 6) && this.clock - saidAt > 1.5) { hint = shown; saidAt = this.clock; this.audio.say(text); }
        if (shown === 'swap') swapAt = this.clock;   // the words on screen stay true for a moment
        if (this.skipped) {
          this.skipped = false;
          if (state === 'swap' || this.clock - swapAt < 1) { swap = null; state = 'searching'; }
          else if (best.length < n || !this.lastSeen) { samples = []; return true; }
          else { if (!samples.length) samples = [best.map(p => measureBody(p, this.lastSeen))]; return true; }
        }
        return good >= HOLD && samples.length >= 3;
      });
    } finally { this.watcher = null; }
    this.ui.clearCenter();
    if (!samples.length || this.tracks.length !== n) { this.tracks = []; await this.wait(0.3); return false; }
    this.tracks.forEach((t, i) => {
      t.calib = Object.fromEntries(['cx', 'feet', 'h'].map(k => [k, median(samples.map(s => s[i][k]))]));
      t.size = t.box[3] - t.box[1]; t.cut = t.box[3] > 0.985;
    });
    this.setFloor();
    this.audio.sfx('lock');
    return true;
  }
  setFloor() { this.stage.setFloor(clamp(Math.max(...this.tracks.map(t => t.calib.feet)), 0.5, 0.99)); }
  /** Between walls, quietly follow a child who drifted closer or sideways. Only plain standing moments count. */
  remeasure() {
    for (const t of this.tracks) {
      const still = t.hist.filter(x => this.clock - x.at < 1.3 && (x.box[2] - x.box[0]) * 16 / 9 < 0.5 * (x.box[3] - x.box[1]));
      if (still.length < 5) continue;
      const c = t.calib, m = f => median(still.map(f));
      c.cx = clamp(m(x => x.cx), 0.12, 0.88);
      if (t.cut || m(x => x.box[3]) > 0.985) continue;
      const k = m(x => x.box[3] - x.box[1]) / c.h;
      c.feet = m(x => x.box[3]);
      // Raised arms make the box taller, so growth is only believed a little, unless it is clearly someone else.
      const sure = still.length >= 18 && (k < 0.75 || k > 1.35);
      if (sure) { c.h *= k; t.size = c.h; } else if (k > 0.75 && k < 1.35) c.h *= clamp(k, 0.9, 1.03);
    }
    this.setFloor();
  }

  async poseWall(players, number, progress, speed = 1) {
    this.remeasure();
    const holes = players.map((p, i) => {
      // Later walls get harder within the player's own level.
      const L = p.rules = rulesFor(p);
      const [{ pose, flip }] = L.climbs && Math.random() < 0.35 + 0.1 * p.depth ? [{ pose: mixPose(Math.random, p.used.slice(-3)), flip: Math.random() < 0.5 }]
        : pickPoses(1, { levelKey: p.level, seed: Math.floor(Math.random() * 1e9), avoid: p.used, progress });
      p.used.push(pose.id); if (p.used.length > 12) p.used.shift();
      return Object.assign(trimGems(poseHole(pose, this.tracks[i].calib, { pad: L.pad, flip })), { pose, flip });
    });
    const out = await this.fly(players, holes, number, speed * (1 - 0.2 * progress));
    if (out) for (const p of players) p.depth++;
    return out;
  }

  /** One wall, from far away to the verdict. */
  async fly(players, holes, number, speed) {
    const { stage, audio, ui } = this;
    this.landed = false; this.wallNo = number; this.pose = { name: holes.map(h => h.name).join(' + '), emoji: holes.map(h => h.emoji).join(' '), tip: holes.length > 1 ? 'One hole each!' : holes[0].tip };
    this.holes = holes;
    stage.setWall({ holes, colors: players.map(p => p.color), number, title: this.pose.name });
    stage.setProgress(0); stage.setGuide(1);
    audio.say(holes.length > 1 ? 'One hole each!' : holes[0].tip || holes[0].name, { interrupt: true });
    if (number === 1 || this.tracks.some(t => !t.warm)) {
      for (const c of [3, 2, 1]) { ui.count(c); audio.sfx('count'); await this.wait(0.7); }
      ui.count('GO!'); audio.sfx('go');
      if (!globalThis.speechSynthesis?.speaking) audio.say('Go!');
      this.tracks.forEach(t => { t.warm = true; });
    }
    // Endless modes already speed up by themselves.
    const quicker = this.cfg.ramp && this.cfg.mode !== 'endless' ? Math.max(0.35, 0.88 ** (number - 1)) : 1;
    if (quicker < 1) ui.toast(`Round ${number}: quicker!`);
    const secs = Math.max(FASTEST, (PACE[this.cfg.pace] || 1) * quicker * Math.max(...players.map(p => (p.rules.climbs ? p.rules.speed : Math.max({ easy: 5, normal: 4, wild: 3 }[p.level], p.rules.speed * speed)))));
    this.skipped = false;
    const f = this.flight = new Flight(this, players, holes, secs);
    await this.until(() => f.done);
    this.flight = null;
    if (f.dropped) { audio.wall(null); audio.setIntensity(0); stage.setGuide(0); stage.clearWall(); this.scale = 1; this.pose = null; ui.clearCenter(); return null; }
    this.landed = true;
    const fits = f.verdict(), out = fits.map((fit, i) => judge(fit, holes[i], players[i].rules));
    this.last = { fits, out };
    const all = out.every(o => o.pass);
    // Hold the moment for a beat so everyone sees it.
    this.scale = 0.05; audio.sfx('shutter'); stage.flash('#ffffff', 0.35);
    this.snap(players, out);
    await this.wait(0.35);
    this.scale = 1; audio.wall(null); audio.setIntensity(0); stage.setGuide(0);

    if (all) {
      const tail = { t: 0, step: dt => { tail.t += dt; stage.setProgress(1 + 0.35 * clamp(tail.t / 0.45)); }, see() {} };
      this.flight = tail;
      audio.sfx('whoosh');
      out.forEach((o, i) => stage.whoosh(i, o.stars));
    } else {
      const i = out.findIndex(o => !o.pass), t = this.tracks[i];
      const b = t.box || holes[i].bbox;
      stage.smash({ x: centre(b), y: b[1] + (b[3] - b[1]) * 0.4 });
      audio.sfx('smash'); setTimeout(() => audio.sfx('boing'), 250);
    }
    let points = 0;
    out.forEach((o, i) => {
      const p = players[i];
      p.streak = o.pass ? p.streak + 1 : 0;
      const pts = o.pass ? Math.round(o.points * (1 + 0.1 * Math.min(5, p.streak - 1)) / 5) * 5 : 0;
      p.score += pts; p.stars += o.stars; this.team += pts; points += pts;
      if (pts && players.length > 1) { const b = this.tracks[i].box || holes[i].bbox, s = stage.project(centre(b), b[1]); ui.popup(`+${pts}`, s.x, s.y, p.color); }
    });
    const stars = Math.min(...out.map(o => o.stars));
    const kind = !all ? 'smash' : out.every(o => o.perfect) ? 'perfect' : stars >= 2 ? 'great' : 'pass';
    const set = kind === 'smash' || kind === 'perfect' ? kind : 'pass', own = THEME_LINES[this.theme]?.[set];
    const line = pick(own && Math.random() < 0.6 ? own : LINES[set]);
    if (all) { audio.sfx(kind === 'perfect' ? 'perfect' : 'pass'); audio.sfx('cheer'); }
    const streak = players.length === 1 ? players[0].streak : 0;
    if (streak >= 3) { audio.sfx('combo', { n: streak }); }
    ui.result({ kind, stars, points, text: line });
    audio.say(line, { interrupt: true });
    await this.wait(2.1);
    this.flight = null; stage.clearWall(); this.pose = null; ui.clearCenter();
    await this.wait(0.5);
    return out;
  }

  snap(players, out) {
    try {
      const c = this.stage.photo(), mode = this.cfg.mode;
      const entry = { url: '', name: players.map(p => p.name).join(' and '), label: out.every(o => o.pass) ? (out.every(o => o.perfect) ? 'Perfect!' : 'Through!') : 'Splat!', stars: Math.min(...out.map(o => o.stars)), mode };
      c.toBlob(b => { if (b) { entry.url = URL.createObjectURL(b); this.photos.push(entry); while (this.photos.length > 40) URL.revokeObjectURL(this.photos.shift().url); } }, 'image/jpeg', 0.9);
    } catch (e) { console.warn('photo skipped', e); }
  }

  finish() {
    const mode = this.cfg.mode;
    const ranked = [...this.players].sort((a, b) => b.score - a.score).map(({ name, emoji, color, score, stars }) => ({ name, emoji, color, score, stars }));
    let best = null;
    if (mode === 'endless') {
      const n = Math.max(0, this.wallNo - 3), slot = (this.cfg.hard ? 'bestImpossible' : 'best') + ((this.cfg.pace || 'normal') === 'normal' ? '' : `.${this.cfg.pace}`), old = store.get(slot, 0);
      best = { walls: n, record: Math.max(n, old), isNew: n > old }; store.set(slot, best.record);
    }
    this.view = 'results'; this.tracks = []; this.stage.setPlayers(null, null, 0, 0, []);
    this.ui.hud(null); this.stage.setMenu(true); this.audio.music('results'); this.audio.sfx('fanfare');
    this.audio.say(mode === 'duo' ? (LINES.team || 'What a team!') : mode === 'endless' ? `You flew through ${best.walls} walls!` : ranked.length > 1 && ranked[0].score > ranked[1].score ? LINES.winner(ranked[0].name) : 'What a show! Well played!');
    // Up to 12 photos, spread over the whole game so everyone appears.
    const ph = this.photos, photos = ph.length <= 12 ? ph : Array.from({ length: 12 }, (_, i) => ph[Math.round(i * (ph.length - 1) / 11)]);
    this.ui.results({ mode, ranked, photos, best, team: mode === 'duo' ? this.team : null });
  }

  drawHud() {
    const f = this.flight;
    this.ui.hud({
      mode: this.cfg.mode, wall: this.wallNo, walls: this.wallsTotal, pose: this.pose,
      progress: f?.p ?? (this.pose && this.landed ? 1 : 0), combo: this.active.length === 1 ? this.active[0].streak : 0,
      fits: f?.live || [],
      players: this.players.map(p => ({ name: p.name, emoji: p.emoji, color: p.color, score: p.score, hearts: p.hearts, active: this.active.includes(p) })),
    });
  }
}

/** The wall's flight and the fit measured along the way. */
class Flight {
  constructor(game, players, holes, secs) {
    Object.assign(this, { game, players, holes, secs, t: 0, p: 0, done: false });
    this.live = players.map(p => ({ value: 0, ok: false, color: p.color }));
    this.history = players.map(() => []); this.lit = holes.map(h => h.gems.map(() => false)); this.beat = 0;
  }
  step(dt) {
    if (this.done || !dt) return;
    const g = this.game, away = g.tracks.filter(t => g.clock - (t.seen ?? -9) > 0.9);
    if (g.redo) { this.done = this.dropped = true; return; }
    if (away.length && this.goneAt == null) return this.waitFor(away);
    if (this.goneAt != null) {
      // Someone at the edge of the picture blinks in and out. Go on once everyone has been in view for a moment.
      const gap = clamp(2.2 * (g.resultGap || 0.05), 0.25, 0.85);   // allow for a slow computer
      const missing = g.tracks.filter(t => g.clock - (t.seen ?? -9) > gap);
      this.backAt = missing.length ? null : this.backAt ?? g.clock;
      if (missing.length || g.clock - this.backAt < gap + 0.35) return this.waitFor(missing);
      this.goneAt = null; g.skipped = false; g.ui.clearCenter();
    }
    const left = this.secs * (1 - this.t);
    g.scale = left < 0.3 ? 0.45 : 1;   // slow motion just before contact
    this.t = Math.min(1, this.t + dt / this.secs);
    this.p = this.t ** 1.7;
    g.stage.setProgress(this.p); g.audio.wall(this.p); g.audio.setIntensity(this.p);
    if (left < 3.2 && Math.ceil(left) !== this.beat) { this.beat = Math.ceil(left); if (this.beat <= 3 && this.beat > 0) g.audio.sfx('tick'); }
    if (!this.froze && left < 1.6 && this.secs > 4) { this.froze = true; g.audio.say('hold'); }
    if (this.t >= 1) this.done = true;
  }
  /** Someone ran off: hold the wall, keep asking, and let a grown-up skip it. */
  waitFor(away) {
    const g = this.game;
    if (this.goneAt == null) {
      this.who = new Steady(); this.backAt = null;
      this.goneAt = g.clock; this.askedAt = -9; g.audio.wall(null); g.scale = 1; g.skipped = false;
      g.tracks.forEach((t, i) => { if (away.includes(t)) { this.live[i] = { value: 0, ok: false, color: t.player.color }; g.stage.setFit(i, { outside: 0, gems: this.holes[i].gems.map(() => false), ok: false, heat: 0 }); } });
    }
    // Keep naming the same person until it is clear that someone else is missing.
    const key = away.map(t => g.tracks.indexOf(t)).join(), who = [...(key ? this.who.set(key, g.clock) : this.who.value)].filter(c => c !== ',').map(i => g.tracks[i].player);
    const names = who.map(p => p.name).join(' and ');
    const off = g.vision.ws?.readyState !== 1, waited = g.clock - this.goneAt;
    if (off) this.offAt = g.clock;
    if (away.length && !off && g.clock - this.askedAt > 6) { this.askedAt = g.clock; g.audio.say(`Come back, ${names}!`); }
    g.ui.calibrate({ state: 'searching', names: who, title: off ? 'Reconnecting to the camera brain' : `Come back, ${names}!`, sub: off && waited > 5 ? 'Open Play.command again if its window was closed' : 'The wall is waiting. Press Space to skip it' });
    if (g.skipped || (!off && g.clock - Math.max(this.goneAt, this.offAt ?? -9) > 45)) { g.skipped = false; this.done = this.dropped = true; }
  }
  see(r) {
    const g = this.game;
    this.players.forEach((pl, i) => {
      const t = g.tracks[i];
      if (!t?.label) return;
      const fit = scoreFit(r.labels, r.w, r.h, t.label, this.holes[i]);
      const v = judge(fit, this.holes[i], pl.rules);
      this.history[i].push({ fit, v, at: r.time }); if (this.history[i].length > 60) this.history[i].shift();
      const L = pl.rules, got = fit.gems.filter(Boolean).length, need = Math.max(1, fit.gems.length);
      const value = clamp(0.65 * clamp(1 - (fit.outside - L.maxOutside * 0.5) / 0.45) + 0.35 * got / need);
      this.live[i] = { value: v.pass ? Math.max(0.75, value) : Math.min(0.72, value), ok: v.pass, color: pl.color };
      fit.gems.forEach((on, k) => { if (on && !this.lit[i][k]) g.audio.sfx('gem', { n: k }); this.lit[i][k] = on; });
      g.stage.setFit(i, { outside: fit.outside, gems: fit.gems, ok: v.pass, heat: clamp((this.p - 0.5) * 2) });
    });
  }
  /** The best moment in the last third of a second counts, which also covers camera delay. */
  verdict() {
    const now = performance.now();
    return this.history.map(h => {
      const recent = h.filter(x => now - x.at < 450), use = recent.length ? recent : h.slice(-3);
      const best = use.sort((a, b) => b.v.points - a.v.points || b.v.stars - a.v.stars || a.fit.outside - b.fit.outside)[0];
      return best?.fit || { outside: 1, fill: 0, gems: [], present: false };
    });
  }
}

const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];

/** Stars outside the picture could never be reached. */
function trimGems(hole) {
  const seen = hole.gems.filter(g => g.y < 0.97 && g.y > 0.02 && g.x > 0.02 && g.x < 0.98);
  if (seen.length) hole.gems = seen;
  return hole;
}

/** Players stand in the middle (or one on each side). Position decides first, so a bigger person at the edge is left out. */
function choosePlayers(people, n) {
  const big = Math.max(0, ...people.map(p => p.area)), real = people.filter(p => p.area > big * 0.2);
  if (n === 1) {
    const mid = real.filter(p => Math.abs(centre(p.box) - 0.5) < 0.2), from = mid.length ? mid : real;
    return from.sort((a, b) => b.area * (1.2 - 2 * Math.abs(centre(b.box) - 0.5)) - a.area * (1.2 - 2 * Math.abs(centre(a.box) - 0.5))).slice(0, 1);
  }
  const by = x => (a, b) => Math.abs(centre(a.box) - x) - Math.abs(centre(b.box) - x);
  const left = real.filter(p => centre(p.box) < 0.5).sort(by(0.27))[0], right = real.filter(p => centre(p.box) >= 0.5).sort(by(0.73))[0];
  const two = left && right ? [left, right] : real.sort((a, b) => b.area - a.area).slice(0, 2);
  return two.sort((a, b) => centre(a.box) - centre(b.box));
}

/** Middle of the lower body, which waving arms do not move. */
function legsCentre({ labels, w, h }, { label, box }) {
  let sum = 0, n = 0;
  for (let y = Math.round((box[1] + (box[3] - box[1]) * 0.65) * h); y < Math.min(h, box[3] * h); y += 3)
    for (let x = Math.floor(box[0] * w); x < box[2] * w; x += 2) if (labels[y * w + x] === label) { sum += x; n++; }
  return n > 8 ? (sum / n + 0.5) / w : centre(box);
}

/** Standing size of a person. With the feet out of the picture, judge height from the head and the body width. */
function measureBody(p, r) {
  const { box } = p, c = calibFromBox(box);
  if (box[3] < 0.992) return { ...c, cx: legsCentre(r, p) };
  const seen = box[3] - box[1], wide = (box[2] - box[0]) / 0.2, head = headHeight(r, p);
  const h = head ? clamp(Math.min(head / 0.165, (head / 0.165 + wide) / 2), seen * 1.02, seen * 2.1) : clamp(wide, seen * 1.02, seen * 1.4);
  return { cx: c.cx, h, feet: box[1] + h };
}
/** Top of the head to the narrowest part of the neck, or 0 when the outline does not show a neck. */
function headHeight({ labels, w, h }, { label, box }) {
  const top = Math.round(box[1] * h), rows = [];
  for (let y = top; y < Math.min(h, box[3] * h); y++) {
    let n = 0;
    for (let x = Math.floor(box[0] * w); x < box[2] * w; x++) if (labels[y * w + x] === label) n++;
    rows.push(n);
  }
  let max = 0, neck = -1;
  for (let i = 0; i < rows.length * 0.6; i++) {
    if (neck < 0) { if (rows[i] >= max) max = rows[i]; else if (rows[i] < max * 0.86) neck = i; }
    else if (rows[i] <= rows[neck]) neck = i;
    else if (rows[i] > rows[neck] * 1.35) return neck / h;
  }
  return 0;
}

/** Resize a pose from the maker's body to the next player's body and spot. */
function moveMask({ labels, w, h, label, calib: a }, b) {
  const out = new Uint8Array(w * h), k = a.h / b.h;
  for (let y = 0; y < h; y++) {
    const sy = Math.round((a.feet + ((y + 0.5) / h - b.feet) * k) * h - 0.5);
    if (sy < 0 || sy >= h) continue;
    for (let x = 0; x < w; x++) {
      const sx = Math.round((a.cx + ((x + 0.5) / w - b.cx) * k) * w - 0.5);
      if (sx >= 0 && sx < w && labels[sy * w + sx] === label) out[y * w + x] = 1;
    }
  }
  return out;
}

async function listCameras() {
  return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, named: !!d.label, label: d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '').replace(/^(OBSBOT (?!Virtual).+) Camera$/, '$1') || `Camera ${i + 1}` }));
}
