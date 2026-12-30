import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { h } from "../../../render/xml-utils";
import {
  animationRule,
  boardOf,
  buildArcadeSvg,
  coverRect,
  durationMs,
  keyframes,
  stateKeyframes,
} from "../shared";
import { simulatePacman } from "./core";

const center = (cell: number, i: number) => i * cell + cell / 2;

const pacSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const { sizeCell } = options.drawOptions;
  const sim = simulatePacman(board);
  const total = sim.totalFrames;
  const dur = durationMs(options, total);
  const css: string[] = [
    `.cv{fill:var(--g0);opacity:0}`,
    `.pmFrame{fill:none;stroke:#3b82f6;stroke-width:1.4;stroke-dasharray:3 4;opacity:.55}`,
    `.pmHud{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;letter-spacing:1px}`,
    `.pmScore{fill:#f59e0b}`,
    `.pmTitle{fill:#ef4444}`,
    `.pmPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:700;fill:#fbbf24;stroke:#92400e;stroke-width:.35;paint-order:stroke}`,
    `.pmPacBody{fill:#ffd23f;stroke:#b45309;stroke-width:.8}`,
    `.pmPacEye{fill:#7c2d12}`,
    `.pmPacMouth{fill:var(--bg);transform-origin:0 0;animation:pmChomp .16s steps(2) infinite alternate}`,
    `@keyframes pmChomp{from{transform:scaleY(.12)}to{transform:scaleY(1)}}`,
    `.pmGhostBody{stroke:#00000033;stroke-width:.6}`,
    `.pmGhostEye{fill:#fff}`,
    `.pmGhostPupil{fill:#1e3a8a}`,
    `.pmPellet{fill:#ffd23f;stroke:#b45309;stroke-width:1.1;stroke-opacity:.35;animation:pmGlow .7s ease-in-out infinite alternate}`,
    `@keyframes pmGlow{to{stroke-opacity:1}}`,
  ];
  const body: string[] = [
    h("rect", {
      class: "pmFrame",
      x: -5,
      y: -5,
      width: (board.w * sizeCell + 10).toFixed(1),
      height: (board.h * sizeCell + 10).toFixed(1),
      rx: 8,
    }),
  ];

  // 被吃掉的豆子格：到对应帧后用空白色盖住。
  sim.eaten.forEach((e, i) => {
    const { rect, css: cellCss } = coverRect(
      `pmC${i}`,
      e.x,
      e.y,
      e.level,
      e.frame,
      total,
      options,
    );
    body.push(rect);
    css.push(...cellCss);
  });

  // 能量豆：闪烁圆环，被吃后隐藏。
  const powerCells = board.points.filter((p) => p.level >= 4);
  powerCells.forEach((p, i) => {
    const eatenAt = sim.eaten.find(
      (e) => e.x === p.x && e.y === p.y && e.power,
    );
    const id = `pmP${i}`;
    if (eatenAt) {
      css.push(
        ...stateKeyframes(
          id,
          total,
          "opacity:1",
          [{ frame: eatenAt.frame, style: "opacity:0" }],
          options,
        ),
      );
    }
    body.push(
      `<g${eatenAt ? ` class="${id}" style="opacity:1"` : ""}><circle class="pmPellet" cx="${center(sizeCell, p.x).toFixed(1)}" cy="${center(sizeCell, p.y).toFixed(1)}" r="5.4" fill="none"/></g>`,
    );
  });

  // 吃豆人本体：圆 + 眼 + 会张合的嘴；位移/转向由关键帧驱动。
  const pacInitial = `translate(${center(sizeCell, sim.pac[0].x).toFixed(1)}px,${center(sizeCell, sim.pac[0].y).toFixed(1)}px) rotate(${sim.pac[0].angle}deg)`;
  const pacByFrame = new Map<number, string>();
  for (const p of sim.pac)
    pacByFrame.set(
      p.frame,
      `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px) rotate(${p.angle.toFixed(1)}deg)`,
    );
  const pacStops = Array.from(pacByFrame.entries())
    .filter(([frame]) => frame > 0)
    .map(([frame, style]) => ({ frame, style }));
  css.push(
    keyframes("pmPacTrack", total, `transform:${pacInitial}`, pacStops),
    animationRule("pmPacTrack", dur),
  );
  body.push(
    `<g class="pmPacTrack" style="transform:${pacInitial}"><circle class="pmPacBody" r="6.3"/><circle class="pmPacEye" cx="1.7" cy="-3.2" r="1.05"/><path class="pmPacMouth" d="M0 0L8.8 -4.8L8.8 4.8Z"/></g>`,
  );

  // 四个幽灵：经典目标追踪 + 能量豆变蓝 + 被吃隐身回巢。
  sim.ghosts.forEach((g, i) => {
    const initial = `translate(${center(sizeCell, g.points[0].x).toFixed(1)}px,${center(sizeCell, g.points[0].y).toFixed(1)}px)`;
    const byFrame = new Map<number, string>();
    for (const p of g.points)
      byFrame.set(
        p.frame,
        `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px)`,
      );
    const stops = Array.from(byFrame.entries())
      .filter(([frame]) => frame > 0)
      .map(([frame, style]) => ({ frame, style }));
    const trackId = `pmGT${i}`;
    css.push(
      keyframes(trackId, total, `transform:${initial}`, stops),
      animationRule(trackId, dur),
    );

    const fillId = `pmGF${i}`;
    const fillStops: { frame: number; style: string }[] = [];
    for (const w of sim.powerWindows) {
      fillStops.push(
        { frame: w.start, style: "fill:#2b4cff" },
        { frame: Math.min(total, w.end + 1), style: `fill:${g.color}` },
      );
    }
    css.push(`.${fillId}{fill:${g.color}}`);
    if (fillStops.length)
      css.push(
        ...stateKeyframes(fillId, total, `fill:${g.color}`, fillStops, options),
      );

    const opacityStops: { frame: number; style: string }[] = [];
    for (const w of g.dead) {
      opacityStops.push(
        { frame: w.start, style: "opacity:0" },
        { frame: Math.min(total, w.end), style: "opacity:1" },
      );
    }
    let opacityClass = "";
    if (opacityStops.length) {
      const opacityId = `pmGO${i}`;
      css.push(
        ...stateKeyframes(opacityId, total, "opacity:1", opacityStops, options),
      );
      opacityClass = ` ${opacityId}`;
    }

    body.push(
      `<g class="${trackId}" style="transform:${initial}"><g class="pmGhostWrap${opacityClass}" style="opacity:1"><path class="pmGhostBody ${fillId}" fill="${g.color}" d="M-5.8 5.6V-1C-5.8 -6.2 5.8 -6.2 5.8 -1V5.6L3.4 3.6L1.1 5.6L-1.1 3.6L-3.4 5.6Z"/><ellipse class="pmGhostEye" cx="-2.1" cy="-1.5" rx="1.9" ry="2.6"/><ellipse class="pmGhostEye" cx="2.1" cy="-1.5" rx="1.9" ry="2.6"/><circle class="pmGhostPupil" cx="-1.7" cy="-1.2" r=".95"/><circle class="pmGhostPupil" cx="2.5" cy="-1.2" r=".95"/></g></g>`,
    );
  });

  // 分数 HUD：每 4 次得分或吃幽灵/能量豆时切换一张数字文本。
  const scoreStates: { frame: number; score: number }[] = [
    { frame: 0, score: 0 },
  ];
  let pending = 0;
  for (const e of sim.scoreEvents) {
    pending++;
    if (pending >= 4 || e.label !== "+10") {
      const last = scoreStates[scoreStates.length - 1];
      if (last.frame === e.frame) last.score = e.score;
      else scoreStates.push({ frame: e.frame, score: e.score });
      pending = 0;
    }
  }
  scoreStates.forEach((s, i) => {
    const next = scoreStates[i + 1]?.frame ?? total;
    const id = `pmS${i}`;
    const stops: { frame: number; style: string }[] = [];
    if (i === 0) {
      if (scoreStates.length > 1)
        stops.push({ frame: next, style: "opacity:0" });
      css.push(...stateKeyframes(id, total, "opacity:1", stops, options));
    } else {
      stops.push(
        { frame: s.frame, style: "opacity:1" },
        { frame: next, style: "opacity:0" },
      );
      css.push(...stateKeyframes(id, total, "opacity:0", stops, options));
    }
    body.push(
      `<text class="pmHud pmScore ${id}" style="opacity:${i === 0 ? 1 : 0}" x="4" y="-9">SCORE ${String(s.score).padStart(6, "0")}</text>`,
    );
  });
  body.push(
    `<text class="pmHud pmTitle" x="${(board.w * sizeCell).toFixed(1)}" y="-9" text-anchor="end">PAC-MAN</text>`,
  );

  // 吃幽灵 / 能量豆时飘字。
  const pops = sim.scoreEvents.filter((e) => e.label !== "+10");
  pops.slice(0, 10).forEach((e, i) => {
    const id = `pmPop${i}`;
    const start = Math.max(1, e.frame);
    const end = Math.min(total, start + 9);
    css.push(
      ...stateKeyframes(
        id,
        total,
        "opacity:0",
        [
          { frame: start, style: "opacity:1" },
          { frame: end, style: "opacity:0" },
        ],
        options,
      ),
    );
    body.push(
      `<text class="pmPop ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${(e.y * sizeCell - 1).toFixed(1)}" text-anchor="middle">${e.label}</text>`,
    );
  });

  return buildArcadeSvg({
    context,
    options,
    name: "pacman",
    css,
    body,
  });
};

export const pacmanRenderer: Renderer = {
  name: "pacman",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return pacSvg(context, options, board);
  },
};
