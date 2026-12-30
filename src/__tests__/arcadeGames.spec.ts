import { expect, it } from "bun:test";
import { boardOf } from "../renderers/games/shared";
import { simulateBreakout } from "../renderers/games/breakout/core";
import { breakoutRenderer } from "../renderers/games/breakout/renderer";
import { simulateGalaga } from "../renderers/games/galaga/core";
import { galagaRenderer } from "../renderers/games/galaga/renderer";
import { simulateMinesweeper } from "../renderers/games/minesweeper/core";
import { minesweeperRenderer } from "../renderers/games/minesweeper/renderer";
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

it("renders breakout, tetris, galaga and minesweeper with dedicated arcade layers", () => {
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
    ["galaga", "glShipT", galagaRenderer],
    ["minesweeper", "msFrame", minesweeperRenderer],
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

it("simulates galaga with formation enemies, lasers and explosions", () => {
  const board = demoBoard();
  const sim = simulateGalaga(board);
  expect(JSON.stringify(simulateGalaga(board))).toBe(JSON.stringify(sim));

  expect(sim.enemyCount).toBe(sim.enemies.length);
  expect(sim.enemyCount).toBeGreaterThan(0);
  expect(sim.columns.length).toBeLessThanOrEqual(10);
  expect(
    sim.enemies.every(
      (e) => sim.columns.includes(e.x) && board.levels[e.x][e.y] >= 1,
    ),
  ).toBe(true);
  expect(sim.enemies.every((e) => e.points === 10 * e.level)).toBe(true);
  const killed = sim.enemies.filter((e) => !e.alive);
  expect(killed.length).toBe(sim.kills);
  expect(sim.explosions.length).toBe(sim.kills);
  expect(sim.kills).toBeGreaterThan(0);
  for (const e of sim.enemies) {
    if (e.hitFrame === null) expect(e.alive).toBe(true);
    else {
      expect(e.alive).toBe(false);
      expect(e.hitFrame).toBeGreaterThan(0);
      expect(e.hitFrame).toBeLessThan(sim.totalFrames);
    }
  }
  expect(sim.score).toBe(sim.scoreEvents.reduce((sum, e) => sum + e.points, 0));
  expect(sim.score).toBe(sim.explosions.reduce((sum, e) => sum + e.points, 0));
  expect(sim.scoreEvents[sim.scoreEvents.length - 1].score).toBe(sim.score);
  const killFrames = sim.explosions.map((e) => e.frame);
  expect([...killFrames].sort((a, b) => a - b)).toEqual(killFrames);

  expect(sim.bullets.length).toBeGreaterThan(0);
  for (const b of sim.bullets) {
    expect(sim.columns).toContain(b.x);
    expect(b.spawnFrame).toBeGreaterThanOrEqual(1);
    expect(b.endFrame).toBeGreaterThan(b.spawnFrame);
    expect(b.track[0].frame).toBe(b.spawnFrame);
    expect(b.track[b.track.length - 1].frame).toBeLessThanOrEqual(
      Math.min(140, sim.totalFrames - 10),
    );
    for (let i = 1; i < b.track.length; i++) {
      expect(b.track[i].frame).toBeGreaterThan(b.track[i - 1].frame);
      expect(b.track[i].y).toBeLessThanOrEqual(b.track[i - 1].y);
    }
  }
  expect(sim.ship[0].frame).toBe(0);
  expect(sim.ship[sim.ship.length - 1].frame).toBe(sim.totalFrames - 10);
  expect(sim.ship.every((p) => p.x >= 0 && p.x <= board.w - 1)).toBe(true);
  expect(sim.totalFrames).toBeLessThanOrEqual(150);
});

it("simulates minesweeper with mines, flood reveals, flags and scoring", () => {
  const board = demoBoard();
  const sim = simulateMinesweeper(board);
  expect(JSON.stringify(simulateMinesweeper(board))).toBe(JSON.stringify(sim));

  expect(sim.mineCount).toBe(sim.mines.length);
  expect(sim.mineCount).toBeGreaterThan(0);
  expect(sim.mineCount).toBeLessThanOrEqual(36);
  const mineKeys = new Set(sim.mines.map((m) => `${m.x}:${m.y}`));
  for (const m of sim.mines) expect(m.level).toBe(board.levels[m.x][m.y]);

  const startX = Math.floor(board.w / 2);
  const startY = Math.floor(board.h / 2);
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++)
      expect(mineKeys.has(`${startX + dx}:${startY + dy}`)).toBe(false);
  expect(
    sim.reveals.some(
      (r) =>
        r.x === startX && r.y === startY && r.frame === 0 && r.number === 0,
    ),
  ).toBe(true);
  expect(sim.reveals.every((r) => !mineKeys.has(`${r.x}:${r.y}`))).toBe(true);
  expect(sim.flags.every((f) => mineKeys.has(`${f.x}:${f.y}`))).toBe(true);
  expect(sim.flags.length).toBeGreaterThan(0);
  expect(sim.revealedCount).toBe(sim.reveals.length);
  expect(sim.flaggedCount).toBe(sim.flags.length);
  expect(sim.reveals.length + sim.flags.length).toBeLessThanOrEqual(
    board.w * board.h,
  );

  for (const r of sim.reveals.slice(0, 40)) {
    let count = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (mineKeys.has(`${r.x + dx}:${r.y + dy}`)) count++;
      }
    expect(r.number).toBe(count);
  }

  const frames = sim.actions.map((a) => a.frame);
  expect(frames[0]).toBe(0);
  expect([...frames].sort((a, b) => a - b)).toEqual(frames);
  expect(new Set(frames).size).toBe(frames.length);
  expect(sim.score).toBe(sim.actions.reduce((sum, a) => sum + a.points, 0));
  expect(sim.scoreEvents.length).toBe(sim.actions.length);
  expect(sim.scoreEvents[sim.scoreEvents.length - 1].score).toBe(sim.score);
  expect(sim.cursor.length).toBe(sim.actions.length);
  expect(sim.cursor[0].frame).toBe(0);
  expect(sim.cursor[sim.cursor.length - 1].frame).toBe(sim.totalFrames - 10);
  expect(sim.cursor.every((c, i) => c.frame === i)).toBe(true);
  expect(sim.actions.every((a) => a.frame < sim.totalFrames)).toBe(true);
  expect(sim.totalFrames).toBeLessThanOrEqual(150);
});
