import type { Board } from "../shared";

export type Dir = 0 | 1 | 2 | 3; // right, down, left, up

export const DIRS: { dx: number; dy: number; angle: number }[] = [
  { dx: 1, dy: 0, angle: 0 },
  { dx: 0, dy: 1, angle: 90 },
  { dx: -1, dy: 0, angle: 180 },
  { dx: 0, dy: -1, angle: -90 },
];

export const PACMAN_WIDTH = 53;
export const PACMAN_HEIGHT = 7;
export const POWER_FRAMES = 15;
export const SCATTER_FRAMES = 35;
export const CHASE_FRAMES = 100;
export const DEATH_FRAMES = 10;
export const PACMAN_HOME = { x: 26, y: 3 } as const;
export const PACMAN_START = { x: 0, y: 1 } as const;
export const PACMAN_BONUS_CELL = 52;
export const GHOST_EXIT = { x: 26, y: 1 } as const;
export const PACMAN_MAX_FRAMES = 2400;

/** 墙段：[边界序号, 起点, 跨度]（单位：格）。 */
export const PACMAN_H_WALLS: readonly (readonly [number, number, number])[] = [
  [1, 8, 4],
  [1, 21, 3],
  [1, 29, 3],
  [1, 41, 4],
  [2, 0, 2],
  [2, 6, 4],
  [2, 13, 6],
  [2, 25, 1],
  [2, 27, 1],
  [2, 34, 6],
  [2, 43, 4],
  [2, 51, 2],
  [3, 2, 2],
  [3, 18, 1],
  [3, 34, 1],
  [3, 49, 2],
  [4, 8, 4],
  [4, 19, 2],
  [4, 25, 3],
  [4, 32, 2],
  [4, 41, 4],
  [5, 0, 2],
  [5, 4, 1],
  [5, 13, 6],
  [5, 20, 2],
  [5, 31, 2],
  [5, 34, 6],
  [5, 48, 1],
  [5, 51, 2],
  [6, 1, 2],
  [6, 5, 2],
  [6, 46, 2],
  [6, 50, 2],
];

export const PACMAN_V_WALLS: readonly (readonly [number, number, number])[] = [
  [3, 4, 1],
  [4, 1, 4],
  [6, 2, 3],
  [8, 4, 2],
  [12, 1, 1],
  [12, 3, 1],
  [16, 2, 1],
  [16, 4, 1],
  [19, 3, 1],
  [20, 5, 1],
  [21, 1, 3],
  [22, 5, 1],
  [25, 2, 2],
  [28, 2, 2],
  [31, 5, 1],
  [32, 1, 3],
  [33, 5, 1],
  [34, 3, 1],
  [37, 2, 1],
  [37, 4, 1],
  [41, 1, 1],
  [41, 3, 1],
  [45, 4, 2],
  [47, 2, 3],
  [49, 1, 4],
  [50, 4, 1],
];

export type PacmanWall = {
  id: string;
  kind: "h" | "v";
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * 把 59 段墙换算成 2px 缝里的矩形；坐标为相对网格左上角（格距 22px）。
 * 横墙 wh-{起点列}-{边界行}，竖墙 wv-{边界列}-{起始行}。
 */
export const pacmanWallsAt = (gridTop: number): PacmanWall[] => {
  const walls: PacmanWall[] = [];
  for (const [boundary, start, len] of PACMAN_H_WALLS) {
    walls.push({
      id: `wh-${start}-${boundary}`,
      kind: "h",
      x: start * 22 - 2,
      y: gridTop + boundary * 22 - 2,
      width: len * 22,
      height: 2,
    });
  }
  for (const [boundary, start, len] of PACMAN_V_WALLS) {
    walls.push({
      id: `wv-${boundary}-${start}`,
      kind: "v",
      x: boundary * 22 - 2,
      y: gridTop + start * 22 - 2,
      width: 2,
      height: len * 22,
    });
  }
  return walls;
};

export type PacFill = "normal" | "hurt" | "dead";
export type PacPoint = {
  frame: number;
  x: number;
  y: number;
  dir: Dir;
  angle: number;
  fill: PacFill;
};

export type GhostMode = "house" | "normal" | "scared" | "eyes";

export type GhostPoint = {
  frame: number;
  x: number;
  y: number;
  dir: Dir;
  mode: GhostMode;
};

export type GhostTrack = {
  color: string;
  name: string;
  points: GhostPoint[];
};

export type EatenCell = {
  x: number;
  y: number;
  level: number;
  frame: number;
  power: boolean;
};

export type ScoreEvent = {
  frame: number;
  score: number;
  x: number;
  y: number;
  label: string;
};

export type PacmanSim = {
  totalFrames: number;
  pac: PacPoint[];
  ghosts: GhostTrack[];
  eaten: EatenCell[];
  powerWindows: { start: number; end: number }[];
  hurtWindows: { start: number; end: number }[];
  deaths: { start: number; end: number }[];
  scoreEvents: ScoreEvent[];
  hits: number;
  ghostEaten: number;
  pelletCount: number;
  pelletsLeft: number;
  maze: {
    wallCount: number;
    connected: boolean;
    deadEnds: number;
  };
};

const GHOSTS = [
  { name: "Blinky", color: "#ff4d4d" },
  { name: "Inky", color: "#44d7f0" },
  { name: "Pinky", color: "#ff8ad8" },
  { name: "Clyde", color: "#ffb347" },
] as const;

const GHOST_STARTS: readonly { x: number; y: number; delay: number }[] = [
  { x: 26, y: 1, delay: 0 },
  { x: 25, y: 3, delay: 9 },
  { x: 26, y: 3, delay: 19 },
  { x: 27, y: 3, delay: 29 },
];

const SCATTER_CORNERS: readonly { x: number; y: number }[] = [
  { x: 52, y: 0 },
  { x: 52, y: 6 },
  { x: 0, y: 0 },
  { x: 0, y: 6 },
];

const OPPOSITE: readonly Dir[] = [2, 3, 0, 1];
const DIR_PRIORITY: readonly Dir[] = [3, 2, 1, 0];
const CELL_COUNT = PACMAN_WIDTH * PACMAN_HEIGHT;
const indexOf = (x: number, y: number) => y * PACMAN_WIDTH + x;
const xOf = (i: number) => i % PACMAN_WIDTH;
const yOf = (i: number) => Math.floor(i / PACMAN_WIDTH);
const edgeKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

const BLOCKED = (() => {
  const set = new Set<string>();
  for (const [boundary, start, len] of PACMAN_H_WALLS) {
    for (let x = start; x < start + len; x++)
      set.add(edgeKey(indexOf(x, boundary - 1), indexOf(x, boundary)));
  }
  for (const [boundary, start, len] of PACMAN_V_WALLS) {
    for (let y = start; y < start + len; y++)
      set.add(edgeKey(indexOf(boundary - 1, y), indexOf(boundary, y)));
  }
  return set;
})();

/** 4 邻接表：顺序固定为右、下、左、上，供移动与 BFS 复用。 */
const ADJ: number[][] = Array.from({ length: CELL_COUNT }, () => []);
for (let y = 0; y < PACMAN_HEIGHT; y++) {
  for (let x = 0; x < PACMAN_WIDTH; x++) {
    const from = indexOf(x, y);
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || nx >= PACMAN_WIDTH || ny < 0 || ny >= PACMAN_HEIGHT)
        continue;
      const to = indexOf(nx, ny);
      if (BLOCKED.has(edgeKey(from, to))) continue;
      ADJ[from].push(to);
    }
  }
}

export const pacmanNeighbors = (x: number, y: number) =>
  ADJ[indexOf(x, y)].map((i) => ({ x: xOf(i), y: yOf(i) }));

export const dirBetween = (
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): Dir => {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (dx === 1) return 0;
  if (dy === 1) return 1;
  if (dx === -1) return 2;
  return 3;
};

const mazeStats = () => {
  let removed = 0;
  for (let y = 0; y < PACMAN_HEIGHT; y++)
    for (let x = 0; x < PACMAN_WIDTH; x++) {
      if (
        x + 1 < PACMAN_WIDTH &&
        BLOCKED.has(edgeKey(indexOf(x, y), indexOf(x + 1, y)))
      )
        removed++;
      if (
        y + 1 < PACMAN_HEIGHT &&
        BLOCKED.has(edgeKey(indexOf(x, y), indexOf(x, y + 1)))
      )
        removed++;
    }
  const seen = new Uint8Array(CELL_COUNT);
  const queue = new Int16Array(CELL_COUNT);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  seen[0] = 1;
  while (head < tail) {
    const cur = queue[head++]!;
    for (const to of ADJ[cur]!) {
      if (seen[to]) continue;
      seen[to] = 1;
      queue[tail++] = to;
    }
  }
  let connectedNodes = 0;
  let deadEnds = 0;
  for (let i = 0; i < CELL_COUNT; i++) {
    if (seen[i]) connectedNodes++;
    if (ADJ[i]!.length <= 1) deadEnds++;
  }
  return {
    connected: connectedNodes === CELL_COUNT,
    deadEnds,
    removed,
    wallCount: PACMAN_H_WALLS.length + PACMAN_V_WALLS.length,
  };
};

const MAZE = mazeStats();

/** 固定种子，受惊乱走与关键随机选择可复现。 */
const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4_294_967_296;
  };
};

const bfsFrom = (sources: number | number[]): Int16Array => {
  const dist = new Int16Array(CELL_COUNT);
  dist.fill(-1);
  const queue = new Int16Array(CELL_COUNT);
  let head = 0;
  let tail = 0;
  const list = Array.isArray(sources) ? sources : [sources];
  for (const s of list) {
    if (s < 0 || s >= CELL_COUNT || dist[s]! >= 0) continue;
    dist[s] = 0;
    queue[tail++] = s;
  }
  while (head < tail) {
    const cur = queue[head++]!;
    const nd = dist[cur]! + 1;
    for (const to of ADJ[cur]!) {
      if (dist[to]! >= 0) continue;
      dist[to] = nd;
      queue[tail++] = to;
    }
  }
  return dist;
};

const phaseOf = (frame: number) =>
  frame % (SCATTER_FRAMES + CHASE_FRAMES) < SCATTER_FRAMES
    ? "scatter"
    : "chase";

type GhostState = {
  name: string;
  color: string;
  x: number;
  y: number;
  dir: Dir;
  mode: GhostMode;
  releaseFrame: number;
  lastScaredMove: number;
  pendingReverse: boolean;
  points: GhostPoint[];
};

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));

/**
 * 模拟一局吃豆人：
 * - 固定 59 段真墙碰撞；BFS 找最近豆子并吃完全部活跃格；
 * - 四鬼散开 7s / 追逐 20s 交替并反向，屋内冻结按顺序释放；
 * - 第四档格（level≥4）即大力丸：受惊 15 帧半速，被吃后眼睛 BFS 回 (26,3)；
 * - 吃豆人被抓死亡 10 帧并重置，期间灰屏；吃大力丸 15 帧红屏。
 */
export const simulatePacman = (board: Board): PacmanSim => {
  const width = Math.min(board.w, PACMAN_WIDTH);
  const height = Math.min(board.h, PACMAN_HEIGHT);
  const pellets = new Uint8Array(CELL_COUNT);
  const powerCells = new Uint8Array(CELL_COUNT);
  const activeIndices: number[] = [];
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const level = board.levels[x]?.[y] ?? 0;
      if (level <= 0) continue;
      const idx = indexOf(x, y);
      pellets[idx] = 1;
      if (level >= 4) powerCells[idx] = 1;
      activeIndices.push(idx);
    }
  }
  let remaining = activeIndices.length;
  const totalPellets = remaining;
  const rng = seededRandom(0x5041434d);

  const pelletList = () => {
    const list: number[] = [];
    for (let i = 0; i < CELL_COUNT; i++) if (pellets[i]) list.push(i);
    return list;
  };
  let pelletDist = bfsFrom(pelletList());

  const eaten: EatenCell[] = [];
  const scoreEvents: ScoreEvent[] = [];
  const powerWindows: { start: number; end: number }[] = [];
  const hurtWindows: { start: number; end: number }[] = [];
  const deaths: { start: number; end: number }[] = [];

  const pac: PacPoint = {
    frame: 0,
    x: PACMAN_START.x,
    y: PACMAN_START.y,
    dir: 3,
    angle: DIRS[3]!.angle,
    fill: "normal",
  };
  const pacTrack: PacPoint[] = [{ ...pac }];

  const ghostStates: GhostState[] = GHOSTS.map((g, i) => {
    const start = GHOST_STARTS[i]!;
    const state: GhostState = {
      name: g.name,
      color: g.color,
      x: start.x,
      y: start.y,
      dir: i === 0 ? 0 : 3,
      mode: i === 0 ? "normal" : "house",
      releaseFrame: start.delay,
      lastScaredMove: -999,
      pendingReverse: false,
      points: [
        {
          frame: 0,
          x: start.x,
          y: start.y,
          dir: i === 0 ? 0 : 3,
          mode: i === 0 ? "normal" : "house",
        },
      ],
    };
    return state;
  });

  let score = 0;
  let powerUntil = -1;
  let hurtUntil = -1;
  let dead = false;
  let respawnFrame = 0;
  let hits = 0;
  let ghostEaten = 0;
  let lastFrame = 0;
  let lastPhase = phaseOf(0);
  const totalFramesCap = PACMAN_MAX_FRAMES;

  const closeWindow = (
    list: { start: number; end: number }[],
    frame: number,
  ) => {
    const last = list[list.length - 1];
    if (last && last.end > frame) last.end = frame;
  };

  const resetGhosts = (frame: number) => {
    ghostStates.forEach((g, i) => {
      const start = GHOST_STARTS[i]!;
      g.x = start.x;
      g.y = start.y;
      g.dir = i === 0 ? 0 : 3;
      g.mode = i === 0 ? "normal" : "house";
      g.releaseFrame = frame + start.delay;
      g.lastScaredMove = -999;
      g.pendingReverse = false;
    });
    lastPhase = phaseOf(frame);
  };

  const eatCellAt = (idx: number, frame: number) => {
    if (!pellets[idx]) return false;
    pellets[idx] = 0;
    remaining--;
    const x = xOf(idx);
    const y = yOf(idx);
    const level = board.levels[x]?.[y] ?? 1;
    const power = powerCells[idx] === 1;
    eaten.push({ x, y, level, frame, power });
    score += power ? 50 : 10;
    scoreEvents.push({
      frame,
      score,
      x,
      y,
      label: power ? "POWER!" : "+10",
    });
    if (power) {
      if (powerUntil >= 0) {
        closeWindow(powerWindows, frame);
        closeWindow(hurtWindows, frame);
      }
      powerUntil = frame + POWER_FRAMES;
      hurtUntil = frame + POWER_FRAMES;
      powerWindows.push({ start: frame, end: frame + POWER_FRAMES });
      hurtWindows.push({ start: frame, end: frame + POWER_FRAMES });
      for (const g of ghostStates) {
        if (g.mode === "normal" || g.mode === "scared") {
          g.mode = "scared";
          g.lastScaredMove = -999;
          g.pendingReverse = true;
        }
      }
    }
    pelletDist = bfsFrom(pelletList());
    return true;
  };

  const dirToIndex = (from: number, to: number): Dir => {
    const dx = xOf(to) - xOf(from);
    const dy = yOf(to) - yOf(from);
    if (dx === 1) return 0;
    if (dy === 1) return 1;
    if (dx === -1) return 2;
    return 3;
  };

  const choosePacNext = (
    cur: number,
    dir: Dir,
    danger: Int16Array,
  ): number | null => {
    let best = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    let bestSame = false;
    let bestPri = 99;
    const rev = OPPOSITE[dir]!;
    for (const to of ADJ[cur]!) {
      const d = pelletDist[to]!;
      if (d < 0) continue;
      const cost = d + danger[to]!;
      const nd = dirToIndex(cur, to);
      const same = nd === dir;
      let pri = DIR_PRIORITY.indexOf(nd);
      if (nd === rev) pri += 4;
      if (
        cost < bestDist ||
        (cost === bestDist &&
          (same && !bestSame ? true : same === bestSame && pri < bestPri))
      ) {
        best = to;
        bestDist = cost;
        bestSame = same;
        bestPri = pri;
      }
    }
    return best < 0 ? null : best;
  };

  const buildDanger = () => {
    const danger = new Int16Array(CELL_COUNT);
    for (const g of ghostStates) {
      if (g.mode !== "normal") continue;
      const dist = bfsFrom(indexOf(g.x, g.y));
      for (let i = 0; i < CELL_COUNT; i++) {
        const d = dist[i]!;
        if (d < 0 || d > 5) continue;
        danger[i] = Math.max(danger[i]!, (6 - d) * 8);
      }
    }
    return danger;
  };

  const chooseGhostStep = (
    g: GhostState,
    options: number[],
    targetIdx: number,
    targetDist?: Int16Array,
  ): number => {
    if (!options.length) return indexOf(g.x, g.y);
    let best = options[0]!;
    let bestD = Number.POSITIVE_INFINITY;
    let bestPri = 99;
    const dist = targetDist ?? bfsFrom(targetIdx);
    for (const to of options) {
      const d = dist[to]!;
      const nd = dirToIndex(indexOf(g.x, g.y), to);
      const pri = DIR_PRIORITY.indexOf(nd);
      if (d < bestD || (d === bestD && pri < bestPri)) {
        best = to;
        bestD = d;
        bestPri = pri;
      }
    }
    return best;
  };

  const moveGhostOne = (g: GhostState, next: number, baseDir?: Dir) => {
    const from = indexOf(g.x, g.y);
    g.x = xOf(next);
    g.y = yOf(next);
    g.dir = baseDir ?? dirToIndex(from, next);
  };

  const ghostTarget = (g: GhostState, index: number, frame: number) => {
    if (phaseOf(frame) === "scatter") {
      const corner = SCATTER_CORNERS[index]!;
      return { x: corner.x, y: corner.y };
    }
    if (index === 0) return { x: pac.x, y: pac.y };
    if (index === 1) {
      const pivotX = pac.x + DIRS[pac.dir]!.dx * 2;
      const pivotY = pac.y + DIRS[pac.dir]!.dy * 2;
      const blinky = ghostStates[0]!;
      return { x: pivotX * 2 - blinky.x, y: pivotY * 2 - blinky.y };
    }
    if (index === 2) {
      const aheadX = pac.x + DIRS[pac.dir]!.dx * 4;
      const aheadY = pac.y + DIRS[pac.dir]!.dy * 4;
      return {
        x: aheadX + (pac.dir === 3 ? -4 : 0),
        y: aheadY,
      };
    }
    const blinky = ghostStates[0]!;
    const far = Math.abs(g.x - pac.x) + Math.abs(g.y - pac.y) > 8;
    return far ? { x: pac.x, y: pac.y } : { x: blinky.x, y: blinky.y };
  };

  const moveGhost = (g: GhostState, index: number, frame: number) => {
    const cur = indexOf(g.x, g.y);
    if (g.mode === "eyes") {
      if (g.x === PACMAN_HOME.x && g.y === PACMAN_HOME.y) {
        g.mode = "house";
        g.releaseFrame = frame;
        return;
      }
      const target = indexOf(PACMAN_HOME.x, PACMAN_HOME.y);
      const options = ADJ[cur]!.filter((to) => to !== cur);
      if (!options.length) return;
      const next = chooseGhostStep(g, options, target);
      moveGhostOne(g, next);
      if (g.x === PACMAN_HOME.x && g.y === PACMAN_HOME.y) {
        g.mode = "house";
        g.releaseFrame = frame;
      }
      return;
    }

    if (g.mode === "house") {
      if (frame < g.releaseFrame) return;
      if (g.x === GHOST_EXIT.x && g.y === GHOST_EXIT.y) {
        g.mode = "normal";
        g.pendingReverse = false;
        return;
      }
      const exit = indexOf(GHOST_EXIT.x, GHOST_EXIT.y);
      const options = ADJ[cur]!;
      const next = chooseGhostStep(g, options, exit);
      moveGhostOne(g, next);
      if (g.x === GHOST_EXIT.x && g.y === GHOST_EXIT.y) {
        g.mode = "normal";
        g.pendingReverse = false;
      }
      return;
    }

    if (g.mode === "scared") {
      if (frame - g.lastScaredMove < 2) return;
      g.lastScaredMove = frame;
    }

    const rev = OPPOSITE[g.dir]!;
    let options = ADJ[cur]!.filter((to) => dirToIndex(cur, to) !== rev);
    if (!options.length) options = [...(ADJ[cur] ?? [])];

    if (g.pendingReverse) {
      const back = ADJ[cur]!.find((to) => dirToIndex(cur, to) === rev);
      g.pendingReverse = false;
      if (back !== undefined) {
        moveGhostOne(g, back, rev);
        return;
      }
    }

    if (g.mode === "scared") {
      const pick = Math.min(
        options.length - 1,
        Math.floor(rng() * options.length),
      );
      moveGhostOne(g, options[pick]!);
      return;
    }

    const target = ghostTarget(g, index, frame);
    const tx = clamp(Math.round(target.x), PACMAN_WIDTH - 1);
    const ty = clamp(Math.round(target.y), PACMAN_HEIGHT - 1);
    const next = chooseGhostStep(g, options, indexOf(tx, ty));
    moveGhostOne(g, next);
  };

  const killPac = (frame: number) => {
    if (dead) return;
    dead = true;
    respawnFrame = frame + DEATH_FRAMES;
    hits++;
    deaths.push({ start: frame, end: respawnFrame });
    if (powerUntil >= 0) {
      closeWindow(powerWindows, frame);
      closeWindow(hurtWindows, frame);
      powerUntil = -1;
    }
    hurtUntil = -1;
    for (const g of ghostStates) {
      if (g.mode === "scared") g.mode = "normal";
    }
  };

  const eatGhost = (g: GhostState, frame: number) => {
    if (g.mode !== "scared") return;
    g.mode = "eyes";
    g.lastScaredMove = -999;
    g.pendingReverse = false;
    ghostEaten++;
    score += 200;
    scoreEvents.push({ frame, score, x: g.x, y: g.y, label: "+200" });
  };

  const resolveCollisions = (frame: number): boolean => {
    for (const g of ghostStates) {
      if (g.x !== pac.x || g.y !== pac.y) continue;
      if (g.mode === "scared") {
        eatGhost(g, frame);
      } else if (g.mode === "normal") {
        killPac(frame);
        return true;
      }
    }
    return false;
  };

  let frame = 1;
  for (; frame <= totalFramesCap; frame++) {
    lastFrame = frame;

    if (dead && frame < respawnFrame) {
      pacTrack.push({
        frame,
        x: pac.x,
        y: pac.y,
        dir: pac.dir,
        angle: pac.angle,
        fill: "dead",
      });
      for (const g of ghostStates) {
        g.points.push({
          frame,
          x: g.x,
          y: g.y,
          dir: g.dir,
          mode: g.mode,
        });
      }
      continue;
    }

    if (dead && frame >= respawnFrame) {
      dead = false;
      pac.x = PACMAN_START.x;
      pac.y = PACMAN_START.y;
      pac.dir = 3;
      pac.angle = DIRS[3]!.angle;
      resetGhosts(frame);
      hurtUntil = -1;
    }

    if (powerUntil >= 0 && frame >= powerUntil) {
      powerUntil = -1;
      for (const g of ghostStates) {
        if (g.mode === "scared") g.mode = "normal";
      }
    }

    const phase = phaseOf(frame);
    if (phase !== lastPhase) {
      lastPhase = phase;
      for (const g of ghostStates) {
        if (g.mode === "normal" || g.mode === "scared") g.pendingReverse = true;
      }
    }

    // 起点格若本身有豆，第 1 帧先吃掉，避免离开后遗漏。
    if (frame === 1) eatCellAt(indexOf(pac.x, pac.y), frame);

    if (remaining > 0) {
      const next = choosePacNext(indexOf(pac.x, pac.y), pac.dir, buildDanger());
      if (next !== null) {
        const from = indexOf(pac.x, pac.y);
        pac.x = xOf(next);
        pac.y = yOf(next);
        pac.dir = dirToIndex(from, next);
        pac.angle = DIRS[pac.dir]!.angle;
        eatCellAt(next, frame);
      }
    }

    let died = resolveCollisions(frame);

    if (!died) {
      ghostStates.forEach((g, i) => {
        if (dead) return;
        moveGhost(g, i, frame);
      });
      died = resolveCollisions(frame);
    }

    const fill: PacFill = dead ? "dead" : frame < hurtUntil ? "hurt" : "normal";
    pacTrack.push({
      frame,
      x: pac.x,
      y: pac.y,
      dir: pac.dir,
      angle: pac.angle,
      fill,
    });
    for (const g of ghostStates) {
      g.points.push({
        frame,
        x: g.x,
        y: g.y,
        dir: g.dir,
        mode: g.mode,
      });
    }

    if (remaining === 0) break;
  }

  const tail = 5;
  const totalFrames = Math.min(totalFramesCap, lastFrame) + tail;
  const lastPac = pacTrack[pacTrack.length - 1]!;
  const lastGhost = ghostStates.map((g) => g.points[g.points.length - 1]!);
  for (
    let f = pacTrack[pacTrack.length - 1]!.frame + 1;
    f <= totalFrames;
    f++
  ) {
    pacTrack.push({
      ...lastPac,
      frame: f,
      fill: dead ? "dead" : lastPac.fill,
    });
    ghostStates.forEach((g, i) => {
      const p = lastGhost[i]!;
      g.points.push({ ...p, frame: f });
    });
  }

  return {
    totalFrames,
    pac: pacTrack,
    ghosts: ghostStates.map((g) => ({
      name: g.name,
      color: g.color,
      points: g.points,
    })),
    eaten,
    powerWindows,
    hurtWindows,
    deaths,
    scoreEvents,
    hits,
    ghostEaten,
    pelletCount: totalPellets,
    pelletsLeft: remaining,
    maze: {
      wallCount: MAZE.wallCount,
      connected: MAZE.connected,
      deadEnds: MAZE.deadEnds,
    },
  };
};
