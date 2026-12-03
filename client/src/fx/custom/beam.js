// Tractor beam column of any height, written with the pixelfx painter. The look (bright edges,
// rings climbing the beam, motes hauled upward) follows pixelfx's scifi/tractor-beam (MIT, Patch
// and Hugo Duprez), which is a fixed cone and cannot be stretched to a map column.
import { fit, rand, WHITE, TAU } from "../pixelfx/src/core/index.js";

const PAD = 12;

export function beam(width, height, palette) {
  const meta = {
    size: [width + PAD * 2, height + PAD * 2], origin: [PAD + Math.floor(width / 2), height + PAD],
    duration: 2, loop: true, fps: 20, options: { palette, seed: 5 },
  };
  const half = Math.floor(width / 2);
  return {
    meta,
    draw(p, t, o) {
      const C = fit(o.palette, 8), phase = t / meta.duration;
      for (let y = -height; y < 0; y++) {
        for (let x = -half; x < half; x++) {
          const edge = Math.abs(x + 0.5) / half;
          if (edge > 0.82) p.blend(x + 0.5, y + 0.5, C[5], 0.55);
          else p.blend(x + 0.5, y + 0.5, C[3], 0.1 + 0.14 * edge);
        }
        if ((y & 7) === 0) p.glow(0, y, half + 6, C[3], 0.06);
      }
      // rings climbing: the far half dim, the near half bright
      const rings = Math.max(2, Math.floor(height / 40));
      for (let i = 0; i < rings; i++) {
        const y = -height * ((phase + i / rings) % 1);
        for (let a = 0; a < TAU; a += 0.12) p.dot(Math.cos(a) * (half - 1), y + Math.sin(a) * 3, Math.sin(a) > 0 ? C[6] : C[4], Math.sin(a) > 0 ? 0.95 : 0.45);
      }
      // motes hauled upward, quickening
      for (let i = 0; i < Math.floor(height / 7); i++) {
        const k = (phase * 2 + rand(o.seed, i)) % 1;
        const x = (rand(o.seed, i, 1) * 2 - 1) * (half - 3), y = -height * k * k;
        p.px(x, y, k > 0.6 ? WHITE : C[6]);
        p.px(x, y + 1, C[4]);
      }
      p.glow(0, -2, half + 8, C[5], 0.3);
    },
  };
}
