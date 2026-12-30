import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf, themesOf } from "../shared";
import {
  CELL,
  GRID_TOP,
  PITCH,
  buildSmilSvg,
  cellCenterX,
  cellCenterY,
  fmt,
  pixelTranslateAnim,
  stateAnim,
  timelineSeconds,
} from "../smil";
import {
  MS_MS_PER_FRAME,
  simulateMinesweeper,
  type MinesweeperExplosion,
  type MinesweeperSim,
} from "./core";

/** 经典扫雷数字配色：浅色主题用深色系，深色主题换成同色相亮色保证可读。 */
const NUM_LIGHT = [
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
const NUM_DARK = [
  "",
  "#6ea8ff",
  "#3fb950",
  "#ff7b72",
  "#c297ff",
  "#ff9da4",
  "#39c5cf",
  "#f0f6fc",
  "#adbac7",
];

const LIGHT_VARS =
  "--msClosed:#ebedf0;--msOpen:#d7dde5;--msRed:#f28b82;--msLine:#000000;--msStem:#111111;--msFlag:#d94841;--msMine:#202124;--msCursorFill:#f7f7f7;--msCursorStroke:#111111";
const DARK_VARS =
  "--msClosed:#161b22;--msOpen:#2b3642;--msRed:#f28b82;--msLine:#ffffff;--msStem:#c9d1d9;--msFlag:#f0645c;--msMine:#e6edf3;--msCursorFill:#f7f7f7;--msCursorStroke:#111111";

const keyOf = (x: number, y: number) => `${x}:${y}`;

const numRule = (palette: string[]) =>
  palette
    .map((color, n) => (n === 0 ? "" : `.msN${n}{fill:${color}}`))
    .join("");

const pxOf = (x: number) => x * PITCH;
const pyOf = (y: number, gridTop: number) => gridTop + y * PITCH;

const tileMarkup = (
  x: number,
  y: number,
  gridTop: number,
  cls: string,
  opacity?: string,
  anim = "",
) =>
  `<rect class="${cls}" x="${pxOf(x)}" y="${pyOf(
    y,
    gridTop,
  )}" width="${CELL}" height="${CELL}" rx="3"${
    opacity === undefined ? "" : ` opacity="${opacity}"`
  }>${anim}</rect>`;

const visibleFrom = (
  frame: number,
  total: number,
  duration: number,
  attr = "opacity",
) => {
  if (frame <= 0) return { initial: "1", anim: "" };
  return {
    initial: "0",
    anim: stateAnim(attr, "0", [{ frame, value: "1" }], total, duration),
  };
};

/** 离散 translate 轨道：用于踩雷时地雷图标的 4 帧抖动。 */
const stepTranslate = (
  stops: { frame: number; x: number; y: number }[],
  total: number,
  duration: number,
) => {
  const values = ["0 0"];
  const times = [0];
  for (const s of [...stops].sort((a, b) => a.frame - b.frame)) {
    const frame = Math.max(0, Math.min(total, s.frame));
    const value = `${fmt(s.x, 2)} ${fmt(s.y, 2)}`;
    if (frame <= 0) {
      values[0] = value;
      continue;
    }
    if (s.frame >= total) continue;
    if (values[values.length - 1] === value) continue;
    values.push(value);
    times.push(Math.max(0, Math.min(1, frame / Math.max(1, total))));
  }
  if (values.length < 2) return "";
  return `<animateTransform attributeName="transform" type="translate" calcMode="discrete" values="${values.join(
    ";",
  )}" keyTimes="${times
    .map((t) => fmt(t, 5))
    .join(";")}" dur="${fmt(duration, 2)}s" repeatCount="indefinite"/>`;
};

const mineIcon = () =>
  [
    `<circle class="msMineDot" cx="10" cy="10" r="3.5"/>`,
    `<line class="msMineLine" x1="10" y1="3.3" x2="10" y2="16.7"/>`,
    `<line class="msMineLine" x1="3.3" y1="10" x2="16.7" y2="10"/>`,
    `<line class="msMineLine" x1="5.2" y1="5.2" x2="14.8" y2="14.8"/>`,
    `<line class="msMineLine" x1="5.2" y1="14.8" x2="14.8" y2="5.2"/>`,
  ].join("");

const minesweeperSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim: MinesweeperSim = simulateMinesweeper(board);
  const total = sim.totalFrames;
  const holdStart = sim.holdStart;
  const duration = timelineSeconds(options, total, MS_MS_PER_FRAME);
  const gridTop = GRID_TOP;
  const height = gridTop + board.h * PITCH;
  const { isDarkOnly } = themesOf(options);

  const css = [
    ".g{opacity:0}",
    isDarkOnly
      ? `:root{${DARK_VARS}}`
      : `:root{${LIGHT_VARS}}\n@media (prefers-color-scheme:dark){:root{${DARK_VARS}}}`,
    ".msTile,.msOpen,.msBoom{stroke:var(--msLine);stroke-opacity:.18}",
    ".msTile{fill:var(--msClosed)}",
    ".msOpen{fill:var(--msOpen)}",
    ".msBoom{fill:var(--msRed)}",
    ".msNum{font-family:Verdana,Geneva,sans-serif;font-size:12px;font-weight:700}",
    ...numRule(isDarkOnly ? NUM_DARK : NUM_LIGHT)
      .split(/(?=\.msN)/)
      .filter(Boolean),
    ...(isDarkOnly
      ? []
      : [
          `@media (prefers-color-scheme:dark){${numRule(NUM_DARK)
            .split(/(?=\.msN)/)
            .filter(Boolean)
            .join("")}}`,
        ]),
    ".msFlagLine{stroke:var(--msStem);fill:none}",
    ".msFlagPoly{fill:var(--msFlag)}",
    ".msMineDot{fill:var(--msMine)}",
    ".msMineLine{stroke:var(--msMine);fill:none}",
    ".msCursor{fill:var(--msCursorFill);stroke:var(--msCursorStroke);stroke-width:.8}",
  ];

  const tiles: string[] = [];
  const opens: string[] = [];
  const booms: string[] = [];
  const numbers: string[] = [];
  const flags: string[] = [];
  const mines: string[] = [];

  for (const p of board.points)
    tiles.push(tileMarkup(p.x, p.y, gridTop, "msTile"));

  for (const r of sim.reveals) {
    const shown = visibleFrom(r.frame, total, duration);
    opens.push(
      tileMarkup(r.x, r.y, gridTop, "msOpen", shown.initial, shown.anim),
    );
    if (r.number > 0) {
      const anim = stateAnim(
        "opacity",
        "0",
        [
          { frame: Math.max(1, r.frame), value: "1" },
          { frame: holdStart, value: "0" },
        ],
        total,
        duration,
      );
      numbers.push(
        `<text class="msNum msN${r.number}" x="${fmt(
          cellCenterX(r.x),
          1,
        )}" y="${fmt(cellCenterY(r.y, gridTop) + 3.8, 1)}" text-anchor="middle" opacity="0">${r.number}${anim}</text>`,
      );
    }
  }

  const explosionByKey = new Map<string, MinesweeperExplosion>();
  for (const e of sim.explosions) explosionByKey.set(keyOf(e.x, e.y), e);
  const holdKeys = new Set(sim.holdReveals.map((h) => keyOf(h.x, h.y)));

  for (const e of sim.explosions) {
    const shown = visibleFrom(e.frame, total, duration);
    booms.push(
      tileMarkup(e.x, e.y, gridTop, "msBoom", shown.initial, shown.anim),
    );
  }
  for (const h of sim.holdReveals) {
    const shown = visibleFrom(holdStart, total, duration);
    booms.push(
      tileMarkup(h.x, h.y, gridTop, "msBoom", shown.initial, shown.anim),
    );
  }

  for (const flag of sim.flags) {
    const shown = visibleFrom(flag.frame, total, duration);
    flags.push(
      `<g transform="translate(${pxOf(flag.x)},${pyOf(
        flag.y,
        gridTop,
      )})" opacity="${shown.initial}">${shown.anim}<line class="msFlagLine" x1="6.8" y1="4.6" x2="6.8" y2="15.8" stroke-width="1.4"/><polygon class="msFlagPoly" points="7.2,5.4 14.4,8.4 7.2,11.2"/></g>`,
    );
  }

  for (const mine of sim.mines) {
    const key = keyOf(mine.x, mine.y);
    const explosion = explosionByKey.get(key);
    const hold = holdKeys.has(key);
    if (!explosion && !hold) continue;
    let initial = "0";
    let opacityAnim = "";
    let shakeAnim = "";
    if (explosion) {
      initial = explosion.frame <= 0 ? "1" : "0";
      opacityAnim = stateAnim(
        "opacity",
        initial,
        [
          { frame: Math.max(1, explosion.frame), value: "1" },
          { frame: explosion.frame + 4, value: "0" },
        ],
        total,
        duration,
      );
      shakeAnim = stepTranslate(
        [
          { frame: explosion.frame + 1, x: 1.3, y: -1.1 },
          { frame: explosion.frame + 2, x: -1.2, y: 1.1 },
          { frame: explosion.frame + 3, x: 0.9, y: 0.6 },
          { frame: explosion.frame + 4, x: 0, y: 0 },
        ],
        total,
        duration,
      );
    } else {
      const shown = visibleFrom(holdStart, total, duration);
      initial = shown.initial;
      opacityAnim = shown.anim;
    }
    mines.push(
      `<g transform="translate(${pxOf(mine.x)},${pyOf(
        mine.y,
        gridTop,
      )})"><g opacity="${initial}">${opacityAnim}${shakeAnim}${mineIcon()}</g></g>`,
    );
  }

  const cursorPoints = sim.cursor.map((c) => ({
    frame: c.frame,
    x: c.x * PITCH + 3,
    y: gridTop + c.y * PITCH + 3,
  }));
  const lastCursor = cursorPoints[cursorPoints.length - 1]!;
  cursorPoints.push({ frame: total, x: lastCursor.x, y: lastCursor.y });
  const cursorTrack = pixelTranslateAnim(cursorPoints, total, duration);
  const cursor0 = cursorPoints[0]!;
  const cursor = `<g class="msCursorT" transform="translate(${fmt(
    cursor0.x,
    1,
  )},${fmt(
    cursor0.y,
    1,
  )})">${cursorTrack}<path class="msCursor" d="M0 0 L0 11.5 L3 8.8 L5.1 13.4 L7.1 12.5 L5 8.1 L9 7.9 Z"/></g>`;

  const body = [
    `<g class="msFrame"><g class="msTiles">${tiles.join(
      "",
    )}</g><g class="msOpens">${opens.join("")}</g><g class="msBooms">${booms.join(
      "",
    )}</g><g class="msNumbers">${numbers.join(
      "",
    )}</g><g class="msFlags">${flags.join("")}</g><g class="msMines">${mines.join(
      "",
    )}</g>${cursor}</g>`,
  ];

  return buildSmilSvg({
    context,
    options,
    name: "minesweeper",
    height,
    gridTop,
    css,
    backdrop: "",
    body,
  });
};

export const minesweeperRenderer: Renderer = {
  name: "minesweeper",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return minesweeperSvg(context, options, board);
  },
};
