import { h } from "../../../render/xml-utils";
import type { RenderContext, RenderOptions, Renderer } from "../../types";
import {
  animationRule,
  boardOf,
  buildArcadeSvg,
  durationMs,
  motionKeyframes,
  stateKeyframes,
} from "../shared";
import { simulateMinesweeper } from "./core";

const center = (cell: number, i: number) => i * cell + cell / 2;
const keyOf = (x: number, y: number) => `${x}:${y}`;

const minesweeperSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const { sizeCell, sizeDot } = options.drawOptions;
  const sim = simulateMinesweeper(board);
  const total = sim.totalFrames;
  const dur = durationMs(options, total);
  const m = (sizeCell - sizeDot) / 2;
  const rx =
    options.drawOptions.sizeDotBorderRadius ||
    Math.min(3, options.drawOptions.sizeDot * 0.2);
  const css: string[] = [
    `.msFrame{fill:none;stroke:#64748b;stroke-width:1.4;opacity:.7}`,
    `.msRivet{fill:#94a3b8;opacity:.8}`,
    `.msHud{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;letter-spacing:1px}`,
    `.msScore{fill:#0d9488}`,
    `.msMines{fill:#dc2626}`,
    `.msTitle{fill:#2563eb}`,
    `.msPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:700;fill:#f59e0b;stroke:#78350f;stroke-width:.35;paint-order:stroke}`,
    `.msC{fill:var(--g0);stroke:#64748b;stroke-opacity:.55;stroke-width:.9}`,
    `.msNum{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:800;stroke:#0f172a;stroke-width:1.8;paint-order:stroke;stroke-linejoin:round}`,
    `.msN1{fill:#93c5fd}.msN2{fill:#86efac}.msN3{fill:#fca5a5}.msN4{fill:#d8b4fe}`,
    `.msN5{fill:#fdba74}.msN6{fill:#67e8f9}.msN7{fill:#e2e8f0}.msN8{fill:#cbd5e1}`,
    `.msPole{fill:none;stroke:#475569;stroke-width:1;stroke-linecap:round}`,
    `.msFlag{fill:#ef4444;stroke:#7f1d1d;stroke-width:.6}`,
    `.msBase{fill:none;stroke:#334155;stroke-width:1.2;stroke-linecap:round}`,
    `.msCursor{fill:none;stroke:#f59e0b;stroke-width:1.5;animation:msPulse .45s ease-in-out infinite alternate}`,
    `.msCross{fill:none;stroke:#fbbf24;stroke-width:1;stroke-linecap:round}`,
    `@keyframes msPulse{from{opacity:.55}to{opacity:1}}`,
  ];
  const body: string[] = [
    h("rect", {
      class: "msFrame",
      x: -5,
      y: -5,
      width: (board.w * sizeCell + 10).toFixed(1),
      height: (board.h * sizeCell + 10).toFixed(1),
      rx: 4,
    }),
    `<circle class="msRivet" cx="-1.5" cy="-1.5" r="1.4"/><circle class="msRivet" cx="${(board.w * sizeCell + 1.5).toFixed(1)}" cy="-1.5" r="1.4"/><circle class="msRivet" cx="-1.5" cy="${(board.h * sizeCell + 1.5).toFixed(1)}" r="1.4"/><circle class="msRivet" cx="${(board.w * sizeCell + 1.5).toFixed(1)}" cy="${(board.h * sizeCell + 1.5).toFixed(1)}" r="1.4"/>`,
  ];

  const revealFrameOf = new Map<string, number>();
  for (const r of sim.reveals) revealFrameOf.set(keyOf(r.x, r.y), r.frame);
  const coverGroups = new Map<number, string[]>();
  const steadyCovers: string[] = [];
  for (const p of board.points) {
    const rect = h("rect", {
      class: "msC",
      x: (p.x * sizeCell + m).toFixed(1),
      y: (p.y * sizeCell + m).toFixed(1),
      width: sizeDot,
      height: sizeDot,
      rx,
    });
    const frame = revealFrameOf.get(keyOf(p.x, p.y));
    if (frame === undefined) {
      steadyCovers.push(rect);
    } else {
      const group = coverGroups.get(frame) ?? [];
      group.push(rect);
      coverGroups.set(frame, group);
    }
  }
  const coverFrames = Array.from(coverGroups.keys()).sort((a, b) => a - b);
  let coverCssIndex = 0;
  coverFrames.forEach((frame) => {
    const rects = coverGroups.get(frame)!;
    if (frame === 0) {
      body.push(`<g style="opacity:0">${rects.join("")}</g>`);
      return;
    }
    const id = `msCv${coverCssIndex++}`;
    css.push(
      ...stateKeyframes(
        id,
        total,
        "opacity:1",
        [{ frame, style: "opacity:0" }],
        options,
      ),
    );
    body.push(`<g class="${id}" style="opacity:1">${rects.join("")}</g>`);
  });
  if (steadyCovers.length) body.push(`<g>${steadyCovers.join("")}</g>`);

  // 数字按翻开帧分组，用一组透明度关键帧控制整片出现。
  const numberGroups = new Map<number, string[]>();
  for (const r of sim.reveals) {
    if (r.number <= 0) continue;
    const text = `<text class="msNum msN${r.number}" x="${center(sizeCell, r.x).toFixed(1)}" y="${(center(sizeCell, r.y) + 2.9).toFixed(1)}" text-anchor="middle">${r.number}</text>`;
    const group = numberGroups.get(r.frame) ?? [];
    group.push(text);
    numberGroups.set(r.frame, group);
  }
  const numberFrames = Array.from(numberGroups.keys()).sort((a, b) => a - b);
  let numberCssIndex = 0;
  numberFrames.forEach((frame) => {
    const texts = numberGroups.get(frame)!;
    if (frame === 0) {
      body.push(`<g style="opacity:1">${texts.join("")}</g>`);
      return;
    }
    const id = `msNv${numberCssIndex++}`;
    css.push(
      ...stateKeyframes(
        id,
        total,
        "opacity:0",
        [{ frame, style: "opacity:1" }],
        options,
      ),
    );
    body.push(`<g class="${id}" style="opacity:0">${texts.join("")}</g>`);
  });

  // 小旗标在雷格上，按放置帧出现。
  sim.flags.forEach((flag, i) => {
    const id = `msFk${i}`;
    css.push(
      ...stateKeyframes(
        id,
        total,
        "opacity:0",
        [{ frame: flag.frame, style: "opacity:1" }],
        options,
      ),
    );
    body.push(
      `<g transform="translate(${center(sizeCell, flag.x).toFixed(1)},${center(sizeCell, flag.y).toFixed(1)})"><g class="${id}" style="opacity:0"><path class="msPole" d="M-1.4 4.2V-4.4"/><path class="msFlag" d="M-1.2 -4.5L4.5 -2.6L-1.2 -.7Z"/><path class="msBase" d="M-3.2 4.2H1.4"/></g></g>`,
    );
  });

  // 光标：按操作顺序在格子间移动。
  const firstCursor = sim.cursor[0];
  const cursorInitial = `translate(${center(sizeCell, firstCursor.x).toFixed(1)}px,${center(sizeCell, firstCursor.y).toFixed(1)}px)`;
  const cursorStops = sim.cursor
    .filter((p) => p.frame > 0)
    .map((p) => ({
      frame: p.frame,
      style: `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px)`,
    }));
  css.push(
    motionKeyframes("msCurT", total, `transform:${cursorInitial}`, cursorStops),
    animationRule("msCurT", dur),
  );
  body.push(
    `<g class="msCurT" style="transform:${cursorInitial}"><rect class="msCursor" x="-6.2" y="-6.2" width="12.4" height="12.4" rx="2"/><path class="msCross" d="M-3.4 0H3.4M0 -3.4V3.4"/></g>`,
  );

  // 分数 HUD。
  const scoreStates: { frame: number; score: number }[] = [
    { frame: 0, score: 0 },
  ];
  const scoreStep = Math.max(1, Math.ceil(sim.scoreEvents.length / 22));
  sim.scoreEvents.forEach((e, i) => {
    const last = scoreStates[scoreStates.length - 1];
    if (i === 0) {
      last.score = e.score;
      return;
    }
    if (i % scoreStep !== 0) return;
    if (last.frame === e.frame) last.score = e.score;
    else scoreStates.push({ frame: e.frame, score: e.score });
  });
  if (sim.scoreEvents.length) {
    const finalEvent = sim.scoreEvents[sim.scoreEvents.length - 1];
    const last = scoreStates[scoreStates.length - 1];
    if (last.frame === finalEvent.frame) last.score = finalEvent.score;
    else if (last.score !== finalEvent.score)
      scoreStates.push({ frame: finalEvent.frame, score: finalEvent.score });
  }
  scoreStates.forEach((s, i) => {
    const next = scoreStates[i + 1]?.frame ?? total;
    const id = `msS${i}`;
    if (i === 0) {
      css.push(
        ...stateKeyframes(
          id,
          total,
          "opacity:1",
          scoreStates.length > 1 ? [{ frame: next, style: "opacity:0" }] : [],
          options,
        ),
      );
    } else {
      css.push(
        ...stateKeyframes(
          id,
          total,
          "opacity:0",
          [
            { frame: s.frame, style: "opacity:1" },
            { frame: next, style: "opacity:0" },
          ],
          options,
        ),
      );
    }
    body.push(
      `<text class="msHud msScore ${id}" style="opacity:${i === 0 ? 1 : 0}" x="4" y="-9">SCORE ${String(s.score).padStart(6, "0")}</text>`,
    );
  });

  // 剩余雷数计数器：每插一面旗减一。
  const mineStates: { frame: number; left: number }[] = [
    { frame: 0, left: sim.mineCount },
  ];
  const flagStep = Math.max(1, Math.ceil(sim.flags.length / 20));
  sim.flags.forEach((flag, i) => {
    if ((i + 1) % flagStep !== 0 && i !== sim.flags.length - 1) return;
    const last = mineStates[mineStates.length - 1];
    const left = sim.mineCount - (i + 1);
    if (last.frame === flag.frame) last.left = left;
    else mineStates.push({ frame: flag.frame, left });
  });
  mineStates.forEach((s, i) => {
    const next = mineStates[i + 1]?.frame ?? total;
    const id = `msM${i}`;
    if (i === 0) {
      css.push(
        ...stateKeyframes(
          id,
          total,
          "opacity:1",
          mineStates.length > 1 ? [{ frame: next, style: "opacity:0" }] : [],
          options,
        ),
      );
    } else {
      css.push(
        ...stateKeyframes(
          id,
          total,
          "opacity:0",
          [
            { frame: s.frame, style: "opacity:1" },
            { frame: next, style: "opacity:0" },
          ],
          options,
        ),
      );
    }
    body.push(
      `<text class="msHud msMines ${id}" style="opacity:${i === 0 ? 1 : 0}" x="${(board.w * sizeCell * 0.5).toFixed(1)}" y="-9" text-anchor="middle">MINES ${String(Math.max(0, s.left)).padStart(3, "0")}</text>`,
    );
  });
  body.push(
    `<text class="msHud msTitle" x="${(board.w * sizeCell).toFixed(1)}" y="-9" text-anchor="end">MINESWEEPER ×${sim.revealedCount}</text>`,
  );

  // 得分飘字。
  const popStep = Math.max(1, Math.ceil(sim.scoreEvents.length / 20));
  sim.scoreEvents
    .filter((_, i) => i % popStep === 0)
    .forEach((e, i) => {
      const id = `msPop${i}`;
      const start = Math.max(1, e.frame);
      const end = Math.min(total, start + 6);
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
        `<text class="msPop ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${(e.y * sizeCell - 1).toFixed(1)}" text-anchor="middle">+${e.points}</text>`,
      );
    });

  return buildArcadeSvg({
    context,
    options,
    name: "minesweeper",
    css,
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
