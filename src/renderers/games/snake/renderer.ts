import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf } from "../shared";
import {
  GAP,
  GRID_TOP,
  PITCH,
  blinkVisible,
  buildSmilSvg,
  cellCenterX,
  cellCenterY,
  coverCell,
  fmt,
  rotateAnim,
  spriteFrames,
  spriteUse,
  stateAnim,
  timelineSeconds,
  toggleAnim,
  translateAnim,
} from "../smil";
import { simulateSnake } from "./core";

const SNAKE = "#8250df";
const SNAKE_DARK = "#3b0764";

const HEAD_SYMBOLS = [
  `<symbol id="sn-head-0" viewBox="0 0 20 20"><rect x="2" y="3" width="16" height="14" rx="7" fill="${SNAKE}" stroke="${SNAKE_DARK}" stroke-width="1"/><circle cx="12.6" cy="7" r="2.1" fill="#fff"/><circle cx="12.6" cy="13" r="2.1" fill="#fff"/><circle cx="13.6" cy="7" r="1" fill="${SNAKE_DARK}"/><circle cx="13.6" cy="13" r="1" fill="${SNAKE_DARK}"/><path d="M16.5 10H19" fill="none" stroke="#ff4d8d" stroke-width="1.2" stroke-linecap="round"/></symbol>`,
  `<symbol id="sn-head-1" viewBox="0 0 20 20"><rect x="2" y="3" width="16" height="14" rx="7" fill="${SNAKE}" stroke="${SNAKE_DARK}" stroke-width="1"/><circle cx="12.6" cy="7" r="2.1" fill="#fff"/><circle cx="12.6" cy="13" r="2.1" fill="#fff"/><circle cx="13.6" cy="7" r="1" fill="${SNAKE_DARK}"/><circle cx="13.6" cy="13" r="1" fill="${SNAKE_DARK}"/><path d="M16.2 10H19M19 10L17.8 8.6M19 10L17.8 11.4" fill="none" stroke="#ff4d8d" stroke-width="1.2" stroke-linecap="round"/></symbol>`,
];

const BODY_SYMBOLS = [
  `<symbol id="sn-body-0" viewBox="0 0 20 20"><rect x="2" y="2" width="16" height="16" rx="5" fill="${SNAKE}" stroke="${SNAKE_DARK}" stroke-width="1"/><rect x="5" y="4.6" width="8" height="2" rx="1" fill="#c4a5ff" opacity=".65"/></symbol>`,
  `<symbol id="sn-body-1" viewBox="0 0 20 20"><rect x="2" y="2" width="16" height="16" rx="5" fill="${SNAKE}" stroke="${SNAKE_DARK}" stroke-width="1"/><rect x="7" y="4.6" width="8" height="2" rx="1" fill="#c4a5ff" opacity=".65"/></symbol>`,
  `<symbol id="sn-tail" viewBox="0 0 20 20"><rect x="4" y="4" width="12" height="12" rx="4" fill="#6e40c9" stroke="${SNAKE_DARK}" stroke-width="1"/></symbol>`,
  `<symbol id="sn-digest" viewBox="0 0 20 20"><rect x="6" y="6" width="8" height="8" rx="3" fill="#fde68a" stroke="#b45309" stroke-width="1"/></symbol>`,
];

const snakeSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulateSnake(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 420);
  const gridTop = GRID_TOP;
  const height = gridTop + board.h * PITCH - GAP + 14;
  const css = [
    `.snPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:700;fill:#fbbf24;stroke:#78350f;stroke-width:.4;paint-order:stroke}`,
  ];
  const defs = [...HEAD_SYMBOLS, ...BODY_SYMBOLS].join("");
  const body: string[] = [];

  // 被吃掉的食物格：到帧后用背景色盖住。
  sim.eaten.forEach((e) => {
    body.push(coverCell(e.x, e.y, e.frame, total, duration, gridTop));
  });

  // 蛇身：头、身、尾均为 20px 级 symbol/use 多帧精灵。
  const segCount = sim.segmentTracks.length;
  sim.segmentTracks.forEach((track, i) => {
    if (!track.length) return;
    const points = [...track].sort((a, b) => a.frame - b.frame);
    const first = points[0];
    const x0 = fmt(cellCenterX(first.x), 1);
    const y0 = fmt(cellCenterY(first.y, gridTop), 1);
    const isHead = i === 0;
    const isTail = i === segCount - 1 && segCount > 1;
    let inner: string;
    if (isHead) {
      const angle0 = sim.headAngles.get(first.frame) ?? 0;
      inner = `<g transform="rotate(${fmt(angle0, 1)})">${rotateAnim(
        sim.headAngles,
        points,
        total,
        duration,
      )}${spriteFrames(["sn-head-0", "sn-head-1"], 0.36)}</g>`;
    } else if (isTail) {
      inner = spriteUse("sn-tail", 18);
    } else {
      inner = spriteFrames(["sn-body-0", "sn-body-1"], 0.8);
    }
    const appear =
      first.frame > 0
        ? `<g opacity="0">${toggleAnim(
            "opacity",
            "0",
            [{ frame: first.frame, value: "1" }],
            total,
            duration,
          )}${inner}</g>`
        : inner;
    body.push(
      `<g transform="translate(${x0},${y0})">${translateAnim(
        points,
        total,
        duration,
        gridTop,
      )}${appear}</g>`,
    );
  });

  // 消化鼓包：只保留当前最新的一颗，沿蛇身向后移动。
  if (sim.digestTrack.length && sim.digestWindows.length) {
    const first = sim.digestTrack[0];
    const dx = fmt(cellCenterX(first.x), 1);
    const dy = fmt(cellCenterY(first.y, gridTop), 1);
    const opStops = sim.digestWindows.flatMap((w) => [
      { frame: w.start, value: "1" },
      { frame: Math.min(total - 0.01, w.end + 0.5), value: "0" },
    ]);
    body.push(
      `<g transform="translate(${dx},${dy})" opacity="0">${translateAnim(
        sim.digestTrack,
        total,
        duration,
        gridTop,
      )}${stateAnim("opacity", "0", opStops, total, duration)}${spriteUse(
        "sn-digest",
        14,
      )}</g>`,
    );
  }

  // 吃食飘字，抽样控制数量。
  const step = Math.max(1, Math.ceil(sim.scoreEvents.length / 20));
  sim.scoreEvents
    .filter((_, i) => i % step === 0)
    .slice(0, 20)
    .forEach((e) => {
      const start = Math.max(1, e.frame);
      const end = Math.min(total - 0.01, start + 8);
      body.push(
        `<text class="snPop" x="${fmt(cellCenterX(e.x), 1)}" y="${fmt(
          cellCenterY(e.y, gridTop) - 8,
          1,
        )}" text-anchor="middle" opacity="0">${e.label}${blinkVisible(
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
    name: "snake",
    height,
    gridTop,
    css,
    defs,
    body,
    cellDecorator: (p) =>
      p.level > 0
        ? `<animate attributeName="opacity" values="1;.86;1" dur="2.8s" begin="${fmt(
            ((p.x * 5 + p.y * 3) % 14) * 0.11,
            2,
          )}s" repeatCount="indefinite"/>`
        : "",
  });
};

export const arcadeSnakeRenderer: Renderer = {
  name: "snake",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return snakeSvg(context, options, board);
  },
};
