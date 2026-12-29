import { expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import * as path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..", "..");
const cli = path.join(repoRoot, "src", "cli.ts");

const cleanEnv = () => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  for (const key of [
    "INPUT_OUTPUTS",
    "INPUT_SVG_OUT_PATH",
    "PLUGIN_OUTPUTS",
    "PLUGIN_OUTPUT",
    "PLUGIN_METRIC",
    "PLUGIN_DAYS",
    "PLUGIN_RENDERER",
    "PLUGIN_GAME",
    "PLUGIN_USERNAME",
    "PLUGIN_TOKEN",
    "PLUGIN_BASE_URL",
  ]) {
    delete env[key];
  }
  return env;
};

const runCli = (args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], {
    cwd: repoRoot,
    env: cleanEnv(),
    encoding: "utf8",
    timeout: 10_000,
  });

const expectFailure = (args: string[], message: RegExp) => {
  const result = runCli(args);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(message);
};

it(
  "rejects a run without any output",
  () => {
    expectFailure(
      ["--platform=github", "--user=alice"],
      /no output configured/,
    );
  },
  { timeout: 20_000 },
);

it(
  "rejects malformed output entries",
  () => {
    expectFailure(
      ["--platform=github", "--user=alice", "--output=not-an-svg"],
      /invalid output entry "not-an-svg"/,
    );
  },
  { timeout: 20_000 },
);

it(
  "rejects invalid metric values instead of falling back to score",
  () => {
    expectFailure(
      ["--platform=cnb", "--user=alice", "--metric=weekly", "--output=out.svg"],
      /invalid metric "weekly"/,
    );
  },
  { timeout: 20_000 },
);

it(
  "rejects invalid days instead of falling back to 365",
  () => {
    for (const days of ["0", "abc", "1.5", "-7"]) {
      expectFailure(
        [
          "--platform=github",
          "--user=alice",
          `--days=${days}`,
          "--output=out.svg",
        ],
        new RegExp(`invalid days "${days}"`),
      );
    }
  },
  { timeout: 30_000 },
);

it(
  "rejects unknown palettes before fetching data",
  () => {
    expectFailure(
      ["--platform=github", "--user=alice", "--output=out.svg?palette=nope"],
      /unsupported palette "nope"/,
    );
  },
  { timeout: 20_000 },
);
