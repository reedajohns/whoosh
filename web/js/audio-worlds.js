// WHOOSH! music for worlds that bring their own songs: Hawaii and the K-Pop Hunters.
// All tunes are original and synthesised. audio.js passes its helpers in, so this file imports nothing.

export function makeWorlds({ tone, noise, envelope, voiceOut, parseBar, midiHz, DRUM }) {
  /* -------------------------------------------------------------- chords */

  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const QUALITY = {
    '': [0, 4, 7], m: [0, 3, 7], 6: [0, 4, 7, 9], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10],
    maj7: [0, 4, 7, 11], sus4: [0, 5, 7],
  };
  // ukulele shapes on g C E A strings, as sounding midi notes (re-entrant high g)
  const UKE = {
    C: [67, 60, 64, 72], C6: [67, 60, 64, 69], C7: [67, 60, 64, 70], Cm: [67, 63, 67, 72],
    D7: [69, 62, 66, 72], Dm7: [69, 62, 65, 72], E7: [68, 62, 64, 71],
    F: [69, 60, 65, 69], F6: [69, 62, 65, 72], Fm: [68, 60, 65, 72], Fmaj7: [69, 64, 65, 72],
    G: [67, 62, 67, 71], G6: [67, 62, 64, 71], G7: [67, 62, 65, 71], Gm7: [67, 62, 65, 70],
    A7: [67, 61, 64, 69], Am7: [67, 60, 64, 69], Bb: [70, 62, 65, 70], Bbm: [70, 61, 65, 70],
  };

  function chord(sym) {
    const m = /^([A-G])(#|b)?(maj7|sus4|m7|m|6|7)?$/.exec(sym);
    const root = NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    const iv = QUALITY[m[3] || ''];
    return {
      sym, iv,
      root: 40 + ((root - 4 + 12) % 12), // bass note between E2 and D#3
      voicing: iv.map((i) => 55 + ((root + i - 55 + 120) % 12)).sort((a, b) => a - b),
      uke: UKE[sym],
    };
  }

  // A bar is 16 sixteenths, or 8 eighths as a shorthand.
  function bar16(str) {
    let tok = str.trim().split(/\s+/);
    if (tok.length === 8) tok = tok.flatMap((s) => (s === '.' || s === '-' ? [s, s] : [s, '-']));
    return parseBar(tok.join(' '));
  }

  function song(def) {
    return { ...def, bars: def.chords.split(/\s+/).map((c, i) => ({ chord: chord(c), melody: bar16(def.melody[i]) })) };
  }

  /* --------------------------------------------------------- instruments */

  // one periodic wave per context, so a rich string costs a single oscillator
  const cache = new WeakMap();
  function wave(ctx, name, harmonics) {
    let w = cache.get(ctx);
    if (!w) cache.set(ctx, (w = {}));
    if (!w[name]) {
      const im = Float32Array.from([0, ...harmonics]);
      w[name] = ctx.createPeriodicWave(new Float32Array(im.length), im);
    }
    return w[name];
  }

  // strings brushed one after another; down goes g to A, up comes back
  function strum(E, o, t, notes, v, up = false) {
    const fl = E.F('lowpass', up ? 4200 : 3400, 0.6), bus = E.G(1);
    fl.connect(bus);
    voiceOut(E, o, bus, -0.25, 0.16);
    const order = up ? [...notes].reverse().slice(0, 3) : notes;
    order.forEach((m, i) => {
      const at = t + i * (up ? 0.011 : 0.017);
      const osc = E.ctx.createOscillator(), g = E.ctx.createGain();
      osc.setPeriodicWave(wave(E.ctx, 'uke', [1, 0.62, 0.34, 0.12, 0.14, 0.05, 0.04]));
      osc.frequency.value = midiHz(m);
      const end = envelope(g.gain, at, 0.062 * v, 0.003, 0, up ? 0.24 : 0.36);
      osc.connect(g); g.connect(fl);
      osc.start(at); osc.stop(end);
    });
  }

  // a sung or slid note: pitch scoops in, vibrato arrives once the note has settled
  function glideNote(E, t, f, { from, glide, gain, a, hold, d, vib, type, periodic }) {
    const osc = E.ctx.createOscillator(), g = E.ctx.createGain();
    if (periodic) osc.setPeriodicWave(periodic); else osc.type = type;
    osc.frequency.setValueAtTime(f * Math.pow(2, -from / 12), t);
    osc.frequency.exponentialRampToValueAtTime(f, t + glide);
    const end = envelope(g.gain, t, gain, a, hold, d);
    if (vib && hold > 0.2) {
      const lfo = E.ctx.createOscillator(), depth = E.G(0);
      lfo.frequency.value = 5.3;
      depth.gain.setValueAtTime(0, t + 0.14);
      depth.gain.linearRampToValueAtTime(vib, t + 0.34);
      lfo.connect(depth); depth.connect(osc.detune);
      lfo.start(t); lfo.stop(end);
    }
    osc.connect(g);
    osc.start(t); osc.stop(end);
    return g;
  }

  // (E, out, t, midi, seconds, loudness), the same shape as INST in audio.js
  const inst = {
    slide(E, o, t, m, len, v) { // steel guitar
      const long = len > 0.4;
      const g = glideNote(E, t, midiHz(m), {
        periodic: wave(E.ctx, 'slide', [1, 0.42, 0.24, 0.1, 0.06]), from: long ? 2 : 0.7, glide: long ? 0.13 : 0.06,
        gain: 0.17 * v, a: 0.025, hold: len * 0.62, d: 0.2 + len * 0.25, vib: 17,
      });
      voiceOut(E, o, g, 0.15, 0.3);
    },
    upright(E, o, t, m, len, v) {
      const f = midiHz(m);
      tone(E, o, t, f * 1.05, { to: f, glide: 0.04, gain: 0.23 * v, a: 0.012, hold: len * 0.25, d: 0.16 + len * 0.45 });
      tone(E, o, t, f * 2, { type: 'triangle', gain: 0.07 * v, a: 0.006, d: 0.14, lp: 900 });
    },
    vox(E, o, t, m, len, v) { // bright sung "ah" made of two vowel bands
      const bus = E.G(1);
      const g = glideNote(E, t, midiHz(m), {
        type: 'sawtooth', from: 1, glide: 0.05, gain: 0.15 * v, a: 0.018, hold: len * 0.7, d: 0.13, vib: 22,
      });
      for (const [type, f, q, lv] of [['lowpass', 2100, 0.8, 0.55], ['bandpass', 950, 2.5, 0.9], ['bandpass', 2700, 4, 0.8]]) {
        const fl = E.F(type, f, q), l = E.G(lv);
        g.connect(fl); fl.connect(l); l.connect(bus);
      }
      voiceOut(E, o, bus, 0, 0.26);
    },
    pluck(E, o, t, m, len, v) {
      tone(E, o, t, midiHz(m), { type: 'square', gain: 0.105 * v, a: 0.003, d: 0.14, lp: 4200, lpTo: 700, q: 3,
        pan: m % 2 ? 0.45 : -0.45, wet: 0.22 });
    },
    sub(E, o, t, m, len, v) {
      const f = midiHz(m);
      tone(E, o, t, f, { gain: 0.11 * v, a: 0.012, hold: len * 0.65, d: 0.09 });
      tone(E, o, t, f, { type: 'sawtooth', gain: 0.085 * v, a: 0.012, hold: len * 0.4, d: 0.09, lp: 900, q: 1.5 });
    },
  };

  // Wide detuned chord that ducks and swells back, like a pumping sidechain.
  function swell(E, o, t, notes, len, v, bright) {
    for (const side of [-1, 1]) {
      const fl = E.F('lowpass', bright, 0.6), g = E.ctx.createGain(), p = g.gain;
      p.setValueAtTime(0, t);
      p.linearRampToValueAtTime(0.18 * v, t + 0.012);
      p.linearRampToValueAtTime(v, t + len * 0.62);
      p.setValueAtTime(v, t + len * 0.92);
      p.linearRampToValueAtTime(0, t + len + 0.01);
      fl.connect(g);
      voiceOut(E, o, g, 0.7 * side, 0.2);
      notes.forEach((m, i) => {
        const osc = E.ctx.createOscillator(), l = E.G(0.034);
        osc.type = 'sawtooth';
        osc.frequency.value = midiHz(m);
        osc.detune.value = side * (9 + (i % 3) * 4);
        osc.connect(l); l.connect(fl);
        osc.start(t); osc.stop(t + len + 0.03);
      });
    }
  }

  // a rising swoosh that leads into the chorus
  function riser(E, o, t, len) {
    noise(E, o, t, { f: 400, to: 6500, q: 1.3, gain: 0.11, a: len * 0.96, d: 0.08, wet: 0.2 });
    tone(E, o, t, 330, { type: 'triangle', to: 1320, glide: len, gain: 0.035, a: len * 0.95, d: 0.08, wet: 0.2 });
  }

  const drum = {
    snap(E, o, t, v) {
      noise(E, o, t, { f: 2300, q: 4, gain: 0.3 * v, d: 0.045, pan: 0.2, wet: 0.22, at: t });
      noise(E, o, t + 0.008, { f: 1200, q: 2, gain: 0.1 * v, d: 0.02, pan: 0.2, at: t + 0.4 });
    },
    wood(E, o, t, v, f = 880) { tone(E, o, t, f * 1.08, { to: f, glide: 0.015, gain: 0.13 * v, a: 0.002, d: 0.055, pan: 0.4, wet: 0.15 }); },
  };

  /* --------------------------------------------------------------- songs */

  // the island strum: down, down up, up down up
  const ISLAND = { 0: 1, 4: 0.85, 6: -0.65, 10: -0.7, 12: 0.8, 14: -0.6 };
  function island(x, level) {
    const v = ISLAND[x.s];
    if (v) strum(x.E, x.o, x.t, x.c.uke, Math.abs(v) * level, v < 0);
  }

  const hawaii = {
    // lazy sunny afternoon, C major, swung
    menu: song({
      bpm: 102, swing: 0.55, lead: 'slide', level: 0.82,
      chords: 'C6 A7 Dm7 G7 C6 A7 Dm7 G7 F Fm C A7 D7 G7 C6 G7',
      melody: [
        'G4 A4 C5 E5 - - D5 C5',
        'C#5 - E5 - - - . .',
        'F4 A4 C5 D5 - - C5 A4',
        'B4 - D5 - - - . .',
        'G4 A4 C5 E5 - - G5 E5',
        'G5 - E5 - C#5 - . .',
        'D5 - F5 E5 D5 - C5 -',
        'B4 - . . D5 - G5 -',
        'A5 - - G5 F5 - C5 -',
        'Ab5 - - G5 F5 - C5 -',
        'E5 - G5 - E5 D5 C5 -',
        'C#5 - E5 - A4 - . .',
        'F#5 - - E5 D5 - A4 -',
        'B4 - D5 - F5 - - -',
        'E5 - C5 - A4 C5 - -',
        '. . G4 - A4 - B4 -',
      ],
      step(x) {
        const { s, bar, c, next } = x;
        island(x, 0.85);
        if (s === 0) x.note('upright', c.root, 6, 0.9);
        if (s === 8) x.note('upright', c.root + 7, 5, 0.75);
        if (s === 14 && next.sym !== c.sym) x.note('upright', next.root - 1, 2, 0.55);
        if (s % 2 === 0) x.drum('shaker', s % 4 === 2 ? 0.55 : 0.3);
        if (s === 4 || s === 12) x.drum('snap', 0.55);
        if (bar % 8 === 7 && (s === 12 || s === 14)) x.drum('wood', 0.7, s === 12 ? 880 : 660);
      },
    }),

    // beach party, G major; the band fills up with intensity
    play: song({
      bpm: 120, swing: 0.32, push: 0.09, lead: 'slide', level: 0.81,
      chords: 'G E7 Am7 D7 G E7 Am7 D7 C Cm G E7 A7 D7 G6 D7',
      melody: [
        'D5 . D5 E5 - D5 B4 -',
        'G#4 . B4 . E5 - . .',
        'C5 . C5 D5 - C5 A4 -',
        'F#4 . A4 . D5 - . .',
        'D5 . D5 E5 - D5 G5 -',
        'G#5 - E5 - B4 - . .',
        'A5 - G5 E5 - C5 E5 -',
        'D5 - . . . . A4 B4',
        'E5 - G5 - - E5 C5 -',
        'Eb5 - G5 - - Eb5 C5 -',
        'D5 - B4 - D5 - G5 -',
        'G#5 - - - E5 - . .',
        'C#5 . C#5 . E5 - G5 -',
        'F#5 . F#5 . A5 - C6 -',
        'B5 - G5 - D5 E5 - G5',
        '. . D5 - F#5 - A5 -',
      ],
      step(x) {
        const { s, bar, c, k, next } = x;
        island(x, 1);
        if (s === 0) x.note('upright', c.root, 4, 1);
        if (s === 8) x.note('upright', c.root + 7, 4, 0.85);
        if (s === 6) x.note('upright', c.root, 2, 0.55);
        if (s === 14) x.note('upright', next.sym === c.sym ? c.root + 7 : next.root - 1, 2, 0.6);
        if (s === 0 || s === 8) x.drum('kick', 0.7);
        if (s === 4 || s === 12) x.drum('snap', 0.7);
        if (s % 2 === 0) x.drum('shaker', s % 4 === 2 ? 0.8 : 0.45);
        if (k > 0.2) {
          if (s === 3 || s === 11) x.drum('conga', 0.85, 300);
          if (s === 7 || s === 14) x.drum('conga', 0.75, 210);
          if (s === 4 || s === 12) x.drum('clap', 0.4);
        }
        if (k > 0.45) {
          if (s === 4 || s === 12) x.drum('kick', 0.65);
          if (s === 2 || s === 8 || s === 11) x.drum('wood', 0.55, s === 8 ? 660 : 880);
        }
        if (k > 0.75) {
          if (s === 2 || s === 10) x.note('steel', c.voicing[1] + 12, 1, 0.42);
          if (s === 3 || s === 11) x.note('steel', c.voicing[2] + 12, 1, 0.34);
          if (s % 2) x.drum('shaker', 0.3);
        }
        if (bar % 8 === 7 && s >= 10 && s % 2 === 0) x.drum('tom', 0.55, 240 - (s - 10) * 22);
        if (k > 0.45 && s === 0 && bar % 8 === 0) x.drum('cymbal', 0.45);
      },
    }),

    // sunset luau celebration, F major
    results: song({
      bpm: 106, swing: 0.3, lead: 'slide', level: 0.68,
      chords: 'F D7 Gm7 C7 F D7 Gm7 C7 Bb Bbm F D7 G7 C7 F6 C7',
      melody: [
        'C5 - F5 - A5 - - -',
        'C6 - A5 - F#5 - - -',
        'A#4 - D5 - G5 - - -',
        'A#5 - G5 - E5 - . .',
        'C5 - F5 - A5 - - C6',
        'D6 - C6 - A5 - - -',
        'A#5 - - A5 G5 - D5 -',
        'E5 - - - . . C5 -',
        'D5 - F5 - A#5 - A5 G5',
        'Db5 - F5 - A#5 - - -',
        'A5 - - G5 F5 - C5 -',
        'D5 - F#5 - A5 - - -',
        'B5 - A5 G5 - F5 D5 -',
        'E5 - G5 - A#5 - - -',
        'A5 - F5 - D5 C5 - -',
        '. . C5 - D5 - E5 -',
      ],
      step(x) {
        const { s, bar, c } = x;
        island(x, 0.95);
        if (s === 0) x.note('upright', c.root, 4, 1);
        if (s === 6) x.note('upright', c.root + c.iv[1], 2, 0.6);
        if (s === 8) x.note('upright', c.root + 7, 4, 0.85);
        if (s === 14) x.note('upright', c.root + 12, 2, 0.55);
        if (s === 0) x.chord('pad', 16, 1.1);
        if (s === 0 || s === 8) x.drum('kick', 0.7);
        if (s === 4 || s === 12) { x.drum('clap', 0.55); x.drum('snap', 0.45); }
        if (s === 3 || s === 11) x.drum('conga', 0.8, 300);
        if (s === 6 || s === 14) x.drum('conga', 0.65, 210);
        if (s % 2 === 0) x.drum('shaker', s % 4 === 2 ? 0.75 : 0.35);
        if (s === 0 && bar % 8 === 0) x.drum('cymbal', 0.55);
      },
    }),
  };

  // pumping chords, one swell a beat
  function pump(x, v, bright) {
    if (x.s % 4 === 0) swell(x.E, x.o, x.t, x.c.voicing, 4 * x.dur, v, bright);
  }
  const arp = (c, i) => [...c.voicing, c.voicing[0] + 12][i % (c.voicing.length + 1)] + 12;

  const hunters = {
    // starry synth-pop dream
    menu: song({
      bpm: 104, swing: 0, lead: 'vox', level: 1.14, leadGain: 0.85,
      chords: 'Fmaj7 G Em7 Am7 Fmaj7 G Am Am Dm7 Em7 Fmaj7 G Fmaj7 G C Gsus4',
      melody: [
        'E5 - - C5 A4 - - -',
        'D5 - - B4 G4 - - -',
        'G4 - B4 - E5 - D5 -',
        'C5 - - - . . A4 C5',
        'E5 - - C5 A4 - - -',
        'D5 - - B4 G4 - D5 -',
        'E5 - - - - - . .',
        '. . C5 - B4 - C5 -',
        'F5 - A5 - G5 F5 - E5',
        'G5 - - - B4 - . .',
        'A5 - C6 - A5 G5 - E5',
        'D5 - - - - - . .',
        'E5 - - C5 A4 - C5 -',
        'D5 - - B4 G4 - B4 -',
        'C5 - - - E5 - G5 -',
        'D5 - - - - - . .',
      ],
      step(x) {
        const { s, c } = x;
        pump(x, 0.85, 2400);
        if (s === 0) x.note('sub', c.root, 6, 0.75);
        if (s === 8) x.note('sub', c.root, 3, 0.55);
        if (s === 11) x.note('sub', c.root + 12, 2, 0.4);
        if (s % 2 === 0) x.note('pluck', arp(c, [0, 2, 1, 3, 2, 1, 3, 2][s / 2]), 1, 0.55);
        if (s === 0 || s === 8) x.drum('kick', 0.4);
        if (s === 4 || s === 12) x.drum('snap', 0.55);
        if (s % 4 === 2) x.drum('hat', 0.6);
      },
    }),

    // dance track: A minor verse (bars 1 to 8) lifting into a C major chorus (9 to 16)
    play: song({
      bpm: 128, swing: 0, push: 0.07, lead: 'vox', level: 0.99,
      chords: 'Am F C G Am F C G F G Am C F G C E7',
      melody: [
        'A4 - . A4 . . C5 - B4 - A4 - . . . .',
        'C5 - . C5 . . D5 - C5 - A4 - . . . .',
        'E5 - . E5 . . D5 - E5 - G5 - . . . .',
        'D5 - - - - - . . . . G4 - A4 - B4 -',
        'A4 - . A4 . . C5 - B4 - A4 - . . . .',
        'C5 - . C5 . . D5 - C5 - A4 - . . . .',
        'E5 - . E5 . . G5 - E5 - G5 - A5 - - -',
        'B5 - - - - - - - . . . . . . . .',
        'A5 - - A5 - - C6 - - - A5 - G5 - . .',
        'B5 - - B5 - - D6 - - - B5 - G5 - . .',
        'C6 - - B5 - - A5 - E5 - . . . . . .',
        'G5 - A5 - G5 - E5 - . . . . C5 - D5 -',
        'A5 - - A5 - - C6 - - - A5 - G5 - . .',
        'B5 - - B5 - - D6 - - - B5 - G5 - . .',
        'C6 - - - - - G5 - C6 - D6 - C6 - . .',
        'B5 - - - G#5 - - - E5 - . . . . . .',
      ],
      step(x) {
        const { s, bar, c, k } = x;
        const chorus = bar >= 8;
        pump(x, chorus ? 1.05 : 0.7, chorus ? 4600 : 1500 + 900 * k);
        if (chorus) {
          if (s % 4 === 2) x.note('sub', c.root + (s === 14 ? 12 : 0), 1.6, 0.85);
          if (s % 4 === 0) x.drum('kick', 0.6);
          if (s === 4 || s === 12) x.drum('clap', 0.7);
          if (s % 4 === 2) x.drum('hat', 1);
          if (bar === 8 && s === 0) x.drum('cymbal', 0.8);
        } else {
          if (s === 0 || s === 3 || s === 6 || s === 10) x.note('sub', c.root, 2, s ? 0.65 : 0.9);
          if (s === 14) x.note('sub', c.root + 12, 1.5, 0.5);
          if (s === 0 || s === 8 || (k > 0.6 && s % 4 === 0)) x.drum('kick', 0.6);
          if (s === 4 || s === 12) x.drum('clap', 0.55);
          if (bar === 0 && s === 0) x.drum('cymbal', 0.4);
        }
        if (s === 0 || s === 6 || s === 12) x.note('pluck', arp(c, s / 6), 1, 0.6);
        if (k > 0.2) {
          if (!chorus && s % 4 === 2) x.drum('hat', 0.9);
          if (chorus && (s === 3 || s === 11)) x.drum('wood', 0.45, 1320);
        }
        if (k > 0.45 && s % 2 === 0 && s % 6 !== 0) x.note('pluck', arp(c, s / 2), 1, 0.45);
        if (k > 0.75) {
          if (s % 4 !== 2) x.drum('hat', s % 2 ? 0.5 : 0.7);
          if (s % 2) x.note('pluck', arp(c, 7 - (s % 8)) + (chorus ? 12 : 0), 1, 0.26);
        }
        // the build: riser over the last two verse bars, then a clap roll
        if (bar === 6 && s === 0) riser(x.E, x.o, x.t, 32 * x.dur);
        if (bar === 7 && s >= 8 && (s % 2 === 0 || s >= 12)) x.drum('snare', 0.3 + (s - 8) * 0.07);
        if (bar === 15 && s >= 12) x.drum('tom', 0.6, 240 - (s - 12) * 30);
      },
    }),

    // the big finish: a pop anthem in C major
    results: song({
      bpm: 116, swing: 0, lead: 'vox', level: 0.93,
      chords: 'C G Am F C G Am F F G Em7 Am F G C C',
      melody: [
        'G5 - - G5 - - C6 - - - - - - - . .',
        'B5 - - A5 - - G5 - - - D5 - - - . .',
        'A5 - - A5 - - C6 - - - - - B5 - A5 -',
        'A5 - - - F5 - - - . . . . C5 - E5 -',
        'G5 - - G5 - - C6 - - - D6 - - - . .',
        'D6 - - B5 - - G5 - - - . . . . . .',
        'C6 - - B5 - - A5 - - - E5 - - - . .',
        'F5 - - - A5 - - - C6 - - - . . . .',
        'C6 - A5 - . . C6 - A5 - . . C6 - D6 -',
        'D6 - B5 - . . D6 - B5 - . . B5 - D6 -',
        'B5 - G5 - . . B5 - G5 - . . E5 - G5 -',
        'C6 - - - A5 - - - E5 - - - . . . .',
        'A5 - - A5 - - C6 - - - A5 - G5 - . .',
        'B5 - - B5 - - D6 - - - B5 - G5 - . .',
        'C6 - - - - - G5 - C6 - - - - - - -',
        '. . . . . . . . G4 - C5 - E5 - . .',
      ],
      step(x) {
        const { s, bar, c } = x;
        pump(x, 1, 4200);
        if (s % 4 === 2) x.note('sub', c.root + (s === 14 ? 12 : 0), 1.6, 0.85);
        if (s === 0) x.note('sub', c.root, 1.5, 0.6);
        if (s % 4 === 0) x.drum('kick', 0.55);
        if (s === 4 || s === 12) x.drum('clap', 0.7);
        if (s % 4 === 2) x.drum('hat', 0.9);
        if (s % 2 === 0) x.note('pluck', arp(c, s / 2), 1, 0.4);
        if (s === 0 && bar % 4 === 0) x.drum('cymbal', 0.55);
        if (bar % 8 === 7 && s >= 12) x.drum('snare', 0.3 + (s - 12) * 0.12);
      },
    }),
  };

  return { inst, drum, songs: { hawaii, hunters } };
}
