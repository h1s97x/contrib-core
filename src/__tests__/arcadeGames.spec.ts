import { expect, it } from "bun:test";
import { boardOf } from "../renderers/games/shared";
import { simulatePacman } from "../renderers/games/pacman/core";
import { simulateSnake } from "../renderers/games/snake/core";
import type { Cell } from "../sources";
import { cellsToGrid } from "../cellsToGrid";

/** 0~4 五档贡献的固定样本，保证能覆盖能量豆与顶级食物。 */
const demoBoard = () => {
  let seed = 20261116;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const cells: Cell[] = [];
  for (let x = 0; x < 53; x++)
    for (let y = 0; y < 7; y++) {
      const level = Math.floor(rand() * 5);
      cells.push({ x, y, date: "", count: level, level });
    }
  return boardOf(cellsToGrid(cells), cells);
};

it("simulates snake deterministically with growth only on top-level food", () => {
  const board = demoBoard();
  const sim = simulateSnake(board);
  expect(JSON.stringify(simulateSnake(board))).toBe(JSON.stringify(sim));

  const topLevel = Math.max(...board.points.map((p) => p.level));
  const initialFood = board.points.filter((p) => p.level > 0).length;
  expect(sim.meals).toBe(sim.eaten.length);
  expect(sim.foodLeft).toBe(initialFood - sim.meals);
  expect(sim.eaten.some((e) => e.grew)).toBe(true);
  expect(
    sim.eaten.filter((e) => e.grew).every((e) => e.level === topLevel),
  ).toBe(true);
  const grew = sim.eaten.filter((e) => e.grew).length;
  expect(sim.length).toBe(Math.min(12, 4 + grew));

  const frames = sim.eaten.map((e) => e.frame);
  expect([...frames].sort((a, b) => a - b)).toEqual(frames);
  expect(new Set(frames).size).toBe(frames.length);

  const lastScore = sim.scoreEvents[sim.scoreEvents.length - 1].score;
  for (const e of sim.eaten) expect(e.frame).toBeLessThan(sim.totalFrames);
  expect(lastScore).toBe(sim.eaten.reduce((n, e) => n + 10 * e.level, 0));

  expect(sim.segmentTracks[0].length).toBeGreaterThan(1);
  for (const w of sim.digestWindows) {
    expect(w.start).toBeGreaterThanOrEqual(0);
    expect(w.end).toBeLessThanOrEqual(sim.totalFrames);
  }
  expect(sim.totalFrames).toBeLessThanOrEqual(110);
});

it("simulates pacman with pellets, power windows and ghost deaths", () => {
  const board = demoBoard();
  const sim = simulatePacman(board);
  expect(JSON.stringify(simulatePacman(board))).toBe(JSON.stringify(sim));

  const initialPellets = board.points.filter((p) => p.level > 0).length;
  expect(sim.pelletsLeft).toBe(initialPellets - sim.eaten.length);
  expect(sim.eaten.some((e) => e.power)).toBe(true);
  expect(sim.powerWindows.length).toBeGreaterThan(0);
  expect(sim.scoreEvents.some((e) => e.label === "POWER!")).toBe(true);
  expect(sim.scoreEvents.some((e) => e.label === "+200")).toBe(true);
  expect(sim.ghosts.map((g) => g.name)).toEqual([
    "Blinky",
    "Pinky",
    "Inky",
    "Clyde",
  ]);
  for (const g of sim.ghosts) {
    expect(g.points[0].frame).toBe(0);
    expect(g.points.every((p) => p.frame <= sim.totalFrames)).toBe(true);
    for (const w of g.dead) {
      expect(w.end - w.start).toBe(7);
      expect(
        sim.powerWindows.some((pw) => w.start >= pw.start && w.start <= pw.end),
      ).toBe(true);
    }
  }
  expect(sim.totalFrames).toBeLessThanOrEqual(160);
  expect(
    sim.eaten.every((e) => e.frame >= 1 && e.frame < sim.totalFrames),
  ).toBe(true);
});
