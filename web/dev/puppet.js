// Development only: a drawn person replaces the webcam and copies the hole's pose, so the real model and the whole game can be tested alone.
import { skeleton, POSES } from '/js/shapes.js';
const q = new URLSearchParams(location.search);
const N = +(q.get('n') || 1), SKILL = q.get('skill') || 'good', H = +(q.get('h') || 0.68);
const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
const g = c.getContext('2d', { alpha: false });
const STAND = { arms: [[14, 8], [14, 8]], legs: [[4, 1], [4, 1]], lean: 0, head: 0 };
const pets = Array.from({ length: N }, (_, i) => ({ x: N > 1 ? (i ? 0.73 : 0.27) : 0.5, h: H * (i ? 0.85 : 1), f: +(q.get('feet') || 0.93), cur: null, shirt: ['#d13c3c', '#2f8f4e'][i] }));
window.puppet = { pets, skill: SKILL, hide: false };
const flat = p => [p.arms[0][0], p.arms[0][1], p.arms[0][2] ?? p.arms[0][1], p.arms[1][0], p.arms[1][1], p.arms[1][2] ?? p.arms[1][1], ...p.legs[0], ...p.legs[1], p.lean || 0, p.head || 0];
const open = a => ({ arms: [a.slice(0, 3), a.slice(3, 6)], legs: [a.slice(6, 8), a.slice(8, 10)], lean: a[10], head: a[11] });
const flipped = p => ({ arms: [p.arms[1], p.arms[0]], legs: [p.legs[1], p.legs[0]], lean: -(p.lean || 0), head: -(p.head || 0) });
function target(i) {
  const G = window.game; if (!G || window.puppet.skill === 'stand') return STAND;
  if (window.puppet.skill === 'arm') return { ...STAND, arms: [[14, 8], [90, 90]] };
  if (document.querySelector('.maker, [data-screen=maker]') && window.puppet.making) return POSES[window.puppet.making];
  if (!G.flight || !G.holes) return STAND;
  const k = G.tracks.length > 1 ? i : 0, h = G.holes[k]; if (!h?.pose) return window.puppet.making ? POSES[window.puppet.making] : STAND;
  if (window.puppet.skill === 'mixed' && G.wallNo % 2 === 0) return STAND;
  return h.flip ? flipped(h.pose) : h.pose;
}
function draw(p) {
  const sk = skeleton(open(p.cur)), u = p.h * 720 / 100, X = p.x * 1280, F = p.f * 720, pt = ([x, y]) => [X + x * u, F - y * u];
  const line = (a, b, r, col) => { g.strokeStyle = col; g.lineWidth = 2 * r * u; g.lineCap = 'round'; g.beginPath(); g.moveTo(...pt(a)); g.lineTo(...pt(b)); g.stroke(); };
  for (const l of sk.leg) { line(l.hip, l.knee, 4.8, '#28406e'); line(l.knee, l.ankle, 4, '#28406e'); line(l.ankle, l.toe, 2.8, '#222'); }
  g.fillStyle = p.shirt; g.beginPath(); sk.torso.forEach((v, i) => i ? g.lineTo(...pt(v)) : g.moveTo(...pt(v))); g.fill(); line(sk.torso[0], sk.torso[1], 3.4, p.shirt);
  for (const a of sk.arm) { line(a.shoulder, a.elbow, 3.7, p.shirt); line(a.elbow, a.wrist, 2.8, '#dba07a'); line(a.wrist, a.hand, 3, '#dba07a'); }
  line(sk.neck, sk.head, 3.4, '#dba07a');
  const [hx, hy] = pt(sk.head);
  g.fillStyle = '#4a3020'; g.beginPath(); g.ellipse(hx, hy - u, 7.4 * u, 8.6 * u, 0, 0, 7); g.fill();
  g.fillStyle = '#dba07a'; g.beginPath(); g.ellipse(hx, hy + u, 6 * u, 7 * u, 0, 0, 7); g.fill();
  g.fillStyle = '#222'; for (const s of [-1, 1]) { g.beginPath(); g.arc(hx + s * 2.3 * u, hy, 0.8 * u, 0, 7); g.fill(); }
  g.strokeStyle = '#a33'; g.lineWidth = 0.7 * u; g.beginPath(); g.arc(hx, hy + 2 * u, 2.6 * u, 0.3, 2.8); g.stroke();
}
setInterval(() => {
  g.setTransform(-1, 0, 0, 1, 1280, 0);   // the game mirrors the camera, so draw mirrored
  const bg = g.createLinearGradient(0, 0, 0, 720); bg.addColorStop(0, '#d9d2c4'); bg.addColorStop(1, '#a59d90'); g.fillStyle = bg; g.fillRect(0, 0, 1280, 720);
  g.fillStyle = '#9b7b56'; g.fillRect(0, 580, 1280, 140); g.fillStyle = '#5a7a96'; g.fillRect(60, 100, 230, 200); g.fillStyle = '#6e5a50'; g.fillRect(1020, 330, 220, 250);
  if (window.puppet.hide) return;
  pets.forEach((p, i) => { const t = flat(target(i)); p.cur = p.cur ? p.cur.map((v, k) => v + (t[k] - v) * 0.12 + (Math.random() - 0.5) * 1.5) : t; draw(p); });
}, 33);
const stream = c.captureStream(30);
navigator.mediaDevices.getUserMedia = async () => stream.clone();
