import { expect, it } from "bun:test";
import { boardOf } from "../renderers/games/shared";
import { simulateBreakout } from "../renderers/games/breakout/core";
import { breakoutRenderer } from "../renderers/games/breakout/renderer";
import { simulatePacman } from "../renderers/games/pacman/core";
import { simulateSnake } from "../renderers/games/snake/core";
import { simulateTetris } from "../renderers/games/tetris/core";
import { tetrisRenderer } from "../renderers/games/tetris/renderer";
import { parseEntry } from "../outputsOptions";
import { createRenderContext } from "../renderers";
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

it("simulates breakout with multi-hit bricks, paddle bounces and scoring", () => {
  const board = demoBoard();
  const sim = simulateBreakout(board);
  expect(JSON.stringify(simulateBreakout(board))).toBe(JSON.stringify(sim));

  const initialBricks = board.points.filter((p) => p.level > 0).length;
  expect(sim.brickCount).toBe(initialBricks);
  expect(sim.bricksLeft).toBeLessThanOrEqual(initialBricks);
  expect(sim.hits.length).toBe(sim.hitsCount);
  expect(sim.scoreEvents.length).toBe(sim.hits.length);
  expect(sim.score).toBe(sim.hits.reduce((n, hit) => n + hit.points, 0));
  const cleared = sim.hits.filter((hit) => hit.to === 0).length;
  expect(sim.bricksLeft).toBe(initialBricks - cleared);
  expect(sim.hits.every((hit) => hit.to === Math.max(0, hit.from - 1))).toBe(
    true,
  );
  expect(sim.hits.every((hit) => hit.points === 10 * hit.from)).toBe(true);
  expect(sim.hits.some((hit) => hit.to > 0)).toBe(true);
  const frames = sim.hits.map((hit) => hit.frame);
  expect([...frames].sort((a, b) => a - b)).toEqual(frames);
  expect(sim.ball.length).toBe(sim.paddle.length);
  expect(sim.ball[sim.ball.length - 1].frame).toBe(sim.totalFrames);
  expect(sim.totalFrames).toBeLessThanOrEqual(160);
  expect(sim.ball.every((p) => p.x >= 0 && p.x <= board.w)).toBe(true);
});

it("simulates tetris with falling pieces, clears and scoring", () => {
  const board = demoBoard();
  const sim = simulateTetris(board);
  expect(JSON.stringify(simulateTetris(board))).toBe(JSON.stringify(sim));

  expect(sim.pieces.length).toBe(sim.pieceCount);
  expect(sim.pieces.length).toBeGreaterThan(1);
  expect(sim.clearEvents.length).toBeGreaterThan(0);
  expect(sim.clearedContributions).toBeGreaterThan(0);
  const cleared = sim.clearEvents.reduce(
    (n, e) => n + e.cells.filter((c) => c.kind === "contribution").length,
    0,
  );
  expect(cleared).toBe(sim.clearedContributions);
  const last = sim.scoreEvents[sim.scoreEvents.length - 1];
  expect(sim.score).toBe(last.score);
  expect(sim.score).toBe(sim.clearEvents.reduce((n, e) => n + e.points, 0));
  for (const e of sim.clearEvents) {
    expect(e.runs.length).toBeGreaterThan(0);
    for (const run of e.runs)
      expect(run.to - run.from + 1).toBeGreaterThanOrEqual(5);
    expect(e.frame).toBeLessThan(sim.totalFrames);
  }
  for (const piece of sim.pieces) {
    expect(piece.tracks.length).toBe(4);
    expect(piece.landFrame).toBeGreaterThanOrEqual(piece.spawnFrame);
    for (const track of piece.tracks) {
      expect(track.length).toBeGreaterThan(0);
      expect(track[track.length - 1].frame).toBeLessThanOrEqual(
        sim.totalFrames,
      );
    }
  }
  expect(sim.fadeStart).toBeLessThanOrEqual(sim.totalFrames);
  expect(sim.totalFrames).toBeLessThanOrEqual(142);
});

it("renders breakout and tetris with their dedicated arcade layers", () => {
  const cells: Cell[] = [];
  let seed = 99;
  for (let x = 0; x < 53; x++)
    for (let y = 0; y < 7; y++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const level = seed % 5;
      cells.push({ x, y, date: "", count: level, level });
    }
  const grid = cellsToGrid(cells);
  const options = {
    drawOptions: parseEntry("out.svg?game=breakout")!.drawOptions,
    animationOptions: { stepDurationMs: 100 },
    paletteName: "github-light",
  };
  for (const [name, marker, renderer] of [
    ["breakout", "bkBallT", breakoutRenderer],
    ["tetris", "ttFrame", tetrisRenderer],
  ] as const) {
    const svg = renderer.createSvg(createRenderContext(grid, cells), options);
    expect(svg).toContain(`${name} arcade`);
    expect(svg).toContain(marker);
    expect(svg).toContain("prefers-reduced-motion");
    expect(svg.length).toBeLessThan(200_000);
    const again = renderer.createSvg(createRenderContext(grid, cells), options);
    expect(again).toBe(svg);
  }
});
