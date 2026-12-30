import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf } from "../shared";
import {
  CELL,
  GAP,
  GRID_TOP,
  PITCH,
  blinkVisible,
  buildSmilSvg,
  cellCenterX,
  cellCenterY,
  coverCell,
  fmt,
  timelineSeconds,
  toggleAnim,
  translateAnim,
} from "../smil";
import { simulateBreakout } from "./core";

const breakoutSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulateBreakout(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 1500);
  const gridTop = GRID_TOP;
  const width = board.w * PITCH;
  const paddlePy = cellCenterY(sim.paddleY, gridTop);
  const height = Math.ceil(paddlePy + 12);
  const css = [
    `.bkWall{fill:var(--wall)}`,
    `.bkGlow{fill:#fb923c}`,
    `.bkBall{fill:var(--wall)}`,
    `.bkShine{fill:#fff;opacity:.55}`,
    `.bkPaddle{fill:var(--wall)}`,
    `.bkStripe{fill:var(--bg);opacity:.35}`,
    `.bkSpark{fill:none;stroke:#fbbf24;stroke-width:1.4}`,
    `.bkPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:700;fill:#d97706;stroke:var(--bg);stroke-width:.4;paint-order:stroke}`,
    `.bkMiss{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:700;fill:#dc2626;letter-spacing:1px}`,
  ];
  const body: string[] = [];

  // 球场上下边线：落在 2px 缝里，不遮挡贡献格。
  body.push(
    `<rect class="bkWall" x="0" y="${gridTop - 4}" width="${width}" height="${GAP}"/>`,
    `<rect class="bkWall" x="0" y="${gridTop + board.h * PITCH - GAP}" width="${width}" height="${GAP}"/>`,
  );

  // 砖块受击：降到 0 级用背景色盖空，其余换成对应档位颜色。
  sim.hits.forEach((hit) => {
    if (hit.to <= 0) {
      body.push(coverCell(hit.x, hit.y, hit.frame, total, duration, gridTop));
      return;
    }
    body.push(
      `<g opacity="0">${toggleAnim(
        "opacity",
        "0",
        [{ frame: hit.frame, value: "1" }],
        total,
        duration,
      )}<rect class="bk l${hit.to}" x="${hit.x * PITCH}" y="${
        gridTop + hit.y * PITCH
      }" width="${CELL}" height="${CELL}" rx="5"/><rect x="${
        hit.x * PITCH + 2.5
      }" y="${gridTop + hit.y * PITCH + 2.5}" width="15" height="3" rx="1.5" fill="#fff" opacity=".32"/></g>`,
    );
  });

  // 命中火花：抽样控制数量。
  const sparkStep = Math.max(1, Math.ceil(sim.hits.length / 36));
  sim.hits
    .filter((_, i) => i % sparkStep === 0)
    .forEach((hit) => {
      const start = Math.max(1, hit.frame);
      const end = Math.min(total - 0.01, start + 3);
      const cx = fmt(cellCenterX(hit.x), 1);
      const cy = fmt(cellCenterY(hit.y, gridTop), 1);
      body.push(
        `<g class="bkSpark" opacity="0" transform="translate(${cx},${cy})">${blinkVisible(
          start,
          end,
          total,
          duration,
        )}<circle r="3" stroke-width="1.4"><animate attributeName="r" values="2;10;12" dur=".45s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;.4;0" dur=".45s" repeatCount="indefinite"/></circle><circle r="1.6" fill="#fbbf24" stroke="none"/></g>`,
      );
    });

  // 弹球：逐帧位移 + 光晕脉动 + 高光。
  const firstBall = sim.ball[0];
  const bx0 = fmt(cellCenterX(firstBall.x), 1);
  const by0 = fmt(cellCenterY(firstBall.y, gridTop), 1);
  const br = fmt(sim.ballRadius * PITCH, 1);
  body.push(
    `<g class="bkBallT" transform="translate(${bx0},${by0})">${translateAnim(
      sim.ball,
      total,
      duration,
      gridTop,
    )}<circle class="bkGlow" r="7" opacity=".28"><animate attributeName="r" values="6;10;6" dur="1.1s" repeatCount="indefinite"/><animate attributeName="opacity" values=".38;.12;.38" dur="1.1s" repeatCount="indefinite"/></circle><circle class="bkBall" r="${br}"/><circle class="bkShine" cx="${fmt(
      -Number(br) * 0.32,
      1,
    )}" cy="${fmt(-Number(br) * 0.32, 1)}" r="${fmt(
      Number(br) * 0.3,
      1,
    )}"/></g>`,
  );

  // 挡板：横向跟踪球，位于网格下方。
  const firstPaddle = sim.paddle[0];
  const px0 = fmt(cellCenterX(firstPaddle.x), 1);
  const halfW = (sim.paddleWidth * PITCH) / 2;
  body.push(
    `<g transform="translate(${px0},${fmt(paddlePy, 1)})">${translateAnim(
      sim.paddle.map((p) => ({ frame: p.frame, x: p.x, y: sim.paddleY })),
      total,
      duration,
      gridTop,
    )}<rect class="bkPaddle" x="${fmt(-halfW, 1)}" y="-4.8" width="${fmt(
      halfW * 2,
      1,
    )}" height="9.6" rx="4.8"/><rect class="bkStripe" x="${fmt(
      -halfW + 10,
      1,
    )}" y="-1.1" width="${fmt(halfW * 2 - 20, 1)}" height="2.2" rx="1.1"/></g>`,
  );

  // 消砖飘分：抽样控制数量。
  const cleared = sim.scoreEvents.filter((e) => e.cleared);
  const popStep = Math.max(1, Math.ceil(cleared.length / 14));
  cleared
    .filter((_, i) => i % popStep === 0)
    .slice(0, 14)
    .forEach((e) => {
      const start = Math.max(1, e.frame);
      const end = Math.min(total - 0.01, start + 8);
      body.push(
        `<text class="bkPop" x="${fmt(cellCenterX(e.x), 1)}" y="${fmt(
          cellCenterY(e.y, gridTop) - 8,
          1,
        )}" text-anchor="middle" opacity="0">+${e.points}${blinkVisible(
          start,
          end,
          total,
          duration,
        )}</text>`,
      );
    });

  // 漏球提示：最多保留 6 次。
  sim.misses.slice(0, 6).forEach((miss) => {
    const start = Math.max(1, miss.frame);
    const end = Math.min(total - 0.01, start + 9);
    body.push(
      `<text class="bkMiss" x="${fmt(cellCenterX(miss.x), 1)}" y="${fmt(
        paddlePy - 12,
        1,
      )}" text-anchor="middle" opacity="0">MISS${blinkVisible(
        start,
        end,
        total,
        duration,
      )}</text>`,
    );
  });

  return buildSmilSvg({
    context,
    options,
    name: "breakout",
    height,
    gridTop,
    css,
    body,
    // 贡献格即砖块：亮面加一层呼吸高光，让它读起来像砖。
    cellDecorator: (p) =>
      p.level > 0
        ? `<rect x="2.5" y="2.5" width="15" height="3" rx="1.5" fill="#fff" opacity=".3"><animate attributeName="opacity" values=".34;.12;.34" dur="${fmt(
            2.4 + ((p.x * 3 + p.y) % 7) * 0.12,
            2,
          )}s" repeatCount="indefinite"/></rect>`
        : "",
  });
};

export const breakoutRenderer: Renderer = {
  name: "breakout",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return breakoutSvg(context, options, board);
  },
};
