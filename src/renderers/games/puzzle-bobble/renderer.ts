import { h } from "../../../render/xml-utils";
import type { RenderContext, RenderOptions, Renderer } from "../../types";
import {
  animationRule,
  boardOf,
  buildArcadeSvg,
  coverRect,
  durationMs,
  motionKeyframes,
  stateKeyframes,
} from "../shared";
import { simulatePuzzleBobble } from "./core";

const center = (cell: number, i: number) => i * cell + cell / 2;

const colorClass = (level: number) => `c${Math.max(1, Math.min(4, level))}`;

const puzzleBobbleSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const { sizeCell } = options.drawOptions;
  const sim = simulatePuzzleBobble(board);
  const total = sim.totalFrames;
  const dur = durationMs(options, total);
  const css: string[] = [
    `.cv{fill:var(--g0);opacity:0}`,
    `.pbFrame{fill:none;stroke:#a855f7;stroke-width:1.3;stroke-dasharray:1.5 3.5;stroke-linecap:round;opacity:.6}`,
    `.pbHud{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;letter-spacing:1px}`,
    `.pbScore{fill:#be185d}`,
    `.pbShots{fill:#0e7490}`,
    `.pbTitle{fill:#7c3aed}`,
    `.pbPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:700;fill:#fbbf24;stroke:#701a75;stroke-width:.35;paint-order:stroke}`,
    `.pbDropLbl{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:7px;font-weight:700;fill:#f9a8d4;stroke:#831843;stroke-width:.35;paint-order:stroke}`,
    `.pbB{stroke:#1e1b4b;stroke-width:.65;stroke-opacity:.55}`,
    `.pbB.c1{fill:#38bdf8}.pbB.c2{fill:#a78bfa}.pbB.c3{fill:#fbbf24}.pbB.c4{fill:#fb7185}`,
    `.pbHi{fill:#ffffff;opacity:.6;animation:pbTwinkle 1.1s ease-in-out infinite alternate}`,
    `@keyframes pbTwinkle{from{opacity:.28}to{opacity:.78}}`,
    `.pbRing{fill:none;stroke:#ffffff;stroke-width:1.35;stroke-dasharray:3 2.2;stroke-linecap:round}`,
    `.pbSpark{fill:#fef08a;stroke:#f59e0b;stroke-width:.5}`,
    `.pbBase{fill:#0f766e;stroke:#134e4a;stroke-width:.7}`,
    `.pbTank{fill:#14b8a6;stroke:#134e4a;stroke-width:.6}`,
    `.pbBarrel{fill:#fbbf24;stroke:#92400e;stroke-width:.7}`,
    `.pbMouth{fill:#f472b6;stroke:#831843;stroke-width:.6}`,
    `.pbMouthHi{fill:#ffffff;opacity:.75}`,
    `.pbFin{fill:#0d9488;stroke:#134e4a;stroke-width:.55}`,
    `.pbWheel{fill:#1e293b;stroke:#0f172a;stroke-width:.6}`,
    `.pbIdle{animation:pbIdle .6s ease-in-out infinite alternate}`,
    `@keyframes pbIdle{from{transform:translateY(-.5px)}to{transform:translateY(.6px)}}`,
  ];
  const body: string[] = [
    h("rect", {
      class: "pbFrame",
      x: -6,
      y: -6,
      width: (board.w * sizeCell + 12).toFixed(1),
      height: (board.h * sizeCell + 12).toFixed(1),
      rx: 10,
    }),
  ];

  // 顶部泡泡场：每个贡献格是一颗彩色泡泡。
  for (const b of sim.bubbles) {
    const cx = center(sizeCell, b.x).toFixed(1);
    const cy = center(sizeCell, b.y).toFixed(1);
    const cls = colorClass(b.level);
    body.push(
      `<g transform="translate(${cx},${cy})"><circle class="pbB ${cls}" r="${b.level >= 4 ? 5.7 : 5.4}"/><circle class="pbHi" cx="-1.7" cy="-1.9" r="${b.level >= 4 ? 1.5 : 1.3}"/></g>`,
    );
  }

  // 飞行的泡泡：沿瞄准列从炮口升到目标泡泡。
  sim.shots.forEach((s, i) => {
    const first = s.track[0];
    const initial = `translate(${center(sizeCell, first.x).toFixed(1)}px,${center(sizeCell, first.y).toFixed(1)}px)`;
    const stops = s.track
      .filter((p) => p.frame > first.frame)
      .map((p) => ({
        frame: p.frame,
        style: `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px)`,
      }));
    const trackId = `pbST${i}`;
    const visId = `pbSV${i}`;
    css.push(
      motionKeyframes(trackId, total, `transform:${initial}`, stops),
      animationRule(trackId, dur),
      ...stateKeyframes(
        visId,
        total,
        "opacity:0",
        [
          { frame: s.spawnFrame, style: "opacity:1" },
          { frame: s.endFrame, style: "opacity:0" },
        ],
        options,
      ),
    );
    body.push(
      `<g class="${trackId}" style="transform:${initial}"><g class="${visId}" style="opacity:0"><circle class="pbB ${colorClass(s.color)}" r="4.6"/><circle class="pbHi" cx="-1.4" cy="-1.6" r="1.2"/></g></g>`,
    );
  });

  // 消掉的泡泡格盖成空白色，遮住原泡泡与贡献格。
  sim.cleared.forEach((c, i) => {
    const cover = coverRect(
      `pbC${i}`,
      c.x,
      c.y,
      c.level,
      c.frame,
      total,
      options,
    );
    body.push(cover.rect);
    css.push(...cover.css);
  });

  // 掉落的悬空泡泡：只抽样画下落动画。
  if (sim.drops.length) {
    const step = Math.max(1, Math.ceil(sim.drops.length / 26));
    sim.drops
      .filter((_, i) => i % step === 0)
      .forEach((d, i) => {
        const startX = center(sizeCell, d.x);
        const startY = center(sizeCell, d.y);
        const initial = `translate(${startX.toFixed(1)}px,${startY.toFixed(1)}px)`;
        const stops: { frame: number; style: string }[] = [];
        for (let k = 1; k <= 8; k++) {
          const t = k / 8;
          const x = startX + Math.sin(k * 0.9) * 1.8;
          const y = startY + t * 3.4 * sizeCell;
          stops.push({
            frame: d.frame + k,
            style: `transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`,
          });
        }
        const trackId = `pbDT${i}`;
        const visId = `pbDV${i}`;
        css.push(
          motionKeyframes(trackId, total, `transform:${initial}`, stops),
          animationRule(trackId, dur),
          ...stateKeyframes(
            visId,
            total,
            "opacity:0",
            [
              { frame: d.frame, style: "opacity:1" },
              { frame: Math.min(total, d.frame + 8), style: "opacity:0" },
            ],
            options,
          ),
        );
        body.push(
          `<g class="${trackId}" style="transform:${initial}"><g class="${visId}" style="opacity:0"><circle class="pbB ${colorClass(d.level)}" r="4.1"/><circle class="pbHi" cx="-1.2" cy="-1.4" r="1"/></g></g>`,
        );
      });
  }

  // 爆裂圆环：命中帧在目标泡泡位置闪一下。
  const burstStep = Math.max(1, Math.ceil(sim.shots.length / 32));
  sim.shots
    .filter((_, i) => i % burstStep === 0)
    .forEach((s, i) => {
      const id = `pbBurst${i}`;
      const end = Math.min(total, s.endFrame + 4);
      css.push(
        ...stateKeyframes(
          id,
          total,
          "opacity:0",
          [
            { frame: s.endFrame, style: "opacity:1" },
            { frame: end, style: "opacity:0" },
          ],
          options,
        ),
      );
      body.push(
        `<g transform="translate(${center(sizeCell, s.targetX).toFixed(1)},${center(sizeCell, s.targetY).toFixed(1)})"><g class="${id}" style="opacity:0"><circle class="pbRing" r="7.2"/><circle class="pbSpark" r="2"/></g></g>`,
      );
    });

  // 底部泡泡炮台：追踪目标列左右滑动。
  const shooterY = (board.h + 0.62) * sizeCell;
  const firstShooter = sim.shooter[0];
  const shooterInitial = `translate(${center(sizeCell, firstShooter.x).toFixed(1)}px,${shooterY.toFixed(1)}px)`;
  const shooterStops = sim.shooter
    .filter((p) => p.frame > 0)
    .map((p) => ({
      frame: p.frame,
      style: `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${shooterY.toFixed(1)}px)`,
    }));
  css.push(
    motionKeyframes(
      "pbShT",
      total,
      `transform:${shooterInitial}`,
      shooterStops,
    ),
    animationRule("pbShT", dur),
  );
  body.push(
    `<g class="pbShT" style="transform:${shooterInitial}"><g transform="scale(1.12)"><g class="pbIdle"><ellipse class="pbBase" cx="0" cy="4.6" rx="7.6" ry="2.9"/><path class="pbFin" d="M-7.4 -.4L-3.4 -1.2L-3.4 2.4Z"/><circle class="pbTank" cx="-4.4" cy="1.1" r="3"/><path class="pbBarrel" d="M-3.3 2.4L-1.7 -6.6L1.7 -6.6L3.3 2.4Z"/><circle class="pbMouth" cx="0" cy="-6.8" r="2.6"/><circle class="pbMouthHi" cx="-.9" cy="-7.7" r=".9"/><rect class="pbWheel" x="-5.6" y="4.2" width="11.2" height="3.8" rx="1.9"/></g></g></g>`,
  );

  // 分数 HUD。
  const scoreStates: { frame: number; score: number }[] = [
    { frame: 0, score: 0 },
  ];
  const step = Math.max(1, Math.ceil(sim.scoreEvents.length / 22));
  sim.scoreEvents.forEach((e, i) => {
    if (i % step !== 0) return;
    const last = scoreStates[scoreStates.length - 1];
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
    const id = `pbS${i}`;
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
      `<text class="pbHud pbScore ${id}" style="opacity:${i === 0 ? 1 : 0}" x="4" y="-9">SCORE ${String(s.score).padStart(6, "0")}</text>`,
    );
  });
  body.push(
    `<text class="pbHud pbShots" x="${(board.w * sizeCell * 0.5).toFixed(1)}" y="-9" text-anchor="middle">SHOTS ${String(sim.shots.length).padStart(2, "0")}</text>`,
    `<text class="pbHud pbTitle" x="${(board.w * sizeCell).toFixed(1)}" y="-9" text-anchor="end">PUZZLE BOBBLE ×${sim.clearedCount}</text>`,
  );

  // 得分飘字与掉落提示。
  const popStep = Math.max(1, Math.ceil(sim.scoreEvents.length / 18));
  sim.scoreEvents
    .filter((_, i) => i % popStep === 0)
    .forEach((e, i) => {
      const id = `pbPop${i}`;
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
        `<text class="pbPop ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${(e.y * sizeCell - 1).toFixed(1)}" text-anchor="middle">+${e.points}</text>`,
      );
    });
  const dropEvents = sim.scoreEvents.filter((e) => e.dropped > 0);
  const dropStep = Math.max(1, Math.ceil(dropEvents.length / 8));
  dropEvents
    .filter((_, i) => i % dropStep === 0)
    .forEach((e, i) => {
      const id = `pbDp${i}`;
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
        `<text class="pbDropLbl ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${((e.y + 1) * sizeCell + 2).toFixed(1)}" text-anchor="middle">DROP ×${e.dropped}</text>`,
      );
    });

  return buildArcadeSvg({ context, options, name: "puzzle-bobble", css, body });
};

export const puzzleBobbleRenderer: Renderer = {
  name: "puzzle-bobble",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return puzzleBobbleSvg(context, options, board);
  },
};
