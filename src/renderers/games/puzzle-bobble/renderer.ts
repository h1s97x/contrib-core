import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf } from "../shared";
import {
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
  PB_BURST_FRAMES,
  PB_COLORS,
  PB_MS_PER_FRAME,
  simulatePuzzleBobble,
  type PuzzleSim,
} from "./core";

const colorOf = (index: number) => PB_COLORS[index] ?? PB_COLORS[0];

const cellBubbleMarkup = (
  sim: PuzzleSim,
  total: number,
  duration: number,
  gridTop: number,
) => {
  const events = new Map<
    string,
    { frame: number; x: number; y: number; color: number }[]
  >();
  for (const e of sim.cellEvents) {
    const key = `${e.x}:${e.y}`;
    const list = events.get(key) ?? [];
    list.push(e);
    events.set(key, list);
  }
  const out: string[] = [];
  for (let x = 0; x < (sim.initialColors.length ?? 0); x++) {
    const column = sim.initialColors[x] ?? [];
    for (let y = 0; y < column.length; y++) {
      const init = column[y] ?? -1;
      const list = (events.get(`${x}:${y}`) ?? [])
        .slice()
        .sort((a, b) => a.frame - b.frame);
      if (init < 0 && list.length === 0) continue;
      let visible = init >= 0;
      let color = init >= 0 ? init : -1;
      for (const e of list) {
        if (e.color >= 0 && color < 0) color = e.color;
      }
      if (color < 0) continue;
      const opacityStops: { frame: number; value: string }[] = [];
      const fillStops: { frame: number; value: string }[] = [];
      let currentColor = color;
      let currentVisible = visible;
      for (const e of list) {
        const nextVisible = e.color >= 0;
        if (nextVisible !== currentVisible) {
          opacityStops.push({
            frame: e.frame,
            value: nextVisible ? "1" : "0",
          });
          currentVisible = nextVisible;
        }
        if (e.color >= 0 && e.color !== currentColor) {
          fillStops.push({ frame: e.frame, value: colorOf(e.color) });
          currentColor = e.color;
        }
      }
      const cx = fmt(cellCenterX(x), 1);
      const cy = fmt(cellCenterY(y, gridTop), 1);
      out.push(
        `<circle class="pbBubble" cx="${cx}" cy="${cy}" r="9" fill="${colorOf(
          color,
        )}" opacity="${visible ? "1" : "0"}">${stateAnim(
          "opacity",
          visible ? "1" : "0",
          opacityStops,
          total,
          duration,
        )}${stateAnim(
          "fill",
          colorOf(color),
          fillStops,
          total,
          duration,
        )}</circle>`,
      );
    }
  }
  return out.join("");
};

const popRingMarkup = (
  pop: PuzzleSim["pops"][number],
  total: number,
  duration: number,
  gridTop: number,
) => {
  const t0 = Math.max(0, Math.min(0.999, pop.frame / Math.max(1, total)));
  const t1 = Math.max(
    t0 + 0.0001,
    Math.min(0.9999, (pop.frame + PB_BURST_FRAMES) / Math.max(1, total)),
  );
  const mid = t0 + (t1 - t0) * 0.25;
  const cx = fmt(cellCenterX(pop.x), 1);
  const cy = fmt(cellCenterY(pop.y, gridTop), 1);
  return `<circle class="pbRing" cx="${cx}" cy="${cy}" r="9" stroke="${colorOf(
    pop.color,
  )}" opacity="0"><animate attributeName="r" calcMode="linear" values="9;9;20;20" keyTimes="0;${fmt(
    t0,
    5,
  )};${fmt(t1, 5)};1" dur="${fmt(duration, 2)}s" repeatCount="indefinite"/><animate attributeName="opacity" calcMode="linear" values="0;0;1;0;0" keyTimes="0;${fmt(
    t0,
    5,
  )};${fmt(mid, 5)};${fmt(t1, 5)};1" dur="${fmt(
    duration,
    2,
  )}s" repeatCount="indefinite"/></circle>`;
};

const dropMarkup = (
  drop: PuzzleSim["drops"][number],
  total: number,
  duration: number,
  height: number,
  gridTop: number,
) => {
  const cx = cellCenterX(drop.x);
  const cy = cellCenterY(drop.y, gridTop);
  const dir = drop.x % 2 === 0 ? 1 : -1;
  const fallFrames = 26;
  const t0 = Math.max(0, Math.min(0.998, drop.frame / Math.max(1, total)));
  const t1 = Math.max(
    t0 + 0.0001,
    Math.min(0.9999, (drop.frame + fallFrames) / Math.max(1, total)),
  );
  const endX = cx + dir * 6;
  const endY = height + 18;
  return `<circle class="pbBubble" cx="${cx}" cy="${cy}" r="9" fill="${colorOf(
    drop.color,
  )}" opacity="0">${stateAnim(
    "opacity",
    "0",
    [
      { frame: drop.frame, value: "1" },
      { frame: drop.frame + fallFrames, value: "0" },
    ],
    total,
    duration,
  )}<animateTransform attributeName="transform" type="translate" calcMode="linear" values="0,0;0,0;${fmt(
    endX - cx,
    1,
  )},${fmt(endY - cy, 1)};${fmt(endX - cx, 1)},${fmt(
    endY - cy,
    1,
  )}" keyTimes="0;${fmt(t0, 5)};${fmt(t1, 5)};1" dur="${fmt(
    duration,
    2,
  )}s" repeatCount="indefinite"/></circle>`;
};

const barrelTrack = (sim: PuzzleSim, total: number, duration: number) => {
  const keys: { frame: number; value: string }[] = [];
  const push = (frame: number, value: string) => {
    const f = Math.max(0, Math.min(total, frame));
    if (keys.length && f <= keys[keys.length - 1]!.frame) {
      keys[keys.length - 1]!.value = value;
      return;
    }
    keys.push({ frame: f, value });
  };
  const initialAngle = sim.angles[0]?.angle ?? 90;
  push(0, fmt(90 - initialAngle, 1));
  let prevFrame = sim.angles[0]?.frame ?? 0;
  let prevAngle = initialAngle;
  for (let i = 1; i < sim.angles.length; i++) {
    const a = sim.angles[i]!;
    if (a.frame <= 0) continue;
    if (a.frame - prevFrame > 1) {
      push(a.frame - 1, fmt(90 - prevAngle, 1));
    }
    push(a.frame, fmt(90 - a.angle, 1));
    prevFrame = a.frame;
    prevAngle = a.angle;
  }
  const lastAngle = sim.angles[sim.angles.length - 1]?.angle ?? initialAngle;
  if (prevFrame < total) push(total, fmt(90 - lastAngle, 1));
  if (keys.length < 2 || keys.every((k) => k.value === keys[0]!.value))
    return "";
  const times = keys.map((k) =>
    fmt(Math.max(0, Math.min(1, k.frame / Math.max(1, total))), 5),
  );
  if (Number(times[0]) !== 0 || Number(times[times.length - 1]) !== 1)
    return "";
  return `<animateTransform attributeName="transform" type="rotate" calcMode="linear" values="${keys
    .map((k) => k.value)
    .join(";")}" keyTimes="${times.join(
    ";",
  )}" dur="${fmt(duration, 2)}s" repeatCount="indefinite"/>`;
};

const cannonMarkup = (
  sim: PuzzleSim,
  total: number,
  duration: number,
  gridTop: number,
) => {
  const boardH = sim.initialColors[0]?.length ?? 0;
  const cannonX = (sim.initialColors.length * PITCH) / 2;
  const cannonY = gridTop + boardH * PITCH + 30;
  const firstShot = sim.shots[0];
  const loaded0 = firstShot ? firstShot.color : 0;
  const next0 = firstShot ? firstShot.nextColor : 1;
  const loadedStops = sim.shots.map((s) => ({
    frame: s.spawnFrame,
    value: colorOf(s.nextColor),
  }));
  const nextStops = sim.shots.map((s, i) => ({
    frame: s.spawnFrame,
    value: colorOf(sim.shots[i + 1]?.nextColor ?? s.nextColor),
  }));
  return `<g class="pbShT" transform="translate(${fmt(
    cannonX,
    1,
  )},${fmt(cannonY, 1)})"><g>${barrelTrack(
    sim,
    total,
    duration,
  )}<line class="pbBarrel" x1="0" y1="0" x2="0" y2="-22"/></g><circle class="pbLoaded" r="10" fill="${colorOf(
    loaded0,
  )}" stroke="#ffffff" stroke-width="2">${stateAnim(
    "fill",
    colorOf(loaded0),
    loadedStops,
    total,
    duration,
  )}</circle><text class="pbNextLabel" x="28" y="-14" text-anchor="middle">NEXT</text><circle class="pbBubble" cx="28" cy="0" r="9" fill="${colorOf(
    next0,
  )}">${stateAnim(
    "fill",
    colorOf(next0),
    nextStops,
    total,
    duration,
  )}</circle></g>`;
};

const puzzleBobbleSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulatePuzzleBobble(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, PB_MS_PER_FRAME);
  const gridTop = GRID_TOP;
  const height = gridTop + board.h * PITCH + 72;
  const css = [
    ".g{opacity:0}",
    ".pbSlot{fill:var(--g0)}",
    ".pbBubble{stroke:#ffffff;stroke-opacity:.36;stroke-width:1}",
    ".pbLoaded{stroke:#ffffff;stroke-width:2}",
    ".pbBarrel{stroke:#cccccc;stroke-width:6;stroke-linecap:round;fill:none}",
    ".pbRing{fill:none;stroke-width:2}",
    '.pbNextLabel{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:8px;fill:var(--fg);opacity:.8}',
  ];
  const body: string[] = [];

  body.push(
    `<g class="pbSlots">${board.points
      .map(
        (p) =>
          `<circle class="pbSlot" cx="${fmt(cellCenterX(p.x), 1)}" cy="${fmt(
            cellCenterY(p.y, gridTop),
            1,
          )}" r="9"/>`,
      )
      .join("")}</g>`,
  );

  body.push(
    `<g class="pbBubbles">${cellBubbleMarkup(
      sim,
      total,
      duration,
      gridTop,
    )}</g>`,
  );

  if (sim.drops.length) {
    body.push(
      `<g class="pbDrops">${sim.drops
        .map((d) => dropMarkup(d, total, duration, height, gridTop))
        .join("")}</g>`,
    );
  }

  body.push(
    `<g class="pbRings">${sim.pops
      .map((p) => popRingMarkup(p, total, duration, gridTop))
      .join("")}</g>`,
  );

  const shots = sim.shots
    .map((shot) => {
      const first = shot.track[0]!;
      const last = shot.track[shot.track.length - 1]!;
      const points: { frame: number; x: number; y: number }[] = [
        { frame: 0, x: first.x, y: gridTop + first.y },
        ...shot.track.map((p) => ({
          frame: p.frame,
          x: p.x,
          y: gridTop + p.y,
        })),
      ];
      if (shot.endFrame < total) {
        points.push({
          frame: total,
          x: last.x,
          y: gridTop + last.y,
        });
      }
      const translate = pixelTranslateAnim(points, total, duration);
      const initial = shot.spawnFrame <= 0 ? "1" : "0";
      const opacity = stateAnim(
        "opacity",
        initial,
        [
          { frame: Math.max(1, shot.spawnFrame), value: "1" },
          { frame: shot.endFrame, value: "0" },
        ],
        total,
        duration,
      );
      return `<g opacity="${initial}" transform="translate(${fmt(
        first.x,
        1,
      )},${fmt(gridTop + first.y, 1)})">${opacity}${translate}<circle class="pbBubble" r="9" fill="${colorOf(
        shot.color,
      )}"/></g>`;
    })
    .join("");
  body.push(`<g class="pbShots">${shots}</g>`);

  body.push(cannonMarkup(sim, total, duration, gridTop));

  return buildSmilSvg({
    context,
    options,
    name: "puzzle-bobble",
    height,
    gridTop,
    css,
    backdrop: "",
    body,
  });
};

export const puzzleBobbleRenderer: Renderer = {
  name: "puzzle-bobble",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return puzzleBobbleSvg(context, options, board);
  },
};
