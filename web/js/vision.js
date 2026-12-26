// Camera in, silhouettes out. Every mask is delivered with the exact frame it came from, so the cutout never lags its picture.
export const FRAME_W = 1280, FRAME_H = 720, MASK_W = 640, MASK_H = 360;

export class Vision {
  constructor() {
    this.onResult = null;      // ({canvas, labels, w, h, people, ms, time}) => void
    this.stats = { fps: 0, ms: 0, lag: 0 };
    this.video = Object.assign(document.createElement('video'), { playsInline: true, muted: true });
    this.small = new OffscreenCanvas(MASK_W, MASK_H);
    this.pool = [0, 1, 2, 3].map(() => { const c = document.createElement('canvas'); c.width = FRAME_W; c.height = FRAME_H; return c; });
    this.pending = new Map(); this.id = 0; this.latest = null; this.running = false; this.sendTime = 0;
  }
  static async cameras() { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); }

  async waitForModel(onStatus) {
    for (;;) {
      let s = null;
      try { s = await (await fetch('/health')).json(); } catch {}
      if (s?.error) throw new Error(s.error);
      if (s?.ready) { this.model = s; return s; }
      onStatus?.(s ? 'loading' : 'offline');
      await new Promise(r => setTimeout(r, 500));
    }
  }

  /** True when Chrome may move and zoom the camera for this page. */
  async canMove() { try { return (await navigator.permissions.query({ name: 'camera', panTiltZoom: true })).state === 'granted'; } catch { return false; } }
  /** Laptop cameras, and cameras Chrome was allowed to move but found nothing to move. */
  get fixed() { const t = this.stream?.getVideoTracks()[0]; return !!t && (/macbook|imac|facetime|built-?in|integrated|studio display/i.test(t.label) || this.mayMove === t.label) && !Object.values(this.ptz).some(Boolean); }
  /** Aim and zoom ranges with their current values, or null for each one this camera does not offer. */
  get ptz() {
    if (this.motor) return { pan: null, tilt: null, zoom: null, ...this.motor };
    const t = this.stream?.getVideoTracks()[0], caps = t?.getCapabilities?.() || {}, now = t?.getSettings() || {};
    return Object.fromEntries(['pan', 'tilt', 'zoom'].map(k => [k, caps[k]?.max > caps[k]?.min ? { min: caps[k].min, max: caps[k].max, step: caps[k].step || 1, value: now[k] ?? caps[k].min } : null]));
  }
  /** The game engine can turn most USB cameras by itself. Without that, Chrome may be able to. */
  async findMotor() {
    const label = this.stream?.getVideoTracks()[0]?.label || '';
    let m = null;
    try { const r = await fetch('/camera?label=' + encodeURIComponent(label)); if (r.ok) m = await r.json(); } catch {}
    if (label !== (this.stream?.getVideoTracks()[0]?.label || '')) return;
    this.motor = m && Object.keys(m).length ? m : null;
  }
  async send(to) {
    if (!this.motor) return this.stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [to] });
    const label = this.stream?.getVideoTracks()[0]?.label || '';
    const r = await fetch('/camera?label=' + encodeURIComponent(label), { method: 'POST', body: JSON.stringify(to) });
    if (!r.ok) throw new Error('camera');
    this.motor = await r.json();
  }
  /** Move the camera. Calls that arrive while it is busy are merged into one. */
  async aim(to) {
    this.aimTo = { ...this.aimTo, ...to };
    if (this.aiming) return;
    this.aiming = true;
    try { while (this.aimTo) { const next = this.aimTo; this.aimTo = null; await this.send(next); } }
    finally { this.aiming = false; this.aimTo = null; }
  }

  /** `move` asks Chrome for permission to aim and zoom as well. */
  async start(deviceId, move = false) {
    const video = { width: { ideal: FRAME_W }, height: { ideal: FRAME_H }, frameRate: { ideal: 30 } };
    if (deviceId) video.deviceId = { exact: deviceId };
    if (move || await this.canMove()) video.pan = video.tilt = video.zoom = true;
    const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    this.stopCamera();
    this.stream = stream;
    if (video.pan) this.mayMove = stream.getVideoTracks()[0].label;
    this.deviceId = this.stream.getVideoTracks()[0].getSettings().deviceId;
    this.stream.getVideoTracks()[0].onended = () => this.onCameraLost?.();
    this.video.srcObject = this.stream;
    try { await this.video.play(); } catch (e) { if (e.name !== 'AbortError') throw e; }
    this.motor = null; await this.findMotor();
    if (!this.running) { this.running = true; this.connect(); this.loop(); }
  }
  stopCamera() { this.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); this.stream = null; }

  connect() {
    const ws = this.ws = new WebSocket(`ws://${location.host}/ws`);
    ws.binaryType = 'arraybuffer';
    ws.onmessage = e => typeof e.data === 'string' ? this.release() : this.receive(e.data);
    ws.onclose = () => { this.release(); this.onLink?.(false); setTimeout(() => this.connect(), 1000); };
    ws.onopen = () => this.onLink?.(true);
  }
  release() { for (const p of this.pending.values()) this.pool.push(p.canvas); this.pending.clear(); }

  loop() {
    const step = () => { this.capture(); this.video.requestVideoFrameCallback ? this.video.requestVideoFrameCallback(step) : requestAnimationFrame(step); };
    step();
    // A camera switch can drop the pending callback, so keep a slow heartbeat.
    setInterval(() => { if (performance.now() - this.sendTime > 400) { if (this.pending.size && performance.now() - this.sendTime > 3000) this.release(); this.capture(); } }, 200);
  }

  async capture() {
    const v = this.video;
    if (this.busy || v.readyState < 2 || this.ws?.readyState !== 1 || this.pending.size >= 2 || !this.pool.length) return;
    this.busy = true;
    try {
      const id = ++this.id, canvas = this.pool.pop(), time = performance.now();
      this.sendTime = time;
      // Fill the height, so square-ish webcams keep everyone's head and feet. Empty sides stay black.
      const g = canvas.getContext('2d'), s = FRAME_H / v.videoHeight;
      const w = v.videoWidth * s, h = v.videoHeight * s;
      g.setTransform(1, 0, 0, 1, 0, 0); if (w < FRAME_W - 1) g.clearRect(0, 0, FRAME_W, FRAME_H);
      g.setTransform(-1, 0, 0, 1, FRAME_W, 0);  // mirror, so it behaves like looking in a mirror
      g.drawImage(v, (FRAME_W - w) / 2, (FRAME_H - h) / 2, w, h);
      this.small.getContext('2d').drawImage(canvas, 0, 0, MASK_W, MASK_H);
      this.pending.set(id, { canvas, time });
      const jpg = await (await this.small.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer();
      const out = new Uint8Array(4 + jpg.byteLength);
      new DataView(out.buffer).setUint32(0, id, true); out.set(new Uint8Array(jpg), 4);
      if (this.ws.readyState === 1) this.ws.send(out);
    } finally { this.busy = false; }
  }

  receive(buf) {
    const n = new DataView(buf).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    const p = this.pending.get(head.id);
    if (!p) return;
    this.pending.delete(head.id);
    if (this.latest) this.pool.push(this.latest.canvas);
    const now = performance.now(), s = this.stats;
    if (this.last) s.fps += (1000 / Math.max(1, now - this.last) - s.fps) * 0.1;
    this.last = now; s.ms += (head.ms - s.ms) * 0.1; s.lag += (now - p.time - s.lag) * 0.1;
    this.latest = { canvas: p.canvas, labels: new Uint8Array(buf, 4 + n), w: head.w, h: head.h, people: head.people, ms: head.ms, time: p.time };
    this.onResult?.(this.latest);
  }
}
