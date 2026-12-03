// The cartoon sound set. Sounds that repeat all the time stay short and soft; the jokes live in the
// rarer ones (deaths, hits, jumps, pickups).
import type { Synth } from "./synth.ts";

/** A brassy honk: two detuned saws through a mouth-like filter. */
function brass(s: Synth, at: number, note: number, length: number, volume: number, slide = 1, wobble = 0): void {
  for (const detune of [1, 1.012]) s.tone({ wave: "sawtooth", from: note * detune, to: note * detune * slide, at, length, volume,
    attack: 0.025, filter: { type: "lowpass", from: 500, to: 1400, q: 5 }, wobble: wobble ? { rate: 6, depth: wobble } : undefined });
}

/** A cartoon throat: a buzz pushed through a mouth that changes shape, for "oof", "wah" and "hee". */
function say(s: Synth, at: number, length: number, note: number, to: number, mouth: number, shut: number, volume: number): void {
  s.tone({ wave: "sawtooth", from: note, to, at, length, volume, attack: 0.02,
    filter: { type: "bandpass", from: mouth, to: shut, q: 5 }, wobble: { rate: 7, depth: note * 0.04 } });
}

/** A rude noise: a very low buzz that cannot keep itself together. */
function raspberry(s: Synth, at: number, length: number, volume: number): void {
  s.tone({ wave: "sawtooth", from: 105, to: 62, at, length, volume, attack: 0.02,
    filter: { type: "lowpass", from: 900, to: 260, q: 7 }, wobble: { rate: 31, depth: 42 } });
}

/** A spring let go. */
function spring(s: Synth, at: number, note: number, volume: number): void {
  s.tone({ wave: "sine", from: note, to: note * 2.6, at, length: 0.26, volume, wobble: { rate: 23, depth: note * 0.5 } });
}

/** A cork leaving a bottle. */
const pop = (s: Synth, at: number, volume: number) => s.tone({ wave: "sine", from: 300, to: 1500, at, length: 0.05, volume });

/** Little birds going round a sore head. */
const birds = (s: Synth, at: number, volume: number) => [0, 0.1, 0.2, 0.3].forEach((later, i) =>
  s.tone({ wave: "sine", from: i % 2 ? 2900 : 2400, to: i % 2 ? 3600 : 3100, at: at + later, length: 0.06, volume }));

/** One of several takes, so a joke is not the same every time. */
const pick = <T>(takes: T[]): T => takes[Math.min(takes.length - 1, Math.floor(Math.random() * takes.length))]!;

export const SOUNDS = {
  // guns: pews, not bangs
  rifle: s => s.tone({ wave: "square", from: 720, to: 130, length: 0.08, volume: 0.09 }),
  smg: s => s.tone({ wave: "square", from: 1050, to: 340, length: 0.045, volume: 0.07 }),
  shotgun: s => {
    s.noise({ length: 0.2, volume: 0.3, filter: { type: "lowpass", from: 2600, to: 200 } });
    s.tone({ wave: "sine", from: 210, to: 45, length: 0.24, volume: 0.3 });
    s.noise({ at: 0.3, length: 0.04, volume: 0.12, filter: { type: "bandpass", from: 1800, q: 4 } });
    s.noise({ at: 0.39, length: 0.05, volume: 0.14, filter: { type: "bandpass", from: 1200, q: 4 } });
  },
  sniper: s => {
    s.noise({ length: 0.07, volume: 0.28, filter: { type: "highpass", from: 1500 } });
    s.tone({ wave: "sawtooth", from: 1900, to: 90, length: 0.42, volume: 0.1, wobble: { rate: 24, depth: 60 } });
  },
  laser: s => s.tone({ wave: "sawtooth", from: 1500, to: 620, length: 0.09, volume: 0.06, wobble: { rate: 55, depth: 240 } }),
  flamer: s => s.noise({ length: 0.12, volume: 0.09, attack: 0.03, filter: { type: "bandpass", from: 500, to: 1100, q: 0.8 } }),
  lob: s => {
    s.tone({ wave: "sine", from: 280, to: 880, length: 0.2, volume: 0.14 });
    say(s, 0.03, 0.24, 330, 620, 1200, 2400, 0.22); // "wheee"
  },
  rocket: s => {
    s.noise({ length: 0.4, volume: 0.16, filter: { type: "bandpass", from: 300, to: 2400, q: 1.2 } });
    s.tone({ wave: "triangle", from: 420, to: 1500, length: 0.45, volume: 0.09, wobble: { rate: 13, depth: 80 } });
  },
  frisbee: s => s.tone({ wave: "triangle", from: 520, to: 430, length: 0.34, volume: 0.15, wobble: { rate: 17, depth: 190 } }),

  // close quarters
  swish: s => s.noise({ length: 0.14, volume: 0.13, attack: 0.05, filter: { type: "bandpass", from: 600, to: 3200, q: 2 } }),
  bonk: s => {
    s.tone({ wave: "sine", from: 520, to: 320, length: 0.13, volume: 0.42 });
    s.tone({ wave: "triangle", from: 1240, to: 900, length: 0.05, volume: 0.2 });
    birds(s, 0.16, 0.06);
  },

  // arena
  boing: s => {
    s.tone({ wave: "sine", from: 130, to: 430, length: 0.4, volume: 0.28, wobble: { rate: 21, depth: 75 } });
    s.tone({ wave: "triangle", from: 260, to: 860, length: 0.25, volume: 0.08, wobble: { rate: 21, depth: 100 } });
  },
  bloop: s => {
    [330, 520, 390, 780].forEach((note, i) =>
      s.tone({ wave: "sine", from: note, to: note * 1.9, at: i * 0.055, length: 0.07, volume: 0.17 }));
    pop(s, 0.27, 0.2);
  },
  tink: s => s.tone({ wave: "triangle", from: 1700, to: 1250, length: 0.05, volume: 0.09 }),
  ding: s => [1320, 1976].forEach(note => s.tone({ wave: "sine", from: note, length: 0.25, volume: 0.1 })),
  smash: s => {
    s.noise({ length: 0.22, volume: 0.17, filter: { type: "highpass", from: 3200 } });
    [2500, 3100, 1850, 2750].forEach((note, i) => s.tone({ wave: "triangle", from: note, at: i * 0.045, length: 0.1, volume: 0.08 }));
    say(s, 0.24, 0.13, 300, 290, 700, 500, 0.3); // "uh"
    say(s, 0.4, 0.22, 220, 190, 500, 380, 0.34); // "oh"
  },
  kaboom: s => {
    s.noise({ length: 0.6, volume: 0.42, filter: { type: "lowpass", from: 1700, to: 70 } });
    s.tone({ wave: "sine", from: 120, to: 28, length: 0.55, volume: 0.4 });
    brass(s, 0.05, 92, 0.3, 0.07, 0.5, 14);
    // something small and springy comes down afterwards
    spring(s, 0.55, pick([150, 190, 240]), 0.11);
  },
  zap: s => {
    s.tone({ wave: "square", from: 160, to: 1500, length: 0.18, volume: 0.1, wobble: { rate: 90, depth: 400 } });
    s.tone({ wave: "square", from: 900, to: 60, at: 0.18, length: 0.3, volume: 0.1, wobble: { rate: 38, depth: 220 } });
    raspberry(s, 0.46, 0.42, 0.2);
  },

  // pilots
  tick: s => s.tone({ wave: "square", from: 1900, length: 0.025, volume: 0.07 }),
  headshot: s => {
    [1568, 2093, 3136].forEach(note => s.tone({ wave: "sine", from: note, length: 0.4, volume: 0.09 }));
    // cuckoo
    s.tone({ wave: "triangle", from: 1047, at: 0.2, length: 0.11, volume: 0.15, attack: 0.012 });
    s.tone({ wave: "triangle", from: 831, at: 0.34, length: 0.18, volume: 0.15, attack: 0.012 });
  },
  ouch: s => pick<(t: Synth) => void>([
    t => say(t, 0, 0.2, 340, 150, 950, 480, 0.95),                                                  // "ow"
    t => say(t, 0, 0.14, 190, 110, 520, 330, 1),                                                  // "oof"
    t => { say(t, 0, 0.08, 330, 420, 700, 1900, 0.85); say(t, 0.09, 0.13, 470, 380, 1900, 2300, 0.65); }, // "hey"
    t => say(t, 0, 0.22, 520, 760, 1500, 900, 0.8),                                                 // "yipe"
  ])(s),
  squeak: s => {
    s.tone({ wave: "square", from: 880, to: 1760, length: 0.09, volume: 0.09, filter: { type: "bandpass", from: 2000, q: 3 } });
    s.tone({ wave: "square", from: 1500, to: 640, at: 0.12, length: 0.14, volume: 0.08, filter: { type: "bandpass", from: 1600, q: 3 } });
    pop(s, 0.3, 0.1);
  },
  honk: s => {
    brass(s, 0, 311, 0.13, 0.14);
    brass(s, 0.17, 311, 0.26, 0.15, 0.94);
    // half the time, somebody sniggers
    if (Math.random() < 0.5) [0, 0.11, 0.22, 0.33].forEach((later, i) =>
      say(s, 0.5 + later, 0.08, 420 - i * 30, 370 - i * 30, 2100, 1700, 0.3 - i * 0.04));
  },
  trombone: s => {
    brass(s, 0, 233, 0.26, 0.15);
    brass(s, 0.29, 220, 0.26, 0.15);
    brass(s, 0.58, 208, 0.26, 0.15);
    brass(s, 0.87, 196, 0.75, 0.17, 0.82, 9);
    pick<(t: Synth) => void>([
      t => raspberry(t, 1.62, 0.45, 0.24),
      t => pop(t, 1.66, 0.22),
      t => spring(t, 1.62, 130, 0.14),
    ])(s);
  },
  plummet: s => {
    s.tone({ wave: "sine", from: 1500, to: 170, length: 0.85, volume: 0.2, wobble: { rate: 8, depth: 35 } });
    say(s, 0.05, 0.75, 520, 240, 1100, 700, 0.3); // "waaaa"
    s.noise({ at: 0.86, length: 0.2, volume: 0.28, filter: { type: "lowpass", from: 500, to: 90 } });
    spring(s, 1.05, 110, 0.14);
  },
  hello: s => {
    pop(s, 0, 0.2);
    [392, 523, 659, 784].forEach((note, i) =>
      s.tone({ wave: "triangle", from: note, at: 0.06 + i * 0.05, length: i === 3 ? 0.25 : 0.07, volume: 0.16 }));
    say(s, 0.34, 0.16, 300, 520, 800, 1900, 0.3); // "yay"
  },

  // pickups
  gulp: s => {
    s.tone({ wave: "sine", from: 520, to: 180, length: 0.1, volume: 0.25 });
    s.tone({ wave: "sine", from: 170, to: 720, at: 0.11, length: 0.16, volume: 0.25 });
    // and a polite burp
    say(s, 0.38, 0.24, 98, 74, 520, 380, 0.5);
  },
  chaching: s => {
    say(s, 0, 0.12, 280, 640, 600, 2200, 0.3); // "yoink"
    s.noise({ length: 0.05, volume: 0.16, filter: { type: "bandpass", from: 1400, q: 5 } });
    s.tone({ wave: "square", from: 1319, at: 0.07, length: 0.07, volume: 0.07 });
    s.tone({ wave: "square", from: 1760, at: 0.14, length: 0.22, volume: 0.07 });
  },
  sparkle: s => [784, 988, 1175, 1568, 1976].forEach((note, i) =>
    s.tone({ wave: "triangle", from: note, at: i * 0.045, length: 0.12, volume: 0.13 })),

  // match
  drumroll: s => {
    for (let i = 0; i < 18; i++) s.noise({ at: i * 0.05, length: 0.05, volume: 0.12 + i * 0.02,
      filter: { type: "bandpass", from: 240, q: 1 } });
  },
  airhorn: s => {
    for (const [at, length] of [[0, 0.11], [0.15, 0.11], [0.3, 0.42]]) for (const note of [466, 587, 698])
      s.tone({ wave: "sawtooth", from: note, at, length, volume: 0.07, attack: 0.012 });
  },
  fanfare: s => {
    // somebody lets the balloon go at the end
    s.tone({ wave: "square", from: 900, to: 160, at: 1.65, length: 0.6, volume: 0.07,
      filter: { type: "bandpass", from: 1500, to: 500, q: 3 }, wobble: { rate: 33, depth: 140 } });
    pop(s, 2.3, 0.18);
    [[0, 392, 0.12], [0.14, 523, 0.12], [0.28, 659, 0.12], [0.42, 784, 0.3], [0.76, 659, 0.12], [0.9, 784, 0.7]]
      .forEach(([at, note, length]) => brass(s, at, note, length, 0.11));
    s.noise({ at: 0.9, length: 0.6, volume: 0.08, filter: { type: "highpass", from: 5000 } });
  },
} satisfies Record<string, (s: Synth) => void>;

export type SoundName = keyof typeof SOUNDS;
