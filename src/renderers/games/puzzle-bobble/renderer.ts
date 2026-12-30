import type { RenderContext, RenderOptions, Renderer } from "../../types";
import { boardOf } from "../shared";
import {
  GRID_TOP,
  PITCH,
  blinkVisible,
  buildSmilSvg,
  cellCenterX,
  cellCenterY,
  fmt,
  pixelTranslateAnim,
  spriteFrames,
  timelineSeconds,
  toggleAnim,
  translateAnim,
} from "../smil";
import { simulatePuzzleBobble } from "./core";

const BUBBLE_COLORS = ["#3498db", "#f1c40f", "#e74c3c", "#2ecc71"];

/** 泡泡颜色按格坐标确定性打散成四色，不再按贡献档位把大片格染成同一种色。 */
const bubbleColorAt = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) % BUBBLE_COLORS.length;
};

/** 36×36 像素风发射炮，两帧交替亮指示灯。 */
const cannonSymbol = (id: string, frame: number) => {
  const r = (x: number, y: number, w: number, h: number, fill: string) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  return `<symbol id="${id}" viewBox="0 0 36 36">${[
    r(14, 10, 8, 12, "#64748b"),
    r(14, 10, 2, 12, "#94a3b8"),
    r(20, 10, 2, 12, "#475569"),
    r(12, 8, 12, 4, "#f59e0b"),
    r(12, 8, 12, 2, "#fbbf24"),
    r(15, 8, 6, 2, "#92400e"),
    r(6, 20, 24, 10, "#475569"),
    r(6, 20, 24, 2, "#64748b"),
    r(10, 22, 16, 6, "#334155"),
    r(8, 24, 2, 2, frame === 0 ? "#fbbf24" : "#fde68a"),
    r(26, 24, 2, 2, frame === 0 ? "#38bdf8" : "#0ea5e9"),
    r(4, 28, 28, 4, "#1e293b"),
    r(4, 28, 28, 2, "#0f172a"),
    r(2, 26, 2, 6, "#334155"),
    r(32, 26, 2, 6, "#334155"),
  ].join("")}</symbol>`;
};

const bubbleAt = (color: string, shine = "") =>
  `<circle class="pbBub" r="9" fill="${color}"/><circle class="pbHi" cx="-3" cy="-3.2" r="2.3">${shine}</circle><circle class="pbHi" cx="2.7" cy="1.3" r="1"/>`;

const puzzleBobbleSvg = (
  context: RenderContext,
  options: RenderOptions,
  board: ReturnType<typeof boardOf>,
) => {
  const sim = simulatePuzzleBobble(board);
  const total = sim.totalFrames;
  const duration = timelineSeconds(options, total, 3600);
  const gridTop = GRID_TOP;
  const width = board.w * PITCH;
  const shooterY = gridTop + board.h * PITCH + 34;
  const muzzleY = shooterY - 13;
  const height = 250;
  const css = [
    // 贡献格在 DOM 中保留（计数用），泡泡场改画成一格一格的浅色圆槽。
    ".g{opacity:0}",
    ".pbSlot{fill:var(--g0)}",
    ".pbBub{stroke:#0f172a;stroke-opacity:.16;stroke-width:1}",
    ".pbHi{fill:#fff;opacity:.55}",
    ".pbAim{stroke:var(--fg);stroke-width:1.2;stroke-dasharray:2 4;stroke-linecap:round;opacity:.55}",
    ".pbRing{fill:none;stroke-width:2}",
    ".pbSpark{fill:#fff}",
    ".pbPop{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:700;fill:#f59e0b;stroke:var(--bg);stroke-width:.5;paint-order:stroke}",
    '.pbNext{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:9px;font-weight:700;fill:var(--fg);opacity:.8;letter-spacing:.5px}',
  ];
  const defs = [
    cannonSymbol("pb-cannon-0", 0),
    cannonSymbol("pb-cannon-1", 1),
  ].join("");
  const body: string[] = [];

  // 圆槽底：每个贡献格一个浅色圆（颜色跟随主题的 0 档）。
  body.push(
    `<g class="pbSlots">${board.points
      .map(
        (p) =>
          `<circle class="pbSlot" cx="${fmt(cellCenterX(p.x), 1)}" cy="${fmt(
            cellCenterY(p.y, gridTop),
            1,
          )}" r="9"/>`,
      )
      .join("")}</g>`,
  );

  const clearAt = new Map<string, number>();
  for (const c of sim.cleared) clearAt.set(`${c.x}:${c.y}`, c.frame);

  // 泡泡：四色 18px 圆泡泡叠在圆槽上，命中帧消失，带轻微浮动。
  const bubbles = sim.bubbles.map((b) => {
    const cx = fmt(cellCenterX(b.x), 1);
    const cy = fmt(cellCenterY(b.y, gridTop), 1);
    const color = BUBBLE_COLORS[bubbleColorAt(b.x, b.y)];
    const clearFrame = clearAt.get(`${b.x}:${b.y}`);
    const hide =
      clearFrame === undefined
        ? ""
        : toggleAnim(
            "opacity",
            "1",
            [{ frame: clearFrame, value: "0" }],
            total,
            duration,
          );
    const bobDur = fmt(1.8 + bubbleColorAt(b.y, b.x) * 0.22, 2);
    const bobStart = fmt(((b.x * 7 + b.y * 3) % 11) * 0.19, 2);
    const shineStartRaw = ((b.x * 13 + b.y * 7) % 17) * (duration / 17);
    const shineStart = fmt(shineStartRaw, 2);
    const shine = `<animate attributeName="opacity" values=".55;.2;.55" keyTimes="0;.5;1" dur="${fmt(
      duration,
    )}s"${shineStartRaw > 0 ? ` begin="-${shineStart}s"` : ""} repeatCount="indefinite"/>`;
    return `<g transform="translate(${cx},${cy})"><g opacity="1">${hide}<g><animateTransform attributeName="transform" type="translate" values="0,0;0,-1;0,0" dur="${bobDur}s" begin="-${bobStart}s" repeatCount="indefinite"/>${bubbleAt(color, shine)}</g></g></g>`;
  });
  body.push(`<g class="pbBubbles">${bubbles.join("")}</g>`);

  // 瞄准虚线与飞行泡泡：沿发射轨迹从炮口飞向目标格中心。
  sim.shots.forEach((s) => {
    const startX = cellCenterX(s.track[0].x);
    const endX = cellCenterX(s.targetX);
    const endY = cellCenterY(s.targetY, gridTop);
    const color = BUBBLE_COLORS[bubbleColorAt(s.targetX, s.targetY)];
    const flight = pixelTranslateAnim(
      s.track.map((p, i) => ({
        frame: p.frame,
        x: i === 0 ? startX : cellCenterX(p.x),
        y: i === 0 ? muzzleY : cellCenterY(p.y, gridTop),
      })),
      total,
      duration,
    );
    body.push(
      `<line class="pbAim" x1="${fmt(startX, 1)}" y1="${fmt(
        muzzleY,
        1,
      )}" x2="${fmt(endX, 1)}" y2="${fmt(
        endY,
        1,
      )}" opacity="0">${blinkVisible(s.spawnFrame, s.endFrame, total, duration)}</line>`,
      `<g transform="translate(${fmt(startX, 1)},${fmt(
        muzzleY,
        1,
      )})" opacity="0">${blinkVisible(
        s.spawnFrame,
        s.endFrame,
        total,
        duration,
      )}${flight}${bubbleAt(color)}</g>`,
    );
  });

  // 爆裂圆环：被消掉的泡泡在命中帧炸开一圈同色扩散环。
  sim.cleared.forEach((c) => {
    if (c.drop) return;
    const color = BUBBLE_COLORS[bubbleColorAt(c.x, c.y)];
    const start = Math.max(1, c.frame);
    body.push(
      `<g transform="translate(${fmt(cellCenterX(c.x), 1)},${fmt(
        cellCenterY(c.y, gridTop),
        1,
      )})" opacity="0">${blinkVisible(
        start,
        c.frame + 0.35,
        total,
        duration,
      )}<circle class="pbRing" r="4" stroke="${color}"><animate attributeName="r" values="5;13" dur=".5s" repeatCount="indefinite"/><animate attributeName="opacity" values=".95;0" dur=".5s" repeatCount="indefinite"/></circle><circle class="pbSpark" r="2.4"><animate attributeName="opacity" values="1;0" dur=".5s" repeatCount="indefinite"/></circle></g>`,
    );
  });

  // 悬空掉落的泡泡：沿弧线落到画布下方。
  sim.drops.forEach((d) => {
    const color = BUBBLE_COLORS[bubbleColorAt(d.x, d.y)];
    const start = Math.max(1, d.frame);
    const dir = d.x % 2 === 0 ? 1 : -1;
    body.push(
      `<g transform="translate(${fmt(cellCenterX(d.x), 1)},${fmt(
        cellCenterY(d.y, gridTop),
        1,
      )})" opacity="0">${blinkVisible(
        start,
        d.frame + 0.75,
        total,
        duration,
      )}<g><animateTransform attributeName="transform" type="translate" values="0,0;${fmt(
        dir * 2,
        1,
      )},28;${fmt(-dir * 3, 1)},72;${fmt(dir * 2, 1)},130;0,210" dur="2.7s" repeatCount="indefinite"/>${bubbleAt(color)}</g></g>`,
    );
  });

  // 得分飘字。
  sim.scoreEvents.forEach((e) => {
    const start = Math.max(1, e.frame);
    body.push(
      `<text class="pbPop" x="${fmt(cellCenterX(e.x), 1)}" y="${fmt(
        cellCenterY(e.y, gridTop) - 12,
        1,
      )}" text-anchor="middle" opacity="0">+${e.points}${blinkVisible(
        start,
        e.frame + 0.9,
        total,
        duration,
      )}</text>`,
    );
  });

  // 发射炮：沿目标列滑行，炮口装着当前泡泡（两帧指示灯）。
  const shooter0 = sim.shooter[0];
  const shooterCellY = (shooterY - gridTop - 10) / PITCH;
  const shooterTrack = translateAnim(
    sim.shooter.map((p) => ({ frame: p.frame, x: p.x, y: shooterCellY })),
    total,
    duration,
    gridTop,
  );
  const loaded = sim.shots
    .map((s, i) => {
      const from = i === 0 ? 1 : sim.shots[i - 1].spawnFrame;
      const to = s.spawnFrame;
      if (to <= from) return "";
      const color = BUBBLE_COLORS[bubbleColorAt(s.targetX, s.targetY)];
      return `<g opacity="0">${blinkVisible(
        from,
        to,
        total,
        duration,
      )}<g transform="translate(0,-13)">${bubbleAt(color)}</g></g>`;
    })
    .filter(Boolean)
    .join("");
  body.push(
    `<g class="pbShT" transform="translate(${fmt(
      cellCenterX(shooter0.x),
      1,
    )},${fmt(shooterY, 1)})">${shooterTrack}${spriteFrames(
      ["pb-cannon-0", "pb-cannon-1"],
      0.5,
      36,
    )}${loaded}</g>`,
  );

  // NEXT 预览：固定在右下角，显示下一颗将要装填的泡泡颜色。
  if (sim.shots.length >= 2) {
    const nextX = width - 30;
    const nextY = shooterY + 4;
    const previews = sim.shots
      .slice(1)
      .map((s, idx) => {
        const from = idx === 0 ? 0 : sim.shots[idx - 1].spawnFrame;
        const to = sim.shots[idx].spawnFrame;
        const color = BUBBLE_COLORS[bubbleColorAt(s.targetX, s.targetY)];
        return `<g opacity="${from <= 0 ? "1" : "0"}">${blinkVisible(
          from,
          to,
          total,
          duration,
        )}<circle class="pbSlot" r="10"/>${bubbleAt(color)}</g>`;
      })
      .join("");
    const nextEnd = sim.shots[sim.shots.length - 2].spawnFrame;
    body.push(
      `<g transform="translate(${fmt(nextX, 1)},${fmt(
        nextY,
        1,
      )})">${previews}</g>`,
      `<text class="pbNext" x="${fmt(nextX, 1)}" y="${fmt(
        nextY - 15,
        1,
      )}" text-anchor="middle" opacity="1">NEXT${blinkVisible(
        0,
        nextEnd,
        total,
        duration,
      )}</text>`,
    );
  }

  return buildSmilSvg({
    context,
    options,
    name: "puzzle-bobble",
    height,
    gridTop,
    css,
    defs,
    body,
  });
};

export const puzzleBobbleRenderer: Renderer = {
  name: "puzzle-bobble",
  createSvg: (context, options) => {
    const board = boardOf(context.grid, context.cells);
    return puzzleBobbleSvg(context, options, board);
  },
};
