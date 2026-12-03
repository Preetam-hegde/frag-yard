import assert from "node:assert/strict";
import { test } from "node:test";
import { PLAYER } from "../../shared/src/constants.ts";
import { UI } from "../../shared/src/theme.ts";
import { playerLabel } from "../src/screens/hud.ts";

const segmenter = new Intl.Segmenter();
const pilot = { name: "Pilot", team: 0 as const, x: 200, y: 180, hp: PLAYER.maxHp };

function recordCanvas() {
  const text: { value: string; color: string; font: string; maxWidth: number | undefined }[] = [];
  const rects: { x: number; y: number; width: number; height: number; color: string }[] = [];
  const paths: number[][][] = [];
  let path: number[][] = [];
  const outlined: { value: string; color: string }[] = [];
  let measured = 0;
  const context = {
    strokeStyle: "", lineWidth: 1, lineJoin: "",
    save() {}, restore() {},
    stroke() { if (path.length && !paths.includes(path)) paths.push(path); },
    strokeText(value: string) { outlined.push({ value, color: this.strokeStyle }); },
    fillStyle: "", font: "", textAlign: "", textBaseline: "",
    measureText(value: string) {
      measured++;
      const width = Array.from(segmenter.segment(value)).reduce(
        (total, { segment }) => total + (segment === "👩🏽‍🚀" ? 24 : 8), 0);
      return { width };
    },
    fillRect(x: number, y: number, width: number, height: number) {
      rects.push({ x, y, width, height, color: this.fillStyle });
    },
    fillText(value: string, _x: number, _y: number, maxWidth?: number) {
      text.push({ value, font: this.font, color: this.fillStyle, maxWidth });
    },
    beginPath() { path = []; },
    moveTo(x: number, y: number) { path.push([x, y]); },
    lineTo(x: number, y: number) { path.push([x, y]); },
  };
  return { ctx: context as unknown as CanvasRenderingContext2D, text, outlined, rects, paths, measures: () => measured };
}

test("pilot labels float a literal, uncompressed name over a health line with no backing plate", () => {
  const canvas = recordCanvas();
  playerLabel(canvas.ctx, { ...pilot, name: "<b>" }, false);
  assert.deepEqual(canvas.text, [{ value: "<b>", color: UI.text, font: '800 13px "Barlow Condensed", system-ui, sans-serif', maxWidth: undefined }]);
  assert.deepEqual(canvas.outlined, [{ value: "<b>", color: UI.ink }]);
  assert.deepEqual(canvas.paths, []);
  assert.deepEqual(canvas.rects, [
    { x: 185, y: 131, width: 30, height: 4, color: UI.ink },
    { x: 186, y: 132, width: 28, height: 2, color: UI.good },
  ]);
});

test("long pilot names stop at a grapheme boundary, with measured names reused across frames", () => {
  const canvas = recordCanvas();
  const long = { ...pilot, name: "WWWWWWWW👩🏽‍🚀XYZ" };
  playerLabel(canvas.ctx, long, false);
  assert.equal(canvas.text[0].value, "WWWWWWWW…");
  const measured = canvas.measures();
  playerLabel(canvas.ctx, { ...long, x: 251, hp: 18 }, false);
  assert.equal(canvas.measures(), measured);
  assert.equal(canvas.text[1].value, canvas.text[0].value);
  playerLabel(canvas.ctx, { ...pilot, name: "WWWWWWWWWWW", team: 2 }, false);
  assert.equal(canvas.text[2].value, "B WWWWWWWW…");
});

test("team identity colors the name and low or overfull health stays inside the line", () => {
  const canvas = recordCanvas();
  playerLabel(canvas.ctx, { ...pilot, team: 1, hp: 25 }, false);
  assert.equal(canvas.text[0].value, "R Pilot");
  assert.equal(canvas.text[0].color, UI.teamRed);
  assert.deepEqual(canvas.rects.at(-1), { x: 186, y: 132, width: Math.round(25 / PLAYER.maxHp * 28), height: 2, color: UI.danger });
  playerLabel(canvas.ctx, { ...pilot, hp: PLAYER.maxHp + 10 }, false);
  assert.equal(canvas.rects.at(-1)?.width, 28);
});

test("your own pilot gets only an arrow, with no name or bars", () => {
  const canvas = recordCanvas();
  playerLabel(canvas.ctx, pilot, true);
  assert.deepEqual(canvas.text, []);
  assert.deepEqual(canvas.rects, []);
  assert.deepEqual(canvas.paths, [[[194, 129], [200, 135], [206, 129]]]);
});
