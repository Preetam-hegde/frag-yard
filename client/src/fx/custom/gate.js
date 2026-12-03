// A one-tile-wide laser gate: beams between an emitter below and one above. A tall variant of
// pixelfx's scifi/laser-grid (MIT, Patch and Hugo Duprez); the beam build (white-hot core, red
// body, uneven haze glow) follows its laser(), adapted there from Sprite Fusion's energy beam,
// MIT License, Copyright (c) 2026 Hugo Duprez.
import { fit, rand, tileFbm, sparkle, WHITE, TAU } from "../pixelfx/src/core/index.js";

const PAD = 16, W = 16;

/** state: "on", "warn" (about to switch on) or "off". */
export function gate(height, state, palette, metal) {
  const meta = {
    size: [W + PAD * 2, height + PAD * 2], origin: [PAD + W / 2, height + PAD],
    duration: 1.2, loop: true, fps: 30, options: { palette, metal, seed: 31 },
  };
  return {
    meta,
    draw(p, t, o) {
      const C = fit(o.palette, 8), H = fit(o.metal, 6), D = meta.duration;
      if (state !== "off") {
        const flicker = state === "warn" ? (Math.floor(t * 20) % 3 === 0 ? 0.8 : 0.25) : 1;
        const beams = state === "warn" ? [0] : [0, 1, 2];
        for (const i of beams) {
          const x = state === "warn" ? 0 : Math.round(Math.sin(TAU * (t / D) * (i + 1) + i * 2.1) * (i === 0 ? 1 : 5));
          for (let y = -height + 3; y < -3; y++) {
            if (state === "warn") {
              if ((y + Math.floor(t * 30)) % 4 === 0) p.dot(x, y, C[4], flicker);
              continue;
            }
            const pulse = (((y / 18 + t * 3) % 1) + 1) % 1 < 0.12;
            p.px(x, y, i === 0 ? (pulse ? C[6] : WHITE) : C[5]);
            if (i === 0) { p.dot(x - 1, y, C[4], 1); p.dot(x + 1, y, C[3], 1); }
            if (y % 5 === 0) {
              const h = 0.5 + 0.5 * tileFbm(y / 10 + (t / D) * 4, i, 4, 0, o.seed);
              p.glow(x, y, 5 + 4 * h, C[3], 0.1 + 0.22 * h * h);
            }
          }
        }
        if (state === "on" && rand(o.seed, Math.floor(t * 12)) < 0.5) sparkle(p, 0, -3, 4, C[6], C[4], 0.4);
      }
      // the two steel emitters
      for (const [top, dir] of [[-height, 1], [-4, -1]]) {
        for (let j = 0; j < 4; j++)
          for (let x = -7; x < 7; x++) p.px(x, top + j, x === -7 || x === 6 ? H[0] : j === (dir > 0 ? 0 : 3) ? H[1] : j === (dir > 0 ? 3 : 0) ? H[4] : H[2]);
        const lens = state === "off" ? H[3] : C[5];
        p.px(-1, top + (dir > 0 ? 3 : 0), lens);
        p.px(0, top + (dir > 0 ? 3 : 0), state === "on" ? WHITE : lens);
        if (state !== "off") p.glow(0, top + (dir > 0 ? 4 : -1), 7, C[4], 0.5);
      }
    },
  };
}
