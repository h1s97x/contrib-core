import { minifyCss } from "../../render/css-utils";
import type { Cell } from "../../sources";
import type { RenderContext, RenderOptions } from "../types";
import { boardOf, themesOf, type BoardPoint } from "./shared";

/**
 * SMIL 街机画布公共层：与参考项目同级的 53×7 画布（20px 格、2px 间距），
 * 顶部月份标签、SMIL 时间线、symbol/use 多帧精灵、明暗主题变量。
 * 所有图形与时间线均为本仓库独立实现，不引用任何外部素材。
 */
export const CELL = 20;
export const GAP = 2;
export const PITCH = CELL + GAP;
export const GRID_TOP = 24;

export const cellCenterX = (x: number) => x * PITCH + CELL / 2;
export const cellCenterY = (y: number, gridTop = GRID_TOP) =>
  gridTop + y * PITCH + CELL / 2;

export const fmt = (n: number, digits = 2) => {
  const v = Number(n.toFixed(digits));
  return Object.is(v, -0) ? "0" : String(v);
};

const sec = (n: number) => `${fmt(Math.max(0.001, n), 2)}s`;
const kt = (v: number) => fmt(Math.max(0, Math.min(1, v)), 4);

/** 进度百分比 → 关键帧时间点（0~1）。 */
export const frameKeyTime = (frame: number, total: number) =>
  Math.max(0, Math.min(1, frame / Math.max(1, total)));

/**
 * 根据帧数换算 SMIL 总时长（秒）。各玩法的 msPerFrame 按参考项目节奏标定
 * （一格动作/一帧事件的真实毫秒数）；stepDurationMs 以 100ms 为 1x，
 * 其它配置按比例整体加减速，便于调用方统一调速。
 */
export const timelineSeconds = (
  options: RenderOptions,
  totalFrames: number,
  msPerFrame: number,
) => {
  const scale = Math.max(50, options.animationOptions.stepDurationMs) / 100;
  const frameMs = Math.max(50, msPerFrame * scale);
  return Math.max(1, (frameMs * Math.max(1, totalFrames)) / 1000);
};

export type StateStop = { frame: number; value: string };

/**
 * 离散状态轨道（显隐/颜色切换）：values 与 keyTimes 一一对应，
 * calcMode="discrete" 下第 i 个值从 keyTimes[i] 保持到下一时间点。
 */
export const stateAnim = (
  attr: string,
  initial: string,
  stops: StateStop[],
  total: number,
  durationSec: number,
) => {
  const sorted = [...stops]
    .map((s) => ({
      frame: Math.max(0, Math.min(total, s.frame)),
      value: s.value,
    }))
    .sort((a, b) => a.frame - b.frame);
  const values: string[] = [initial];
  const times: number[] = [0];
  for (const s of sorted) {
    const t = frameKeyTime(s.frame, total);
    if (t <= 0) {
      values[0] = s.value;
      continue;
    }
    if (s.frame >= total) continue;
    const last = values[values.length - 1];
    if (values.length > 1 && last === s.value) continue;
    if (last === s.value && values.length === 1) continue;
    values.push(s.value);
    times.push(t);
  }
  if (values.length < 2) return "";
  return `<animate attributeName="${attr}" calcMode="discrete" values="${values.join(";")}" keyTimes="${times
    .map(kt)
    .join(";")}" dur="${sec(durationSec)}" repeatCount="indefinite"/>`;
};

/** 单次显隐/状态切换（帧 >= 1），初始状态在元素属性上给出。 */
export const toggleAnim = (
  attr: string,
  initial: string,
  stops: StateStop[],
  total: number,
  durationSec: number,
) => stateAnim(attr, initial, stops, total, durationSec);

/** 逐帧位移轨道：输入格子坐标点，输出 translate 的 animateTransform。 */
export const translateAnim = (
  points: { frame: number; x: number; y: number }[],
  total: number,
  durationSec: number,
  gridTop = GRID_TOP,
) => {
  if (!points.length) return "";
  const byFrame = new Map<number, { x: number; y: number }>();
  for (const p of points) {
    const f = Math.max(0, Math.min(total, p.frame));
    byFrame.set(f, p);
  }
  const frames = Array.from(byFrame.keys()).sort((a, b) => a - b);
  const first = byFrame.get(frames[0])!;
  if (!frames.includes(0)) byFrame.set(0, first);
  const last = byFrame.get(frames[frames.length - 1])!;
  if (!frames.includes(total)) byFrame.set(total, last);
  const ordered = Array.from(byFrame.entries()).sort((a, b) => a[0] - b[0]);
  const dedup: string[] = [];
  const times: number[] = [];
  for (const [frame, p] of ordered) {
    const t = frameKeyTime(frame, total);
    const value = `${fmt(cellCenterX(p.x), 1)},${fmt(
      cellCenterY(p.y, gridTop),
      1,
    )}`;
    if (times.length && Math.abs(times[times.length - 1] - t) < 1e-6) {
      dedup[dedup.length - 1] = value;
      continue;
    }
    dedup.push(value);
    times.push(t);
  }
  if (dedup.length < 2 || dedup.every((v) => v === dedup[0])) return "";
  return `<animateTransform attributeName="transform" type="translate" calcMode="linear" values="${dedup.join(
    ";",
  )}" keyTimes="${times
    .map(kt)
    .join(";")}" dur="${sec(durationSec)}" repeatCount="indefinite"/>`;
};

/** 逐帧位移轨道（像素坐标版）：输入像素点，输出 translate 的 animateTransform。 */
export const pixelTranslateAnim = (
  points: { frame: number; x: number; y: number }[],
  total: number,
  durationSec: number,
) => {
  if (!points.length) return "";
  const ordered = [...points]
    .map((p) => ({
      frame: Math.max(0, Math.min(total, p.frame)),
      x: p.x,
      y: p.y,
    }))
    .sort((a, b) => a.frame - b.frame);
  const values: string[] = [];
  const times: number[] = [];
  for (const p of ordered) {
    const t = frameKeyTime(p.frame, total);
    const value = `${fmt(p.x, 1)},${fmt(p.y, 1)}`;
    if (times.length && Math.abs(times[times.length - 1] - t) < 1e-6) {
      values[values.length - 1] = value;
      continue;
    }
    values.push(value);
    times.push(t);
  }
  if (values.length < 2 || values.every((v) => v === values[0])) return "";
  return `<animateTransform attributeName="transform" type="translate" calcMode="linear" values="${values.join(
    ";",
  )}" keyTimes="${times
    .map(kt)
    .join(";")}" dur="${sec(durationSec)}" repeatCount="indefinite"/>`;
};

/** 旋转轨道（角度制，输入帧 → 角度）。 */
export const rotateAnim = (
  angles: Map<number, number>,
  points: { frame: number }[],
  total: number,
  durationSec: number,
) => {
  const frames = points.map((p) => Math.max(0, Math.min(total, p.frame)));
  const set = new Set<number>([0, total, ...frames]);
  const ordered = Array.from(set).sort((a, b) => a - b);
  let lastAngle = 0;
  const values: string[] = [];
  const times: number[] = [];
  for (const frame of ordered) {
    let angle = lastAngle;
    for (const [f, a] of angles) if (f <= frame) angle = a;
    lastAngle = angle;
    const t = frameKeyTime(frame, total);
    if (times.length && Math.abs(times[times.length - 1] - t) < 1e-6) {
      values[values.length - 1] = fmt(angle, 1);
      continue;
    }
    values.push(fmt(angle, 1));
    times.push(t);
  }
  if (values.length < 2 || values.every((v) => v === values[0])) return "";
  return `<animateTransform attributeName="transform" type="rotate" calcMode="linear" values="${values.join(
    ";",
  )}" keyTimes="${times
    .map(kt)
    .join(";")}" dur="${sec(durationSec)}" repeatCount="indefinite"/>`;
};

/** N 帧循环精灵的逐帧显隐：每帧一个 use，按 cycleSec 循环切换。 */
export const frameCycleAnim = (
  frameCount: number,
  index: number,
  cycleSec: number,
  beginSec = 0,
) => {
  if (frameCount <= 1) return "";
  const values = Array.from({ length: frameCount }, (_, i) =>
    i === index ? "1" : "0",
  );
  const times = Array.from({ length: frameCount }, (_, i) =>
    kt(i / frameCount),
  );
  const begin = beginSec > 0 ? ` begin="${fmt(beginSec, 3)}s"` : "";
  return `<animate attributeName="opacity" calcMode="discrete" values="${values.join(
    ";",
  )}" keyTimes="${times.join(
    ";",
  )}" dur="${sec(cycleSec)}"${begin} repeatCount="indefinite"/>`;
};

/** 多帧精灵：symbol id 列表 → 20px 级 use 组合；beginSec 可把循环相位对齐到时间线。 */
export const spriteFrames = (
  ids: string[],
  cycleSec: number,
  size = CELL,
  beginSec = 0,
) =>
  ids
    .map(
      (id, i) =>
        `<use href="#${id}" width="${size}" height="${size}" x="${fmt(
          -size / 2,
          1,
        )}" y="${fmt(-size / 2, 1)}" opacity="${
          i === 0 ? 1 : 0
        }">${frameCycleAnim(ids.length, i, cycleSec, beginSec)}</use>`,
    )
    .join("");

/** 静态符号引用（居中到 20px 格子中心）。 */
export const spriteUse = (id: string, size = CELL, x = 0, y = 0) =>
  `<use href="#${id}" width="${size}" height="${size}" x="${fmt(
    x - size / 2,
    1,
  )}" y="${fmt(y - size / 2, 1)}"/>`;

/** 吃掉/消除一格：到 frame 后用背景色盖住贡献格。 */
export const coverCell = (
  x: number,
  y: number,
  frame: number,
  total: number,
  durationSec: number,
  gridTop = GRID_TOP,
) => {
  // 比贡献格四周各多盖 1px（正好填进 2px 缝），避免同形圆角叠加时
  // 边缘抗锯齿残留一圈底色的“描边”。
  const rx = 6;
  const px = x * PITCH - 1;
  const py = gridTop + y * PITCH - 1;
  if (frame <= 0)
    return `<rect class="cv" x="${px}" y="${py}" width="${CELL + 2}" height="${CELL + 2}" rx="${rx}"/>`;
  return `<rect class="cv" x="${px}" y="${py}" width="${CELL + 2}" height="${CELL + 2}" rx="${rx}" opacity="0">${toggleAnim(
    "opacity",
    "0",
    [{ frame, value: "1" }],
    total,
    durationSec,
  )}</rect>`;
};

/** 弹入/浮字等短时显隐：从 start 到 end 可见。 */
export const blinkVisible = (
  start: number,
  end: number,
  total: number,
  durationSec: number,
) =>
  stateAnim(
    "opacity",
    start <= 0 ? "1" : "0",
    [
      { frame: Math.max(1, start), value: "1" },
      { frame: Math.min(total - 0.001, end), value: "0" },
    ],
    total,
    durationSec,
  );

export type MonthLabel = { x: number; text: string };

/** 从带日期的贡献格推导月份标签：月份变化所在的周列顶部显示「N月」。 */
export const monthLabelsOf = (cells: Cell[]): MonthLabel[] => {
  const byCol = new Map<number, { y: number; date: string }>();
  for (const c of cells) {
    if (!/^\d{4}-\d{2}/.test(c.date ?? "")) continue;
    const prev = byCol.get(c.x);
    if (!prev || c.y < prev.y) byCol.set(c.x, { y: c.y, date: c.date });
  }
  const labels: MonthLabel[] = [];
  let prevMonth = -1;
  for (const x of Array.from(byCol.keys()).sort((a, b) => a - b)) {
    const month = Number(byCol.get(x)!.date.slice(5, 7));
    if (!Number.isFinite(month) || month < 1 || month > 12) continue;
    if (month !== prevMonth) {
      labels.push({ x: cellCenterX(x), text: `${month}月` });
      prevMonth = month;
    }
  }
  return labels;
};

/** 明暗主题变量（含文字与装饰色）。 */
const varsOf = (
  theme: { bg: string; border: string; dots: string[] },
  fg: string,
  wall: string,
) =>
  `--bg:${theme.bg};--bd:${theme.border};${theme.dots
    .map((c, i) => `--g${i}:${c};`)
    .join("")}--fg:${fg};--wall:${wall}`;

export type SmilCellDecorator = (p: BoardPoint) => string;

/**
 * 构造 53×7 的 SMIL 街机 SVG 外壳。
 * 贡献格统一使用 class="g l{level}"，每个玩法在 body 中追加自己的精灵与场景层。
 */
export const buildSmilSvg = (args: {
  context: RenderContext;
  options: RenderOptions;
  name: string;
  height?: number;
  gridTop?: number;
  css?: string[];
  defs?: string;
  /** 画在背景之上、贡献格之下的装饰层（星空等）。 */
  backdrop?: string;
  body: string[];
  cellDecorator?: SmilCellDecorator;
}) => {
  const {
    context,
    options,
    name,
    css = [],
    defs = "",
    body,
    cellDecorator,
  } = args;
  const gridTop = args.gridTop ?? GRID_TOP;
  const { grid, cells } = context;
  const board = boardOf(grid, cells);
  const width = grid.width * PITCH;
  const gridHeight = grid.height * PITCH - GAP;
  const height =
    args.height ?? Math.max(gridTop + gridHeight + 16, gridTop + 12);
  const { light, dark, isDarkOnly } = themesOf(options);
  const lightVars = varsOf(
    light,
    isDarkOnly ? "#8b949e" : "#57606a",
    isDarkOnly ? "#cbd5e1" : "#1f2937",
  );
  const darkVars = varsOf(dark, "#8b949e", "#cbd5e1");

  const cellRects = board.points.map((p) => {
    const x = p.x * PITCH;
    const y = gridTop + p.y * PITCH;
    const decor = cellDecorator?.(p) ?? "";
    const open = `<rect class="g l${p.level}" x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="5"`;
    return decor ? `${open}>${decor}</rect>` : `${open}/>`;
  });

  const labels = monthLabelsOf(cells).map(
    (l) =>
      `<text class="ml" x="${fmt(l.x, 1)}" y="${gridTop - 14}" text-anchor="middle">${l.text}</text>`,
  );

  const sharedCss = [
    `.bg{fill:var(--bg)}`,
    `.g{shape-rendering:geometricPrecision}`,
    ...[0, 1, 2, 3, 4].map((i) => `.l${i}{fill:var(--g${i})}`),
    `.ml{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:10px;fill:var(--fg)}`,
    `.cv{fill:var(--bg)}`,
    ...css,
    "@media (prefers-reduced-motion:reduce){*{animation:none!important}}",
  ];
  const fullCss = [
    `:root{${lightVars}}`,
    isDarkOnly ? "" : `@media (prefers-color-scheme:dark){:root{${darkVars}}}`,
    ...sharedCss,
  ]
    .filter(Boolean)
    .join("\n");

  return [
    `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">`,
    `<desc>Generated with https://github.com/h1s97x/contrib-core (${name} arcade, rules and renderer independently implemented)</desc>`,
    defs ? `<defs>${defs}</defs>` : "",
    `<style>${minifyCss(fullCss)}</style>`,
    `<rect class="bg" x="0" y="0" width="${width}" height="${height}"/>`,
    args.backdrop ?? "",
    ...cellRects,
    ...labels,
    ...body,
    "</svg>",
  ]
    .filter(Boolean)
    .join("");
};
