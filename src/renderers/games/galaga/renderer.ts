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
import { simulateGalaga } from "./core";

const center = (cell: number, i: number) => i * cell + cell / 2;

const ENEMY_COLORS = ["#94a3b8", "#60a5fa", "#f472b6", "#fbbf24", "#f87171"];

const enemyMarkup = (level: number) => {
  const color = ENEMY_COLORS[Math.max(0, Math.min(4, level))];
  const boss =
    level >= 4
      ? `<circle class="glBoss" r="5.6" fill="none" stroke="#fef08a" stroke-width=".7" stroke-dasharray="1.4 1.6"/>`
      : "";
  return `${boss}<path class="glWing" fill="${color}" d="M-3 -1.1L-6.8 -2.8L-6.5 .5L-2.8 1.5ZM3 -1.1L6.8 -2.8L6.5 .5L2.8 1.5Z"/><ellipse class="glBugBody" fill="${color}" rx="3.5" ry="2.5"/><path class="glAntenna" d="M-1.7 -2.3L-3 -4.5M1.7 -2.3L3 -4.5"/><circle class="glEye" cx="-1.4" cy="-.3" r="1"/><circle class="glEye" cx="1.4" cy="-.3" r="1"/><circle class="glPupil" cx="-1.25" cy="-.15" r=".48"/><circle class="glPupil" cx="1.55" cy="-.15" r=".48"/>`;
};

const galagaSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const { sizeCell } = options.drawOptions;
  const sim = simulateGalaga(board);
  const total = sim.totalFrames;
  const dur = durationMs(options, total);
  const css: string[] = [
    `.cv{fill:var(--g0);opacity:0}`,
    `.glFrame{fill:none;stroke:#38bdf8;stroke-width:1.2;stroke-dasharray:7 3 1 3;opacity:.5}`,
    `.glHud{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;letter-spacing:1px}`,
    `.glScore{fill:#ea580c}`,
    `.glTitle{fill:#e11d48}`,
    `.glPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:8px;font-weight:700;fill:#fde047;stroke:#7c2d12;stroke-width:.35;paint-order:stroke}`,
    `.glBugBody{stroke:#0b1220;stroke-width:.6;stroke-opacity:.55}`,
    `.glWing{stroke:#0b1220;stroke-width:.45;stroke-opacity:.5}`,
    `.glAntenna{fill:none;stroke:#e2e8f0;stroke-width:.65;stroke-linecap:round}`,
    `.glEye{fill:#ffffff}`,
    `.glPupil{fill:#0b1220}`,
    `.glFloat{animation:glFloat .8s ease-in-out infinite alternate}`,
    `@keyframes glFloat{from{transform:translateY(-.7px)}to{transform:translateY(.7px)}}`,
    `.glBullet{stroke:#38bdf8;stroke-width:2.1;stroke-linecap:round;opacity:.9}`,
    `.glBulletCore{stroke:#ffffff;stroke-width:.7;stroke-linecap:round}`,
    `.glBulletHead{fill:#ffffff;stroke:#38bdf8;stroke-width:.7}`,
    `.glBoom{fill:none;stroke:#fde047;stroke-width:1.2;stroke-linecap:round}`,
    `.glBoomCore{fill:#fb923c;stroke:#fef08a;stroke-width:.7}`,
    `.glShipBody{fill:#e2e8f0;stroke:#0284c7;stroke-width:.9}`,
    `.glShipWing{fill:#38bdf8;stroke:#0369a1;stroke-width:.7}`,
    `.glCockpit{fill:#0ea5e9;stroke:#e0f2fe;stroke-width:.5}`,
    `.glThruster{fill:#fb923c;transform-origin:0 4px;animation:glFlame .16s steps(2) infinite alternate}`,
    `@keyframes glFlame{from{opacity:.55;transform:scaleY(.6)}to{opacity:1;transform:scaleY(1.15)}}`,
  ];
  const body: string[] = [
    h("rect", {
      class: "glFrame",
      x: -6,
      y: -6,
      width: (board.w * sizeCell + 12).toFixed(1),
      height: (board.h * sizeCell + 12).toFixed(1),
      rx: 9,
    }),
  ];

  // 击毁的敌机格在命中帧盖成空白色。
  sim.explosions.forEach((e, i) => {
    const cover = coverRect(
      `glC${i}`,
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

  // 敌机编队：每列取贡献格，命中后整只隐藏。
  sim.enemies.forEach((e, i) => {
    const cx = center(sizeCell, e.x).toFixed(1);
    const cy = center(sizeCell, e.y).toFixed(1);
    const delay = `-${(((e.x * 3 + e.y * 2) % 7) * 0.13).toFixed(2)}s`;
    let visClass = "";
    if (e.hitFrame !== null) {
      const id = `glE${i}`;
      css.push(
        ...stateKeyframes(
          id,
          total,
          "opacity:1",
          [{ frame: e.hitFrame, style: "opacity:0" }],
          options,
        ),
      );
      visClass = ` class="${id}"`;
    }
    body.push(
      `<g transform="translate(${cx},${cy})"><g${visClass} style="opacity:1"><g class="glFloat" style="animation-delay:${delay}">${enemyMarkup(e.level)}</g></g></g>`,
    );
  });

  // 激光：从飞船向上推进，命中帧消失。
  sim.bullets.forEach((b, i) => {
    const first = b.track[0];
    const initial = `translate(${center(sizeCell, b.x).toFixed(1)}px,${center(sizeCell, first.y).toFixed(1)}px)`;
    const stops = b.track
      .filter((p) => p.frame > first.frame)
      .map((p) => ({
        frame: p.frame,
        style: `transform:translate(${center(sizeCell, b.x).toFixed(1)}px,${center(sizeCell, p.y).toFixed(1)}px)`,
      }));
    const trackId = `glBT${i}`;
    css.push(
      motionKeyframes(trackId, total, `transform:${initial}`, stops),
      animationRule(trackId, dur),
    );
    const visId = `glBV${i}`;
    css.push(
      ...stateKeyframes(
        visId,
        total,
        "opacity:0",
        [
          { frame: b.spawnFrame, style: "opacity:1" },
          { frame: Math.max(b.spawnFrame + 1, b.endFrame), style: "opacity:0" },
        ],
        options,
      ),
    );
    body.push(
      `<g class="${trackId}" style="transform:${initial}"><g class="${visId}" style="opacity:0"><line class="glBullet" x1="0" y1="1.2" x2="0" y2="5.4"/><line class="glBulletCore" x1="0" y1=".4" x2="0" y2="3.2"/><circle class="glBulletHead" r="1.25"/></g></g>`,
    );
  });

  // 爆炸星芒：抽样控制体积。
  const boomStep = Math.max(1, Math.ceil(sim.explosions.length / 36));
  sim.explosions
    .filter((_, i) => i % boomStep === 0)
    .forEach((e, i) => {
      const id = `glX${i}`;
      const end = Math.min(total, e.frame + 4);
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
      body.push(
        `<g transform="translate(${center(sizeCell, e.x).toFixed(1)},${center(sizeCell, e.y).toFixed(1)})"><g class="${id}" style="opacity:0"><path class="glBoom" d="M-5.4 0H5.4M0 -5.4V5.4M-3.8 -3.8L3.8 3.8M3.8 -3.8L-3.8 3.8"/><circle class="glBoomCore" r="1.9"/></g></g>`,
      );
    });

  // 玩家飞船：底部自动横移追踪瞄准列。
  const shipYpx = (board.h + 0.62) * sizeCell;
  const firstShip = sim.ship[0];
  const shipInitial = `translate(${center(sizeCell, firstShip.x).toFixed(1)}px,${shipYpx.toFixed(1)}px)`;
  const shipStops = sim.ship
    .filter((p) => p.frame > 0)
    .map((p) => ({
      frame: p.frame,
      style: `transform:translate(${center(sizeCell, p.x).toFixed(1)}px,${shipYpx.toFixed(1)}px)`,
    }));
  css.push(
    motionKeyframes("glShipT", total, `transform:${shipInitial}`, shipStops),
    animationRule("glShipT", dur),
  );
  body.push(
    `<g class="glShipT" style="transform:${shipInitial}"><g transform="scale(1.2)"><path class="glThruster" d="M-1.9 4.4L0 8.8L1.9 4.4Z"/><path class="glShipWing" d="M-5.4 2.8L-2.4 -1.2L-2.4 3.4ZM5.4 2.8L2.4 -1.2L2.4 3.4Z"/><path class="glShipBody" d="M0 -5.4L3.4 2.2L1.2 1.5L0 4.4L-1.2 1.5L-3.4 2.2Z"/><circle class="glCockpit" cx="0" cy="-1.2" r="1.25"/></g></g>`,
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
    const id = `glS${i}`;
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
      `<text class="glHud glScore ${id}" style="opacity:${i === 0 ? 1 : 0}" x="4" y="-9">SCORE ${String(s.score).padStart(6, "0")}</text>`,
    );
  });
  body.push(
    `<text class="glHud glTitle" x="${(board.w * sizeCell).toFixed(1)}" y="-9" text-anchor="end">GALAGA ×${sim.kills}</text>`,
  );

  // 击毁飘字，最多 20 个。
  const popStep = Math.max(1, Math.ceil(sim.scoreEvents.length / 20));
  sim.scoreEvents
    .filter((_, i) => i % popStep === 0)
    .forEach((e, i) => {
      const id = `glPop${i}`;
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
        `<text class="glPop ${id}" style="opacity:0" x="${center(sizeCell, e.x).toFixed(1)}" y="${(e.y * sizeCell - 1).toFixed(1)}" text-anchor="middle">+${e.points}</text>`,
      );
    });

  return buildArcadeSvg({ context, options, name: "galaga", css, body });
};

export const galagaRenderer: Renderer = {
  name: "galaga",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return galagaSvg(context, options, board);
  },
};
