import { expect, it } from "bun:test";
import { boardOf, type Board } from "../renderers/games/shared";
import { simulateBomberman } from "../renderers/games/bomberman/core";
import { bombermanRenderer } from "../renderers/games/bomberman/renderer";
import { simulateBreakout } from "../renderers/games/breakout/core";
import { breakoutRenderer } from "../renderers/games/breakout/renderer";
import {
  SPACE_INVADERS_MAX_FRAMES,
  simulateSpaceInvaders,
} from "../renderers/games/space-invaders/core";
import { spaceInvadersRenderer } from "../renderers/games/space-invaders/renderer";
import {
  MS_END_HOLD,
  MS_MAX_MOVE_FRAMES,
  MS_MS_PER_FRAME,
  simulateMinesweeper,
} from "../renderers/games/minesweeper/core";
import { minesweeperRenderer } from "../renderers/games/minesweeper/renderer";
import {
  PACMAN_HEIGHT,
  PACMAN_WIDTH,
  pacmanNeighbors,
  pacmanWallsAt,
  simulatePacman,
} from "../renderers/games/pacman/core";
import { pacmanRenderer } from "../renderers/games/pacman/renderer";
import {
  PB_BURST_FRAMES,
  PB_COLORS,
  PB_MAX_FRAMES,
  PB_POP_MIN,
  simulatePuzzleBobble,
} from "../renderers/games/puzzle-bobble/core";
import { puzzleBobbleRenderer } from "../renderers/games/puzzle-bobble/renderer";
import {
  TT_CLEAR_FLASH_FRAMES,
  TT_END_HOLD_FRAMES,
  TT_FADE_FRAMES,
  TT_LINE_LENGTH,
  TT_LEVEL_POINTS,
  simulateTetris,
} from "../renderers/games/tetris/core";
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

const referencePacmanCells = (): Cell[] => {
  const rows = [
    "10000001011111010101100001000001121111100101101000000",
    "00000000011100111301110001101111111111111111111100104",
    "10000010111111111201111111100111111111011111111011114",
    "00000010111111112111111111101111111111111111111011104",
    "10000010110111112111111001101111111111101111111011000",
    "00000010111111112111100001111111111111111100110001100",
    "00000010111110100112010000000011111100111101010000000",
  ];
  const cells: Cell[] = [];
  for (let x = 0; x < PACMAN_WIDTH; x++)
    for (let y = 0; y < PACMAN_HEIGHT; y++) {
      const level = Number(rows[y]![x]);
      cells.push({ x, y, date: "", count: level, level });
    }
  return cells;
};

const referencePacmanBoard = () => {
  const cells = referencePacmanCells();
  return boardOf(cellsToGrid(cells), cells);
};

const pacmanAdjacent = (
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
) => pacmanNeighbors(fromX, fromY).some((p) => p.x === toX && p.y === toY);

it("simulates pacman with true walls, all pellets, power and eyes states", () => {
  const board = referencePacmanBoard();
  const sim = simulatePacman(board);
  expect(JSON.stringify(simulatePacman(board))).toBe(JSON.stringify(sim));

  expect(sim.pelletCount).toBe(239);
  expect(sim.pelletsLeft).toBe(0);
  expect(sim.eaten.length).toBe(239);
  expect(
    sim.eaten.every((e) => e.frame >= 1 && e.frame < sim.totalFrames),
  ).toBe(true);
  expect(sim.eaten.filter((e) => e.power).length).toBe(3);
  expect(sim.eaten.every((e) => e.power === e.level >= 4)).toBe(true);
  expect(sim.powerWindows.length).toBeGreaterThan(0);
  expect(
    sim.powerWindows.every((w) => w.end - w.start > 0 && w.end - w.start <= 15),
  ).toBe(true);
  expect(sim.powerWindows.some((w) => w.end - w.start === 15)).toBe(true);
  expect(sim.hurtWindows.length).toBe(sim.powerWindows.length);
  expect(
    sim.hurtWindows.every((w) => w.end - w.start > 0 && w.end - w.start <= 15),
  ).toBe(true);
  expect(sim.deaths.length).toBe(sim.hits);
  expect(sim.deaths.length).toBeGreaterThan(0);
  expect(sim.deaths.every((w) => w.end - w.start === 10)).toBe(true);
  expect(sim.pac.some((p) => p.fill === "dead")).toBe(true);
  expect(sim.pac.some((p) => p.fill === "hurt")).toBe(true);

  expect(sim.scoreEvents.some((e) => e.label === "POWER!")).toBe(true);
  expect(sim.scoreEvents.some((e) => e.label === "+200")).toBe(true);
  expect(sim.ghostEaten).toBeGreaterThan(0);
  expect(sim.ghosts.map((g) => g.name)).toEqual([
    "Blinky",
    "Inky",
    "Pinky",
    "Clyde",
  ]);
  for (const g of sim.ghosts) {
    expect(g.points.length).toBe(sim.totalFrames + 1);
    expect(g.points[0]!.frame).toBe(0);
    expect(g.points.every((p, i) => p.frame === i)).toBe(true);
    expect(g.points.some((p) => p.mode === "scared")).toBe(true);
  }
  expect(
    sim.ghosts.filter((g) => g.points.some((p) => p.mode === "house")).length,
  ).toBeGreaterThanOrEqual(3);
  expect(sim.ghosts.some((g) => g.points.some((p) => p.mode === "eyes"))).toBe(
    true,
  );
  expect(sim.pac.length).toBe(sim.totalFrames + 1);
  expect(sim.pac.every((p, i) => p.frame === i)).toBe(true);
  expect(sim.totalFrames).toBeGreaterThanOrEqual(1200);
  expect(sim.totalFrames).toBeLessThanOrEqual(1500);
});

it("keeps pacman and ghosts inside the connected 59-segment maze", () => {
  const sim = simulatePacman(referencePacmanBoard());
  expect(sim.maze).toEqual({ wallCount: 59, connected: true, deadEnds: 0 });

  const walls = pacmanWallsAt(24);
  expect(walls.length).toBe(59);
  expect(new Set(walls.map((w) => w.id)).size).toBe(59);
  expect(walls.filter((w) => w.kind === "h").length).toBe(33);
  expect(walls.filter((w) => w.kind === "v").length).toBe(26);
  for (const w of walls) {
    expect(w.kind === "h" ? w.height : w.width).toBe(2);
    expect(w.x).toBeGreaterThanOrEqual(-2);
    expect(w.y).toBeGreaterThanOrEqual(24 - 2);
    expect(w.x + w.width).toBeLessThanOrEqual(1166);
  }

  const seen = new Set<string>(["0:1"]);
  const queue = [{ x: 0, y: 1 }];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const next of pacmanNeighbors(cur.x, cur.y)) {
      expect(Math.abs(next.x - cur.x) + Math.abs(next.y - cur.y)).toBe(1);
      expect(pacmanAdjacent(next.x, next.y, cur.x, cur.y)).toBe(true);
      const key = `${next.x}:${next.y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push(next);
    }
  }
  expect(seen.size).toBe(PACMAN_WIDTH * PACMAN_HEIGHT);
  expect(pacmanAdjacent(0, 1, 0, 2)).toBe(false);
  expect(pacmanAdjacent(0, 1, 0, 0)).toBe(true);
  expect(pacmanAdjacent(0, 1, 1, 1)).toBe(true);

  for (let i = 1; i < sim.pac.length; i++) {
    const prev = sim.pac[i - 1]!;
    const cur = sim.pac[i]!;
    if (prev.x === cur.x && prev.y === cur.y) continue;
    if (prev.fill === "dead" && cur.fill !== "dead") {
      const atSpawn = cur.x === 0 && cur.y === 1;
      expect(atSpawn || pacmanAdjacent(0, 1, cur.x, cur.y)).toBe(true);
      continue;
    }
    expect(pacmanAdjacent(prev.x, prev.y, cur.x, cur.y)).toBe(true);
  }
  const resetFrames = new Set(sim.deaths.map((d) => d.end));
  for (const g of sim.ghosts) {
    for (let i = 1; i < g.points.length; i++) {
      const prev = g.points[i - 1]!;
      const cur = g.points[i]!;
      if (prev.x === cur.x && prev.y === cur.y) continue;
      if (resetFrames.has(cur.frame)) continue;
      expect(pacmanAdjacent(prev.x, prev.y, cur.x, cur.y)).toBe(true);
    }
  }
});

it("renders pacman with bounded size, animation count and timeline", () => {
  const cells = referencePacmanCells();
  const grid = cellsToGrid(cells);
  const options = {
    drawOptions: parseEntry("out.svg?game=pacman")!.drawOptions,
    animationOptions: { stepDurationMs: 100 },
    paletteName: "github-light",
  };
  const svg = pacmanRenderer.createSvg(
    createRenderContext(grid, cells),
    options,
  );
  expect(svg).toContain("pacman arcade");
  expect(svg).toContain("prefers-reduced-motion");
  expect(svg).toContain("prefers-color-scheme:dark");
  expect(svg).toContain("pmWalls");
  expect(svg).toContain("pmPac");
  expect((svg.match(/class="g l\d"/g) ?? []).length).toBe(371);
  expect(svg.length).toBeGreaterThanOrEqual(250_000);
  expect(svg.length).toBeLessThanOrEqual(400_000);
  const animations = svg.match(/<(animate|animateTransform)\b/g) ?? [];
  expect(animations.length).toBeGreaterThanOrEqual(450);
  expect(animations.length).toBeLessThanOrEqual(900);
  expect(svg).toContain('dur="0.5s"');
  const durations = [...svg.matchAll(/\bdur="([\d.]+)s"/g)].map((m) =>
    Number(m[1]),
  );
  const maxDur = Math.max(...durations);
  expect(maxDur).toBeGreaterThanOrEqual(250);
  expect(maxDur).toBeLessThanOrEqual(300);
  expect(maxDur).toBeCloseTo(
    simulatePacman(referencePacmanBoard()).totalFrames * 0.2,
    1,
  );
  expect(svg.length).toBeLessThan(1_800_000);
  const again = pacmanRenderer.createSvg(
    createRenderContext(grid, cells),
    options,
  );
  expect(again).toBe(svg);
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
  expect(sim.totalFrames).toBeGreaterThan(160);
  expect(sim.totalFrames).toBeLessThanOrEqual(3012);
  expect(sim.ball.every((p) => p.x >= 0 && p.x <= board.w)).toBe(true);
});

it("simulates tetris with line clears, gravity cascades and fading leftovers", () => {
  const board = demoBoard();
  const sim = simulateTetris(board);
  expect(JSON.stringify(simulateTetris(board))).toBe(JSON.stringify(sim));

  const activeCells = board.points.filter((p) => p.level > 0).length;
  expect(sim.initialContributions).toBe(activeCells);
  expect(sim.clearedContributions).toBe(
    sim.initialContributions - sim.contributionsLeft,
  );
  expect(sim.pieces.length).toBe(sim.piecesPlaced);
  expect(sim.piecesPlaced).toBeGreaterThan(0);
  expect(sim.piecesPlaced).toBeLessThanOrEqual(sim.maxPieces);
  expect(sim.maxPieces).toBe(board.w * board.h * 2);
  expect(sim.linesCleared).toBe(sim.clears.length);
  expect(sim.clears.length).toBeGreaterThan(0);
  expect(sim.score).toBeGreaterThan(0);

  let score = 0;
  let clearedContrib = 0;
  for (const clear of sim.clears) {
    expect(clear.cells.length).toBeGreaterThanOrEqual(TT_LINE_LENGTH);
    expect(clear.frame).toBeGreaterThan(0);
    expect(clear.frame).toBeLessThan(sim.totalFrames);
    expect(clear.runs.length).toBeGreaterThan(0);
    for (const run of clear.runs)
      expect(run.to - run.from + 1).toBeGreaterThanOrEqual(TT_LINE_LENGTH);
    expect(clear.runs.reduce((n, r) => n + r.to - r.from + 1, 0)).toBe(
      clear.cells.length,
    );
    const contrib = clear.cells.filter((c) => c.kind === "contribution").length;
    expect(clear.contributions).toBe(contrib);
    for (const c of clear.cells) {
      const expected =
        c.kind === "contribution" ? (TT_LEVEL_POINTS[c.level] ?? 10) : 1;
      expect(c.points).toBe(expected);
      const events = sim.cellFrames[c.x]![c.y]!;
      const idx = events.findIndex((e) => e.frame === clear.frame);
      expect(idx).toBeGreaterThanOrEqual(TT_CLEAR_FLASH_FRAMES);
      expect(events[idx]!.state.kind).toBe("empty");
      expect(events[idx - 1]!.state).toEqual({
        kind: "clearing",
        flash: TT_CLEAR_FLASH_FRAMES - 1,
      });
      expect(events[idx - 2]!.state).toEqual({ kind: "clearing", flash: 0 });
    }
    expect(clear.scoreGain).toBe(clear.cells.reduce((n, c) => n + c.points, 0));
    score += clear.scoreGain;
    clearedContrib += contrib;
  }
  expect(score).toBe(sim.score);
  expect(clearedContrib).toBe(sim.clearedContributions);

  for (let i = 0; i < sim.pieces.length; i++) {
    const piece = sim.pieces[i]!;
    expect(piece.cells.length + piece.lost).toBe(4);
    expect(piece.rotation).toBeGreaterThanOrEqual(0);
    expect(piece.rotation).toBeLessThan(4);
    expect(piece.landFrame).toBeGreaterThan(piece.spawnFrame);
    if (i > 0)
      expect(piece.spawnFrame).toBeGreaterThanOrEqual(
        sim.pieces[i - 1]!.landFrame,
      );
    for (const c of piece.cells) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThan(board.w);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeLessThan(board.h);
    }
  }

  let maxEventFrame = 0;
  let sawClearing = false;
  let sawFading = false;
  let sawFalling = false;
  for (let x = 0; x < board.w; x++)
    for (let y = 0; y < board.h; y++) {
      const events = sim.cellFrames[x]![y]!;
      expect(events.length).toBeGreaterThan(0);
      expect(events[0]!.frame).toBe(0);
      const isContribution = (board.levels[x]?.[y] ?? 0) > 0;
      expect(events[0]!.state.kind).toBe(
        isContribution ? "contribution" : "empty",
      );
      let leftContribution = false;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i]!;
        if (i > 0) expect(ev.frame).toBeGreaterThan(events[i - 1]!.frame);
        maxEventFrame = Math.max(maxEventFrame, ev.frame);
        if (ev.state.kind === "clearing") sawClearing = true;
        if (ev.state.kind === "fading") {
          sawFading = true;
          expect(ev.state.fade).toBeGreaterThan(0);
          expect(ev.state.fade).toBeLessThan(1);
        }
        if (ev.state.kind === "falling") sawFalling = true;
        if (ev.state.kind === "contribution") {
          expect(isContribution).toBe(true);
          expect(leftContribution).toBe(false);
        } else if (isContribution && i > 0) {
          leftContribution = true;
        }
      }
    }
  expect(sawClearing).toBe(true);
  expect(sawFalling).toBe(true);
  expect(maxEventFrame).toBe(sim.totalFrames - 1 - TT_END_HOLD_FRAMES);
  if (sim.fadeStartFrame !== null) {
    expect(sim.fadeFrames).toBe(TT_FADE_FRAMES + 1);
    expect(sawFading).toBe(true);
    expect(sim.fadeStartFrame + sim.fadeFrames).toBeLessThan(sim.totalFrames);
  } else {
    expect(sim.fadeFrames).toBe(0);
    expect(sawFading).toBe(false);
  }
  expect(sim.totalFrames).toBeGreaterThan(50);
  expect(sim.totalFrames).toBeLessThanOrEqual(60000);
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
    ["space-invaders", "glShipT", spaceInvadersRenderer],
    ["minesweeper", "msFrame", minesweeperRenderer],
    ["puzzle-bobble", "pbShT", puzzleBobbleRenderer],
    ["bomberman", "bmPlT", bombermanRenderer],
    ["pacman", "pmWalls", pacmanRenderer],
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

it("simulates space-invaders with tiered HP, multi-bullet fire and wave phases", () => {
  const board = demoBoard();
  const sim = simulateSpaceInvaders(board);
  expect(JSON.stringify(simulateSpaceInvaders(board))).toBe(
    JSON.stringify(sim),
  );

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
  expect(sim.totalFrames).toBeLessThanOrEqual(SPACE_INVADERS_MAX_FRAMES);
});

it("clears a sparse space-invaders board and downgrades enemy kind with HP", () => {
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
  const sim = simulateSpaceInvaders(board);
  expect(sim.enemyCount).toBe(5);
  expect(sim.totalHp).toBe(8);
  expect(sim.kills).toBe(sim.enemyCount);
  expect(sim.enemies.every((e) => e.killFrame !== null)).toBe(true);
  expect(sim.enemies.every((e) => e.hitFrames.length === e.tier)).toBe(true);
  expect(sim.hitCount).toBe(sim.totalHp);
  expect(sim.bursts.length).toBe(sim.totalHp);
  expect(sim.bursts.filter((b) => b.dead).length).toBe(sim.enemyCount);
  expect(sim.totalFrames).toBeLessThan(SPACE_INVADERS_MAX_FRAMES);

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

it("simulates minesweeper with contribution mines, deduction, guesses and explosions", () => {
  const board = demoBoard();
  const sim = simulateMinesweeper(board);
  expect(JSON.stringify(simulateMinesweeper(board))).toBe(JSON.stringify(sim));

  const totalCells = board.w * board.h;
  const active = board.points.filter((p) => p.level > 0);
  expect(sim.mineCount).toBe(active.length);
  expect(sim.mines.length).toBe(sim.mineCount);
  expect(sim.mineCount).toBeGreaterThan(0);
  const mineKeys = new Set(sim.mines.map((m) => `${m.x}:${m.y}`));
  expect(mineKeys.size).toBe(sim.mineCount);
  for (const m of sim.mines) {
    expect(m.level).toBe(board.levels[m.x][m.y]);
    expect(m.level).toBeGreaterThan(0);
  }
  expect(active.every((p) => mineKeys.has(`${p.x}:${p.y}`))).toBe(true);

  const neighbors = (x: number, y: number) => {
    const list: { x: number; y: number }[] = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= board.w || ny < 0 || ny >= board.h) continue;
        list.push({ x: nx, y: ny });
      }
    return list;
  };
  const adjacentMines = (x: number, y: number) =>
    neighbors(x, y).filter((n) => mineKeys.has(`${n.x}:${n.y}`)).length;
  for (const m of sim.mines)
    expect(m.adjacentMines).toBe(adjacentMines(m.x, m.y));

  expect(sim.solved).toBe(true);
  const safeCount = totalCells - sim.mineCount;
  expect(sim.reveals.length).toBe(safeCount);
  expect(sim.clearedSafeCells).toBe(sim.reveals.length);
  const revealKeys = new Set(sim.reveals.map((r) => `${r.x}:${r.y}`));
  expect(revealKeys.size).toBe(sim.reveals.length);
  for (const r of sim.reveals) {
    expect(mineKeys.has(`${r.x}:${r.y}`)).toBe(false);
    expect(r.number).toBe(adjacentMines(r.x, r.y));
    expect(r.frame).toBeGreaterThan(0);
    expect(r.frame).toBeLessThan(sim.holdStart);
  }
  expect(sim.reveals.some((r) => r.number > 0)).toBe(true);

  expect(sim.flags.length).toBe(sim.flagsPlaced);
  expect(sim.flags.length).toBeGreaterThan(0);
  const flagKeys = new Set(sim.flags.map((f) => `${f.x}:${f.y}`));
  expect(flagKeys.size).toBe(sim.flags.length);
  for (const f of sim.flags) {
    expect(mineKeys.has(`${f.x}:${f.y}`)).toBe(true);
    expect(f.frame).toBeGreaterThan(0);
  }

  expect(sim.explosions.length).toBe(sim.explodedMines);
  expect(sim.explosions.length).toBeGreaterThan(0);
  const explosionKeys = new Set(sim.explosions.map((e) => `${e.x}:${e.y}`));
  expect(explosionKeys.size).toBe(sim.explosions.length);
  for (const e of sim.explosions) {
    expect(mineKeys.has(`${e.x}:${e.y}`)).toBe(true);
    expect(flagKeys.has(`${e.x}:${e.y}`)).toBe(false);
    expect(e.probability).toBeGreaterThanOrEqual(0);
    expect(e.probability).toBeLessThanOrEqual(1);
  }
  expect(sim.flags.length + sim.explosions.length).toBe(sim.mineCount);
  expect(sim.holdReveals.length).toBe(0);

  const frames = sim.actions.map((a) => a.frame);
  expect(frames[0]).toBeGreaterThan(0);
  for (let i = 1; i < frames.length; i++)
    expect(frames[i]).toBeGreaterThan(frames[i - 1]!);
  expect(frames[frames.length - 1]).toBe(sim.holdStart - 1);
  expect(sim.totalFrames).toBe(sim.holdStart + MS_END_HOLD);
  expect(sim.totalFrames).toBeGreaterThan(1000);
  expect(sim.totalFrames).toBeLessThanOrEqual(
    totalCells * 3 * (MS_MAX_MOVE_FRAMES + 1) + 1 + MS_END_HOLD,
  );
  expect((sim.totalFrames * MS_MS_PER_FRAME) / 1000).toBeGreaterThan(150);

  let revealCells = 0;
  for (const a of sim.actions) {
    expect(a.frame).toBeLessThan(sim.holdStart);
    expect(mineKeys.has(`${a.x}:${a.y}`)).toBe(a.type !== "reveal");
    expect(a.probability).toBeGreaterThanOrEqual(0);
    expect(a.probability).toBeLessThanOrEqual(1);
    if (a.type === "flag") {
      expect(a.guessed).toBe(false);
      expect(a.probability).toBe(1);
      expect(a.cells).toEqual([]);
    } else if (a.type === "explode") {
      expect(a.guessed).toBe(true);
      expect(a.cells).toEqual([]);
    } else {
      expect(a.cells.length).toBeGreaterThan(0);
      expect(a.cells[0]).toEqual({ x: a.x, y: a.y });
      expect(a.adjacentMines).toBe(adjacentMines(a.x, a.y));
      revealCells += a.cells.length;
      if (!a.guessed) expect(a.probability).toBe(0);
    }
  }
  expect(revealCells).toBe(sim.reveals.length);
  expect(sim.guessCount).toBe(
    sim.actions.filter((a) => a.type !== "flag" && a.guessed).length,
  );
  expect(sim.actions.some((a) => a.type === "flag")).toBe(true);
  expect(sim.actions.some((a) => a.type === "reveal" && !a.guessed)).toBe(true);

  const revealFrames = sim.reveals.map((r) => r.frame);
  for (let i = 1; i < revealFrames.length; i++)
    expect(revealFrames[i]).toBeGreaterThanOrEqual(revealFrames[i - 1]!);

  expect(sim.cursor.length).toBe(sim.totalFrames);
  expect(sim.cursor.every((c, i) => c.frame === i)).toBe(true);
  expect(sim.cursor[0]).toMatchObject({
    frame: 0,
    x: Math.floor(board.w / 2),
    y: Math.floor(board.h / 2),
  });
  for (const c of sim.cursor) {
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.x).toBeLessThanOrEqual(board.w - 1);
    expect(c.y).toBeGreaterThanOrEqual(0);
    expect(c.y).toBeLessThanOrEqual(board.h - 1);
  }
  const lastAction = sim.actions[sim.actions.length - 1]!;
  for (const a of sim.actions) {
    const at = sim.cursor[a.frame]!;
    expect(at.x).toBeCloseTo(a.x, 9);
    expect(at.y).toBeCloseTo(a.y, 9);
  }
  for (let f = sim.holdStart; f < sim.totalFrames; f++) {
    expect(sim.cursor[f]!.x).toBe(lastAction.x);
    expect(sim.cursor[f]!.y).toBe(lastAction.y);
  }
});

it("simulates puzzle-bobble with bubble clusters, pops and scoring", () => {
  const board = demoBoard();
  const sim = simulatePuzzleBobble(board);
  expect(JSON.stringify(simulatePuzzleBobble(board))).toBe(JSON.stringify(sim));

  const initialBubbles = board.points.filter((p) => p.level > 0).length;
  expect(sim.bubbles.length).toBe(initialBubbles);
  expect(sim.initialColors.length).toBe(board.w);
  expect(sim.initialColors.every((col) => col.length === board.h)).toBe(true);
  for (const b of sim.bubbles) {
    expect(b.color).toBeGreaterThanOrEqual(0);
    expect(b.color).toBeLessThan(PB_COLORS.length);
    expect(sim.initialColors[b.x][b.y]).toBe(b.color);
  }
  expect(sim.shots.length).toBeGreaterThan(0);
  expect(sim.clearedCount).toBe(sim.poppedCount);
  expect(sim.clearedCount).toBeGreaterThan(0);
  expect(sim.droppedCount).toBe(0);
  expect(sim.drops.length).toBe(0);

  let poppedShots = 0;
  for (const s of sim.shots) {
    expect(s.color).toBeGreaterThanOrEqual(0);
    expect(s.color).toBeLessThan(PB_COLORS.length);
    expect(s.nextColor).toBeGreaterThanOrEqual(0);
    expect(s.nextColor).toBeLessThan(PB_COLORS.length);
    expect(s.angle).toBeGreaterThanOrEqual(10);
    expect(s.angle).toBeLessThanOrEqual(170);
    expect(s.spawnFrame).toBeGreaterThan(0);
    expect(s.endFrame).toBeGreaterThan(s.spawnFrame);
    expect(s.endFrame).toBeLessThan(sim.totalFrames);
    expect(s.track.length).toBeGreaterThan(1);
    expect(s.track[0].frame).toBe(s.spawnFrame);
    expect(s.track[s.track.length - 1].frame).toBe(s.endFrame);
    for (let i = 1; i < s.track.length; i++) {
      expect(s.track[i].frame).toBe(s.track[i - 1].frame + 1);
    }
    expect(s.track[s.track.length - 1].x).toBeCloseTo(s.landX * 22 + 10, 6);
    expect(s.track[s.track.length - 1].y).toBeCloseTo(s.landY * 22 + 10, 6);
    if (s.clusterSize > 0) {
      poppedShots++;
      expect(s.clusterSize).toBeGreaterThanOrEqual(PB_POP_MIN);
      expect(s.cleared.length).toBe(s.clusterSize);
      expect(s.dropped).toBe(0);
      expect(
        s.cleared.some((c) => c.x === s.landX && c.y === s.landY && !c.drop),
      ).toBe(true);
    } else {
      expect(s.cleared.length).toBe(0);
    }
  }
  expect(poppedShots).toBeGreaterThan(0);
  expect(poppedShots).toBeLessThan(sim.shots.length);
  expect(sim.poppedCount).toBe(
    sim.shots.reduce((sum, s) => sum + s.clusterSize, 0),
  );
  expect(sim.pops.length).toBe(sim.poppedCount);
  expect(sim.pops.every((p) => p.frame > 0 && p.frame < sim.totalFrames)).toBe(
    true,
  );
  expect(
    sim.cellEvents.every((e) => e.frame > 0 && e.frame < sim.totalFrames),
  ).toBe(true);
  const clearedEvents = sim.cellEvents.filter((e) => e.color < 0).length;
  const addedEvents = sim.cellEvents.filter((e) => e.color >= 0).length;
  expect(clearedEvents).toBe(sim.poppedCount - poppedShots);
  expect(addedEvents).toBe(sim.shots.length - poppedShots);

  const frames = sim.shots.map((s) => s.endFrame);
  expect([...frames].sort((a, b) => a - b)).toEqual(frames);
  expect(new Set(frames).size).toBe(frames.length);
  for (let i = 1; i < sim.shots.length; i++) {
    expect(sim.shots[i].spawnFrame).toBeGreaterThanOrEqual(
      sim.shots[i - 1].endFrame,
    );
    expect(sim.shots[i].color).toBe(sim.shots[i - 1].nextColor);
  }
  expect(sim.scoreEvents.length).toBe(poppedShots);
  expect(sim.scoreEvents.map((e) => e.frame)).toEqual(
    sim.shots.filter((s) => s.clusterSize > 0).map((s) => s.endFrame),
  );
  expect(sim.score).toBe(sim.scoreEvents.reduce((sum, e) => sum + e.points, 0));
  expect(sim.score).toBe(
    sim.shots.reduce((sum, s) => sum + s.clusterSize * 10, 0),
  );
  expect(sim.scoreEvents[sim.scoreEvents.length - 1].score).toBe(sim.score);
  expect(sim.angles[0]).toEqual({ frame: 0, angle: 90 });
  for (let i = 1; i < sim.angles.length; i++) {
    expect(sim.angles[i].frame).toBeGreaterThan(sim.angles[i - 1].frame);
    expect(sim.angles[i].angle).toBeGreaterThanOrEqual(10);
    expect(sim.angles[i].angle).toBeLessThanOrEqual(170);
  }
  expect(PB_BURST_FRAMES).toBeGreaterThan(0);
  expect(sim.totalFrames).toBeLessThanOrEqual(PB_MAX_FRAMES);
  expect(sim.totalFrames).toBeGreaterThan(2000);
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
