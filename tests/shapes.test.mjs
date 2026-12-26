// node --test tests/shapes.test.mjs
// Includes a simulation of real players (grown-ups and small kids) trying each pose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { POSES, LEVELS, poseHole, holeFromMask, scoreFit, judge, calibFromBox, standingQuality, pickPoses } from '../web/js/shapes.js';

const MW = 640, MH = 360;
const CALIB = { cx: 0.5, feet: 0.92, h: 0.62 };
const TRIALS = +(process.env.TRIALS || 50);

let seed = 12345;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const between = (a, b) => a + (b - a) * rnd();
const spread = a => between(-a, a);

// ---------- a player, drawn independently of the hole code ----------

const BODIES = {
  adult:  { limbs: 1,    head: 7.5,  torso: 10,  sleeve: 0,   dress: false, hair: false },
  child:  { limbs: 0.85, head: 9.75, torso: 9.5, sleeve: 0,   dress: false, hair: false },
  dress:  { limbs: 0.85, head: 9.75, torso: 9.5, sleeve: 1.5, dress: true,  hair: true },
};
const STAND = { arms: [[8, 5], [8, 5]], legs: [[4, 1], [4, 1]], lean: 0, head: 0 };

function player(pose, b) {
  const R = Math.PI / 180, L = b.limbs;
  const go = (o, len, deg, s) => [o[0] + s * Math.sin(deg * R) * len, o[1] - Math.cos(deg * R) * len];
  const legs = pose.legs.map(([t, k], i) => {
    const s = i ? 1 : -1, hip = [s * 5, 0], knee = go(hip, 23 * L, t, s), ankle = go(knee, 21 * L, k, s);
    return [hip, knee, ankle, [ankle[0] + s * 4 * L, ankle[1] - 1]];
  });
  const lift = 4 - Math.min(...legs.map(l => l[2][1]));
  legs.flat().forEach(p => p[1] += lift);
  const c = Math.cos(pose.lean * R), sn = Math.sin(pose.lean * R);
  const tip = ([x, y]) => [x * c + y * sn, lift - x * sn + y * c];
  const arms = pose.arms.map(([u, f, h = f], i) => {
    const s = i ? 1 : -1, sh = [s * 11.5, 30.5], el = go(sh, 16 * L, u, s), wr = go(el, 14 * L, f, s);
    return [sh, el, wr, go(wr, 4 * L, h, s)].map(tip);
  });
  const reach = 5 + b.head, a = pose.head * R;
  const head = tip([Math.sin(a) * reach, 34 + Math.cos(a) * reach]);
  const shapes = [];
  const cap = (p, q, ra, rb = ra) => shapes.push({ p, q, ra, rb });
  cap(head, head, b.head);
  cap(tip([0, 33]), head, 3.5);
  cap(tip([-b.torso + 4, 29]), tip([b.torso - 4, 29]), 4.5);
  for (const u of [-4, 0, 4]) cap(tip([u, 28]), tip([u * 0.8, 1]), b.torso - 4.5);
  for (const [sh, el, wr, ha] of arms) { cap(sh, el, 4 + b.sleeve, 3.6 + b.sleeve); cap(el, wr, 3.3 + b.sleeve, 2.6 + b.sleeve); cap(wr, ha, 3); }
  for (const [hip, knee, ankle, toe] of legs) { cap(hip, knee, 5, 4); cap(knee, ankle, 4, 3); cap(ankle, toe, 3); }
  if (b.dress) {
    const [l, r] = legs, part = (l, t) => [l[0][0] + (l[1][0] - l[0][0]) * t, l[0][1] + (l[1][1] - l[0][1]) * t];
    const lk = part(l, 0.8), rk = part(r, 0.8);
    shapes.push({ poly: [tip([-9, 8]), tip([9, 8]), [rk[0] + 7, rk[1]], [lk[0] - 7, lk[1]]] });
  }
  if (b.hair) { cap(head, tip([-6, 30]), b.head, 4); cap(head, tip([6, 30]), b.head, 4); }
  return shapes;
}

function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j], [bx, by] = pts[i];
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) inside = !inside;
  }
  return inside;
}

// Draw into a 640x360 label map. `edge` adds a ragged outline like a real mask.
function draw(shapes, { cx = CALIB.cx, feet = CALIB.feet, h = CALIB.h, tall = 100, edge = true, label = 1, into } = {}) {
  const u = h * MH / tall, ox = cx * MW, oy = feet * MH;
  const at = ([x, y]) => [ox + x * u, oy - y * u];
  const out = into || new Uint8Array(MW * MH);
  const grow = edge ? between(-1.2, 1.6) : 0;
  for (const s of shapes) {
    let pts, ra = 0, rb = 0;
    if (s.poly) pts = s.poly.map(at); else { pts = [at(s.p), at(s.q)]; ra = s.ra * u + grow; rb = s.rb * u + grow; }
    const m = Math.max(ra, rb);
    const x0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[0])) - m)), x1 = Math.min(MW - 1, Math.ceil(Math.max(...pts.map(p => p[0])) + m));
    const y0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[1])) - m)), y1 = Math.min(MH - 1, Math.ceil(Math.max(...pts.map(p => p[1])) + m));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      if (s.poly) { if (inPoly(px, py, pts)) out[y * MW + x] = label; continue; }
      const [[ax, ay], [bx, by]] = pts, dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
      if (Math.hypot(px - ax - dx * t, py - ay - dy * t) <= ra + (rb - ra) * t) out[y * MW + x] = label;
    }
  }
  if (edge) {
    const src = out.slice();
    for (let i = MW + 1; i < MW * MH - MW - 1; i++) {
      const v = src[i];
      if ((src[i - 1] !== v || src[i + 1] !== v || src[i - MW] !== v || src[i + MW] !== v) && rnd() < 0.25) out[i] = v ? 0 : label;
    }
    for (let n = 0; n < 40; n++) out[(rnd() * MW * MH) | 0] = label;   // specks
  }
  return out;
}

const standingTall = b => Math.max(...player(STAND, b).filter(s => s.p).map(s => Math.max(s.p[1] + s.ra, s.q[1] + s.rb)));
const TALL = Object.fromEntries(Object.entries(BODIES).map(([k, b]) => [k, standingTall(b)]));

// An attempt at a pose. `error(deg)` gives the mistake for a joint that can be off by about deg.
function attempt(pose, flip, error) {
  let { arms, legs, lean, head } = pose;
  if (flip) { arms = [arms[1], arms[0]]; legs = [legs[1], legs[0]]; lean = -lean; head = -head; }
  return {
    arms: arms.map(([u, f, h = f]) => { const eu = error(20), ef = error(20); return [u + eu, f + ef, h + ef + error(15)]; }),
    // A straight standing leg is hard to get very wrong.
    legs: legs.map(([t, k]) => { const a = Math.abs(t) < 10 && Math.abs(k) < 10 ? 5 : 14; return [t + error(a), k + error(a)]; }),
    lean: lean + error(8), head: head + error(12),
  };
}
const SINCERE = d => spread(d);                                   // anything up to 20 degrees
const SLOPPY = d => (rnd() < 0.5 ? -1 : 1) * between(d / 2, d);   // every arm joint 10-20 degrees off

function trial(hole, pose, levelKey, bodyName, opts) {
  const mask = draw(player(pose, BODIES[bodyName]), {
    cx: CALIB.cx + spread(4) * CALIB.h / 100 * 9 / 16, h: CALIB.h * between(0.98, 1.02), tall: TALL[bodyName], ...opts,
  });
  const fit = scoreFit(mask, MW, MH, 1, hole);
  return { fit, ...judge(fit, hole, levelKey) };
}

const holeFor = (pose, levelKey, flip) => poseHole(pose, CALIB, { pad: LEVELS[levelKey].pad, flip });
const posesFor = key => POSES.filter(p => LEVELS[key].levels.includes(p.level));
const pct = v => (v * 100).toFixed(1) + '%';

// ---------- shape of the holes ----------

function countPieces(mask, w) {
  const seen = new Set();
  let n = 0;
  mask.forEach((v, i) => {
    if (!v || seen.has(i)) return;
    n++;
    const todo = [i];
    seen.add(i);
    while (todo.length) {
      const c = todo.pop();
      for (const d of [c - 1, c + 1, c - w, c + w]) if (mask[d] && !seen.has(d)) { seen.add(d); todo.push(d); }
    }
  });
  return n;
}

function checkHole(hole, name) {
  assert.equal(hole.mask.length, 320 * 180);
  assert.equal(countPieces(hole.mask, 320), 1, `${name}: one piece`);
  assert.equal(hole.contours.length, 1, name);
  for (const [x, y] of hole.contours[0]) assert.ok(x >= 0.02 && x <= 0.98 && y >= 0.02 && y <= 0.99, `${name}: contour inside the frame (${x},${y})`);
  hole.mask.forEach((v, i) => {
    if (!v) return;
    const x = (i % 320 + 0.5) / 320, y = (((i / 320) | 0) + 0.5) / 180;
    assert.ok(x > 0.02 && x < 0.98 && y > 0.02 && y < 0.99, `${name}: mask inside the frame`);
  });
  assert.ok(hole.gems.length >= 2 && hole.gems.length <= 5, `${name}: ${hole.gems.length} gems`);
  // The simplified outline covers the same area as the mask.
  const loop = hole.contours[0];
  let area = 0;
  loop.forEach(([x, y], i) => { const [a, b] = loop[(i + 1) % loop.length]; area += x * 320 * b * 180 - a * 320 * y * 180; });
  const cells = hole.mask.reduce((a, v) => a + v, 0);
  assert.ok(Math.abs(Math.abs(area / 2) / cells - 1) < 0.06, `${name}: outline area`);
}

test('pose list', () => {
  assert.ok(POSES.length >= 26);
  assert.equal(new Set(POSES.map(p => p.id)).size, POSES.length);
  for (const p of POSES) assert.ok(p.name && p.emoji && p.tip && [1, 2, 3].includes(p.level), p.id);
  assert.ok(posesFor('easy').length >= 10);
  for (const p of POSES.filter(p => p.level === 1)) {
    assert.ok(p.legs.every(([t, k]) => Math.abs(t) < 45 && Math.abs(k) < 45), `${p.id}: both feet down on level 1`);
  }
});

test('every hole is one piece, on screen, with gems inside', () => {
  const calibs = [CALIB, { cx: 0.12, feet: 0.98, h: 0.8 }, { cx: 0.9, feet: 0.8, h: 0.34 }];
  for (const pose of POSES) for (const calib of calibs) for (const flip of [false, true]) for (const pad of [1, 1.45]) {
    const hole = poseHole(pose, calib, { pad, flip });
    checkHole(hole, pose.id);
    if (calib !== CALIB) continue;
    for (const g of hole.gems) assert.ok(hole.mask[((g.y * 180) | 0) * 320 + ((g.x * 320) | 0)], `${pose.id}: gem inside`);
  }
});

test('flip mirrors and shiftX moves', () => {
  const a = poseHole(POSES[4], CALIB), b = poseHole(POSES[4], CALIB, { flip: true }), c = poseHole(POSES[4], CALIB, { shiftX: 0.2 });
  let differ = 0;
  for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) differ += a.mask[y * 320 + x] !== b.mask[y * 320 + 319 - x];
  assert.ok(differ < 30);
  assert.ok(Math.abs(c.bbox[0] - a.bbox[0] - 0.2) < 0.01);
});

// ---------- simulated players ----------

function rates(levelKey, error) {
  const byBody = { adult: [0, 0], child: [0, 0], dress: [0, 0] }, byPose = [];
  let outside = 0, all = 0;
  const why = { outside: 0, gems: 0 };
  for (const pose of posesFor(levelKey)) {
    let ok = 0;
    for (let n = 0; n < TRIALS; n++) {
      const flip = n % 2 === 1, body = ['adult', 'child', 'dress'][n % 3];
      const r = trial(holeFor(pose, levelKey, flip), attempt(pose, flip, error), levelKey, body);
      ok += r.pass; byBody[body][0] += r.pass; byBody[body][1]++;
      if (!r.pass) why[r.fit.outside > LEVELS[levelKey].maxOutside ? 'outside' : 'gems']++;
      outside += r.fit.outside; all++;
    }
    byPose.push([pose.id, ok / TRIALS]);
  }
  byPose.sort((a, b) => a[1] - b[1]);
  return {
    total: byPose.reduce((a, p) => a + p[1], 0) / byPose.length, outside: outside / all, byPose, why,
    text: Object.entries(byBody).map(([k, [a, b]]) => `${k} ${pct(a / b)}`).join(', '),
  };
}

for (const [levelKey, target] of [['easy', 0.95], ['normal', 0.8], ['wild', 0.6]]) {
  test(`sincere attempts pass on ${levelKey}`, t => {
    const r = rates(levelKey, SINCERE), hard = rates(levelKey, SLOPPY);
    const worst = x => x.byPose.slice(0, 4).map(([id, v]) => `${id} ${pct(v)}`).join(', ');
    t.diagnostic(`${levelKey}: joints off by up to 20 deg: ${pct(r.total)} (${r.text}); mean outside ${pct(r.outside)}; hardest: ${worst(r)}; failures ${JSON.stringify(r.why)}`);
    t.diagnostic(`${levelKey}: every joint off by 10-20 deg: ${pct(hard.total)}; hardest: ${worst(hard)}`);
    assert.ok(r.total >= target, `${pct(r.total)} < ${pct(target)}`);
    assert.ok(r.byPose[0][1] >= target - 0.2, `${r.byPose[0][0]} is too hard: ${pct(r.byPose[0][1])}`);
  });
}

test('just standing there never passes', t => {
  const slack = d => (d === 20 ? spread(8) : spread(3));
  for (const levelKey of Object.keys(LEVELS)) {
    let ok = 0, all = 0;
    const leaks = new Set();
    for (const pose of posesFor(levelKey)) for (let n = 0; n < 30; n++) {
      const lazy = attempt(STAND, false, slack);
      const r = trial(holeFor(pose, levelKey, n % 2 === 1), lazy, levelKey, ['adult', 'child', 'dress'][n % 3]);
      ok += r.pass; all++;
      if (r.pass) leaks.add(pose.id);
    }
    t.diagnostic(`${levelKey}: standing passed ${ok}/${all} ${[...leaks]}`);
    assert.equal(ok, 0, `${levelKey}: ${[...leaks]}`);
  }
});

// How far each hand and foot of one pose is from where the other pose wants it, worst first.
function misses(a, b) {
  const tips = p => { const s = player(p, BODIES.adult); return [8, 11, 14, 17].map(i => s[i].q); };   // hands, feet
  const l = tips(a), r = tips(b);
  return l.map((p, i) => Math.hypot(p[0] - r[i][0], p[1] - r[i][1])).sort((x, y) => y - x);
}

test('a badly wrong pose fails', t => {
  for (const levelKey of Object.keys(LEVELS)) {
    const pool = posesFor(levelKey), bad = [0, 0], one = [0, 0], leaks = new Set();
    for (const pose of pool) {
      const hole = holeFor(pose, levelKey, false);
      for (const other of pool) for (const flip of [false, true]) {
        const wrong = attempt(other, flip, d => spread(d / 2));
        const [first, second] = misses(wrong, attempt(pose, false, () => 0));
        if (first < 34) continue;
        const tally = second > 30 ? bad : one;   // two limbs in the wrong place, or one
        const r = trial(hole, wrong, levelKey, tally[1] % 2 ? 'child' : 'adult');
        tally[0] += r.pass; tally[1]++;
        if (r.pass && tally === bad) leaks.add(`${other.id}>${pose.id}`);
      }
    }
    t.diagnostic(`${levelKey}: two or more limbs wrong passed ${bad[0]}/${bad[1]} (${pct(bad[0] / bad[1])}); only one limb wrong passed ${pct(one[0] / one[1])}; e.g. ${[...leaks].slice(0, 12).join(' ')}`);
    assert.ok(bad[0] / bad[1] < (levelKey === 'easy' ? 0.12 : 0.06), pct(bad[0] / bad[1]));
  }
});

// ---------- scoring, copycat, helpers ----------

test('scoreFit basics and speed', () => {
  const hole = holeFor(POSES[1], 'normal', false);
  const empty = scoreFit(new Uint8Array(MW * MH), MW, MH, 1, hole);
  assert.deepEqual([empty.present, empty.outside, empty.fill], [false, 1, 0]);
  assert.equal(judge(empty, hole, 'easy').pass, false);
  const mask = draw(player(POSES[1], BODIES.adult), { edge: false, tall: TALL.adult });
  const fit = scoreFit(mask, MW, MH, 1, hole);
  assert.ok(fit.present && fit.outside < 0.01 && fit.gems.every(Boolean));
  assert.deepEqual(judge(fit, hole, 'normal').stars, 3);
  assert.equal(scoreFit(mask, MW, MH, 2, hole).present, false, 'other labels are ignored');
  // A player who fills the whole frame is as slow as it gets.
  const big = new Uint8Array(MW * MH).fill(1);
  for (let i = 0; i < 50; i++) scoreFit(mask, MW, MH, 1, hole);
  for (const m of [mask, big]) {
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) scoreFit(m, MW, MH, 1, hole);
    const ms = (performance.now() - t0) / 200;
    assert.ok(ms < 1.5, `${ms} ms`);
  }
  assert.equal(judge(scoreFit(big, MW, MH, 1, hole), hole, 'easy').pass, false, 'filling the screen fails');
});

test('copycat: a real silhouette becomes a hole', t => {
  let ok = 0, lazy = 0, lazyAll = 0, all = 0;
  for (const pose of POSES) {
    const maker = draw(player(pose, BODIES.adult), { tall: TALL.adult });
    const hole = holeFromMask(maker, MW, MH, 1, { pad: LEVELS.normal.pad, name: 'Mia', emoji: 'x' });
    checkHole(hole, pose.id);
    assert.equal(hole.name, 'Mia');
    for (let n = 0; n < 12; n++) {
      const copy = attempt(pose, false, d => spread(d * 0.7));
      ok += trial(hole, copy, 'normal', n % 2 ? 'child' : 'adult').pass; all++;
    }
    // Poses that are clearly unlike standing must not be passed by standing.
    if (misses(pose, STAND)[0] > 34) { lazyAll++; lazy += trial(hole, STAND, 'normal', 'adult').pass; }
  }
  t.diagnostic(`copycat: copies passed ${pct(ok / all)}, standing passed ${lazy}/${lazyAll}`);
  assert.ok(ok / all > 0.75);
  assert.ok(lazy <= 1);
  assert.equal(holeFromMask(new Uint8Array(MW * MH), MW, MH, 1), null);
});

test('calibration and standing check', () => {
  const c = calibFromBox([0.4, 0.3, 0.6, 0.9]);
  assert.ok(Math.abs(c.cx - 0.5) < 1e-9 && c.feet === 0.9 && Math.abs(c.h - 0.6) < 1e-9);
  const why = box => standingQuality({ box }, box).reason;
  assert.equal(why([0.42, 0.3, 0.58, 0.9]), 'ok');
  assert.equal(why([0.45, 0.5, 0.55, 0.86]), 'ok');          // small child, far away
  assert.equal(why([0.3, 0.1, 0.7, 1]), 'too_close');
  assert.equal(why([0.47, 0.6, 0.53, 0.8]), 'too_far');
  assert.equal(why([0.02, 0.3, 0.14, 0.9]), 'off_side');
  assert.equal(why([0.3, 0.6, 0.7, 0.92]), 'not_upright');
  assert.equal(standingQuality({ box: [0.42, 0.3, 0.58, 0.9] }).ok, true);
});

test('pickPoses', () => {
  for (const key of Object.keys(LEVELS)) for (let s = 1; s < 40; s++) {
    const picks = pickPoses(8, { levelKey: key, seed: s });
    assert.equal(picks.length, 8);
    assert.equal(new Set(picks.map(p => p.pose.id)).size, 8);
    assert.ok(picks.every(p => LEVELS[key].levels.includes(p.pose.level) && typeof p.flip === 'boolean'));
    assert.ok(picks[0].pose.level <= picks[7].pose.level);
  }
  assert.deepEqual(pickPoses(5, { seed: 7 }), pickPoses(5, { seed: 7 }));
  const long = pickPoses(80, { levelKey: 'easy', seed: 3 });
  long.forEach((p, i) => i && assert.notEqual(p.pose.id, long[i - 1].pose.id));
  const avoid = POSES.slice(0, 5).map(p => p.id);
  assert.ok(pickPoses(5, { levelKey: 'easy', seed: 9, avoid }).every(p => !avoid.includes(p.pose.id)));
});
