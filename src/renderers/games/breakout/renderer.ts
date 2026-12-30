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
import { simulateBreakout } from "./core";

const center = (cell: number, i: number) => i * cell + cell / 2;

const breakoutSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const { sizeCell } = options.drawOptions;
  const sim = simulateBreakout(board);
  const total = sim.totalFrames;
  const dur = durationMs(options, total);
  const paddleYpx = sim.paddleY * sizeCell;
  const css: string[] = [
    `.cv{fill:var(--g0);opacity:0}`,
    `.bx{opacity:0}`,
    `.bkFrame{fill:none;stroke:#f97316;stroke-width:1.3;stroke-dasharray:2 4;stroke-linecap:round;opacity:.55}`,
    `.bkHud{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;letter-spacing:1px}`,
    `.bkScore{fill:#ea580c}`,
    `.bkTitle{fill:#dc2626}`,
    `.bkPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:700;fill:#fb923c;stroke:#7c2d12;stroke-width:.35;paint-order:stroke}`,
    `.bkMiss{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;fill:#ef4444;letter-spacing:1px}`,
    `.bkBall{fill:#fff7ed;stroke:#f97316;stroke-width:1}`,
    `.bkShine{fill:#fed7aa}`,
    `.bkGlow{fill:none;stroke:#fb923c;stroke-width:.7;opacity:.55;animation:bkPulse .55s ease-in-out infinite alternate}`,
    `@keyframes bkPulse{to{opacity:.1}}`,
    `.bkPaddle{fill:#f97316;stroke:#fff7ed;stroke-width:.8}`,
    `.bkStripe{fill:#ffedd5;opacity:.8}`,
    `.bkSpark{fill:#fde68a;opacity:0}`,
  ];
  const body: string[] = [
    h("rect", {
      class: "bkFrame",
      x: -6,
      y: -6,
      width: (board.w * sizeCell + 12).toFixed(1),
      height: (paddleYpx + 12).toFixed(1),
      rx: 10,
    }),
  ];

  // 砖块受击后逐级变暗，0 级盖成空白色；首次命中前完全隐藏。
  sim.hits.forEach((hit, i) => {
    const id = `bkH${i}`;
    const m = (sizeCell - options.drawOptions.sizeDot) / 2;
    const rx =
      options.drawOptions.sizeDotBorderRadius ||
      Math.min(3, options.drawOptions.sizeDot * 0.2);
    body.push(
      h("rect", {
        class: `g l${hit.to} bx ${id}`,
        style: "opacity:0",
        x: (hit.x * sizeCell + m).toFixed(1),
        y: (hit.y * sizeCell + m).toFixed(1),
        width: options.drawOptions.sizeDot,
        height: options.drawOptions.sizeDot,
        rx,
      }),
    );
    css.push(
      ...stateKeyframes(
        id,
        total,
        "opacity:0",
        [{ frame: hit.frame, style: "opacity:1" }],
        options,
      ),
    );
  });

  // 命中火花：只抽样一部分，避免 SVG 体积随命中次数线性膨胀。
  const sparkStep = Math.max(1, Math.ceil(sim.hits.length / 36));
  sim.hits
    .filter((_, i) => i % sparkStep === 0)
    .forEach((hit, i) => {
      const id = `bkS${i}`;
      const start = hit.frame;
      css.push(
        ...stateKeyframes(
          id,
          total,
          "opacity:0",
          [
            { frame: start, style: "opacity:1" },
            { frame: Math.min(total, start + 3), style: "opacity:0" },
          ],
          options,
        ),
      );
      body.push(
        `<g class="bkSpark ${id}" style="opacity:0"><circle cx="${center(sizeCell, hit.x).toFixed(1)}" cy="${center(sizeCell, hit.y).toFixed(1)}" r="4.2" fill="none" stroke="#fde68a" stroke-width="1"/><circle cx="${center(sizeCell, hit.x).toFixed(1)}" cy="${center(sizeCell, hit.y).toFixed(1)}" r="1.6" fill="#fde68a"/></g>`,
      );
    });

  // 弹球：位置逐帧关键帧 + 光晕与高光。
  const firstBall = sim.ball[0];
  const ballInitial = `translate(${center(sizeCell, firstBall.x).toFixed(1)}px,${center(sizeCell, firstBall.y).toFixed(1)}px)`;
  const ballStops = sim.ball
    .filter((p) => p.frame > 0)
    .map((p) => ({
      frame: p.frame,
      style: `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px)`,
    }));
  css.push(
    motionKeyframes("bkBallT", total, `transform:${ballInitial}`, ballStops),
    animationRule("bkBallT", dur),
  );
  const br = Math.max(2.6, sim.ballRadius * sizeCell);
  body.push(
    `<g class="bkBallT" style="transform:${ballInitial}"><circle class="bkGlow" r="${(br + 1.8).toFixed(1)}"/><circle class="bkBall" r="${br.toFixed(1)}"/><circle class="bkShine" cx="${(-br * 0.3).toFixed(1)}" cy="${(-br * 0.3).toFixed(1)}" r="${(br * 0.3).toFixed(1)}"/></g>`,
  );

  // 挡板：横向跟踪球，位于网格下方。
  const firstPaddle = sim.paddle[0];
  const paddleInitial = `translate(${center(sizeCell, firstPaddle.x).toFixed(1)}px,${paddleYpx.toFixed(1)}px)`;
  const paddleStops = sim.paddle
    .filter((p) => p.frame > 0)
    .map((p) => ({
      frame: p.frame,
      style: `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${paddleYpx.toFixed(1)}px)`,
    }));
  css.push(
    motionKeyframes("bkPadT", total, `transform:${paddleInitial}`, paddleStops),
    animationRule("bkPadT", dur),
  );
  const halfW = (sim.paddleWidth * sizeCell) / 2;
  body.push(
    `<g class="bkPadT" style="transform:${paddleInitial}"><rect class="bkPaddle" x="${(-halfW).toFixed(1)}" y="-2.8" width="${(halfW * 2).toFixed(1)}" height="5.6" rx="2.8"/><rect class="bkStripe" x="${(-halfW + 5).toFixed(1)}" y="-1" width="${(halfW * 2 - 10).toFixed(1)}" height="1.4" rx=".7"/></g>`,
  );

  // 分数 HUD：每 4 次命中或消砖时切换。
  const scoreStates: { frame: number; score: number }[] = [
    { frame: 0, score: 0 },
  ];
  let pending = 0;
  for (const e of sim.scoreEvents) {
    pending++;
    if (pending >= 4 || e.cleared) {
      const last = scoreStates[scoreStates.length - 1];
      if (last.frame === e.frame) last.score = e.score;
      else scoreStates.push({ frame: e.frame, score: e.score });
      pending = 0;
    }
  }
  scoreStates.forEach((s, i) => {
    const next = scoreStates[i + 1]?.frame ?? total;
    const id = `bkScore${i}`;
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
      `<text class="bkHud bkScore ${id}" style="opacity:${i === 0 ? 1 : 0}" x="4" y="-9">SCORE ${String(s.score).padStart(6, "0")}</text>`,
    );
  });
  body.push(
    `<text class="bkHud bkTitle" x="${(board.w * sizeCell).toFixed(1)}" y="-9" text-anchor="end">BREAKOUT ×${sim.hitsCount}</text>`,
  );

  // 消砖飘分。
  const cleared = sim.scoreEvents.filter((e) => e.cleared);
  const popStep = Math.max(1, Math.ceil(cleared.length / 20));
  cleared
    .filter((_, i) => i % popStep === 0)
    .forEach((e, i) => {
      const id = `bkPop${i}`;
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
        `<text class="bkPop ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${(e.y * sizeCell - 1).toFixed(1)}" text-anchor="middle">+${e.points}</text>`,
      );
    });

  // 漏球提示。
  sim.misses.slice(0, 6).forEach((miss, i) => {
    const id = `bkMiss${i}`;
    const start = Math.max(1, miss.frame);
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
      `<text class="bkMiss ${id}" style="opacity:0" x="${center(sizeCell, board.w / 2).toFixed(1)}" y="${(paddleYpx - 9).toFixed(1)}" text-anchor="middle">MISS</text>`,
    );
  });

  return buildArcadeSvg({ context, options, name: "breakout", css, body });
};

export const breakoutRenderer: Renderer = {
  name: "breakout",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return breakoutSvg(context, options, board);
  },
};
