import type { Board } from "../shared";

export type BombermanBomb = {
  id: number;
  x: number;
  y: number;
  placeFrame: number;
  explodeFrame: number;
  chainDepth: number;
};

export type BombermanExplosion = {
  bombId: number;
  frame: number;
  x: number;
  y: number;
  radius: number;
  chainDepth: number;
  cleared: { x: number; y: number; level: number }[];
  points: number;
};

export type BombermanClear = {
  x: number;
  y: number;
  level: number;
  frame: number;
  chainDepth: number;
};

export type BombermanScoreEvent = {
  frame: number;
  score: number;
  points: number;
  x: number;
  y: number;
  cleared: number;
  chainDepth: number;
};

export type BombermanSim = {
  totalFrames: number;
  bombs: BombermanBomb[];
  explosions: BombermanExplosion[];
  cleared: BombermanClear[];
  player: { frame: number; x: number; y: number }[];
  scoreEvents: BombermanScoreEvent[];
  score: number;
  clearedCount: number;
  bombCount: number;
  chainCount: number;
};

const END_HOLD = 10;
const MAX_FRAMES = 140;
const FUSE = 9;
const RADIUS = 2;

const keyOf = (x: number, y: number) => `${x}:${y}`;
const DIRS: [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

type Cell = { x: number; y: number };

type BfsResult = {
  dist: Map<string, number>;
  pathTo: (x: number, y: number) => Cell[] | null;
  keys: string[];
};

type SpotPlan = {
  target: Cell;
  path: Cell[];
  blast: Cell[];
  blastSet: Set<string>;
  crates: number;
  points: number;
  escape: Cell[];
};

type ChainPlan = {
  target: Cell;
  path: Cell[];
  escape: Cell[];
  crates: number;
  points: number;
};

export const simulateBomberman = (board: Board): BombermanSim => {
  const { w, h } = board;
  const remaining: number[][] = Array.from({ length: w }, (_, x) =>
    Array.from({ length: h }, (_, y) =>
      Math.max(0, Math.min(4, board.levels[x][y])),
    ),
  );

  const empty = () => ({
    totalFrames: END_HOLD,
    bombs: [] as BombermanBomb[],
    explosions: [] as BombermanExplosion[],
    cleared: [] as BombermanClear[],
    player: [] as { frame: number; x: number; y: number }[],
    scoreEvents: [] as BombermanScoreEvent[],
    score: 0,
    clearedCount: 0,
    bombCount: 0,
    chainCount: 0,
  });

  const centerX = Math.floor(w / 2);
  const centerY = Math.floor(h / 2);

  const inBounds = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h;

  const blastCells = (x: number, y: number): Cell[] => {
    const cells: Cell[] = [{ x, y }];
    for (const [dx, dy] of DIRS) {
      for (let d = 1; d <= RADIUS; d++) {
        const nx = x + dx * d;
        const ny = y + dy * d;
        if (!inBounds(nx, ny)) break;
        cells.push({ x: nx, y: ny });
      }
    }
    return cells;
  };

  const bfs = (sx: number, sy: number, blocked: Set<string>): BfsResult => {
    const dist = new Map<string, number>();
    const parent = new Map<string, string | null>();
    const queue: Cell[] = [{ x: sx, y: sy }];
    const sk = keyOf(sx, sy);
    dist.set(sk, 0);
    parent.set(sk, null);
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const curKey = keyOf(cur.x, cur.y);
      const cd = dist.get(curKey)!;
      for (const [dx, dy] of DIRS) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (!inBounds(nx, ny)) continue;
        const nk = keyOf(nx, ny);
        if (dist.has(nk)) continue;
        if (blocked.has(nk)) continue;
        if (remaining[nx][ny] > 0) continue;
        dist.set(nk, cd + 1);
        parent.set(nk, curKey);
        queue.push({ x: nx, y: ny });
      }
    }
    const pathTo = (tx: number, ty: number): Cell[] | null => {
      const tk = keyOf(tx, ty);
      if (!dist.has(tk)) return null;
      const path: Cell[] = [];
      let cur: string | null = tk;
      while (cur !== null) {
        const [xs, ys] = cur.split(":");
        path.push({ x: Number(xs), y: Number(ys) });
        cur = parent.get(cur) ?? null;
      }
      path.reverse();
      return path;
    };
    return { dist, pathTo, keys: Array.from(dist.keys()) };
  };

  // 贡献图空格很稀疏，起点不能按“最近中心”硬选；优先挑一个
  // 周围有箱子且放弹后能撤到安全格的空位作为起始点。
  let start: Cell | null = null;
  let startRank = -Infinity;
  let startCenterDist = Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (remaining[x][y] !== 0) continue;
      const blast = blastCells(x, y);
      const blastSet = new Set(blast.map((c) => keyOf(c.x, c.y)));
      const crates = blast.filter((c) => remaining[c.x][c.y] > 0).length;
      if (!crates) continue;
      const escapeBfs = bfs(x, y, new Set([keyOf(x, y)]));
      let safeDist = Infinity;
      for (const ek of escapeBfs.keys) {
        if (blastSet.has(ek)) continue;
        const d = escapeBfs.dist.get(ek)!;
        if (d < safeDist) safeDist = d;
      }
      if (!Number.isFinite(safeDist) || safeDist > FUSE - 2) continue;
      const rank = crates * 10 - safeDist;
      const centerDist = Math.abs(x - centerX) + Math.abs(y - centerY);
      if (
        rank > startRank ||
        (rank === startRank &&
          (centerDist < startCenterDist ||
            (centerDist === startCenterDist &&
              start !== null &&
              (y < start.y || (y === start.y && x < start.x)))))
      ) {
        start = { x, y };
        startRank = rank;
        startCenterDist = centerDist;
      }
    }
  }
  if (!start) {
    const fallback = empty();
    fallback.player.push({ frame: 0, x: centerX, y: centerY });
    return fallback;
  }

  const player = { x: start.x, y: start.y };
  const playerTrack: { frame: number; x: number; y: number }[] = [
    { frame: 0, x: player.x, y: player.y },
  ];
  const bombs: BombermanBomb[] = [];
  const explosions: BombermanExplosion[] = [];
  const cleared: BombermanClear[] = [];
  const scoreEvents: BombermanScoreEvent[] = [];
  const exploded = new Set<number>();
  let score = 0;
  let clearedCount = 0;
  let frame = 0;
  let lastFrame = 0;

  const record = (f: number) => {
    const last = playerTrack[playerTrack.length - 1];
    if (last.frame === f) {
      last.x = player.x;
      last.y = player.y;
    } else {
      playerTrack.push({ frame: f, x: player.x, y: player.y });
    }
  };

  const cratesIn = (cells: Cell[], exclude?: Set<string>) => {
    const crates = cells.filter(
      (c) =>
        remaining[c.x][c.y] > 0 && !(exclude && exclude.has(keyOf(c.x, c.y))),
    );
    const points = crates.reduce((sum, c) => sum + 10 * remaining[c.x][c.y], 0);
    return { crates: crates.length, points };
  };

  const pickSpot = (): SpotPlan | null => {
    const origin = bfs(player.x, player.y, new Set());
    let best: SpotPlan | null = null;
    let bestRank = -Infinity;
    for (const k of origin.keys) {
      const [xs, ys] = k.split(":");
      const x = Number(xs);
      const y = Number(ys);
      const blast = blastCells(x, y);
      const blastSet = new Set(blast.map((c) => keyOf(c.x, c.y)));
      const info = cratesIn(blast);
      if (!info.crates) continue;
      const pathSteps = origin.dist.get(k)!;
      const path = origin.pathTo(x, y)!;
      const escapeBfs = bfs(x, y, new Set([k]));
      let safeKey: string | null = null;
      let safeDist = Infinity;
      for (const ek of escapeBfs.keys) {
        if (blastSet.has(ek)) continue;
        const d = escapeBfs.dist.get(ek)!;
        if (d < safeDist) {
          safeDist = d;
          safeKey = ek;
        }
      }
      if (!safeKey) continue;
      if (safeDist > FUSE - 2) continue;
      const escape = escapeBfs.pathTo(
        ...(safeKey.split(":").map(Number) as [number, number]),
      )!;
      const rank = info.crates * 10 - pathSteps * 2 - safeDist;
      if (
        !best ||
        rank > bestRank ||
        (rank === bestRank &&
          (info.crates > best.crates ||
            (info.crates === best.crates &&
              (pathSteps < best.path.length - 1 ||
                (pathSteps === best.path.length - 1 &&
                  (y < best.target.y ||
                    (y === best.target.y && x < best.target.x)))))))
      ) {
        best = {
          target: { x, y },
          path,
          blast,
          blastSet,
          crates: info.crates,
          points: info.points,
          escape,
        };
        bestRank = rank;
      }
    }
    return best;
  };

  const findChain = (
    fA: number,
    explodeFrameA: number,
    bombA: BombermanBomb,
    blastASet: Set<string>,
  ): ChainPlan | null => {
    const blockedA = new Set([keyOf(bombA.x, bombA.y)]);
    const fromA = bfs(bombA.x, bombA.y, blockedA);
    let best: ChainPlan | null = null;
    let bestRank = -Infinity;
    for (const k of fromA.keys) {
      if (k === keyOf(bombA.x, bombA.y)) continue;
      if (!blastASet.has(k)) continue;
      const [xs, ys] = k.split(":");
      const x = Number(xs);
      const y = Number(ys);
      const distB = fromA.dist.get(k)!;
      const fB = fA + distB + 1;
      if (fB >= explodeFrameA - 1) continue;
      const blastB = blastCells(x, y);
      const blastBSet = new Set(blastB.map((c) => keyOf(c.x, c.y)));
      const info = cratesIn(blastB, blastASet);
      if (!info.crates) continue;
      const blocked = new Set([keyOf(bombA.x, bombA.y), k]);
      const escapeBfs = bfs(x, y, blocked);
      let safeKey: string | null = null;
      let safeDist = Infinity;
      for (const ek of escapeBfs.keys) {
        if (blastASet.has(ek) || blastBSet.has(ek)) continue;
        const d = escapeBfs.dist.get(ek)!;
        if (d < safeDist) {
          safeDist = d;
          safeKey = ek;
        }
      }
      if (!safeKey) continue;
      if (fB + safeDist > explodeFrameA - 1) continue;
      const path = fromA.pathTo(x, y)!;
      const escape = escapeBfs.pathTo(
        ...(safeKey.split(":").map(Number) as [number, number]),
      )!;
      const rank = info.crates * 10 - (distB + safeDist);
      if (
        !best ||
        rank > bestRank ||
        (rank === bestRank &&
          (y < best.target.y || (y === best.target.y && x < best.target.x)))
      ) {
        best = {
          target: { x, y },
          path,
          escape,
          crates: info.crates,
          points: info.points,
        };
        bestRank = rank;
      }
    }
    return best;
  };

  const explodeAt = (currentFrame: number) => {
    const queue: { bomb: BombermanBomb; depth: number }[] = [];
    for (const b of bombs) {
      if (exploded.has(b.id)) continue;
      if (b.explodeFrame <= currentFrame) {
        queue.push({ bomb: b, depth: b.chainDepth });
      }
    }
    while (queue.length) {
      const item = queue.shift()!;
      const bomb = item.bomb;
      if (exploded.has(bomb.id)) continue;
      const depth = Math.max(item.depth, bomb.chainDepth);
      bomb.chainDepth = depth;
      if (bomb.explodeFrame > currentFrame) bomb.explodeFrame = currentFrame;
      exploded.add(bomb.id);
      const blast = blastCells(bomb.x, bomb.y);
      const blastSet = new Set(blast.map((c) => keyOf(c.x, c.y)));
      for (const other of bombs) {
        if (exploded.has(other.id)) continue;
        if (!blastSet.has(keyOf(other.x, other.y))) continue;
        if (queue.some((q) => q.bomb.id === other.id)) continue;
        queue.push({ bomb: other, depth: depth + 1 });
      }
      const clearedCells: { x: number; y: number; level: number }[] = [];
      let points = 0;
      for (const c of blast) {
        const level = remaining[c.x][c.y];
        if (level <= 0) continue;
        remaining[c.x][c.y] = 0;
        clearedCells.push({ x: c.x, y: c.y, level });
        cleared.push({
          x: c.x,
          y: c.y,
          level,
          frame: currentFrame,
          chainDepth: depth,
        });
        points += 10 * level;
        clearedCount++;
      }
      score += points;
      explosions.push({
        bombId: bomb.id,
        frame: currentFrame,
        x: bomb.x,
        y: bomb.y,
        radius: RADIUS,
        chainDepth: depth,
        cleared: clearedCells,
        points,
      });
      scoreEvents.push({
        frame: currentFrame,
        score,
        points,
        x: bomb.x,
        y: bomb.y,
        cleared: clearedCells.length,
        chainDepth: depth,
      });
    }
  };

  while (frame < MAX_FRAMES) {
    const spot = pickSpot();
    if (!spot) break;
    const moveSteps = spot.path.length - 1;
    const explodeA = frame + moveSteps + 1 + FUSE;
    if (explodeA > MAX_FRAMES) break;

    for (const cell of spot.path.slice(1)) {
      frame++;
      player.x = cell.x;
      player.y = cell.y;
      record(frame);
    }
    frame++;
    record(frame);
    const bombA: BombermanBomb = {
      id: bombs.length,
      x: player.x,
      y: player.y,
      placeFrame: frame,
      explodeFrame: frame + FUSE,
      chainDepth: 0,
    };
    bombs.push(bombA);
    const fA = frame;

    const chain = findChain(fA, explodeA, bombA, spot.blastSet);
    if (chain) {
      for (const cell of chain.path.slice(1)) {
        frame++;
        player.x = cell.x;
        player.y = cell.y;
        record(frame);
      }
      frame++;
      record(frame);
      bombs.push({
        id: bombs.length,
        x: player.x,
        y: player.y,
        placeFrame: frame,
        explodeFrame: frame + FUSE,
        chainDepth: 0,
      });
      for (const cell of chain.escape.slice(1)) {
        frame++;
        player.x = cell.x;
        player.y = cell.y;
        record(frame);
      }
    } else {
      for (const cell of spot.escape.slice(1)) {
        frame++;
        player.x = cell.x;
        player.y = cell.y;
        record(frame);
      }
    }

    if (frame < explodeA) {
      frame = explodeA;
      record(frame);
    }
    explodeAt(frame);
    lastFrame = frame;
  }

  const totalFrames = Math.min(MAX_FRAMES, lastFrame) + END_HOLD;
  return {
    totalFrames,
    bombs,
    explosions,
    cleared,
    player: playerTrack,
    scoreEvents,
    score,
    clearedCount,
    bombCount: bombs.length,
    chainCount: explosions.filter((e) => e.chainDepth > 0).length,
  };
};
