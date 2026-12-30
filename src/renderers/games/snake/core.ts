import type { Board } from "../shared";

export type Cell = { x: number; y: number };

export type SnakeEaten = {
  x: number;
  y: number;
  level: number;
  frame: number;
  grew: boolean;
};

export type SnakeScoreEvent = {
  frame: number;
  score: number;
  x: number;
  y: number;
  label: string;
};

export type SnakeSim = {
  totalFrames: number;
  segmentTracks: { frame: number; x: number; y: number }[][];
  headAngles: Map<number, number>;
  eaten: SnakeEaten[];
  digestTrack: { frame: number; x: number; y: number }[];
  digestWindows: { start: number; end: number }[];
  scoreEvents: SnakeScoreEvent[];
  meals: number;
  length: number;
  foodLeft: number;
};

const END_HOLD = 8;
const MAX_FRAMES = 100;
const INITIAL_LENGTH = 4;
const MAX_LENGTH = 12;
const keyOf = (x: number, y: number) => `${x}:${y}`;

const STEP_ORDER: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export const simulateSnake = (board: Board): SnakeSim => {
  const food = new Map<string, number>();
  let topLevel = 0;
  for (let y = 0; y < board.h; y++) {
    for (let x = 0; x < board.w; x++) {
      const level = board.levels[x][y];
      if (level > 0) food.set(keyOf(x, y), level);
      topLevel = Math.max(topLevel, level);
    }
  }

  const midY = Math.floor(board.h / 2);
  const headX = Math.min(INITIAL_LENGTH - 1, board.w - 1);
  const body: Cell[] = [];
  for (let i = 0; i < Math.min(INITIAL_LENGTH, board.w); i++)
    body.push({ x: headX - i, y: midY });
  let dir: [number, number] = [1, 0];

  const history: { frame: number; body: Cell[] }[] = [
    { frame: 0, body: body.map((b) => ({ ...b })) },
  ];
  const eaten: SnakeEaten[] = [];
  const scoreEvents: SnakeScoreEvent[] = [];
  let score = 0;
  let lastFrame = 0;

  const findNext = (): Cell | null => {
    const blocked = new Set(body.map((b) => keyOf(b.x, b.y)));
    const head = body[0];
    const queue: { x: number; y: number; first: Cell }[] = [];
    const seen = new Set<string>([keyOf(head.x, head.y)]);
    const ordered = [
      dir,
      ...STEP_ORDER.filter(([dx, dy]) => dx !== dir[0] || dy !== dir[1]),
    ];
    for (const [dx, dy] of ordered) {
      const nx = head.x + dx;
      const ny = head.y + dy;
      if (nx < 0 || nx >= board.w || ny < 0 || ny >= board.h) continue;
      const k = keyOf(nx, ny);
      if (blocked.has(k) || seen.has(k)) continue;
      seen.add(k);
      queue.push({ x: nx, y: ny, first: { x: nx, y: ny } });
    }
    while (queue.length) {
      const cur = queue.shift()!;
      if (food.has(keyOf(cur.x, cur.y))) return cur.first;
      for (const [dx, dy] of STEP_ORDER) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (nx < 0 || nx >= board.w || ny < 0 || ny >= board.h) continue;
        const k = keyOf(nx, ny);
        if (blocked.has(k) || seen.has(k)) continue;
        seen.add(k);
        queue.push({ x: nx, y: ny, first: cur.first });
      }
    }
    return null;
  };

  for (let tick = 1; tick <= MAX_FRAMES; tick++) {
    lastFrame = tick;
    const next = findNext();
    if (!next) break;
    const key = keyOf(next.x, next.y);
    const level = food.get(key) ?? 0;
    const ate = level > 0;
    const grew = ate && level === topLevel;
    if (ate) {
      food.delete(key);
      score += 10 * level;
      eaten.push({ x: next.x, y: next.y, level, frame: tick, grew });
      scoreEvents.push({
        frame: tick,
        score,
        x: next.x,
        y: next.y,
        label: `+${10 * level}`,
      });
    }
    body.unshift({ x: next.x, y: next.y });
    if (!grew || body.length > MAX_LENGTH) body.pop();
    dir = [next.x - body[1].x, next.y - body[1].y];
    history.push({ frame: tick, body: body.map((b) => ({ ...b })) });
    if (food.size === 0) break;
  }

  const totalFrames = Math.min(MAX_FRAMES, lastFrame) + END_HOLD;
  const maxLen = Math.max(...history.map((h) => h.body.length));
  const segmentTracks: { frame: number; x: number; y: number }[][] = Array.from(
    { length: maxLen },
    () => [],
  );
  const headAngles = new Map<number, number>();
  let angle = 0;
  let prev: Cell | null = null;
  for (const snap of history) {
    snap.body.forEach((cell, i) => {
      segmentTracks[i].push({ frame: snap.frame, x: cell.x, y: cell.y });
      if (i === 0) {
        if (prev) {
          const dx = cell.x - prev.x;
          const dy = cell.y - prev.y;
          let target = 0;
          if (dx === 1) target = 0;
          else if (dy === 1) target = 90;
          else if (dx === -1) target = 180;
          else if (dy === -1) target = -90;
          let delta = target - (angle % 360);
          while (delta > 180) delta -= 360;
          while (delta < -180) delta += 360;
          angle += delta;
        }
        headAngles.set(snap.frame, angle);
        prev = cell;
      }
    });
  }

  // 消化鼓包：同一时刻只保留最新一次进食的鼓包，合并成一条轨道以控制 SVG 体积。
  const rawDigests: {
    start: number;
    end: number;
    points: { frame: number; x: number; y: number }[];
  }[] = [];
  for (const meal of eaten) {
    const points: { frame: number; x: number; y: number }[] = [];
    let end = meal.frame;
    for (let dt = 0; dt <= 8; dt++) {
      const frame = meal.frame + dt;
      if (frame > totalFrames) break;
      const snap =
        [...history].reverse().find((h) => h.frame <= frame) ??
        history[history.length - 1];
      const idx = dt * 2;
      if (idx >= snap.body.length) break;
      const cell = snap.body[idx];
      points.push({ frame, x: cell.x, y: cell.y });
      end = frame;
    }
    if (points.length >= 2) rawDigests.push({ start: meal.frame, end, points });
  }
  const digestWindows: { start: number; end: number }[] = [];
  for (const d of rawDigests) {
    const last = digestWindows[digestWindows.length - 1];
    if (last && d.start <= last.end + 1) last.end = Math.max(last.end, d.end);
    else digestWindows.push({ start: d.start, end: d.end });
  }
  const digestTrack: { frame: number; x: number; y: number }[] = [];
  for (let frame = 0; frame <= totalFrames; frame++) {
    const active = [...rawDigests]
      .reverse()
      .find((d) => d.start <= frame && frame <= d.end);
    if (!active) continue;
    const point =
      active.points.find((p) => p.frame === frame) ??
      active.points[active.points.length - 1];
    digestTrack.push({ frame, x: point.x, y: point.y });
  }

  return {
    totalFrames,
    segmentTracks,
    headAngles,
    eaten,
    digestTrack,
    digestWindows,
    scoreEvents,
    meals: eaten.length,
    length: body.length,
    foodLeft: food.size,
  };
};
