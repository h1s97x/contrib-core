import type { Board } from "../shared";

export type GalagaEnemy = {
  x: number;
  y: number;
  level: number;
  points: number;
  alive: boolean;
  hitFrame: number | null;
};

export type GalagaBullet = {
  x: number;
  spawnFrame: number;
  endFrame: number;
  hit: boolean;
  track: { frame: number; y: number }[];
};

export type GalagaExplosion = {
  frame: number;
  x: number;
  y: number;
  level: number;
  points: number;
};

export type GalagaScoreEvent = {
  frame: number;
  score: number;
  points: number;
  x: number;
  y: number;
};

export type GalagaSim = {
  totalFrames: number;
  enemies: GalagaEnemy[];
  bullets: GalagaBullet[];
  explosions: GalagaExplosion[];
  ship: { frame: number; x: number }[];
  scoreEvents: GalagaScoreEvent[];
  score: number;
  kills: number;
  enemyCount: number;
  columns: number[];
};

const END_HOLD = 10;
const MAX_FRAMES = 140;
const MAX_COLUMNS = 10;
const FIRE_INTERVAL = 4;
const SHIP_SPEED = 0.85;
const BULLET_SPEED = 1.25;
const MAX_ACTIVE_BULLETS = 3;
const BULLET_START_BELOW_GRID = 0.25;
const HIT_OFFSET = 0.42;

export const simulateGalaga = (board: Board): GalagaSim => {
  const columns: number[] = [];
  const cols = Math.min(MAX_COLUMNS, Math.max(1, board.w));
  for (let i = 0; i < cols; i++) {
    const x = Math.max(
      0,
      Math.min(board.w - 1, Math.round(((i + 0.5) * board.w) / cols - 0.5)),
    );
    if (!columns.includes(x)) columns.push(x);
  }
  columns.sort((a, b) => a - b);

  const enemies: GalagaEnemy[] = [];
  for (const x of columns) {
    for (let y = 0; y < board.h; y++) {
      const level = board.levels[x][y];
      if (level <= 0) continue;
      enemies.push({
        x,
        y,
        level,
        points: 10 * level,
        alive: true,
        hitFrame: null,
      });
    }
  }
  const enemyCount = enemies.length;

  const ship = { x: board.w / 2 };
  const shipTrack: { frame: number; x: number }[] = [{ frame: 0, x: ship.x }];
  const bullets: GalagaBullet[] = [];
  const active: { bullet: GalagaBullet; y: number }[] = [];
  const explosions: GalagaExplosion[] = [];
  const scoreEvents: GalagaScoreEvent[] = [];
  let score = 0;
  let lastFrame = 0;
  let lastFire = -FIRE_INTERVAL;

  const findTargetColumn = (): number | null => {
    let best: number | null = null;
    let bestDist = Infinity;
    for (const col of columns) {
      let hasAlive = false;
      for (const e of enemies) {
        if (e.alive && e.x === col) {
          hasAlive = true;
          break;
        }
      }
      if (!hasAlive) continue;
      const dist = Math.abs(col - ship.x);
      if (
        dist < bestDist - 1e-9 ||
        (Math.abs(dist - bestDist) < 1e-9 && best !== null && col < best)
      ) {
        best = col;
        bestDist = dist;
      }
    }
    return best;
  };

  for (let tick = 1; tick <= MAX_FRAMES; tick++) {
    const targetX = findTargetColumn();
    if (targetX === null) break;
    lastFrame = tick;

    const dx = targetX - ship.x;
    if (Math.abs(dx) <= SHIP_SPEED) ship.x = targetX;
    else ship.x += Math.sign(dx) * SHIP_SPEED;
    ship.x = Math.max(0, Math.min(board.w - 1, ship.x));

    // 子弹沿发射列向上推进；同一帧跨过多个敌机时先命中最低的那只。
    for (const item of [...active]) {
      const prevY = item.y;
      const nextY = prevY - BULLET_SPEED;
      let hitEnemy: GalagaEnemy | null = null;
      for (const e of enemies) {
        if (!e.alive || e.x !== item.bullet.x) continue;
        const threshold = e.y + HIT_OFFSET;
        if (threshold <= prevY && threshold >= nextY) {
          if (
            !hitEnemy ||
            e.y > hitEnemy.y ||
            (e.y === hitEnemy.y && e.x < hitEnemy.x)
          )
            hitEnemy = e;
        }
      }
      if (hitEnemy) {
        const hitY = hitEnemy.y + HIT_OFFSET;
        item.y = hitY;
        item.bullet.track.push({ frame: tick, y: hitY });
        item.bullet.endFrame = tick;
        item.bullet.hit = true;
        hitEnemy.alive = false;
        hitEnemy.hitFrame = tick;
        score += hitEnemy.points;
        explosions.push({
          frame: tick,
          x: hitEnemy.x,
          y: hitEnemy.y,
          level: hitEnemy.level,
          points: hitEnemy.points,
        });
        scoreEvents.push({
          frame: tick,
          score,
          points: hitEnemy.points,
          x: hitEnemy.x,
          y: hitEnemy.y,
        });
        active.splice(active.indexOf(item), 1);
      } else if (nextY < -0.7) {
        item.y = nextY;
        item.bullet.track.push({ frame: tick, y: nextY });
        item.bullet.endFrame = tick;
        active.splice(active.indexOf(item), 1);
      } else {
        item.y = nextY;
        item.bullet.track.push({ frame: tick, y: nextY });
      }
    }

    if (!enemies.some((e) => e.alive)) {
      shipTrack.push({ frame: tick, x: ship.x });
      break;
    }

    if (
      Math.abs(ship.x - targetX) < 0.16 &&
      tick - lastFire >= FIRE_INTERVAL &&
      active.length < MAX_ACTIVE_BULLETS
    ) {
      const spawnY = board.h + BULLET_START_BELOW_GRID;
      const bullet: GalagaBullet = {
        x: targetX,
        spawnFrame: tick,
        endFrame: 0,
        hit: false,
        track: [{ frame: tick, y: spawnY }],
      };
      bullets.push(bullet);
      active.push({ bullet, y: spawnY });
      lastFire = tick;
    }

    shipTrack.push({ frame: tick, x: ship.x });
  }

  const totalFrames = Math.min(MAX_FRAMES, lastFrame) + END_HOLD;
  for (const item of active) item.bullet.endFrame = totalFrames;

  return {
    totalFrames,
    enemies,
    bullets,
    explosions,
    ship: shipTrack,
    scoreEvents,
    score,
    kills: explosions.length,
    enemyCount,
    columns,
  };
};
