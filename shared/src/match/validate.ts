import { CHAT, NAME } from "../constants.ts";
import { sanitizeCosmetics } from "../cosmetics.ts";
import type { CreateOptions, JoinOptions } from "../protocol.ts";
import type { Command, InputFrame, ModeId, Profile } from "../types.ts";

const buttons = ["left", "right", "up", "down", "fire", "reload", "grenade", "melee", "swap", "take"] as const;

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null) return null;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null ? value as Record<string, unknown> : null;
}

function exact(obj: Record<string, unknown>, ...keys: string[]): boolean {
  return Reflect.ownKeys(obj).length === keys.length && keys.every((key) => Object.hasOwn(obj, key));
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function validateInput(value: unknown): InputFrame | null {
  const obj = record(value);
  if (!obj || !exact(obj, "seq", "aim", ...buttons)
      || !finite(obj.seq) || !Number.isSafeInteger(obj.seq) || obj.seq < 0
      || !finite(obj.aim) || buttons.some((button) => typeof obj[button] !== "boolean")) return null;
  return {
    seq: obj.seq, aim: obj.aim,
    left: obj.left as boolean, right: obj.right as boolean, up: obj.up as boolean, down: obj.down as boolean,
    fire: obj.fire as boolean, reload: obj.reload as boolean, grenade: obj.grenade as boolean,
    melee: obj.melee as boolean, swap: obj.swap as boolean, take: obj.take as boolean,
  };
}

export function idleInput(seq = -1, aim = 0): InputFrame {
  return { seq, aim, left: false, right: false, up: false, down: false, fire: false,
    reload: false, grenade: false, melee: false, swap: false, take: false };
}

function isMode(mode: unknown): mode is ModeId {
  return mode === "dm" || mode === "tdm";
}

export function validateCommand(value: unknown): Command | null {
  const obj = record(value);
  if (!obj) return null;
  switch (obj.kind) {
    case "start":
      return exact(obj, "kind") ? { kind: obj.kind } : null;
    case "ready":
      return exact(obj, "kind", "value") && typeof obj.value === "boolean"
        ? { kind: obj.kind, value: obj.value } : null;
    case "setMode":
      return exact(obj, "kind", "mode") && isMode(obj.mode) ? { kind: obj.kind, mode: obj.mode } : null;
    case "setMap":
      return exact(obj, "kind", "mapId") && typeof obj.mapId === "string"
        ? { kind: obj.kind, mapId: obj.mapId } : null;
    case "setTeam":
      return exact(obj, "kind", "team") && (obj.team === 1 || obj.team === 2)
        ? { kind: obj.kind, team: obj.team } : null;
    case "setCosmetics":
      return exact(obj, "kind", "cosmetics") && record(obj.cosmetics)
        ? { kind: obj.kind, cosmetics: sanitizeCosmetics(obj.cosmetics) } : null;
    default:
      return null;
  }
}

export function validateProfile(value: unknown): Profile | null {
  const obj = record(value);
  if (!obj || typeof obj.name !== "string") return null;
  const printable = obj.name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim();
  const name = Array.from(printable).slice(0, NAME.max).join("").trimEnd();
  if (Array.from(name).length < NAME.min) return null;
  return { name, cosmetics: sanitizeCosmetics(record(obj.cosmetics)) };
}

export function validateCreateOptions(value: unknown): CreateOptions | null {
  const obj = record(value);
  if (!obj || !isMode(obj.mode) || typeof obj.mapId !== "string" || typeof obj.public !== "boolean") return null;
  const profile = validateProfile(obj.profile);
  return profile ? { profile, mode: obj.mode, mapId: obj.mapId, public: obj.public } : null;
}

export function validateJoinOptions(value: unknown): JoinOptions | null {
  const profile = validateProfile(record(value)?.profile);
  return profile ? { profile } : null;
}

export function validateChat(value: unknown): { text: string } | null {
  const obj = record(value);
  if (!obj || !exact(obj, "text") || typeof obj.text !== "string") return null;
  const text = Array.from(obj.text.trim()).slice(0, CHAT.maxLength).join("");
  return text ? { text } : null;
}

export function validatePing(value: unknown): { sent: number } | null {
  const obj = record(value);
  return obj && exact(obj, "sent") && finite(obj.sent) ? { sent: obj.sent } : null;
}
