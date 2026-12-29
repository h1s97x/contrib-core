import { expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import * as path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..", "..");
const script = path.join(repoRoot, "scripts", "publish-shells.sh");

const cleanEnv = (): Record<string, string> => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  delete env.CNB_TOKEN;
  delete env.GITHUB_TOKEN;
  return env;
};

const runPublish = (env: Record<string, string>) =>
  spawnSync("bash", [script, "v3.6.0"], {
    cwd: repoRoot,
    env,
    encoding: "utf8",
    timeout: 10_000,
  });

it(
  "fails fast when both mirror credentials are missing",
  () => {
    const result = runPublish(cleanEnv());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("missing required credentials");
    expect(result.stderr).toContain("CNB_TOKEN");
    expect(result.stderr).toContain("GITHUB_TOKEN");
  },
  { timeout: 20_000 },
);

it(
  "refuses a partial publish when only one mirror credential is present",
  () => {
    const env = cleanEnv();
    env.CNB_TOKEN = "fake-cnb-token";
    const result = runPublish(env);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "missing required credentials: GITHUB_TOKEN",
    );
    expect(result.stderr).not.toContain("fake-cnb-token");
    expect(result.stdout).not.toContain("fake-cnb-token");
  },
  { timeout: 20_000 },
);
