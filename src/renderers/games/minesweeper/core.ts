import type { Board } from "../shared";

export type MinesweeperReveal = {
  x: number;
  y: number;
  frame: number;
  number: number;
  level: number;
};

export type MinesweeperFlag = {
  x: number;
  y: number;
  frame: number;
  level: number;
};

export type MinesweeperAction = {
  frame: number;
  x: number;
  y: number;
  kind: "reveal" | "flag";
  points: number;
  count: number;
};

export type MinesweeperScoreEvent = {
  frame: number;
  score: number;
  points: number;
  x: number;
  y: number;
  kind: "reveal" | "flag";
};

export type MinesweeperMine = { x: number; y: number; level: number };

export type MinesweeperSim = {
  totalFrames: number;
  mines: MinesweeperMine[];
  actions: MinesweeperAction[];
  reveals: MinesweeperReveal[];
  flags: MinesweeperFlag[];
  cursor: { frame: number; x: number; y: number }[];
  scoreEvents: MinesweeperScoreEvent[];
  score: number;
  revealedCount: number;
  flaggedCount: number;
  mineCount: number;
};

const END_HOLD = 10;
const MAX_FRAMES = 140;
const MAX_MINES = 36;
const keyOf = (x: number, y: number) => `${x}:${y}`;

const lcg = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const shuffle = <T>(items: T[], rand: () => number) => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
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

export const simulateMinesweeper = (board: Board): MinesweeperSim => {
  const { w, h } = board;
  const startX = Math.floor(w / 2);
  const startY = Math.floor(h / 2);
  const safeZone = new Set<string>();
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++)
      safeZone.add(keyOf(startX + dx, startY + dy));

  const rand = lcg(0x4d535733);
  const hot: { x: number; y: number }[] = [];
  const cold: { x: number; y: number }[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (safeZone.has(keyOf(x, y))) continue;
      if (board.levels[x][y] >= 3) hot.push({ x, y });
      else cold.push({ x, y });
    }
  }
  shuffle(hot, rand);
  shuffle(cold, rand);
  const ordered = [...hot, ...cold];
  const mineTarget = Math.min(
    ordered.length,
    Math.max(1, Math.min(MAX_MINES, Math.round(w * h * 0.12))),
  );
  const mineSet = new Set<string>();
  const mines: MinesweeperMine[] = [];
  for (const cell of ordered.slice(0, mineTarget)) {
    mineSet.add(keyOf(cell.x, cell.y));
    mines.push({
      x: cell.x,
      y: cell.y,
      level: board.levels[cell.x][cell.y],
    });
  }

  const adj: number[][] = Array.from({ length: w }, () =>
    Array<number>(h).fill(0),
  );
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let count = 0;
      for (const [dx, dy] of NEIGHBORS) {
        if (mineSet.has(keyOf(x + dx, y + dy))) count++;
      }
      adj[x][y] = count;
    }
  }

  const revealed: boolean[][] = Array.from({ length: w }, () =>
    Array<boolean>(h).fill(false),
  );
  const flagged: boolean[][] = Array.from({ length: w }, () =>
    Array<boolean>(h).fill(false),
  );
  const reveals: MinesweeperReveal[] = [];
  const flags: MinesweeperFlag[] = [];
  const actions: MinesweeperAction[] = [];
  const scoreEvents: MinesweeperScoreEvent[] = [];
  const cursor: { frame: number; x: number; y: number }[] = [
    { frame: 0, x: startX, y: startY },
  ];
  let score = 0;
  let revealedCount = 0;
  let flaggedCount = 0;
  let lastFrame = 0;

  const floodReveal = (sx: number, sy: number, frame: number) => {
    const stack: { x: number; y: number }[] = [{ x: sx, y: sy }];
    const cells: { x: number; y: number; level: number }[] = [];
    while (stack.length) {
      const { x, y } = stack.pop()!;
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      if (revealed[x][y] || flagged[x][y]) continue;
      if (mineSet.has(keyOf(x, y))) continue;
      revealed[x][y] = true;
      revealedCount++;
      const number = adj[x][y];
      const level = board.levels[x][y];
      reveals.push({ x, y, frame, number, level });
      cells.push({ x, y, level });
      if (number === 0) {
        for (const [dx, dy] of NEIGHBORS) {
          if (!revealed[x + dx]?.[y + dy]) stack.push({ x: x + dx, y: y + dy });
        }
      }
    }
    return cells;
  };

  const pointsFor = (cells: { level: number }[]) =>
    cells.reduce((sum, c) => sum + 10 * Math.max(1, c.level), 0);

  // 首帧先翻开安全区，静态预览里也能看到贡献色块和数字。
  const opening = floodReveal(startX, startY, 0);
  const openingPoints = pointsFor(opening);
  const openingAction: MinesweeperAction = {
    frame: 0,
    x: startX,
    y: startY,
    kind: "reveal",
    points: openingPoints,
    count: opening.length,
  };
  actions.push(openingAction);
  score += openingPoints;
  scoreEvents.push({
    frame: 0,
    score,
    points: openingPoints,
    x: startX,
    y: startY,
    kind: "reveal",
  });

  let frame = 0;
  let done = revealedCount + flaggedCount >= w * h;
  for (let y = 0; y < h && !done; y++) {
    for (let x = 0; x < w && !done; x++) {
      if (revealed[x][y] || flagged[x][y]) continue;
      if (frame >= MAX_FRAMES) {
        done = true;
        break;
      }
      if (mineSet.has(keyOf(x, y))) {
        frame++;
        flagged[x][y] = true;
        flaggedCount++;
        const level = board.levels[x][y];
        const points = 10 * Math.max(1, level);
        score += points;
        flags.push({ x, y, frame, level });
        scoreEvents.push({ frame, score, points, x, y, kind: "flag" });
        actions.push({ frame, x, y, kind: "flag", points, count: 1 });
        cursor.push({ frame, x, y });
        lastFrame = frame;
      } else {
        frame++;
        const cells = floodReveal(x, y, frame);
        if (!cells.length) continue;
        const points = pointsFor(cells);
        score += points;
        scoreEvents.push({ frame, score, points, x, y, kind: "reveal" });
        actions.push({
          frame,
          x,
          y,
          kind: "reveal",
          points,
          count: cells.length,
        });
        cursor.push({ frame, x, y });
        lastFrame = frame;
      }
      if (revealedCount + flaggedCount >= w * h) done = true;
    }
  }

  const totalFrames = Math.min(MAX_FRAMES, lastFrame) + END_HOLD;
  return {
    totalFrames,
    mines,
    actions,
    reveals,
    flags,
    cursor,
    scoreEvents,
    score,
    revealedCount,
    flaggedCount,
    mineCount: mines.length,
  };
};
