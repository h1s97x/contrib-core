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
  stateAnim,
  timelineSeconds,
  toggleAnim,
  translateAnim,
} from "../smil";
import { simulateTetris, TETROMINO_COLORS, type Tetromino } from "./core";

const tileSymbol = (kind: Tetromino) => {
  const color = TETROMINO_COLORS[kind];
  return `<symbol id="tt-${kind}" viewBox="0 0 20 20"><rect x=".6" y=".6" width="18.8" height="18.8" rx="4" fill="${color}" stroke="#0f172a" stroke-opacity=".4" stroke-width="1.2"/><rect x="2.8" y="2.6" width="10" height="3" rx="1.5" fill="#fff" opacity=".42"/><rect x="2.8" y="14.4" width="14.4" height="3" rx="1.5" fill="#000" opacity=".14"/><rect x="13.6" y="6.6" width="3" height="6.8" rx="1.5" fill="#fff" opacity=".14"/></symbol>`;
};

const tetrisSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulateTetris(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 700);
  const gridTop = GRID_TOP;
  const width = board.w * PITCH;
  const height = gridTop + board.h * PITCH - GAP + 4;
  const css = [
    `.ttWall{fill:var(--wall)}`,
    `.ttFlash{fill:#fde68a}`,
    `.ttPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:700;fill:#7c3aed;stroke:var(--bg);stroke-width:.4;paint-order:stroke}`,
  ];
  const defs = [
    ...(["I", "O", "T", "S", "Z", "J", "L"] as Tetromino[]).map(tileSymbol),
    `<clipPath id="ttClip"><rect x="0" y="${
      gridTop - 2
    }" width="${width}" height="${board.h * PITCH + 4}"/></clipPath>`,
  ].join("");
  const body: string[] = [];

  // 底部挡线（同时作为 ttFrame 标记）。
  body.push(
    `<rect class="ttFrame ttWall" x="0" y="${
      gridTop + board.h * PITCH - GAP
    }" width="${width}" height="${GAP}"/>`,
  );

  // 被消除的贡献格：到帧后用背景色盖住。
  sim.clearEvents.forEach((event) => {
    event.cells.forEach((c) => {
      if (c.kind === "contribution")
        body.push(coverCell(c.x, c.y, event.frame, total, duration, gridTop));
    });
  });

  // 落下的俄罗斯方块：4 格各自带逐帧位移轨道，进入网格前被裁掉。
  const pieceCells: string[] = [];
  sim.pieces.forEach((piece) => {
    piece.tracks.forEach((track, ci) => {
      if (!track.length || piece.lost[ci]) return;
      if (!track.some((p) => p.y >= 0)) return;
      const first = track[0];
      const x0 = fmt(cellCenterX(first.x), 1);
      const y0 = fmt(cellCenterY(first.y, gridTop), 1);
      const clearedFrame = piece.clearedFrames[ci];
      let hide = "";
      if (clearedFrame !== null) {
        hide = toggleAnim(
          "opacity",
          "1",
          [{ frame: clearedFrame, value: "0" }],
          total,
          duration,
        );
      } else {
        const steps = 6;
        const stops = Array.from({ length: steps }, (_, k) => ({
          frame: sim.fadeStart + ((k + 1) * sim.fadeFrames) / steps,
          value: fmt(Math.max(0, 1 - (k + 1) / steps), 2),
        }));
        hide = stateAnim("opacity", "1", stops, total, duration);
      }
      pieceCells.push(
        `<g transform="translate(${x0},${y0})">${translateAnim(
          track,
          total,
          duration,
          gridTop,
        )}<g opacity="1">${hide}<use href="#tt-${
          piece.kind
        }" x="-10" y="-10" width="20" height="20"/></g></g>`,
      );
    });
  });
  if (pieceCells.length)
    body.push(`<g clip-path="url(#ttClip)">${pieceCells.join("")}</g>`);

  // 消除闪光条：每条消除区间在消除帧亮起，2 帧后熄灭。
  let flashCount = 0;
  for (const event of sim.clearEvents) {
    for (const run of event.runs) {
      if (flashCount >= 44) break;
      flashCount++;
      const start = event.frame;
      const end = Math.min(total - 0.01, start + 2);
      const x = run.from * PITCH;
      const y = gridTop + run.y * PITCH;
      const w = (run.to - run.from + 1) * PITCH - GAP;
      body.push(
        `<g opacity="0">${stateAnim(
          "opacity",
          "0",
          [
            { frame: Math.max(1, start), value: ".9" },
            { frame: end, value: "0" },
          ],
          total,
          duration,
        )}<rect class="ttFlash" x="${x}" y="${y}" width="${w}" height="${CELL}" rx="5"/></g>`,
      );
    }
  }

  // 消除得分飘字：抽样控制数量。
  const step = Math.max(1, Math.ceil(sim.scoreEvents.length / 16));
  sim.scoreEvents
    .filter((_, i) => i % step === 0)
    .slice(0, 16)
    .forEach((e) => {
      const start = Math.max(1, e.frame);
      const end = Math.min(total - 0.01, start + 9);
      body.push(
        `<text class="ttPop" x="${fmt(cellCenterX(e.x), 1)}" y="${fmt(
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

  return buildSmilSvg({
    context,
    options,
    name: "tetris",
    height,
    gridTop,
    css,
    defs,
    body,
  });
};

export const tetrisRenderer: Renderer = {
  name: "tetris",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return tetrisSvg(context, options, board);
  },
};
