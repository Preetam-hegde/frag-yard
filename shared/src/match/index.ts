import { Engine } from "./engine.ts";
import type { InputFrame, MatchEngine, MatchOptions } from "../types.ts";

/** Optional server input, kept outside the shared client-facing MatchEngine contract. */
export interface RewindMatchEngine extends MatchEngine {
  setInput(id: string, input: InputFrame, rewindMs?: number): void;
}

export function createMatch(options: MatchOptions): RewindMatchEngine {
  return new Engine(options);
}
