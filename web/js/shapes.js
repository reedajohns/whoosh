// Poses, wall holes and fit scoring. Pure code: no DOM, runs in node too.
//
// A pose is a front view in body units (100 = standing height), seen as on screen
// (mirrored), so the first arm/leg is the one on the LEFT of the screen.
// Angles are degrees from straight down: 90 = out to that side, 180 = up,
// past 180 or below 0 = reaching across the body.
//   arms: [[upper, forearm, hand?], [..]]   legs: [[thigh, shin], [..]]
//   lean: whole upper body, + tips toward screen right.  head: extra head tilt.

const W = 320, H = 180;
const RAD = Math.PI / 180;

const P = (id, name, emoji, level, tip, arms, legs, extra = {}) =>
  ({ id, name, emoji, level, tip, arms, legs, lean: 0, head: 0, ...extra });
const both = a => [a, a];
const STAND = [6, 2];

export const POSES = [
  // Little
  P('star', 'Superstar', '⭐', 1, 'Arms and legs out like a star!', both([122, 122]), both([24, 22])),
  P('tpose', 'Big T', '🙆', 1, 'Arms straight out to the sides!', both([90, 90]), both(STAND)),
  P('yay', 'Hooray', '🙌', 1, 'Both arms up in a big V!', both([142, 148]), both([12, 8])),
  P('surfer', 'Surfer', '🏄', 1, 'Feet wide, ride the big wave!', [[66, 60], [108, 116]], both([36, 8]), { lean: 12 }),
  P('superhero', 'Superhero', '🦸', 1, 'One fist up high, ready to fly!', [[56, 50], [146, 158]], both([22, 18]), { lean: -5 }),
  P('airplane', 'Airplane', '✈️', 1, 'Arms out like a plane and lean to the side!', both([90, 90]), both([14, 8]), { lean: 20 }),
  P('muscles', 'Muscle Power', '💪', 1, 'Show your big strong muscles!', both([98, 168]), both([18, 12])),
  P('robot', 'Robot', '🤖', 1, 'One arm up, one arm down. Beep boop!', [[94, 180], [94, 26]], both([12, 6])),
  P('zombie', 'Silly Zombie', '🧟', 1, 'Arms out and floppy hands. Braaains!', [[102, 100, 5], [84, 82, -5]], [[14, 12], [4, 0]], { lean: -9, head: -20, silly: true }),
  P('disco', 'Disco', '🕺', 1, 'Point one hand up and one hand down!', [[48, 48], [142, 142]], both([15, 10]), { lean: -6 }),
  P('scarecrow', 'Scarecrow', '🌾', 1, 'Elbows out, let your hands dangle!', both([102, 22]), both(STAND), { head: 15, silly: true }),
  P('hello', 'Big Wave', '👋', 1, 'One arm straight up, one straight out!', [[88, 90], [160, 172]], both([9, 5]), { lean: -5 }),
  P('giant', 'Stomping Giant', '👣', 1, 'Feet wide, arms out low. STOMP!', both([60, 52]), both([30, 24]), { silly: true }),

  // Big kid
  P('teapot', 'Teapot', '🫖', 2, 'Hand on hip, make a spout, and lean!', [[64, -44], [84, 142, 66]], both([9, 6]), { lean: 17, head: 6, silly: true }),
  P('dab', 'Dab', '😎', 2, 'Point both arms to one side and hide your nose!', [[118, 118], [-96, -116]], both([15, 10]), { lean: -8, head: -22, silly: true }),
  P('flamingo', 'Flamingo', '🦩', 2, 'Stand on one leg and spread your wings!', [[102, 116], [102, 116]], [[0, 0], [62, -40]], { silly: true }),
  P('tree', 'Tree', '🌳', 2, 'One foot up, hands together over your head!', both([150, 200]), [[0, 0], [66, -46]]),
  P('archer', 'Archer', '🏹', 2, 'Pull back your bow and arrow!', [[96, 96], [96, -92]], both([26, 14])),
  P('ballerina', 'Ballerina', '🩰', 2, 'Round arms up high and point one toe!', both([132, 208]), [[0, 0], [38, 38]]),
  P('crab', 'Crab', '🦀', 2, 'Bend your knees and snap your claws!', both([80, 164, 120]), both([52, -6]), { silly: true }),
  P('monkey', 'Monkey', '🐵', 2, 'Scratch your head and swing your arm. Ooh ooh!', [[74, 16, 55], [122, 236]], both([46, -4]), { lean: -10, head: 12, silly: true }),
  P('dino', 'Dinosaur', '🦖', 2, 'Claws up, big stompy step. ROAR!', [[72, 152, 70], [112, 172, 90]], [[12, 6], [46, 0]], { lean: -12, silly: true }),
  P('sumo', 'Sumo', '🤼', 2, 'Squat low with your arms out wide!', both([78, 30]), both([58, 0]), { silly: true }),
  P('banana', 'Banana', '🍌', 2, 'Arms up and bend like a banana!', [[148, 160], [198, 218]], both([4, -3]), { lean: 30, silly: true }),

  // Wild
  P('karate', 'Karate Kick', '🥋', 3, 'Kick out to the side. Hi-yah!', [[96, 178], [86, 86]], [[0, 0], [52, 52]], { lean: -16 }),
  P('ninja', 'Ninja', '🥷', 3, 'Big lunge, one arm up, one arm out!', [[96, 96], [158, 212]], [[62, 4], [34, 32]], { lean: -6 }),
  P('skater', 'Ice Skater', '⛸️', 3, 'Glide on one leg with arms wide!', [[76, 80], [122, 126]], [[52, 48], [0, 0]], { lean: 26 }),
  P('crane', 'Super Crane', '🦢', 3, 'Knee up, wings up, hold it!', both([128, 100, 40]), [[64, -20], [0, 0]], { silly: true }),
  P('windmill', 'Windmill', '🌀', 3, 'Arms in one long line. Lean over gently!', [[60, 60], [120, 120]], both([24, 20]), { lean: 34 }),
  P('noodle', 'Wiggly Noodle', '🍜', 3, 'One arm up, one arm down, all wiggly!', [[84, 8, 88], [110, 180, 100]], [[2, -4], [40, -8]], { lean: 12, head: -18, silly: true }),
  P('jellyfish', 'One-Leg Star', '🌟', 3, 'Make a star on just one leg!', both([124, 124]), [[0, 0], [48, 46]], { lean: -8 }),
];

export const LEVELS = {
  easy:   { label: 'Little',  pad: 1.45, maxOutside: 0.11, minGems: 0.5,  speed: 9,   levels: [1] },
  normal: { label: 'Big kid', pad: 1.15, maxOutside: 0.11, minGems: 0.6,  speed: 7,   levels: [1, 2] },
  wild:   { label: 'Wild',    pad: 1.0,  maxOutside: 0.095, minGems: 0.66, speed: 5.5, levels: [1, 2, 3] },
  // Starts where Wild ends, and every wall after that is tighter, faster and fussier.
  impossible: { label: 'Impossible', pad: 0.85, maxOutside: 0.09, minGems: 0.7, speed: 5, levels: [2, 3], climbs: true },
};

/** What counts for this player right now: their level, their own hole width, and for Impossible how many walls they have faced. */
export function rulesFor({ level, width = 1, depth = 0 }) {
  const L = LEVELS[level] || LEVELS.normal;
  if (!L.climbs) return { ...L, pad: L.pad * width };
  return {
    ...L, pad: Math.max(0.2, L.pad * 0.92 ** depth) * width, maxOutside: Math.max(0.045, L.maxOutside * 0.97 ** depth),
    minGems: Math.min(1, L.minGems + 0.03 * depth), speed: Math.max(1.6, L.speed * 0.95 ** depth),
  };
}

/** The arms of one pose on the legs of another, so Impossible never runs out of shapes. */
export function mixPose(rnd = Math.random, avoid = []) {
  const pool = POSES.filter(p => p.level > 1), one = () => pool[(rnd() * pool.length) | 0];
  for (let i = 0; ; i++) {
    const a = one(), b = one(), id = `${a.id}+${b.id}`;
    if (a === b || (i < 20 && avoid.some(x => x.split('+').some(y => y === a.id || y === b.id)))) continue;
    const word = p => p.name.split(' ').pop();
    return { ...b, id, name: `${word(a)} ${word(b)}`, emoji: `${a.emoji}${b.emoji}`, level: 3, tip: `${a.name} arms, ${b.name} legs!`, arms: a.arms, head: a.head, silly: false };
  }
}

// ---------- skeleton ----------

const CLEAR = 5.6;      // room around the body at pad 1, in body units
const GEM_AWAY = 10.5;  // gems sit at least this far from a plain standing body
// How close the player must get: generous, but always short of where a standing body is.
const reach = away => Math.max(5, Math.min(13, away - 4.5));

// Joint positions in body units, x right, y up, feet on y = 0, hips over x = 0.
export function skeleton(pose, flip = false) {
  let { arms, legs, lean, head } = pose;
  if (flip) { arms = [arms[1], arms[0]]; legs = [legs[1], legs[0]]; lean = -lean; head = -head; }
  const side = i => i ? 1 : -1;
  const go = (o, len, deg, s) => [o[0] + s * Math.sin(deg * RAD) * len, o[1] - Math.cos(deg * RAD) * len];

  const leg = legs.map(([t, k], i) => {
    const s = side(i), hip = [s * 5.5, 0], knee = go(hip, 23, t, s), ankle = go(knee, 21, k, s);
    return { hip, knee, ankle, toe: [ankle[0] + s * 4, ankle[1] - 1] };
  });
  const lift = 4.5 - Math.min(...leg.map(l => l.ankle[1]));
  for (const l of leg) for (const p of Object.values(l)) p[1] += lift;

  const c = Math.cos(lean * RAD), sn = Math.sin(lean * RAD);
  const tip = ([x, y]) => [x * c + y * sn, lift - x * sn + y * c];   // torso space (hips at 0) to body space
  const arm = arms.map(([u, f, h = f], i) => {
    const s = side(i), shoulder = [s * 12, 30], elbow = go(shoulder, 16, u, s);
    const wrist = go(elbow, 14, f, s), hand = go(wrist, 4, h, s);
    return { shoulder: tip(shoulder), elbow: tip(elbow), wrist: tip(wrist), hand: tip(hand) };
  });
  const neck = [0, 34], a = (head || 0) * RAD;
  return {
    arm, leg,
    neck: tip(neck),
    head: tip([neck[0] + Math.sin(a) * 11.5, neck[1] + Math.cos(a) * 11.5]),
    torso: [[-10, 32], [10, 32], [8.5, 0], [-8.5, 0]].map(tip),
  };
}

// The body as primitives: capsules [a, b, radiusA, radiusB, clearance share] and filled polygons.
function bodyParts(sk) {
  const caps = [], polys = [{ pts: sk.torso, grow: 0.9 }];
  const cap = (a, b, ra, rb, ka = 1, kb = ka) => caps.push({ a, b, ra, rb, ka, kb });
  cap(sk.head, sk.head, 8.6, 8.6, 0.85);
  cap(sk.neck, sk.head, 5, 6, 0.8);
  cap(sk.torso[0], sk.torso[1], 3.5, 3.5, 0.9);
  for (const a of sk.arm) {
    // Errors add up along a limb, so the room grows toward the hand.
    cap(a.shoulder, a.elbow, 4.6, 4.1, 0.85, 1);
    cap(a.elbow, a.wrist, 4.1, 3.4, 1, 1.15);
    cap(a.wrist, a.hand, 3.6, 4.2, 1.15, 1.25);
  }
  for (const l of sk.leg) {
    cap(l.hip, l.knee, 5.6, 4.6, 0.9, 1);
    cap(l.knee, l.ankle, 4.6, 3.8, 1, 1.05);
    cap(l.ankle, l.toe, 3.8, 3.4, 1.05);
  }
  // Room for skirts and dresses between the hips and the knees.
  const [L, R] = sk.leg, mid = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  polys.push({ pts: [[L.hip[0] - 3, L.hip[1] + 4], [R.hip[0] + 3, R.hip[1] + 4], mid(R.hip, R.knee, 0.75), mid(L.hip, L.knee, 0.75)], grow: 0.6 });
  return { caps, polys };
}

// Signed distance to a capsule whose radius changes along it.
function capDist(px, py, ax, ay, bx, by, ra, rb) {
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t) - (ra + (rb - ra) * t);
}

function polyDist(px, py, pts) {
  let d = Infinity, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j], [bx, by] = pts[i];
    d = Math.min(d, capDist(px, py, ax, ay, bx, by, 0, 0));
    if ((ay > py) !== (by > py) && px < ax + (py - ay) / (by - ay) * (bx - ax)) inside = !inside;
  }
  return inside ? -d : d;
}

const NEUTRAL = bodyParts(skeleton(P('neutral', '', '', 1, '', both([8, 5]), both([4, 1]))));
function standingDistance([x, y]) {
  let d = Infinity;
  for (const c of NEUTRAL.caps) d = Math.min(d, capDist(x, y, ...c.a, ...c.b, c.ra, c.rb));
  for (const p of NEUTRAL.polys) d = Math.min(d, polyDist(x, y, p.pts));
  return d;
}

const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Gems go on the parts that are clearly somewhere else than when just standing.
function gemSpots(sk) {
  const inward = (from, to, t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  const tips = [];
  for (const a of sk.arm) {
    const palm = inward(a.wrist, a.hand, 0.3);
    tips.push({ part: 'hand', at: inward(a.shoulder, palm, 0.9) });
  }
  for (const l of sk.leg) tips.push({ part: 'foot', at: inward(l.hip, l.ankle, 0.95) });
  tips.push({ part: 'head', at: sk.head });
  const rank = list => list.map(g => ({ ...g, away: standingDistance(g.at) })).sort((a, b) => b.away - a.away);
  const picked = [];
  const take = (list, min, max) => {
    for (const g of rank(list)) {
      if (picked.length >= max || g.away < min) break;
      if (picked.every(p => dist2(p.at, g.at) > 11)) picked.push(g);
    }
  };
  take(tips, GEM_AWAY, 4);
  if (picked.length < 2) {
    take([...sk.arm.map(a => ({ part: 'elbow', at: a.elbow })), ...sk.leg.map(l => ({ part: 'knee', at: l.knee }))], 9.5, 2);
  }
  if (picked.length < 2) {
    take(tips, 9, 2);
  }
  return picked;
}

// ---------- calibration ----------

export function calibFromBox([x0, y0, x1, y1]) {
  return { cx: (x0 + x1) / 2, feet: y1, h: Math.max(0.05, y1 - y0) };
}

export function standingQuality(person, box) {
  const b = box || person?.box || (Array.isArray(person) ? person : null);
  const no = reason => ({ ok: false, reason });
  if (!b) return no('too_far');
  const [x0, y0, x1, y1] = b, w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2;
  if (y1 >= 0.992 || y0 <= 0.008 || h > 0.82) return no('too_close');
  // Width over height in real proportions: sitting, crouching or lying down.
  if (w * 16 / 9 > h * 1.15) return no('not_upright');
  if (h < 0.28) return no('too_far');
  if (cx < 0.17 || cx > 0.83) return no('off_side');
  return { ok: true, reason: 'ok' };
}

// ---------- mask to hole ----------

const X0 = Math.ceil(0.02 * W), X1 = Math.floor(0.98 * W), Y0 = Math.ceil(0.02 * H), Y1 = Math.floor(0.99 * H);

function clip(mask) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x < X0 || x >= X1 || y < Y0 || y >= Y1) mask[y * W + x] = 0;
  }
}

// 4-connected pieces of the cells equal to `value`.
function pieces(mask, value) {
  const seen = new Uint8Array(W * H), out = [];
  for (let start = 0; start < W * H; start++) {
    if (seen[start] || mask[start] !== value) continue;
    const list = [start];
    seen[start] = 1;
    for (let n = 0; n < list.length; n++) {
      const i = list[n], x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j >= 0 && j < W * H && !seen[j] && mask[j] === value) { seen[j] = 1; list.push(j); }
      }
    }
    out.push(list);
  }
  return out;
}

// Keep the biggest piece and fill any islands inside it.
function solid(mask) {
  const all = pieces(mask, 1).sort((a, b) => b.length - a.length);
  for (const p of all.slice(1)) for (const i of p) mask[i] = 0;
  for (const p of pieces(mask, 0)) {
    if (!p.some(i => i < W || i >= W * (H - 1) || i % W === 0 || i % W === W - 1)) for (const i of p) mask[i] = 1;
  }
  return mask;
}

// Walk the pixel edges around the single piece, then simplify.
function outline(mask) {
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x];
  const first = mask.indexOf(1);
  if (first < 0) return [];
  const sx = first % W, sy = (first / W) | 0;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  // For each heading: the cells ahead-left and ahead-right of the current corner.
  const AHEAD = [[[0, -1], [0, 0]], [[0, 0], [-1, 0]], [[-1, 0], [-1, -1]], [[-1, -1], [0, -1]]];
  const pts = [];
  let x = sx, y = sy, d = 0;
  do {
    pts.push([x, y]);
    x += DX[d]; y += DY[d];
    const [[lx, ly], [rx, ry]] = AHEAD[d];
    if (at(x + lx, y + ly)) d = (d + 3) % 4;
    else if (!at(x + rx, y + ry)) d = (d + 1) % 4;
  } while ((x !== sx || y !== sy) && pts.length < 20000);

  // Round off the pixel steps.
  const n = pts.length, raw = pts.slice();
  for (let i = 0; i < n; i++) {
    let ax = 0, ay = 0;
    for (let k = -2; k <= 2; k++) { const q = raw[(i + k + n) % n]; ax += q[0]; ay += q[1]; }
    pts[i] = [ax / 5, ay / 5];
  }

  // Douglas-Peucker on the two halves of the loop.
  const keep = new Uint8Array(pts.length + 1), ring = [...pts, pts[0]];
  let far = 0, best = 0;
  pts.forEach(([px, py], i) => { const q = (px - pts[0][0]) ** 2 + (py - pts[0][1]) ** 2; if (q > best) { best = q; far = i; } });
  keep[0] = keep[far] = 1;
  const stack = [[0, far], [far, pts.length]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = 0.55, at2 = -1;
    for (let i = a + 1; i < b; i++) {
      const q = capDist(...ring[i], ...ring[a], ...ring[b], 0, 0);
      if (q > worst) { worst = q; at2 = i; }
    }
    if (at2 >= 0) { keep[at2] = 1; stack.push([a, at2], [at2, b]); }
  }
  return pts.filter((_, i) => keep[i]).map(([px, py]) => [px / W, py / H]);
}

function makeHole(mask, gems, u, meta) {
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!mask[y * W + x]) continue;
    if (x < x0) x0 = x; if (x + 1 > x1) x1 = x + 1;
    if (y < y0) y0 = y; if (y + 1 > y1) y1 = y + 1;
  }
  const loop = outline(mask);
  if (!loop.length) x0 = y0 = 0;
  return {
    w: W, h: H, mask, contours: loop.length ? [loop] : [],
    gems: gems.map(g => ({ x: clamp(g.x, 0.03, 0.97), y: clamp(g.y, 0.03, 0.97), part: g.part, r: g.r })),
    bbox: [x0 / W, y0 / H, x1 / W, y1 / H],
    u,   // mask pixels per body unit
    ...meta,
  };
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------- pose to hole ----------

export function poseHole(pose, calib, { pad = 1, flip = false, shiftX = 0 } = {}) {
  const u = calib.h * H / 100;   // mask pixels are square on a 16:9 frame
  const ox = (calib.cx + shiftX) * W, oy = calib.feet * H;
  const px = ([x, y]) => [ox + x * u, oy - y * u];
  const sk = skeleton(pose, flip), { caps, polys } = bodyParts(sk);
  const mask = new Uint8Array(W * H), room = CLEAR * pad;

  const paint = (xs, ys, grow, dist) => {
    const ax = Math.max(0, Math.floor(Math.min(...xs) - grow)), bx = Math.min(W - 1, Math.ceil(Math.max(...xs) + grow));
    const ay = Math.max(0, Math.floor(Math.min(...ys) - grow)), by = Math.min(H - 1, Math.ceil(Math.max(...ys) + grow));
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
      if (!mask[y * W + x] && dist(x + 0.5, y + 0.5) <= 0) mask[y * W + x] = 1;
    }
  };
  for (const c of caps) {
    const [ax, ay] = px(c.a), [bx, by] = px(c.b);
    const ra = (c.ra + room * c.ka) * u, rb = (c.rb + room * c.kb) * u;
    paint([ax, bx], [ay, by], Math.max(ra, rb), (x, y) => capDist(x, y, ax, ay, bx, by, ra, rb));
  }
  for (const p of polys) {
    const pts = p.pts.map(px), grow = room * p.grow * u;
    paint(pts.map(q => q[0]), pts.map(q => q[1]), grow, (x, y) => polyDist(x, y, pts) - grow);
  }
  clip(mask);

  const gems = gemSpots(sk).map(g => { const [x, y] = px(g.at); return { x: x / W, y: y / H, part: g.part, r: reach(g.away) }; });
  return makeHole(solid(mask), gems, u, { name: pose.name, emoji: pose.emoji, tip: pose.tip });
}

// ---------- a real silhouette to a hole (Copycat) ----------

export function holeFromMask(labels, w, h, label, { pad = 1, name = 'Copycat', emoji = '🐱', tip = 'Copy that shape!', calib } = {}) {
  const hits = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) {
    const row = ((y + 0.5) * H / h) | 0;
    for (let x = 0; x < w; x++) if (labels[y * w + x] === label) hits[row * W + (((x + 0.5) * W / w) | 0)]++;
  }
  const need = Math.max(1, Math.round(w * h / (W * H) / 2));
  const body = hits.map(n => n >= need ? 1 : 0);
  // Drop specks, keep real parts such as a hand the model cut loose.
  const parts = pieces(body, 1), biggest = Math.max(0, ...parts.map(p => p.length));
  if (biggest < 150) return null;
  const cells = [];
  for (const p of parts) {
    if (p.length >= biggest * 0.02 && p.length >= 8) cells.push(...p);
    else for (const i of p) body[i] = 0;
  }

  // Where they stand and how tall they are. Raised hands to the side do not count as height.
  const xs = cells.map(i => i % W).sort((a, b) => a - b);
  const mid = xs[xs.length >> 1];
  let bottom = 0, boxTop = H;
  for (const i of cells) { const y = (i / W) | 0; bottom = Math.max(bottom, y + 1); boxTop = Math.min(boxTop, y); }
  let top = bottom;
  const band = (bottom - boxTop) * 0.07;
  for (const i of cells) if (Math.abs(i % W - mid) <= band) top = Math.min(top, (i / W) | 0);
  const u = (calib ? calib.h * H : Math.max(20, bottom - top)) / 100;
  const ox = calib ? calib.cx * W : mid, oy = calib ? calib.feet * H : bottom;

  // Grow the silhouette by the clearance (two-pass distance transform).
  const dist = new Float32Array(W * H).fill(1e6);
  for (const i of cells) dist[i] = 0;
  const relax = (i, x, y, dx, dy, cost) => {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && nx < W && ny >= 0 && ny < H) dist[i] = Math.min(dist[i], dist[ny * W + nx] + cost);
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    relax(i, x, y, -1, 0, 1); relax(i, x, y, 0, -1, 1); relax(i, x, y, -1, -1, 1.414); relax(i, x, y, 1, -1, 1.414);
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    relax(i, x, y, 1, 0, 1); relax(i, x, y, 0, 1, 1); relax(i, x, y, 1, 1, 1.414); relax(i, x, y, -1, 1, 1.414);
  }
  const room = Math.max(2, CLEAR * 0.95 * pad * u);
  const mask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) mask[i] = dist[i] <= room ? 1 : 0;
  clip(mask);
  solid(mask);
  if (!mask.includes(1)) return null;

  // Gems on whatever sticks out furthest from a plain standing body.
  const unit = i => [((i % W) + 0.5 - ox) / u, (oy - ((i / W) | 0) - 0.5) / u];
  const scored = cells.map(i => { const p = unit(i); return { p, away: standingDistance(p) }; }).sort((a, b) => b.away - a.away);
  const picked = [];
  const add = (p, part) => {
    // Settle the gem a little inside the tip.
    let sx = 0, sy = 0, n = 0;
    for (const s of scored) if (Math.hypot(s.p[0] - p[0], s.p[1] - p[1]) < 6) { sx += s.p[0]; sy += s.p[1]; n++; }
    const q = n ? [sx / n, sy / n] : p;
    if (picked.every(o => Math.hypot(o.q[0] - q[0], o.q[1] - q[1]) > 13)) picked.push({ q, part });
  };
  for (const s of scored) {
    if (s.away < GEM_AWAY || picked.length >= 4) break;
    if (picked.every(o => Math.hypot(o.q[0] - s.p[0], o.q[1] - s.p[1]) > 22)) add(s.p, s.p[1] < 20 ? 'foot' : 'hand');
  }
  if (picked.length < 2) {
    const headTop = scored.filter(s => Math.abs(s.p[0]) < 9).reduce((a, s) => s.p[1] > a ? s.p[1] : a, 0);
    add([0, headTop - 7], 'head');
    for (const s of scored) { if (picked.length >= 2) break; add(s.p, 'hand'); }
  }
  const gems = picked.map(o => ({ x: (ox + o.q[0] * u) / W, y: (oy - o.q[1] * u) / H, part: o.part, r: reach(standingDistance(o.q)) }));
  return makeHole(mask, gems, u, { name, emoji, tip });
}

// ---------- scoring ----------

let colMap = new Int32Array(0), colFor = 0;

export function scoreFit(labels, w, h, label, hole) {
  if (colFor !== w) {
    colFor = w;
    colMap = new Int32Array(w);
    for (let x = 0; x < w; x++) colMap[x] = ((x + 0.5) * W / w) | 0;
  }
  const mask = hole.mask;
  let total = 0, inside = 0;
  for (let y = 0, i = 0; y < h; y++) {
    const row = (((y + 0.5) * H / h) | 0) * W;
    for (let x = 0; x < w; x++, i++) {
      if (labels[i] !== label) continue;
      total++;
      inside += mask[row + colMap[x]];
    }
  }
  if (hole.area === undefined) hole.area = mask.reduce((a, v) => a + v, 0);

  // A gem counts when a fair blob of the player is close to it, so stray mask specks do not.
  const gems = hole.gems.map(g => {
    const r = (g.r || 9) * hole.u * w / W, r2 = r * r;
    const want = Math.max(4, r2 * 0.08);
    const cx = g.x * w, cy = g.y * h;
    let n = 0;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++) {
      const dy = y + 0.5 - cy, half = Math.sqrt(Math.max(0, r2 - dy * dy));
      for (let x = Math.max(0, Math.ceil(cx - half - 0.5)); x <= Math.min(w - 1, Math.floor(cx + half - 0.5)); x++) {
        if (labels[y * w + x] === label && ++n >= want) return true;
      }
    }
    return false;
  });

  const present = total > w * h * 0.004;
  return {
    outside: total ? 1 - inside / total : 1,
    fill: hole.area ? Math.min(1, inside / (hole.area * w * h / (W * H))) : 0,
    gems, present,
  };
}

/** `level` is a level's name or the result of rulesFor. */
export function judge(fit, hole, level) {
  const L = level?.pad ? level : LEVELS[level] || LEVELS.normal;
  const n = hole.gems.length, got = fit.gems.filter(Boolean).length;
  const need = Math.max(1, Math.ceil(n * L.minGems - 1e-9));
  const pass = !!fit.present && fit.outside <= L.maxOutside && got >= Math.min(n, need) && fit.fill >= 0.18;
  if (!pass) return { pass, stars: 0, perfect: false, points: 0 };
  const perfect = got === n && fit.outside <= L.maxOutside * 0.4;
  const stars = perfect ? 3 : got === n || fit.outside <= L.maxOutside * 0.5 ? 2 : 1;
  const points = 100 * stars + Math.round(100 * (1 - fit.outside / L.maxOutside)) + (perfect ? 100 : 0);
  return { pass, stars, perfect, points };
}

// ---------- choosing poses ----------

function random(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickPoses(n, { levelKey = 'normal', seed = Math.random() * 2 ** 32, avoid = [], progress = 0 } = {}) {
  const L = LEVELS[levelKey] || LEVELS.normal, rnd = random(seed);
  const pool = POSES.filter(p => L.levels.includes(p.level));
  const skip = new Set(avoid.map(a => a?.pose?.id ?? a?.id ?? a));
  const top = Math.max(...L.levels);
  const used = new Set(), out = [];
  for (let i = 0; i < n; i++) {
    // Start gentle and finish at the top level.
    const want = Math.round(1 + (top - 1) * (n > 1 ? i / (n - 1) : progress));
    const last = out[i - 1]?.pose.id;
    let free = pool.filter(p => !used.has(p.id) && !skip.has(p.id));
    if (!free.length) free = pool.filter(p => !used.has(p.id) && p.id !== last);
    if (!free.length) { used.clear(); free = pool.filter(p => p.id !== last); }
    const gap = Math.min(...free.map(p => Math.abs(p.level - want)));
    const choice = free.filter(p => Math.abs(p.level - want) === gap);
    const pose = choice[(rnd() * choice.length) | 0];
    used.add(pose.id);
    out.push({ pose, flip: rnd() < 0.5 });
  }
  return out;
}
