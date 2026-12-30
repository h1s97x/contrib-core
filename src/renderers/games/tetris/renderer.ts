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
import { simulateTetris, TETROMINO_COLORS } from "./core";

const center = (cell: number, i: number) => i * cell + cell / 2;

const tetrisSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const { sizeCell, sizeDot } = options.drawOptions;
  const sim = simulateTetris(board);
  const total = sim.totalFrames;
  const dur = durationMs(options, total);
  const css: string[] = [
    `.cv{fill:var(--g0);opacity:0}`,
    `.ttFrame{fill:none;stroke:#a855f7;stroke-width:1.3;stroke-dasharray:2 4;stroke-linecap:round;opacity:.55}`,
    `.ttHud{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;letter-spacing:1px}`,
    `.ttScore{fill:#7c3aed}`,
    `.ttTitle{fill:#db2777}`,
    `.ttPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:700;fill:#f59e0b;stroke:#78350f;stroke-width:.35;paint-order:stroke}`,
    `.ttFlash{fill:#fef08a}`,
    `.ttCell{stroke:#0f172a;stroke-width:.8;stroke-opacity:.55}`,
    `.ttShine{fill:#ffffff;opacity:.38}`,
  ];
  const body: string[] = [
    h("rect", {
      class: "ttFrame",
      x: -5,
      y: -5,
      width: (board.w * sizeCell + 10).toFixed(1),
      height: (board.h * sizeCell + 10).toFixed(1),
      rx: 8,
    }),
  ];

  const cellRect = (x: number, y: number, extraClass = "") =>
    h("rect", {
      class: `g l0${extraClass ? ` ${extraClass}` : ""}`,
      x: (x * sizeCell + (sizeCell - sizeDot) / 2).toFixed(1),
      y: (y * sizeCell + (sizeCell - sizeDot) / 2).toFixed(1),
      width: sizeDot,
      height: sizeDot,
      rx: options.drawOptions.sizeDotBorderRadius || Math.min(3, sizeDot * 0.2),
    });

  // 消除的贡献格：整次消除共用一个显隐轨道，盖成空白色。
  sim.clearEvents.forEach((event, eventIndex) => {
    const contribs = event.cells.filter((c) => c.kind === "contribution");
    if (!contribs.length) return;
    const id = `ttCov${eventIndex}`;
    css.push(
      ...stateKeyframes(
        id,
        total,
        "opacity:0",
        [{ frame: event.frame, style: "opacity:1" }],
        options,
      ),
    );
    const rects = contribs.map((c) => cellRect(c.x, c.y, "ttCov")).join("");
    body.push(`<g class="${id}" style="opacity:0">${rects}</g>`);
  });

  // 落下的方块：4 格各自带逐帧位移轨道与显隐轨道，落定后被消除或结尾淡出。
  const cellSize = sizeDot;
  const half = cellSize / 2;
  sim.pieces.forEach((piece, pi) => {
    const color = TETROMINO_COLORS[piece.kind];
    piece.tracks.forEach((track, ci) => {
      if (!track.length || piece.lost[ci]) return;
      const visiblePoint = track.find((p) => p.y >= 0);
      if (!visiblePoint) return;
      const first = track[0];
      const initial = `translate(${center(sizeCell, first.x).toFixed(1)}px,${center(sizeCell, first.y).toFixed(1)}px)`;
      const stops = track.slice(1).map((p) => ({
        frame: p.frame,
        style: `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px)`,
      }));
      const trackId = `ttT${pi}_${ci}`;
      css.push(
        motionKeyframes(trackId, total, `transform:${initial}`, stops),
        animationRule(trackId, dur),
      );

      const visibleFrom = Math.max(1, visiblePoint.frame);
      const visId = `ttV${pi}_${ci}`;
      const clearedFrame = piece.clearedFrames[ci];
      const visStops: { frame: number; style: string }[] = [
        { frame: visibleFrom, style: "opacity:1" },
      ];
      if (clearedFrame !== null) {
        visStops.push({ frame: clearedFrame, style: "opacity:0" });
      } else {
        const start = sim.fadeStart;
        for (let k = 1; k <= 4; k++) {
          const frame = Math.min(total, start + k * 2);
          visStops.push({
            frame,
            style: `opacity:${Math.max(0, 1 - k * 0.25).toFixed(2)}`,
          });
        }
        if (visStops.length && Math.min(total, start + 8) < total)
          visStops.push({ frame: total, style: "opacity:0" });
      }
      css.push(...stateKeyframes(visId, total, "opacity:0", visStops, options));
      body.push(
        `<g class="${trackId}" style="transform:${initial}"><g class="${visId}" style="opacity:0"><rect class="ttCell" x="${(-half).toFixed(1)}" y="${(-half).toFixed(1)}" width="${cellSize}" height="${cellSize}" rx="2.6" fill="${color}"/><rect class="ttShine" x="${(-half + 1.8).toFixed(1)}" y="${(-half + 1.6).toFixed(1)}" width="${(cellSize * 0.34).toFixed(1)}" height="1.4" rx=".7"/></g></g>`,
      );
    });
  });

  // 判定行闪烁：每条消除区间一抹亮色，2 帧后露出空白色。
  let flashCount = 0;
  for (const event of sim.clearEvents) {
    for (const run of event.runs) {
      if (flashCount >= 44) break;
      const id = `ttF${flashCount++}`;
      const start = event.frame;
      css.push(
        ...stateKeyframes(
          id,
          total,
          "opacity:0",
          [
            { frame: start, style: "opacity:.85" },
            { frame: Math.min(total, start + 2), style: "opacity:0" },
          ],
          options,
        ),
      );
      body.push(
        h("rect", {
          class: `ttFlash ${id}`,
          style: "opacity:0",
          x: (run.from * sizeCell + 1).toFixed(1),
          y: (run.y * sizeCell + 1).toFixed(1),
          width: ((run.to - run.from + 1) * sizeCell - 2).toFixed(1),
          height: (sizeCell - 2).toFixed(1),
          rx: 2.5,
        }),
      );
    }
  }

  // 分数 HUD：每次消除切一帧，事件太多时抽样。
  const step = Math.max(1, Math.ceil(sim.scoreEvents.length / 22));
  const sampled = sim.scoreEvents.filter((_, i) => i % step === 0);
  const scoreStates: { frame: number; score: number }[] = [
    { frame: 0, score: 0 },
  ];
  for (const e of sampled) {
    const last = scoreStates[scoreStates.length - 1];
    if (last.frame === e.frame) last.score = e.score;
    else scoreStates.push({ frame: e.frame, score: e.score });
  }
  scoreStates.forEach((s, i) => {
    const next = scoreStates[i + 1]?.frame ?? total;
    const id = `ttS${i}`;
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
      `<text class="ttHud ttScore ${id}" style="opacity:${i === 0 ? 1 : 0}" x="4" y="-9">SCORE ${String(s.score).padStart(6, "0")}</text>`,
    );
  });
  body.push(
    `<text class="ttHud ttTitle" x="${(board.w * sizeCell).toFixed(1)}" y="-9" text-anchor="end">TETRIS ×${sim.pieceCount}</text>`,
  );

  // 消除得分飘字。
  const popEvents = sim.scoreEvents
    .filter((_, i) => i % step === 0)
    .slice(0, 20);
  popEvents.forEach((e, i) => {
    const id = `ttPop${i}`;
    const start = Math.max(1, e.frame);
    const end = Math.min(total, start + 8);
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
      `<text class="ttPop ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${(e.y * sizeCell - 1).toFixed(1)}" text-anchor="middle">+${e.points}</text>`,
    );
  });

  return buildArcadeSvg({ context, options, name: "tetris", css, body });
};

export const tetrisRenderer: Renderer = {
  name: "tetris",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return tetrisSvg(context, options, board);
  },
};
