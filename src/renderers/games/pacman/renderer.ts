import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf, themesOf, type Theme } from "../shared";
import {
  CELL,
  GRID_TOP,
  PITCH,
  buildSmilSvg,
  cellCenterX,
  cellCenterY,
  fmt,
  stateAnim,
  timelineSeconds,
} from "../smil";
import {
  pacmanWallsAt,
  simulatePacman,
  type GhostPoint,
  type PacFill,
  type PacPoint,
  type PacmanSim,
} from "./core";

const PAC_NORMAL = "#ffd60a";
const PAC_HURT = "#ff4d4d";
const PAC_DEAD = "#8b8b8b";
const MOUTH_SEC = 0.5;

const GHOST_BODY = [
  "...####...",
  "..######..",
  ".########.",
  "##########",
  "##########",
  "##########",
  "##########",
  "##########",
  "##########",
  "#.##.##.##",
];

/** 方向索引：0 右、1 下、2 左、3 上；瞳孔在眼眶内移动 1 个像素（2px）。 */
const PUPIL_OFFSET: Record<number, { dx: number; dy: number }> = {
  0: { dx: 1, dy: 0 },
  1: { dx: 0, dy: 1 },
  2: { dx: -1, dy: 0 },
  3: { dx: 0, dy: -1 },
};

const FILL_COLOR: Record<PacFill, string> = {
  normal: PAC_NORMAL,
  hurt: PAC_HURT,
  dead: PAC_DEAD,
};

/** 原创 10×10 点阵幽灵（每像素 2px）：高光、底部阴影、裙摆齿，四方向瞳孔偏移。 */
const ghostBodyRects = (color: string) => {
  const rects: string[] = [];
  GHOST_BODY.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch !== "#") return;
      rects.push(
        `<rect x="${c * 2}" y="${r * 2}" width="2" height="2" fill="${color}"/>`,
      );
    });
  });
  rects.push(
    `<rect x="6" y="2" width="2" height="2" fill="#ffffff" opacity=".42"/>`,
    `<rect x="4" y="4" width="2" height="2" fill="#ffffff" opacity=".28"/>`,
    `<rect x="2" y="16" width="16" height="2" fill="#000000" opacity=".16"/>`,
  );
  return rects.join("");
};

const ghostEyes = (dir: number) => {
  const o = PUPIL_OFFSET[dir]!;
  return [
    `<rect x="4" y="5" width="4" height="4" fill="#ffffff"/>`,
    `<rect x="12" y="5" width="4" height="4" fill="#ffffff"/>`,
    `<rect x="${5 + o.dx}" y="${6 + o.dy}" width="2" height="2" fill="#1d4ed8"/>`,
    `<rect x="${13 + o.dx}" y="${6 + o.dy}" width="2" height="2" fill="#1d4ed8"/>`,
  ].join("");
};

const eyeOnly = (dir: number) => {
  const o = PUPIL_OFFSET[dir]!;
  return [
    `<rect x="3" y="4" width="6" height="6" rx="2" fill="#ffffff" stroke="#0f172a" stroke-width=".6"/>`,
    `<rect x="11" y="4" width="6" height="6" rx="2" fill="#ffffff" stroke="#0f172a" stroke-width=".6"/>`,
    `<rect x="${4 + o.dx * 1.5}" y="${5 + o.dy * 1.5}" width="3" height="3" rx="1" fill="#1d4ed8"/>`,
    `<rect x="${12 + o.dx * 1.5}" y="${5 + o.dy * 1.5}" width="3" height="3" rx="1" fill="#1d4ed8"/>`,
  ].join("");
};

const defsOf = () => {
  const parts: string[] = [];
  const colors = ["#ff4d4d", "#44d7f0", "#ff8ad8", "#ffb347"];
  colors.forEach((color, gi) => {
    for (let d = 0; d < 4; d++) {
      parts.push(
        `<symbol id="pm-g-${gi}-${d}" viewBox="0 0 20 20">${ghostBodyRects(
          color,
        )}${ghostEyes(d)}</symbol>`,
      );
    }
  });
  parts.push(
    `<symbol id="pm-scared" viewBox="0 0 20 20">${ghostBodyRects(
      "#2447e0",
    )}<rect x="4" y="6" width="3" height="3" fill="#ffffff"/><rect x="13" y="6" width="3" height="3" fill="#ffffff"/><rect x="5" y="7" width="1" height="1" fill="#1e3a8a"/><rect x="14" y="7" width="1" height="1" fill="#1e3a8a"/><path d="M4 14 L5.7 12.3 L7.4 14 L9.1 12.3 L10.8 14 L12.5 12.3 L14.2 14 L15.9 12.3" fill="none" stroke="#ffffff" stroke-width="1.1"/></symbol>`,
  );
  for (let d = 0; d < 4; d++) {
    parts.push(
      `<symbol id="pm-eyes-${d}" viewBox="0 0 20 20">${eyeOnly(d)}</symbol>`,
    );
  }
  return parts.join("");
};

/** 线性位移轨道：连续格线性插值，冻结段补保持帧，传送用 0.25 帧快速跳变。 */
const trackTranslate = (
  points: { frame: number; x: number; y: number }[],
  total: number,
  duration: number,
  gridTop: number,
) => {
  if (!points.length) return "";
  const toPx = (p: { x: number; y: number }) =>
    `${fmt(cellCenterX(p.x), 1)},${fmt(cellCenterY(p.y, gridTop), 1)}`;
  const keys: { frame: number; x: number; y: number }[] = [];
  let prev = points[0]!;
  keys.push({ frame: 0, x: prev.x, y: prev.y });
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    if (p.x === prev.x && p.y === prev.y) continue;
    const f = p.frame;
    const adjacent = Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y) === 1;
    const last = keys[keys.length - 1]!;
    if (adjacent) {
      if (f - last.frame > 1) {
        const holdFrame = f - 1;
        if (holdFrame > last.frame)
          keys.push({ frame: holdFrame, x: prev.x, y: prev.y });
      }
      keys.push({ frame: f, x: p.x, y: p.y });
    } else {
      const holdFrame = Math.max(last.frame + 0.25, f - 0.25);
      if (holdFrame < f && holdFrame > last.frame) {
        keys.push({ frame: holdFrame, x: prev.x, y: prev.y });
      } else if (last.frame < f) {
        keys.push({ frame: f - 0.0001, x: prev.x, y: prev.y });
      }
      keys.push({ frame: f, x: p.x, y: p.y });
    }
    prev = p;
  }
  const lastKey = keys[keys.length - 1]!;
  if (lastKey.frame < total) {
    keys.push({ frame: total, x: prev.x, y: prev.y });
  }
  const values: string[] = [];
  const times: string[] = [];
  const push = (frame: number, value: string) => {
    const t = Math.max(0, Math.min(1, frame / Math.max(1, total)));
    const ts = fmt(t, 5);
    if (times.length && Number(ts) <= Number(times[times.length - 1])) return;
    times.push(ts);
    values.push(value);
  };
  for (const k of keys) push(k.frame, toPx(k));
  if (values.length < 2 || values.every((v) => v === values[0])) return "";
  return `<animateTransform attributeName="transform" type="translate" calcMode="linear" values="${values.join(
    ";",
  )}" keyTimes="${times.join(
    ";",
  )}" dur="${fmt(duration, 2)}s" repeatCount="indefinite"/>`;
};

const visibilityTrack = <T extends { frame: number }>(
  points: T[],
  select: (p: T) => boolean,
  total: number,
  duration: number,
) => {
  const initial = select(points[0]!) ? "1" : "0";
  const stops: { frame: number; value: string }[] = [];
  let prev = initial;
  for (let i = 1; i < points.length; i++) {
    const value = select(points[i]!) ? "1" : "0";
    if (value === prev) continue;
    stops.push({ frame: points[i]!.frame, value });
    prev = value;
  }
  return {
    initial,
    anim: stateAnim("opacity", initial, stops, total, duration),
  };
};

const layerUse = (id: string, initial: string, anim: string, size: number) =>
  `<g opacity="${initial}">${anim}<use class="pmSprite" href="#${id}" width="${size}" height="${size}" x="${fmt(
    -size / 2,
    1,
  )}" y="${fmt(-size / 2, 1)}"/></g>`;

const ghostMarkup = (
  ghostIndex: number,
  track: { name: string; color: string; points: GhostPoint[] },
  total: number,
  duration: number,
  gridTop: number,
) => {
  const pts = track.points;
  const first = pts[0]!;
  const x0 = cellCenterX(first.x);
  const y0 = cellCenterY(first.y, gridTop);
  const translate = trackTranslate(pts, total, duration, gridTop);
  const normal = Array.from({ length: 4 }, (_, dir) => {
    const { initial, anim } = visibilityTrack(
      pts,
      (p) => (p.mode === "normal" || p.mode === "house") && p.dir === dir,
      total,
      duration,
    );
    return layerUse(`pm-g-${ghostIndex}-${dir}`, initial, anim, CELL);
  }).join("");
  const scared = visibilityTrack(
    pts,
    (p) => p.mode === "scared",
    total,
    duration,
  );
  const eyes = Array.from({ length: 4 }, (_, dir) => {
    const { initial, anim } = visibilityTrack(
      pts,
      (p) => p.mode === "eyes" && p.dir === dir,
      total,
      duration,
    );
    return layerUse(`pm-eyes-${dir}`, initial, anim, CELL);
  }).join("");
  return `<g class="pmGhostT pmGhost-${track.name}" transform="translate(${fmt(
    x0,
    1,
  )},${fmt(y0, 1)})">${translate}<g class="pmGhostBody">${normal}</g>${layerUse(
    "pm-scared",
    scared.initial,
    scared.anim,
    CELL,
  )}<g class="pmGhostEyes">${eyes}</g></g>`;
};

const rotateTrack = (pts: PacPoint[], total: number, duration: number) => {
  const values: string[] = [];
  const times: number[] = [];
  let prev: number | null = null;
  for (const p of pts) {
    if (prev !== null && p.angle === prev) continue;
    if (prev === null) {
      prev = p.angle;
      values.push(fmt(p.angle, 1));
      times.push(0);
      continue;
    }
    values.push(fmt(p.angle, 1));
    times.push(p.frame / Math.max(1, total));
    prev = p.angle;
  }
  if (values.length < 2) return "";
  if (times[times.length - 1]! < 1) {
    values.push(values[values.length - 1]!);
    times.push(1);
  }
  return `<animateTransform attributeName="transform" type="rotate" calcMode="discrete" values="${values.join(
    ";",
  )}" keyTimes="${times
    .map((t) => fmt(t, 5))
    .join(";")}" dur="${fmt(duration, 2)}s" repeatCount="indefinite"/>`;
};

const pacMarkup = (
  sim: PacmanSim,
  total: number,
  duration: number,
  gridTop: number,
) => {
  const pts = sim.pac;
  const first = pts[0]!;
  const x0 = cellCenterX(first.x);
  const y0 = cellCenterY(first.y, gridTop);
  const translate = trackTranslate(pts, total, duration, gridTop);
  const rotate = rotateTrack(pts, total, duration);

  const fillInit = FILL_COLOR[pts[0]!.fill];
  const fillStops: { frame: number; value: string }[] = [];
  let prevFill = pts[0]!.fill;
  for (let i = 1; i < pts.length; i++) {
    const f = pts[i]!.fill;
    if (f === prevFill) continue;
    fillStops.push({ frame: pts[i]!.frame, value: FILL_COLOR[f] });
    prevFill = f;
  }
  const fillAnim = stateAnim("fill", fillInit, fillStops, total, duration);

  const r = 9;
  const point = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${fmt(Math.cos(rad) * r, 2)} ${fmt(Math.sin(rad) * r, 2)}`;
  };
  const mouthPath = (halfDeg: number) =>
    `M0 0 L${point(halfDeg)} A${r} ${r} 0 1 1 ${point(-halfDeg)} Z`;
  const closed = mouthPath(2);
  const open = mouthPath(34);

  return `<g transform="translate(${fmt(x0, 1)},${fmt(y0, 1)})">${translate}<g class="pmPacRot" transform="rotate(${fmt(
    first.angle,
    1,
  )})">${rotate}<path class="pmPac" d="${closed}" fill="${fillInit}">${fillAnim}<animate attributeName="d" calcMode="linear" values="${closed};${open};${closed}" dur="${MOUTH_SEC}s" repeatCount="indefinite"/></path></g></g>`;
};

const cellLayer = (
  board: ReturnType<typeof boardOf>,
  theme: Theme,
  eatenAt: Map<string, number>,
  total: number,
  duration: number,
  gridTop: number,
  side: "light" | "dark",
) => {
  const dots = theme.dots;
  const empty = dots[0] ?? theme.bg;
  const cells = board.points
    .map((p) => {
      const x = p.x * PITCH;
      const y = gridTop + p.y * PITCH;
      const level = Math.max(0, Math.min(4, p.level));
      const base = dots[level] ?? empty;
      const eaten = eatenAt.get(`${p.x}:${p.y}`);
      if (eaten === undefined) {
        return `<rect class="pmCell" x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="5" fill="${base}"/>`;
      }
      const t = Math.max(0, Math.min(1, eaten / Math.max(1, total)));
      return `<rect class="pmCell" x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="5" fill="${base}"><animate attributeName="fill" calcMode="discrete" values="${base};${empty};${empty}" keyTimes="0;${fmt(
        t,
        5,
      )};1" dur="${fmt(duration, 2)}s" repeatCount="indefinite"/></rect>`;
    })
    .join("");
  return `<g class="pmCells pmCells-${side}">${cells}</g>`;
};

const pacmanSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulatePacman(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 200);
  const gridTop = GRID_TOP;
  const height = gridTop + board.h * PITCH - 2 + 14;
  const { light, dark, isDarkOnly } = themesOf(options);
  const eatenAt = new Map<string, number>();
  for (const e of sim.eaten) eatenAt.set(`${e.x}:${e.y}`, e.frame);

  const css = [
    ".g{opacity:0}",
    ".pmCells-light{display:block}.pmCells-dark{display:none}",
    isDarkOnly
      ? ".pmCells-light{display:none}.pmCells-dark{display:block}"
      : "@media (prefers-color-scheme:dark){.pmCells-light{display:none}.pmCells-dark{display:block}}",
    ".pmCell{shape-rendering:geometricPrecision}",
    `.pmWall{fill:${isDarkOnly ? "#ffffff" : "#000000"};shape-rendering:crispEdges}`,
    ...(isDarkOnly
      ? []
      : ["@media (prefers-color-scheme:dark){.pmWall{fill:#ffffff}}"]),
    ".pmSprite{shape-rendering:crispEdges}",
  ];

  const walls = pacmanWallsAt(gridTop)
    .map(
      (w) =>
        `<rect class="pmWall" x="${fmt(w.x, 1)}" y="${fmt(
          w.y,
          1,
        )}" width="${fmt(w.width, 1)}" height="${fmt(w.height, 1)}"/>`,
    )
    .join("");

  const ghosts = sim.ghosts
    .map((g, i) => ghostMarkup(i, g, total, duration, gridTop))
    .join("");

  const body = [
    cellLayer(board, dark, eatenAt, total, duration, gridTop, "dark"),
    cellLayer(board, light, eatenAt, total, duration, gridTop, "light"),
    `<g class="pmWalls">${walls}</g>`,
    `<g class="pmGhosts">${ghosts}</g>`,
    pacMarkup(sim, total, duration, gridTop),
  ];

  return buildSmilSvg({
    context,
    options,
    name: "pacman",
    height,
    gridTop,
    css,
    defs: defsOf(),
    backdrop: "",
    body,
  });
};

export const pacmanRenderer: Renderer = {
  name: "pacman",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return pacmanSvg(context, options, board);
  },
};
