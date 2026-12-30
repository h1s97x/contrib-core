import type { Board } from "../shared";

/** 六色泡泡调色板：与贡献绿色系区分，浅/深主题都保持高饱和可读。 */
export const PB_COLORS = [
  "#ef4444",
  "#f59e0b",
  "#22c55e",
  "#3b82f6",
  "#a855f7",
  "#ec4899",
] as const;

export const PB_MAX_FRAMES = 3333;
export const PB_END_HOLD = 12;
export const PB_MS_PER_FRAME = 50;
export const PB_RADIUS = 9;
export const PB_SHOT_SPEED = 12;
export const PB_AIM_SPEED = 8;
export const PB_MIN_ANGLE = 10;
export const PB_MAX_ANGLE = 170;
export const PB_POP_MIN = 3;
export const PB_BURST_FRAMES = 8;
export const PB_CANNON_Y_OFFSET = 30;

const PITCH = 22;
const CENTER = 10;

export type PuzzleBubble = { x: number; y: number; color: number };

export type PuzzleCellEvent = {
  frame: number;
  x: number;
  y: number;
  color: number;
};

export type PuzzlePop = {
  frame: number;
  x: number;
  y: number;
  color: number;
};

export type PuzzleDrop = {
  frame: number;
  x: number;
  y: number;
  color: number;
};

export type PuzzleShot = {
  color: number;
  nextColor: number;
  angle: number;
  spawnFrame: number;
  endFrame: number;
  track: { frame: number; x: number; y: number }[];
  landX: number;
  landY: number;
  clusterSize: number;
  dropped: number;
  cleared: { x: number; y: number; drop: boolean }[];
};

export type PuzzleAngle = { frame: number; angle: number };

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
  initialColors: number[][];
  bubbles: PuzzleBubble[];
  shots: PuzzleShot[];
  cellEvents: PuzzleCellEvent[];
  pops: PuzzlePop[];
  drops: PuzzleDrop[];
  angles: PuzzleAngle[];
  scoreEvents: PuzzleScoreEvent[];
  score: number;
  clearedCount: number;
  poppedCount: number;
  droppedCount: number;
};

const NEIGHBORS: [number, number][] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

const keyOf = (x: number, y: number) => `${x}:${y}`;

const makeRng = (seed: number) => {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const colorCountFor = (n: number): number => {
  if (n <= 50) return 2;
  if (n <= 150) return 3;
  if (n <= 250) return 4;
  if (n <= 350) return 5;
  return 6;
};

/** 八邻域同色团（包含起点）。 */
const floodSame = (
  grid: number[][],
  w: number,
  h: number,
  sx: number,
  sy: number,
  color: number,
) => {
  const seen = new Set<string>([keyOf(sx, sy)]);
  const cells: { x: number; y: number }[] = [];
  const stack = [{ x: sx, y: sy }];
  while (stack.length) {
    const cur = stack.pop()!;
    cells.push(cur);
    for (const [dx, dy] of NEIGHBORS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      if ((grid[nx]?.[ny] ?? -1) !== color) continue;
      const k = keyOf(nx, ny);
      if (seen.has(k)) continue;
      seen.add(k);
      stack.push({ x: nx, y: ny });
    }
  }
  return cells;
};

/** 统计移除 removed 集合后，不再与顶行相连的悬空泡泡。 */
const floatingAfterRemove = (
  grid: number[][],
  w: number,
  h: number,
  removed: Set<string>,
) => {
  const anchored = new Set<string>();
  const stack: { x: number; y: number }[] = [];
  for (let x = 0; x < w; x++) {
    if (removed.has(keyOf(x, 0))) continue;
    if ((grid[x]?.[0] ?? -1) < 0) continue;
    const k = keyOf(x, 0);
    anchored.add(k);
    stack.push({ x, y: 0 });
  }
  while (stack.length) {
    const cur = stack.pop()!;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      if ((grid[nx]?.[ny] ?? -1) < 0) continue;
      const k = keyOf(nx, ny);
      if (removed.has(k) || anchored.has(k)) continue;
      anchored.add(k);
      stack.push({ x: nx, y: ny });
    }
  }
  const floating: { x: number; y: number; color: number }[] = [];
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      const color = grid[x]?.[y] ?? -1;
      if (color < 0) continue;
      if (removed.has(keyOf(x, y))) continue;
      if (anchored.has(keyOf(x, y))) continue;
      floating.push({ x, y, color });
    }
  return floating;
};

const nearestEmpty = (
  grid: number[][],
  w: number,
  h: number,
  px: number,
  py: number,
): { x: number; y: number } | null => {
  let best: { x: number; y: number; d: number } | null = null;
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      if ((grid[x]?.[y] ?? -1) >= 0) continue;
      const cx = x * PITCH + CENTER;
      const cy = y * PITCH + CENTER;
      const d = (cx - px) * (cx - px) + (cy - py) * (cy - py);
      if (
        !best ||
        d < best.d - 1e-9 ||
        (Math.abs(d - best.d) <= 1e-9 &&
          (y < best.y || (y === best.y && x < best.x)))
      ) {
        best = { x, y, d };
      }
    }
  return best ? { x: best.x, y: best.y } : null;
};

const landingAfterHit = (
  grid: number[][],
  w: number,
  h: number,
  hitX: number,
  hitY: number,
  px: number,
  py: number,
): { x: number; y: number } | null => {
  let best: { x: number; y: number; d: number } | null = null;
  for (const [dx, dy] of NEIGHBORS) {
    const nx = hitX + dx;
    const ny = hitY + dy;
    if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
    if ((grid[nx]?.[ny] ?? -1) >= 0) continue;
    const cx = nx * PITCH + CENTER;
    const cy = ny * PITCH + CENTER;
    const d = (cx - px) * (cx - px) + (cy - py) * (cy - py);
    if (
      !best ||
      d < best.d - 1e-9 ||
      (Math.abs(d - best.d) <= 1e-9 &&
        (ny < best.y || (ny === best.y && nx < best.x)))
    ) {
      best = { x: nx, y: ny, d };
    }
  }
  if (best) return { x: best.x, y: best.y };
  return nearestEmpty(grid, w, h, px, py);
};

const landingAtCeiling = (
  grid: number[][],
  w: number,
  h: number,
  px: number,
): { x: number; y: number } | null => {
  const targetX = Math.max(
    0,
    Math.min(w - 1, Math.round((px - CENTER) / PITCH)),
  );
  for (let d = 0; d < w; d++) {
    for (const x of d === 0 ? [targetX] : [targetX - d, targetX + d]) {
      if (x < 0 || x >= w) continue;
      if ((grid[x]?.[0] ?? -1) < 0) return { x, y: 0 };
    }
  }
  return nearestEmpty(grid, w, h, px, CENTER);
};

type TracePoint = { frame: number; x: number; y: number };
type Trace = {
  frames: number;
  landing: { x: number; y: number } | null;
  path: TracePoint[];
};

/** 沿角度追踪一发泡泡：直线飞行、左右墙反弹，碰到泡泡或天花板即落格。 */
const traceShot = (
  grid: number[][],
  w: number,
  h: number,
  angleDeg: number,
  collect: boolean,
): Trace => {
  const width = w * PITCH;
  const startX = width / 2;
  const startY = h * PITCH + PB_CANNON_Y_OFFSET;
  const rad = (angleDeg * Math.PI) / 180;
  let px = startX;
  let py = startY;
  let vx = Math.cos(rad) * PB_SHOT_SPEED;
  let vy = -Math.sin(rad) * PB_SHOT_SPEED;
  const sub = 6;
  const dt = 1 / sub;
  const path: TracePoint[] = collect
    ? [{ frame: 0, x: startX, y: startY }]
    : [];
  const collisionSq = 2 * PB_RADIUS * (2 * PB_RADIUS);

  for (let f = 1; f <= 120; f++) {
    let landed: { x: number; y: number } | null = null;
    for (let s = 0; s < sub && !landed; s++) {
      px += vx * dt;
      py += vy * dt;
      if (px < PB_RADIUS) {
        px = PB_RADIUS;
        vx = Math.abs(vx);
      } else if (px > width - PB_RADIUS) {
        px = width - PB_RADIUS;
        vx = -Math.abs(vx);
      }
      if (py <= CENTER) {
        landed = landingAtCeiling(grid, w, h, px);
        break;
      }
      const x0 = Math.max(0, Math.floor((px - 2 * PB_RADIUS - CENTER) / PITCH));
      const x1 = Math.min(
        w - 1,
        Math.floor((px + 2 * PB_RADIUS - CENTER) / PITCH),
      );
      const y0 = Math.max(0, Math.floor((py - 2 * PB_RADIUS - CENTER) / PITCH));
      const y1 = Math.min(
        h - 1,
        Math.floor((py + 2 * PB_RADIUS - CENTER) / PITCH),
      );
      let hit: { x: number; y: number; d: number } | null = null;
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          if ((grid[x]?.[y] ?? -1) < 0) continue;
          const cx = x * PITCH + CENTER;
          const cy = y * PITCH + CENTER;
          const d = (cx - px) * (cx - px) + (cy - py) * (cy - py);
          if (d < collisionSq && (!hit || d < hit.d)) hit = { x, y, d };
        }
      if (hit) {
        landed = landingAfterHit(grid, w, h, hit.x, hit.y, px, py);
      }
    }
    if (landed) {
      if (collect) {
        path.push({
          frame: f,
          x: landed.x * PITCH + CENTER,
          y: landed.y * PITCH + CENTER,
        });
      }
      return { frames: f, landing: landed, path };
    }
    if (collect) path.push({ frame: f, x: px, y: py });
  }
  return { frames: 120, landing: null, path };
};

type Choice = {
  angle: number;
  landing: { x: number; y: number };
  clusterSize: number;
  dropped: number;
  sameNeighbors: number;
  score: number;
};

/** 参考 AI 的“不失误”会让棋盘迅速清空；这里保留真实选角，同时按固定概率打偏。 */
const PB_GREEDY_NUM = 35;
const PB_GREEDY_DEN = 100;

const chooseBestAngle = (
  grid: number[][],
  w: number,
  h: number,
  color: number,
  rng: () => number,
): Choice | null => {
  let best: Choice | null = null;
  const plain: Choice[] = [];
  for (let angle = PB_MIN_ANGLE + 2; angle <= PB_MAX_ANGLE - 2; angle += 2) {
    const trace = traceShot(grid, w, h, angle, false);
    if (!trace.landing) continue;
    const { x: lx, y: ly } = trace.landing;
    if ((grid[lx]?.[ly] ?? -1) >= 0) continue;
    let sameNeighbors = 0;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = lx + dx;
      const ny = ly + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      if ((grid[nx]?.[ny] ?? -1) === color) sameNeighbors++;
    }
    grid[lx]![ly] = color;
    const cluster = floodSame(grid, w, h, lx, ly, color);
    let dropped = 0;
    let clusterSize = cluster.length;
    if (clusterSize >= PB_POP_MIN) {
      const removed = new Set(cluster.map((c) => keyOf(c.x, c.y)));
      dropped = floatingAfterRemove(grid, w, h, removed).length;
    } else {
      clusterSize = 0;
    }
    grid[lx]![ly] = -1;
    const score =
      clusterSize > 0
        ? 100000 + clusterSize * 100 + dropped * 160
        : sameNeighbors * 100 - ly * 3;
    const better =
      !best ||
      score > best.score + 1e-9 ||
      (Math.abs(score - best.score) <= 1e-9 &&
        (Math.abs(angle - 90) < Math.abs(best.angle - 90) ||
          (Math.abs(angle - 90) === Math.abs(best.angle - 90) &&
            angle < best.angle)));
    const candidate: Choice = {
      angle,
      landing: trace.landing,
      clusterSize,
      dropped,
      sameNeighbors,
      score,
    };
    if (clusterSize === 0) plain.push(candidate);
    if (better) best = candidate;
  }
  if (plain.length > 0 && rng() * PB_GREEDY_DEN >= PB_GREEDY_NUM) {
    return plain[Math.min(plain.length - 1, Math.floor(rng() * plain.length))]!;
  }
  return best;
};

const smoothColors = (
  grid: number[][],
  w: number,
  h: number,
  numColors: number,
) => {
  for (let pass = 0; pass < 3; pass++) {
    const next = grid.map((col) => col.slice());
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) {
        if ((grid[x]?.[y] ?? -1) < 0) continue;
        const counts = Array.from({ length: numColors }, () => 0);
        let total = 0;
        for (const [dx, dy] of NEIGHBORS) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const c = grid[nx]?.[ny] ?? -1;
          if (c < 0) continue;
          counts[c] = (counts[c] ?? 0) + 1;
          total++;
        }
        if (total === 0) continue;
        let maxColor = -1;
        let maxCount = 0;
        for (let c = 0; c < numColors; c++) {
          const n = counts[c] ?? 0;
          if (n > maxCount) {
            maxCount = n;
            maxColor = c;
          }
        }
        if (maxCount * 2 >= total) {
          next[x]![y] = maxColor;
        }
      }
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) grid[x]![y] = next[x]?.[y] ?? -1;
  }
};

export const simulatePuzzleBobble = (board: Board): PuzzleSim => {
  const { w, h } = board;
  const grid: number[][] = Array.from({ length: w }, () =>
    Array.from({ length: h }, () => -1),
  );
  const initialColors: number[][] = Array.from({ length: w }, () =>
    Array.from({ length: h }, () => -1),
  );
  const occupied = board.points.filter((p) => p.level > 0);
  const n = occupied.length;
  const numColors = colorCountFor(n);
  let seed = 0x50425a42 ^ ((w * 7919 + h * 104729 + n * 2654435761) >>> 0);
  for (const p of occupied)
    seed = (Math.imul(seed, 31) + p.x * 131 + p.y * 389) >>> 0;
  const rng = makeRng(seed);

  for (const p of occupied) grid[p.x]![p.y] = Math.floor(rng() * numColors);
  smoothColors(grid, w, h, numColors);
  for (const p of occupied) initialColors[p.x]![p.y] = grid[p.x]![p.y] ?? -1;
  const bubbles: PuzzleBubble[] = occupied.map((p) => ({
    x: p.x,
    y: p.y,
    color: grid[p.x]![p.y] ?? 0,
  }));

  const shots: PuzzleShot[] = [];
  const cellEvents: PuzzleCellEvent[] = [];
  const pops: PuzzlePop[] = [];
  const drops: PuzzleDrop[] = [];
  const angles: PuzzleAngle[] = [{ frame: 0, angle: 90 }];
  const scoreEvents: PuzzleScoreEvent[] = [];
  let score = 0;
  let clearedCount = 0;
  let poppedCount = 0;
  let droppedCount = 0;
  let occupiedCount = n;

  const availableColors = (): number[] => {
    const set = new Set<number>();
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) {
        const c = grid[x]?.[y] ?? -1;
        if (c >= 0) set.add(c);
      }
    if (set.size === 0) return Array.from({ length: numColors }, (_, i) => i);
    return [...set].sort((a, b) => a - b);
  };
  const pickColor = () => {
    const list = availableColors();
    return list[Math.floor(rng() * list.length)] ?? 0;
  };

  let frame = 0;
  let lastActivity = 0;
  let angle = 90;
  let loadedColor = n > 0 ? pickColor() : 0;
  let nextColor = n > 0 ? pickColor() : 1;

  while (frame < PB_MAX_FRAMES && occupiedCount > 0) {
    const choice = chooseBestAngle(grid, w, h, loadedColor, rng);
    if (!choice) break;
    while (Math.abs(angle - choice.angle) > 1e-9 && frame < PB_MAX_FRAMES) {
      const diff = choice.angle - angle;
      const step = Math.min(PB_AIM_SPEED, Math.abs(diff));
      angle += Math.sign(diff) * step;
      if (Math.abs(choice.angle - angle) < 1e-9) angle = choice.angle;
      frame++;
      angles.push({ frame, angle });
    }
    if (Math.abs(angle - choice.angle) > 1e-9) break;
    if (frame >= PB_MAX_FRAMES) break;
    if (frame === 0) {
      frame = 1;
      angles.push({ frame, angle });
    }
    const trace = traceShot(grid, w, h, choice.angle, true);
    if (!trace.landing) break;
    const spawnFrame = frame;
    const endFrame = spawnFrame + trace.frames;
    if (endFrame >= PB_MAX_FRAMES) break;
    const lx = trace.landing.x;
    const ly = trace.landing.y;
    grid[lx]![ly] = loadedColor;
    const cluster = floodSame(grid, w, h, lx, ly, loadedColor);
    const cleared: { x: number; y: number; drop: boolean }[] = [];
    let dropped = 0;
    if (cluster.length >= PB_POP_MIN) {
      for (const c of cluster) {
        grid[c.x]![c.y] = -1;
        if (!(c.x === lx && c.y === ly))
          cellEvents.push({
            frame: endFrame,
            x: c.x,
            y: c.y,
            color: -1,
          });
        pops.push({ frame: endFrame, x: c.x, y: c.y, color: loadedColor });
        cleared.push({ x: c.x, y: c.y, drop: false });
      }
      occupiedCount -= cluster.length - 1;
      // no cascade drop
      poppedCount += cluster.length;
      droppedCount += dropped;
      clearedCount += cleared.length;
      const points = cluster.length * 10 + dropped * 20;
      score += points;
      scoreEvents.push({
        frame: endFrame,
        score,
        points,
        x: lx,
        y: ly,
        cleared: cleared.length,
        dropped,
      });
    } else {
      cellEvents.push({
        frame: endFrame,
        x: lx,
        y: ly,
        color: loadedColor,
      });
      occupiedCount++;
    }
    shots.push({
      color: loadedColor,
      nextColor,
      angle: choice.angle,
      spawnFrame,
      endFrame,
      track: trace.path.map((p) => ({
        frame: spawnFrame + p.frame,
        x: p.x,
        y: p.y,
      })),
      landX: lx,
      landY: ly,
      clusterSize: cluster.length >= PB_POP_MIN ? cluster.length : 0,
      dropped,
      cleared,
    });
    frame = endFrame;
    lastActivity = endFrame;
    loadedColor = nextColor;
    nextColor = pickColor();
  }

  const totalFrames =
    n === 0
      ? PB_END_HOLD
      : Math.min(PB_MAX_FRAMES, Math.max(frame, lastActivity) + PB_END_HOLD);
  return {
    totalFrames,
    initialColors,
    bubbles,
    shots,
    cellEvents,
    pops,
    drops,
    angles,
    scoreEvents,
    score,
    clearedCount,
    poppedCount,
    droppedCount,
  };
};
