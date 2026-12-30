import { basePalettes } from "../../palettes";
import type { DrawOptions } from "../../render";
import { minifyCss } from "../../render/css-utils";
import { h } from "../../render/xml-utils";
import type { Cell } from "../../sources";
import { getColor } from "../../types";
import type { Grid } from "../../types";
import type { RenderContext, RenderOptions } from "../types";

/**
 * 街机玩法共用的是底层画布约定（53×7 网格、调色板、明暗主题、XML/CSS 压缩），
 * 不共用玩法模板：每个游戏都有自己的 core 模拟与 renderer 图层、精灵和 HUD。
 */
export type BoardPoint = { x: number; y: number; level: number };

export type Board = {
  w: number;
  h: number;
  levels: number[][];
  points: BoardPoint[];
};

export type Theme = { bg: string; border: string; dots: string[] };

export type KeyStop = { frame: number; style: string };

type Palette = (typeof basePalettes)[keyof typeof basePalettes];

export const clampLevel = (n: number) =>
  Math.max(0, Math.min(4, Math.round(n)));

export const boardOf = (grid: Grid, cells: Cell[]): Board => {
  const w = grid.width;
  const h = grid.height;
  const levels = Array.from({ length: w }, () => Array<number>(h).fill(0));
  const fromCells = new Map<string, number>();
  for (const c of cells) {
    if (c.x >= 0 && c.x < w && c.y >= 0 && c.y < h)
      fromCells.set(`${c.x}:${c.y}`, clampLevel(c.level));
  }
  const points: BoardPoint[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const level =
        fromCells.get(`${x}:${y}`) ?? clampLevel(Number(getColor(grid, x, y)));
      levels[x][y] = level;
      points.push({ x, y, level });
    }
  }
  return { w, h, levels, points };
};

const dotsOf = (colorEmpty: string, colorDots: DrawOptions["colorDots"]) => {
  const byIndex = new Map(
    Object.entries(colorDots).map(([k, v]) => [Number(k), String(v)]),
  );
  return Array.from({ length: 5 }, (_, i) =>
    i === 0 ? colorEmpty : (byIndex.get(i) ?? byIndex.get(0) ?? colorEmpty),
  );
};

const themeFromDrawOptions = (o: DrawOptions): Theme => ({
  bg: o.colorBackground ?? "#ffffff",
  border: o.colorDotBorder,
  dots: dotsOf(o.colorEmpty, o.colorDots),
});

const themeFromPalette = (p: Palette): Theme => ({
  bg: p.colorBackground,
  border: p.colorDotBorder,
  dots: [...p.colorDots],
});

const darkPalette = (name: string): Palette => {
  const stem = name.replace(/-(light|dark)$/, "");
  return (
    (basePalettes as Record<string, Palette>)[`${stem}-dark`] ??
    basePalettes["github-dark"]
  );
};

export const themesOf = (
  options: RenderOptions,
): { light: Theme; dark: Theme; isDarkOnly: boolean } => {
  const { drawOptions, paletteName } = options;
  const fallbackDark = darkPalette(paletteName);
  const light = themeFromDrawOptions(drawOptions);
  const dark: Theme = drawOptions.dark
    ? {
        bg: fallbackDark.colorBackground,
        border: drawOptions.dark.colorDotBorder ?? fallbackDark.colorDotBorder,
        dots: dotsOf(drawOptions.dark.colorEmpty, drawOptions.dark.colorDots),
      }
    : themeFromPalette(fallbackDark);
  return { light, dark, isDarkOnly: /-dark$/.test(paletteName) };
};

const vars = (t: Theme) =>
  `--bg:${t.bg};--bd:${t.border};${t.dots
    .map((c, i) => `--g${i}:${c};`)
    .join("")}`;

export const pct = (value: number) =>
  `${Number((Math.max(0, Math.min(1, value)) * 100).toFixed(3))}%`;

/** 生成「保持某状态直到下一帧」的循环关键帧，避免每个格子手工拼轨道。 */
export const keyframes = (
  name: string,
  total: number,
  initial: string,
  stops: KeyStop[],
) => {
  const list: { t: number; style: string }[] = [{ t: 0, style: initial }];
  let current = initial;
  const sorted = [...stops].sort((a, b) => a.frame - b.frame);
  for (const stop of sorted) {
    const t = Math.max(0, Math.min(1, stop.frame / total));
    if (t <= 0) {
      list[0].style = stop.style;
      current = stop.style;
      continue;
    }
    if (t >= 1) {
      list.push({ t: 0.9999, style: current }, { t: 1, style: stop.style });
      current = stop.style;
      continue;
    }
    list.push(
      { t: Math.max(0, t - 0.0001), style: current },
      { t, style: stop.style },
    );
    current = stop.style;
  }
  if (current !== list[list.length - 1].style || list[list.length - 1].t < 1)
    list.push({ t: 1, style: current });
  const dedup: { t: number; style: string }[] = [];
  for (const item of list) {
    const prev = dedup[dedup.length - 1];
    if (prev && Math.abs(prev.t - item.t) < 0.00001) prev.style = item.style;
    else dedup.push(item);
  }
  return `@keyframes ${name}{${dedup
    .map((it) => `${pct(it.t)}{${it.style}}`)
    .join("")}}`;
};

export const animationRule = (name: string, durationMs: number) =>
  `.${name}{animation:${name} ${durationMs}ms linear infinite}`;

/** 连续运动轨道：每个点都是真实位置，不再额外插「保持上一帧」的关键帧。 */
export const motionKeyframes = (
  name: string,
  total: number,
  initial: string,
  stops: KeyStop[],
) => {
  const byFrame = new Map<number, string>();
  byFrame.set(0, initial);
  for (const s of stops) {
    const f = Math.max(0, Math.min(total, s.frame));
    byFrame.set(f, s.style);
  }
  const list = Array.from(byFrame.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([frame, style]) => ({ t: frame / total, style }));
  if (list[list.length - 1].t < 1)
    list.push({ t: 1, style: list[list.length - 1].style });
  return `@keyframes ${name}{${list
    .map((it) => `${pct(it.t)}{${it.style}}`)
    .join("")}}`;
};

export const durationMs = (options: RenderOptions, totalFrames: number) =>
  Math.max(
    1,
    Math.round(
      totalFrames * Math.max(50, options.animationOptions.stepDurationMs),
    ),
  );

/** 玩法公用底层：把模拟产物包进 53×7 画布，附带完整首帧、明暗与减动画支持。 */
export const buildArcadeSvg = (args: {
  context: RenderContext;
  options: RenderOptions;
  name: string;
  /** 玩法自己的 CSS；共享变量/基础格子/媒体查询由这里统一加 */
  css: string[];
  /** 完整 53×7 贡献格（首帧成品），各玩法可追加自己的 class */
  body: string[];
  defs?: string;
  baseClass?: string;
}) => {
  const { context, options, name, css, body, defs, baseClass } = args;
  const { grid, cells } = context;
  const { drawOptions } = options;
  const { sizeCell, sizeDot } = drawOptions;
  const width = (grid.width + 2) * sizeCell;
  const height = (grid.height + 4) * sizeCell;
  const left = -sizeCell;
  const top = -2 * sizeCell;
  const board = boardOf(grid, cells);
  const { light, dark, isDarkOnly } = themesOf(options);
  const m = (sizeCell - sizeDot) / 2;
  const rx = drawOptions.sizeDotBorderRadius || Math.min(3, sizeDot * 0.2);
  const baseRects = board.points.map(({ x, y, level }) =>
    h("rect", {
      class: `g l${level}${baseClass ? ` ${baseClass}` : ""}`,
      x: (x * sizeCell + m).toFixed(1),
      y: (y * sizeCell + m).toFixed(1),
      width: sizeDot,
      height: sizeDot,
      rx,
    }),
  );
  const sharedCss = [
    `.bg{fill:var(--bg)}`,
    `.g{stroke:var(--bd);stroke-width:1;shape-rendering:geometricPrecision}`,
    ...[0, 1, 2, 3, 4].map((i) => `.l${i}{fill:var(--g${i})}`),
    ...css,
    "@media (prefers-reduced-motion:reduce){*{animation:none!important}}",
  ];
  const fullCss = [
    `:root{${vars(light)}}`,
    isDarkOnly
      ? ""
      : `@media (prefers-color-scheme:dark){:root{${vars(dark)}}}`,
    ...sharedCss,
  ]
    .filter(Boolean)
    .join("\n");
  return [
    h("svg", {
      viewBox: [left, top, width, height].join(" "),
      width,
      height,
      xmlns: "http://www.w3.org/2000/svg",
    }).replace("/>", ">"),
    `<desc>Generated with https://github.com/h1s97x/contrib-core (${name} arcade, rules and renderer independently implemented)</desc>`,
    defs ? `<defs>${defs}</defs>` : "",
    `<style>${minifyCss(fullCss)}</style>`,
    h("rect", { class: "bg", x: left, y: top, width, height }),
    ...baseRects,
    ...body,
    "</svg>",
  ]
    .filter(Boolean)
    .join("");
};

/** 吃掉/揭开/消除一格后，用空白色盖住贡献格的时间轨道。 */
export const coverRect = (
  id: string,
  x: number,
  y: number,
  level: number,
  frame: number,
  total: number,
  options: RenderOptions,
  cellClass = "cv",
) => {
  const { sizeCell, sizeDot } = options.drawOptions;
  const m = (sizeCell - sizeDot) / 2;
  const rx =
    options.drawOptions.sizeDotBorderRadius || Math.min(3, sizeDot * 0.2);
  void level;
  return {
    rect: h("rect", {
      class: `${cellClass} ${id}`,
      x: (x * sizeCell + m).toFixed(1),
      y: (y * sizeCell + m).toFixed(1),
      width: sizeDot,
      height: sizeDot,
      rx,
    }),
    css: [
      keyframes(id, total, "opacity:0", [{ frame, style: "opacity:1" }]),
      `.${id}{animation:${id} ${durationMs(options, total)}ms linear infinite}`,
    ],
  };
};

/** 多段状态轨道（如格子在不同帧切换不同颜色）的统一入口。 */
export const stateKeyframes = (
  id: string,
  total: number,
  initial: string,
  stops: KeyStop[],
  options: RenderOptions,
) => [
  keyframes(id, total, initial, stops),
  `.${id}{animation:${id} ${durationMs(options, total)}ms linear infinite}`,
];

export const textAttr = (x: number, y: number) =>
  `${x.toFixed(1)} ${y.toFixed(1)}`;

export const hexMix = (a: string, b: string, t: number) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const v = pa.map((n, i) =>
    Math.round(n + (pb[i] - n) * Math.max(0, Math.min(1, t))),
  );
  return `#${v.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
};
