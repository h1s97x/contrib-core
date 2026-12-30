import { minifyCss } from "../../../render/css-utils";
import { h } from "../../../render/xml-utils";
import type { Grid, Point, Snake } from "../../../types";
import type {
  AnimationOptions,
  DrawOptions,
  RenderContext,
  RenderOptions,
  Renderer,
} from "../../types";
import {
  createGrid,
  createLivingCells,
  createSnake,
  generateColorVar,
} from "./core";

/**
 * contrib-snake 原版渲染器：输出格式、尺寸、关键帧与 contrib-snake
 * 当前版本保持一致，供默认 snake 皮肤与 contrib-arcade-snake 壳复用。
 */
export const createSnakeSvg = (
  grid: Grid,
  cells: Point[] | null,
  chain: Snake[],
  drawOptions: DrawOptions,
  animationOptions: AnimationOptions,
) => {
  const { sizeCell, sizeDot } = drawOptions;
  const width = (grid.width + 2) * sizeCell;

  // 上下留白对称：内容（首行顶部到末行底部）上下各留 2 格
  const padY = sizeCell * 2;
  const contentTop = (sizeCell - sizeDot) / 2;
  const contentBottom = (grid.height - 1) * sizeCell + (sizeCell + sizeDot) / 2;
  const viewBoxMinY = contentTop - padY;
  const height = contentBottom - contentTop + padY * 2;

  const duration = animationOptions.stepDurationMs * chain.length;

  const livingCells = createLivingCells(grid, chain, cells);

  const elements = [
    createGrid(livingCells, drawOptions, duration),
    createSnake(chain, drawOptions, duration),
  ];

  const viewBox = [-sizeCell, viewBoxMinY, width, height].join(" ");

  const style =
    generateColorVar(drawOptions) +
    elements
      .map((e) => e.styles)
      .flat()
      .join("\n");

  const svg = [
    h("svg", {
      viewBox,
      width,
      height,
      xmlns: "http://www.w3.org/2000/svg",
    }).replace("/>", ">"),

    "<desc>",
    "Generated with https://github.com/h1s97x/contrib-core",
    "</desc>",

    "<style>",
    minifyCss(style),
    "</style>",

    ...elements.map((e) => e.svgElements).flat(),

    "</svg>",
  ].join("");

  return svg;
};

export const arcadeSnakeRenderer: Renderer = {
  name: "snake",
  createSvg: (context: RenderContext, options: RenderOptions) =>
    createSnakeSvg(
      context.grid,
      context.cells,
      context.getSnakeChain!(),
      options.drawOptions,
      options.animationOptions,
    ),
};
