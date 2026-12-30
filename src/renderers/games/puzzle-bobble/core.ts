import type { Board } from "../shared";

export type PuzzleBubble = { x: number; y: number; level: number };

export type PuzzleClear = {
  x: number;
  y: number;
  level: number;
  frame: number;
  drop: boolean;
};

export type PuzzleShot = {
  color: number;
  targetX: number;
  targetY: number;
  spawnFrame: number;
  endFrame: number;
  clusterSize: number;
  dropped: number;
  cleared: { x: number; y: number; drop: boolean }[];
  track: { frame: number; x: number; y: number }[];
};

export type PuzzleDrop = {
  frame: number;
  x: number;
  y: number;
  level: number;
};

export type PuzzleScoreEvent = {
  frame: number;
  score: number;
  points: number;
  x: number;
  y: number;
  cleared: number;
  dropped: number;
};

export type PuzzleSim = {
  totalFrames: number;
  bubbles: PuzzleBubble[];
  shots: PuzzleShot[];
  cleared: PuzzleClear[];
  drops: PuzzleDrop[];
  shooter: { frame: number; x: number }[];
  scoreEvents: PuzzleScoreEvent[];
  score: number;
  clearedCount: number;
};

const END_HOLD = 10;
const MAX_FRAMES = 140;
const SHOOTER_SPEED = 2.4;
const SHOT_SPEED = 2.2;
const START_BELOW_GRID = 0.12;

const keyOf = (x: number, y: number) => `${x}:${y}`;
const DIRS: [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

type Cell = { x: number; y: number };
type Cluster = { color: number; cells: Cell[] };

const occupied = (
  grid: number[][],
  w: number,
  h: number,
  x: number,
  y: number,
) => x >= 0 && x < w && y >= 0 && y < h && grid[x][y] > 0;

/** 同色 4 邻接团。 */
const clustersOf = (grid: number[][], w: number, h: number): Cluster[] => {
  const seen = new Set<string>();
  const clusters: Cluster[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!occupied(grid, w, h, x, y)) continue;
      const startKey = keyOf(x, y);
      if (seen.has(startKey)) continue;
      const color = grid[x][y];
      const cells: Cell[] = [];
      const stack: Cell[] = [{ x, y }];
      seen.add(startKey);
      while (stack.length) {
        const cur = stack.pop()!;
        cells.push(cur);
        for (const [dx, dy] of DIRS) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (!occupied(grid, w, h, nx, ny)) continue;
          if (grid[nx][ny] !== color) continue;
          const k = keyOf(nx, ny);
          if (seen.has(k)) continue;
          seen.add(k);
          stack.push({ x: nx, y: ny });
        }
      }
      clusters.push({ color, cells });
    }
  }
  return clusters;
};

/** 移除一组泡泡后，不再与顶行相连的泡泡会掉落。 */
const floatingAfterRemove = (
  grid: number[][],
  w: number,
  h: number,
  removed: Set<string>,
): Cell[] => {
  const anchored = new Set<string>();
  const stack: Cell[] = [];
  for (let x = 0; x < w; x++) {
    if (removed.has(keyOf(x, 0))) continue;
    if (!occupied(grid, w, h, x, 0)) continue;
    const k = keyOf(x, 0);
    anchored.add(k);
    stack.push({ x, y: 0 });
  }
  while (stack.length) {
    const cur = stack.pop()!;
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!occupied(grid, w, h, nx, ny)) continue;
      const k = keyOf(nx, ny);
      if (removed.has(k) || anchored.has(k)) continue;
      anchored.add(k);
      stack.push({ x: nx, y: ny });
    }
  }
  const floating: Cell[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!occupied(grid, w, h, x, y)) continue;
      const k = keyOf(x, y);
      if (removed.has(k) || anchored.has(k)) continue;
      floating.push({ x, y });
    }
  }
  return floating;
};

type Candidate = {
  cluster: Cluster;
  color: number;
  targetX: number;
  targetY: number;
  cleared: { x: number; y: number; drop: boolean; level: number }[];
  dropped: Cell[];
  points: number;
};

export const simulatePuzzleBobble = (board: Board): PuzzleSim => {
  const { w, h } = board;
  const grid: number[][] = Array.from({ length: w }, (_, x) =>
    Array.from({ length: h }, (_, y) => board.levels[x][y]),
  );
  const bubbles: PuzzleBubble[] = [];
  for (const p of board.points) {
    if (p.level > 0) bubbles.push({ x: p.x, y: p.y, level: p.level });
  }
  const shots: PuzzleShot[] = [];
  const cleared: PuzzleClear[] = [];
  const drops: PuzzleDrop[] = [];
  const scoreEvents: PuzzleScoreEvent[] = [];
  const shooterX = { x: w / 2 };
  const shooter: { frame: number; x: number }[] = [{ frame: 0, x: shooterX.x }];
  let score = 0;
  let clearedCount = 0;
  let frame = 0;
  let lastFrame = 0;

  const isLowestInColumn = (cx: number, cy: number) => {
    for (let y = cy + 1; y < h; y++) {
      if (grid[cx][y] > 0) return false;
    }
    return true;
  };

  const pickCandidate = (): Candidate | null => {
    const clusters = clustersOf(grid, w, h);
    let best: Candidate | null = null;
    for (const cluster of clusters) {
      if (cluster.cells.length < 2) continue;
      const targets = cluster.cells.filter((c) => isLowestInColumn(c.x, c.y));
      if (!targets.length) continue;
      targets.sort((a, b) => {
        if (a.y !== b.y) return b.y - a.y;
        const da = Math.abs(a.x - shooterX.x);
        const db = Math.abs(b.x - shooterX.x);
        if (Math.abs(da - db) > 1e-9) return da - db;
        return a.x - b.x;
      });
      const target = targets[0];
      const removed = new Set(cluster.cells.map((c) => keyOf(c.x, c.y)));
      const floating = floatingAfterRemove(grid, w, h, removed);
      const cells: Candidate["cleared"] = [
        ...cluster.cells.map((c) => ({
          x: c.x,
          y: c.y,
          drop: false,
          level: grid[c.x][c.y],
        })),
        ...floating.map((c) => ({
          x: c.x,
          y: c.y,
          drop: true,
          level: grid[c.x][c.y],
        })),
      ];
      const points = cells.reduce(
        (sum, c) => sum + 10 * Math.max(1, c.level),
        0,
      );
      const candidate: Candidate = {
        cluster,
        color: cluster.color,
        targetX: target.x,
        targetY: target.y,
        cleared: cells,
        dropped: floating,
        points,
      };
      if (!best) {
        best = candidate;
        continue;
      }
      const better =
        candidate.cleared.length > best.cleared.length ||
        (candidate.cleared.length === best.cleared.length &&
          candidate.points > best.points) ||
        (candidate.cleared.length === best.cleared.length &&
          candidate.points === best.points &&
          candidate.targetY > best.targetY) ||
        (candidate.cleared.length === best.cleared.length &&
          candidate.points === best.points &&
          candidate.targetY === best.targetY &&
          Math.abs(candidate.targetX - shooterX.x) <
            Math.abs(best.targetX - shooterX.x) - 1e-9) ||
        (candidate.cleared.length === best.cleared.length &&
          candidate.points === best.points &&
          candidate.targetY === best.targetY &&
          Math.abs(
            Math.abs(candidate.targetX - shooterX.x) -
              Math.abs(best.targetX - shooterX.x),
          ) <= 1e-9 &&
          candidate.targetX < best.targetX);
      if (better) best = candidate;
    }
    return best;
  };

  while (frame < MAX_FRAMES) {
    const best = pickCandidate();
    if (!best) break;

    // 发射器滑到目标列下方。
    let aligned = Math.abs(shooterX.x - best.targetX) <= 1e-6;
    while (!aligned && frame < MAX_FRAMES) {
      const dx = best.targetX - shooterX.x;
      if (Math.abs(dx) <= SHOOTER_SPEED) shooterX.x = best.targetX;
      else shooterX.x += Math.sign(dx) * SHOOTER_SPEED;
      shooterX.x = Math.max(0, Math.min(w - 1, shooterX.x));
      frame++;
      lastFrame = frame;
      shooter.push({ frame, x: shooterX.x });
      aligned = Math.abs(shooterX.x - best.targetX) <= 1e-6;
    }
    if (!aligned) break;

    const startY = h + START_BELOW_GRID;
    const distance = Math.abs(startY - best.targetY);
    const travel = Math.max(2, Math.ceil(distance / SHOT_SPEED));
    if (frame + 1 + travel > MAX_FRAMES) break;

    // 开火：轨迹点每帧推进，命中帧正好落在目标泡泡中心。
    frame++;
    lastFrame = frame;
    const spawnFrame = frame;
    shooter.push({ frame: spawnFrame, x: shooterX.x });
    const track: { frame: number; x: number; y: number }[] = [
      { frame: spawnFrame, x: shooterX.x, y: startY },
    ];
    for (let k = 1; k <= travel; k++) {
      const t = k / travel;
      track.push({
        frame: spawnFrame + k,
        x: shooterX.x + (best.targetX - shooterX.x) * t,
        y: startY + (best.targetY - startY) * t,
      });
    }
    const arrival = spawnFrame + travel;
    frame = arrival;
    lastFrame = frame;
    shooter.push({ frame: arrival, x: shooterX.x });

    for (const cell of best.cleared) grid[cell.x][cell.y] = 0;
    const clearedCells = [...best.cleared].sort((a, b) =>
      a.y !== b.y ? a.y - b.y : a.x - b.x,
    );
    for (const cell of clearedCells) {
      cleared.push({
        x: cell.x,
        y: cell.y,
        level: cell.level,
        frame: arrival,
        drop: cell.drop,
      });
      if (cell.drop) {
        drops.push({
          frame: arrival,
          x: cell.x,
          y: cell.y,
          level: cell.level,
        });
      }
    }
    score += best.points;
    clearedCount += clearedCells.length;
    scoreEvents.push({
      frame: arrival,
      score,
      points: best.points,
      x: best.targetX,
      y: best.targetY,
      cleared: clearedCells.length,
      dropped: best.dropped.length,
    });
    shots.push({
      color: best.color,
      targetX: best.targetX,
      targetY: best.targetY,
      spawnFrame,
      endFrame: arrival,
      clusterSize: best.cluster.cells.length,
      dropped: best.dropped.length,
      cleared: clearedCells.map((c) => ({ x: c.x, y: c.y, drop: c.drop })),
      track,
    });
  }

  const totalFrames = Math.min(MAX_FRAMES, lastFrame) + END_HOLD;
  return {
    totalFrames,
    bubbles,
    shots,
    cleared,
    drops,
    shooter,
    scoreEvents,
    score,
    clearedCount,
  };
};
