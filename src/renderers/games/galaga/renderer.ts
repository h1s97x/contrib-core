import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf } from "../shared";
import {
  GRID_TOP,
  PITCH,
  blinkVisible,
  buildSmilSvg,
  cellCenterX,
  cellCenterY,
  coverCell,
  fmt,
  spriteFrames,
  timelineSeconds,
  toggleAnim,
  translateAnim,
} from "../smil";
import { simulateGalaga } from "./core";

const STAR_COUNT = 120;

type EnemyPalette = {
  body: string;
  light: string;
  wing: string;
  dark: string;
  crown: string;
};

const ENEMY_PALETTES: EnemyPalette[] = [
  {
    body: "#fbbf24",
    light: "#fde68a",
    wing: "#fb923c",
    dark: "#78350f",
    crown: "#fde68a",
  },
  {
    body: "#60a5fa",
    light: "#bfdbfe",
    wing: "#3b82f6",
    dark: "#1e3a8a",
    crown: "#bfdbfe",
  },
  {
    body: "#f87171",
    light: "#fecaca",
    wing: "#ef4444",
    dark: "#7f1d1d",
    crown: "#fde047",
  },
];

/** 20×20 像素风敌机 symbol，两帧扇翅。 */
const enemySymbol = (id: string, kind: number, frame: number) => {
  const c = ENEMY_PALETTES[kind];
  const wingY = frame === 0 ? 8 : 6;
  const tipY = frame === 0 ? 12 : 4;
  const blocks: string[] = [];
  const r = (x: number, y: number, w: number, h: number, fill: string) =>
    blocks.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`,
    );
  // 两帧扇动的翅膀
  r(3, wingY, 4, 4, c.wing);
  r(13, wingY, 4, 4, c.wing);
  r(1, tipY, 2, 4, c.wing);
  r(17, tipY, 2, 4, c.wing);
  // 躯干、眼睛、尾刺
  r(8, 3, 4, 2, c.light);
  r(7, 5, 6, 7, c.body);
  r(9, 12, 2, 3, c.dark);
  if (kind === 1) {
    r(6, 5, 1, 3, c.light);
    r(13, 5, 1, 3, c.light);
    r(9, 1, 2, 2, c.dark);
  }
  if (kind === 2) {
    r(7, 1, 2, 2, c.crown);
    r(11, 1, 2, 2, c.crown);
    r(4, wingY - 2, 3, 2, c.crown);
    r(13, wingY - 2, 3, 2, c.crown);
  }
  const eyes = `<rect x="8" y="7" width="1" height="2" fill="${c.dark}"/><rect x="11" y="7" width="1" height="2" fill="${c.dark}"/>`;
  return `<symbol id="${id}" viewBox="0 0 20 20"><g stroke="${
    c.dark
  }" stroke-width=".7" stroke-opacity=".75">${blocks.join(
    "",
  )}</g>${eyes}</symbol>`;
};

/** 32×32 像素风玩家战机 symbol，两帧尾焰。 */
const shipSymbol = (id: string, frame: number) => {
  const flame =
    frame === 0
      ? `<rect x="11" y="25" width="10" height="6" fill="#fb923c"/><rect x="14" y="25" width="4" height="4" fill="#fde047"/>`
      : `<rect x="13" y="25" width="6" height="4" fill="#fb923c"/><rect x="15" y="25" width="2" height="2" fill="#fde047"/>`;
  return `<symbol id="${id}" viewBox="0 0 32 32">${flame}<g stroke="#475569" stroke-width=".8"><rect x="2" y="14" width="8" height="7" rx="1" fill="#ef4444"/><rect x="22" y="14" width="8" height="7" rx="1" fill="#ef4444"/><rect x="11" y="6" width="10" height="19" rx="1.5" fill="#e2e8f0"/><rect x="13" y="2" width="6" height="6" rx="1" fill="#f8fafc"/></g><rect x="0" y="18" width="6" height="4" fill="#dc2626"/><rect x="26" y="18" width="6" height="4" fill="#dc2626"/><rect x="13" y="10" width="6" height="6" rx="1" fill="#38bdf8" stroke="#0369a1" stroke-width=".8"/><rect x="15" y="18" width="2" height="8" fill="#ef4444"/><rect x="4" y="15" width="5" height="2" fill="#fca5a5"/><rect x="23" y="15" width="5" height="2" fill="#fca5a5"/></symbol>`;
};

const BOOM_FRAMES = [
  `<symbol id="gl-boom-0" viewBox="0 0 20 20"><rect x="9" y="2" width="2" height="16" fill="#fef08a"/><rect x="2" y="9" width="16" height="2" fill="#fef08a"/><rect x="8" y="8" width="4" height="4" fill="#fff"/></symbol>`,
  `<symbol id="gl-boom-1" viewBox="0 0 20 20"><rect x="8" y="1" width="4" height="18" fill="#fb923c"/><rect x="1" y="8" width="18" height="4" fill="#fb923c"/><rect x="5" y="5" width="10" height="10" fill="#fde047"/><rect x="8" y="8" width="4" height="4" fill="#fff"/></symbol>`,
  `<symbol id="gl-boom-2" viewBox="0 0 20 20"><rect x="2" y="2" width="4" height="4" fill="#fde047"/><rect x="14" y="2" width="4" height="4" fill="#fde047"/><rect x="2" y="14" width="4" height="4" fill="#fb923c"/><rect x="14" y="14" width="4" height="4" fill="#fb923c"/><rect x="8" y="8" width="4" height="4" fill="#fca5a5"/></symbol>`,
];

const SHOT_SYMBOL = `<symbol id="gl-shot" viewBox="0 0 8 16"><rect x="3" y="0" width="2" height="16" fill="#38bdf8"/><rect x="2" y="5" width="4" height="7" fill="#fff"/><rect x="1" y="8" width="6" height="2" fill="#0ea5e9"/></symbol>`;
const EBOLT_SYMBOL = `<symbol id="gl-ebolt" viewBox="0 0 8 12"><rect x="3" y="0" width="2" height="12" fill="#ef4444"/><rect x="2" y="3" width="4" height="4" fill="#fca5a5"/><rect x="1" y="6" width="6" height="2" fill="#dc2626"/></symbol>`;

/** 星点：每颗星用 SMIL 下落并闪烁，起点由固定种子决定。 */
const starField = (width: number, height: number) => {
  let seed = 0x47616c61;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const stars: string[] = [];
  for (let i = 0; i < STAR_COUNT; i++) {
    const x = rnd() * width;
    const r = 0.4 + rnd() * 1.4;
    const o = 0.35 + rnd() * 0.65;
    const fall = 2.6 + rnd() * 4.2;
    const begin = rnd() * fall;
    const twinkle = 1.2 + rnd() * 2.4;
    const twStart = rnd() * twinkle;
    stars.push(
      `<circle cx="${fmt(x, 1)}" cy="0" r="${fmt(r, 1)}" fill="#fff" opacity="${fmt(
        o,
        2,
      )}"><animate attributeName="cy" from="-4" to="${
        height + 4
      }" dur="${fmt(fall, 2)}s" begin="-${fmt(
        begin,
        2,
      )}s" repeatCount="indefinite"/><animate attributeName="opacity" values="${fmt(
        o,
        2,
      )};${fmt(o * 0.2, 2)};${fmt(o, 2)}" dur="${fmt(
        twinkle,
        2,
      )}s" begin="-${fmt(twStart, 2)}s" repeatCount="indefinite"/></circle>`,
    );
  }
  return stars.join("");
};

const galagaSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulateGalaga(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 900);
  const gridTop = GRID_TOP;
  const width = board.w * PITCH;
  const shipPy = gridTop + board.h * PITCH + 34;
  const height = Math.ceil(shipPy + 47);
  const css = [
    // 太空固定为黑底，贡献色固定用 GitHub 浅色档位，避免暗色主题下绿格消失。
    ".bg{fill:#000}",
    ".cv{fill:#000}",
    ".l0{fill:#000}",
    ".l1{fill:#9be9a8}",
    ".l2{fill:#40c463}",
    ".l3{fill:#30a14e}",
    ".l4{fill:#216e39}",
    ".ml{fill:#8b949e}",
    ".glPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:700;fill:#fde047;stroke:#7c2d12;stroke-width:.4;paint-order:stroke}",
  ];
  const defs = [
    ...[0, 1, 2].flatMap((kind) => [
      enemySymbol(`gl-e${kind}-0`, kind, 0),
      enemySymbol(`gl-e${kind}-1`, kind, 1),
    ]),
    shipSymbol("gl-ship-0", 0),
    shipSymbol("gl-ship-1", 1),
    ...BOOM_FRAMES,
    SHOT_SYMBOL,
    EBOLT_SYMBOL,
  ].join("");
  const body: string[] = [];

  // 被击毁的敌机格：到命中帧用黑色盖住。
  sim.enemies.forEach((e) => {
    if (e.hitFrame !== null) {
      body.push(coverCell(e.x, e.y, e.hitFrame, total, duration, gridTop));
    }
  });

  // 敌机编队：贡献格为绿色编队块，上面叠 20px 两帧扇翅像素敌机。
  for (const e of sim.enemies) {
    const cx = fmt(cellCenterX(e.x), 1);
    const cy = fmt(cellCenterY(e.y, gridTop), 1);
    const kind = e.level >= 3 ? 2 : e.level === 2 ? 1 : 0;
    const hide =
      e.hitFrame !== null
        ? toggleAnim(
            "opacity",
            "1",
            [{ frame: e.hitFrame, value: "0" }],
            total,
            duration,
          )
        : "";
    const bobDur = fmt(1.5 + ((e.x * 3 + e.y * 2) % 7) * 0.14, 2);
    const bobStart = fmt(((e.x * 5 + e.y * 3) % 9) * 0.17, 2);
    body.push(
      `<g transform="translate(${cx},${cy})"><g opacity="1">${hide}<g><animateTransform attributeName="transform" type="translate" values="0,0;0,-1.4;0,0" dur="${bobDur}s" begin="-${bobStart}s" repeatCount="indefinite"/>${spriteFrames(
        [`gl-e${kind}-0`, `gl-e${kind}-1`],
        0.44,
      )}</g></g></g>`,
    );
  }

  // 玩家激光：沿发射列向上推进，命中帧消失。
  sim.bullets.forEach((b) => {
    if (!b.track.length) return;
    const cx = fmt(cellCenterX(b.x), 1);
    const firstY = fmt(cellCenterY(b.track[0].y, gridTop), 1);
    const trackAnim = translateAnim(
      b.track.map((p) => ({ frame: p.frame, x: b.x, y: p.y })),
      total,
      duration,
      gridTop,
    );
    const end = Math.min(
      total - 0.01,
      Math.max(b.spawnFrame + 0.5, b.endFrame),
    );
    body.push(
      `<g transform="translate(${cx},${firstY})">${trackAnim}<g opacity="0">${blinkVisible(
        b.spawnFrame,
        end,
        total,
        duration,
      )}<use href="#gl-shot" width="8" height="16" x="-4" y="-14"/></g></g>`,
    );
  });

  // 敌方红色弹幕：纯氛围循环，固定种子分布。
  let boltSeed = 0x47414c42;
  const boltRnd = () => {
    boltSeed = (Math.imul(boltSeed, 1664525) + 1013904223) >>> 0;
    return boltSeed / 4294967296;
  };
  for (let i = 0; i < 24; i++) {
    const col = Math.floor(boltRnd() * Math.max(1, sim.columns.length));
    const x = cellCenterX(
      sim.columns[Math.min(sim.columns.length - 1, col)] ?? board.w / 2,
    );
    const y0 = gridTop + 20 + boltRnd() * 70;
    const fall = 2.2 + boltRnd() * 1.8;
    const begin = boltRnd() * fall;
    const bytes = `<g><use href="#gl-ebolt" width="8" height="12" x="-4" y="-6"/><animateTransform attributeName="transform" type="translate" values="${fmt(
      x,
      1,
    )},${fmt(y0, 1)};${fmt(x, 1)},${height - 14}" dur="${fmt(
      fall,
      2,
    )}s" begin="-${fmt(begin, 2)}s" repeatCount="indefinite"/></g>`;
    body.push(bytes);
  }

  // 击毁爆炸：三帧像素爆闪，抽样控制数量。
  const boomStep = Math.max(1, Math.ceil(sim.explosions.length / 44));
  sim.explosions
    .filter((_, i) => i % boomStep === 0)
    .slice(0, 44)
    .forEach((e) => {
      const start = Math.max(1, e.frame);
      const end = Math.min(total - 0.01, start + 4);
      body.push(
        `<g transform="translate(${fmt(
          cellCenterX(e.x),
          1,
        )},${fmt(cellCenterY(e.y, gridTop), 1)})"><g opacity="0">${blinkVisible(
          start,
          end,
          total,
          duration,
        )}${spriteFrames(["gl-boom-0", "gl-boom-1", "gl-boom-2"], 0.42, 26)}</g></g>`,
      );
    });

  // 玩家飞船：底部横移追踪瞄准列，尾焰两帧。
  const ship0 = sim.ship[0];
  const shipX0 = fmt(cellCenterX(ship0.x), 1);
  const shipCellY = (shipPy - gridTop - 10) / PITCH;
  const shipTrack = translateAnim(
    sim.ship.map((p) => ({ frame: p.frame, x: p.x, y: shipCellY })),
    total,
    duration,
    gridTop,
  );
  body.push(
    `<g class="glShipT" transform="translate(${shipX0},${fmt(
      shipPy,
      1,
    )})">${shipTrack}<g><animateTransform attributeName="transform" type="translate" values="0,0;0,-2;0,0" dur="1.3s" repeatCount="indefinite"/>${spriteFrames(
      ["gl-ship-0", "gl-ship-1"],
      0.22,
      36,
    )}</g></g>`,
  );

  // 击毁飘分：抽样控制数量。
  const popStep = Math.max(1, Math.ceil(sim.scoreEvents.length / 14));
  sim.scoreEvents
    .filter((_, i) => i % popStep === 0)
    .slice(0, 14)
    .forEach((e) => {
      const start = Math.max(1, e.frame);
      const end = Math.min(total - 0.01, start + 8);
      body.push(
        `<text class="glPop" x="${fmt(cellCenterX(e.x), 1)}" y="${fmt(
          cellCenterY(e.y, gridTop) - 9,
          1,
        )}" text-anchor="middle" opacity="0">+${e.points}${blinkVisible(
          start,
          end,
          total,
          duration,
        )}</text>`,
      );
    });

  return buildSmilSvg({
    context,
    options,
    name: "galaga",
    height,
    gridTop,
    css,
    defs,
    backdrop: starField(width, height),
    body,
  });
};

export const galagaRenderer: Renderer = {
  name: "galaga",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return galagaSvg(context, options, board);
  },
};
