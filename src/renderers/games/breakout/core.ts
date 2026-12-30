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

export type BreakoutMiss = { frame: number; x: number };

export type BreakoutSim = {
  totalFrames: number;
  ball: { frame: number; x: number; y: number }[];
  paddle: { frame: number; x: number }[];
  hits: BreakoutHit[];
  scoreEvents: BreakoutScoreEvent[];
  misses: BreakoutMiss[];
  bricksLeft: number;
  brickCount: number;
  hitsCount: number;
  score: number;
  paddleWidth: number;
  paddleY: number;
  ballRadius: number;
};

const END_HOLD = 10;
const MAX_FRAMES = 150;
const PADDLE_WIDTH = 5;
const PADDLE_SPEED = 0.7;
const BALL_RADIUS = 0.19;
const BALL_SPEED = 0.92;
const SUBSTEPS = 3;
const keyOf = (x: number, y: number) => `${x}:${y}`;

export const simulateBreakout = (board: Board): BreakoutSim => {
  const bricks = new Map<string, number>();
  for (const p of board.points) {
    if (p.level > 0) bricks.set(keyOf(p.x, p.y), p.level);
  }
  const brickCount = bricks.size;
  const paddleY = board.h + 0.62;
  const minPaddle = PADDLE_WIDTH / 2;
  const maxPaddle = board.w - PADDLE_WIDTH / 2;
  const paddle = { x: Math.max(minPaddle, Math.min(maxPaddle, board.w / 2)) };

  const spawnBall = (dir: 1 | -1) => {
    const angle = dir * (Math.PI / 5.2);
    return {
      x: paddle.x,
      y: paddleY - BALL_RADIUS - 0.06,
      vx: BALL_SPEED * Math.sin(angle),
      vy: -BALL_SPEED * Math.cos(angle),
    };
  };
  let ball = spawnBall(1);
  let nextDir: 1 | -1 = -1;

  const hits: BreakoutHit[] = [];
  const scoreEvents: BreakoutScoreEvent[] = [];
  const misses: BreakoutMiss[] = [];
  const ballTrack: { frame: number; x: number; y: number }[] = [
    { frame: 0, x: ball.x, y: ball.y },
  ];
  const paddleTrack: { frame: number; x: number }[] = [
    { frame: 0, x: paddle.x },
  ];
  let score = 0;
  let lastFrame = 0;

  for (let tick = 1; tick <= MAX_FRAMES; tick++) {
    lastFrame = tick;
    // 挡板提前量跟踪球，速度有限，球横移过快时会漏接。
    const predict = ball.x + ball.vx * 5.5;
    const target = Math.max(minPaddle, Math.min(maxPaddle, predict));
    if (Math.abs(target - paddle.x) > PADDLE_SPEED)
      paddle.x += Math.sign(target - paddle.x) * PADDLE_SPEED;
    else paddle.x = target;

    const dt = 1 / SUBSTEPS;
    let reset = false;
    for (let step = 0; step < SUBSTEPS && !reset; step++) {
      const prevX = ball.x;
      const prevY = ball.y;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      if (ball.x - BALL_RADIUS <= 0) {
        ball.x = BALL_RADIUS;
        ball.vx = Math.abs(ball.vx);
      } else if (ball.x + BALL_RADIUS >= board.w) {
        ball.x = board.w - BALL_RADIUS;
        ball.vx = -Math.abs(ball.vx);
      }
      if (ball.y - BALL_RADIUS <= 0) {
        ball.y = BALL_RADIUS;
        ball.vy = Math.abs(ball.vy);
      }

      // 挡板反弹：击球点偏移映射成不同反射角。
      if (
        ball.vy > 0 &&
        prevY + BALL_RADIUS <= paddleY + 0.35 &&
        ball.y + BALL_RADIUS >= paddleY &&
        Math.abs(ball.x - paddle.x) <= minPaddle + BALL_RADIUS
      ) {
        const offset = Math.max(
          -1,
          Math.min(1, (ball.x - paddle.x) / minPaddle),
        );
        const angle = offset * (Math.PI / 3);
        ball.vx = BALL_SPEED * Math.sin(angle);
        ball.vy = -BALL_SPEED * Math.cos(angle);
        ball.y = paddleY - BALL_RADIUS;
      }

      // 砖块碰撞：每次命中降一级，最低级直接消掉。
      const cx = Math.floor(ball.x);
      const cy = Math.floor(ball.y);
      if (cx >= 0 && cx < board.w && cy >= 0 && cy < board.h) {
        const key = keyOf(cx, cy);
        const from = bricks.get(key);
        if (from !== undefined) {
          const to = from - 1;
          if (to <= 0) bricks.delete(key);
          else bricks.set(key, to);
          const points = 10 * from;
          score += points;
          hits.push({ frame: tick, x: cx, y: cy, from, to, points });
          scoreEvents.push({
            frame: tick,
            score,
            points,
            x: cx,
            y: cy,
            cleared: to <= 0,
          });
          const prevCx = Math.floor(prevX);
          const prevCy = Math.floor(prevY);
          const horizontal =
            prevCx !== cx && prevCy === cy
              ? true
              : prevCy !== cy && prevCx === cx
                ? false
                : Math.abs(ball.x - (cx + 0.5)) > Math.abs(ball.y - (cy + 0.5));
          if (horizontal) {
            if (ball.vx > 0) ball.x = cx - BALL_RADIUS;
            else ball.x = cx + 1 + BALL_RADIUS;
            ball.vx = -ball.vx;
          } else {
            if (ball.vy > 0) ball.y = cy - BALL_RADIUS;
            else ball.y = cy + 1 + BALL_RADIUS;
            ball.vy = -ball.vy;
          }
        }
      }

      if (ball.y > board.h + 1.6) {
        misses.push({ frame: tick, x: paddle.x });
        ball = spawnBall(nextDir);
        nextDir = nextDir === 1 ? -1 : 1;
        reset = true;
      }
    }

    ballTrack.push({ frame: tick, x: ball.x, y: ball.y });
    paddleTrack.push({ frame: tick, x: paddle.x });
    if (bricks.size === 0) break;
  }

  const totalFrames = Math.min(MAX_FRAMES, lastFrame) + END_HOLD;
  const lastBall = ballTrack[ballTrack.length - 1];
  const lastPaddle = paddleTrack[paddleTrack.length - 1];
  ballTrack.push({ frame: totalFrames, x: lastBall.x, y: lastBall.y });
  paddleTrack.push({ frame: totalFrames, x: lastPaddle.x });

  return {
    totalFrames,
    ball: ballTrack,
    paddle: paddleTrack,
    hits,
    scoreEvents,
    misses,
    bricksLeft: bricks.size,
    brickCount,
    hitsCount: hits.length,
    score,
    paddleWidth: PADDLE_WIDTH,
    paddleY,
    ballRadius: BALL_RADIUS,
  };
};
