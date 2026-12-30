import { h } from "../../../render/xml-utils";
import type { RenderContext, RenderOptions, Renderer } from "../../types";
import {
  animationRule,
  boardOf,
  buildArcadeSvg,
  coverRect,
  durationMs,
  hexMix,
  motionKeyframes,
  stateKeyframes,
} from "../shared";
import { simulateSnake } from "./core";

const center = (cell: number, i: number) => i * cell + cell / 2;

const snakeSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const { sizeCell, sizeDot } = options.drawOptions;
  const sim = simulateSnake(board);
  const total = sim.totalFrames;
  const dur = durationMs(options, total);
  const css: string[] = [
    `.cv{fill:var(--g0);opacity:0}`,
    `.snFrame{fill:none;stroke:#22d3ee;stroke-width:1.3;stroke-dasharray:1 5;stroke-linecap:round;opacity:.55}`,
    `.snHud{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;letter-spacing:1px}`,
    `.snScore{fill:#0e7490}`,
    `.snTitle{fill:#0891b2}`,
    `.snPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:700;fill:#fbbf24;stroke:#78350f;stroke-width:.35;paint-order:stroke}`,
    `.snGlint{fill:#ffffff;opacity:.65;animation:snTwinkle 1.1s ease-in-out infinite alternate}`,
    `.snGlint.g1{animation-delay:-.28s}.snGlint.g2{animation-delay:-.55s}.snGlint.g3{animation-delay:-.82s}`,
    `@keyframes snTwinkle{from{opacity:.2}to{opacity:.8}}`,
    `.snSeg{stroke:#083344;stroke-width:1.2}`,
    `.snEye{fill:#fff}`,
    `.snPupil{fill:#083344}`,
    `.snTongue{fill:none;stroke:#ff4d8d;stroke-width:1.15;stroke-linecap:round;transform-origin:0 0;animation:snFlick .5s steps(2) infinite alternate}`,
    `@keyframes snFlick{from{transform:scaleX(.55)}to{transform:scaleX(1)}}`,
    `.snDigest{fill:#fde68a;stroke:#f59e0b;stroke-width:.6}`,
  ];
  const body: string[] = [
    h("rect", {
      class: "snFrame",
      x: -5,
      y: -5,
      width: (board.w * sizeCell + 10).toFixed(1),
      height: (board.h * sizeCell + 10).toFixed(1),
      rx: 8,
    }),
  ];

  // 食物高光：未吃时像小糖果，被覆盖后随格子一起消失。
  for (const p of board.points) {
    if (p.level <= 0) continue;
    const r = p.level >= 4 ? 2.2 : 1.5;
    body.push(
      `<circle class="snGlint g${(p.x + p.y * 2) % 4}" cx="${center(sizeCell, p.x).toFixed(1)}" cy="${center(sizeCell, p.y).toFixed(1)}" r="${r}"/>`,
    );
  }

  // 吃掉的格子盖成空白色。
  sim.eaten.forEach((e, i) => {
    const cover = coverRect(
      `snC${i}`,
      e.x,
      e.y,
      e.level,
      e.frame,
      total,
      options,
    );
    body.push(cover.rect);
    css.push(...cover.css);
  });

  // 蛇身：按节渲染圆角方块，越靠近尾部颜色越深。
  const segCount = sim.segmentTracks.length;
  sim.segmentTracks.forEach((track, i) => {
    if (!track.length) return;
    const points = [...track].sort((a, b) => a.frame - b.frame);
    const first = points[0];
    const isHead = i === 0;
    const angleOf = (frame: number) => sim.headAngles.get(frame) ?? 0;
    const styleAt = (p: { frame: number; x: number; y: number }) =>
      isHead
        ? `translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px) rotate(${angleOf(p.frame).toFixed(1)}deg)`
        : `translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px)`;
    const initial = styleAt(first);
    const seenFrame = new Set<number>();
    const stops = points
      .filter((p) =>
        seenFrame.has(p.frame) ? false : (seenFrame.add(p.frame), true),
      )
      .filter((p) => p.frame > 0)
      .map((p) => ({ frame: p.frame, style: `transform:${styleAt(p)}` }));
    const trackId = `snT${i}`;
    css.push(
      motionKeyframes(trackId, total, `transform:${initial}`, stops),
      animationRule(trackId, dur),
    );
    const t = segCount > 1 ? i / (segCount - 1) : 0;
    const color = isHead ? "#a5f3fc" : hexMix("#22d3ee", "#0e7490", t);
    const size = isHead ? sizeDot : sizeDot * (1 - 0.1 * t);
    const rect = h("rect", {
      class: "snSeg",
      x: (-size / 2).toFixed(1),
      y: (-size / 2).toFixed(1),
      width: size.toFixed(1),
      height: size.toFixed(1),
      rx: isHead ? (size / 2).toFixed(1) : 4,
      fill: color,
    });
    let inner = rect;
    if (isHead) {
      inner += `<circle class="snEye" cx="2.1" cy="-2.9" r="1.55"/><circle class="snEye" cx="2.1" cy="2.9" r="1.55"/><circle class="snPupil" cx="2.8" cy="-2.9" r=".78"/><circle class="snPupil" cx="2.8" cy="2.9" r=".78"/><path class="snTongue" d="M5.4 0H9.3L11.4 -1.9M9.3 0L11.4 1.9"/>`;
    }
    if (first.frame > 0) {
      const opId = `snIn${i}`;
      css.push(
        ...stateKeyframes(
          opId,
          total,
          "opacity:0",
          [{ frame: first.frame, style: "opacity:1" }],
          options,
        ),
      );
      body.push(
        `<g class="${trackId}" style="transform:${initial}"><g class="${opId}" style="opacity:0">${inner}</g></g>`,
      );
    } else {
      body.push(
        `<g class="${trackId}" style="transform:${initial}">${inner}</g>`,
      );
    }
  });

  // 消化鼓包：合并成单条轨道，任何时候只追踪最新一次进食。
  if (sim.digestTrack.length && sim.digestWindows.length) {
    const first = sim.digestTrack[0];
    const initial = `translate(${center(sizeCell, first.x).toFixed(1)}px,${center(sizeCell, first.y).toFixed(1)}px)`;
    const stops = sim.digestTrack
      .filter((p) => p.frame > first.frame)
      .map((p) => ({
        frame: p.frame,
        style: `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px)`,
      }));
    const trackId = "snDgT";
    const opId = "snDgO";
    const opStops = sim.digestWindows.flatMap((w) => [
      { frame: w.start, style: "opacity:.9" },
      { frame: Math.min(total, w.end + 1), style: "opacity:0" },
    ]);
    css.push(
      motionKeyframes(trackId, total, `transform:${initial}`, stops),
      animationRule(trackId, dur),
      ...stateKeyframes(opId, total, "opacity:0", opStops, options),
    );
    body.push(
      `<g class="${opId}" style="opacity:0"><g class="${trackId}" style="transform:${initial}"><circle class="snDigest" r="4.6"/></g></g>`,
    );
  }

  // 分数 HUD。
  const scoreStates: { frame: number; score: number }[] = [
    { frame: 0, score: 0 },
  ];
  let pending = 0;
  for (const e of sim.scoreEvents) {
    pending++;
    if (pending >= 3) {
      const last = scoreStates[scoreStates.length - 1];
      if (last.frame === e.frame) last.score = e.score;
      else scoreStates.push({ frame: e.frame, score: e.score });
      pending = 0;
    }
  }
  scoreStates.forEach((s, i) => {
    const next = scoreStates[i + 1]?.frame ?? total;
    const id = `snS${i}`;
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
      `<text class="snHud snScore ${id}" style="opacity:${i === 0 ? 1 : 0}" x="4" y="-9">SCORE ${String(s.score).padStart(6, "0")}</text>`,
    );
  });
  body.push(
    `<text class="snHud snTitle" x="${(board.w * sizeCell).toFixed(1)}" y="-9" text-anchor="end">SNAKE ×${sim.length}</text>`,
  );

  // 吃食飘字，控制在 24 个以内以保持体积。
  const step = Math.max(1, Math.ceil(sim.scoreEvents.length / 24));
  sim.scoreEvents
    .filter((_, i) => i % step === 0)
    .forEach((e, i) => {
      const id = `snPop${i}`;
      const start = Math.max(1, e.frame);
      const end = Math.min(total, start + 7);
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
        `<text class="snPop ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${(e.y * sizeCell - 1).toFixed(1)}" text-anchor="middle">${e.label}</text>`,
      );
    });

  return buildArcadeSvg({ context, options, name: "snake", css, body });
};

export const arcadeSnakeRenderer: Renderer = {
  name: "snake",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return snakeSvg(context, options, board);
  },
};
