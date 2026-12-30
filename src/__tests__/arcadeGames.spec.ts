import { expect, it } from "bun:test";
import { boardOf, type Board } from "../renderers/games/shared";
import { simulateBomberman } from "../renderers/games/bomberman/core";
import { bombermanRenderer } from "../renderers/games/bomberman/renderer";
import { simulateBreakout } from "../renderers/games/breakout/core";
import { breakoutRenderer } from "../renderers/games/breakout/renderer";
import {
  GALAGA_MAX_FRAMES,
  simulateGalaga,
} from "../renderers/games/galaga/core";
import { galagaRenderer } from "../renderers/games/galaga/renderer";
import { simulateMinesweeper } from "../renderers/games/minesweeper/core";
import { minesweeperRenderer } from "../renderers/games/minesweeper/renderer";
import { simulatePacman } from "../renderers/games/pacman/core";
import { simulatePuzzleBobble } from "../renderers/games/puzzle-bobble/core";
import { puzzleBobbleRenderer } from "../renderers/games/puzzle-bobble/renderer";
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

it("renders all eight arcade games with dedicated layers", () => {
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
    ["puzzle-bobble", "pbShT", puzzleBobbleRenderer],
    ["bomberman", "bmPlT", bombermanRenderer],
  ] as const) {
    const svg = renderer.createSvg(createRenderContext(grid, cells), options);
    expect(svg).toContain(`${name} arcade`);
    expect(svg).toContain(marker);
    expect(svg).toContain("prefers-reduced-motion");
    expect(svg.length).toBeLessThan(1_800_000);
    const again = renderer.createSvg(createRenderContext(grid, cells), options);
    expect(again).toBe(svg);
  }
});

it("simulates galaga with tiered HP, multi-bullet fire and wave phases", () => {
  const board = demoBoard();
  const sim = simulateGalaga(board);
  expect(JSON.stringify(simulateGalaga(board))).toBe(JSON.stringify(sim));

  const active = board.points.filter((p) => p.level > 0);
  expect(sim.enemyCount).toBe(active.length);
  expect(sim.enemies.length).toBe(sim.enemyCount);
  expect(sim.totalHp).toBe(sim.enemies.reduce((sum, e) => sum + e.tier, 0));
  expect(
    sim.enemies.every((e) => e.tier === Math.min(3, board.levels[e.x][e.y])),
  ).toBe(true);
  for (const e of sim.enemies) {
    expect(e.kind).toBe(
      e.tier === 3 ? "boss" : e.tier === 2 ? "cluster" : "drone",
    );
    expect(e.hitFrames.length).toBeLessThanOrEqual(e.tier);
    for (let i = 1; i < e.hitFrames.length; i++) {
      expect(e.hitFrames[i]).toBeGreaterThan(e.hitFrames[i - 1]);
    }
    const dead = e.hitFrames.length === e.tier;
    expect(e.killFrame === null).toBe(!dead);
    if (dead) expect(e.killFrame).toBe(e.hitFrames[e.tier - 1]);
    expect(e.stages.length).toBeGreaterThan(0);
    for (const stage of e.stages) {
      expect(stage.endFrame).toBeGreaterThan(stage.startFrame);
    }
  }
  const killed = sim.enemies.filter((e) => e.killFrame !== null);
  expect(sim.kills).toBe(killed.length);
  expect(sim.hitCount).toBe(
    sim.enemies.reduce((sum, e) => sum + e.hitFrames.length, 0),
  );
  expect(sim.hitCount).toBeGreaterThan(0);
  expect(sim.bursts.length).toBe(sim.hitCount);
  expect(sim.bursts.filter((b) => b.dead).length).toBe(sim.kills);
  for (const burst of sim.bursts) {
    expect(burst.frame).toBeGreaterThanOrEqual(0);
    expect(burst.frame).toBeLessThan(sim.totalFrames);
    if (burst.dead) {
      expect(burst.lifetime).toBe(6);
      expect(burst.maxRadius).toBe(30);
      expect(burst.particles).toBe(9);
    } else {
      expect(burst.lifetime).toBe(3);
      expect(burst.maxRadius).toBe(12);
      expect(burst.particles).toBe(4);
    }
  }

  const impacted = sim.bullets.filter((b) => b.impactFrame < sim.totalFrames);
  expect(impacted.length).toBe(sim.hitCount);
  expect(sim.bullets.length).toBeGreaterThanOrEqual(sim.hitCount);
  expect(sim.maxConcurrentBullets).toBeGreaterThanOrEqual(2);
  for (const b of sim.bullets) {
    expect(b.column).toBeGreaterThanOrEqual(0);
    expect(b.column).toBeLessThan(board.w);
    expect(b.target).toBe(`${b.column}:${b.row}`);
    expect(board.levels[b.column][b.row]).toBeGreaterThan(0);
    expect(b.spawnFrame).toBeGreaterThanOrEqual(0);
    expect(b.spawnFrame).toBeLessThan(sim.totalFrames);
    expect(b.impactFrame - b.spawnFrame).toBe(5);
  }
  expect(sim.ship[0].frame).toBe(0);
  expect(sim.ship[sim.ship.length - 1].frame).toBe(sim.totalFrames);
  expect(sim.ship.every((p) => p.x >= 0 && p.x <= board.w - 1)).toBe(true);
  for (let i = 1; i < sim.ship.length; i++) {
    expect(sim.ship[i].frame).toBeGreaterThan(sim.ship[i - 1].frame);
  }
  expect(sim.totalFrames).toBeLessThanOrEqual(GALAGA_MAX_FRAMES);
});

it("clears a sparse galaga board and downgrades enemy kind with HP", () => {
  const board: Board = {
    w: 5,
    h: 3,
    levels: [
      [0, 1, 0],
      [2, 0, 1],
      [0, 0, 0],
      [0, 3, 0],
      [1, 0, 0],
    ],
    points: [],
  };
  const sim = simulateGalaga(board);
  expect(sim.enemyCount).toBe(5);
  expect(sim.totalHp).toBe(8);
  expect(sim.kills).toBe(sim.enemyCount);
  expect(sim.enemies.every((e) => e.killFrame !== null)).toBe(true);
  expect(sim.enemies.every((e) => e.hitFrames.length === e.tier)).toBe(true);
  expect(sim.hitCount).toBe(sim.totalHp);
  expect(sim.bursts.length).toBe(sim.totalHp);
  expect(sim.bursts.filter((b) => b.dead).length).toBe(sim.enemyCount);
  expect(sim.totalFrames).toBeLessThan(GALAGA_MAX_FRAMES);

  const boss = sim.enemies.find((e) => e.tier === 3)!;
  expect(boss.stages.map((s) => s.kind)).toEqual(["boss", "cluster", "drone"]);
  expect(boss.stages.map((s) => s.startFrame)).toEqual([
    0,
    boss.hitFrames[0],
    boss.hitFrames[1],
  ]);
  expect(boss.stages.map((s) => s.endFrame)).toEqual(boss.hitFrames);
  const cluster = sim.enemies.find((e) => e.tier === 2)!;
  expect(cluster.stages.map((s) => s.kind)).toEqual(["cluster", "drone"]);
  expect(
    sim.enemies.find((e) => e.tier === 1)!.stages.map((s) => s.kind),
  ).toEqual(["drone"]);

  const lastImpact = Math.max(...sim.bursts.map((b) => b.frame));
  expect(sim.totalFrames).toBe(lastImpact + 6);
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

it("simulates puzzle-bobble with bubble clusters, pops and scoring", () => {
  const board = demoBoard();
  const sim = simulatePuzzleBobble(board);
  expect(JSON.stringify(simulatePuzzleBobble(board))).toBe(JSON.stringify(sim));

  const initialBubbles = board.points.filter((p) => p.level > 0).length;
  expect(sim.bubbles.length).toBe(initialBubbles);
  expect(sim.bubbles.every((b) => b.level === board.levels[b.x][b.y])).toBe(
    true,
  );
  expect(sim.shots.length).toBeGreaterThan(0);
  expect(sim.cleared.length).toBe(sim.clearedCount);
  expect(sim.clearedCount).toBeGreaterThan(0);

  const clearedKeys = new Set<string>();
  for (const c of sim.cleared) {
    const k = `${c.x}:${c.y}`;
    expect(clearedKeys.has(k)).toBe(false);
    clearedKeys.add(k);
    expect(c.level).toBe(board.levels[c.x][c.y]);
    expect(c.frame).toBeGreaterThan(0);
    expect(c.frame).toBeLessThan(sim.totalFrames);
  }

  for (const s of sim.shots) {
    expect(s.clusterSize).toBeGreaterThanOrEqual(2);
    expect(s.cleared.length).toBe(s.clusterSize + s.dropped);
    expect(s.cleared.filter((c) => c.drop).length).toBe(s.dropped);
    expect(
      s.cleared.some((c) => c.x === s.targetX && c.y === s.targetY && !c.drop),
    ).toBe(true);
    expect(s.color).toBe(board.levels[s.targetX][s.targetY]);
    expect(s.spawnFrame).toBeGreaterThan(0);
    expect(s.endFrame).toBeGreaterThan(s.spawnFrame);
    expect(s.track[0].frame).toBe(s.spawnFrame);
    expect(s.track[s.track.length - 1].frame).toBe(s.endFrame);
    for (let i = 1; i < s.track.length; i++) {
      expect(s.track[i].frame).toBe(s.track[i - 1].frame + 1);
      expect(s.track[i].y).toBeLessThanOrEqual(s.track[i - 1].y);
    }
    expect(s.track[s.track.length - 1].y).toBeCloseTo(s.targetY, 6);
    expect(s.track[s.track.length - 1].x).toBeCloseTo(s.targetX, 6);
  }

  const frames = sim.shots.map((s) => s.endFrame);
  expect([...frames].sort((a, b) => a - b)).toEqual(frames);
  expect(new Set(frames).size).toBe(frames.length);
  expect(sim.scoreEvents.length).toBe(sim.shots.length);
  expect(sim.score).toBe(sim.scoreEvents.reduce((sum, e) => sum + e.points, 0));
  expect(sim.score).toBe(sim.cleared.reduce((sum, c) => sum + 10 * c.level, 0));
  expect(sim.scoreEvents[sim.scoreEvents.length - 1].score).toBe(sim.score);
  expect(sim.drops.length).toBe(sim.cleared.filter((c) => c.drop).length);
  expect(sim.drops.every((d) => d.frame < sim.totalFrames)).toBe(true);
  expect(sim.shooter[0].frame).toBe(0);
  expect(sim.shooter[sim.shooter.length - 1].frame).toBe(sim.totalFrames - 10);
  expect(sim.shooter.every((p) => p.x >= 0 && p.x <= board.w - 1)).toBe(true);
  expect(sim.totalFrames).toBeLessThanOrEqual(150);
});

it("simulates bomberman with bombs, cross blasts, chain reactions and scoring", () => {
  const board = demoBoard();
  const sim = simulateBomberman(board);
  expect(JSON.stringify(simulateBomberman(board))).toBe(JSON.stringify(sim));

  expect(sim.bombCount).toBe(sim.bombs.length);
  expect(sim.bombCount).toBeGreaterThan(0);
  expect(sim.explosions.length).toBe(sim.bombs.length);
  expect(sim.cleared.length).toBe(sim.clearedCount);
  expect(sim.clearedCount).toBeGreaterThan(0);
  expect(sim.chainCount).toBe(
    sim.explosions.filter((e) => e.chainDepth > 0).length,
  );
  expect(sim.chainCount).toBeGreaterThan(0);

  const clearedKeys = new Set<string>();
  for (const c of sim.cleared) {
    const k = `${c.x}:${c.y}`;
    expect(clearedKeys.has(k)).toBe(false);
    clearedKeys.add(k);
    expect(c.level).toBe(board.levels[c.x][c.y]);
    expect(c.frame).toBeGreaterThan(0);
    expect(c.frame).toBeLessThan(sim.totalFrames);
  }

  for (const b of sim.bombs) {
    expect(b.placeFrame).toBeGreaterThan(0);
    expect(b.explodeFrame).toBeGreaterThan(b.placeFrame);
    expect(b.explodeFrame).toBeLessThanOrEqual(140);
  }
  for (const e of sim.explosions) {
    expect(e.frame).toBeGreaterThan(0);
    expect(e.frame).toBeLessThan(sim.totalFrames);
    expect(e.radius).toBe(2);
    expect(e.points).toBe(e.cleared.reduce((sum, c) => sum + 10 * c.level, 0));
    expect(e.cleared.length).toBeLessThanOrEqual(1 + e.radius * 4);
    for (const c of e.cleared) {
      const sameAxis = c.x === e.x || c.y === e.y;
      const dist = Math.abs(c.x - e.x) + Math.abs(c.y - e.y);
      expect(sameAxis && dist <= e.radius).toBe(true);
    }
  }

  expect(sim.scoreEvents.length).toBe(sim.explosions.length);
  expect(sim.score).toBe(sim.explosions.reduce((sum, e) => sum + e.points, 0));
  expect(sim.score).toBe(sim.cleared.reduce((sum, c) => sum + 10 * c.level, 0));
  expect(sim.scoreEvents[sim.scoreEvents.length - 1].score).toBe(sim.score);
  const scoreFrames = sim.scoreEvents.map((e) => e.frame);
  expect([...scoreFrames].sort((a, b) => a - b)).toEqual(scoreFrames);

  const playerAt = (frame: number) => {
    let cur = sim.player[0];
    for (const p of sim.player) {
      if (p.frame <= frame) cur = p;
      else break;
    }
    return cur;
  };
  for (const e of sim.explosions) {
    const p = playerAt(e.frame);
    const inBlast =
      (p.x === e.x && Math.abs(p.y - e.y) <= e.radius) ||
      (p.y === e.y && Math.abs(p.x - e.x) <= e.radius);
    expect(inBlast).toBe(false);
  }

  expect(sim.player[0].frame).toBe(0);
  expect(sim.player[sim.player.length - 1].frame).toBe(sim.totalFrames - 10);
  for (let i = 1; i < sim.player.length; i++) {
    expect(sim.player[i].frame).toBeGreaterThan(sim.player[i - 1].frame);
    const step =
      Math.abs(sim.player[i].x - sim.player[i - 1].x) +
      Math.abs(sim.player[i].y - sim.player[i - 1].y);
    expect(step).toBeLessThanOrEqual(1);
  }
  expect(sim.totalFrames).toBeLessThanOrEqual(150);
});
