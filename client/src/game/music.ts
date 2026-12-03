// Two looping tunes played live by the synth: a smug lounge bossa for the menus and a silly chase for the fight.
import { synth } from "./synth.ts";
import type { Synth } from "./synth.ts";

export type TrackName = "menu" | "fight";

interface Track {
  /** Seconds per eighth note. */
  step: number;
  /** One chord per bar of eight steps: bass note, then the chord, as MIDI numbers. */
  bars: [number, number[]][];
  /** MIDI notes, 0 is a rest. */
  melody: number[];
}

export const TRACKS: Record<TrackName, Track> = {
  menu: {
    step: 0.235,
    bars: [[36, [64, 67, 71]], [33, [64, 67, 72]], [38, [65, 69, 72]], [43, [65, 71, 74]],
      [40, [62, 67, 71]], [33, [61, 67, 73]], [38, [65, 69, 72]], [43, [65, 69, 71]]],
    melody: [
      79, 0, 0, 76, 79, 0, 83, 0,    81, 0, 0, 0, 76, 0, 0, 0,
      77, 0, 0, 74, 77, 0, 81, 0,    79, 78, 79, 0, 74, 0, 0, 0,
      83, 0, 0, 79, 83, 0, 86, 0,    85, 0, 0, 0, 81, 0, 0, 0,
      84, 0, 81, 0, 77, 0, 74, 0,    75, 76, 0, 0, 0, 0, 0, 0,
    ],
  },
  fight: {
    step: 0.15,
    bars: [[40, [59, 64, 67]], [40, [59, 64, 67]], [36, [60, 64, 67]], [38, [57, 62, 66]],
      [40, [59, 64, 67]], [43, [59, 62, 67]], [45, [60, 64, 69]], [47, [59, 63, 66]]],
    melody: [
      64, 67, 71, 0, 70, 71, 0, 67,   76, 0, 75, 76, 71, 0, 0, 0,
      72, 76, 79, 0, 78, 79, 0, 76,   74, 0, 73, 74, 69, 0, 66, 0,
      64, 67, 71, 0, 76, 0, 79, 0,    79, 78, 77, 76, 74, 0, 71, 0,
      69, 72, 76, 72, 81, 0, 76, 0,   83, 82, 81, 80, 79, 78, 77, 75,
    ],
  },
};

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** The menu band: upright bass, rim clicks, soft keys, and someone whistling over the top. */
function bossa(s: Synth, beat: number, bar: number, long: number, root: number, chord: number[], note: number, held: number): void {
  if (beat === 0 || beat === 3 || beat === 4 || beat === 7) {
    const bass = hertz(beat === 3 || beat === 4 ? root + 7 : root);
    s.tone({ wave: "triangle", from: bass * 1.06, to: bass, length: long * (beat === 0 ? 2.4 : 1.1), volume: 0.27, attack: 0.012 });
  }
  if (beat === 1 || beat === 4 || beat === 6) for (const key of chord) {
    s.tone({ wave: "sine", from: hertz(key), length: long * 1.7, volume: 0.045, attack: 0.012 });
    s.tone({ wave: "triangle", from: hertz(key + 12), length: long * 0.5, volume: 0.012 });
  }
  // rim click on the bossa pattern, which takes two bars to come round
  if ((bar % 2 ? [2, 5] : [0, 3, 6]).includes(beat))
    s.noise({ length: 0.025, volume: 0.1, filter: { type: "bandpass", from: 1900, q: 6 } });
  s.noise({ length: 0.03, volume: beat % 2 ? 0.02 : 0.011, filter: { type: "highpass", from: 8000 } });
  if (note) s.tone({ wave: "sine", from: hertz(note) * 0.95, to: hertz(note), length: long * held, volume: 0.085,
    attack: 0.045, wobble: { rate: 5.5, depth: hertz(note) * 0.018 } });
}

/** The fight band: walking bass, off-beat scratches, a busy little kit and a kazoo in a hurry. */
function chase(s: Synth, beat: number, long: number, root: number, chord: number[], note: number, held: number): void {
  const bass = hertz(root + [0, 7, 12, 7, 0, 7, 10, 11][beat]!);
  s.tone({ wave: "square", from: bass, length: long * 0.85, volume: 0.085, filter: { type: "lowpass", from: 700, to: 250 } });
  if (beat % 2 === 1) for (const key of chord)
    s.tone({ wave: "sawtooth", from: hertz(key), length: long * 0.4, volume: 0.022, filter: { type: "bandpass", from: 1500, q: 1.5 } });
  if (beat === 0 || beat === 4) s.tone({ wave: "sine", from: 150, to: 45, length: 0.11, volume: 0.3 });
  if (beat === 2 || beat === 6) s.noise({ length: 0.09, volume: 0.13, filter: { type: "bandpass", from: 1700, q: 0.9 } });
  s.noise({ length: 0.025, volume: beat % 2 ? 0.045 : 0.025, filter: { type: "highpass", from: 7500 } });
  if (note) s.tone({ wave: "sawtooth", from: hertz(note) * 0.97, to: hertz(note), length: long * held, volume: 0.11,
    attack: 0.012, filter: { type: "bandpass", from: 1100, to: 1700, q: 3 }, wobble: { rate: 31, depth: hertz(note) * 0.025 } });
}

export function playStep(context: BaseAudioContext, out: AudioNode, name: TrackName, index: number, time: number): void {
  const track = TRACKS[name];
  const at = index % track.melody.length;
  const beat = at % 8;
  const bar = Math.floor(at / 8) % track.bars.length;
  const [root, chord] = track.bars[bar]!;
  const s = synth(context, out, time);
  const long = track.step;
  const note = track.melody[at]!;
  const held = track.melody[(at + 1) % track.melody.length] ? 0.95 : 1.9;
  if (name === "menu") bossa(s, beat, bar, long, root, chord, note, held);
  else chase(s, beat, long, root, chord, note, held);
  // a little joke at the end of each time round
  const left = track.melody.length - at;
  if (name === "menu" && left === 3) {
    s.tone({ wave: "sine", from: 600, to: 1900, length: long, volume: 0.07 });
    s.tone({ wave: "sine", from: 1900, to: 420, at: long, length: long * 1.4, volume: 0.07 });
  }
  // cowbell, cowbell, and a duck
  if (name === "fight" && (left === 4 || left === 3)) for (const ring of [560, 845])
    s.tone({ wave: "square", from: ring, length: 0.13, volume: 0.05, filter: { type: "bandpass", from: 800, q: 2 } });
  if (name === "fight" && left === 1)
    s.tone({ wave: "sawtooth", from: 520, to: 330, length: long, volume: 0.16, filter: { type: "bandpass", from: 1300, q: 5 } });
}

export function musicBox(context: AudioContext, out: AudioNode) {
  let track: TrackName | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let bus: GainNode | undefined;
  let index = 0;
  let next = 0;
  const schedule = () => {
    if (!track || !bus) return;
    // after a stalled or hidden tab, carry on from now instead of playing the backlog at once
    if (next < context.currentTime) next = context.currentTime + 0.05;
    while (next < context.currentTime + 0.3) {
      playStep(context, bus, track, index++, next);
      next += TRACKS[track].step;
    }
  };
  return {
    play(name: TrackName | null): void {
      if (name === track) return;
      // notes already queued are cut off with the old tune's own bus
      bus?.disconnect();
      clearInterval(timer);
      bus = undefined;
      track = name;
      if (!name) return;
      bus = context.createGain();
      bus.connect(out);
      index = 0;
      next = context.currentTime + 0.05;
      schedule();
      timer = setInterval(schedule, 80);
    },
  };
}
