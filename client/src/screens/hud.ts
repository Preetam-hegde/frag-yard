import { BOUNDS, MOVE, PLAYER } from "../../../shared/src/constants.ts";
import { UI } from "../../../shared/src/theme.ts";
import type { GameEvent, GunId, MatchState, PlayerState } from "../../../shared/src/types.ts";
import { GUNS } from "../../../shared/src/weapons.ts";
import { VIEW } from "../game/camera.ts";
import { byId, setText } from "./dom.ts";

const seconds = (ms: number) => Math.ceil(Math.max(0, ms) / 1000);
const clock = (ms: number) => `${Math.floor(seconds(ms) / 60)}:${String(seconds(ms) % 60).padStart(2, "0")}`;

const healthBar = () => byId("health-meter").closest<HTMLElement>(".vitals")!;

export function hud() {
  const score = byId("match-score");
  const timer = byId("match-clock");
  const health = byId("health");
  const fuel = byId("fuel");
  const ammo = byId("ammo");
  const ammoGun = byId("ammo-gun");
  const ammoCount = byId("ammo-count");
  const ammoExtra = byId("ammo-extra");
  const vitals = healthBar();
  const power = byId("power");
  const take = byId("take");
  const warning = byId("game-warning");
  const feed = byId("kill-feed");
  const healthMeter = byId<HTMLMeterElement>("health-meter");
  const fuelMeter = byId<HTMLMeterElement>("fuel-meter");
  healthMeter.max = PLAYER.maxHp;
  fuelMeter.max = MOVE.fuelMax;
  const kills: { item: HTMLElement; until: number }[] = [];
  return {
    event(event: GameEvent, state: MatchState, now: number) {
      if (event.t !== "death") return;
      const victim = state.players[event.victim]?.name ?? "Pilot";
      const attacker = state.players[event.by]?.name;
      const item = document.createElement("p");
      item.textContent = attacker && event.by !== event.victim
        ? `${attacker} → ${victim} (${event.cause})` : `${victim} died (${event.cause})`;
      feed.prepend(item);
      kills.push({ item, until: now + 5000 });
      if (kills.length > 4) kills.shift()!.item.remove();
    },
    reset() { kills.length = 0; feed.replaceChildren(); },
    draw(state: MatchState, me: PlayerState | undefined, now: number, offer?: GunId) {
      take.hidden = !offer;
      const player = me ?? state.players[state.hostId];
      while (kills.length && kills[0].until <= now) kills.shift()!.item.remove();
      setText(timer, clock(state.timeLeftMs));
      const lead = Object.values(state.players).reduce((best, p) => Math.max(best, p.score), player?.score ?? 0);
      setText(score, state.mode === "tdm" ? `Red ${state.teamScore[0]} / Blue ${state.teamScore[1]}`
        : `Score ${player?.score ?? 0} / Lead ${lead}`);
      if (!player) return;
      healthMeter.value = player.hp;
      fuelMeter.value = player.fuel;
      setText(health, String(Math.ceil(player.hp)));
      setText(fuel, String(Math.floor(player.fuel)));
      vitals.dataset.low = String(player.hp <= 25);
      const gun = player.slots[player.active] ?? player.slots[0];
      const other = player.slots[1] ? player.slots[player.active ? 0 : 1] : null;
      if (offer) setText(take, `E: take ${offer}, drop ${gun.id}`);
      setText(ammoGun, player.reloadMs > 0 ? `${gun.id} reloading` : gun.id);
      setText(ammoCount, `${gun.mag} / ${gun.reserve ?? "∞"}`);
      setText(ammoExtra, `Grenades ${player.grenades}${other ? `\nQ: ${other.id}` : ""}`);
      ammo.dataset.low = String(gun.mag <= GUNS[gun.id].magazine / 4);
      const powers: string[] = [];
      if (player.shieldHp > 0 && player.shieldMs > 0) powers.push(`Shield ${Math.ceil(player.shieldHp)} / ${seconds(player.shieldMs)}s`);
      if (player.overdriveMs > 0) powers.push(`Overdrive ${seconds(player.overdriveMs)}s`);
      if (player.scannerMs > 0) powers.push(`Scanner ${seconds(player.scannerMs)}s`);
      if (player.empCharges > 0) powers.push(`EMP grenades ${player.empCharges}`);
      if (player.empMs > 0) powers.push(`Jetpack disabled ${seconds(player.empMs)}s`);
      power.hidden = powers.length === 0;
      setText(power, powers.join("\n"));
      const message = state.phase !== "playing" ? "" : !player.alive ? `Respawn in ${seconds(player.respawnMs)}s`
        : player.outMs > 0 ? `! Return to the arena (${seconds(BOUNDS.graceMs - player.outMs)}s)` : "";
      warning.hidden = !message;
      setText(warning, message);
    },
  };
}

const labelFont = '800 13px "Barlow Condensed", system-ui, sans-serif';
const labelTextWidth = 88;
const labelTexts = new WeakMap<CanvasRenderingContext2D, Map<string, string>>();
const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : undefined;

function fitLabel(ctx: CanvasRenderingContext2D, prefix: string, name: string): string {
  const title = prefix + name;
  let cache = labelTexts.get(ctx);
  if (!cache) labelTexts.set(ctx, cache = new Map());
  const cached = cache.get(title);
  if (cached !== undefined) return cached;

  let text = title;
  if (ctx.measureText(text).width > labelTextWidth) {
    const parts = graphemes ? Array.from(graphemes.segment(name), part => part.segment) : Array.from(name);
    do {
      parts.pop();
      text = `${prefix}${parts.join("").trimEnd()}…`;
    } while (ctx.measureText(text).width > labelTextWidth && parts.length);
  }
  if (cache.size >= 64) cache.clear();
  cache.set(title, text);
  return text;
}

// Other pilots get a floating name over a thin health line. Your own pilot gets only an arrow:
// your health and fuel are already in the corner of the screen.
export function playerLabel(ctx: CanvasRenderingContext2D, player: Pick<PlayerState, "name" | "team" | "x" | "y" | "hp">, own: boolean): void {
  const x = Math.round(player.x);
  const feet = Math.round(player.y);
  ctx.save();
  ctx.lineJoin = "round";
  if (own) {
    ctx.beginPath();
    ctx.moveTo(x - 6, feet - 51);
    ctx.lineTo(x, feet - 45);
    ctx.lineTo(x + 6, feet - 51);
    ctx.strokeStyle = UI.ink;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = UI.accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else {
    const { name, team } = player;
    ctx.font = labelFont;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const text = fitLabel(ctx, team === 1 ? "R " : team === 2 ? "B " : "", name);
    ctx.strokeStyle = UI.ink;
    ctx.lineWidth = 3;
    ctx.strokeText(text, x, feet - 57);
    ctx.fillStyle = team === 1 ? UI.teamRed : team === 2 ? UI.teamBlue : UI.text;
    ctx.fillText(text, x, feet - 57);
    ctx.fillStyle = UI.ink;
    ctx.fillRect(x - 15, feet - 49, 30, 4);
    ctx.fillStyle = player.hp <= 25 ? UI.danger : UI.good;
    ctx.fillRect(x - 14, feet - 48, Math.round(Math.max(0, Math.min(1, player.hp / PLAYER.maxHp)) * 28), 2);
  }
  ctx.restore();
}

export function scanner(ctx: CanvasRenderingContext2D, state: MatchState, local: PlayerState, x: number, y: number): void {
  if (!local.alive || local.scannerMs <= 0) return;
  const centerX = VIEW.width / 2;
  const centerY = VIEW.height / 2;
  for (const p of Object.values(state.players)) {
    if (!p.alive || p.id === local.id || (local.team && p.team === local.team)) continue;
    const dx = p.x - x - centerX;
    const dy = p.y - PLAYER.height / 2 - y - centerY;
    const edge = Math.max(Math.abs(dx) / (centerX - 28), Math.abs(dy) / (centerY - 47));
      if (Math.abs(dx) <= centerX && Math.abs(dy) <= centerY) continue;
    ctx.save();
    ctx.translate(Math.round(centerX + dx / edge), Math.round(centerY + dy / edge));
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillStyle = UI.ink;
    ctx.fillRect(-8, -7, 16, 14);
    ctx.fillStyle = UI.energy;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -5);
    ctx.lineTo(-4, 5);
    ctx.fill();
    ctx.restore();
  }
}
