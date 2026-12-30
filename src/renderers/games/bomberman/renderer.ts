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
import { simulateBomberman } from "./core";

const center = (cell: number, i: number) => i * cell + cell / 2;

const bombermanSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const { sizeCell, sizeDot } = options.drawOptions;
  const sim = simulateBomberman(board);
  const total = sim.totalFrames;
  const dur = durationMs(options, total);
  const m = (sizeCell - sizeDot) / 2;
  const rx =
    options.drawOptions.sizeDotBorderRadius ||
    Math.min(3, options.drawOptions.sizeDot * 0.2);
  const css: string[] = [
    `.cv{fill:var(--g0);opacity:0}`,
    `.bmFrame{fill:none;stroke:#b45309;stroke-width:1.6}`,
    `.bmFrameIn{fill:none;stroke:#f59e0b;stroke-width:.6;stroke-dasharray:3 3;opacity:.65}`,
    `.bmHud{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;letter-spacing:1px}`,
    `.bmScore{fill:#b45309}`,
    `.bmBombs{fill:#dc2626}`,
    `.bmTitle{fill:#c2410c}`,
    `.bmPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:700;fill:#fde047;stroke:#7c2d12;stroke-width:.35;paint-order:stroke}`,
    `.bmChain{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:800;fill:#fb7185;stroke:#450a0a;stroke-width:.4;paint-order:stroke}`,
    `.bmK{stroke:#7c3a12;stroke-width:.8;stroke-opacity:.7}`,
    `.bmK.l1{fill:#e7c08a}.bmK.l2{fill:#d9a55f}.bmK.l3{fill:#c98944}.bmK.l4{fill:#b87432}`,
    `.bmS{fill:none;stroke:#7c3a12;stroke-width:.9;stroke-opacity:.55;stroke-linecap:round}`,
    `.bmBomb{fill:#1e293b;stroke:#0f172a;stroke-width:.8}`,
    `.bmGlint{fill:#94a3b8;opacity:.65}`,
    `.bmFuse{fill:none;stroke:#fcd34d;stroke-width:.85;stroke-linecap:round}`,
    `.bmSpark{fill:#fde047;stroke:#f59e0b;stroke-width:.4;animation:bmSpark .22s ease-in-out infinite alternate}`,
    `@keyframes bmSpark{from{opacity:.45}to{opacity:1}}`,
    `.bmFlame{fill:#f97316;opacity:.94}`,
    `.bmCore{animation:bmFlick .16s steps(2) infinite alternate}`,
    `@keyframes bmFlick{from{opacity:.55}to{opacity:1}}`,
    `.bmCoreH{fill:#fde047}.bmCoreV{fill:#fde047}`,
    `.bmHot{fill:#fff7ed}`,
    `.bmBody{fill:#f8fafc;stroke:#1d4ed8;stroke-width:.9}`,
    `.bmCap{fill:#2563eb;stroke:#1e3a8a;stroke-width:.6}`,
    `.bmAnt{fill:#f472b6;stroke:#9d174d;stroke-width:.5}`,
    `.bmStem{stroke:#9d174d;stroke-width:.8}`,
    `.bmEye{fill:#0f172a}`,
    `.bmSmile{fill:none;stroke:#0f172a;stroke-width:.6;stroke-linecap:round}`,
    `.bmFoot{fill:#f97316;stroke:#c2410c;stroke-width:.5}`,
    `.bmShadow{fill:#0f172a;opacity:.18}`,
    `.bmBob{animation:bmBob .45s ease-in-out infinite alternate}`,
    `@keyframes bmBob{from{transform:translateY(-.5px)}to{transform:translateY(.4px)}}`,
  ];
  const body: string[] = [
    h("rect", {
      class: "bmFrame",
      x: -6,
      y: -6,
      width: (board.w * sizeCell + 12).toFixed(1),
      height: (board.h * sizeCell + 12).toFixed(1),
      rx: 6,
    }),
    h("rect", {
      class: "bmFrameIn",
      x: -3.4,
      y: -3.4,
      width: (board.w * sizeCell + 6.8).toFixed(1),
      height: (board.h * sizeCell + 6.8).toFixed(1),
      rx: 4,
    }),
  ];

  // 木箱：每个贡献格一块可破坏的软砖。
  for (const p of board.points) {
    if (p.level <= 0) continue;
    const px = p.x * sizeCell + m;
    const py = p.y * sizeCell + m;
    const inset = sizeDot * 0.22;
    const cls = Math.max(1, Math.min(4, p.level));
    body.push(
      `<rect class="bmK l${cls}" x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${sizeDot.toFixed(1)}" height="${sizeDot.toFixed(1)}" rx="${rx.toFixed(1)}"/><path class="bmS" d="M${(px + inset).toFixed(1)} ${(py + inset).toFixed(1)}L${(px + sizeDot - inset).toFixed(1)} ${(py + sizeDot - inset).toFixed(1)}M${(px + sizeDot - inset).toFixed(1)} ${(py + inset).toFixed(1)}L${(px + inset).toFixed(1)} ${(py + sizeDot - inset).toFixed(1)}"/>`,
    );
  }

  // 被炸掉的木箱盖成空白色。
  sim.cleared.forEach((c, i) => {
    const cover = coverRect(
      `bmC${i}`,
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

  // 炸弹：放置帧出现，爆炸帧隐藏。
  sim.bombs.forEach((b, i) => {
    const cx = center(sizeCell, b.x).toFixed(1);
    const cy = center(sizeCell, b.y).toFixed(1);
    const id = `bmBv${i}`;
    css.push(
      ...stateKeyframes(
        id,
        total,
        "opacity:0",
        [
          { frame: b.placeFrame, style: "opacity:1" },
          { frame: b.explodeFrame, style: "opacity:0" },
        ],
        options,
      ),
    );
    body.push(
      `<g transform="translate(${cx},${cy})"><g class="${id}" style="opacity:0"><circle class="bmBomb" r="4.7"/><circle class="bmGlint" cx="-1.5" cy="-1.5" r="1.25"/><path class="bmFuse" d="M1.6 -4.2C2.8 -6.4 4.2 -6.2 4.8 -7.6"/><circle class="bmSpark" cx="5" cy="-8" r="1.4"/></g></g>`,
    );
  });

  // 十字爆炸：横竖两条火焰带，核心闪动。
  sim.explosions.forEach((e, i) => {
    const end = Math.min(total, e.frame + 4);
    const id = `bmEx${i}`;
    css.push(
      ...stateKeyframes(
        id,
        total,
        "opacity:0",
        [
          { frame: e.frame, style: "opacity:1" },
          { frame: end, style: "opacity:0" },
        ],
        options,
      ),
    );
    const half = (e.radius + 0.5) * sizeCell;
    const len = (e.radius * 2 + 1) * sizeCell;
    const thin = sizeCell * 0.88;
    const coreThin = sizeCell * 0.42;
    const innerHalf = half * 0.82;
    body.push(
      `<g transform="translate(${center(sizeCell, e.x).toFixed(1)},${center(sizeCell, e.y).toFixed(1)})"><g class="${id}" style="opacity:0"><rect class="bmFlame" x="${(-half).toFixed(1)}" y="${(-thin / 2).toFixed(1)}" width="${len.toFixed(1)}" height="${thin.toFixed(1)}" rx="${(sizeCell * 0.36).toFixed(1)}"/><rect class="bmFlame" x="${(-thin / 2).toFixed(1)}" y="${(-half).toFixed(1)}" width="${thin.toFixed(1)}" height="${len.toFixed(1)}" rx="${(sizeCell * 0.36).toFixed(1)}"/><g class="bmCore"><rect class="bmCoreH" x="${(-innerHalf).toFixed(1)}" y="${(-coreThin / 2).toFixed(1)}" width="${(innerHalf * 2).toFixed(1)}" height="${coreThin.toFixed(1)}" rx="${(sizeCell * 0.18).toFixed(1)}"/><rect class="bmCoreV" x="${(-coreThin / 2).toFixed(1)}" y="${(-innerHalf).toFixed(1)}" width="${coreThin.toFixed(1)}" height="${(innerHalf * 2).toFixed(1)}" rx="${(sizeCell * 0.18).toFixed(1)}"/><circle class="bmHot" r="${(sizeCell * 0.4).toFixed(1)}"/></g></g></g>`,
    );
  });

  // 玩家：白帽蓝头盔小人，沿空地向炸点移动。
  const firstPlayer = sim.player[0];
  const playerInitial = `translate(${center(sizeCell, firstPlayer.x).toFixed(1)}px,${center(sizeCell, firstPlayer.y).toFixed(1)}px)`;
  const playerStops = sim.player
    .filter((p) => p.frame > firstPlayer.frame)
    .map((p) => ({
      frame: p.frame,
      style: `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px)`,
    }));
  css.push(
    motionKeyframes("bmPlT", total, `transform:${playerInitial}`, playerStops),
    animationRule("bmPlT", dur),
  );
  body.push(
    `<g class="bmPlT" style="transform:${playerInitial}"><ellipse class="bmShadow" cx="0" cy="4.8" rx="4.2" ry="1.4"/><g class="bmBob"><ellipse class="bmFoot" cx="-1.9" cy="4.1" rx="1.6" ry="1"/><ellipse class="bmFoot" cx="1.9" cy="4.1" rx="1.6" ry="1"/><circle class="bmBody" r="4.2"/><path class="bmStem" d="M0 -4V-4.8"/><circle class="bmAnt" cx="0" cy="-5.4" r="1.3"/><path class="bmCap" d="M-4.2 -.6C-4.2 -4.8 4.2 -4.8 4.2 -.6Z"/><circle class="bmEye" cx="-1.5" cy="1" r=".8"/><circle class="bmEye" cx="1.5" cy="1" r=".8"/><path class="bmSmile" d="M-1 .9Q0 2 1 .9"/></g></g>`,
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
    const id = `bmS${i}`;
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
      `<text class="bmHud bmScore ${id}" style="opacity:${i === 0 ? 1 : 0}" x="4" y="-9">SCORE ${String(s.score).padStart(6, "0")}</text>`,
    );
  });
  body.push(
    `<text class="bmHud bmBombs" x="${(board.w * sizeCell * 0.5).toFixed(1)}" y="-9" text-anchor="middle">BOMBS ${String(sim.bombCount).padStart(2, "0")}</text>`,
    `<text class="bmHud bmTitle" x="${(board.w * sizeCell).toFixed(1)}" y="-9" text-anchor="end">BOMBERMAN ×${sim.clearedCount}</text>`,
  );

  // 得分飘字。
  const popEvents = sim.scoreEvents.filter((e) => e.points > 0);
  const popStep = Math.max(1, Math.ceil(popEvents.length / 18));
  popEvents
    .filter((_, i) => i % popStep === 0)
    .forEach((e, i) => {
      const id = `bmPop${i}`;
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
        `<text class="bmPop ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${(e.y * sizeCell - 1).toFixed(1)}" text-anchor="middle">+${e.points}</text>`,
      );
    });

  // 连锁提示。
  const chainEvents = sim.explosions.filter((e) => e.chainDepth > 0);
  const chainStep = Math.max(1, Math.ceil(chainEvents.length / 6));
  chainEvents
    .filter((_, i) => i % chainStep === 0)
    .forEach((e, i) => {
      const id = `bmCh${i}`;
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
        `<text class="bmChain ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${((e.y + 1) * sizeCell + 2).toFixed(1)}" text-anchor="middle">CHAIN ×${e.chainDepth + 1}</text>`,
      );
    });

  return buildArcadeSvg({ context, options, name: "bomberman", css, body });
};

export const bombermanRenderer: Renderer = {
  name: "bomberman",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return bombermanSvg(context, options, board);
  },
};
