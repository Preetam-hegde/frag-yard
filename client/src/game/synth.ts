// Every sound in the game is made here from oscillators and noise, so there are no audio files to load.

export interface Voice {
  at?: number;
  length: number;
  volume: number;
  attack?: number;
  filter?: { type: BiquadFilterType; from: number; to?: number; q?: number };
}

export interface Tone extends Voice {
  wave: OscillatorType;
  from: number;
  to?: number;
  wobble?: { rate: number; depth: number };
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(context);
  if (buffer) return buffer;
  buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffers.set(context, buffer);
  return buffer;
}

/** `start` is the context time of the whole sound; each voice may sit later inside it. */
export function synth(context: BaseAudioContext, out: AudioNode, start: number, pitch = 1) {
  function shape(source: AudioScheduledSourceNode, voice: Voice, time: number): void {
    const gain = context.createGain();
    const attack = Math.min(voice.attack ?? 0.004, voice.length / 2);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(voice.volume, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + voice.length);
    let head: AudioNode = source;
    if (voice.filter) {
      const filter = context.createBiquadFilter();
      filter.type = voice.filter.type;
      filter.Q.value = voice.filter.q ?? 1;
      filter.frequency.setValueAtTime(voice.filter.from, time);
      if (voice.filter.to) filter.frequency.exponentialRampToValueAtTime(voice.filter.to, time + voice.length);
      head = source.connect(filter);
    }
    head.connect(gain).connect(out);
    source.start(time);
    source.stop(time + voice.length + 0.02);
  }

  return {
    tone(voice: Tone): void {
      const time = start + (voice.at ?? 0);
      const oscillator = context.createOscillator();
      oscillator.type = voice.wave;
      oscillator.frequency.setValueAtTime(voice.from * pitch, time);
      if (voice.to) oscillator.frequency.exponentialRampToValueAtTime(voice.to * pitch, time + voice.length);
      if (voice.wobble) {
        const wobble = context.createOscillator();
        const depth = context.createGain();
        wobble.frequency.value = voice.wobble.rate;
        depth.gain.value = voice.wobble.depth;
        wobble.connect(depth).connect(oscillator.frequency);
        wobble.start(time);
        wobble.stop(time + voice.length + 0.02);
      }
      shape(oscillator, voice, time);
    },
    noise(voice: Voice): void {
      const source = context.createBufferSource();
      source.buffer = noiseBuffer(context);
      source.loop = true;
      shape(source, voice, start + (voice.at ?? 0));
    },
  };
}

export type Synth = ReturnType<typeof synth>;
