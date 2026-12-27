// DOM overlay for WHOOSH!: menus, in-play HUD and cards. Sits above the 3D canvas.
// Screens are exclusive. calibrate and maker stay up while hud() is fed every frame;
// clearCenter, turn, count, result or hud(null) go back to play. Player names go in through textContent only.

export const MODES = [
  { id: 'endless', name: 'How Far?', blurb: 'Three hearts. Faster and faster!', min: 1, max: 1 },
  { id: 'impossible', name: 'Impossible', blurb: 'Three hearts. Every wall is tighter and faster. Good luck!', min: 1, max: 1 },
  { id: 'party', name: 'Party', blurb: 'Take turns. Highest score wins the show!', min: 1, max: 6 },
  { id: 'duo', name: 'Double Trouble', blurb: 'Two players, side by side. One wall, two holes.', min: 2, max: 2 },
  { id: 'copycat', name: 'Copycat', blurb: 'Make a shape. Your friend has to fit it!', min: 2, max: 6 },
];
// The front menu. Each card opens on its first mode, and the setup screen switches between the rest.
const GROUPS = [
  { id: 'solo', name: 'Solo', blurb: 'How far can you get?', who: '1 player', art: 'endless', modes: ['endless', 'impossible'] },
  { id: 'together', name: 'Together', blurb: 'Take turns, team up or copy a friend!', who: '2 to 6 players', art: 'party', modes: ['party', 'duo', 'copycat'] },
];

const EMOJI = ['🦊', '🐼', '🦄', '🐸', '🐙', '🦁', '🐧', '🐯', '🦖', '🐨', '🐰', '🐝'];
const COLORS = ['#ff5c7a', '#38c8ff', '#ffd23f', '#5fe08a', '#b794ff', '#ff9a3d', '#ff77d4', '#38e0c8'];
const LEVEL_CHOICES = [['easy', 'Little', '4 to 6'], ['normal', 'Big kid', '7 and up'], ['wild', 'Wild', 'show-offs'], ['impossible', 'Impossible', 'good luck']];
const solo = id => id === 'endless' || id === 'impossible';
const WALL_CHOICES = [3, 5, 8];
const NAME_MAX = 18;
const PACES = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['turbo', 'Turbo']];

// ---------- small helpers ----------

function h(tag, cls, ...kids) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  for (const k of kids) if (k != null && k !== false) el.append(k);
  return el;
}

// Buttons never take focus from the mouse, so Space stays the screen's main action.
function btn(cls, label, onClick, ...kids) {
  const b = h('button', cls, ...kids);
  b.type = 'button';
  if (label) { b.setAttribute('aria-label', label); b.title = label; }
  b.addEventListener('mousedown', e => e.preventDefault());
  if (onClick) b.addEventListener('click', e => { e.stopPropagation(); onClick(e); });
  return b;
}

// Static markup only (our own icons).
function art(markup, cls = 'ic', box = '0 0 48 48') {
  const s = h('span', cls);
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="${box}">${markup}</svg>`;
  return s;
}

const STAR = 'M24 3l6 13.4 14.6 1.7-10.8 10 2.9 14.4L24 35.2 11.3 42.5l2.9-14.4-10.8-10L18 16.4z';
const HEART = 'M24 42C10 32 4 25 4 16.5 4 10 9 6 14.5 6c4 0 7.500 2.200 9.500 5.800C26 8.200 29.500 6 33.500 6 39 6 44 10 44 16.500 44 25 38 32 24 42z';

const ICONS = {
  pause: '<path d="M14 10h7v28h-7zM27 10h7v28h-7z"/>',
  play: '<path d="M15 9l25 15-25 15z"/>',
  sound: '<path d="M8 18h8l11-9v30l-11-9H8z"/><path class="line" d="M33 17q6 7 0 14M38 12q11 12 0 24"/>',
  muted: '<path d="M8 18h8l11-9v30l-11-9H8z"/><path class="line" d="M32 18l12 12M44 18L32 30"/>',
  full: '<path class="line" d="M9 18V9h9M30 9h9v9M39 30v9h-9M18 39H9v-9"/>',
  eye: '<path class="line" d="M4 24q20-26 40 0-20 26-40 0z"/><circle cx="24" cy="24" r="7"/>',
  pick: '<circle cx="24" cy="15" r="6"/><path d="M14 38q0-14 10-14t10 14z"/><path class="line" d="M5 14V5h9M34 5h9v9M43 34v9h-9M14 43H5v-9"/>',
  centre: '<circle class="line" cx="24" cy="24" r="12"/><circle cx="24" cy="24" r="4"/>',
  cam: '<path d="M5 14h9l3-5h14l3 5h9v26H5z"/><circle class="hole" cx="24" cy="26" r="8"/>',
  left: '<path class="line" d="M29 10L15 24l14 14"/>',
  right: '<path class="line" d="M19 10l14 14-14 14"/>',
  cross: '<path class="line" d="M13 13l22 22M35 13L13 35"/>',
  plus: '<path class="line" d="M24 10v28M10 24h28"/>',
  check: '<path class="line" d="M10 26l10 10 19-22"/>',
};
const icon = name => art(ICONS[name]);

// Stick-and-blob people for the mode cards and calibration hints.
const person = (x, y, arms, legs, fill) =>
  `<g transform="translate(${x} ${y})" stroke="${fill}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none">
     <circle cx="0" cy="-27" r="9" fill="${fill}" stroke="none"/><path d="M0-14V10"/><path d="${arms}"/><path d="${legs}"/></g>`;
const UP = 'M-17-27L-9-11H9L17-27', OUT = 'M-20-9H20', HIPS = 'M-17 6L-10-10H10L17 6';
const STAND = 'M-8 32L0 10 8 32', WIDE = 'M-15 30L0 10 15 30', HOP = 'M-3 32L0 10 14 18 6 26';
const INK = '#1b1233', WHITE = '#fff8ea';

const MODE_ART = {
  party: person(30, 52, UP, STAND, INK) + person(80, 45, OUT, WIDE, WHITE) + person(130, 52, HIPS, HOP, INK),
  duo: `<path d="M8 4h144v82H8z" fill="${INK}"/>` + person(52, 50, UP, WIDE, WHITE) + person(108, 50, OUT, STAND, WHITE),
  copycat: person(40, 50, UP, HOP, INK) + person(120, 50, UP, HOP, WHITE) +
    `<path d="M68 42h22m-8-10l10 10-10 10" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  impossible: `<path d="M8 4h144v82H8z" fill="${INK}"/>` + person(80, 48, UP, HOP, '#ff5c7a') +
    `<path d="M28 12l12 20-10 14 12 18M132 14l-12 18 10 12-12 22" stroke="#ff5c7a" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  endless: `<g stroke="${INK}" stroke-width="7" stroke-linecap="round"><path d="M10 26h34M4 46h40M14 66h30"/></g>` +
    person(92, 49, OUT, 'M-16 24L0 10 14 30', WHITE) +
    `<g transform="translate(118 8) scale(.7)"><path d="${HEART}" fill="${INK}"/></g>`,
};

const CAL_ART = {
  searching: '<circle class="line" cx="21" cy="21" r="12"/><path class="line" d="M30 30l11 11"/>',
  too_close: '<path class="line" d="M24 8v24M12 22l12 12 12-12M10 42h28"/>',
  too_far: '<path class="line" d="M24 40V16M12 26l12-12 12 12M10 6h28"/>',
  off_side: '<path class="line" d="M4 24h14M11 17l7 7-7 7M44 24H30M37 17l-7 7 7 7M24 8v32"/>',
  not_upright: '<circle cx="24" cy="9" r="6"/><path class="line" d="M24 19v12M12 20l12 3 12-3M17 43l7-12 7 12"/>',
  hold: `<path d="${STAR}"/>`,
};

const sameText = (a, b) => String(a).toLowerCase().replace(/[^a-z0-9]/g, '') === String(b).toLowerCase().replace(/[^a-z0-9]/g, '');
const nameOf = p => (typeof p === 'string' ? p : p?.name) || 'Player';
const fmt = n => Math.round(n || 0).toLocaleString('en-US');

function stars(n, cls = 'stars') {
  const row = h('div', cls);
  row.setAttribute('aria-label', `${n} of 3 stars`);
  for (let i = 0; i < 3; i++) {
    const s = art(`<path d="${STAR}"/>`, i < n ? 'star lit' : 'star');
    s.style.setProperty('--i', i);
    row.append(s);
  }
  return row;
}

// Shrink one line of text until it fits its box.
function fit(el) {
  el.style.fontSize = '';
  const room = el.clientWidth, need = el.scrollWidth;
  if (room > 0 && need > room) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * room / need * 0.97}px`;
}

function setText(el, v) {
  const s = v == null ? '' : String(v);
  if (el._t === s) return false;
  el._t = s; el.textContent = s; return true;
}
function toggle(el, cls, on) {
  const k = '_c' + cls;
  if (el[k] === !!on) return;
  el[k] = !!on; el.classList.toggle(cls, !!on);
}
function cssVar(el, name, v) {
  const k = '_v' + name;
  if (el[k] === v) return;
  el[k] = v; el.style.setProperty(name, v);
}
// Restart a CSS pop-in.
function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

// ---------- the UI ----------

export function createUI(root, on = {}) {
  const call = (name, ...a) => on[name]?.(...a);
  const click = (name, ...a) => () => call(name, ...a);
  root.classList.add('ui');
  root.textContent = '';

  const layer = name => { const el = h('section', `screen s-${name}`); el.dataset.name = name; root.append(el); return el; };
  const screens = {};
  for (const n of ['boot', 'error', 'home', 'setup', 'play', 'calibrate', 'maker', 'results']) screens[n] = layer(n);

  let current = 'none';
  const IN_PLAY = ['play', 'calibrate', 'maker'];
  function show(name) {
    if (name === current) return;
    screens[current]?.classList.remove('on');
    current = name;
    screens[name]?.classList.add('on');
    root.dataset.screen = name;
    toggle(pauseBtn, 'gone', !IN_PLAY.includes(name));
    closeCameras();
    closeZoom();
    if (!IN_PLAY.includes(name)) { setPaused(null); popups.textContent = ''; }
    if (name !== 'play') hideCards();
    if (document.activeElement && screens[name] && !screens[name].contains(document.activeElement)) document.activeElement.blur?.();
  }

  // ----- theme -----
  let themes = [], themeId = null;
  function paint(id) {
    const t = themes.find(x => x.id === id);
    themeId = id;
    if (!t) return;
    for (const k of ['bg', 'a', 'b', 'c']) if (t.colors?.[k]) document.documentElement.style.setProperty(`--${k}`, t.colors[k]);
  }

  // ----- logo -----
  function logo(cls = 'logo') {
    const el = h('h1', cls);
    el.setAttribute('aria-label', 'WHOOSH!');
    [...'WHOOSH!'].forEach((ch, i) => {
      const s = h('span', '', ch);
      s.setAttribute('aria-hidden', 'true');
      s.style.setProperty('--i', i);
      el.append(s);
    });
    return el;
  }

  // ----- boot -----
  const bootText = h('p', 'big'), bootSub = h('p', 'small');
  screens.boot.append(logo(), h('div', 'loader', h('i'), h('i'), h('i')), bootText, bootSub);
  function boot({ text = 'Getting ready', sub = '' } = {}) {
    show('boot'); setText(bootText, text); setText(bootSub, sub);
  }

  // ----- error -----
  const errTitle = h('h2', 'title'), errBody = h('p', 'body');
  let errClick = null;
  const errBtn = btn('toy big-btn', null, () => errClick?.());
  screens.error.append(h('div', 'panel', errTitle, errBody, errBtn));
  function error({ title = 'Oops!', body = '', button = 'Try again', onClick } = {}) {
    show('error'); setText(errTitle, title); setText(errBody, body);
    setText(errBtn, button); errBtn.hidden = !button; errClick = onClick;
  }

  // ----- home -----
  let picked = 0;
  const cards = GROUPS.map((g, i) => {
    const card = btn(`card card-${g.id}`, null, () => { pick(i); call('mode', g.modes[0]); },
      art(MODE_ART[g.art], 'card-art', '0 0 160 90'),
      h('span', 'card-name', g.name),
      h('span', 'card-blurb', g.blurb),
      h('span', 'card-who', g.who));
    card.addEventListener('pointerenter', () => pick(i));
    card.addEventListener('focus', () => pick(i));
    return card;
  });
  function pick(i) {
    picked = (i + cards.length) % cards.length;
    cards.forEach((c, j) => toggle(c, 'picked', j === picked));
  }
  pick(0);
  const themeRow = h('div', 'themes');
  screens.home.append(
    h('header', 'marquee', logo(), h('p', 'tagline', 'Fit the hole in the flying wall!')),
    h('nav', 'cards', ...cards),
    themeRow,
  );
  function home({ themes: list = themes, theme } = {}) {
    themes = list;
    themeRow.textContent = '';
    for (const t of themes) {
      const chip = btn('theme', `${t.name} theme`, () => { markTheme(t.id); call('theme', t.id); },
        h('span', 'theme-emoji', t.emoji || ''), h('span', '', t.name));
      chip.dataset.id = t.id;
      chip.style.setProperty('--swatch', t.colors?.a || '#fff');
      themeRow.append(chip);
    }
    markTheme(theme || themeId || themes[0]?.id);
    show('home');
  }
  function markTheme(id) {
    paint(id);
    for (const c of themeRow.children) {
      const sel = c.dataset.id === id;
      c.classList.toggle('picked', sel);
      c.setAttribute('aria-pressed', sel);
    }
  }

  // ----- setup -----
  let cams = [], camId = null;
  let setupMode = MODES[0], roster = [], spare = [], walls = 5, nextId = 1;
  const modeRow = h('div', 'modes'), setupSub = h('p', 'sub');
  const rows = h('div', 'rows');
  const addBtn = btn('toy add', 'Add a player', () => { addPlayer(); renderRoster(); }, icon('plus'), h('span', '', 'Add player'));
  const bench = h('div', 'bench');   // saved players who are not in this game; tap one to swap them in
  const wallBtns = WALL_CHOICES.map(n => btn('seg', `${n} walls`, () => { walls = n; markWalls(); }, String(n)));
  const wallPick = h('div', 'walls', h('span', 'walls-label', 'Walls'), h('div', 'segs', ...wallBtns));
  /** Wall speed, and whether every round comes quicker. `set` gets only what changed. */
  function paceBox(set) {
    const segs = PACES.map(([id, label]) => btn('seg', `${label} walls`, () => { show({ pace: id }); set({ pace: id }); }, label));
    const ramp = btn('seg ramp', 'Every round is a little faster than the last', () => { show({ ramp: !now.ramp }); set({ ramp: now.ramp }); }, h('span', 'tick'), 'Quicker each round');
    const now = { pace: 'normal', ramp: false };
    function show(v) {
      Object.assign(now, v); if (v.solo != null) ramp.hidden = v.solo;
      segs.forEach((b, i) => { const on = PACES[i][0] === now.pace; b.classList.toggle('picked', on); b.setAttribute('aria-pressed', on); });
      ramp.classList.toggle('picked', !!now.ramp); ramp.setAttribute('aria-pressed', !!now.ramp);
    }
    return { el: h('div', 'walls pace', h('span', 'walls-label', 'Speed'), h('div', 'segs', ...segs), h('div', 'segs', ramp)), show, now };
  }
  const setupPace = paceBox(() => {});
  const startBtn = btn('toy big-btn go', null, () => start(), 'START!');
  // Camera drop-downs: one with a small live picture on this screen, one in the pause panel.
  const camSelects = [];
  function cameraSelect() {
    const s = h('select', 'cam-select');
    s.setAttribute('aria-label', 'Camera');
    s.addEventListener('change', () => { camId = s.value; call('camera', s.value); s.blur(); });
    camSelects.push(s);
    return h('label', 'cam-pick', icon('cam'), s);
  }
  const preview = h('video', 'cam-preview gone');
  Object.assign(preview, { muted: true, playsInline: true, autoplay: true, title: 'Choose who plays, or aim the camera (P)' });
  preview.addEventListener('click', click('pick'));
  const camBox = h('div', 'cam-box', preview, cameraSelect());
  screens.setup.append(
    btn('toy back', 'Back to the menu', click('home'), icon('left'), h('span', '', 'Back')),
    h('header', '', modeRow, setupSub),
    h('div', 'roster', rows, bench, addBtn),
    h('footer', '', h('div', 'choices', wallPick, setupPace.el), startBtn),
    h('p', 'notes', 'Clear a big space first. Move chairs and toys away.', h('br'), 'The camera video stays on this computer. Nothing is uploaded.'),
    camBox,
  );

  const unused = (list, key) => list.find(v => !roster.some(p => p[key] === v)) || list[roster.length % list.length];
  function addPlayer(src = {}) {
    let n = 1;
    while (roster.some(p => p.name === `Player ${n}`)) n++;
    let id = src.id;
    if (id == null) { while (roster.some(p => p.id === `p${nextId}`)) nextId++; id = `p${nextId++}`; }
    roster.push({
      id,
      name: (src.name ?? `Player ${n}`).slice(0, NAME_MAX),
      emoji: src.emoji || unused(EMOJI, 'emoji'),
      color: src.color || unused(COLORS, 'color'),
      level: src.level || 'easy',
      width: src.width || 1,
    });
  }
  /** Minus and plus for how wide a player's holes are. */
  function widthBox(p, onChange) {
    const num = h('b'), show = () => { num.textContent = `${Math.round((p.width || 1) * 100)}%`; };
    const step = d => () => { onChange(Math.max(0.4, Math.min(1.6, Math.round(((p.width || 1) + d) * 10) / 10))); show(); };
    show();
    const el = h('div', 'width-box', h('small', '', 'Hole size'),
      h('div', '', btn('step', `Tighter holes for ${p.name}`, step(-0.1), '−'), num, btn('step', `Wider holes for ${p.name}`, step(0.1), '+')));
    return el;
  }
  const cycle = (list, p, key) => {
    let i = list.indexOf(p[key]);
    for (let n = 0; n < list.length; n++) {
      i = (i + 1) % list.length;
      if (!roster.some(o => o !== p && o[key] === list[i])) break;
    }
    p[key] = list[i];
  };
  function renderRoster() {
    rows.textContent = '';
    roster.forEach((p, i) => {
      const row = h('div', 'row');
      row.style.setProperty('--pc', p.color);
      const face = btn('face', `Change picture for player ${i + 1}`, () => { cycle(EMOJI, p, 'emoji'); face.textContent = p.emoji; }, p.emoji);
      const dot = btn('dot', `Change colour for player ${i + 1}`, () => { cycle(COLORS, p, 'color'); row.style.setProperty('--pc', p.color); });
      const input = h('input', 'name');
      Object.assign(input, { type: 'text', value: p.name, maxLength: NAME_MAX, spellcheck: false, autocomplete: 'off', placeholder: `Player ${i + 1}` });
      input.setAttribute('aria-label', `Name of player ${i + 1}`);
      input.addEventListener('input', () => { p.name = input.value; });
      input.addEventListener('focus', () => input.select());
      const levels = h('div', 'segs levels');
      for (const [key, label, age] of LEVEL_CHOICES) {
        const b = btn('seg', `${label} level for player ${i + 1}`, () => {
          p.level = key;
          for (const x of levels.children) { x.classList.toggle('picked', x === b); x.setAttribute('aria-pressed', x === b); }
        }, label, h('small', '', age));
        b.classList.toggle('picked', p.level === key);
        b.setAttribute('aria-pressed', p.level === key);
        levels.append(b);
      }
      const remove = btn('remove', `Remove player ${i + 1}`, () => { roster.splice(roster.indexOf(p), 1); renderRoster(); }, icon('cross'));
      remove.classList.toggle('unseen', roster.length <= setupMode.min);
      const holes = widthBox(p, w => { p.width = w; });
      row.append(face, dot, input, ...(setupMode.id === 'impossible' ? [] : [levels]), holes, remove);
      rows.append(row);
    });
    addBtn.hidden = roster.length >= setupMode.max;
    bench.textContent = '';
    bench.hidden = !spare.length;
    for (const p of spare) {
      const chip = btn('chip', `Swap in ${p.name}`, () => {
        spare.splice(spare.indexOf(p), 1);
        if (roster.length >= setupMode.max) spare.push(roster.shift());
        roster.push(p); renderRoster();
      }, h('span', '', `${p.emoji} `), h('span', '', p.name));
      chip.style.setProperty('--pc', p.color);
      bench.append(chip);
    }
    toggle(screens.setup, 'crowd', roster.length > 4);
  }
  function markWalls() {
    wallBtns.forEach((b, i) => {
      const sel = WALL_CHOICES[i] === walls;
      b.classList.toggle('picked', sel); b.setAttribute('aria-pressed', sel);
    });
  }
  function setup({ mode = 'party', players = [], walls: w = 5, pace = 'normal', ramp = false } = {}) {
    roster = []; spare = [];
    players.forEach(p => addPlayer(p));
    walls = WALL_CHOICES.includes(w) ? w : 5;
    setupPace.show({ pace, ramp }); markWalls();
    const group = GROUPS.find(g => g.modes.includes(mode)) || GROUPS[0];
    modeRow.replaceChildren(...group.modes.map(id => {
      const b = btn(`mode card-${id}`, null, () => { if (setupMode.id !== id) { setMode(id); call('setupMode', id); } }, art(MODE_ART[id], 'card-art', '0 0 160 90'), h('span', '', MODES.find(m => m.id === id).name));
      b.dataset.id = id;
      return b;
    }));
    setMode(group.modes.includes(mode) ? mode : group.modes[0]);
    if (setupMode.max > 2 && roster.length < 2) { addPlayer(); renderRoster(); }   // a friend's row is ready to fill in
    show('setup');
  }
  /** Names, colours, speed and walls all stay when the game is switched. */
  function setMode(id) {
    setupMode = MODES.find(m => m.id === id);
    roster = [...roster, ...spare.splice(0)];
    spare = roster.splice(setupMode.max);
    while (roster.length < setupMode.min) addPlayer();
    for (const b of modeRow.children) { const on = b.dataset.id === id; b.classList.toggle('picked', on); b.setAttribute('aria-pressed', on); }
    setText(setupSub, setupMode.blurb);
    wallPick.hidden = solo(id); setupPace.show({ solo: solo(id) });
    renderRoster();
  }
  function start() {
    if (roster.length < setupMode.min) return;
    const players = roster.map((p, i) => ({ ...p, name: p.name.trim() || `Player ${i + 1}` }));
    const hard = setupMode.id === 'impossible';
    call('start', { mode: hard ? 'endless' : setupMode.id, hard, players: hard ? players.map(p => ({ ...p, level: 'impossible' })) : players, walls, pace: setupPace.now.pace, ramp: setupPace.now.ramp, theme: themeId });
  }

  // ----- HUD -----
  const wallNum = h('span', 'wall-num'), wallOf = h('span', 'wall-of');
  const wallBox = h('div', 'wallbox slab', h('span', 'wall-word', 'WALL'), h('div', '', wallNum, wallOf));
  const poseEmoji = h('span', 'pose-emoji'), poseName = h('div', 'pose-name'), poseTip = h('div', 'pose-tip');
  const poseBox = h('div', 'posebox slab', poseEmoji, h('div', 'pose-words', poseName, poseTip));
  const board = h('ol', 'board');
  const comboNum = h('b'), comboBox = h('div', 'combo', comboNum, h('span', '', 'IN A ROW!'));
  const teamNum = h('b'), teamBox = h('div', 'team slab', h('span', '', 'TEAM'), teamNum);
  const heartBox = h('div', 'bighearts slab');
  const corner = h('div', 'topright', heartBox, teamBox, comboBox);
  const gauges = [0, 1].map(i => {
    const fill = h('i'), word = h('span', 'gauge-word', 'FIT');
    const el = h('div', `gauge gauge-${i}`, h('div', 'tube', fill, art(ICONS.check, 'ic tick')), word);
    el.setAttribute('role', 'meter');
    el.setAttribute('aria-label', 'How well you fit');
    return { el, fill, word, v: -1 };
  });
  const runner = h('div', 'runner');
  const trackFill = h('i');
  const track = h('div', 'track', trackFill, runner, art(person(24, 38, UP, STAND, WHITE), 'goal', '0 0 48 76'));
  track.setAttribute('aria-label', 'Wall distance');
  screens.play.append(wallBox, poseBox, board, corner, gauges[0].el, gauges[1].el, track);

  let rowsHud = [], hudProgress = -1;
  function buildBoard(players) {
    board.textContent = '';
    rowsHud = players.map(() => {
      const name = h('div', 'pname'), face = h('span', 'pface'), score = h('span', 'pscore'), hearts = h('span', 'phearts');
      const el = h('li', 'p', name, h('div', 'pline', face, score, hearts));
      board.append(el);
      return { el, name, face, score, hearts };
    });
    toggle(board, 'many', players.length > 3);
  }
  function setHearts(el, n) {
    if (el._n === n) return;
    el._n = n; el.textContent = '';
    el.setAttribute('aria-label', n == null ? '' : `${n} hearts left`);
    if (n == null) return;
    for (let i = 0; i < 3; i++) el.append(art(`<path d="${HEART}"/>`, i < n ? 'heart lit' : 'heart'));
  }

  function hud(d) {
    const overlay = current === 'calibrate' || current === 'maker';
    if (!d) { toggle(screens.play, 'nohud', true); if (overlay) show('play'); return; }
    if (!overlay) show('play');
    toggle(screens.play, 'nohud', false);
    const players = d.players || [];
    if (players.length !== rowsHud.length) buildBoard(players);
    let team = 0, hearts = null;
    for (let i = 0; i < players.length; i++) {
      const p = players[i], r = rowsHud[i];
      team += p.score || 0;
      if (p.hearts != null && (p.active || players.length === 1)) hearts = p.hearts;
      // Refit when the name changes or the row grows or shrinks.
      const renamed = setText(r.name, p.name);
      const moved = r.el._cactive !== !!p.active;
      toggle(r.el, 'active', p.active);
      if (renamed || moved) fit(r.name);
      setText(r.face, p.emoji);
      cssVar(r.el, '--pc', p.color || '#fff');
      if (r.score._raw !== p.score) {
        const up = r.score._raw != null && p.score > r.score._raw;
        r.score._raw = p.score;
        setText(r.score, fmt(p.score));
        if (up) replay(r.score, 'bump');
      }
      setHearts(r.hearts, d.mode === 'endless' ? null : p.hearts ?? null);
    }

    const endless = d.mode === 'endless' || !Number.isFinite(d.walls) || d.walls <= 0;
    toggle(wallBox, 'gone', !d.wall);
    if (setText(wallNum, d.wall ?? '')) replay(wallNum, 'bump');
    setText(wallOf, endless ? '' : `of ${d.walls}`);

    toggle(poseBox, 'gone', !d.pose);
    if (d.pose) {
      setText(poseEmoji, d.pose.emoji);
      const a = setText(poseName, d.pose.name), b = setText(poseTip, d.pose.tip);
      if (a || b) { poseName.style.fontSize = poseTip.style.fontSize = ''; fit(poseName); fit(poseTip); replay(poseBox, 'drop'); }
    }

    toggle(comboBox, 'gone', !(d.combo >= 2));
    if (d.combo >= 2 && setText(comboNum, d.combo)) replay(comboBox, 'pop');
    toggle(teamBox, 'gone', d.mode !== 'duo');
    if (d.mode === 'duo') setText(teamNum, fmt(team));
    toggle(heartBox, 'gone', d.mode !== 'endless' || hearts == null);
    if (d.mode === 'endless') setHearts(heartBox, hearts);

    const fits = d.fits || [];
    for (let i = 0; i < 2; i++) {
      const g = gauges[i], f = fits[i];
      // With two fits they sit on their player's side; a single one sits on the right.
      toggle(g.el, 'gone', !f);
      toggle(g.el, 'left', fits.length > 1 && i === 0);
      if (!f) continue;
      const v = Math.round(Math.max(0, Math.min(1, f.value || 0)) * 100);
      if (v !== g.v) { g.v = v; g.fill.style.transform = `scaleY(${v / 100})`; g.el.setAttribute('aria-valuenow', v); }
      cssVar(g.el, '--fc', f.color || '#ffd23f');
      toggle(g.el, 'ok', f.ok);
      setText(g.word, f.ok ? 'YES!' : 'FIT');
    }

    toggle(track, 'gone', d.progress == null);
    if (d.progress != null) {
      const p = Math.round(Math.max(0, Math.min(1, d.progress)) * 500) / 500;
      if (p !== hudProgress) {
        hudProgress = p;
        cssVar(track, '--p', p);
        toggle(track, 'hot', p > 0.72);
      }
    }
  }

  // ----- cards in the middle: turn, count, result -----
  const center = h('div', 'center');
  const popups = h('div', 'popups');
  const turnFace = h('div', 'turn-face'), turnName = h('div', 'turn-name'), turnWall = h('div', 'turn-wall');
  const turnCard = h('div', 'turn', turnFace, turnName, h('div', 'turn-word', 'turn!'), turnWall);
  turnCard.addEventListener('click', click('skip'));
  const countEl = h('div', 'count');
  const resWord = h('div', 'res-word'), resStars = h('div'), resText = h('div', 'res-text'), resPoints = h('div', 'res-points');
  const resCard = h('div', 'result', resWord, resStars, resText, resPoints);
  center.append(turnCard, countEl, resCard);
  center.setAttribute('aria-live', 'polite');
  root.append(center, popups);

  let countTimer = 0, resTimer = 0;
  function hideCards() {
    clearTimeout(countTimer); clearTimeout(resTimer);
    for (const el of [turnCard, countEl, resCard]) el.classList.remove('on');
  }
  function clearCenter() {
    hideCards();
    if (current === 'calibrate' || current === 'maker') show('play');
  }
  function turn({ player, wall, walls: total } = {}) {
    show('play'); hideCards();
    turnCard.style.setProperty('--pc', player?.color || '#ffd23f');
    turnFace.textContent = player?.emoji || '⭐';
    turnName.textContent = `${nameOf(player)}'s`;
    turnWall.textContent = wall == null ? '' : Number.isFinite(total) && total > 0 ? `Wall ${wall} of ${total}` : `Wall ${wall}`;
    const long = turnName.textContent.length > 22;
    toggle(turnName, 'long', long);
    if (long) turnName.style.fontSize = ''; else fit(turnName);
    replay(turnCard, 'on');
  }
  function count(n) {
    show('play'); hideCards();
    countEl.textContent = n;
    toggle(countEl, 'word', typeof n === 'string' && isNaN(+n));
    countEl.dataset.n = n;
    replay(countEl, 'on');
    countTimer = setTimeout(() => countEl.classList.remove('on'), 900);
  }
  const RESULT_WORDS = { perfect: 'PERFECT!', great: 'GREAT!', pass: 'YOU FIT!', smash: 'SMASH!' };
  function result({ kind = 'pass', stars: n = 0, points = 0, text = '' } = {}) {
    show('play'); hideCards();
    const word = RESULT_WORDS[kind] || RESULT_WORDS.pass;
    resCard.dataset.kind = kind;
    resWord.textContent = word;
    resStars.textContent = '';
    if (kind !== 'smash') resStars.append(stars(n));
    resText.textContent = text && !sameText(text, word) ? text : '';
    resPoints.textContent = points > 0 ? `+${fmt(points)}` : '';
    replay(resCard, 'on');
    resTimer = setTimeout(() => resCard.classList.remove('on'), 1400);
  }
  function popup(text, x, y, color) {
    const el = h('div', 'popup', String(text));
    el.style.color = color || '#ffd23f';
    popups.append(el);
    const half = el.offsetWidth / 2 + 8;
    el.style.left = `${Math.max(half, Math.min(innerWidth - half, x))}px`;
    el.style.top = `${Math.max(el.offsetHeight, Math.min(innerHeight - el.offsetHeight, y))}px`;
    setTimeout(() => el.remove(), 1100);
  }

  // ----- calibrate -----
  const calIcon = art('', 'cal-icon');
  const ring = art('<circle class="ring-back" cx="50" cy="50" r="43"/><circle class="ring-fill" cx="50" cy="50" r="43" pathLength="100"/>', 'ring', '0 0 100 100');
  const calTitle = h('div', 'ban-title'), calSub = h('div', 'ban-sub');
  const calBanner = h('div', 'banner slab', h('div', 'ringbox', ring, calIcon), h('div', 'ban-words', calTitle, calSub));
  calBanner.setAttribute('role', 'status');
  const calNames = h('div', 'chips');
  screens.calibrate.append(calBanner, calNames, btn('toy skip', 'Skip this step (Space)', click('skip'), 'Skip'));
  let calState = null, calP = -1, calNameKey = null;
  function calibrate({ title = '', sub = '', state = 'searching', progress = 0, names = [] } = {}) {
    // The banner drops in once. After that only its words, icon and colour change.
    if (current !== 'calibrate') { show('calibrate'); replay(calBanner, 'drop'); }
    const a = setText(calTitle, title), b = setText(calSub, sub);
    if (a) fit(calTitle);
    if (b) fit(calSub);
    if (state !== calState) {
      calState = state;
      calBanner.dataset.state = state;
      calIcon.firstChild.innerHTML = CAL_ART[state] || CAL_ART.searching;
    }
    const p = Math.round(Math.max(0, Math.min(1, progress)) * 100);
    if (p !== calP) { calP = p; cssVar(calBanner, '--ring', 100 - p); }
    const list = names || [];
    const key = list.map(n => (typeof n === 'string' ? n : `${n.emoji}${n.name}${n.color}`)).join('\n');
    if (key !== calNameKey) {
      calNameKey = key;
      calNames.textContent = '';
      for (const n of list) {
        const chip = h('span', 'chip', typeof n !== 'string' && n.emoji ? `${n.emoji} ` : '', nameOf(n));
        if (n.color) chip.style.setProperty('--pc', n.color);
        calNames.append(chip);
      }
      calNames.classList.toggle('sides', list.length === 2);
    }
  }

  // ----- copycat pose maker -----
  const mkTitle = h('div', 'ban-title'), mkSub = h('div', 'ban-sub');
  const mkFace = h('div', 'ban-face');
  const mkBanner = h('div', 'banner slab', mkFace, h('div', 'ban-words', mkTitle, mkSub));
  mkBanner.setAttribute('role', 'status');
  const mkClock = h('div', 'clock');
  const shootBtn = btn('toy big-btn snap', 'Take the picture now (Space)', click('shoot'), icon('cam'), h('span', '', 'Snap it!'));
  const flashEl = h('div', 'flash');
  screens.maker.append(mkBanner, mkClock, shootBtn, flashEl);
  let mkState = null;
  function maker({ maker: who, next, seconds, state = 'pose' } = {}) {
    if (current !== 'maker') { show('maker'); replay(mkBanner, 'drop'); }
    const title = state === 'taken' ? 'Got it!' : state === 'hold' ? `Hold it, ${nameOf(who)}!` : `${nameOf(who)}, make a shape!`;
    const a = setText(mkTitle, title);
    const b = setText(mkSub, state === 'taken' ? `${nameOf(next)}, get ready to copy!` : `Feet on the floor. ${nameOf(next)} has to copy it`);
    if (a) fit(mkTitle);
    if (b) fit(mkSub);
    setText(mkFace, who?.emoji || '🤸');
    cssVar(mkBanner, '--pc', who?.color || '#ffd23f');
    const s = seconds == null || state === 'taken' ? '' : String(Math.max(0, Math.ceil(seconds)));
    if (setText(mkClock, s) && s) replay(mkClock, 'pop');
    toggle(mkClock, 'gone', !s);
    if (state !== mkState) {
      mkState = state;
      screens.maker.dataset.state = state;
      shootBtn.hidden = state !== 'pose';
      if (state === 'taken') replay(flashEl, 'on'); else flashEl.classList.remove('on');
    }
  }

  // ----- results -----
  const resTitle = h('h2', 'title'), resNote = h('p', 'sub');
  const podium = h('div', 'podium'), others = h('ol', 'others');
  const strip = h('div', 'strip');
  const scrollBy = dir => strip.scrollBy({ left: dir * strip.clientWidth * 0.8, behavior: 'smooth' });
  const stripLeft = btn('toy round', 'Earlier photos', () => scrollBy(-1), icon('left'));
  const stripRight = btn('toy round', 'More photos', () => scrollBy(1), icon('right'));
  const film = h('div', 'film', stripLeft, strip, stripRight);
  const confetti = h('div', 'confetti');
  confetti.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 40; i++) {
    const c = h('i');
    c.style.cssText = `left:${(i * 37) % 100}%;--d:${(i % 13) * 0.37}s;--t:${3.5 + (i % 7) * 0.4}s;background:${COLORS[i % COLORS.length]}`;
    confetti.append(c);
  }
  screens.results.append(confetti, h('header', '', resTitle, resNote), podium, others, film,
    h('footer', '',
      btn('toy big-btn go', null, click('again'), 'Play again'),
      btn('toy big-btn plain', null, click('home'), 'Menu')));
  let photos = [];

  function results({ mode, ranked = [], photos: shots = [], best, team } = {}) {
    show('results');
    photos = shots;
    const solo = ranked.length === 1;
    const tie = ranked.length > 1 && ranked[0].score === ranked[1].score;
    const teamScore = typeof team === 'number' ? team : team?.score ?? (mode === 'duo' ? ranked.reduce((s, p) => s + (p.score || 0), 0) : null);
    const run = best?.walls != null ? best : null;
    resTitle.textContent = run ? `${ranked[0]?.name ?? 'You'} flew through ${run.walls} ${run.walls === 1 ? 'wall' : 'walls'}!`
      : mode === 'duo' ? `Team score: ${fmt(teamScore)}`
      : !ranked.length ? 'What a show!'
      : solo ? `Great show, ${ranked[0].name}!`
      : tie ? "It's a tie!" : `${ranked[0].name} wins!`;
    const record = typeof best === 'number' ? fmt(best)
      : typeof best === 'string' ? best
      : best?.score != null ? [fmt(best.score), best.name].filter(Boolean).join(' by ') : '';
    resNote.textContent = run ? (run.isNew ? 'A new record!' : `Best ever: ${run.record} ${run.record === 1 ? 'wall' : 'walls'}`)
      : record ? `Best ever: ${record}` : mode === 'duo' ? 'You did it together!' : 'Everybody was amazing.';

    podium.textContent = ''; others.textContent = '';
    // Equal scores share a place.
    const places = [];
    ranked.forEach((p, i) => places.push(i && p.score === ranked[i - 1].score ? places[i - 1] : i + 1));
    const names = [];
    // Everyone in the top three places gets a step, even when many share one.
    const top = Math.max(Math.min(3, ranked.length), places.filter(p => p <= 3).length);
    toggle(podium, 'many', top > 3);
    for (const i of top > 3 ? ranked.keys() : [1, 0, 2]) {
      const p = i < top && ranked[i];
      if (!p) continue;
      const name = h('div', 'pod-name', p.name);
      names.push(name);
      const step = h('div', `pod place-${mode === 'duo' ? 1 : places[i]}`,
        h('div', 'pod-face', p.emoji || '⭐'), name,
        h('div', 'pod-block',
          mode === 'duo' ? null : h('b', '', String(places[i])),
          h('span', 'pod-score', fmt(p.score)),
          p.stars != null ? h('span', 'pod-stars', art(`<path d="${STAR}"/>`, 'star lit'), String(p.stars)) : null));
      step.style.setProperty('--pc', p.color || '#ffd23f');
      podium.append(step);
    }
    toggle(screens.results, 'crowd', ranked.length > 3);
    ranked.slice(top).forEach((p, i) => {
      const li = h('li', 'chip',
        h('b', '', String(places[i + top])), h('span', '', p.emoji || ''), h('span', 'chip-name', p.name), h('span', '', fmt(p.score)));
      li.style.setProperty('--pc', p.color || '#fff');
      others.append(li);
    });
    others.hidden = ranked.length <= top;

    strip.textContent = '';
    film.hidden = !photos.length;
    toggle(screens.results, 'nophotos', !photos.length);
    photos.forEach((ph, i) => {
      const img = h('img');
      img.src = ph.url; img.alt = '';
      const b = btn('shot', `Look at the photo of ${ph.name || 'a player'}`, () => openZoom(i), img, h('span', '', ph.name || ''));
      b.style.setProperty('--tilt', `${((i * 7) % 5) - 2}deg`);
      strip.append(b);
    });
    strip.scrollLeft = 0;
    names.forEach(fit);
    arrows();
    idle();
  }
  // After a quiet moment, show the photos big, one after another, until someone touches anything.
  let idleTimer = 0, showing = false;
  function idle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function next() {
      if (current !== 'results' || !photos.length) return;
      if (zoomAt < 0 && showing) { showing = false; return idle(); }
      if (zoomAt >= 0 && !showing) return idle();
      showing = true; openZoom(zoomAt + 1);
      if (zoomAt === photos.length - 1) { idleTimer = setTimeout(() => { closeZoom(); showing = false; idle(); }, 2600); return; }
      idleTimer = setTimeout(next, 2600);
    }, 12000);
  }
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (current !== 'results') return; if (showing) { showing = false; closeZoom(); } idle(); }, true);
  function arrows() {
    const spill = strip.scrollWidth > strip.clientWidth + 4;
    stripLeft.classList.toggle('unseen', !spill);
    stripRight.classList.toggle('unseen', !spill);
  }

  // ----- photo viewer -----
  const zoomImg = h('img'), zoomCap = h('div', 'zoom-cap');
  const saveLink = h('a', 'toy big-btn go', 'Save it');
  saveLink.addEventListener('mousedown', e => e.preventDefault());
  const zoom = h('div', 'zoom', h('figure', '', zoomImg, zoomCap),
    h('div', 'zoom-bar',
      btn('toy round', 'Previous photo', () => openZoom(zoomAt - 1), icon('left')),
      saveLink,
      btn('toy big-btn plain', null, () => closeZoom(), 'Close'),
      btn('toy round', 'Next photo', () => openZoom(zoomAt + 1), icon('right'))));
  zoom.setAttribute('role', 'dialog');
  zoom.addEventListener('click', e => { if (e.target === zoom) closeZoom(); });
  root.append(zoom);
  let zoomAt = -1;
  function openZoom(i) {
    if (!photos.length) return;
    zoomAt = (i + photos.length) % photos.length;
    const ph = photos[zoomAt];
    zoomImg.src = ph.url;
    zoomImg.alt = `Photo of ${ph.name || 'a player'}`;
    zoomCap.textContent = [ph.name, ph.label].filter(Boolean).join(' · ');
    saveLink.href = ph.url;
    const safe = (ph.name || 'photo').replace(/[^\p{L}\p{N}]+/gu, '-');
    saveLink.download = `whoosh-${safe}-${zoomAt + 1}.${ph.url.startsWith('data:image/png') ? 'png' : 'jpg'}`;
    zoom.classList.add('on');
  }
  function closeZoom() { zoom.classList.remove('on'); zoomAt = -1; }

  // ----- pause -----
  const pauseReason = h('p', 'sub');
  const volume = h('input', 'volume');
  Object.assign(volume, { type: 'range', min: 0, max: 1, step: 0.05, value: 0.9 });
  volume.setAttribute('aria-label', 'Volume');
  volume.addEventListener('input', () => { const v = +volume.value; call('volume', { music: v * 0.6, sfx: v, voice: v }); });
  volume.addEventListener('change', () => volume.blur());
  const pauseHoles = h('div', 'pause-holes'), pausePace = paceBox(v => call('pace', v));
  const pauseEl = h('div', 'paused',
    h('div', 'panel',
      h('h2', 'title', 'Paused'), pauseReason,
      btn('toy big-btn go', null, click('resume'), 'Keep playing'),
      h('label', 'vol', icon('sound'), volume), pausePace.el, pauseHoles,
      cameraSelect(),
      btn('toy plain', null, click('quit'), 'Quit to menu')));
  pauseEl.setAttribute('role', 'dialog');
  root.append(pauseEl);
  let isPaused = false;
  function setPaused(p) {
    const next = !!p;
    if (next) setText(pauseReason, p.reason || 'Take a breather.');
    if (p?.players) pausePace.show({ pace: p.pace || 'normal', ramp: !!p.ramp, solo: !!p.solo });
    if (p?.players) pauseHoles.replaceChildren(...p.players.map(q => {
      const el = h('div', 'pause-hole', h('span', 'who', `${q.emoji} ${q.name}`), widthBox(q, w => call('width', q.id, w)));
      el.style.setProperty('--pc', q.color);
      return el;
    }));
    if (next === isPaused) return;
    isPaused = next;
    pauseEl.classList.toggle('on', next);
    pauseBtn.firstChild.replaceWith(icon(next ? 'play' : 'pause'));
    pauseBtn.title = next ? 'Keep playing (Esc)' : 'Pause (Esc)';
    pauseBtn.setAttribute('aria-label', pauseBtn.title);
    if (!next) document.activeElement?.blur?.();
  }

  // ----- intro -----
  const key = (k, text) => h('li', '', h('kbd', '', k), h('span', '', text));
  const WALL = `<path d="M8 4h144v82H8z" fill="${INK}"/>`;
  const SLIDES = [
    ['Make some room', 'Move chairs and toys away. Stand back until the camera sees you from head to toe.', MODE_ART.party],
    ['Fit the hole!', 'A wall flies at you. Copy the shape, touch the stars, and hold still until it passes.', WALL + person(80, 48, UP, WIDE, WHITE) + `<g fill="#ffd23f"><path transform="translate(48 4) scale(.36)" d="${STAR}"/><path transform="translate(95 4) scale(.36)" d="${STAR}"/></g>`],
    ['Make it yours', 'Play solo or together, and pick a world. Then choose a game, the speed, the level and the hole size.', MODE_ART.duo],
    ['Handy keys', null, null, h('ul', 'keys', key('P', 'Choose who plays, aim the camera, set the player zone'), key('Space', 'Skip a wait or a wall'), key('Esc', 'Pause, and change the speed or hole size'), key('F', 'Full screen'))],
  ].map(([title, text, picture, extra]) => h('div', 'slide', h('h2', 'title', title), picture && art(picture, 'slide-art', '0 0 160 90'), text && h('p', 'sub', text), extra));
  const dots = h('div', 'dots', ...SLIDES.map(() => h('i')));
  const introNext = btn('toy big-btn go', null, () => (slide === SLIDES.length - 1 ? closeIntro() : turnTo(slide + 1)), 'Next');
  const introBack = btn('toy plain', null, () => turnTo(slide - 1), 'Back'), introSkip = btn('toy plain', null, () => closeIntro(), 'Skip');
  const introEl = h('div', 'intro', h('div', 'panel', ...SLIDES, dots, h('div', 'pick-foot', introSkip, introBack, introNext)));
  introEl.setAttribute('role', 'dialog'); introEl.setAttribute('aria-label', 'How to play');
  root.append(introEl);
  let slide = 0, introOn = false;
  function turnTo(i) {
    slide = Math.max(0, i);
    SLIDES.forEach((s, j) => toggle(s, 'gone', j !== slide)); [...dots.children].forEach((d, j) => toggle(d, 'on', j <= slide));
    toggle(introBack, 'gone', !slide); toggle(introSkip, 'gone', slide > 0); setText(introNext, slide === SLIDES.length - 1 ? "Let's play!" : 'Next');
  }
  function intro() { introOn = true; turnTo(0); toggle(introEl, 'on', true); }
  function closeIntro() { introOn = false; toggle(introEl, 'on', false); document.activeElement?.blur?.(); call('introDone'); }

  // ----- toast -----
  const toastEl = h('div', 'toast slab');
  toastEl.setAttribute('role', 'status');
  root.append(toastEl);
  let toastTimer = 0;
  function toast(text) {
    if (toastEl.textContent !== text || !toastEl.classList.contains('on')) { toastEl.textContent = text; replay(toastEl, 'on'); }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2600);
  }

  // ----- who is playing, and where the camera points -----
  const pickTitle = h('h2', 'title', 'Who is playing?'), pickSub = h('p', 'sub');
  const pickCanvas = h('canvas', 'pick-view');
  Object.assign(pickCanvas, { width: 1280, height: 720 });
  pickCanvas.setAttribute('aria-label', 'Camera picture. Click a person, or press their number.');
  // The player zone: drag an edge or corner to resize it, or its middle to move it. A plain click still picks a person.
  let zone = { on: false, box: [0, 0, 1, 1] }, grab = null, dragged = false;
  const spot = e => { const b = pickCanvas.getBoundingClientRect(); return [(e.clientX - b.left - pickCanvas.clientLeft) / pickCanvas.clientWidth, (e.clientY - b.top - pickCanvas.clientTop) / pickCanvas.clientHeight]; };
  function zonePart([x, y]) {
    if (!zone.on) return null;
    const [l, t, r, b] = zone.box, mx = 0.025, my = 0.045, part = { l: Math.abs(x - l) < mx, r: Math.abs(x - r) < mx, t: Math.abs(y - t) < my, b: Math.abs(y - b) < my };
    if (x < l - mx || x > r + mx || y < t - my || y > b + my) return null;
    return part.l || part.r || part.t || part.b ? part : { move: true };
  }
  pickCanvas.addEventListener('pointerdown', e => { const at = spot(e), part = zonePart(at); dragged = false; if (part) { grab = { at, part, box: [...zone.box] }; pickCanvas.setPointerCapture(e.pointerId); } });
  pickCanvas.addEventListener('pointermove', e => {
    const at = spot(e), part = grab?.part || zonePart(at);
    pickCanvas.style.cursor = !part || (part.move && !dragged) ? '' : part.move ? 'move' : (part.l && part.t) || (part.r && part.b) ? 'nwse-resize' : (part.l && part.b) || (part.r && part.t) ? 'nesw-resize' : part.l || part.r ? 'ew-resize' : 'ns-resize';
    if (!grab) return;
    const dx = at[0] - grab.at[0], dy = at[1] - grab.at[1];
    if (!dragged && Math.hypot(dx, dy) < 0.012) return;
    dragged = true;
    const lim = (v, a, b) => Math.min(b, Math.max(a, v)), [l, t, r, b] = grab.box, MIN = 0.15;
    if (part.move) { const x = lim(dx, -l, 1 - r), y = lim(dy, -t, 1 - b); zone.box = [l + x, t + y, r + x, b + y]; }
    else zone.box = [part.l ? lim(l + dx, 0, r - MIN) : l, part.t ? lim(t + dy, 0, b - MIN) : t, part.r && !part.l ? lim(r + dx, l + MIN, 1) : r, part.b && !part.t ? lim(b + dy, t + MIN, 1) : b];
    call('zone', { box: zone.box });
  });
  for (const n of ['pointerup', 'pointercancel']) pickCanvas.addEventListener(n, () => { grab = null; });
  pickCanvas.addEventListener('click', e => { if (dragged) { dragged = false; return; } call('pickAt', ...spot(e)); });
  // The picture is a mirror, so its left side is the camera's right.
  const AIM = { left: { pan: 1 }, right: { pan: -1 }, up: { tilt: 1 }, down: { tilt: -1 } };
  const nudge = (dir, k = 1) => call('aim', { by: true, ...Object.fromEntries(Object.entries(AIM[dir]).map(([a, v]) => [a, v * k])) });
  let aimable = false;
  const aimSets = [];
  /** Arrows, zoom and saved views. Used in the P screen and in the camera menu. */
  function aimControls() {
    const arrow = dir => {
      const b = btn(`aim aim-${dir}`, `Aim the camera ${dir}`, null, icon('left'));
      let t = 0; const stop = () => { clearInterval(t); t = 0; };
      b.addEventListener('pointerdown', () => { stop(); nudge(dir); t = setInterval(() => nudge(dir), 120); });
      for (const n of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(n, stop);
      b.addEventListener('click', e => { if (e.detail === 0) nudge(dir, 2); });   // keyboard
      return b;
    };
    const pad = h('div', 'aim-pad', ...Object.keys(AIM).map(arrow), btn('aim aim-home', 'Straight ahead, zoomed out', click('resetView'), icon('centre')));
    const bar = h('input', 'zoom-range'); bar.type = 'range'; bar.setAttribute('aria-label', 'Zoom');
    bar.addEventListener('input', () => call('aim', { zoom: +bar.value }));
    bar.addEventListener('change', () => bar.blur());
    const zoom = h('div', 'zoom-row', btn('step', 'Zoom out', () => call('aim', { by: true, zoom: -1 }), '−'), bar, btn('step', 'Zoom in', () => call('aim', { by: true, zoom: 1 }), '+'));
    const back = btn('toy plain', 'Go back to the saved view', click('goView'), 'Go to saved');
    const views = h('div', 'views', btn('toy plain', 'Remember where the camera points now', click('saveView'), 'Save view'), back);
    const allow = btn('toy plain', null, click('allowMove'), 'Turn on aim and zoom'), hint = h('p', 'pick-hint');
    const el = h('div', 'aim-controls', pad, zoom, views, allow, hint);
    aimSets.push({ el, pad, bar, zoom, views, back, allow, hint });
    return el;
  }
  function aim({ on, ptz: z = {}, saved, obsbot, old, fixed } = {}) {
    aimable = !!(z.pan || z.tilt || z.zoom);
    for (const a of aimSets) {
      toggle(a.el, 'gone', !on);
      toggle(a.pad, 'gone', !(z.pan || z.tilt)); toggle(a.zoom, 'gone', !z.zoom);
      toggle(a.views, 'gone', !aimable); toggle(a.back, 'gone', !saved); toggle(a.allow, 'gone', aimable || fixed);
      if (z.zoom) { for (const k of ['min', 'max', 'step']) a.bar[k] = z.zoom[k]; a.bar.value = z.zoom.value; }
      setText(a.hint, fixed ? 'This camera has a fixed view. Tilt the screen or step back until everyone fits, head to toe.' : old ? 'To turn on camera controls, close the WHOOSH! Terminal window, then open Play.command again.' : obsbot ? 'Moves by itself? Turn off Normal Tracking in OBSBOT Center.' : '');
    }
  }
  let nudgedAt = 0;
  /** Arrow keys and + or - steer the camera. True when the key was used. */
  function aimKey(k) {
    if (!aimable || !(k.startsWith('arrow') || '+=-_'.includes(k))) return false;
    if (performance.now() - nudgedAt > 90) {
      nudgedAt = performance.now();
      if (k.startsWith('arrow')) nudge(k.slice(5)); else call('aim', { by: true, zoom: '-_'.includes(k) ? -1 : 1 });
    }
    return true;
  }
  const anyBtn = btn('toy plain', null, click('pickAnyone'), 'Choose for me');
  const pickAim = aimControls(), pickAimBox = h('div', 'pick-aim', pickAim);
  const aimBtn = btn('seg ramp', 'Show or hide the camera controls (C)', () => { showControls(!aimBtn.classList.contains('picked')); call('controls', aimBtn.classList.contains('picked')); }, h('span', 'tick'), 'Camera controls');
  const zoneBtn = btn('seg ramp', 'Only people inside the rectangle count (Z)', () => call('zone', { on: !zone.on }), h('span', 'tick'), 'Player zone');
  const zoneHint = h('p', 'pick-hint', 'Only people inside the box can play. Drag its edges to resize it, or its middle to move it.');
  function showControls(on) { aimBtn.classList.toggle('picked', on); aimBtn.setAttribute('aria-pressed', on); toggle(pickAimBox, 'gone', !on); }
  function setZone(z) { if (!grab) zone = { on: z.on, box: [...z.box] }; zoneBtn.classList.toggle('picked', z.on); zoneBtn.setAttribute('aria-pressed', z.on); toggle(zoneHint, 'gone', !z.on); }
  const picker = h('div', 'picker', h('div', 'panel', pickTitle, pickSub,
    h('div', 'pick-row', pickCanvas, h('div', 'pick-side', cameraSelect(), h('div', 'segs pick-toggles', aimBtn, zoneBtn), zoneHint, pickAimBox)),
    h('div', 'pick-foot', anyBtn, btn('toy big-btn go', null, click('pick'), 'Done'))));
  picker.setAttribute('role', 'dialog'); picker.setAttribute('aria-label', 'Who is playing?');
  root.append(picker);
  let picking = false;
  function pickerScreen(d) {
    picking = !!d; toggle(picker, 'on', picking); toggle(pickBtn, 'picked', picking);
    if (!d) { grab = null; document.activeElement?.blur?.(); return; }
    showControls(d.controls !== false);
    const who = d.names?.length ? d.names.join(' and ') : d.n > 1 ? 'both players' : 'the player';
    setText(pickSub, d.n > 1 && d.chosen ? 'Now click the other player' : `Click ${who} in the picture, or press the number`);
  }
  const pickInk = pickCanvas.getContext('2d');
  function pickerFrame(image, people) {
    if (!picking) return;
    const g = pickInk, W = 1280, H = 720, css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
    g.drawImage(image, 0, 0, W, H);
    if (zone.on) {
      const [l, t, r, b] = zone.box.map((v, i) => v * (i % 2 ? H : W));
      g.fillStyle = 'rgb(14 8 34 / .66)'; g.beginPath(); g.rect(0, 0, W, H); g.rect(l, t, r - l, b - t); g.fill('evenodd');
      const c = css('--a') || '#ffd24a'; g.strokeStyle = c; g.lineWidth = 7; g.setLineDash([26, 16]); g.strokeRect(l, t, r - l, b - t); g.setLineDash([]);
      g.fillStyle = c; g.strokeStyle = '#1c1033'; g.lineWidth = 5;
      for (const [x, y] of [[l, t], [r, t], [l, b], [r, b], [(l + r) / 2, t], [(l + r) / 2, b], [l, (t + b) / 2], [r, (t + b) / 2]]) { g.beginPath(); g.arc(Math.max(17, Math.min(W - 17, x)), Math.max(17, Math.min(H - 17, y)), 14, 0, 7); g.fill(); g.stroke(); }
    }
    people.forEach(({ box, on, n }) => {
      const x = box[0] * W, y = box[1] * H, w = (box[2] - box[0]) * W, hh = (box[3] - box[1]) * H;
      g.lineWidth = on ? 12 : 7; g.strokeStyle = on ? '#6fe66b' : '#fff8ea';
      g.shadowColor = 'rgb(20 10 40 / .8)'; g.shadowBlur = 10;
      g.beginPath(); g.roundRect(x, y, w, hh, 22); g.stroke();
      g.shadowBlur = 0;
      const cx = Math.max(44, Math.min(W - 44, x + w / 2)), cy = Math.max(44, y + 10);
      g.fillStyle = on ? '#6fe66b' : css('--c') || '#ffd24a'; g.strokeStyle = '#1c1033'; g.lineWidth = 6;
      g.beginPath(); g.arc(cx, cy, 36, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#1c1033'; g.font = `800 44px ${getComputedStyle(root).fontFamily}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(on ? '✓' : String(n), cx, cy + 3);
    });
  }

  // ----- computer vision view -----
  const NS = 'http://www.w3.org/2000/svg';
  const cvSvg = document.createElementNS(NS, 'svg');
  cvSvg.setAttribute('class', 'cv-boxes');
  cvSvg.setAttribute('aria-hidden', 'true');
  const cvModel = h('div'), cvSpeed = h('div'), cvCount = h('div');
  const cvPanel = h('aside', 'cv-panel', h('b', '', 'Computer vision view'), cvModel, cvSpeed, cvCount,
    h('small', '', 'Vision: Roboflow RF-DETR'));
  root.append(cvSvg, cvPanel);
  const boxes = [];
  let cvOn = false;
  function box(i) {
    if (boxes[i]) return boxes[i];
    const g = document.createElementNS(NS, 'g');
    const rect = document.createElementNS(NS, 'rect'), tag = document.createElementNS(NS, 'text');
    rect.setAttribute('rx', 6);
    g.append(rect, tag);
    cvSvg.append(g);
    return (boxes[i] = { g, rect, tag, key: '' });
  }
  function cv(d) {
    cvOn = !!d?.on;
    toggle(cvPanel, 'on', cvOn);
    toggle(cvSvg, 'on', cvOn);
    toggle(cvBtn, 'picked', cvOn);
    if (!cvOn) return;
    const people = d.people || [];
    setText(cvModel, [d.model, d.device].filter(Boolean).join(' on '));
    setText(cvSpeed, `${Math.round(d.ms || 0)} ms · ${Math.round(d.fps || 0)} fps`);
    setText(cvCount, `${people.length} ${people.length === 1 ? 'person' : 'people'}`);
    let used = 0;
    if (d.project) for (const p of people) {
      const [x0, y0, x1, y1] = p.box;
      const a = d.project(x0, y0), b = d.project(x1, y1);
      const x = Math.round(Math.min(a.x, b.x)), y = Math.round(Math.min(a.y, b.y));
      const w = Math.round(Math.abs(b.x - a.x)), ht = Math.round(Math.abs(b.y - a.y));
      const label = `${p.name || 'person'} ${Math.round((p.conf || 0) * 100)}%`;
      const e = box(used++), key = `${x},${y},${w},${ht},${label},${p.color}`;
      if (e.key === key) continue;
      e.key = key;
      e.g.style.display = '';
      e.g.style.color = p.color || '#5fe08a';
      for (const [k, v] of [['x', x], ['y', y], ['width', w], ['height', ht]]) e.rect.setAttribute(k, v);
      e.tag.setAttribute('x', x + 8);
      e.tag.setAttribute('y', y > 36 ? y - 8 : y + 24);
      e.tag.textContent = label;
    }
    for (let i = used; i < boxes.length; i++) if (boxes[i].key) { boxes[i].key = ''; boxes[i].g.style.display = 'none'; }
  }

  // ----- corner buttons -----
  const pauseBtn = btn('tool gone', 'Pause (Esc)', () => call(isPaused ? 'resume' : 'pause'), icon('pause'));
  let isMuted = false;
  const muteBtn = btn('tool', 'Sound off (M)', () => doMute(), icon('sound'));
  function muted(v) {
    isMuted = !!v;
    muteBtn.firstChild.replaceWith(icon(isMuted ? 'muted' : 'sound'));
    muteBtn.title = isMuted ? 'Sound on (M)' : 'Sound off (M)';
    muteBtn.setAttribute('aria-label', muteBtn.title);
  }
  function doMute() {
    const r = call('mute');
    muted(typeof r === 'boolean' ? r : !isMuted);
  }
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => toast('Full screen is blocked here'));
  };
  const cvBtn = btn('tool', 'Computer vision view (V)', click('toggleCV'), icon('eye'));
  const pickBtn = btn('tool', 'Who is playing, aim and zoom (P)', click('pick'), icon('pick'));
  const camBtn = btn('tool', 'Camera, aim and zoom', () => (camMenu.classList.contains('on') ? closeCameras() : openCameras()), icon('cam'));
  camBtn.setAttribute('aria-expanded', 'false');
  const camMenu = h('div', 'cam-menu slab'), camList = h('div', 'cam-list');
  camMenu.append(camList, aimControls());
  root.append(h('div', 'powered', 'Powered by ', h('b', '', 'Roboflow')), camMenu, h('div', 'tools', btn('tool help', 'How to play', () => intro(), '?'), pauseBtn, pickBtn, muteBtn, btn('tool', 'Full screen (F)', fullscreen, icon('full')), cvBtn, camBtn));
  /** `list` is every camera found, `currentId` the one in use, `stream` its live picture. */
  function cameras(list = [], currentId, stream = null) {
    cams = list; camId = currentId;
    for (const s of camSelects) {
      s.replaceChildren(...(cams.length ? cams : [{ id: '', label: 'Looking for cameras' }]).map((c, i) => new Option(c.label || `Camera ${i + 1}`, c.id, false, c.id === camId)));
      if (cams.length && !cams.some(c => c.id === camId)) {
        s.prepend(Object.assign(new Option('Choose a camera', ''), { disabled: true, hidden: true }));
        s.selectedIndex = 0;
      }
      s.disabled = !cams.length;
    }
    if (preview.srcObject !== stream) preview.srcObject = stream;
    toggle(preview, 'gone', !stream);
    if (camMenu.classList.contains('on')) openCameras();
  }
  function openCameras() {
    camList.textContent = '';
    camList.append(h('b', '', cams.length ? 'Camera' : 'No camera found'));
    cams.forEach((c, i) => {
      const b = btn('cam', null, () => { camId = c.id; call('camera', c.id); }, c.label || `Camera ${i + 1}`);
      b.classList.toggle('picked', c.id === camId);
      b.setAttribute('aria-pressed', c.id === camId);
      camList.append(b);
    });
    camMenu.classList.add('on');
    camBtn.setAttribute('aria-expanded', 'true');
  }
  function closeCameras() { camMenu.classList.remove('on'); camBtn.setAttribute('aria-expanded', 'false'); }
  addEventListener('pointerdown', e => { if (!camMenu.contains(e.target) && !camBtn.contains(e.target)) closeCameras(); });

  // ----- keyboard -----
  function primary() {
    if (isPaused) return call('resume');
    switch (current) {
      case 'error': return errClick?.();
      case 'home': return cards[picked].click();
      case 'setup': return start();
      case 'maker': return mkState === 'pose' ? call('shoot') : undefined;
      case 'calibrate': case 'play': return call('skip');
      case 'results': return call('again');
    }
  }
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) {
      // Typing stays in the field; Enter or Escape just finishes it.
      if ((e.key === 'Enter' || e.key === 'Escape') && !e.isComposing) t.blur();
      return;
    }
    const k = e.key.toLowerCase();
    if (introOn) {
      if ((k === ' ' || k === 'enter') && t.closest?.('button')) return;
      if (k === 'tab') return;
      e.preventDefault(); if (e.repeat) return;
      if (k === 'escape') closeIntro();
      else if (k === ' ' || k === 'enter') introNext.click();
      else if (k === 'arrowright' && slide < SLIDES.length - 1) turnTo(slide + 1);
      else if (k === 'arrowleft') turnTo(slide - 1);
      else if (k === 'f') fullscreen();
      return;
    }
    if (picking) {
      if ((k === ' ' || k === 'enter') && t.closest?.('button, a')) return;
      e.preventDefault();
      if (aimKey(k)) return;
      if (e.repeat) return;
      if (/^[1-9]$/.test(k)) return call('pickNumber', k - 1);
      if (k === 'p' || k === 'escape' || k === 'enter') return call('pick');
      if (k === 'f') return fullscreen();
      if (k === 'z') return zoneBtn.click();
      if (k === 'c') return aimBtn.click();
      return;
    }
    if (k === ' ' || k === 'enter') {
      if (t.closest?.('button, a')) return;          // a tabbed-to control handles itself
      e.preventDefault();
      if (e.repeat) return;
      if (zoomAt >= 0) return closeZoom();
      return primary();
    }
    if (zoomAt < 0 && !['home', 'results'].includes(current) && aimKey(k)) return e.preventDefault();
    if (e.repeat) return;
    if (k === '[' || k === ']') return call('widthStep', k === '[' ? -1 : 1);
    if (zoomAt >= 0) {
      if (k === 'escape') return closeZoom();
      if (k === 'arrowleft') return openZoom(zoomAt - 1);
      if (k === 'arrowright') return openZoom(zoomAt + 1);
    }
    if (k === 'escape' && camMenu.classList.contains('on')) return closeCameras();
    if (k === 'p') return call('pick');
    if (k === 'escape') {
      if (isPaused) return call('resume');
      if (IN_PLAY.includes(current)) return call('pause');
      if (k === 'escape' && current === 'setup') return call('home');
      return;
    }
    if (k === 'm') return doMute();
    if (k === 'v') return call('toggleCV');
    if (k === 'f') return fullscreen();
    if (current === 'home' && (k === 'arrowleft' || k === 'arrowright')) pick(picked + (k === 'arrowleft' ? -1 : 1));
  });

  // Text sizes follow the window, so measure again after a resize.
  addEventListener('resize', () => {
    for (const r of rowsHud) fit(r.name);
    for (const el of [poseName, poseTip, calTitle, calSub, mkTitle, mkSub, ...podium.querySelectorAll('.pod-name')]) fit(el);
    if (current === 'results') arrows();
  });

  return {
    boot, error, home, intro, setup, calibrate, turn, clearCenter, count, hud, result, popup, maker, results,
    volume: v => { volume.value = v; }, paused: setPaused, picker: pickerScreen, pickerFrame, zone: setZone, aim, zoomed: v => { if (v != null) for (const a of aimSets) a.bar.value = v; }, toast, cv, cameras, muted,
  };
}
