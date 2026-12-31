import { expect, it } from "bun:test";
import { arcadeGames, gameNames } from "../games";
import { parseEntry } from "../outputsOptions";
import {
  createRenderContext,
  rendererNames,
  renderers,
  resolveRenderer,
} from "../renderers";
import type { Cell } from "../sources";
import { cellsToGrid } from "../cellsToGrid";
import * as grids from "../solver/__fixtures__/grid";
import { getColor } from "../types";

const grid = grids.realistic;
const cells: Cell[] = [];
for (let x = 0; x < grid.width; x++)
  for (let y = 0; y < grid.height; y++)
    cells.push({
      x,
      y,
      date: "",
      count: getColor(grid, x, y),
      level: getColor(grid, x, y),
    });

const render = (name: string) => {
  const out = parseEntry(`out.svg?game=${name}`)!;
  return renderers[name as keyof typeof renderers].createSvg(
    createRenderContext(grid, cells),
    {
      drawOptions: out.drawOptions,
      animationOptions: out.animationOptions,
      paletteName: out.paletteName,
    },
  );
};

it("registers every game as a renderer", () => {
  for (const game of arcadeGames) {
    expect(game.status).toBe("ready");
    expect(rendererNames).toContain(game.name);
    expect(resolveRenderer(game.name)).toBe(game.name);
  }
});

const smilGames = new Set([
  "pacman",
  "breakout",
  "tetris",
  "space-invaders",
  "minesweeper",
  "puzzle-bobble",
  "bomberman",
]);

for (const name of [
  "pacman",
  "breakout",
  "tetris",
  "space-invaders",
  "minesweeper",
  "puzzle-bobble",
  "bomberman",
])
  it(`renders ${name} with a dedicated arcade renderer`, () => {
    const svg = render(name);
    expect(svg).toContain("<svg");
    expect(svg).toContain(`${name} arcade`);
    expect(svg).toContain("rules and renderer independently implemented");
    expect((svg.match(/class="g l\d"/g) ?? []).length).toBe(cells.length);
    expect(svg).toContain("prefers-color-scheme");
    expect(svg).toContain("prefers-reduced-motion");
    expect(svg).not.toContain("@keyframes e0");
    if (smilGames.has(name)) {
      expect(svg).toContain(`width="${grid.width * 22}"`);
      expect(svg).toContain("<animate");
      // 参考玩法的方块只做离散填色变化，其余街机玩法用 transform 轨道。
      expect(svg).toContain(
        name === "tetris"
          ? 'attributeName="fill"'
          : 'attributeName="transform"',
      );
      const durations = [...svg.matchAll(/dur="([0-9.]+)s"/g)].map((m) =>
        Number(m[1]),
      );
      // 稀疏夹具里部分玩法只跑十几帧（如 puzzle-bobble 约 10 帧 × 160ms ≈ 1.6s）；
      // 参考项目节奏下的长循环由下方 dense 网格用例守门。
      expect(Math.max(...durations)).toBeGreaterThanOrEqual(1.5);
    } else {
      expect(svg).toContain("transform:translate");
    }
    expect(svg.length).toBeLessThan(1_800_000);
  });

it("renders snake with the original contrib-snake renderer", () => {
  const out = parseEntry("out.svg?game=snake")!;
  const base = createRenderContext(grid, cells);
  let solverCalls = 0;
  const context = {
    ...base,
    getSnakeChain: () => {
      solverCalls++;
      return base.getSnakeChain!();
    },
  };
  const svg = renderers.snake.createSvg(context, {
    drawOptions: out.drawOptions,
    animationOptions: out.animationOptions,
    paletteName: out.paletteName,
  });
  expect(solverCalls).toBe(1);
  expect(svg).toContain(
    "Generated with https://github.com/h1s97x/contrib-core",
  );
  expect(svg).not.toContain("snake arcade");
  expect((svg.match(/class="c"/g) ?? []).length).toBeGreaterThan(0);
  expect(svg).toContain('class="s s0"');
  expect(svg).toContain(":root");
  expect(svg).toContain("@keyframes");
  expect(svg).toContain(`width="${(grid.width + 2) * 16}"`);
});

it("gives each game a distinct animation", () => {
  const svgs = gameNames.map(render);
  expect(new Set(svgs).size).toBe(svgs.length);
});

it("renders month labels from dated contribution cells on the 22px-column canvas", () => {
  const dated: Cell[] = cells.map((c) => ({
    ...c,
    date: c.x < 12 ? `2026-${String(c.x + 1).padStart(2, "0")}-01` : "",
  }));
  const out = parseEntry("out.svg?game=pacman")!;
  const svg = renderers.pacman.createSvg(createRenderContext(grid, dated), {
    drawOptions: out.drawOptions,
    animationOptions: out.animationOptions,
    paletteName: out.paletteName,
  });
  expect(svg).toContain(`width="${grid.width * 22}"`);
  for (let m = 1; m <= 12; m++) expect(svg).toContain(`>${m}月</text>`);
});

it("keeps SMIL arcade timelines on a reference-like scale for dense grids", () => {
  let seed = 20261116;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const dense: Cell[] = [];
  for (let x = 0; x < 53; x++)
    for (let y = 0; y < 7; y++) {
      const level = Math.floor(rand() * 5);
      const date = new Date(Date.UTC(2026, 0, 1) + (x * 7 + y) * 86400000);
      dense.push({
        x,
        y,
        date: date.toISOString().slice(0, 10),
        count: level,
        level,
      });
    }
  const denseGrid = cellsToGrid(dense);
  const out = parseEntry("out.svg?game=pacman")!;
  const svg = renderers.pacman.createSvg(
    createRenderContext(denseGrid, dense),
    {
      drawOptions: out.drawOptions,
      animationOptions: out.animationOptions,
      paletteName: out.paletteName,
    },
  );
  expect(svg).toContain('width="1166"');
  for (let m = 1; m <= 12; m++) expect(svg).toContain(`>${m}月</text>`);
  const durations = [...svg.matchAll(/dur="([0-9.]+)s"/g)].map((m) =>
    Number(m[1]),
  );
  expect(Math.max(...durations)).toBeGreaterThanOrEqual(30);
  expect(svg.length).toBeLessThan(1_800_000);
});
