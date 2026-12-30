import { it, expect } from "bun:test";
import * as fs from "fs";
import * as path from "path";
import { createSnakeSvg } from "../../renderers/games/snake/renderer";
import type { DrawOptions } from "../../renderers/types";
import * as grids from "../../solver/__fixtures__/grid";
import { snake3 as snake } from "../../snake";
import { getBestRoute } from "../../solver/getBestRoute";

const drawOptions: DrawOptions = {
  sizeDotBorderRadius: 2,
  sizeCell: 16,
  sizeDot: 12,
  colorDotBorder: "#1b1f230a",
  colorDots: { 1: "#9be9a8", 2: "#40c463", 3: "#30a14e", 4: "#216e39" },
  colorEmpty: "#ebedf0",
  colorSnake: "purple",
  dark: {
    colorEmpty: "#161b22",
    colorDots: { 1: "#01311f", 2: "#034525", 3: "#0f6d31", 4: "#00c647" },
  },
};

const animationOptions = { stepDurationMs: 100 };

const dir = path.resolve(__dirname, "__snapshots__");

try {
  fs.mkdirSync(dir);
} catch (err) {}

for (const [key, grid] of Object.entries(grids))
  it(`should generate ${key} svg`, async () => {
    const chain = [snake, ...getBestRoute(grid, snake)!];

    const svg = createSnakeSvg(
      grid,
      null,
      chain,
      drawOptions,
      animationOptions,
    );

    expect(svg).toBeDefined();

    const output = path.resolve(dir, key + ".svg");
    const expected = fs.readFileSync(output, "utf8").replace(/\r\n/g, "\n");
    expect(svg).toBe(expected);

    fs.writeFileSync(output, svg);
  });
