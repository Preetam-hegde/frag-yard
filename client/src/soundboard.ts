// A page for hearing every effect without playing a match: /client/soundboard.html
import { musicBox } from "./game/music.ts";
import { SOUNDS } from "./game/sounds.ts";
import type { SoundName } from "./game/sounds.ts";
import { synth } from "./game/synth.ts";

const when: Record<SoundName, string> = {
  rifle: "Rifle shot", smg: "SMG shot", shotgun: "Shotgun", sniper: "Sniper", laser: "Laser", flamer: "Flamer",
  lob: "Grenade throw", rocket: "Rocket", frisbee: "Disc gun", swish: "Blade, missed", bonk: "Blade, landed",
  boing: "Jump pad", bloop: "Teleporter", tink: "Bounce", ding: "Shield holds", smash: "Shield breaks",
  kaboom: "Explosion", zap: "EMP", tick: "You hit someone", headshot: "Headshot", ouch: "You are hit",
  squeak: "Someone else drops", honk: "You got one", trombone: "You got got", plummet: "You fell off",
  hello: "You are back", gulp: "Health", chaching: "New gun or grenades", sparkle: "Power-up",
  drumroll: "Countdown", airhorn: "Match starts", fanfare: "Match over",
};

let context: AudioContext | undefined;
let limit: DynamicsCompressorNode | undefined;
let band: ReturnType<typeof musicBox> | undefined;

/** Sound can only start from a press, so the audio is set up on the first one. */
function ready(): { context: AudioContext; limit: DynamicsCompressorNode; band: ReturnType<typeof musicBox> } {
  if (!context || !limit || !band) {
    context = new AudioContext();
    limit = context.createDynamicsCompressor();
    limit.connect(context.destination);
    const quiet = context.createGain();
    quiet.gain.value = 0.35;
    quiet.connect(limit);
    band = musicBox(context, quiet);
  }
  void context.resume();
  return { context, limit, band };
}

function add(title: string, code: string, press: () => void): void {
  const button = document.createElement("button");
  button.type = "button";
  const big = document.createElement("b");
  big.textContent = title;
  const small = document.createElement("small");
  small.textContent = code;
  button.append(big, small);
  button.onclick = press;
  document.querySelector("#board")!.append(button);
}

add("Menu music", "lounge bossa", () => ready().band.play("menu"));
add("Match music", "silly chase", () => ready().band.play("fight"));
add("Stop the band", "silence", () => ready().band.play(null));

for (const name of Object.keys(SOUNDS) as SoundName[]) {
  add(when[name], name, () => {
    const audio = ready();
    SOUNDS[name](synth(audio.context, audio.limit, audio.context.currentTime + 0.02));
  });
}
