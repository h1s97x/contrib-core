import type { Board } from "../shared";

export type Tetromino = "I" | "O" | "T" | "S" | "Z" | "J" | "L";

export type TetrisPiece = {
  kind: Tetromino;
  spawnFrame: number;
  landFrame: number;
  /** 4 个方块的逐帧位置（索引与形状旋转保持稳定对应） */
  tracks: { frame: number; x: number; y: number }[][];
  lost: boolean[];
  clearedFrames: (number | null)[];
};

export type TetrisClearedCell =
  | { kind: "contribution"; x: number; y: number; level: number }
  | {
      kind: "piece";
      x: number;
      y: number;
      pieceIndex: number;
      cellIndex: number;
    };

export type TetrisClearEvent = {
  frame: number;
  cells: TetrisClearedCell[];
  runs: { y: number; from: number; to: number }[];
  points: number;
  score: number;
  contributions: number;
};

export type TetrisScoreEvent = {
  frame: number;
  score: number;
  points: number;
  x: number;
  y: number;
};

export type TetrisSim = {
  totalFrames: number;
  fadeStart: number;
  fadeFrames: number;
  pieces: TetrisPiece[];
  clearEvents: TetrisClearEvent[];
  scoreEvents: TetrisScoreEvent[];
  score: number;
  lines: number;
  clearedContributions: number;
  pieceCount: number;
};

type Pos = [number, number];
type BoardCell =
  | { kind: "empty" }
  | { kind: "contribution"; level: number }
  | { kind: "piece"; pieceIndex: number; cellIndex: number };

const END_HOLD = 12;
const MAX_FRAMES = 130;
const MAX_PIECES = 18;
const MAX_IDLE = 7;
const FADE_FRAMES = 8;
const LINE_LENGTH = 5;
const LEVEL_POINTS = [0, 10, 20, 30, 50];
const keyOf = (x: number, y: number) => `${x}:${y}`;

export const TETROMINO_COLORS: Record<Tetromino, string> = {
  I: "#22d3ee",
  O: "#facc15",
  T: "#a855f7",
  S: "#4ade80",
  Z: "#f87171",
  J: "#60a5fa",
  L: "#fb923c",
};

/**
 * 每种方块的初始形状，坐标顺序在四次旋转中保持不变，
 * 这样渲染器可以按方块索引连续追踪轨迹。
 */
const SHAPES: Record<Tetromino, Pos[]> = {
  I: [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
  O: [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  T: [
    [1, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ],
  S: [
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1],
  ],
  Z: [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
  ],
  J: [
    [0, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ],
  L: [
    [2, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ],
};

const normalize = (cells: Pos[]): Pos[] => {
  const minX = Math.min(...cells.map((c) => c[0]));
  const minY = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => [x - minX, y - minY]);
};

const rotateOnce = (cells: Pos[]): Pos[] =>
  normalize(cells.map(([x, y]) => [-y, x]));

const orientationsOf = (kind: Tetromino): Pos[][] => {
  const list: Pos[][] = [SHAPES[kind]];
  for (let i = 1; i < 4; i++) {
    const next = rotateOnce(list[list.length - 1]);
    const prev = list[list.length - 1];
    if (next.every((c, idx) => c[0] === prev[idx][0] && c[1] === prev[idx][1]))
      break;
    list.push(next);
  }
  return list;
};

const ORIENTATIONS: Record<Tetromino, Pos[][]> = {
  I: orientationsOf("I"),
  O: orientationsOf("O"),
  T: orientationsOf("T"),
  S: orientationsOf("S"),
  Z: orientationsOf("Z"),
  J: orientationsOf("J"),
  L: orientationsOf("L"),
};
const KINDS: Tetromino[] = ["I", "O", "T", "S", "Z", "J", "L"];
const sizeOf = (shape: Pos[]) => ({
  w: Math.max(...shape.map((c) => c[0])) + 1,
  h: Math.max(...shape.map((c) => c[1])) + 1,
});

const createBag = (seed: number) => {
  let state = seed >>> 0;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  let bag: Tetromino[] = [];
  return (): Tetromino => {
    if (!bag.length) {
      bag = [...KINDS];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return bag.pop()!;
  };
};

const cloneBoard = (board: BoardCell[][]): BoardCell[][] =>
  board.map((col) => col.map((cell) => ({ ...cell })));

type DropResult = {
  cells: { x: number; y: number }[];
  supports: { x: number; y: number }[];
  lost: number;
  offsetX: number;
  offsetY: number;
};

const dropPiece = (
  board: BoardCell[][],
  shape: Pos[],
  offsetX: number,
): DropResult | null => {
  const w = board.length;
  const h = board[0].length;
  const height = sizeOf(shape).h;
  const fits = (offsetY: number) =>
    shape.every(([sx, sy]) => {
      const cx = sx + offsetX;
      const cy = sy + offsetY;
      if (cx < 0 || cx >= w || cy >= h) return false;
      return cy < 0 || board[cx][cy].kind === "empty";
    });
  let offsetY = -height;
  if (!fits(offsetY)) return null;
  while (fits(offsetY + 1)) offsetY++;
  const landed = shape.map(([sx, sy]) => ({
    x: sx + offsetX,
    y: sy + offsetY,
  }));
  const cells = landed.filter((c) => c.y >= 0);
  if (!cells.length) return null;
  const landedKeys = new Set(landed.map((c) => keyOf(c.x, c.y)));
  const supports: { x: number; y: number }[] = [];
  for (const c of landed) {
    const by = c.y + 1;
    if (by < 0 || by >= h) continue;
    if (!landedKeys.has(keyOf(c.x, by)) && board[c.x][by].kind !== "empty")
      supports.push({ x: c.x, y: by });
  }
  return {
    cells,
    supports,
    lost: landed.length - cells.length,
    offsetX,
    offsetY,
  };
};

const findRuns = (
  board: BoardCell[][],
  origins: { x: number; y: number }[],
) => {
  const w = board.length;
  const h = board[0].length;
  const cleared = new Map<string, { x: number; y: number }>();
  const intervals = new Map<number, [number, number][]>();
  for (const { x, y } of origins) {
    if (y < 0 || y >= h || x < 0 || x >= w) continue;
    if (board[x][y].kind === "empty") continue;
    let from = x;
    let to = x;
    while (from > 0 && board[from - 1][y].kind !== "empty") from--;
    while (to < w - 1 && board[to + 1][y].kind !== "empty") to++;
    if (to - from + 1 < LINE_LENGTH) continue;
    const list = intervals.get(y) ?? [];
    list.push([from, to]);
    intervals.set(y, list);
    for (let lx = from; lx <= to; lx++) cleared.set(keyOf(lx, y), { x: lx, y });
  }
  // 合并同一行相交/相邻的消除区间，供渲染层画一条闪烁条。
  const runs: { y: number; from: number; to: number }[] = [];
  for (const [y, list] of intervals) {
    list.sort((a, b) => a[0] - b[0]);
    let [from, to] = list[0];
    for (let i = 1; i < list.length; i++) {
      if (list[i][0] <= to + 1) to = Math.max(to, list[i][1]);
      else {
        runs.push({ y, from, to });
        [from, to] = list[i];
      }
    }
    runs.push({ y, from, to });
  }
  return { cleared: [...cleared.values()], runs };
};

type Placement = DropResult & {
  rotation: number;
  score: number;
  kind: Tetromino;
};

const findBestPlacement = (
  board: BoardCell[][],
  kind: Tetromino,
): Placement | null => {
  const w = board.length;
  const h = board[0].length;
  let best: Placement | null = null;
  const orientations = ORIENTATIONS[kind];
  orientations.forEach((shape, rotation) => {
    const width = sizeOf(shape).w;
    for (let offsetX = 0; offsetX <= w - width; offsetX++) {
      const drop = dropPiece(board, shape, offsetX);
      if (!drop) continue;
      const after = cloneBoard(board);
      const tempPiece = -1;
      for (const c of drop.cells)
        after[c.x][c.y] = {
          kind: "piece",
          pieceIndex: tempPiece,
          cellIndex: 0,
        };
      const { cleared } = findRuns(after, [...drop.cells, ...drop.supports]);
      for (const c of cleared) after[c.x][c.y] = { kind: "empty" };

      let contribPoints = 0;
      let contribCount = 0;
      let pieceCleared = 0;
      for (const c of cleared) {
        // 贡献格看放置前的原棋盘；其余被消除的格子都是新/旧方块。
        const original = board[c.x][c.y];
        if (original.kind === "contribution") {
          contribPoints += LEVEL_POINTS[original.level];
          contribCount++;
        } else {
          pieceCleared++;
        }
      }

      let remainingPiece = 0;
      let hanging = 0;
      for (const c of drop.cells) {
        if (after[c.x][c.y].kind === "piece") {
          remainingPiece++;
          if (c.y + 1 < h && after[c.x][c.y + 1].kind === "empty") hanging++;
        }
      }

      // 未来潜力：新方块所在位置附近的 5 格窗口越接近填满越好。
      let potential = 0;
      for (const c of drop.cells) {
        if (after[c.x][c.y].kind === "empty") continue;
        let bestWindow = LINE_LENGTH + 1;
        for (
          let start = Math.max(0, c.x - (LINE_LENGTH - 1));
          start <= Math.min(w - LINE_LENGTH, c.x);
          start++
        ) {
          let empties = 0;
          for (let xx = start; xx < start + LINE_LENGTH; xx++) {
            if (after[xx][c.y].kind === "empty") {
              empties++;
              for (
                let yy = c.y + 1;
                yy < h && after[xx][yy].kind === "empty";
                yy++
              )
                empties++;
            }
          }
          if (empties < bestWindow) bestWindow = empties;
        }
        potential += bestWindow;
      }

      const minY = Math.min(...drop.cells.map((c) => c.y));
      const score =
        contribPoints * 90 +
        contribCount * 70 +
        pieceCleared * 18 -
        remainingPiece * 26 -
        hanging * 34 -
        drop.lost * 14 -
        potential * 12 -
        minY * 0.5 -
        rotation * 0.4;
      if (!best || score > best.score)
        best = { ...drop, rotation, score, kind };
    }
  });
  return best;
};

export const simulateTetris = (board: Board): TetrisSim => {
  const w = board.w;
  const h = board.h;
  const initial: BoardCell[][] = Array.from({ length: w }, (_, x) =>
    Array.from({ length: h }, (_, y): BoardCell => {
      const level = board.levels[x][y];
      return level > 0 ? { kind: "contribution", level } : { kind: "empty" };
    }),
  );
  let current = initial;
  const pieces: TetrisPiece[] = [];
  const clearEvents: TetrisClearEvent[] = [];
  const scoreEvents: TetrisScoreEvent[] = [];
  const nextKind = createBag(0x7e78a5);
  let currentFrame = 0;
  let score = 0;
  let lines = 0;
  let clearedContributions = 0;
  let idle = 0;

  while (
    pieces.length < MAX_PIECES &&
    idle < MAX_IDLE &&
    currentFrame < MAX_FRAMES
  ) {
    const kind = nextKind();
    const placement = findBestPlacement(current, kind);
    if (!placement) break;
    const orientations = ORIENTATIONS[kind];
    const finalShape = orientations[placement.rotation];
    const finalSize = sizeOf(finalShape);
    const rotations = placement.rotation;
    const fallFrames = placement.offsetY + finalSize.h;
    const totalTicks = Math.max(1, fallFrames, rotations);
    if (currentFrame + totalTicks > MAX_FRAMES) break;

    const spawnFrame = currentFrame + 1;
    const landFrame = spawnFrame + totalTicks;
    const tracks: { frame: number; x: number; y: number }[][] = Array.from(
      { length: 4 },
      () => [],
    );
    for (let i = 0; i <= totalTicks; i++) {
      const ori = orientations[Math.min(i, rotations)];
      const { w: oriW, h: oriH } = sizeOf(ori);
      const remain = Math.max(0, fallFrames - i);
      const topY = placement.offsetY + finalSize.h - oriH - remain;
      const ox = Math.max(0, Math.min(w - oriW, placement.offsetX));
      ori.forEach(([sx, sy], ci) => {
        tracks[ci].push({
          frame: spawnFrame + i,
          x: sx + ox,
          y: sy + topY,
        });
      });
    }

    const pieceIndex = pieces.length;
    const piece: TetrisPiece = {
      kind,
      spawnFrame,
      landFrame,
      tracks,
      lost: tracks.map((track) => track[track.length - 1].y < 0),
      clearedFrames: [null, null, null, null],
    };
    pieces.push(piece);

    // 落地方块写入棋盘（顶部之外的方块丢弃）。
    const finalCells: { x: number; y: number; ci: number }[] = [];
    tracks.forEach((track, ci) => {
      const last = track[track.length - 1];
      if (last.y < 0) return;
      finalCells.push({ x: last.x, y: last.y, ci });
      current[last.x][last.y] = {
        kind: "piece",
        pieceIndex,
        cellIndex: ci,
      };
    });

    const landedKeys = new Set(finalCells.map((c) => keyOf(c.x, c.y)));
    const supports: { x: number; y: number }[] = [];
    for (const c of finalCells) {
      const by = c.y + 1;
      if (
        by < h &&
        !landedKeys.has(keyOf(c.x, by)) &&
        current[c.x][by].kind !== "empty"
      )
        supports.push({ x: c.x, y: by });
    }

    const { cleared, runs } = findRuns(current, [...finalCells, ...supports]);
    const clearedContribs: TetrisClearedCell[] = [];
    const clearedPieces: TetrisClearedCell[] = [];
    let points = 0;
    let runContribCount = 0;
    for (const c of cleared) {
      const cell = current[c.x][c.y];
      if (cell.kind === "contribution") {
        const contribution: TetrisClearedCell = {
          kind: "contribution",
          x: c.x,
          y: c.y,
          level: cell.level,
        };
        clearedContribs.push(contribution);
        points += LEVEL_POINTS[cell.level];
        runContribCount++;
      } else if (cell.kind === "piece") {
        const p = pieces[cell.pieceIndex];
        if (p && p.clearedFrames[cell.cellIndex] === null)
          p.clearedFrames[cell.cellIndex] = landFrame;
        clearedPieces.push({
          kind: "piece",
          x: c.x,
          y: c.y,
          pieceIndex: cell.pieceIndex,
          cellIndex: cell.cellIndex,
        });
        points += 1;
      }
      current[c.x][c.y] = { kind: "empty" };
    }

    if (points > 0) {
      score += points;
      lines += runs.length;
      clearedContributions += clearedContribs.length;
      const centerX = cleared.reduce((sum, c) => sum + c.x, 0) / cleared.length;
      const centerY = cleared.reduce((sum, c) => sum + c.y, 0) / cleared.length;
      clearEvents.push({
        frame: landFrame,
        cells: [...clearedContribs, ...clearedPieces],
        runs,
        points,
        score,
        contributions: clearedContribs.length,
      });
      scoreEvents.push({
        frame: landFrame,
        score,
        points,
        x: centerX,
        y: centerY,
      });
    }
    idle = runContribCount > 0 ? 0 : idle + 1;
    currentFrame = landFrame;
  }

  const totalFrames = Math.min(MAX_FRAMES, currentFrame) + END_HOLD;
  return {
    totalFrames,
    fadeStart: totalFrames - FADE_FRAMES,
    fadeFrames: FADE_FRAMES,
    pieces,
    clearEvents,
    scoreEvents,
    score,
    lines,
    clearedContributions,
    pieceCount: pieces.length,
  };
};
