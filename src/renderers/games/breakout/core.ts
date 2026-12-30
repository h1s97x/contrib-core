import type { Board } from "../shared";

export type BreakoutHit = {
  frame: number;
  x: number;
  y: number;
  from: number;
  to: number;
  points: number;
};

export type BreakoutScoreEvent = {
  frame: number;
  score: number;
  points: number;
  x: number;
  y: number;
  cleared: boolean;
};

export type BreakoutSim = {
  totalFrames: number;
  ball: { frame: number; x: number; y: number }[];
  paddle: { frame: number; x: number }[];
  hits: BreakoutHit[];
  scoreEvents: BreakoutScoreEvent[];
  bricksLeft: number;
  brickCount: number;
  hitsCount: number;
  score: number;
  paddleWidth: number;
  paddleY: number;
  ballRadius: number;
};

const END_HOLD = 12;
const MAX_FRAMES = 3000;
/** 挡板宽 7 格、横移 2 格/帧；球半径 0.21 格，初始分量 0.75/-0.95 格每帧。 */
const PADDLE_WIDTH = 7;
const PADDLE_SPEED = 2.0;
const PADDLE_OFFSET_BELOW = 0.4;
const BALL_RADIUS = 0.21;
const BALL_INITIAL_DX = 0.75;
const BALL_INITIAL_DY = -0.95;
const MAX_BOUNCE_ANGLE = 65;
const TARGETING_THRESHOLD = 10;
const TARGET_BOUNCE_LIMIT = 5;
const CELL_RATIO = 20 / 22;
const keyOf = (x: number, y: number) => `${x}:${y}`;

type Target = { x: number; y: number };

const lcg = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

export const simulateBreakout = (board: Board): BreakoutSim => {
  const w = board.w;
  const h = board.h;
  const paddleY = h + PADDLE_OFFSET_BELOW;
  const bricks = new Map<string, number>();
  for (const p of board.points) {
    if (p.level > 0) bricks.set(keyOf(p.x, p.y), p.level);
  }
  const brickCount = bricks.size;
  const rand = lcg(0x42524b4f ^ (w * 131 + h * 977 + brickCount * 7919));

  const liveBricks = () => {
    const list: Target[] = [];
    for (const key of bricks.keys()) {
      const [x, y] = key.split(":").map(Number);
      list.push({ x, y });
    }
    list.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
    return list;
  };
  const pickRandomTarget = (): Target | null => {
    const live = liveBricks();
    if (!live.length) return null;
    return live[Math.floor(rand() * live.length)] ?? live[0]!;
  };
  const nearestTarget = (bx: number, by: number): Target | null => {
    const live = liveBricks();
    let best: Target | null = null;
    let bestD = Infinity;
    for (const t of live) {
      const d = (t.x + 0.5 - bx) ** 2 + (t.y + 0.5 - by) ** 2;
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  };

  const paddle = { x: Math.max(0, (w - PADDLE_WIDTH) / 2) };
  const ball = {
    x: w / 2,
    y: paddleY - 1.5,
    dx: BALL_INITIAL_DX,
    dy: BALL_INITIAL_DY,
  };
  let target: Target | null = pickRandomTarget();
  let bouncesSinceTarget = 0;
  let framesSinceHit = 0;

  const hits: BreakoutHit[] = [];
  const scoreEvents: BreakoutScoreEvent[] = [];
  const ballTrack: { frame: number; x: number; y: number }[] = [
    { frame: 0, x: ball.x, y: ball.y },
  ];
  const paddleTrack: { frame: number; x: number }[] = [
    { frame: 0, x: paddle.x },
  ];
  let score = 0;
  let frame = 0;

  while (bricks.size > 0 && frame < MAX_FRAMES) {
    frame++;
    const speed = Math.hypot(ball.dx, ball.dy);
    const subSteps = Math.max(1, Math.ceil(speed / BALL_RADIUS));
    const dt = 1 / subSteps;
    let flipDx = false;
    let flipDy = false;

    for (let s = 0; s < subSteps; s++) {
      ball.x += ball.dx * dt;
      ball.y += ball.dy * dt;

      // 左右墙与顶墙反弹。
      if (ball.x - BALL_RADIUS <= 0) {
        ball.x = BALL_RADIUS;
        ball.dx = Math.abs(ball.dx);
      }
      if (ball.x + BALL_RADIUS >= w) {
        ball.x = w - BALL_RADIUS;
        ball.dx = -Math.abs(ball.dx);
      }
      if (ball.y - BALL_RADIUS <= 0) {
        ball.y = BALL_RADIUS;
        ball.dy = Math.abs(ball.dy);
      }

      // 挡板反弹：击球点相对中心偏移映射到 ±65° 反射角。
      const paddleLeft = paddle.x;
      const paddleRight = paddle.x + PADDLE_WIDTH;
      if (
        ball.dy > 0 &&
        ball.y + BALL_RADIUS >= paddleY - 0.25 &&
        ball.y - BALL_RADIUS < paddleY + 0.6 &&
        ball.x >= paddleLeft - BALL_RADIUS &&
        ball.x <= paddleRight + BALL_RADIUS
      ) {
        ball.y = paddleY - BALL_RADIUS;
        const center = paddleLeft + PADDLE_WIDTH / 2;
        const offset = Math.max(
          -1,
          Math.min(1, (ball.x - center) / (PADDLE_WIDTH / 2)),
        );
        const rad = (offset * MAX_BOUNCE_ANGLE * Math.PI) / 180;
        const curSpeed = Math.hypot(ball.dx, ball.dy);
        ball.dx = curSpeed * Math.sin(rad);
        ball.dy = -curSpeed * Math.cos(rad);
        bouncesSinceTarget++;
        if (bouncesSinceTarget >= TARGET_BOUNCE_LIMIT) {
          target = pickRandomTarget();
          bouncesSinceTarget = 0;
        }
      }

      // 兜底：球落过挡板则回到中央重新上抛。
      if (ball.y > paddleY + 1) {
        ball.x = w / 2;
        ball.y = paddleY - 1.5;
        ball.dy = -Math.abs(ball.dy || BALL_INITIAL_DY);
        ball.dx = ball.dx || BALL_INITIAL_DX;
      }

      // 砖块碰撞：圆 vs 去掉格缝的砖面 AABB，命中一次降一级。
      const colMin = Math.max(0, Math.floor(ball.x - BALL_RADIUS));
      const colMax = Math.min(w - 1, Math.floor(ball.x + BALL_RADIUS));
      const rowMin = Math.max(0, Math.floor(ball.y - BALL_RADIUS));
      const rowMax = Math.min(h - 1, Math.floor(ball.y + BALL_RADIUS));
      for (let cx = colMin; cx <= colMax; cx++) {
        for (let cy = rowMin; cy <= rowMax; cy++) {
          const key = keyOf(cx, cy);
          const from = bricks.get(key);
          if (from === undefined) continue;
          const nearX = Math.max(cx, Math.min(cx + CELL_RATIO, ball.x));
          const nearY = Math.max(cy, Math.min(cy + CELL_RATIO, ball.y));
          if (
            (ball.x - nearX) ** 2 + (ball.y - nearY) ** 2 >=
            BALL_RADIUS * BALL_RADIUS
          )
            continue;

          const to = from - 1;
          if (to <= 0) bricks.delete(key);
          else bricks.set(key, to);
          const points = 10 * from;
          score += points;
          hits.push({ frame, x: cx, y: cy, from, to, points });
          scoreEvents.push({
            frame,
            score,
            points,
            x: cx,
            y: cy,
            cleared: to <= 0,
          });
          framesSinceHit = 0;
          if (target && target.x === cx && target.y === cy && to <= 0) {
            target = pickRandomTarget();
            bouncesSinceTarget = 0;
          }

          const penX = BALL_RADIUS - Math.abs(ball.x - nearX);
          const penY = BALL_RADIUS - Math.abs(ball.y - nearY);
          if (penX <= penY) {
            ball.x += ball.dx < 0 ? penX : -penX;
            flipDx = true;
          } else {
            ball.y += ball.dy < 0 ? penY : -penY;
            flipDy = true;
          }
        }
      }
    }
    if (flipDx) ball.dx = -ball.dx;
    if (flipDy) ball.dy = -ball.dy;

    // 挡板 AI：预测落点并让击球点把球反弹向当前目标砖块。
    if (ball.dy > 0 && target) {
      const timeToLand = (paddleY - ball.y) / ball.dy;
      const rawX = ball.x + ball.dx * timeToLand;
      const period = 2 * w;
      let predictedX = ((rawX % period) + period) % period;
      if (predictedX > w) predictedX = period - predictedX;
      const tx = target.x + 0.5;
      const ty = target.y + 0.5;
      const vertDist = paddleY - ty;
      const horizDist = tx - predictedX;
      const targetAngleDeg =
        (Math.atan2(horizDist, Math.max(vertDist, 0.5)) * 180) / Math.PI;
      const clamped = Math.max(
        -MAX_BOUNCE_ANGLE,
        Math.min(MAX_BOUNCE_ANGLE, targetAngleDeg),
      );
      const desiredOffset = clamped / MAX_BOUNCE_ANGLE;
      const desiredCenter = predictedX - desiredOffset * (PADDLE_WIDTH / 2);
      const desiredLeft = Math.max(
        0,
        Math.min(w - PADDLE_WIDTH, desiredCenter - PADDLE_WIDTH / 2),
      );
      if (paddle.x < desiredLeft - PADDLE_SPEED) paddle.x += PADDLE_SPEED;
      else if (paddle.x > desiredLeft + PADDLE_SPEED) paddle.x -= PADDLE_SPEED;
      else paddle.x = desiredLeft;
    } else if (ball.dy > 0) {
      const center = paddle.x + PADDLE_WIDTH / 2;
      if (center < ball.x - 0.5)
        paddle.x = Math.min(paddle.x + PADDLE_SPEED, w - PADDLE_WIDTH);
      else if (center > ball.x + 0.5)
        paddle.x = Math.max(paddle.x - PADDLE_SPEED, 0);
    }

    framesSinceHit++;
    if (framesSinceHit >= TARGETING_THRESHOLD && bricks.size > 0) {
      target = nearestTarget(ball.x, ball.y);
    }

    ballTrack.push({ frame, x: ball.x, y: ball.y });
    paddleTrack.push({ frame, x: paddle.x });
  }

  const totalFrames = Math.min(MAX_FRAMES, frame) + END_HOLD;
  const lastBall = ballTrack[ballTrack.length - 1]!;
  const lastPaddle = paddleTrack[paddleTrack.length - 1]!;
  ballTrack.push({ frame: totalFrames, x: lastBall.x, y: lastBall.y });
  paddleTrack.push({ frame: totalFrames, x: lastPaddle.x });

  return {
    totalFrames,
    ball: ballTrack,
    paddle: paddleTrack,
    hits,
    scoreEvents,
    bricksLeft: bricks.size,
    brickCount,
    hitsCount: hits.length,
    score,
    paddleWidth: PADDLE_WIDTH,
    paddleY,
    ballRadius: BALL_RADIUS,
  };
};
