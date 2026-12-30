import type { Board } from "../shared";

/** 参考节奏：200ms / 1.2 ≈ 166.67ms 一帧，鼠标移动最多 6 帧。 */
export const MS_MS_PER_FRAME = 200 / 1.2;
export const MS_END_HOLD = 12;
export const MS_MAX_MOVE_MS = 1000;
export const MS_MAX_MOVE_FRAMES = Math.max(
  1,
  Math.ceil(MS_MAX_MOVE_MS / MS_MS_PER_FRAME),
);

export type MinesweeperActionType = "flag" | "reveal" | "explode";

export type MinesweeperAction = {
  /** 结果首次出现的快照帧。 */
  frame: number;
  type: MinesweeperActionType;
  x: number;
  y: number;
  adjacentMines: number;
  probability: number;
  guessed: boolean;
  /** reveal 动作一次翻开的全部格子（含起点），其它动作为空。 */
  cells: { x: number; y: number }[];
};

export type MinesweeperMine = {
  x: number;
  y: number;
  level: number;
  adjacentMines: number;
};

export type MinesweeperReveal = {
  x: number;
  y: number;
  frame: number;
  number: number;
  guessed: boolean;
};

export type MinesweeperFlag = { x: number; y: number; frame: number };

export type MinesweeperExplosion = {
  x: number;
  y: number;
  frame: number;
  adjacentMines: number;
  probability: number;
};

export type MinesweeperHoldMine = { x: number; y: number };

export type MinesweeperCursorPoint = { frame: number; x: number; y: number };

export type MinesweeperSim = {
  totalFrames: number;
  /** 收尾 12 帧的第一帧：隐藏数字、亮出未插旗且未爆炸的地雷。 */
  holdStart: number;
  mineCount: number;
  mines: MinesweeperMine[];
  actions: MinesweeperAction[];
  reveals: MinesweeperReveal[];
  flags: MinesweeperFlag[];
  explosions: MinesweeperExplosion[];
  holdReveals: MinesweeperHoldMine[];
  cursor: MinesweeperCursorPoint[];
  clearedSafeCells: number;
  flagsPlaced: number;
  explodedMines: number;
  guessCount: number;
  solved: boolean;
};

type CellState = {
  x: number;
  y: number;
  isMine: boolean;
  adjacent: number;
  revealed: boolean;
  flagged: boolean;
  exploded: boolean;
  guessed: boolean;
};

const keyOf = (x: number, y: number) => `${x}:${y}`;

const neighborCoords = (x: number, y: number, w: number, h: number) => {
  const list: { x: number; y: number }[] = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      list.push({ x: nx, y: ny });
    }
  }
  return list;
};

type Move = {
  x: number;
  y: number;
  type: "flag" | "reveal";
  probability: number;
};

/**
 * 贡献格即地雷：有贡献的格子（level > 0）埋雷，其余为安全格。
 * 规则与参考玩法一致：确定性推导（缺雷数 = 隐藏邻格数→插旗；缺雷数 = 0→翻格）
 * 优先，卡住时按邻格约束估算雷率，猜雷率最低的格子；踩雷会爆炸但游戏继续，
 * 直到所有安全格翻开且所有雷被插旗或引爆。
 */
export const simulateMinesweeper = (board: Board): MinesweeperSim => {
  const { w, h } = board;
  const grid: CellState[][] = Array.from({ length: w }, (_, x) =>
    Array.from({ length: h }, (_, y) => ({
      x,
      y,
      isMine: (board.levels[x]?.[y] ?? 0) > 0,
      adjacent: 0,
      revealed: false,
      flagged: false,
      exploded: false,
      guessed: false,
    })),
  );
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      grid[x]![y]!.adjacent = neighborCoords(x, y, w, h).filter(
        (n) => grid[n.x]?.[n.y]?.isMine,
      ).length;
    }
  }
  const mines: MinesweeperMine[] = [];
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const cell = grid[x]![y]!;
      if (!cell.isMine) continue;
      mines.push({
        x,
        y,
        level: board.levels[x]?.[y] ?? 0,
        adjacentMines: cell.adjacent,
      });
    }
  }
  const totalMines = mines.length;

  const hiddenNeighborsOf = (x: number, y: number) =>
    neighborCoords(x, y, w, h)
      .map((n) => grid[n.x]![n.y]!)
      .filter((c) => !c.revealed && !c.flagged);
  const knownMinesAround = (x: number, y: number) =>
    neighborCoords(x, y, w, h).filter((n) => {
      const c = grid[n.x]![n.y]!;
      return c.flagged || c.exploded;
    }).length;

  const selectDeduction = (): Move | null => {
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const cell = grid[x]![y]!;
        if (!cell.revealed) continue;
        const hidden = hiddenNeighborsOf(x, y);
        if (hidden.length === 0) continue;
        const missing = Math.max(cell.adjacent - knownMinesAround(x, y), 0);
        if (missing === hidden.length) {
          const target = hidden[0]!;
          return { x: target.x, y: target.y, type: "flag", probability: 1 };
        }
        if (missing === 0) {
          const target = hidden[0]!;
          return {
            x: target.x,
            y: target.y,
            type: "reveal",
            probability: 0,
          };
        }
      }
    }
    return null;
  };

  const estimateProbabilities = () => {
    const unresolved: CellState[] = [];
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) {
        const cell = grid[x]![y]!;
        if (!cell.revealed && !cell.flagged) unresolved.push(cell);
      }
    const probabilities = new Map<string, number>();
    if (unresolved.length === 0) return { unresolved, probabilities };
    let flaggedCount = 0;
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) if (grid[x]![y]!.flagged) flaggedCount++;
    const global = Math.max(0, (totalMines - flaggedCount) / unresolved.length);
    for (const cell of unresolved)
      probabilities.set(keyOf(cell.x, cell.y), global);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const cell = grid[x]![y]!;
        if (!cell.revealed) continue;
        const hidden = hiddenNeighborsOf(x, y);
        if (hidden.length === 0) continue;
        const missing = Math.max(cell.adjacent - knownMinesAround(x, y), 0);
        const local = missing / hidden.length;
        for (const nb of hidden) {
          const k = keyOf(nb.x, nb.y);
          probabilities.set(k, Math.max(probabilities.get(k) ?? global, local));
        }
      }
    }
    return { unresolved, probabilities };
  };

  const selectGuess = (): Move | null => {
    const { unresolved, probabilities } = estimateProbabilities();
    if (unresolved.length === 0) return null;
    let best = unresolved[0]!;
    let bestP = probabilities.get(keyOf(best.x, best.y)) ?? 0.5;
    for (const candidate of unresolved) {
      const p = probabilities.get(keyOf(candidate.x, candidate.y)) ?? 0.5;
      if (p < bestP || (p === bestP && candidate.adjacent < best.adjacent)) {
        best = candidate;
        bestP = p;
      }
    }
    return {
      x: best.x,
      y: best.y,
      type: "reveal",
      probability: Math.min(1, Math.max(0, bestP)),
    };
  };

  const isSolved = () => {
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const cell = grid[x]![y]!;
        if (cell.isMine) {
          if (!cell.flagged && !cell.exploded && !cell.revealed) return false;
        } else if (!cell.revealed) {
          return false;
        }
      }
    }
    return true;
  };

  const actions: MinesweeperAction[] = [];
  const reveals: MinesweeperReveal[] = [];
  const flags: MinesweeperFlag[] = [];
  const explosions: MinesweeperExplosion[] = [];
  const cursor: MinesweeperCursorPoint[] = [];
  let clearedSafeCells = 0;
  let flagsPlaced = 0;
  let explodedMines = 0;
  let guessCount = 0;

  let frame = 0;
  let mouse = { x: Math.floor(w / 2), y: Math.floor(h / 2) };
  cursor.push({ frame: 0, x: mouse.x, y: mouse.y });

  const revealAt = (
    originX: number,
    originY: number,
    guessed: boolean,
    probability: number,
    actionFrame: number,
  ) => {
    const origin = grid[originX]![originY]!;
    if (origin.revealed || origin.flagged) return;
    if (origin.isMine) {
      origin.revealed = true;
      origin.guessed = guessed;
      origin.exploded = true;
      explodedMines++;
      explosions.push({
        x: originX,
        y: originY,
        frame: actionFrame,
        adjacentMines: origin.adjacent,
        probability,
      });
      if (guessed) guessCount++;
      actions.push({
        frame: actionFrame,
        type: "explode",
        x: originX,
        y: originY,
        adjacentMines: origin.adjacent,
        probability,
        guessed,
        cells: [],
      });
      return;
    }
    const queue: { x: number; y: number }[] = [{ x: originX, y: originY }];
    const seen = new Set<string>();
    const opened: { x: number; y: number }[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const k = keyOf(cur.x, cur.y);
      if (seen.has(k)) continue;
      seen.add(k);
      const cell = grid[cur.x]![cur.y]!;
      if (cell.revealed || cell.flagged || cell.isMine) continue;
      cell.revealed = true;
      cell.guessed = cur.x === originX && cur.y === originY ? guessed : false;
      clearedSafeCells++;
      opened.push({ x: cur.x, y: cur.y });
      reveals.push({
        x: cur.x,
        y: cur.y,
        frame: actionFrame,
        number: cell.adjacent,
        guessed: cell.guessed,
      });
      if (cell.adjacent !== 0) continue;
      for (const nb of neighborCoords(cur.x, cur.y, w, h)) {
        const next = grid[nb.x]![nb.y]!;
        if (next.revealed || next.flagged || next.isMine) continue;
        queue.push(nb);
      }
    }
    if (opened.length === 0) return;
    if (guessed) guessCount++;
    actions.push({
      frame: actionFrame,
      type: "reveal",
      x: originX,
      y: originY,
      adjacentMines: origin.adjacent,
      probability,
      guessed,
      cells: opened,
    });
  };

  let guard = 0;
  while (!isSolved() && guard < w * h * 3) {
    const deterministic = selectDeduction();
    const move = deterministic ?? selectGuess();
    if (!move) break;

    const startX = mouse.x;
    const startY = mouse.y;
    const deltaX = move.x - startX;
    const deltaY = move.y - startY;
    const distance = Math.hypot(deltaX, deltaY);
    if (distance > 0) {
      const steps = Math.min(
        Math.max(1, Math.ceil(distance * 2)),
        MS_MAX_MOVE_FRAMES,
      );
      for (let i = 1; i <= steps; i++) {
        frame++;
        const t = i / steps;
        mouse = { x: startX + deltaX * t, y: startY + deltaY * t };
        cursor.push({ frame, x: mouse.x, y: mouse.y });
      }
      mouse = { x: move.x, y: move.y };
    }

    frame++;
    const actionFrame = frame;
    if (move.type === "flag") {
      const cell = grid[move.x]![move.y]!;
      cell.flagged = true;
      flagsPlaced++;
      flags.push({ x: move.x, y: move.y, frame: actionFrame });
      actions.push({
        frame: actionFrame,
        type: "flag",
        x: move.x,
        y: move.y,
        adjacentMines: cell.adjacent,
        probability: 1,
        guessed: false,
        cells: [],
      });
    } else {
      revealAt(
        move.x,
        move.y,
        deterministic === null,
        move.probability,
        actionFrame,
      );
    }
    cursor.push({ frame: actionFrame, x: mouse.x, y: mouse.y });
    guard++;
  }

  const solved = isSolved();
  const holdStart = frame + 1;
  const totalFrames = holdStart + MS_END_HOLD;
  for (let f = holdStart; f < totalFrames; f++)
    cursor.push({ frame: f, x: mouse.x, y: mouse.y });

  const holdReveals: MinesweeperHoldMine[] = [];
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const cell = grid[x]![y]!;
      if (cell.isMine && !cell.flagged && !cell.exploded)
        holdReveals.push({ x, y });
    }
  }

  return {
    totalFrames,
    holdStart,
    mineCount: totalMines,
    mines,
    actions,
    reveals,
    flags,
    explosions,
    holdReveals,
    cursor,
    clearedSafeCells,
    flagsPlaced,
    explodedMines,
    guessCount,
    solved,
  };
};
