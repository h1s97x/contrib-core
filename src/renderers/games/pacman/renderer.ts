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
  stateAnim,
  timelineSeconds,
  toggleAnim,
  translateAnim,
} from "../smil";
import { simulatePacman } from "./core";

/** 固定迷宫横墙：落在行间 2px 缝里，不遮挡贡献格。 */
const H_WALLS: [number, number][][] = [
  [
    [5, 9],
    [20, 23],
    [29, 32],
    [41, 45],
  ],
  [
    [0, 1],
    [6, 9],
    [13, 19],
    [25, 25],
    [27, 27],
    [34, 39],
    [43, 47],
    [51, 52],
  ],
  [
    [2, 3],
    [18, 18],
    [34, 34],
    [49, 50],
  ],
  [
    [5, 9],
    [19, 20],
    [25, 28],
    [32, 33],
  ],
  [
    [0, 4],
    [10, 15],
    [23, 26],
    [35, 40],
    [47, 52],
  ],
  [
    [8, 11],
    [20, 23],
    [30, 33],
    [42, 45],
  ],
];

/** 固定迷宫竖墙：落在列间 2px 缝里。 */
const V_WALLS: [number, number, number][] = [
  [3, 0, 1],
  [9, 2, 3],
  [15, 0, 1],
  [21, 4, 5],
  [26, 1, 2],
  [32, 3, 4],
  [38, 5, 6],
  [44, 1, 2],
  [50, 3, 4],
];

const ghostSymbol = (
  id: string,
  color: string,
  frame: number,
  scared = false,
) => {
  const stroke = scared ? "#1e3a8a" : "#111827";
  const skirt =
    frame === 0
      ? "M2 18V8.5C2 2.5 18 2.5 18 8.5V18L14.5 15.4L11 18L7.5 15.4L4 18Z"
      : "M2 18L4 15.6L7.5 18L11 15.6L14.5 18L18 15.6V8.5C18 2.5 2 2.5 2 8.5Z";
  const eyes = scared
    ? `<rect x="5.6" y="6.6" width="3" height="3" rx=".6" fill="#fff"/><rect x="11.4" y="6.6" width="3" height="3" rx=".6" fill="#fff"/><path d="M6.5 13H8L9 11.8L10 13H11.5L12.6 14.2L13.5 13H14" fill="none" stroke="#fff" stroke-width=".8" stroke-linecap="round"/>`
    : `<ellipse cx="7" cy="8" rx="2.4" ry="2.7" fill="#fff"/><ellipse cx="13" cy="8" rx="2.4" ry="2.7" fill="#fff"/><circle cx="7.8" cy="8.3" r="1.15" fill="#1e3a8a"/><circle cx="13.8" cy="8.3" r="1.15" fill="#1e3a8a"/>`;
  return `<symbol id="${id}" viewBox="0 0 20 20"><path d="${skirt}" fill="${color}" stroke="${stroke}" stroke-width="1" stroke-linejoin="round"/>${eyes}</symbol>`;
};

const PAC_SYMBOLS = [
  `<symbol id="pm-pac-0" viewBox="0 0 20 20"><path d="M10 10L19 6.2A9 9 0 1 1 19 13.8Z" fill="#ffd23f" stroke="#b45309" stroke-width="1" stroke-linejoin="round"/><circle cx="10.6" cy="5.4" r="1.05" fill="#7c2d12"/></symbol>`,
  `<symbol id="pm-pac-1" viewBox="0 0 20 20"><path d="M10 10L19 9A9 9 0 1 1 19 11Z" fill="#ffd23f" stroke="#b45309" stroke-width="1" stroke-linejoin="round"/><circle cx="10.6" cy="5.4" r="1.05" fill="#7c2d12"/></symbol>`,
];

const mazeRects = (w: number, h: number, gridTop: number) => {
  const scale = w / 53;
  const out: string[] = [
    `<rect class="pmWall" x="0" y="${gridTop - 4}" width="${fmt(w * PITCH, 0)}" height="${GAP}"/>`,
    `<rect class="pmWall" x="0" y="${gridTop + h * PITCH - GAP}" width="${fmt(w * PITCH, 0)}" height="${GAP}"/>`,
  ];
  for (let r = 0; r < h - 1; r++) {
    for (const [a, b] of H_WALLS[r % H_WALLS.length]) {
      const from = Math.max(0, Math.min(w - 1, Math.round(a * scale)));
      const to = Math.max(from, Math.min(w - 1, Math.round(b * scale)));
      out.push(
        `<rect class="pmWall" x="${from * PITCH}" y="${
          gridTop + r * PITCH + 20
        }" width="${(to - from + 1) * PITCH}" height="${GAP}"/>`,
      );
    }
  }
  for (const [c, r0, r1] of V_WALLS) {
    const col = Math.max(0, Math.min(w - 2, Math.round(c * scale)));
    const top = Math.max(0, Math.min(h - 1, r0));
    const bottom = Math.max(top, Math.min(h - 1, r1));
    out.push(
      `<rect class="pmWall" x="${col * PITCH + 20}" y="${
        gridTop + top * PITCH
      }" width="${GAP}" height="${(bottom - top + 1) * PITCH - GAP}"/>`,
    );
  }
  return out;
};

const pacmanSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulatePacman(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 1000);
  const gridTop = GRID_TOP;
  const height = gridTop + board.h * PITCH - GAP + 14;
  const css = [
    `.pmWall{fill:var(--wall)}`,
    `.pmPower{fill:none;stroke:#f59e0b;stroke-width:2}`,
    `.pmPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:700;fill:#fbbf24;stroke:#78350f;stroke-width:.4;paint-order:stroke}`,
  ];
  const defs = [
    ...PAC_SYMBOLS,
    ...sim.ghosts.flatMap((g, i) => [
      ghostSymbol(`pm-g${i}-0`, g.color, 0),
      ghostSymbol(`pm-g${i}-1`, g.color, 1),
      ghostSymbol(`pm-b${i}-0`, "#2b4cff", 0, true),
      ghostSymbol(`pm-b${i}-1`, "#2b4cff", 1, true),
    ]),
  ].join("");

  const body: string[] = [];
  body.push(...mazeRects(board.w, board.h, gridTop));

  // 吃掉的豆子格：到帧后用空白色盖住。
  sim.eaten.forEach((e) => {
    body.push(coverCell(e.x, e.y, e.frame, total, duration, gridTop));
  });

  // 能量豆：外圈脉冲，被吃掉时隐藏。
  for (const p of board.points) {
    if (p.level < 4) continue;
    const eaten = sim.eaten.find((e) => e.x === p.x && e.y === p.y && e.power);
    const cx = fmt(cellCenterX(p.x), 1);
    const cy = fmt(cellCenterY(p.y, gridTop), 1);
    const hide = eaten
      ? toggleAnim(
          "opacity",
          "1",
          [{ frame: eaten.frame, value: "0" }],
          total,
          duration,
        )
      : "";
    body.push(
      `<g opacity="1">${hide}<circle class="pmPower" cx="${cx}" cy="${cy}" r="8.4"><animate attributeName="opacity" values=".2;1;.2" dur=".9s" repeatCount="indefinite"/></circle></g>`,
    );
  }

  // 吃豆人：位移 + 转向 + 张嘴两帧。
  const pac0 = sim.pac[0];
  const pacX0 = fmt(cellCenterX(pac0.x), 1);
  const pacY0 = fmt(cellCenterY(pac0.y, gridTop), 1);
  const pacAngles = new Map<number, number>();
  for (const p of sim.pac) pacAngles.set(p.frame, p.angle);
  body.push(
    `<g transform="translate(${pacX0},${pacY0})">${translateAnim(
      sim.pac,
      total,
      duration,
      gridTop,
    )}<g transform="rotate(${fmt(pac0.angle, 1)})">${rotateAnim(
      pacAngles,
      sim.pac,
      total,
      duration,
    )}${spriteFrames(["pm-pac-0", "pm-pac-1"], 0.32)}</g></g>`,
  );

  // 四只幽灵：各自追踪轨道、两帧飘动、能量期变蓝、被吃暂隐。
  sim.ghosts.forEach((g, i) => {
    const first = g.points[0];
    const gx = fmt(cellCenterX(first.x), 1);
    const gy = fmt(cellCenterY(first.y, gridTop), 1);
    const deadStops = g.dead.flatMap((w) => [
      { frame: w.start, value: "0" },
      { frame: w.end, value: "1" },
    ]);
    const deadWrap = deadStops.length
      ? stateAnim("opacity", "1", deadStops, total, duration)
      : "";
    const blueStops = sim.powerWindows.flatMap((w) => [
      { frame: w.start, value: "1" },
      { frame: w.end, value: "0" },
    ]);
    const blueWrap = blueStops.length
      ? stateAnim("opacity", "0", blueStops, total, duration)
      : "";
    body.push(
      `<g transform="translate(${gx},${gy})">${translateAnim(
        g.points,
        total,
        duration,
        gridTop,
      )}<g opacity="1">${deadWrap}<g opacity="1">${spriteFrames(
        [`pm-g${i}-0`, `pm-g${i}-1`],
        0.42,
      )}</g><g opacity="0">${blueWrap}${spriteFrames(
        [`pm-b${i}-0`, `pm-b${i}-1`],
        0.26,
      )}</g></g></g>`,
    );
  });

  // 能量豆 / 吃幽灵的短时飘字。
  sim.scoreEvents
    .filter((e) => e.label !== "+10")
    .slice(0, 16)
    .forEach((e) => {
      const start = Math.max(1, e.frame);
      const end = Math.min(total - 0.01, start + 10);
      body.push(
        `<text class="pmPop" x="${fmt(cellCenterX(e.x), 1)}" y="${fmt(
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
    name: "pacman",
    height,
    gridTop,
    css,
    defs,
    body,
    cellDecorator: (p) =>
      p.level > 0
        ? `<animate attributeName="opacity" values="1;.86;1" dur="2.4s" begin="${fmt(
            ((p.x * 7 + p.y) % 12) * 0.13,
            2,
          )}s" repeatCount="indefinite"/>`
        : "",
  });
};

export const pacmanRenderer: Renderer = {
  name: "pacman",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return pacmanSvg(context, options, board);
  },
};
