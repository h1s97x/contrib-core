import { pendingGameNames } from "../games";
import { getPathToPose } from "../solver/getPathToPose";
import { getBestRoute } from "../solver/getBestRoute";
import { snake4 } from "../snake";
import type { Cell } from "../sources";
import type { Grid, Snake } from "../types";
import { bombermanRenderer } from "./games/bomberman/renderer";
import { breakoutRenderer } from "./games/breakout/renderer";
import { spaceInvadersRenderer } from "./games/space-invaders/renderer";
import { minesweeperRenderer } from "./games/minesweeper/renderer";
import { pacmanRenderer } from "./games/pacman/renderer";
import { puzzleBobbleRenderer } from "./games/puzzle-bobble/renderer";
import { arcadeSnakeRenderer } from "./games/snake/renderer";
import { tetrisRenderer } from "./games/tetris/renderer";
import { mosaicRenderer } from "./mosaic";
import type { RenderContext, Renderer } from "./types";

export const renderers = {
  snake: arcadeSnakeRenderer,
  mosaic: mosaicRenderer,
  pacman: pacmanRenderer,
  breakout: breakoutRenderer,
  "space-invaders": spaceInvadersRenderer,
  "puzzle-bobble": puzzleBobbleRenderer,
  bomberman: bombermanRenderer,
  minesweeper: minesweeperRenderer,
  tetris: tetrisRenderer,
} satisfies Record<string, Renderer>;

export type RendererName = keyof typeof renderers;

export const rendererNames = Object.keys(renderers) as RendererName[];

export const isRendererName = (value: string): value is RendererName =>
  (rendererNames as string[]).includes(value);

export const resolveRenderer = (name?: string): RendererName => {
  const value = (name ?? "").trim().toLowerCase() || "snake";
  if (pendingGameNames.includes(value))
    throw new Error(
      `renderer "${value}" is registered but not implemented yet; add its Renderer and register it in src/renderers/index.ts`,
    );
  const planned = pendingGameNames.length
    ? `; planned games: ${pendingGameNames.join(" | ")}`
    : "";
  if (!isRendererName(value))
    throw new Error(
      `unsupported renderer "${value}" (available: ${rendererNames.join(" | ")})${planned}`,
    );
  return value;
};

/** 共享上下文：路径求解惰性执行，且在多个 outputs 之间只跑一次。 */
export const createRenderContext = (
  grid: Grid,
  cells: Cell[],
): RenderContext => {
  let chain: Snake[] | undefined;
  return {
    grid,
    cells,
    getSnakeChain: () => {
      if (!chain) {
        console.log("📡 computing best route");
        const route = getBestRoute(grid, snake4)!;
        route.push(...getPathToPose(route.slice(-1)[0], snake4)!);
        chain = route;
      }
      return chain;
    },
  };
};

export { createGameRenderer, gameplayFactories } from "./gameplay";
export { mosaicRenderer };
export { pacmanRenderer };
export { arcadeSnakeRenderer };
export { breakoutRenderer };
export { spaceInvadersRenderer };
export { minesweeperRenderer };
export { puzzleBobbleRenderer };
export { bombermanRenderer };
export { tetrisRenderer };
export type {
  AnimationOptions,
  RenderContext,
  RenderOptions,
  Renderer,
} from "./types";
