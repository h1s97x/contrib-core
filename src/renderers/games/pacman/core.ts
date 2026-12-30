import type { Board } from "../shared";

export type Dir = 0 | 1 | 2 | 3; // right, down, left, up

export const DIRS: { dx: number; dy: number; angle: number }[] = [
  { dx: 1, dy: 0, angle: 0 },
  { dx: 0, dy: 1, angle: 90 },
  { dx: -1, dy: 0, angle: 180 },
  { dx: 0, dy: -1, angle: -90 },
];

export type PacPoint = { frame: number; x: number; y: number; angle: number };

export type GhostTrack = {
  color: string;
  name: string;
  points: { frame: number; x: number; y: number }[];
  dead: { start: number; end: number }[];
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
  scoreEvents: ScoreEvent[];
  hits: number;
  pelletsLeft: number;
};

type Cell = { x: number; y: number };
type GhostState = {
  x: number;
  y: number;
  dir: Dir;
  dead: boolean;
  deadUntil: number;
  spawn: Cell;
  track: GhostTrack;
};

const GHOSTS = [
  { name: "Blinky", color: "#ff4d4d" },
  { name: "Pinky", color: "#ff8ad8" },
  { name: "Inky", color: "#44d7f0" },
  { name: "Clyde", color: "#ffb347" },
];

const END_HOLD = 10;
const MAX_FRAMES = 150;
const POWER_FRAMES = 20;

const manhattan = (a: Cell, b: Cell) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const keyOf = (x: number, y: number) => `${x}:${y}`;

const freeNeighbors = (board: Board, x: number, y: number): Cell[] => {
  const out: Cell[] = [];
  for (const [dx, dy] of [
    [0, -1],
    [-1, 0],
    [0, 1],
    [1, 0],
  ]) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < board.w && ny >= 0 && ny < board.h)
      out.push({ x: nx, y: ny });
  }
  return out;
};

const dirTo = (from: Cell, to: Cell): Dir => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 1) return 0;
  if (dy === 1) return 1;
  if (dx === -1) return 2;
  return 3;
};

const findSpawn = (board: Board, pellets: Set<string>): Cell => {
  let best: Cell = {
    x: Math.floor(board.w / 2),
    y: Math.floor(board.h / 2),
  };
  let bestScore = Number.POSITIVE_INFINITY;
  for (let y = 0; y < board.h; y++) {
    for (let x = 0; x < board.w; x++) {
      const score =
        Math.abs(x - board.w / 2) +
        Math.abs(y - board.h / 2) * 1.5 +
        (pellets.has(keyOf(x, y)) ? 30 : 0);
      if (score < bestScore) {
        best = { x, y };
        bestScore = score;
      }
    }
  }
  return best;
};

export const simulatePacman = (board: Board): PacmanSim => {
  const pelletSet = new Set<string>();
  const powerCandidates: string[] = [];
  for (const p of board.points) {
    if (p.level > 0) {
      pelletSet.add(keyOf(p.x, p.y));
      if (p.level >= 4) powerCandidates.push(keyOf(p.x, p.y));
    }
  }
  // 经典吃豆人每关只有少量能量豆；贡献图满档格较多时均匀抽样，
  // 避免能量期连成一片导致幽灵全程变蓝。
  const powerSet = new Set<string>();
  const maxPower = 4;
  if (powerCandidates.length <= maxPower) {
    for (const k of powerCandidates) powerSet.add(k);
  } else {
    for (let i = 0; i < maxPower; i++) {
      const idx = Math.round(
        (i * (powerCandidates.length - 1)) / (maxPower - 1),
      );
      powerSet.add(powerCandidates[idx]);
    }
  }
  const pelletsRemaining = new Set(pelletSet);

  const spawn = findSpawn(board, pelletsRemaining);
  const corners: Cell[] = [
    { x: 0, y: 0 },
    { x: board.w - 1, y: 0 },
    { x: 0, y: board.h - 1 },
    { x: board.w - 1, y: board.h - 1 },
  ];

  const pac = { ...spawn };
  let pacDir: Dir = 0;
  let pacAngle = 0;
  const eaten: EatenCell[] = [];
  const scoreEvents: ScoreEvent[] = [];
  const powerWindows: { start: number; end: number }[] = [];
  const pacTrack: PacPoint[] = [{ frame: 0, x: pac.x, y: pac.y, angle: 0 }];

  const ghostStates: GhostState[] = GHOSTS.map((g, i) => ({
    x: corners[i].x,
    y: corners[i].y,
    dir: corners[i].y === 0 ? 1 : 3,
    dead: false,
    deadUntil: 0,
    spawn: corners[i],
    track: {
      name: g.name,
      color: g.color,
      points: [{ frame: 0, x: corners[i].x, y: corners[i].y }],
      dead: [],
    },
  }));

  let score = 0;
  let powerUntil = -1;
  let hits = 0;
  let lastFrame = 0;

  const activePower = (tick: number) => tick <= powerUntil;

  const closePower = (tick: number) => {
    const last = powerWindows[powerWindows.length - 1];
    if (last && last.end > tick) last.end = tick;
  };

  const eatPelletAt = (x: number, y: number, tick: number) => {
    const key = keyOf(x, y);
    if (!pelletsRemaining.has(key)) return;
    pelletsRemaining.delete(key);
    const power = powerSet.has(key);
    eaten.push({ x, y, level: board.levels[x][y], frame: tick, power });
    score += power ? 50 : 10;
    scoreEvents.push({
      frame: tick,
      score,
      x,
      y,
      label: power ? "POWER!" : "+10",
    });
    if (power) {
      if (powerWindows.length) closePower(tick);
      powerUntil = tick + POWER_FRAMES;
      powerWindows.push({ start: tick, end: tick + POWER_FRAMES });
    }
  };

  // 起始格若有豆子，第 1 帧吃掉，保证静态首帧仍是完整棋盘。
  if (pelletsRemaining.has(keyOf(pac.x, pac.y))) eatPelletAt(pac.x, pac.y, 1);

  const resetRound = (tick: number) => {
    hits++;
    pac.x = spawn.x;
    pac.y = spawn.y;
    pacDir = 0;
    pacAngle = 0;
    pacTrack.push({ frame: tick, x: pac.x, y: pac.y, angle: pacAngle });
    for (let j = 0; j < ghostStates.length; j++) {
      const gg = ghostStates[j];
      gg.x = corners[j].x;
      gg.y = corners[j].y;
      gg.dead = false;
      gg.track.points.push({ frame: tick, x: gg.x, y: gg.y });
    }
    if (powerWindows.length) closePower(tick);
    powerUntil = -1;
  };

  const eatGhost = (g: GhostState, tick: number) => {
    g.dead = true;
    g.deadUntil = tick + 7;
    g.track.dead.push({ start: tick, end: g.deadUntil });
    score += 200;
    scoreEvents.push({ frame: tick, score, x: g.x, y: g.y, label: "+200" });
  };

  for (let tick = 1; tick <= MAX_FRAMES; tick++) {
    lastFrame = tick;
    if (powerUntil >= 0 && tick > powerUntil) {
      closePower(tick);
      powerUntil = -1;
    }

    // 1) 吃豆人：沿最短曼哈顿路径找最近的豆子，并避开未被吓退的幽灵。
    const pacNeighbors = freeNeighbors(board, pac.x, pac.y);
    const normalGhosts = ghostStates.filter(
      (g) => !g.dead && !activePower(tick),
    );
    const scaredGhosts = ghostStates.filter(
      (g) => !g.dead && activePower(tick),
    );
    const candidatePellets = Array.from(pelletsRemaining).map((k) => {
      const [x, y] = k.split(":").map(Number);
      return { x, y };
    });
    let nextPac = pacNeighbors[0];
    if (candidatePellets.length) {
      let bestScore = Number.POSITIVE_INFINITY;
      for (const c of pacNeighbors) {
        let nearest = Number.POSITIVE_INFINITY;
        for (const p of candidatePellets)
          nearest = Math.min(nearest, manhattan(c, p));
        let scoreValue = nearest;
        for (const g of normalGhosts) {
          const d = manhattan(c, g);
          scoreValue += d === 0 ? 80 : d === 1 ? 8 : d === 2 ? 2 : 0;
        }
        for (const g of scaredGhosts) {
          const d = manhattan(c, g);
          if (d <= 4) scoreValue -= (5 - d) * 2;
        }
        const preferred =
          c.x - pac.x === DIRS[pacDir].dx && c.y - pac.y === DIRS[pacDir].dy;
        if (scoreValue < bestScore || (scoreValue === bestScore && preferred)) {
          bestScore = scoreValue;
          nextPac = c;
        }
      }
    }
    const prevPac = { x: pac.x, y: pac.y };
    pac.x = nextPac.x;
    pac.y = nextPac.y;
    pacDir = dirTo(prevPac, nextPac);
    const targetAngle = DIRS[pacDir].angle;
    let delta = targetAngle - (pacAngle % 360);
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    pacAngle += delta;
    if (pelletsRemaining.has(keyOf(pac.x, pac.y)))
      eatPelletAt(pac.x, pac.y, tick);
    pacTrack.push({ frame: tick, x: pac.x, y: pac.y, angle: pacAngle });

    // 2) 吃豆人移动后立即判碰撞（能量豆在本帧生效）。
    let collided = false;
    for (const g of ghostStates) {
      if (g.dead || g.x !== pac.x || g.y !== pac.y) continue;
      if (activePower(tick)) eatGhost(g, tick);
      else {
        resetRound(tick);
        collided = true;
        break;
      }
    }
    if (collided) continue;

    // 3) 幽灵：速度是吃豆人的一半；四个幽灵目标各不相同。
    const blinky = ghostStates[0];
    for (let i = 0; i < ghostStates.length; i++) {
      const g = ghostStates[i];
      if (g.dead) {
        if (tick >= g.deadUntil) {
          g.dead = false;
          g.x = g.spawn.x;
          g.y = g.spawn.y;
          g.track.points.push({ frame: tick, x: g.x, y: g.y });
        }
        continue;
      }
      if ((tick + i) % 2 !== 0) continue;
      const neighbors = freeNeighbors(board, g.x, g.y);
      const nonReverse = neighbors.filter(
        (c) => !(c.x === g.x - DIRS[g.dir].dx && c.y === g.y - DIRS[g.dir].dy),
      );
      const options = nonReverse.length ? nonReverse : neighbors;
      const frightened = activePower(tick);
      let target: Cell;
      if (frightened) {
        target = { x: 2 * g.x - pac.x, y: 2 * g.y - pac.y };
      } else if (i === 0) {
        target = { x: pac.x, y: pac.y };
      } else if (i === 1) {
        target = {
          x: pac.x + DIRS[pacDir].dx * 4,
          y: pac.y + DIRS[pacDir].dy * 4,
        };
      } else if (i === 2) {
        const pivot = {
          x: pac.x + DIRS[pacDir].dx * 2,
          y: pac.y + DIRS[pacDir].dy * 2,
        };
        target = { x: pivot.x * 2 - blinky.x, y: pivot.y * 2 - blinky.y };
      } else {
        const far = manhattan(g, pac) > 8;
        target = far
          ? { x: pac.x, y: pac.y }
          : { x: board.w - 1, y: board.h - 1 };
      }
      // 面向目标距离，平局优先保持原方向。
      let step = options[0];
      let bestDist = Number.POSITIVE_INFINITY;
      for (const c of options) {
        const dist = manhattan(c, target);
        const forward =
          c.x - g.x === DIRS[g.dir].dx && c.y - g.y === DIRS[g.dir].dy;
        if (dist < bestDist || (dist === bestDist && forward)) {
          bestDist = dist;
          step = c;
        }
      }
      const prev = { x: g.x, y: g.y };
      g.x = step.x;
      g.y = step.y;
      g.dir = dirTo(prev, step);
      g.track.points.push({ frame: tick, x: g.x, y: g.y });

      // 4) 幽灵移动后判碰撞。
      if (g.x === pac.x && g.y === pac.y) {
        if (activePower(tick)) eatGhost(g, tick);
        else {
          resetRound(tick);
          collided = true;
          break;
        }
      }
    }
    if (collided) continue;

    if (pelletsRemaining.size === 0) break;
  }

  const totalFrames = Math.min(MAX_FRAMES, lastFrame) + END_HOLD;
  const lastPac = pacTrack[pacTrack.length - 1];
  pacTrack.push({
    frame: totalFrames,
    x: lastPac.x,
    y: lastPac.y,
    angle: lastPac.angle,
  });

  return {
    totalFrames,
    pac: pacTrack,
    ghosts: ghostStates.map((g) => g.track),
    eaten,
    powerWindows,
    scoreEvents,
    hits,
    pelletsLeft: pelletsRemaining.size,
  };
};
