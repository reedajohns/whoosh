// WHOOSH! sound: music, effects, wall rumble and announcer. The songs are recordings in /audio, made for this game;
// everything else is synthesised here, including simpler songs that step in if a recording cannot be loaded.
// Every synth function takes an engine, so it works on a live or an offline context.

import { makeWorlds } from './audio-worlds.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, +v || 0));
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (s) => {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(s);
  return 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};
const hz = (s) => midiHz(midi(s));

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------------- engine */

// Level where the final safety clipper starts to bend, and the highest it can reach.
const KNEE = 0.7, CEIL = 0.92;
const SONG_LEVEL = 1;   // recordings against effects and voice

function clipCurve() {
  const n = 2049, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    const y = a <= KNEE ? a : KNEE + (CEIL - KNEE) * Math.tanh((a - KNEE) / (CEIL - KNEE));
    c[i] = Math.sign(x) * y;
  }
  return c;
}

function createEngine(ctx, destination = ctx.destination) {
  const G = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const F = (type, f, q = 0.7, gain = 0) => {
    const b = ctx.createBiquadFilter();
    b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain;
    return b;
  };

  // master: mix -> soften the top -> compressor -> soft clip -> mute
  const mix = G(0.72);
  const shelf = F('highshelf', 6000, 0.7, -5);
  const roof = F('lowpass', 13000, 0.5);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 8;
  comp.attack.value = 0.003; comp.release.value = 0.22;
  const trim = G(1);
  const clip = ctx.createWaveShaper();
  clip.curve = clipCurve();
  const out = G(1);
  mix.connect(shelf); shelf.connect(roof); roof.connect(comp); comp.connect(trim);
  trim.connect(clip); clip.connect(out); out.connect(destination);

  const musicVol = G(0.8), duck = G(1), sfxVol = G(0.9);
  duck.connect(musicVol); musicVol.connect(mix); sfxVol.connect(mix);
  // Recordings are already mixed, so they skip the tone shaping and only pass the safety clipper.
  const songDuck = G(1), songVol = G(0.8), songTrim = G(SONG_LEVEL);
  songDuck.connect(songVol); songVol.connect(songTrim); songTrim.connect(trim);

  const rand = seeded(1234);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = rand() * 2 - 1;

  // small bright room, one for music and one for effects so volume sliders cover the tail
  const len = Math.floor(ctx.sampleRate * 1.3);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      lp += 0.45 * (rand() * 2 - 1 - lp);
      d[i] = lp * Math.pow(1 - i / len, 3);
    }
  }
  const room = (dest) => {
    const send = G(1), conv = ctx.createConvolver(), back = G(0.5);
    conv.buffer = ir;
    send.connect(conv); conv.connect(back); back.connect(dest);
    return send;
  };

  return { ctx, G, F, mix, out, musicVol, duck, songVol, songDuck, sfxVol, noise, musicRoom: room(duck), sfxRoom: room(sfxVol) };
}

/* ------------------------------------------------------------ primitives */

// A destination is { dry, wet } so each voice can send some of itself to the room.
function voiceOut(E, out, gainNode, pan, wet) {
  let node = gainNode;
  if (pan && E.ctx.createStereoPanner) {
    const p = E.ctx.createStereoPanner();
    p.pan.value = pan; node.connect(p); node = p;
  }
  node.connect(out.dry);
  if (wet && out.wet) { const w = E.G(wet); node.connect(w); w.connect(out.wet); }
}

// attack, optional hold, then an exponential fall to silence; returns the end time
function envelope(param, t, peak, a, hold, d) {
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(peak, t + a);
  if (hold > 0) param.setValueAtTime(peak, t + a + hold);
  param.exponentialRampToValueAtTime(0.0002, t + a + hold + d);
  param.linearRampToValueAtTime(0, t + a + hold + d + 0.01);
  return t + a + hold + d + 0.02;
}

function tone(E, out, t, f, o = {}) {
  const { type = 'sine', gain = 0.2, a = 0.005, hold = 0, d = 0.2, to, glide = 0.1, lp, lpTo, q, pan = 0, wet = 0,
    detune = 0, vib, vibRate = 6 } = o;
  const osc = E.ctx.createOscillator(), g = E.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + glide);
  if (detune) osc.detune.value = detune;
  const end = envelope(g.gain, t, gain, a, hold, d);
  if (vib) {
    const lfo = E.ctx.createOscillator(), depth = E.G(vib);
    lfo.frequency.value = vibRate; lfo.connect(depth); depth.connect(osc.detune);
    lfo.start(t); lfo.stop(end);
  }
  if (lp) {
    const fl = E.F('lowpass', lp, q ?? 0.7);
    if (lpTo) { fl.frequency.setValueAtTime(lp, t); fl.frequency.exponentialRampToValueAtTime(lpTo, t + a + hold + d); }
    osc.connect(fl); fl.connect(g);
  } else osc.connect(g);
  voiceOut(E, out, g, pan, wet);
  osc.start(t); osc.stop(end);
  return osc;
}

function noise(E, out, t, o = {}) {
  const { type = 'bandpass', f = 1000, to, q = 1, gain = 0.2, a = 0.002, hold = 0, d = 0.1, pan = 0, wet = 0, at = 0 } = o;
  const src = E.ctx.createBufferSource(), g = E.ctx.createGain(), fl = E.F(type, f, q);
  src.buffer = E.noise; src.loop = true;
  if (to) { fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(to, t + a + hold + d); }
  const end = envelope(g.gain, t, gain, a, hold, d);
  src.connect(fl); fl.connect(g);
  voiceOut(E, out, g, pan, wet);
  src.start(t, (at * 0.7317) % 1.9); src.stop(end);
}

/* ----------------------------------------------------------- instruments */

// (E, out, t, midi, seconds, loudness)
const INST = {
  marimba(E, o, t, m, len, v) {
    const f = midiHz(m);
    tone(E, o, t, f, { gain: 0.26 * v, a: 0.004, d: 0.25 + len * 0.6, wet: 0.18 });
    tone(E, o, t, f * 3.93, { gain: 0.06 * v, a: 0.002, d: 0.05, wet: 0.1 });
    tone(E, o, t, f * 2, { type: 'triangle', gain: 0.05 * v, a: 0.004, d: 0.14 });
  },
  synth(E, o, t, m, len, v) {
    const f = midiHz(m);
    for (const det of [-7, 7]) {
      tone(E, o, t, f, { type: 'square', gain: 0.055 * v, a: 0.012, hold: len * 0.55, d: 0.14, detune: det,
        lp: 2600, lpTo: 1100, pan: det / 30, wet: 0.14 });
    }
    tone(E, o, t, f, { type: 'triangle', gain: 0.11 * v, a: 0.008, hold: len * 0.5, d: 0.16 });
  },
  steel(E, o, t, m, len, v) {
    const f = midiHz(m), d = 0.28 + len * 0.7;
    tone(E, o, t, f * 1.012, { gain: 0.22 * v, a: 0.006, d, to: f, glide: 0.05, wet: 0.2 });
    tone(E, o, t, f * 2.004, { gain: 0.11 * v, a: 0.004, d: d * 0.6, wet: 0.2 });
    tone(E, o, t, f * 3.01, { gain: 0.035 * v, a: 0.003, d: d * 0.3 });
  },
  bell(E, o, t, m, len, v) {
    const f = midiHz(m), d = 0.6 + len;
    tone(E, o, t, f, { gain: 0.19 * v, a: 0.004, d, wet: 0.35 });
    tone(E, o, t, f * 2.0, { gain: 0.07 * v, a: 0.003, d: d * 0.6, wet: 0.3 });
    tone(E, o, t, f * 2.76, { gain: 0.045 * v, a: 0.002, d: d * 0.3, wet: 0.3 });
    if (m < 88) tone(E, o, t, f * 5.4, { gain: 0.014 * v, a: 0.002, d: 0.09 });
  },
  toy(E, o, t, m, len, v) { // music box / toy piano
    const f = midiHz(m);
    tone(E, o, t, f, { type: 'triangle', gain: 0.22 * v, a: 0.003, d: 0.3 + len * 0.5, wet: 0.2 });
    tone(E, o, t, f * 3, { gain: 0.05 * v, a: 0.002, d: 0.12, wet: 0.2 });
    tone(E, o, t, f * 1.003, { gain: 0.08 * v, a: 0.003, d: 0.4, pan: 0.3, wet: 0.2 });
  },
  cosmic(E, o, t, m, len, v) {
    const f = midiHz(m);
    const beat = 0.19;
    for (const [k, g, pan] of [[0, 1, 0], [1, 0.32, -0.6], [2, 0.14, 0.6]]) { // echoes
      tone(E, o, t + k * beat, f, { gain: 0.19 * v * g, a: 0.03, hold: len * 0.6, d: 0.22, vib: 14, pan, wet: 0.25 });
      if (!k) tone(E, o, t, f, { type: 'sawtooth', gain: 0.05 * v, a: 0.03, hold: len * 0.5, d: 0.2, lp: 1800, vib: 14 });
    }
  },
  comp(E, o, t, m, len, v) { // chord stab
    tone(E, o, t, midiHz(m), { type: 'triangle', gain: 0.075 * v, a: 0.008, hold: len * 0.4, d: 0.12, wet: 0.15 });
    tone(E, o, t, midiHz(m), { type: 'sawtooth', gain: 0.018 * v, a: 0.01, hold: len * 0.3, d: 0.1, lp: 1500 });
  },
  brass(E, o, t, m, len, v) {
    const f = midiHz(m);
    for (const det of [-8, 8]) {
      tone(E, o, t, f, { type: 'sawtooth', gain: 0.055 * v, a: 0.035, hold: len * 0.7, d: 0.16, detune: det,
        lp: 1100, lpTo: 2200, pan: det / 25, wet: 0.2 });
    }
  },
  pad(E, o, t, m, len, v) {
    tone(E, o, t, midiHz(m), { type: 'triangle', gain: 0.035 * v, a: 0.18, hold: Math.max(0, len - 0.3), d: 0.4, wet: 0.3 });
  },
  bass(E, o, t, m, len, v) {
    const f = midiHz(m);
    tone(E, o, t, f, { type: 'triangle', gain: 0.18 * v, a: 0.008, hold: len * 0.6, d: 0.09, lp: 1000 });
    tone(E, o, t, f * 2, { type: 'square', gain: 0.04 * v, a: 0.008, hold: len * 0.3, d: 0.08, lp: 1100 });
  },
};

const DRUM = {
  kick(E, o, t, v) { tone(E, o, t, 150, { to: 48, glide: 0.11, gain: 0.32 * v, a: 0.003, d: 0.17 }); },
  snare(E, o, t, v) {
    noise(E, o, t, { f: 2100, q: 0.6, gain: 0.17 * v, d: 0.13, wet: 0.2, at: t });
    tone(E, o, t, 210, { type: 'triangle', to: 160, gain: 0.12 * v, d: 0.08 });
  },
  clap(E, o, t, v) {
    for (let i = 0; i < 3; i++) noise(E, o, t + i * 0.011, { f: 1500, q: 1.1, gain: 0.16 * v, d: i < 2 ? 0.012 : 0.11, wet: 0.25, at: t + i });
  },
  hat(E, o, t, v) { noise(E, o, t, { type: 'highpass', f: 7500, gain: 0.055 * v, d: 0.035, pan: 0.25, at: t }); },
  shaker(E, o, t, v) { noise(E, o, t, { f: 5200, q: 1.2, gain: 0.07 * v, a: 0.015, d: 0.05, pan: -0.3, at: t }); },
  sleigh(E, o, t, v) {
    for (const [f, p] of [[2637, -0.4], [3322, 0.4], [3951, 0]]) tone(E, o, t, f, { gain: 0.011 * v, a: 0.004, d: 0.09, pan: p, wet: 0.2 });
    noise(E, o, t, { f: 6500, q: 3, gain: 0.04 * v, a: 0.008, d: 0.07, at: t });
  },
  tom(E, o, t, v, f = 150) { tone(E, o, t, f, { to: f * 0.62, glide: 0.14, gain: 0.24 * v, d: 0.18, wet: 0.15 }); },
  conga(E, o, t, v, f = 260) {
    tone(E, o, t, f * 1.25, { to: f, glide: 0.03, gain: 0.14 * v, a: 0.002, d: 0.11, pan: f > 240 ? 0.35 : -0.35, wet: 0.12 });
  },
  cymbal(E, o, t, v) { noise(E, o, t, { type: 'highpass', f: 4500, gain: 0.09 * v, a: 0.006, d: 1.1, wet: 0.3, at: t }); },
};

/* ----------------------------------------------------------------- songs */

const CHORD = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10] };

function chord(sym) {
  const m = /^([A-G])(#|b)?(m7|m|7)?$/.exec(sym);
  const root = NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const iv = CHORD[m[3] || ''];
  const tones = iv.map((i) => root + i);
  return {
    root: 40 + ((root + 8) % 12), // bass note between E2 and D#3
    iv,
    voicing: tones.map((n) => 55 + ((n - 55 + 120) % 12)).sort((a, b) => a - b), // around G3..F#4
  };
}

// One token per sixteenth: a note, "." for rest, "-" to hold.
function parseBar(str) {
  const tok = str.trim().split(/\s+/);
  if (tok.length !== 16) throw new Error('bar needs 16 steps: ' + str);
  const notes = new Array(16).fill(null);
  let last = null;
  tok.forEach((s, i) => {
    if (s === '-') { if (last) last.len++; } else if (s === '.') last = null;
    else notes[i] = last = { m: midi(s), len: 1 };
  });
  return notes;
}

function song(def) {
  return { ...def, bars: def.chords.split(/\s+/).map((c, i) => ({ chord: chord(c), melody: parseBar(def.melody[i]) })) };
}

const SONGS = {
  // bouncy swung game-show opener, C major
  menu: song({
    bpm: 112, swing: 0.3, lead: 'marimba', level: 0.85,
    chords: 'C Am F G7 C Am Dm7 G7 F G Em7 Am F D7 G G7',
    melody: [
      'G4 . C5 . E5 - . D5 . . E5 - G5 - . .',
      'A5 - . G5 . . E5 - C5 - - - . . . .',
      'A4 . C5 . F5 - . E5 . . F5 - A5 - . .',
      'G5 - F5 - D5 - . B4 - - D5 - . . . .',
      'G4 . C5 . E5 - . D5 . . E5 - G5 - . .',
      'A5 - . B5 . . C6 - - - A5 - E5 - . .',
      'F5 . . E5 . . D5 . F5 - A5 - . . G5 -',
      '- - . . G4 . A4 . B4 . D5 . G5 - . .',
      'C6 - - A5 - - F5 - . . A5 - C6 - . .',
      'B5 - - G5 - - D5 - - - . . . . . .',
      'B5 - - G5 - - E5 - . . G5 - B5 - . .',
      'C6 - - - A5 - - - E5 - . . . . . .',
      'A5 . A5 . G5 . F5 - . . A5 - . . . .',
      'F#5 . F#5 . E5 . D5 - . . F#5 - A5 - . .',
      'G5 - . . D5 - . . G5 - A5 - B5 - . .',
      'D6 - - - B5 - G5 - F5 - D5 - . . . .',
    ],
    step(x) {
      const { s, bar, c, next } = x;
      if (s === 0) x.note('bass', c.root, 3, 0.9);
      if (s === 6) x.note('bass', c.root + 12, 1.5, 0.55);
      if (s === 8) x.note('bass', c.root + 7, 3, 0.85);
      if (s === 12) x.note('bass', c.root, 2, 0.7);
      if (s === 14) x.note('bass', next.root - 1, 1.5, 0.6);
      if (s === 4 || s === 12) { x.chord('comp', 2, 0.8); x.drum('clap', 0.55); }
      if (s === 10) x.chord('comp', 1, 0.45);
      if (s === 0 || s === 8) x.drum('kick', 0.7);
      if (s % 2 === 0) x.drum('shaker', s % 4 === 2 ? 0.85 : 0.45);
      if (bar % 8 === 7 && s >= 12) x.drum('tom', 0.5, 220 - (s - 12) * 30);
    },
  }),

  // driving wall music, D major; layers build with intensity
  play: song({
    bpm: 124, swing: 0, lead: 'synth', level: 0.9,
    chords: 'D A Bm G D A G A Bm F#m G D Em G A A',
    melody: [
      'F#5 . A5 . . A5 . . B5 . A5 . F#5 - . .',
      'E5 . A5 . . A5 . . C#6 - . . A5 - . .',
      'D6 . C#6 . . B5 . . F#5 - . . B5 . C#6 .',
      'D6 - - . B5 - . . G5 . A5 . B5 . . .',
      'F#5 . A5 . . A5 . . B5 . A5 . F#5 - . .',
      'E5 . A5 . . A5 . . C#6 - . . E6 - . .',
      'D6 . . B5 . . G5 . D6 . . B5 . . G5 .',
      'C#6 - - - A5 - - - E5 . . . . . . .',
      'B4 . D5 . F#5 - - - E5 . D5 . . . . .',
      'C#5 . F#5 . A5 - - - G#5 . F#5 . . . . .',
      'D5 . G5 . B5 - - - A5 . G5 . . . . .',
      'A5 - - - F#5 - D5 - . . . . . . . .',
      'E5 . G5 . B5 . . E5 . G5 . B5 . . . .',
      'G5 . B5 . D6 . . G5 . B5 . D6 . . . .',
      'E6 - . . C#6 - . . A5 - . . E5 - . .',
      'A5 . A5 . A5 . . . C#6 . . . E6 . . .',
    ],
    step(x) {
      const { s, bar, c, k } = x;
      if (s % 2 === 0) x.note('bass', c.root + (s % 4 === 2 ? 12 : 0), 1.3, s % 4 === 2 ? 0.55 : 0.8);
      if (s === 3 || s === 6 || s === 11 || s === 14) x.chord('comp', 1, 0.6);
      if (s === 0 || s === 8 || (k > 0.6 && s % 4 === 0)) x.drum('kick', 0.85);
      if (k > 0.2) {
        if (s === 4 || s === 12) x.drum('snare', 0.75);
        if (s % 4 === 2) x.drum('hat', 1);
      } else if (s === 4 || s === 12) x.drum('clap', 0.45);
      if (k > 0.45) {
        const arp = [...c.voicing, c.voicing[0] + 12];
        x.note('marimba', arp[s % arp.length] + 12, 1, 0.34);
      }
      if (k > 0.75) {
        if (s % 4 !== 2) x.drum('hat', s % 2 ? 0.55 : 0.75);
        if (s === 0) x.chord('pad', 16, 1);
        if (bar % 2 === 1 && s >= 13) x.drum('snare', 0.25 + (s - 13) * 0.15);
      }
      if (bar % 8 === 7 && s >= 10 && s % 2 === 0) x.drum('tom', 0.6, 240 - (s - 10) * 22);
    },
  }),

  // calypso victory party, F major
  results: song({
    bpm: 100, swing: 0.1, lead: 'steel', level: 0.85,
    chords: 'F Bb C F F Bb C7 F Dm Am Bb F Gm7 C7 F C7',
    melody: [
      'C5 . . F5 . . A5 . C6 - . A5 . . F5 .',
      'D6 - . A#5 . . F5 . D5 . F5 . A#5 - . .',
      'C6 . . G5 . . E5 . G5 . C6 . A#5 - G5 -',
      'A5 - - . F5 - . . C5 - - - . . . .',
      'C5 . . F5 . . A5 . C6 - . A5 . . F5 .',
      'D6 - . A#5 . . F5 . D6 . C6 . A#5 - . .',
      'G5 . . A#5 . . C6 . E5 . G5 . A#5 . G5 .',
      'F5 - - - - - . . A4 . C5 . F5 . . .',
      'A5 . . A5 . . F5 . D5 - - . F5 - A5 -',
      'C6 - . . A5 - . . E5 - - - . . . .',
      'D6 . . D6 . . A#5 . F5 - - . A#5 - D6 -',
      'C6 - - - A5 - - - F5 - . . . . . .',
      'A#5 . G5 . . D5 . . G5 . A#5 . . D6 . .',
      'C6 . G5 . . E5 . . G5 . A#5 . . C6 . .',
      'A5 - . F5 . . C6 - . A5 . . F5 . . .',
      'G5 . . E5 . . C5 . E5 . G5 . A#5 - . .',
    ],
    step(x) {
      const { s, bar, c } = x;
      if (s === 0) x.note('bass', c.root, 2.5, 0.95);
      if (s === 3) x.note('bass', c.root, 2, 0.55);
      if (s === 6) x.note('bass', c.root + c.iv[1], 1.5, 0.65);
      if (s === 8) x.note('bass', c.root + 7, 2.5, 0.85);
      if (s === 11) x.note('bass', c.root + 7, 2, 0.5);
      if (s === 14) x.note('bass', c.root + 12, 1.5, 0.55);
      if (s === 0 && bar % 4 === 0) x.chord('brass', 6, 0.9);
      if (s === 6 || s === 14) x.chord('brass', 1.2, 0.55);
      if (s === 2 || s === 10) x.chord('comp', 1, 0.6);
      if (s === 0 || s === 8) x.drum('kick', 0.75);
      if (s === 4 || s === 12) x.drum('clap', 0.6);
      if (s === 3 || s === 11) x.drum('conga', 0.9, 300);
      if (s === 6 || s === 7 || s === 14) x.drum('conga', 0.75, 210);
      x.drum('shaker', s % 4 === 2 ? 0.8 : 0.28);
      if (s === 0 && bar % 8 === 0) x.drum('cymbal', 0.55);
    },
  }),
};

// Some worlds bring their own songs and instruments; the rest flavour the songs above.
const worlds = makeWorlds({ tone, noise, envelope, voiceOut, parseBar, midiHz, DRUM });
Object.assign(INST, worlds.inst);
Object.assign(DRUM, worlds.drum);
const WORLDS = worlds.songs;
const songFor = (name, theme) => WORLDS[theme]?.[name] || SONGS[name];

// theme flavour: which instrument carries the tune
const THEME_LEAD = { winter: 'bell', candy: 'toy', space: 'cosmic' };
const THEME_GAIN = { winter: 0.95, candy: 1, space: 0.75 };

function createPlayer(E, name, startTime, theme = 'neon', fadeIn = 0.08) {
  const s = songFor(name, theme);
  const bus = E.G(0), wet = E.G(0);
  bus.connect(E.duck); wet.connect(E.musicRoom);
  const out = { dry: bus, wet };
  for (const g of [bus, wet]) {
    g.gain.setValueAtTime(0, startTime);
    g.gain.linearRampToValueAtTime(s.level, startTime + fadeIn);
  }
  const close = () => { bus.disconnect(); wet.disconnect(); P.onclose?.(); };
  const P = {
    name, song: s, startTime, step: 0, time: startTime, intensity: 0, target: 0, theme, onclose: null,
    get loopSteps() { return s.bars.length * 16; },
    stepSeconds() { return 60 / (s.bpm * (name === 'play' ? 1 + (s.push ?? 0.13) * P.intensity : 1)) / 4; },
    // queue every step that starts before `until`
    schedule(until) {
      while (P.time < until) {
        P.intensity += (P.target - P.intensity) * 0.2;
        const dur = P.stepSeconds();
        play(P.step % P.loopSteps, P.time, dur);
        P.time += dur;
        P.step++;
      }
    },
    stop(t, fade = 0.35) {
      // fade from wherever the fade-in has reached
      const level = s.level * clamp((t - startTime) / fadeIn);
      for (const g of [bus, wet]) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(level, t);
        g.gain.linearRampToValueAtTime(0, t + fade);
      }
      if (!P.step) close(); // nothing was ever queued
      else if (typeof setTimeout === 'function') setTimeout(close, (fade + 0.4) * 1000);
    },
  };

  function play(i, t0, dur) {
    const step = i % 16, bar = (i / 16) | 0, B = s.bars[bar];
    const t = t0 + (step % 4 === 2 ? s.swing * dur : 0);
    const next = s.bars[(bar + 1) % s.bars.length].chord;
    const lead = THEME_LEAD[P.theme] || s.lead;
    const x = {
      s: step, bar, c: B.chord, next, k: P.intensity,
      note: (inst, m, len, v) => INST[inst](E, out, t, m, len * dur, v),
      chord: (inst, len, v) => B.chord.voicing.forEach((m) => INST[inst](E, out, t, m, len * dur, v)),
      drum: (d, v, f) => DRUM[d](E, out, t, v, f),
      E, o: out, t, dur,
    };
    s.step(x);
    const n = B.melody[step];
    if (n) INST[lead](E, out, t, n.m, n.len * dur, (step % 4 === 0 ? 1.2 : 1.02) * (THEME_GAIN[P.theme] || s.leadGain || 1));
    if (P.theme === 'winter' && step % 2 === 0) DRUM.sleigh(E, out, t, step % 4 === 2 ? 0.9 : 0.45);
    if (P.theme === 'space' && step === 0) B.chord.voicing.forEach((m) => INST.pad(E, out, t, m + 12, 16 * dur, 0.6));
    if (P.theme === 'candy' && (step === 2 || step === 10)) INST.toy(E, out, t, B.chord.voicing[1] + 24, dur, 0.28);
  }
  return P;
}

/* ------------------------------------------------------------ recordings */

const LEAD_IN = 0.25;                                      // each file repeats this much of the loop at both ends
const LAYERS = { main: () => 1, base: () => 1, mid: (k) => 0.55 + 0.45 * clamp(k / 0.4), high: (k) => 0.25 + 0.75 * clamp((k - 0.15) / 0.5) };
let catalogue = null;                                      // { 'neon-play': { seconds, stems }, ... }
const loaded = new Map();                                  // the songs used last, decoded

const findCatalogue = () => (catalogue ??= fetch('/audio/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
async function loadSong(ctx, id) {
  const info = (await findCatalogue())[id];
  if (!info) throw new Error('no recording of ' + id);
  let song = loaded.get(id);
  if (!song) {
    song = Promise.all(info.stems.map(async (stem) => {
      const res = await fetch(`/audio/${id}.${stem}.m4a`);
      if (!res.ok) throw new Error(`${id}.${stem}: ${res.status}`);
      return [stem, await ctx.decodeAudioData(await res.arrayBuffer())];
    })).then((stems) => ({ ...info, stems }));
    song.catch(() => loaded.delete(id));
  }
  loaded.delete(id); loaded.set(id, song);
  for (const old of loaded.keys()) if (loaded.size > 3) loaded.delete(old);
  return song;
}

/** Plays a recording in a loop. Its layers come up with the intensity. Has the same controls as createPlayer. */
function createRecording(E, name, theme, song, startTime, fadeIn = 0.08) {
  const bus = E.G(0), layers = [];
  bus.connect(E.songDuck);
  bus.gain.setValueAtTime(0, startTime);
  bus.gain.linearRampToValueAtTime(1, startTime + fadeIn);
  const P = {
    name, song: `${theme}-${name}`, startTime, step: 0, time: Infinity, intensity: 0, target: 0, theme, onclose: null, heard: -1,
    schedule() {
      P.step = Math.max(0, E.ctx.currentTime - startTime);
      if (Math.abs(P.target - P.heard) < 0.01) return;
      P.heard = P.intensity = P.target;
      for (const { stem, gain } of layers) gain.gain.setTargetAtTime(LAYERS[stem](P.target), E.ctx.currentTime, 0.18);
    },
    stop(t, fade = 0.35) {
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(clamp((t - startTime) / fadeIn), t);
      bus.gain.linearRampToValueAtTime(0, t + fade);
      for (const { src } of layers) src.stop(Math.max(t, startTime) + fade + 0.05);
      layers[0].src.onended = () => { bus.disconnect(); P.onclose?.(); };
    },
  };
  for (const [stem, buffer] of song.stems) {
    const src = E.ctx.createBufferSource(), gain = E.G(LAYERS[stem](0));
    Object.assign(src, { buffer, loop: true, loopStart: LEAD_IN, loopEnd: LEAD_IN + song.seconds });
    src.connect(gain); gain.connect(bus); src.start(startTime, LEAD_IN);
    layers.push({ stem, src, gain });
  }
  return P;
}

/* --------------------------------------------------------------- effects */

// a tiny crowd voice: buzz through two vowel bands
function voiceBlob(E, out, t, f, o) {
  const { to, len = 0.5, f1 = 700, f2 = 1200, gain = 0.1, pan = 0, a = 0.06, glide = len } = o;
  const osc = E.ctx.createOscillator(), g = E.ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + glide);
  const lfo = E.ctx.createOscillator(), depth = E.G(28);
  lfo.frequency.value = 5 + (f % 3); lfo.connect(depth); depth.connect(osc.detune);
  const end = envelope(g.gain, t, gain, a, len * 0.45, len * 0.55);
  for (const [fc, q, lv] of [[f1, 4, 1], [f2, 6, 0.6]]) {
    const b = E.F('bandpass', fc, q), l = E.G(lv);
    osc.connect(b); b.connect(l); l.connect(g);
  }
  voiceOut(E, out, g, pan, 0.3);
  osc.start(t); lfo.start(t); osc.stop(end); lfo.stop(end);
}

const SFX = {
  click(E, o, t) {
    tone(E, o, t, 620, { to: 930, glide: 0.05, gain: 0.28, d: 0.09 });
    noise(E, o, t, { f: 3000, q: 1, gain: 0.06, d: 0.018 });
  },
  hover(E, o, t) { tone(E, o, t, 880, { to: 1040, glide: 0.04, gain: 0.09, d: 0.06 }); },
  join(E, o, t) {
    ['C5', 'E5', 'G5', 'C6'].forEach((n, i) => INST.marimba(E, o, t + i * 0.07, midi(n), 0.2, 1.2));
  },
  count(E, o, t, { n } = {}) { // pass n = 3, 2, 1 for a rising count
    const f = hz(n === 1 ? 'E5' : n === 2 ? 'D5' : 'C5');
    tone(E, o, t, f, { type: 'triangle', gain: 0.4, a: 0.006, hold: 0.09, d: 0.22, wet: 0.2 });
    tone(E, o, t, f * 2, { gain: 0.08, d: 0.15 });
    DRUM.tom(E, o, t, 0.8, 130);
  },
  go(E, o, t) {
    for (const n of ['C5', 'E5', 'G5', 'C6']) {
      tone(E, o, t, hz(n), { type: 'triangle', gain: 0.17, a: 0.01, hold: 0.28, d: 0.35, wet: 0.3 });
      tone(E, o, t, hz(n), { type: 'sawtooth', gain: 0.03, a: 0.02, hold: 0.25, d: 0.3, lp: 2000, detune: 9 });
    }
    DRUM.kick(E, o, t, 0.9); DRUM.cymbal(E, o, t, 0.9);
  },
  tick(E, o, t) {
    tone(E, o, t, 1250, { to: 900, glide: 0.03, gain: 0.16, a: 0.002, d: 0.045 });
  },
  lock(E, o, t) {
    tone(E, o, t, 330, { type: 'triangle', gain: 0.3, a: 0.003, d: 0.07 });
    tone(E, o, t + 0.07, 660, { type: 'triangle', gain: 0.32, a: 0.003, d: 0.2, wet: 0.2 });
    noise(E, o, t + 0.07, { f: 2500, q: 2, gain: 0.08, d: 0.03 });
  },
  gem(E, o, t, { n = 0 } = {}) {
    const up = [0, 2, 4, 7, 9][clamp(n, 0, 4) | 0];
    INST.bell(E, o, t, 79 + up, 0.05, 0.9);
    INST.bell(E, o, t + 0.07, 84 + up, 0.05, 0.9);
  },
  combo(E, o, t, { n = 2 } = {}) {
    const step = clamp(n - 2, 0, 8) | 0;
    const base = 67 + [0, 2, 4, 5, 7, 9, 11, 12, 14][step];
    [0, 4, 7, 12].forEach((iv, i) => INST.toy(E, o, t + i * 0.055, base + iv, 0.12, 1.2));
    noise(E, o, t, { type: 'highpass', f: 3000, to: 7000, gain: 0.04, a: 0.15, d: 0.15, wet: 0.3 });
  },
  whoosh(E, o, t) {
    noise(E, o, t, { f: 250, to: 2600, q: 0.9, gain: 0.45, a: 0.28, d: 0.06, pan: -0.45 });
    noise(E, o, t + 0.26, { f: 2600, to: 220, q: 0.9, gain: 0.48, a: 0.04, d: 0.5, pan: 0.45, wet: 0.25, at: 0.5 });
    tone(E, o, t + 0.05, 190, { to: 620, glide: 0.3, gain: 0.1, a: 0.2, d: 0.3 });
  },
  pass(E, o, t) {
    ['G4', 'C5', 'E5', 'G5'].forEach((n, i) => {
      INST.steel(E, o, t + i * 0.085, midi(n), i === 3 ? 0.5 : 0.1, 1.25);
    });
    DRUM.clap(E, o, t + 0.255, 0.8);
  },
  perfect(E, o, t) {
    ['C5', 'E5', 'G5', 'C6', 'E6', 'G6'].forEach((n, i) => INST.bell(E, o, t + i * 0.065, midi(n), 0.1, 0.8));
    for (const n of ['C4', 'G4', 'E5']) INST.brass(E, o, t + 0.4, midi(n), 0.7, 1.5);
    DRUM.cymbal(E, o, t + 0.4, 1); DRUM.kick(E, o, t + 0.4, 0.8);
    const r = seeded(5);
    for (let i = 0; i < 14; i++) {
      tone(E, o, t + 0.45 + i * 0.05, 1600 + r() * 1600, { gain: 0.035, d: 0.09, pan: r() * 1.6 - 0.8, wet: 0.4 });
    }
  },
  smash(E, o, t) { // foam wall: a soft thump, crumbling, and bouncing lumps
    tone(E, o, t, 120, { to: 38, glide: 0.25, gain: 0.55, a: 0.006, d: 0.35 });
    noise(E, o, t, { type: 'lowpass', f: 3200, to: 180, q: 0.6, gain: 0.55, a: 0.008, d: 0.55, wet: 0.3 });
    const r = seeded(11);
    for (let i = 0; i < 16; i++) {
      const at = t + 0.05 + Math.pow(r(), 1.4) * 0.75;
      noise(E, o, at, { f: 250 + r() * 900, q: 2.5, gain: 0.3 * (1 - (at - t)), d: 0.05 + r() * 0.05, pan: r() * 1.6 - 0.8, at: r() });
    }
    [0.22, 0.42, 0.58, 0.7].forEach((d, i) => {
      tone(E, o, t + d, 300 - i * 30, { to: 150, glide: 0.08, gain: 0.2 - i * 0.035, d: 0.1, pan: i % 2 ? 0.5 : -0.5 });
    });
    SFX.boing(E, o, t + 0.55, { gain: 0.6 });
  },
  splat(E, o, t) {
    noise(E, o, t, { type: 'lowpass', f: 2400, to: 250, q: 3, gain: 0.45, a: 0.006, d: 0.22, wet: 0.15 });
    tone(E, o, t + 0.02, 420, { to: 90, glide: 0.18, gain: 0.3, d: 0.2 });
    [0.16, 0.23, 0.33].forEach((d, i) => tone(E, o, t + d, 260 + i * 90, { to: 520 + i * 90, glide: 0.05, gain: 0.13, d: 0.06 }));
  },
  boing(E, o, t, { gain = 1 } = {}) {
    const osc = tone(E, o, t, 180, { type: 'triangle', gain: 0.34 * gain, a: 0.008, d: 0.6, wet: 0.15 });
    const f = osc.frequency;
    f.setValueAtTime(180, t);
    f.exponentialRampToValueAtTime(420, t + 0.07);
    let amp = 130;
    for (let i = 1; i <= 10; i++, amp *= 0.78) f.linearRampToValueAtTime(330 + (i % 2 ? -amp : amp), t + 0.07 + i * 0.048);
  },
  cheer(E, o, t) { // a room full of small happy people
    const r = seeded(21);
    for (let i = 0; i < 12; i++) {
      const f = 270 + r() * 300;
      voiceBlob(E, o, t + r() * 0.22, f, { to: f * (1.15 + r() * 0.25), glide: 0.25, len: 0.8 + r() * 0.6,
        f1: 650 + r() * 250, f2: 1500 + r() * 700, gain: 0.13, pan: r() * 1.6 - 0.8 });
    }
    for (let i = 0; i < 46; i++) {
      const d = r() * 1.5;
      noise(E, o, t + d, { f: 1100 + r() * 1400, q: 1.5, gain: 0.09 * (1 - d / 2), d: 0.03, pan: r() * 1.8 - 0.9, wet: 0.2, at: r() });
    }
    noise(E, o, t, { f: 1300, q: 0.5, gain: 0.07, a: 0.25, hold: 0.5, d: 0.8, wet: 0.3 });
  },
  aww(E, o, t) { // gentle "oh!" with a hopeful chime after
    const r = seeded(31);
    for (let i = 0; i < 7; i++) {
      const f = 290 + r() * 170;
      voiceBlob(E, o, t + r() * 0.1, f, { to: f * 0.76, len: 0.8 + r() * 0.2, f1: 620 + r() * 80, f2: 960 + r() * 150,
        gain: 0.17, a: 0.09, pan: r() * 1.4 - 0.7 });
    }
    INST.marimba(E, o, t + 0.85, midi('G4'), 0.1, 0.8);
    INST.marimba(E, o, t + 0.98, midi('C5'), 0.3, 0.9);
  },
  fanfare(E, o, t) {
    const line = [['C5', 0, 0.12], ['C5', 0.15, 0.08], ['E5', 0.27, 0.22], ['D5', 0.54, 0.12], ['F5', 0.69, 0.12], ['A5', 0.84, 0.22], ['G5', 1.11, 0.75]];
    for (const [n, d, len] of line) {
      INST.brass(E, o, t + d, midi(n), len, 1.6);
      INST.brass(E, o, t + d, midi(n) - 12, len, 1);
    }
    for (const n of ['C4', 'E4', 'G4']) INST.brass(E, o, t + 1.11, midi(n), 0.75, 1);
    [0, 0.27, 0.54, 0.84].forEach((d) => DRUM.snare(E, o, t + d, 0.8));
    DRUM.kick(E, o, t + 1.11, 1); DRUM.cymbal(E, o, t + 1.11, 1.1);
    INST.bell(E, o, t + 1.11, midi('C6'), 0.6, 0.8);
  },
  shutter(E, o, t) {
    noise(E, o, t, { f: 3500, q: 1.5, gain: 0.3, d: 0.025 });
    noise(E, o, t + 0.09, { f: 2200, q: 1.5, gain: 0.34, d: 0.045, at: 0.3 });
    tone(E, o, t + 0.16, 1320, { gain: 0.1, d: 0.14, wet: 0.3 });
  },
  drumroll(E, o, t, { dur = 1.6 } = {}) {
    const len = clamp(dur, 0.4, 5), r = seeded(41);
    for (let d = 0; d < len; d += 0.045) {
      const k = d / len;
      noise(E, o, t + d, { f: 1900, q: 0.7, gain: (0.06 + 0.2 * k * k) * (0.8 + r() * 0.4), d: 0.06, wet: 0.15, at: r() });
      if (((d / 0.045) | 0) % 2 === 0) tone(E, o, t + d, 190, { type: 'triangle', gain: 0.03 + 0.08 * k, d: 0.05 });
    }
    DRUM.cymbal(E, o, t + len, 1.2); DRUM.kick(E, o, t + len, 1);
  },
};

const SFX_GAIN = { cheer: 1.3, aww: 1.15, whoosh: 1.5, pass: 1.2, click: 1.4, shutter: 1.6, lock: 1.2 };
const SFX_DUCK = { smash: 1, perfect: 1.2, fanfare: 2, cheer: 1.2, aww: 1.1, drumroll: 1.8 };

// play one effect on an engine at time t
function playSfx(E, name, t, opts) {
  if (!SFX[name]) return;
  const g = E.G(SFX_GAIN[name] || 1), w = E.G(SFX_GAIN[name] || 1);
  g.connect(E.sfxVol); w.connect(E.sfxRoom);
  SFX[name](E, { dry: g, wet: w }, t, opts || {});
}

/* ------------------------------------------------------------------ wall */

// continuous rumble and riser that follows the wall in
function createWall(E, t) {
  const { ctx } = E;
  const amp = E.G(0), trem = E.G(1);
  trem.connect(amp); amp.connect(E.sfxVol);

  const wind = ctx.createBufferSource(), windF = E.F('bandpass', 180, 1.4), windG = E.G(0.5);
  wind.buffer = E.noise; wind.loop = true;
  wind.connect(windF); windF.connect(windG); windG.connect(trem);

  const low = ctx.createOscillator(), lowF = E.F('lowpass', 220), lowG = E.G(0.22);
  low.type = 'sawtooth'; low.frequency.value = 46;
  low.connect(lowF); lowF.connect(lowG); lowG.connect(trem);

  const rise = ctx.createOscillator(), riseG = E.G(0);
  rise.type = 'triangle'; rise.frequency.value = 130;
  rise.connect(riseG); riseG.connect(trem);

  const lfo = ctx.createOscillator(), depth = E.G(0.25);
  lfo.frequency.value = 3; lfo.connect(depth); depth.connect(trem.gain);

  const all = [wind, low, rise, lfo];
  all.forEach((n) => n.start(t));
  return {
    set(p, at) {
      const k = clamp(p), s = (param, v) => param.setTargetAtTime(v, at, 0.08);
      s(amp.gain, 0.12 + 0.55 * k * k);
      s(windF.frequency, 180 * Math.pow(10, k));
      s(low.frequency, 46 + 34 * k);
      s(rise.frequency, 130 * Math.pow(2, k * 2));
      s(riseG.gain, 0.02 + 0.13 * k);
      s(lfo.frequency, 3 + 9 * k);
    },
    hush(at) { amp.gain.setTargetAtTime(0, at, 0.15); },
    stop(at) {
      amp.gain.setTargetAtTime(0, at, 0.05);
      all.forEach((n) => n.stop(at + 0.4));
    },
  };
}

/* ----------------------------------------------------------------- lines */

export const LINES = {
  welcome: ['Welcome to Whoosh!', 'It is Whoosh time!'],
  ready: ['Get ready!', 'Here comes a wall!', 'Ready? Watch the wall!', 'Wiggle your fingers. Here it comes!'],
  go: ['Go!', 'Make the shape!', 'Strike that pose!'],
  pass: ['You made it!', 'Whoosh! Right through!', 'Great shape!', 'Nice moves!', 'Super squeeze!', 'Yes! You did it!'],
  perfect: ['Perfect!', 'Wow! Perfect fit!', 'Amazing! You are a shape superstar!', 'Perfect! High five!'],
  smash: ['Boing! Foam everywhere!', 'Splat! That was a fun one!', 'Ooh, so close!', 'Wobbly wall! Try the next one!', 'The wall wanted a hug!', 'Good try! You can do it!'],
  turn: (name) => `${name}, it's your turn!`,
  nextUp: (name) => `Next up, ${name}!`,
  winner: (name) => `${name} wins! Hooray!`,
  copycat: (name) => `${name}, make a funny shape!`,
  tie: ['It is a tie! Everybody wins!'],
  team: ['Super team work!', 'What a team!'],
  hold: ['Hold it!', 'Freeze like a statue!'],
  stepBack: ['Take a step back.'],
  stepCloser: ['Come a little closer.'],
  moveMiddle: ['Move to the middle.'],
  standTall: ['Stand up tall.'],
  gameOver: ['Great playing, everyone!', 'What a show!'],
};

// extra lines for a world, mixed in with the usual ones
export const THEME_LINES = {
  hawaii: {
    pass: ['Surf\'s up! Right through!', 'Hang loose! You made it!', 'Shaka! Nice one!', 'You caught that wave!'],
    perfect: ['Perfect wave!', 'Shaka! That was perfect!', 'Mahalo for that perfect move!'],
    smash: ['Wipeout! Catch the next wave!', 'Splash! That was a big one!', 'Whoa, wobbly surfboard!'],
  },
  hunters: {
    pass: ['The stage is yours!', 'You chased the shadows away!', 'Superstar moves!', 'The crowd loves you!'],
    perfect: ['Perfect! The crowd goes wild!', 'Encore! That was perfect!', 'Perfect! You saved the show!'],
    smash: ['Oops! The little monsters giggled!', 'Shake it off, superstar!', 'Tricky shadows! Try the next one!'],
  },
};

/* ----------------------------------------------------------------- voice */

// macOS joke voices, and the robotic "Eloquence" set
const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|princess)\b/i;
const ROBOTIC = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
const FAVOURITES = ['ava', 'zoe', 'samantha', 'allison', 'susan', 'joelle', 'noelle', 'evan', 'nathan', 'karen', 'daniel', 'moira', 'tessa', 'serena', 'kate', 'rishi'];

// best offline English voice, or null
export function pickVoice(voices) {
  let best = null, bestScore = -Infinity;
  for (const v of voices || []) {
    if (v.localService !== true || !/^en([-_]|$)/i.test(v.lang) || NOVELTY.test(v.name)) continue;
    let score = 0;
    if (/premium/i.test(v.name)) score += 400;
    else if (/enhanced|natural|neural/i.test(v.name)) score += 300;
    const i = FAVOURITES.findIndex((n) => v.name.toLowerCase().startsWith(n));
    if (i >= 0) score += 100 - i;
    if (ROBOTIC.test(v.name)) score -= 500;
    if (/^en[-_]US/i.test(v.lang)) score += 8;
    if (v.default) score += 2;
    if (score > bestScore) { best = v; bestScore = score; }
  }
  return best;
}

/* ------------------------------------------------------------ live state */

const synth = typeof window !== 'undefined' && window.speechSynthesis && window.SpeechSynthesisUtterance ? window.speechSynthesis : null;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const players = new Set(); // every live player still connected, fading ones included
let E = null, player = null, timer = null, unlockedAt = 0;
let track = null, theme = 'neon', intensity = 0, muted = false;
const vol = { music: 0.7, sfx: 0.9, voice: 1 };
let wallNodes = null, wallValue = -1, wallMoved = 0, wallQuiet = false;
const lastSfx = Object.create(null), lastLine = Object.create(null);
let sfxDuckUntil = 0, speakingUntil = 0, sayToken = 0, utterance = null, voice = null, pendingSay = null;

const running = () => E && E.ctx.state === 'running';
// right after unlock() the context may still be starting; sounds queued then are fine
const audible = () => E && (running() || now() - unlockedAt < 600);
const hidden = () => typeof document !== 'undefined' && document.hidden;

function safe(fn) {
  return (...args) => {
    try { return fn(...args); } catch (err) { console.warn('[audio]', err); return undefined; }
  };
}

function wake() {
  if (E && E.ctx.state !== 'running' && E.ctx.state !== 'closed' && !hidden()) E.ctx.resume().catch(() => {});
}

function ramp(param, v, tau = 0.03) {
  param.cancelScheduledValues(E.ctx.currentTime);
  param.setTargetAtTime(v, E.ctx.currentTime, tau);
}

function applyVolumes() {
  if (!E) return;
  ramp(E.musicVol.gain, vol.music); ramp(E.songVol.gain, vol.music);
  ramp(E.sfxVol.gain, vol.sfx);
  ramp(E.out.gain, muted ? 0 : 1, 0.015);
}

function applyDuck() {
  if (!E) return;
  const t = now();
  const level = t < speakingUntil ? 0.3 : t < sfxDuckUntil ? 0.5 : 1;
  if (level !== E.duckLevel) {
    E.duckLevel = level;
    for (const d of [E.duck, E.songDuck]) ramp(d.gain, level, level < 1 ? 0.05 : 0.25);
  }
}

let wanted = '';   // the song that should be playing, which may still be loading
function startTrack() {
  if (!E) return;
  const id = track ? `${theme}-${track}` : '';
  if (id === wanted) return;
  const swap = !!player && player.name === track; // same screen, another world's song
  wanted = id;
  player?.stop(E.ctx.currentTime, swap ? 0.3 : 0.35);
  player = null;
  if (!id) return;
  const name = track, world = theme;
  const begin = safe((make) => {
    if (wanted !== id) return; // someone tapped another world while this was loading
    const p = make(E.ctx.currentTime + (swap ? 0.18 : 0.08), swap ? 0.2 : 0.08);
    p.target = p.intensity = intensity;
    p.onclose = () => players.delete(p);
    players.add(p);
    player = p;
    // Have the next song ready before it is needed.
    if (name === 'menu') setTimeout(() => { if (wanted === id) loadSong(E.ctx, `${world}-play`).catch(() => {}); }, 1500);
  });
  loadSong(E.ctx, id).then(
    (song) => begin((t, fade) => createRecording(E, name, world, song, t, fade)),
    (err) => { console.warn('[audio] using the built-in song:', err.message); begin((t, fade) => createPlayer(E, name, t, world, fade)); });
}

function tick() {
  applyDuck();
  if (!running() || hidden()) return;
  const t = E.ctx.currentTime;
  if (player && t >= player.startTime - 0.06) {
    if (player.time < t) player.time = t + 0.05; // we stalled: carry on from here
    player.target = intensity;
    player.theme = theme;
    player.schedule(t + 0.3);
  }
  // a wall that has stopped moving (pause, forgotten wall(null)) goes quiet
  if (wallNodes && !wallQuiet && now() - wallMoved > 1500) { wallNodes.hush(t); wallQuiet = true; }
}

function onVisibility() {
  if (!E) return;
  if (document.hidden) {
    if (synth) synth.cancel();
    sayToken++;
    speakingUntil = 0;
    pendingSay = null;
    E.ctx.suspend().catch(() => {});
  } else wake();
}

function refreshVoice() {
  if (!synth) return;
  voice = pickVoice(synth.getVoices());
  if (voice && pendingSay && now() - pendingSay.at < 2000) {
    const p = pendingSay;
    pendingSay = null;
    speak(p.text, p.interrupt);
  }
}

function speak(text, interrupt) {
  if (!synth || muted || vol.voice <= 0 || hidden()) return;
  if (!voice) voice = pickVoice(synth.getVoices());
  if (!voice) { pendingSay = { text, interrupt, at: now() }; return; } // voices may still be loading
  const token = ++sayToken;
  if (interrupt && (synth.speaking || synth.pending)) {
    synth.cancel();
    // Chrome can swallow a line spoken straight after cancel(), so wait a beat
    setTimeout(safe(() => { if (token === sayToken && !muted && !hidden()) utter(text); }), 70);
    return;
  }
  if (synth.pending) return; // never let chatter pile up behind the game
  utter(text);
}

function utter(text) {
  const u = new window.SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 1.04;
  u.pitch = 1.12;
  u.volume = vol.voice;
  const guess = 700 + text.length * 80;
  u.onstart = () => { if (utterance === u) { speakingUntil = now() + guess + 1500; applyDuck(); } };
  u.onend = u.onerror = () => { if (utterance === u) { speakingUntil = 0; applyDuck(); } };
  utterance = u; // keeping a reference stops Chrome dropping the end event
  speakingUntil = now() + guess;
  applyDuck();
  synth.speak(u);
}

if (synth) {
  try {
    synth.addEventListener?.('voiceschanged', safe(refreshVoice));
    refreshVoice();
  } catch { /* no voices, no announcer */ }
}

export const audio = {
  unlock: safe(() => {
    if (!E) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (AC) {
        E = createEngine(new AC({ latencyHint: 'interactive' }));
        E.duckLevel = 1;
        applyVolumes();
        timer = setInterval(safe(tick), 40);
        document.addEventListener('visibilitychange', safe(onVisibility));
        window.addEventListener('pointerdown', safe(wake), true);
        window.addEventListener('keydown', safe(wake), true);
        startTrack();
      }
    }
    unlockedAt = now();
    wake();
    refreshVoice();
  }),

  setVolume: safe((v = {}) => {
    for (const k of ['music', 'sfx', 'voice']) if (v[k] !== undefined) vol[k] = clamp(v[k]);
    applyVolumes();
    if (synth && vol.voice === 0) synth.cancel();
  }),

  mute: safe((b) => {
    muted = b === undefined ? !muted : !!b;
    applyVolumes();
    if (muted && synth) { synth.cancel(); sayToken++; speakingUntil = 0; pendingSay = null; }
  }),
  get muted() { return muted; },

  music: safe((name) => {
    track = SONGS[name] ? name : null;
    startTrack();
  }),

  setIntensity: safe((v) => { intensity = clamp(v); }),

  setTheme: safe((id) => {
    theme = id;
    startTrack();
  }),

  sfx: safe((name, opts) => {
    if (!SFX[name] || muted || hidden() || !audible()) { wake(); return; }
    const t = now(), gap = name === 'hover' ? 70 : 35;
    if (t - (lastSfx[name] || -1e9) < gap) return;
    lastSfx[name] = t;
    playSfx(E, name, E.ctx.currentTime + 0.01, opts);
    if (SFX_DUCK[name]) { sfxDuckUntil = Math.max(sfxDuckUntil, t + SFX_DUCK[name] * 1000); applyDuck(); }
  }),

  wall: safe((p) => {
    if (p === null || p === undefined) {
      if (wallNodes) wallNodes.stop(E.ctx.currentTime);
      wallNodes = null;
      return;
    }
    if (!running()) return;
    const v = clamp(p);
    if (!wallNodes) { wallNodes = createWall(E, E.ctx.currentTime); wallValue = -1; }
    if (Math.abs(v - wallValue) < 0.004 && !(v === 1 && wallValue !== 1)) return;
    wallValue = v;
    wallMoved = now();
    wallQuiet = false;
    wallNodes.set(v, E.ctx.currentTime);
  }),

  // say('pass'), say('turn', { name: 'Mia' }) or say('any sentence')
  say: safe((textOrKey, opts = {}) => {
    let text = textOrKey;
    const line = Object.hasOwn(LINES, textOrKey) ? LINES[textOrKey] : null;
    if (typeof line === 'function') {
      if (!opts.name) return;
      text = line(opts.name);
    } else if (line) {
      let i = Math.floor(Math.random() * line.length);
      if (line.length > 1 && i === lastLine[textOrKey]) i = (i + 1) % line.length;
      lastLine[textOrKey] = i;
      text = line[i];
    }
    if (typeof text === 'string' && text) speak(text, !!opts.interrupt);
  }),

  // for the dev page
  status: safe(() => ({
    context: E ? E.ctx.state : 'none', track: player?.name ?? null, step: player?.step ?? 0, theme,
    world: player?.theme ?? null, recording: typeof player?.song === 'string', loading: !!wanted && !player, players: players.size, intensity, muted,
    wall: !!wallNodes, duck: E?.duckLevel ?? 1, voice: voice ? `${voice.name} (${voice.lang})` : null,
  })),
};

// offline rendering and tests
export const internals = { createEngine, createPlayer, createRecording, loadSong, songLevel: SONG_LEVEL, createWall, playSfx, SONGS, WORLDS, SFX };
