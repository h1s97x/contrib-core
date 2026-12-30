import type { Board } from "../shared";

/** 参考节奏：200ms / 1.5 ≈ 133.33ms 一帧。 */
export const TT_MS_PER_FRAME = 200 / 1.5;
/** 横向连续这么多格（贡献格 + 方块格）即消除。 */
export const TT_LINE_LENGTH = 5;
export const TT_CLEAR_FLASH_FRAMES = 2;
export const TT_END_HOLD_FRAMES = 12;
/** 结束后残留方块逐帧淡出的帧数。 */
export const TT_FADE_FRAMES = 10;
/** 连续这么多块没有推进目标就停手。 */
export const TT_MAX_IDLE_PIECES = 150;
export const TT_LEVEL_POINTS = [0, 10, 20, 30, 50];

export type TetrisCellKind =
  | "empty"
  | "contribution"
  | "piece"
  | "falling"
  | "clearing"
  | "fading";

export type TetrisCellState =
  | { kind: "empty" }
  | { kind: "contribution"; level: number }
  | { kind: "piece"; pieceColor: number }
  | { kind: "falling"; pieceColor: number }
  | { kind: "clearing"; flash: number }
  | { kind: "fading"; pieceColor: number; fade: number };

export type TetrisCellFrame = { frame: number; state: TetrisCellState };

export type TetrisPiecePlacement = {
  pieceColor: number;
  rotation: number;
  offsetX: number;
  cells: { x: number; y: number }[];
  lost: number;
  spawnFrame: number;
  landFrame: number;
};

export type TetrisClearCell = {
  x: number;
  y: number;
  kind: "contribution" | "piece";
  level: number;
  points: number;
};

export type TetrisClear = {
  /** 消除格变空的首帧。 */
  frame: number;
  cells: TetrisClearCell[];
  runs: { y: number; from: number; to: number }[];
  scoreGain: number;
  contributions: number;
};

export type TetrisSim = {
  /** 快照总数（含初始帧、淡出帧和收尾定格帧）。 */
  totalFrames: number;
  initialContributions: number;
  contributionsLeft: number;
  piecesPlaced: number;
  maxPieces: number;
  linesCleared: number;
  clearedContributions: number;
  score: number;
  fadeStartFrame: number | null;
  fadeFrames: number;
  clears: TetrisClear[];
  pieces: TetrisPiecePlacement[];
  /** [x][y] 的状态变化时间线，首项固定在第 0 帧。 */
  cellFrames: TetrisCellFrame[][][];
  solved: boolean;
};

type Pos = { x: number; y: number };

type BoardCell = {
  kind: TetrisCellKind;
  level?: number;
  pieceColor?: number;
  flash?: number;
  fade?: number;
};

type Landing = {
  cells: Pos[];
  lost: number;
  supports: Pos[];
};

type Placement = Landing & {
  pieceColor: number;
  rotation: number;
  offsetX: number;
  score: number;
};

type Target = "contribution" | "hanging";

const BASE_SHAPES: Pos[][] = [
  [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 3, y: 0 },
  ],
  [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ],
  [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 1, y: 1 },
  ],
  [
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ],
  [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ],
  [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ],
  [
    { x: 2, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ],
];

const normalize = (cells: Pos[]): Pos[] => {
  const minX = Math.min(...cells.map((c) => c.x));
  const minY = Math.min(...cells.map((c) => c.y));
  return cells
    .map((c) => ({ x: c.x - minX, y: c.y - minY }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
};

const rotationsOf = (shape: Pos[]): Pos[][] => {
  const list: Pos[][] = [];
  let current = normalize(shape);
  for (let i = 0; i < 4; i++) {
    if (
      !list.some(
        (r) =>
          r.length === current.length &&
          r.every((c, k) => c.x === current[k]!.x && c.y === current[k]!.y),
      )
    )
      list.push(current);
    current = normalize(current.map((c) => ({ x: -c.y, y: c.x })));
  }
  return list;
};

/** 七种四格块（I O T S Z J L）及其全部旋转形态，数组下标即配色下标。 */
export const TETRIS_PIECES: Pos[][][] = BASE_SHAPES.map(rotationsOf);

const makeRandom = (seed: number) => {
  let state = seed >>> 0 || 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0x100000000;
  };
};

const keyOf = (x: number, y: number) => `${x}:${y}`;

const cellSig = (c: BoardCell) => {
  switch (c.kind) {
    case "contribution":
      return `c${c.level ?? 0}`;
    case "piece":
      return `p${c.pieceColor ?? 0}`;
    case "falling":
      return `f${c.pieceColor ?? 0}`;
    case "clearing":
      return `x${c.flash ?? 0}`;
    case "fading":
      return `d${c.pieceColor ?? 0}:${c.fade ?? 1}`;
    default:
      return "e";
  }
};

const cellState = (c: BoardCell): TetrisCellState => {
  switch (c.kind) {
    case "contribution":
      return { kind: "contribution", level: c.level ?? 0 };
    case "piece":
      return { kind: "piece", pieceColor: c.pieceColor ?? 0 };
    case "falling":
      return { kind: "falling", pieceColor: c.pieceColor ?? 0 };
    case "clearing":
      return { kind: "clearing", flash: c.flash ?? 0 };
    case "fading":
      return {
        kind: "fading",
        pieceColor: c.pieceColor ?? 0,
        fade: c.fade ?? 1,
      };
    default:
      return { kind: "empty" };
  }
};

const cloneBoard = (b: BoardCell[][]): BoardCell[][] =>
  b.map((column) => column.map((c) => ({ ...c })));

const isFilled = (c: BoardCell) =>
  c.kind === "contribution" || c.kind === "piece";

/**
 * 贡献格即固定方块，AI 逐块寻找最优落点消除它们：
 * 落点评估综合消除贡献数、同时消除的总格数、目标可完成度提升、新挖空洞、
 * 越界损耗和堆高；消除后只让玩家方块下落，贡献格保持不动，可触发连锁。
 */
export const simulateTetris = (board: Board): TetrisSim => {
  const W = board.w;
  const H = board.h;
  const maxPieces = W * H * 2;
  const cellFrames: TetrisCellFrame[][][] = Array.from({ length: W }, () =>
    Array.from({ length: H }, () => [] as TetrisCellFrame[]),
  );
  const lastSig: string[][] = Array.from({ length: W }, () =>
    Array.from({ length: H }, () => ""),
  );
  let grid: BoardCell[][] = Array.from({ length: W }, (_, x) =>
    Array.from({ length: H }, (_, y) => {
      const level = board.levels[x]?.[y] ?? 0;
      const cell: BoardCell =
        level > 0 ? { kind: "contribution", level } : { kind: "empty" };
      lastSig[x]![y] = cellSig(cell);
      cellFrames[x]![y]!.push({ frame: 0, state: cellState(cell) });
      return cell;
    }),
  );
  let contributionsLeft = 0;
  let seed = 0;
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++) {
      const level =
        grid[x]![y]!.kind === "contribution" ? (board.levels[x]?.[y] ?? 0) : 0;
      if (level > 0) {
        contributionsLeft++;
        seed += level;
      }
    }
  const initialContributions = contributionsLeft;
  let frame = 0;

  /** 推入一帧快照：只有真正变化的格子才写入时间线。 */
  const commit = (snapshot: BoardCell[][] = grid) => {
    frame++;
    for (let x = 0; x < W; x++)
      for (let y = 0; y < H; y++) {
        const cell = snapshot[x]![y]!;
        const sig = cellSig(cell);
        if (sig === lastSig[x]![y]) continue;
        lastSig[x]![y] = sig;
        cellFrames[x]![y]!.push({ frame, state: cellState(cell) });
      }
  };

  const hasHanging = (b: BoardCell[][]) => {
    for (let x = 0; x < W; x++)
      for (let y = 0; y < H - 1; y++)
        if (b[x]![y]!.kind === "piece" && b[x]![y + 1]!.kind === "empty")
          return true;
    return false;
  };

  const countHanging = (b: BoardCell[][]) => {
    let total = 0;
    for (let x = 0; x < W; x++)
      for (let y = 0; y < H - 1; y++)
        if (b[x]![y]!.kind === "piece" && b[x]![y + 1]!.kind === "empty")
          total++;
    return total;
  };

  const isTarget = (b: BoardCell[][], target: Target, x: number, y: number) =>
    target === "contribution"
      ? b[x]![y]!.kind === "contribution"
      : b[x]![y]!.kind === "piece" &&
        y < H - 1 &&
        b[x]![y + 1]!.kind === "empty";

  const dropPiece = (
    b: BoardCell[][],
    shape: Pos[],
    offsetX: number,
  ): Landing | null => {
    const fits = (oy: number) =>
      shape.every(({ x, y }) => {
        const cx = x + offsetX;
        const cy = y + oy;
        if (cx < 0 || cx >= W || cy >= H) return false;
        return cy < 0 || b[cx]![cy]!.kind === "empty";
      });
    const height = Math.max(...shape.map((c) => c.y)) + 1;
    let oy = -height;
    if (!fits(oy)) return null;
    while (fits(oy + 1)) oy++;
    const landed = shape.map((c) => ({ x: c.x + offsetX, y: c.y + oy }));
    const isLanded = (x: number, y: number) =>
      landed.some((c) => c.x === x && c.y === y);
    const supports = landed
      .map((c) => ({ x: c.x, y: c.y + 1 }))
      .filter(
        (c) =>
          c.y >= 0 && c.y < H && !isLanded(c.x, c.y) && isFilled(b[c.x]![c.y]!),
      );
    const cells = landed.filter((c) => c.y >= 0);
    return { cells, lost: landed.length - cells.length, supports };
  };

  const findLines = (b: BoardCell[][], origins: Pos[]): Pos[] => {
    const found = new Map<string, Pos>();
    for (const o of origins) {
      if (o.y < 0 || o.y >= H || o.x < 0 || o.x >= W) continue;
      let from = o.x;
      let to = o.x;
      while (from > 0 && isFilled(b[from - 1]![o.y]!)) from--;
      while (to < W - 1 && isFilled(b[to + 1]![o.y]!)) to++;
      if (to - from + 1 < TT_LINE_LENGTH) continue;
      for (let x = from; x <= to; x++) found.set(keyOf(x, o.y), { x, y: o.y });
    }
    return [...found.values()];
  };

  const isCovered = (b: BoardCell[][], x: number, y: number) => {
    for (let above = y - 1; above >= 0; above--)
      if (b[x]![above]!.kind !== "empty") return true;
    return false;
  };

  /** 目标格 (cx,cy) 想进入一条满 5 的横线，至少还需补多少格（含支撑）。 */
  const lineCost = (b: BoardCell[][], cx: number, cy: number) => {
    let best = Infinity;
    for (let start = cx - TT_LINE_LENGTH + 1; start <= cx; start++) {
      if (start < 0 || start + TT_LINE_LENGTH > W) continue;
      let cost = 0;
      for (let x = start; x < start + TT_LINE_LENGTH && cost < best; x++) {
        if (isFilled(b[x]![cy]!)) continue;
        if (isCovered(b, x, cy)) {
          cost = Infinity;
          break;
        }
        cost++;
        for (
          let below = cy + 1;
          below < H && b[x]![below]!.kind === "empty";
          below++
        )
          cost++;
      }
      best = Math.min(best, cost);
    }
    return best;
  };

  const localCost = (
    b: BoardCell[][],
    target: Target,
    fromX: number,
    toX: number,
  ) => {
    let total = 0;
    for (let x = Math.max(0, fromX); x <= Math.min(W - 1, toX); x++)
      for (let y = 0; y < H; y++) {
        if (!isTarget(b, target, x, y)) continue;
        const cost = lineCost(b, x, y);
        total += Number.isFinite(cost) ? cost : 40;
      }
    return total;
  };

  const evaluatePlacement = (
    b: BoardCell[][],
    target: Target,
    landing: Landing,
  ) => {
    const columns = [...landing.cells, ...landing.supports].map((c) => c.x);
    if (columns.length === 0) return -landing.lost * 5 - H;
    const minX = Math.min(...columns);
    const maxX = Math.max(...columns);
    const reach = TT_LINE_LENGTH;
    const before = localCost(b, target, minX - reach, maxX + reach);

    const after = cloneBoard(b);
    for (const c of landing.cells)
      after[c.x]![c.y] = { kind: "piece", pieceColor: 0 };
    const cleared = findLines(after, [...landing.cells, ...landing.supports]);
    const clearedTargets = cleared.filter((c) =>
      isTarget(after, target, c.x, c.y),
    ).length;
    for (const c of cleared) after[c.x]![c.y] = { kind: "empty" };

    let newHoles = 0;
    for (const c of landing.cells) {
      if (after[c.x]![c.y]!.kind !== "empty") continue;
      for (let y = c.y + 1; y < H && after[c.x]![y]!.kind === "empty"; y++)
        newHoles++;
    }

    const improvement =
      before - localCost(after, target, minX - reach, maxX + reach);
    const height =
      landing.cells.length > 0
        ? H - Math.min(...landing.cells.map((c) => c.y))
        : H;
    return (
      clearedTargets * 1000 +
      cleared.length * 15 +
      improvement * 25 -
      newHoles * 30 -
      landing.lost * 5 -
      height
    );
  };

  const findBestPlacement = (
    b: BoardCell[][],
    target: Target,
    pieceColor: number,
  ): Placement | null => {
    let best: Placement | null = null;
    const orientations = TETRIS_PIECES[pieceColor]!;
    orientations.forEach((shape, rotation) => {
      for (let offsetX = 0; offsetX < W; offsetX++) {
        const landing = dropPiece(b, shape, offsetX);
        if (!landing) continue;
        const score = evaluatePlacement(b, target, landing) - rotation * 0.5;
        if (!best || score > best.score)
          best = { ...landing, pieceColor, rotation, offsetX, score };
      }
    });
    return best;
  };

  const pieces: TetrisPiecePlacement[] = [];
  const clears: TetrisClear[] = [];
  let piecesPlaced = 0;
  let linesCleared = 0;
  let clearedContributions = 0;
  let score = 0;

  /** 下落过程逐格推进，旋转最多每帧一次；方块只画在空格上，不遮挡原有内容。 */
  const animateFall = (placement: Placement) => {
    if (placement.cells.length === 0) return;
    const orientations = TETRIS_PIECES[placement.pieceColor]!;
    const landedBottom = Math.max(...placement.cells.map((c) => c.y));
    const fallFrames = landedBottom;
    const totalFrames = Math.max(fallFrames, placement.rotation);
    for (let fi = 0; fi < totalFrames; fi++) {
      const shift = Math.min(fallFrames, totalFrames - fi);
      const shape = orientations[Math.min(fi, placement.rotation)]!;
      const shapeBottom = Math.max(...shape.map((c) => c.y));
      const snap = cloneBoard(grid);
      for (const c of shape) {
        const x = c.x + placement.offsetX;
        const y = c.y - shapeBottom + landedBottom - shift;
        if (x < W && y >= 0 && snap[x]![y]!.kind === "empty")
          snap[x]![y] = { kind: "falling", pieceColor: placement.pieceColor };
      }
      commit(snap);
    }
  };

  const settlePieces = (): Pos[] => {
    const moved = new Map<string, Pos>();
    let anyMoved = true;
    while (anyMoved) {
      anyMoved = false;
      for (let y = H - 2; y >= 0; y--)
        for (let x = 0; x < W; x++) {
          if (
            grid[x]![y]!.kind !== "piece" ||
            grid[x]![y + 1]!.kind !== "empty"
          )
            continue;
          grid[x]![y + 1] = grid[x]![y]!;
          grid[x]![y] = { kind: "empty" };
          moved.delete(keyOf(x, y));
          moved.set(keyOf(x, y + 1), { x, y: y + 1 });
          anyMoved = true;
        }
      if (anyMoved) commit();
    }
    return [...moved.values()];
  };

  const runsOf = (cells: TetrisClearCell[]) => {
    const byRow = new Map<number, number[]>();
    for (const c of cells) {
      const row = byRow.get(c.y) ?? [];
      row.push(c.x);
      byRow.set(c.y, row);
    }
    const runs: { y: number; from: number; to: number }[] = [];
    for (const [y, xs] of byRow) {
      xs.sort((a, b) => a - b);
      let from = xs[0]!;
      let prev = xs[0]!;
      for (let i = 1; i <= xs.length; i++) {
        const x = xs[i];
        if (x === prev + 1) {
          prev = x;
          continue;
        }
        runs.push({ y, from, to: prev });
        if (x !== undefined) {
          from = x;
          prev = x;
        }
      }
    }
    return runs.sort((a, b) => a.y - b.y || a.from - b.from);
  };

  const clearLines = (cleared: Pos[]) => {
    for (let flash = 0; flash < TT_CLEAR_FLASH_FRAMES; flash++) {
      for (const c of cleared)
        grid[c.x]![c.y] = { ...grid[c.x]![c.y]!, kind: "clearing", flash };
      commit();
    }
    const removalFrame = frame + 1;
    const details: TetrisClearCell[] = [];
    let gain = 0;
    let contributions = 0;
    for (const c of cleared) {
      const cell = grid[c.x]![c.y]!;
      const level = cell.kind === "contribution" ? (cell.level ?? 0) : 0;
      let points: number;
      if (level > 0) {
        points = TT_LEVEL_POINTS[level] ?? 10;
        contributions++;
        clearedContributions++;
      } else {
        points = 1;
      }
      score += points;
      gain += points;
      details.push({
        x: c.x,
        y: c.y,
        kind: level > 0 ? "contribution" : "piece",
        level,
        points,
      });
      grid[c.x]![c.y] = { kind: "empty" };
    }
    linesCleared++;
    contributionsLeft -= contributions;
    commit();
    clears.push({
      frame: removalFrame,
      cells: details,
      runs: runsOf(details),
      scoreGain: gain,
      contributions,
    });
  };

  const placePiece = (placement: Placement) => {
    const spawnFrame = frame;
    animateFall(placement);
    for (const c of placement.cells)
      grid[c.x]![c.y] = { kind: "piece", pieceColor: placement.pieceColor };
    commit();
    piecesPlaced++;
    pieces.push({ ...placement, spawnFrame, landFrame: frame });

    let clearedSquares = 0;
    let cleared = findLines(grid, [...placement.cells, ...placement.supports]);
    while (cleared.length > 0) {
      clearedSquares += cleared.length;
      clearLines(cleared);
      cleared = findLines(grid, settlePieces());
    }
    return clearedSquares;
  };

  const random = makeRandom(seed);
  let idlePieces = 0;
  const isWon = () => contributionsLeft === 0 && !hasHanging(grid);
  while (
    !isWon() &&
    piecesPlaced < maxPieces &&
    idlePieces < TT_MAX_IDLE_PIECES
  ) {
    const target: Target = contributionsLeft > 0 ? "contribution" : "hanging";
    const placement = findBestPlacement(
      grid,
      target,
      Math.floor(random() * TETRIS_PIECES.length),
    );
    if (!placement) break;
    const before =
      target === "contribution" ? contributionsLeft : countHanging(grid);
    placePiece(placement);
    const after =
      target === "contribution" ? contributionsLeft : countHanging(grid);
    idlePieces = after < before ? 0 : idlePieces + 1;
  }
  const solved = isWon();

  let fadeStartFrame: number | null = null;
  let fadeFrames = 0;
  const leftovers: Pos[] = [];
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++)
      if (grid[x]![y]!.kind === "piece") leftovers.push({ x, y });
  if (leftovers.length > 0) {
    fadeStartFrame = frame + 1;
    for (let step = 1; step <= TT_FADE_FRAMES; step++) {
      for (const c of leftovers)
        grid[c.x]![c.y] = {
          ...grid[c.x]![c.y]!,
          kind: "fading",
          fade: step / (TT_FADE_FRAMES + 1),
        };
      commit();
    }
    for (const c of leftovers) grid[c.x]![c.y] = { kind: "empty" };
    commit();
    fadeFrames = TT_FADE_FRAMES + 1;
  }
  for (let i = 0; i < TT_END_HOLD_FRAMES; i++) commit();

  return {
    totalFrames: frame + 1,
    initialContributions,
    contributionsLeft,
    piecesPlaced,
    maxPieces,
    linesCleared,
    clearedContributions,
    score,
    fadeStartFrame,
    fadeFrames,
    clears,
    pieces,
    cellFrames,
    solved,
  };
};
