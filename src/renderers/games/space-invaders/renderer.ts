import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf, themesOf } from "../shared";
import {
  CELL,
  GAP,
  GRID_TOP,
  PITCH,
  blinkVisible,
  buildSmilSvg,
  cellCenterX,
  cellCenterY,
  fmt,
  pixelTranslateAnim,
  stateAnim,
  timelineSeconds,
} from "../smil";
import {
  simulateSpaceInvaders,
  type SpaceInvadersBurst,
  type SpaceInvadersEnemy,
  type SpaceInvadersKind,
} from "./core";

/** 错峰周期与列分组：相邻 3 列同相位，组间差 1 帧，形成扫过的波浪。 */
const WAVE_PERIOD = 18;
const WAVE_GROUP = 3;
const STAR_COUNT = 140;
const STAR_LEVELS = 4;
const BAND_COUNT = 8;

type RGB = [number, number, number];

type ScenePalette = {
  bgTop: RGB;
  bgBottom: RGB;
  stars: RGB[];
  baseline: RGB;
  ship: RGB;
  bullet: RGB;
  drone: RGB;
  cluster: RGB;
  boss: RGB;
};

/** 深色沿用 space-invaders 的偏蓝深空配色。 */
const DARK_PALETTE: ScenePalette = {
  bgTop: [9, 13, 22],
  bgBottom: [18, 26, 42],
  stars: [
    [70, 70, 70],
    [100, 100, 100],
    [135, 135, 135],
    [175, 175, 175],
  ],
  baseline: [30, 42, 64],
  ship: [68, 147, 248],
  bullet: [255, 223, 0],
  drone: [92, 220, 132],
  cluster: [116, 224, 255],
  boss: [255, 148, 194],
};

/** 浅色主题把同一组配色压深，保证白底/浅底上的可读性。 */
const LIGHT_PALETTE: ScenePalette = {
  bgTop: [248, 250, 252],
  bgBottom: [226, 232, 240],
  stars: [
    [203, 213, 225],
    [148, 163, 184],
    [100, 116, 139],
    [71, 85, 105],
  ],
  baseline: [203, 213, 225],
  ship: [37, 99, 235],
  bullet: [202, 138, 4],
  drone: [22, 163, 74],
  cluster: [2, 132, 199],
  boss: [219, 39, 119],
};

const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const hex = (c: RGB) =>
  `#${c.map((v) => clampByte(v).toString(16).padStart(2, "0")).join("")}`;
const shade = (c: RGB, factor: number): RGB => [
  clampByte(c[0] * factor),
  clampByte(c[1] * factor),
  clampByte(c[2] * factor),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  clampByte(a[0] + (b[0] - a[0]) * t),
  clampByte(a[1] + (b[1] - a[1]) * t),
  clampByte(a[2] + (b[2] - a[2]) * t),
];

const enemyVars = (name: string, c: RGB) =>
  `--gl${name}:${hex(c)};--gl${name}Hi:${hex(
    shade(c, 1.35),
  )};--gl${name}Lo:${hex(shade(c, 0.55))}`;

const paletteVars = (p: ScenePalette) => {
  const bands = Array.from({ length: BAND_COUNT }, (_, i) =>
    hex(mix(p.bgTop, p.bgBottom, i / (BAND_COUNT - 1))),
  );
  return [
    ...bands.map((c, i) => `--glBg${i}:${c}`),
    ...p.stars.map((c, i) => `--glStar${i}:${hex(c)}`),
    `--glBaseline:${hex(p.baseline)}`,
    `--glShip:${hex(p.ship)}`,
    `--glBullet:${hex(p.bullet)}`,
    enemyVars("Drone", p.drone),
    enemyVars("Cluster", p.cluster),
    enemyVars("Boss", p.boss),
  ].join(";");
};

const SCENE_CSS = [
  ".g{opacity:0}",
  ...Array.from(
    { length: BAND_COUNT },
    (_, i) => `.glBand${i}{fill:var(--glBg${i})}`,
  ),
  ...Array.from(
    { length: STAR_LEVELS },
    (_, i) => `.glStar${i}{fill:var(--glStar${i})}`,
  ),
  ".glStar{shape-rendering:crispEdges}",
  ".glBaseline{fill:var(--glBaseline)}",
  ".glShip{fill:var(--glShip)}",
  ".glShipWing{fill:var(--glShip);opacity:.5}",
  ".glBullet{fill:var(--glBullet)}",
  ".glEnemy use{shape-rendering:crispEdges}",
  ...(["Drone", "Cluster", "Boss"] as const).flatMap((name) => [
    `.gl${name}{fill:var(--gl${name})}`,
    `.gl${name}Hi{fill:var(--gl${name}Hi)}`,
    `.gl${name}Lo{fill:var(--gl${name}Lo)}`,
  ]),
];

/** 8×8 点阵：'#' 主色、'+' 高光、'-' 阴影、'.' 透明；三型各两帧。 */
const ENEMY_SPRITES: Record<
  SpaceInvadersKind,
  readonly [readonly string[], readonly string[]]
> = {
  drone: [
    [
      "..####..",
      ".######.",
      "##+##+##",
      "########",
      ".##..##.",
      "##.##.##",
      "..#..#..",
      ".#....#.",
    ],
    [
      "..####..",
      ".######.",
      "##+##+##",
      "########",
      "##.##.##",
      ".#....#.",
      "#......#",
      "........",
    ],
  ],
  cluster: [
    [
      ".#....#.",
      "..####..",
      ".######.",
      "##+##+##",
      "########",
      ".#.##.#.",
      "#......#",
      "..#..#..",
    ],
    [
      "#......#",
      ".#....#.",
      "..####..",
      "##+##+##",
      "########",
      "#.#..#.#",
      "..#..#..",
      ".#....#.",
    ],
  ],
  boss: [
    [
      "#..##..#",
      ".######.",
      "##+##+##",
      "########",
      "########",
      "##.##.##",
      ".#....#.",
      "#......#",
    ],
    [
      "#......#",
      "#..##..#",
      ".######.",
      "##+##+##",
      "########",
      ".######.",
      "##.##.##",
      "#......#",
    ],
  ],
};

const KIND_CLASS: Record<SpaceInvadersKind, string> = {
  drone: "glDrone",
  cluster: "glCluster",
  boss: "glBoss",
};

const enemyDefs = () => {
  const px = CELL / 8;
  return (Object.keys(ENEMY_SPRITES) as SpaceInvadersKind[])
    .flatMap((kind) => {
      const base = KIND_CLASS[kind];
      return ([0, 1] as const).map((frame) => {
        const rects: string[] = [];
        ENEMY_SPRITES[kind][frame].forEach((row, r) => {
          [...row].forEach((ch, c) => {
            if (ch === ".") return;
            const cls =
              ch === "+" ? `${base}Hi` : ch === "-" ? `${base}Lo` : base;
            rects.push(
              `<rect class="${cls}" x="${fmt(c * px, 2)}" y="${fmt(
                r * px,
                2,
              )}" width="${fmt(px, 2)}" height="${fmt(px, 2)}"/>`,
            );
          });
        });
        return `<symbol id="gl-e-${kind}-${frame}" viewBox="0 0 ${CELL} ${CELL}">${rects.join(
          "",
        )}</symbol>`;
      });
    })
    .join("");
};

const bulletDef = `<symbol id="gl-bullet" viewBox="-12 -22 24 44"><rect class="glBullet" x="-1.25" y="6.9" width="2.5" height="6.6" rx="1.25" opacity=".17"/><rect class="glBullet" x="-1.25" y="3.5" width="2.5" height="6.6" rx="1.25" opacity=".25"/><rect class="glBullet" x="-1.25" y=".1" width="2.5" height="6.6" rx="1.25" opacity=".5"/><rect class="glBullet" x="-3.75" y="-8.6" width="7.5" height="17.2" rx="3.75" opacity=".3"/><rect class="glBullet" x="-2.5" y="-7.6" width="5" height="15.2" rx="2.5" opacity=".45"/><rect class="glBullet" x="-1.25" y="-6.6" width="2.5" height="13.2" rx="1.25" opacity=".7"/><rect class="glBullet" x="-.6" y="-5.6" width="1.2" height="11.2" rx=".6"/></symbol>`;

const burstDefs = (() => {
  const dead = Array.from({ length: 9 }, (_, i) => {
    const a = (i * 40 * Math.PI) / 180;
    const x = Math.cos(a) * 30;
    const y = Math.sin(a) * 30;
    return `<rect class="glBullet" x="${fmt(x - 2.5, 1)}" y="${fmt(
      y - 2.5,
      1,
    )}" width="5" height="5"/>`;
  }).join("");
  const hit = Array.from({ length: 4 }, (_, i) => {
    const a = ((i * 90 + 20) * Math.PI) / 180;
    const x = Math.cos(a) * 12;
    const y = Math.sin(a) * 12;
    return `<rect class="glBullet" x="${fmt(x - 2, 1)}" y="${fmt(
      y - 2,
      1,
    )}" width="4" height="4"/>`;
  }).join("");
  return `<symbol id="gl-burst-9" viewBox="-36 -36 72 72">${dead}</symbol><symbol id="gl-burst-4" viewBox="-16 -16 32 32">${hit}</symbol>`;
})();

const shipDef = `<symbol id="gl-ship" viewBox="0 0 32 24"><polygon class="glShipWing" points="14,10 2.6,16 2.6,20 14,14"/><polygon class="glShipWing" points="18,10 29.4,16 29.4,20 18,14"/><rect class="glShip" x="1.6" y="10" width="2" height="10"/><rect class="glShip" x="28.4" y="10" width="2" height="10"/><polygon class="glShip" points="16,0 11,14 16,20 21,14"/></symbol>`;

/** 8 段量化色带 + 140 颗固定种子静态星点 + 1px 基准线。 */
const staticRandom = (): (() => number) => {
  let state = 0x2f6e2b1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4_294_967_296;
  };
};

const backdropOf = (width: number, height: number, baselineY: number) => {
  const bands = Array.from({ length: BAND_COUNT }, (_, i) => {
    const y0 = Math.floor((i * height) / BAND_COUNT);
    const y1 = Math.floor(((i + 1) * height) / BAND_COUNT);
    return `<rect class="glBand${i}" x="0" y="${y0}" width="${width}" height="${
      y1 - y0
    }"/>`;
  }).join("");
  const random = staticRandom();
  const stars: string[] = [];
  for (let i = 0; i < STAR_COUNT; i++) {
    const x = Math.floor(random() * width);
    const y = Math.floor(random() * height);
    const level = Math.floor(random() * STAR_LEVELS);
    stars.push(
      `<rect class="glStar${level}" x="${x}" y="${y}" width="2" height="2"/>`,
    );
  }
  const baseline = `<rect class="glBaseline" x="0" y="${fmt(
    baselineY,
    1,
  )}" width="${width}" height="1"/>`;
  return `${bands}${stars.join("")}${baseline}`;
};

/** 两帧摆翅：负 begin 把循环相位提前，按列分组错峰。 */
const waveFrameAnim = (frame: 0 | 1, cycleSec: number, beginSec: number) => {
  const values = frame === 0 ? "1;0" : "0;1";
  const begin = beginSec < 0 ? ` begin="${fmt(beginSec, 3)}s"` : "";
  return `<animate attributeName="opacity" calcMode="discrete" values="${values}" keyTimes="0;0.5" dur="${fmt(
    cycleSec,
    3,
  )}s"${begin} repeatCount="indefinite"/>`;
};

/** 阶段显隐窗口：start 帧显示、end 帧隐藏；覆盖整条时间线循环。 */
const windowAnim = (
  start: number,
  end: number,
  total: number,
  duration: number,
) => {
  const initial = start <= 0 ? "1" : "0";
  const stops: { frame: number; value: string }[] = [];
  if (start > 0 && start < total) stops.push({ frame: start, value: "1" });
  if (end < total)
    stops.push({ frame: Math.max(start + 0.001, end), value: "0" });
  return stateAnim("opacity", initial, stops, total, duration);
};

const enemyMarkup = (
  enemy: SpaceInvadersEnemy,
  total: number,
  duration: number,
  frameSec: number,
  gridTop: number,
) => {
  const cx = cellCenterX(enemy.column);
  const cy = cellCenterY(enemy.row, gridTop);
  const cycleSec = WAVE_PERIOD * frameSec;
  const phaseFrames = Math.floor(enemy.column / WAVE_GROUP) % WAVE_PERIOD;
  const beginSec = phaseFrames === 0 ? 0 : -(phaseFrames * frameSec);
  const initialFrame: 0 | 1 = phaseFrames < WAVE_PERIOD / 2 ? 0 : 1;
  const stages = enemy.stages
    .map((stage) => {
      const initial = stage.startFrame <= 0 ? "1" : "0";
      const anim = windowAnim(
        stage.startFrame,
        stage.endFrame,
        total,
        duration,
      );
      const frameUse = (frame: 0 | 1) =>
        `<use href="#gl-e-${stage.kind}-${frame}" width="${CELL}" height="${CELL}" x="${
          -CELL / 2
        }" y="${-CELL / 2}" opacity="${
          frame === initialFrame ? 1 : 0
        }">${waveFrameAnim(frame, cycleSec, beginSec)}</use>`;
      return `<g opacity="${initial}">${anim}${frameUse(0)}${frameUse(1)}</g>`;
    })
    .join("");
  return `<g class="glEnemy" transform="translate(${fmt(
    cx,
    1,
  )},${fmt(cy, 1)})">${stages}</g>`;
};

/** 在 [start,end] 区间内从 from 线性变到 to，区间外保持首尾值。 */
const segmentKeyed = (
  from: string,
  to: string,
  start: number,
  end: number,
  total: number,
) => {
  const ts = Math.max(0, Math.min(1, start / total));
  const te = Math.max(ts, Math.min(1, end / total));
  if (ts <= 0 && te >= 1) {
    return { values: [from, to], times: [0, 1] };
  }
  if (ts <= 0) {
    return { values: [from, to, to], times: [0, te, 1] };
  }
  if (te >= 1) {
    return { values: [from, from, to], times: [0, ts, 1] };
  }
  return {
    values: [from, from, to, to],
    times: [0, ts, te, 1],
  };
};

const burstMarkup = (
  burst: SpaceInvadersBurst,
  total: number,
  duration: number,
  gridTop: number,
) => {
  const cx = cellCenterX(burst.x);
  const cy = cellCenterY(burst.y, gridTop);
  const lifeFrames = Math.max(1, burst.lifetime - 1);
  const start = burst.frame;
  const end = Math.min(total, start + lifeFrames);
  const visible = blinkVisible(start, end, total, duration);

  const fade = segmentKeyed("1", "0", start, end, total);
  const opacity = `<animate attributeName="opacity" calcMode="linear" values="${fade.values.join(
    ";",
  )}" keyTimes="${fade.times
    .map((t) => fmt(t, 4))
    .join(";")}" dur="${fmt(duration, 2)}s" repeatCount="indefinite"/>`;

  const s0 =
    (3 + burst.maxRadius / burst.lifetime) / Math.max(1, burst.maxRadius);
  const s1 =
    (3 + (burst.maxRadius * lifeFrames) / burst.lifetime) /
    Math.max(1, burst.maxRadius);
  const scale = segmentKeyed(
    `${fmt(s0, 3)} ${fmt(s0, 3)}`,
    `${fmt(s1, 3)} ${fmt(s1, 3)}`,
    start,
    end,
    total,
  );
  const grow = `<animateTransform attributeName="transform" type="scale" calcMode="linear" values="${scale.values.join(
    ";",
  )}" keyTimes="${scale.times
    .map((t) => fmt(t, 4))
    .join(";")}" dur="${fmt(duration, 2)}s" repeatCount="indefinite"/>`;

  const size = burst.particles === 9 ? 72 : 32;
  const half = size / 2;
  const angleDeg = (burst.angle * 180) / Math.PI;
  return `<g transform="translate(${fmt(cx, 1)},${fmt(
    cy,
    1,
  )})" opacity="0">${visible}<g>${grow}<g opacity="1">${opacity}<g transform="rotate(${fmt(
    angleDeg,
    1,
  )})"><use href="#gl-burst-${burst.particles}" width="${size}" height="${size}" x="${-half}" y="${-half}"/></g></g></g></g>`;
};

const spaceInvadersSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulateSpaceInvaders(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 50);
  const frameSec = duration / Math.max(1, total);
  const width = board.w * PITCH;
  const gridTop = GRID_TOP;
  const gridBottom = gridTop + board.h * PITCH - GAP;
  const shipTop = gridBottom + 16;
  const baselineY = shipTop + CELL + 18;
  const height = baselineY + 22;
  const { isDarkOnly } = themesOf(options);

  const css = [
    `:root{${paletteVars(isDarkOnly ? DARK_PALETTE : LIGHT_PALETTE)}}`,
    ...(isDarkOnly
      ? []
      : [
          `@media (prefers-color-scheme:dark){:root{${paletteVars(
            DARK_PALETTE,
          )}}}`,
        ]),
    ...SCENE_CSS,
  ];
  const defs = [enemyDefs(), bulletDef, burstDefs, shipDef].join("");

  const body: string[] = [];
  body.push(
    `<g class="glEnemies">${sim.enemies
      .map((enemy) => enemyMarkup(enemy, total, duration, frameSec, gridTop))
      .join("")}</g>`,
  );
  body.push(
    `<g class="glBursts">${sim.bursts
      .map((burst) => burstMarkup(burst, total, duration, gridTop))
      .join("")}</g>`,
  );
  body.push(
    `<g class="glBullets">${sim.bullets
      .map((bullet) => {
        const x = cellCenterX(bullet.column);
        const targetY = cellCenterY(bullet.row, gridTop);
        const impact = Math.min(total, bullet.impactFrame);
        const anim = pixelTranslateAnim(
          [
            { frame: 0, x, y: shipTop },
            { frame: bullet.spawnFrame, x, y: shipTop },
            { frame: impact, x, y: targetY },
            { frame: total, x, y: targetY },
          ],
          total,
          duration,
        );
        return `<g transform="translate(${fmt(x, 1)},${fmt(
          shipTop,
          1,
        )})">${anim}<g opacity="0">${blinkVisible(
          bullet.spawnFrame,
          impact,
          total,
          duration,
        )}<use href="#gl-bullet" width="24" height="44" x="-12" y="-22"/></g></g>`;
      })
      .join("")}</g>`,
  );

  const rawShip = sim.ship.length
    ? sim.ship
    : [{ frame: 0, x: Math.floor(board.w / 2) }];
  const shipX0 = cellCenterX(rawShip[0]!.x);
  const shipAnim = pixelTranslateAnim(
    rawShip.map((p) => ({
      frame: p.frame,
      x: cellCenterX(p.x),
      y: shipTop,
    })),
    total,
    duration,
  );
  body.push(
    `<g class="glShipT" transform="translate(${fmt(
      shipX0,
      1,
    )},${fmt(shipTop, 1)})">${shipAnim}<use href="#gl-ship" width="32" height="24" x="-16" y="0"/></g>`,
  );

  return buildSmilSvg({
    context,
    options,
    name: "space-invaders",
    height,
    gridTop,
    css,
    defs,
    backdrop: backdropOf(width, height, baselineY),
    body,
  });
};

export const spaceInvadersRenderer: Renderer = {
  name: "space-invaders",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return spaceInvadersSvg(context, options, board);
  },
};
