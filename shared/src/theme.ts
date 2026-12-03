// Frozen contract. UI is the arcade-cabinet palette (DESIGN.md); RAMPS colour the effects and maps.

export const UI = {
  ink: "#0c0c10",
  panel: "#33333f",
  edge: "#5a5a6b",
  text: "#f4f2ee",
  muted: "#bdbdcb",
  accent: "#ff6a1f",
  accentDark: "#9a3303",
  energy: "#2fd6e8",
  danger: "#ff4b32",
  good: "#9ccf4a",
  gold: "#ffc43d",
  teamRed: "#ff7461",
  teamBlue: "#6cb8ff",
  machine: "#25252e",
  card: "#f4f2ee",
} as const;

/** Colour ramps, dark to light, for pixelfx `palette` options (it resamples to any length). */
export const RAMPS = {
  orange: ["#160a1f", "#460c1f", "#7d230e", "#9b3813", "#c45b1e", "#e0802f", "#ffc46b", "#fff1d6"],
  gold:   ["#160a1f", "#4a2410", "#7a4412", "#a56a12", "#cf9f2e", "#ffd35c", "#ffe9a0", "#fffbe6"],
  cyan:   ["#160a1f", "#0f2a4a", "#12506e", "#117a96", "#1fa8bf", "#2fd6e8", "#9ff6ff", "#f0ffff"],
  red:    ["#160a1f", "#430a1a", "#781323", "#a11f2b", "#cf3434", "#f2635a", "#ffab9a", "#ffeae4"],
  green:  ["#160a1f", "#172d16", "#31551c", "#4a7a24", "#6ea32f", "#9ccf4a", "#d4f58e", "#f6ffe2"],
  violet: ["#160a1f", "#2d1345", "#532872", "#74399a", "#9a54c2", "#c183e0", "#e6bdfa", "#fbf0ff"],
} as const;
