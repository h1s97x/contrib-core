import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf, themesOf, type Theme } from "../shared";
import {
  CELL,
  GRID_TOP,
  PITCH,
  buildSmilSvg,
  fmt,
  timelineSeconds,
} from "../smil";
import {
  TT_MS_PER_FRAME,
  simulateTetris,
  type TetrisCellState,
  type TetrisSim,
} from "./core";

type TetrisPalette = { pieces: string[]; flash: string[] };

/** 方块色避开贡献格色板里的绿/蓝，避免与底图混淆。 */
const LIGHT_PALETTE: TetrisPalette = {
  pieces: [
    "#8250df",
    "#e16f24",
    "#bf3989",
    "#d4a72c",
    "#cf222e",
    "#1b7c83",
    "#a475f9",
  ],
  flash: ["#ffd33d", "#fff8c5"],
};
const DARK_PALETTE: TetrisPalette = {
  pieces: [
    "#a371f7",
    "#f0883e",
    "#db61a2",
    "#e3b341",
    "#f85149",
    "#56d4dd",
    "#ff9bce",
  ],
  flash: ["#ffffff", "#f0f6fc"],
};

const mixColors = (from: string, to: string, t: number) => {
  const channel = (hex: string, i: number) =>
    parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return (
    "#" +
    [0, 1, 2]
      .map((i) =>
        Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * t)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
};

const colorOfState = (
  state: TetrisCellState,
  theme: Theme,
  palette: TetrisPalette,
) => {
  const empty = theme.dots[0] ?? theme.bg;
  switch (state.kind) {
    case "contribution": {
      const level = Math.max(1, Math.min(4, state.level));
      return theme.dots[level] ?? empty;
    }
    case "piece":
    case "falling":
      return palette.pieces[state.pieceColor % palette.pieces.length] ?? empty;
    case "clearing":
      return palette.flash[state.flash % palette.flash.length] ?? empty;
    case "fading": {
      const base =
        palette.pieces[state.pieceColor % palette.pieces.length] ?? empty;
      return mixColors(base, empty, state.fade);
    }
    default:
      return empty;
  }
};

const layerMarkup = (
  side: "light" | "dark",
  theme: Theme,
  palette: TetrisPalette,
  sim: TetrisSim,
  board: ReturnType<typeof boardOf>,
  total: number,
  duration: number,
  gridTop: number,
) => {
  const cells: string[] = [];
  for (let x = 0; x < board.w; x++)
    for (let y = 0; y < board.h; y++) {
      const events = sim.cellFrames[x]?.[y] ?? [];
      const stops: { frame: number; color: string }[] = [];
      for (const ev of events) {
        const color = colorOfState(ev.state, theme, palette);
        if (stops.length && stops[stops.length - 1]!.color === color) continue;
        stops.push({ frame: ev.frame, color });
      }
      const initial = stops[0]?.color ?? theme.dots[0] ?? theme.bg;
      let anim = "";
      if (stops.length > 1 && total > 1) {
        const values = [initial];
        const times = [0];
        let lastT = 0;
        for (const s of stops.slice(1)) {
          const t = Number(
            fmt(Math.max(0, Math.min(1, s.frame / (total - 1))), 6),
          );
          if (t <= lastT) continue;
          values.push(s.color);
          times.push(t);
          lastT = t;
        }
        if (values.length > 1) {
          if (lastT < 1) {
            values.push(values[values.length - 1]!);
            times.push(1);
          }
          anim = `<animate attributeName="fill" calcMode="discrete" values="${values.join(
            ";",
          )}" keyTimes="${times.join(
            ";",
          )}" dur="${fmt(duration, 2)}s" repeatCount="indefinite"/>`;
        }
      }
      cells.push(
        `<rect class="ttCell" x="${x * PITCH}" y="${
          gridTop + y * PITCH
        }" width="${CELL}" height="${CELL}" rx="3" fill="${initial}">${anim}</rect>`,
      );
    }
  return `<g class="ttCells ttCells-${side}">${cells.join("")}</g>`;
};

const tetrisSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulateTetris(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, TT_MS_PER_FRAME);
  const gridTop = GRID_TOP;
  const height = gridTop + board.h * PITCH;
  const { light, dark, isDarkOnly } = themesOf(options);
  const css = [
    ".g{opacity:0}",
    ".ttCells-light{display:block}.ttCells-dark{display:none}",
    isDarkOnly
      ? ".ttCells-light{display:none}.ttCells-dark{display:block}"
      : "@media (prefers-color-scheme:dark){.ttCells-light{display:none}.ttCells-dark{display:block}}",
  ];
  const body = [
    `<g class="ttFrame">${layerMarkup(
      "light",
      light,
      LIGHT_PALETTE,
      sim,
      board,
      total,
      duration,
      gridTop,
    )}${layerMarkup(
      "dark",
      dark,
      DARK_PALETTE,
      sim,
      board,
      total,
      duration,
      gridTop,
    )}</g>`,
  ];

  return buildSmilSvg({
    context,
    options,
    name: "tetris",
    height,
    gridTop,
    css,
    backdrop: "",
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
