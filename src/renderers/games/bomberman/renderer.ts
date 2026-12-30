import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf } from "../shared";
import {
  GRID_TOP,
  PITCH,
  blinkVisible,
  buildSmilSvg,
  cellCenterX,
  cellCenterY,
  coverCell,
  fmt,
  spriteFrames,
  stateAnim,
  timelineSeconds,
  toggleAnim,
  translateAnim,
  type StateStop,
} from "../smil";
import { simulateBomberman } from "./core";

const block = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;

/** 20×20 像素风炸弹小人：正面带眼睛、背面无眼带背包，各两帧迈步。 */
const heroSymbol = (id: string, frame: number, back: boolean) => {
  const blocks: string[] = [
    block(8, 0, 4, 2, "#f472b6"),
    block(4, 2, 12, 7, "#f8fafc"),
    block(5, 4, 10, 2, "#3b82f6"),
  ];
  if (!back) {
    blocks.push(block(6, 7, 2, 2, "#0f172a"), block(12, 7, 2, 2, "#0f172a"));
  }
  blocks.push(
    block(5, 9, 10, 1, "#cbd5e1"),
    block(5, 10, 10, 5, "#f1f5f9"),
    block(8, 10, 4, 5, "#3b82f6"),
    block(2, 11, 3, 4, "#fb923c"),
    block(15, 11, 3, 4, "#fb923c"),
  );
  if (back) blocks.push(block(6, 10, 8, 5, "#94a3b8"));
  if (frame === 0) {
    blocks.push(block(5, 15, 4, 4, "#1e293b"), block(11, 15, 4, 4, "#1e293b"));
  } else {
    blocks.push(block(4, 15, 4, 4, "#1e293b"), block(12, 15, 4, 4, "#1e293b"));
  }
  return `<symbol id="${id}" viewBox="0 0 20 20">${blocks.join("")}</symbol>`;
};

/** 20×20 像素风炸弹：圆身、高光、两帧跳动的引线火花。 */
const bombSymbol = (id: string, frame: number) => {
  const blocks: string[] = [
    block(11, 2, 2, 3, "#a16207"),
    block(6, 4, 8, 12, "#1e293b"),
    block(4, 6, 12, 8, "#1e293b"),
    block(6, 5, 2, 3, "#64748b"),
    block(9, 4, 3, 1, "#334155"),
  ];
  if (frame === 0) {
    blocks.push(block(13, 0, 2, 2, "#fde047"), block(15, 2, 2, 2, "#f97316"));
  } else {
    blocks.push(block(14, 1, 2, 2, "#fb923c"), block(12, 1, 2, 1.5, "#fde047"));
  }
  return `<symbol id="${id}" viewBox="0 0 20 20">${blocks.join("")}</symbol>`;
};

/** 110×110 像素风爆炸（5×5 格十字，半径 2 格），四帧由闪白到余烬。 */
const boomSymbol = (id: string, frame: number) => {
  const blocks: string[] = [];
  const ring1: [number, number][] = [
    [22, 44],
    [66, 44],
    [44, 22],
    [44, 66],
  ];
  const ring2: [number, number][] = [
    [0, 44],
    [88, 44],
    [44, 0],
    [44, 88],
  ];
  if (frame === 0) {
    blocks.push(
      block(44, 44, 20, 20, "#fde047"),
      block(48, 48, 12, 12, "#fff"),
      block(48, 22, 12, 20, "#fde047"),
      block(48, 66, 12, 20, "#fde047"),
      block(22, 48, 20, 12, "#fde047"),
      block(66, 48, 20, 12, "#fde047"),
    );
  } else if (frame === 1) {
    blocks.push(
      block(44, 44, 20, 20, "#fff"),
      block(46, 46, 16, 16, "#fef9c3"),
    );
    for (const [x, y] of ring1) blocks.push(block(x, y, 20, 20, "#fef08a"));
    for (const [x, y] of ring2) blocks.push(block(x, y, 20, 20, "#fb923c"));
  } else if (frame === 2) {
    blocks.push(
      block(44, 44, 20, 20, "#fb923c"),
      block(48, 48, 12, 12, "#fde047"),
    );
    for (const [x, y] of ring1)
      blocks.push(block(x + 1, y + 1, 18, 18, "#f97316"));
    for (const [x, y] of ring2)
      blocks.push(block(x + 3, y + 3, 14, 14, "#fb923c"));
  } else {
    blocks.push(
      block(44, 44, 6, 6, "#f97316"),
      block(58, 44, 6, 6, "#f97316"),
      block(44, 58, 6, 6, "#f97316"),
      block(58, 58, 6, 6, "#f97316"),
    );
    for (const [x, y] of ring1)
      blocks.push(block(x + 7, y + 7, 6, 6, "#fb923c"));
    for (const [x, y] of ring2)
      blocks.push(block(x + 8, y + 8, 4, 4, "#f97316"));
  }
  return `<symbol id="${id}" viewBox="0 0 110 110">${blocks.join("")}</symbol>`;
};

const bombermanSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulateBomberman(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 285);
  const gridTop = GRID_TOP;
  const height = gridTop + board.h * PITCH;
  const css = [
    // 贡献格保持可见（不盖木箱），只有被炸掉的格子才用背景色盖住。
    ".bmUse use{shape-rendering:crispEdges}",
    ".bmPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:700;fill:#f97316;stroke:var(--bg);stroke-width:.4;paint-order:stroke}",
  ];
  const defs = [
    heroSymbol("bm-hero-f0", 0, false),
    heroSymbol("bm-hero-f1", 1, false),
    heroSymbol("bm-hero-b0", 0, true),
    heroSymbol("bm-hero-b1", 1, true),
    bombSymbol("bm-bomb-0", 0),
    bombSymbol("bm-bomb-1", 1),
    boomSymbol("bm-boom-0", 0),
    boomSymbol("bm-boom-1", 1),
    boomSymbol("bm-boom-2", 2),
    boomSymbol("bm-boom-3", 3),
  ].join("");
  const body: string[] = [];

  // 被炸掉的贡献格：到爆炸帧淡出成背景（其余贡献格全程保留）。
  for (const c of sim.cleared) {
    body.push(coverCell(c.x, c.y, c.frame, total, duration, gridTop));
  }

  // 炸弹：落在玩家脚格，引线火花两帧跳动，到爆炸帧消失。
  for (const b of sim.bombs) {
    body.push(
      `<g transform="translate(${fmt(cellCenterX(b.x), 1)},${fmt(
        cellCenterY(b.y, gridTop),
        1,
      )})" opacity="0">${toggleAnim(
        "opacity",
        "0",
        [
          { frame: b.placeFrame, value: "1" },
          { frame: b.explodeFrame, value: "0" },
        ],
        total,
        duration,
      )}<g><animateTransform attributeName="transform" type="translate" values="0,0;0,-1.2;0,0" dur=".42s" repeatCount="indefinite"/><g class="bmUse">${spriteFrames(
        ["bm-bomb-0", "bm-bomb-1"],
        0.5,
        20,
      )}</g></g></g>`,
    );
  }

  // 爆炸：十字火焰四帧循环，相位对齐爆炸帧。
  for (const e of sim.explosions) {
    const startSec = (e.frame / total) * duration;
    const beginSec = startSec % 0.84;
    body.push(
      `<g transform="translate(${fmt(cellCenterX(e.x), 1)},${fmt(
        cellCenterY(e.y, gridTop),
        1,
      )})" opacity="0">${blinkVisible(
        e.frame,
        Math.min(total - 0.01, e.frame + 3),
        total,
        duration,
      )}<g class="bmUse">${spriteFrames(
        ["bm-boom-0", "bm-boom-1", "bm-boom-2", "bm-boom-3"],
        0.84,
        110,
        beginSec,
      )}</g></g>`,
    );
  }

  // 玩家：沿最短路巡游，向上走时切背面视角，两帧迈步。
  const p0 = sim.player[0];
  const posAt = (f: number) => {
    let cur = sim.player[0];
    for (const p of sim.player) {
      if (p.frame <= f) cur = p;
      else break;
    }
    return cur;
  };
  const backAt = (f: number) =>
    posAt(Math.min(total - 1, f + 1)).y < posAt(f).y;
  const backInitial = backAt(0);
  const backStops: StateStop[] = [];
  const frontStops: StateStop[] = [];
  let prevBack = backInitial;
  for (let f = 1; f < total; f++) {
    const back = backAt(f);
    if (back !== prevBack) {
      backStops.push({ frame: f, value: back ? "1" : "0" });
      frontStops.push({ frame: f, value: back ? "0" : "1" });
      prevBack = back;
    }
  }
  const playerTrack = translateAnim(sim.player, total, duration, gridTop);
  const heroArt = (ids: string[]) =>
    `<g><animateTransform attributeName="transform" type="translate" values="0,0;0,-1;0,0" dur=".56s" repeatCount="indefinite"/><g class="bmUse">${spriteFrames(
      ids,
      0.42,
      20,
    )}</g></g>`;
  body.push(
    `<g class="bmPlT" transform="translate(${fmt(
      cellCenterX(p0.x),
      1,
    )},${fmt(cellCenterY(p0.y, gridTop), 1)})">${playerTrack}<g opacity="${
      backInitial ? "1" : "0"
    }">${stateAnim(
      "opacity",
      backInitial ? "1" : "0",
      backStops,
      total,
      duration,
    )}${heroArt(["bm-hero-b0", "bm-hero-b1"])}</g><g opacity="${
      backInitial ? "0" : "1"
    }">${stateAnim(
      "opacity",
      backInitial ? "0" : "1",
      frontStops,
      total,
      duration,
    )}${heroArt(["bm-hero-f0", "bm-hero-f1"])}</g></g>`,
  );

  // 得分飘字：抽样控制数量。
  const scored = sim.scoreEvents.filter((e) => e.points > 0);
  const popStep = Math.max(1, Math.ceil(scored.length / 10));
  scored
    .filter((_, i) => i % popStep === 0)
    .slice(0, 10)
    .forEach((e) => {
      const start = Math.max(1, e.frame);
      const end = Math.min(total - 0.01, start + 3);
      body.push(
        `<text class="bmPop" x="${fmt(cellCenterX(e.x), 1)}" y="${fmt(
          cellCenterY(e.y, gridTop) - 12,
          1,
        )}" text-anchor="middle" opacity="0">+${e.points}${blinkVisible(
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
    name: "bomberman",
    height,
    gridTop,
    css,
    defs,
    body,
  });
};

export const bombermanRenderer: Renderer = {
  name: "bomberman",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return bombermanSvg(context, options, board);
  },
};
