import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf, themesOf } from "../shared";
import {
  CELL,
  GRID_TOP,
  PITCH,
  buildSmilSvg,
  fmt,
  pixelTranslateAnim,
  timelineSeconds,
  toggleAnim,
} from "../smil";
import { simulateBreakout } from "./core";

/**
 * 纯几何街机画面：贡献格即砖块，逐级降色后变成空白格；
 * 只保留球与挡板两个运动体，无 HUD、火花、飘字与装饰边线。
 */
const breakoutSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulateBreakout(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 100);
  const gridTop = GRID_TOP;
  const paddlePy = gridTop + sim.paddleY * PITCH;
  const height = Math.ceil(gridTop + board.h * PITCH + 30);
  const { isDarkOnly } = themesOf(options);
  const ink = isDarkOnly ? "#ffffff" : "#000000";
  const css = [
    `.bkInk{fill:${ink}}`,
    ...(isDarkOnly
      ? []
      : ["@media (prefers-color-scheme:dark){.bkInk{fill:#ffffff}}"]),
    ".bkBall{stroke:#aaaaaa;stroke-width:1}",
  ];
  const body: string[] = [];

  // 砖块受击：降级后叠一层对应档位颜色，降到 0 级换成空槽色。
  sim.hits.forEach((hit) => {
    const rect = `<rect class="bk l${Math.max(0, hit.to)}" x="${
      hit.x * PITCH
    }" y="${gridTop + hit.y * PITCH}" width="${CELL}" height="${CELL}" rx="5"/>`;
    if (hit.frame <= 0) {
      body.push(rect);
      return;
    }
    body.push(
      `<g opacity="0">${toggleAnim(
        "opacity",
        "0",
        [{ frame: hit.frame, value: "1" }],
        total,
        duration,
      )}${rect}</g>`,
    );
  });

  // 弹球：逐帧位移的实心圆 + 灰色细描边。
  const firstBall = sim.ball[0]!;
  const ballTrack = sim.ball.map((p) => ({
    frame: p.frame,
    x: p.x * PITCH,
    y: gridTop + p.y * PITCH,
  }));
  body.push(
    `<g class="bkBallT" transform="translate(${fmt(
      firstBall.x * PITCH,
      1,
    )},${fmt(gridTop + firstBall.y * PITCH, 1)})">${pixelTranslateAnim(
      ballTrack,
      total,
      duration,
    )}<circle class="bkInk bkBall" r="${fmt(sim.ballRadius * PITCH, 1)}"/></g>`,
  );

  // 挡板：7 格宽圆角横条，居中锚点在挡板中心，按预测落点移动。
  const firstPaddle = sim.paddle[0]!;
  const paddleTrack = sim.paddle.map((p) => ({
    frame: p.frame,
    x: (p.x + sim.paddleWidth / 2) * PITCH,
    y: paddlePy,
  }));
  const halfW = (sim.paddleWidth * PITCH - 2) / 2;
  body.push(
    `<g class="bkPaddleT" transform="translate(${fmt(
      (firstPaddle.x + sim.paddleWidth / 2) * PITCH,
      1,
    )},${fmt(paddlePy, 1)})">${pixelTranslateAnim(
      paddleTrack,
      total,
      duration,
    )}<rect class="bkInk bkPaddle" x="${fmt(-halfW, 1)}" y="-6" width="${fmt(
      halfW * 2,
      1,
    )}" height="12" rx="3"/></g>`,
  );

  return buildSmilSvg({
    context,
    options,
    name: "breakout",
    height,
    gridTop,
    css,
    body,
  });
};

export const breakoutRenderer: Renderer = {
  name: "breakout",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return breakoutSvg(context, options, board);
  },
};
