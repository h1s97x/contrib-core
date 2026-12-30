import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf } from "../shared";
import {
  GRID_TOP,
  PITCH,
  blinkVisible,
  buildSmilSvg,
  cellCenterX,
  cellCenterY,
  fmt,
  timelineSeconds,
  toggleAnim,
  translateAnim,
} from "../smil";
import { simulateMinesweeper } from "./core";

const NUM_COLORS = [
  "",
  "#1f4acc",
  "#1b7f37",
  "#b01e1e",
  "#5b2ca3",
  "#7d1a1a",
  "#00838f",
  "#111111",
  "#495057",
];

const FLAG_SYMBOL = `<symbol id="ms-flag" viewBox="0 0 20 20"><rect x="6" y="3" width="2" height="13" fill="#111827"/><rect x="4.5" y="15" width="6" height="2" rx=".6" fill="#111827"/><path d="M8 3.5L15 5.8L8 8.2Z" fill="#e11d48" stroke="#7f1d1d" stroke-width=".6"/></symbol>`;

const MINE_SYMBOL = `<symbol id="ms-mine" viewBox="0 0 20 20"><g fill="#111827"><rect x="9" y="3" width="2" height="14"/><rect x="3" y="9" width="14" height="2"/><rect x="9" y="3" width="2" height="14" transform="rotate(45 10 10)"/><rect x="9" y="3" width="2" height="14" transform="rotate(-45 10 10)"/><circle cx="10" cy="10" r="4.4"/></g><rect x="8" y="7.2" width="2" height="2" fill="#f1f5f9"/></symbol>`;

const POINTER_SYMBOL = `<symbol id="ms-pointer" viewBox="0 0 20 20"><path d="M4 2L4 16.5L8 13L10.7 18.6L13.2 17.4L10.6 12L15.6 12Z" fill="#fff" stroke="#0f172a" stroke-width="1.1" stroke-linejoin="round"/></symbol>`;

const tileBase = (x: number, y: number) => {
  const px = x * PITCH;
  const py = GRID_TOP + y * PITCH;
  return `<rect class="msTile" x="${px}" y="${py}" width="20" height="20" rx="3"/><rect class="msHi" x="${
    px + 2.5
  }" y="${py + 1.6}" width="15" height="1.6" rx=".8"/><rect class="msLo" x="${
    px + 2.5
  }" y="${py + 16.8}" width="15" height="1.6" rx=".8"/>`;
};

const minesweeperSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulateMinesweeper(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 1500);
  const gridTop = GRID_TOP;
  const height = gridTop + board.h * PITCH;
  const css = [
    // 贡献格在 DOM 中保留（计数用），但扫雷棋盘用经典灰格覆盖。
    ".g{opacity:0}",
    // 配色对齐经典扫雷：未翻开浅灰、翻开略深、地雷红。
    ".msTile{fill:#ebedf0;stroke:#000;stroke-opacity:.18}",
    ".msHi{fill:#fff;opacity:.7}",
    ".msLo{fill:#94a3b8;opacity:.35}",
    ".msRevealed{fill:#d7dde5;stroke:#000;stroke-opacity:.18}",
    ".msMineBg{fill:#f28b82;stroke:#d94841;stroke-opacity:.5}",
    ".msNum{font-family:Verdana,Geneva,sans-serif;font-size:12px;font-weight:700}",
    ".msRipple{fill:none;stroke:#f59e0b;stroke-width:1.6}",
    ".msPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:700;fill:#d97706;stroke:var(--bg);stroke-width:.4;paint-order:stroke}",
  ];
  const defs = [FLAG_SYMBOL, MINE_SYMBOL, POINTER_SYMBOL].join("");
  const boardBody: string[] = [];

  // 未翻开的经典灰格（含上下倒角高光/阴影）。
  for (const p of board.points) boardBody.push(tileBase(p.x, p.y));

  // 翻开的格子：同一帧的合并成一组，一次切换显隐。
  const revealGroups = new Map<
    number,
    { x: number; y: number; frame: number; number: number }[]
  >();
  for (const r of sim.reveals) {
    const group = revealGroups.get(r.frame) ?? [];
    group.push(r);
    revealGroups.set(r.frame, group);
  }
  for (const frame of Array.from(revealGroups.keys()).sort((a, b) => a - b)) {
    const cells = revealGroups.get(frame)!;
    const parts = cells.map((r) => {
      const num =
        r.number > 0
          ? `<text class="msNum" x="${fmt(
              cellCenterX(r.x),
              1,
            )}" y="${fmt(cellCenterY(r.y, gridTop) + 4.3, 1)}" text-anchor="middle" fill="${
              NUM_COLORS[Math.min(8, Math.max(1, r.number))]
            }">${r.number}</text>`
          : "";
      return `<rect class="msRevealed" x="${r.x * PITCH}" y="${
        gridTop + r.y * PITCH
      }" width="20" height="20" rx="3"/>${num}`;
    });
    if (frame <= 0) {
      boardBody.push(`<g>${parts.join("")}</g>`);
    } else {
      boardBody.push(
        `<g opacity="0">${toggleAnim(
          "opacity",
          "0",
          [{ frame, value: "1" }],
          total,
          duration,
        )}${parts.join("")}</g>`,
      );
    }
  }

  // 插旗：红旗插在未翻开的灰格上。
  sim.flags.forEach((flag) => {
    boardBody.push(
      `<g transform="translate(${fmt(
        cellCenterX(flag.x),
        1,
      )},${fmt(cellCenterY(flag.y, gridTop), 1)})" opacity="0">${toggleAnim(
        "opacity",
        "0",
        [{ frame: flag.frame, value: "1" }],
        total,
        duration,
      )}<use href="#ms-flag" width="20" height="20" x="-10" y="-10"/></g>`,
    );
  });

  // 收尾阶段亮出全部地雷：红格 + 黑色地雷图标。
  const mineShow = Math.max(1, total - 10);
  sim.flags.forEach((flag) => {
    boardBody.push(
      `<g transform="translate(${fmt(
        cellCenterX(flag.x),
        1,
      )},${fmt(cellCenterY(flag.y, gridTop), 1)})" opacity="0">${toggleAnim(
        "opacity",
        "0",
        [{ frame: mineShow, value: "1" }],
        total,
        duration,
      )}<rect class="msMineBg" x="-10" y="-10" width="20" height="20" rx="3"/><use href="#ms-mine" width="20" height="20" x="-10" y="-10"/></g>`,
    );
  });

  // 得分飘字：抽样控制数量。
  const popStep = Math.max(1, Math.ceil(sim.scoreEvents.length / 12));
  sim.scoreEvents
    .filter((_, i) => i % popStep === 0)
    .slice(0, 12)
    .forEach((e) => {
      const start = e.frame;
      const end = Math.min(total - 0.01, Math.max(1, start) + 6);
      boardBody.push(
        `<text class="msPop" x="${fmt(cellCenterX(e.x), 1)}" y="${fmt(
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

  // 点击涟漪：每次翻格/插旗在格心扩散一圈。
  const rippleStep = Math.max(1, Math.ceil(sim.actions.length / 28));
  const ripples: string[] = [];
  sim.actions
    .filter((_, i) => i % rippleStep === 0)
    .slice(0, 28)
    .forEach((action) => {
      const start = Math.max(1, action.frame);
      const end = Math.min(total - 0.01, start + 2);
      ripples.push(
        `<g transform="translate(${fmt(
          cellCenterX(action.x),
          1,
        )},${fmt(cellCenterY(action.y, gridTop), 1)})" opacity="0">${blinkVisible(
          start,
          end,
          total,
          duration,
        )}<circle class="msRipple" r="3"><animate attributeName="r" values="2;11" dur=".45s" repeatCount="indefinite"/><animate attributeName="opacity" values=".9;0" dur=".45s" repeatCount="indefinite"/></circle></g>`,
      );
    });

  // 鼠标指针：按操作顺序在格子间移动。
  const cur0 = sim.cursor[0];
  const cursorTrack = translateAnim(sim.cursor, total, duration, gridTop);
  const cursor = `<g class="msCursorT" transform="translate(${fmt(
    cellCenterX(cur0.x),
    1,
  )},${fmt(cellCenterY(cur0.y, gridTop), 1)})">${cursorTrack}<use href="#ms-pointer" width="18" height="18" x="-3.6" y="-1.8"/></g>`;

  return buildSmilSvg({
    context,
    options,
    name: "minesweeper",
    height,
    gridTop,
    css,
    defs,
    body: [`<g class="msFrame">${boardBody.join("")}</g>`, ...ripples, cursor],
  });
};

export const minesweeperRenderer: Renderer = {
  name: "minesweeper",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return minesweeperSvg(context, options, board);
  },
};
