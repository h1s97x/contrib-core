import { expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..", "..");
const entrypoint = path.join(repoRoot, "entrypoint.sh");

const cleanEnv = (): Record<string, string> => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  for (const key of [
    "PLUGIN_PLATFORM",
    "PLUGIN_USERNAME",
    "PLUGIN_DAYS",
    "PLUGIN_METRIC",
    "PLUGIN_THEME",
    "PLUGIN_OUTPUT",
    "PLUGIN_OUTPUTS",
    "PLUGIN_RENDERER",
    "PLUGIN_GAME",
    "PLUGIN_TOKEN",
    "PLUGIN_BASE_URL",
  ]) {
    delete env[key];
  }
  return env;
};

it(
  "keeps the workspace as cwd and invokes cli from the script directory",
  () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "contrib-core-entry-"));
    try {
      const binDir = path.join(tmp, "bin");
      const workspace = path.join(tmp, "workspace");
      fs.mkdirSync(binDir);
      fs.mkdirSync(workspace);

      const fakeBun = path.join(binDir, "bun");
      fs.writeFileSync(
        fakeBun,
        `#!/usr/bin/env bash
printf '%s\\n' "$PWD" > .fake-bun-pwd
printf '%s\\n' "$@" > .fake-bun-args
if [ -f "$1" ]; then printf 'exists\\n' > .fake-bun-cli; else printf 'missing\\n' > .fake-bun-cli; fi
cli_root="$(cd "$(dirname "$1")/.." && pwd -P)"
entry_root="$(cd "$(dirname "$ENTRYPOINT_PATH")" && pwd -P)"
if [ "$cli_root" = "$entry_root" ]; then printf 'match\\n' > .fake-bun-root; else printf 'mismatch:%s:%s\\n' "$entry_root" "$cli_root" > .fake-bun-root; fi
`,
        { mode: 0o755 },
      );

      const env = cleanEnv();
      env.PATH = `${binDir}${path.delimiter}${env.PATH ?? ""}`;
      env.ENTRYPOINT_PATH = entrypoint.replace(/\\/g, "/");
      env.PLUGIN_PLATFORM = "github";
      env.PLUGIN_USERNAME = "alice";
      env.PLUGIN_THEME = "both";
      env.PLUGIN_OUTPUT = "snake.svg";

      const result = spawnSync("bash", [entrypoint], {
        cwd: workspace,
        env,
        encoding: "utf8",
        timeout: 10_000,
      });
      expect(result.status).toBe(0);

      const capturedPwd = fs
        .readFileSync(path.join(workspace, ".fake-bun-pwd"), "utf8")
        .trim();
      // The marker file only exists in the workspace because the fake bun ran
      // with the workspace as cwd (not /app inside the plugin image).
      expect(path.basename(capturedPwd)).toBe("workspace");
      expect(capturedPwd).not.toMatch(/^\/app(\/|$)/);

      const args = fs
        .readFileSync(path.join(workspace, ".fake-bun-args"), "utf8")
        .trim()
        .split(/\r?\n/);
      const cliPath = args[0]!;
      // The workspace path differs between CNB (/workspace) and local clones;
      // compare inside bash so both sides use the same mount/path style.
      expect(
        fs.readFileSync(path.join(workspace, ".fake-bun-root"), "utf8").trim(),
      ).toBe("match");
      expect(cliPath.endsWith("/src/cli.ts")).toBe(true);
      expect(cliPath).not.toMatch(/^\/app(\/|$)/);
      expect(
        fs.readFileSync(path.join(workspace, ".fake-bun-cli"), "utf8").trim(),
      ).toBe("exists");
      expect(args).toContain("--platform=github");
      expect(args).toContain("--user=alice");
      expect(args).toContain("--output=snake.svg");
      expect(args).toContain("--output=./snake-dark.svg?palette=github-dark");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  },
  { timeout: 20_000 },
);
