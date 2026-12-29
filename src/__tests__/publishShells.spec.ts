import { expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..", "..");
const script = path.join(repoRoot, "scripts", "publish-shells.sh");

const cleanEnv = (): Record<string, string> => {
  const blocked = new Set([
    "cnb_token",
    "github_token",
    "shells_dir",
    "git_call_log",
    "fake_cnb_sha",
    "fake_gh_sha",
  ]);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !blocked.has(key.toLowerCase())) {
      env[key] = value;
    }
  }
  return env;
};

const runPublish = (env: Record<string, string>) =>
  spawnSync("bash", [script, "v3.6.0"], {
    cwd: repoRoot,
    env,
    encoding: "utf8",
    timeout: 60_000,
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

const makeOfflineFixture = (cnbSha: string, ghSha: string) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "contrib-publish-"));
  const bin = path.join(root, "bin");
  const shells = path.join(root, "shells");
  const log = path.join(root, "git.log");
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(path.join(shells, "contrib-arcade-snake", ".git"), {
    recursive: true,
  });

  const npx = ["#!/usr/bin/env bash", "exit 0", ""].join("\n");
  fs.writeFileSync(path.join(bin, "npx"), npx, { mode: 0o755 });

  const gitScript = [
    "#!/usr/bin/env bash",
    "set -eu",
    'printf "%s\\n" "$*" >> "$GIT_CALL_LOG"',
    'while [ "${1:-}" = "-c" ]; do shift 2; done',
    'cmd="${1:-}"',
    'case "$cmd" in',
    "  ls-remote)",
    '    url="${2:-}"',
    '    case "$url" in',
    '      *cnb.cool*) printf "%s\\trefs/heads/main\\n" "${FAKE_CNB_SHA:-}" ;;',
    '      *github.com*) printf "%s\\trefs/heads/main\\n" "${FAKE_GH_SHA:-}" ;;',
    "      *) exit 1 ;;",
    "    esac",
    "    ;;",
    "  fetch|reset|add|diff|commit|init|push) exit 0 ;;",
    '  *) echo "unexpected git command: $*" >&2; exit 1 ;;',
    "esac",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(bin, "git"), gitScript, { mode: 0o755 });

  const env = cleanEnv();
  const basePath =
    Object.entries(env).find(([key]) => key.toLowerCase() === "path")?.[1] ??
    "";
  for (const key of Object.keys(env)) {
    if (key.toLowerCase() === "path") delete env[key];
  }
  env.CNB_TOKEN = "fake-cnb-token";
  env.GITHUB_TOKEN = "fake-github-token";
  env.SHELLS_DIR = shells;
  env.GIT_CALL_LOG = log;
  env.FAKE_CNB_SHA = cnbSha;
  env.FAKE_GH_SHA = ghSha;
  env.PATH = `${bin}${path.delimiter}${basePath}`;
  return { root, env, log };
};

it(
  "refuses to push when CNB and GitHub mains diverge",
  () => {
    const fixture = makeOfflineFixture("cnb-sha-111", "github-sha-222");
    try {
      const result = runPublish(fixture.env);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("mirrors diverged");
      expect(result.stderr).toContain("refusing to push");
      expect(result.stderr).toContain("contrib-arcade-snake");
      expect(result.stderr).not.toContain("fake-cnb-token");
      expect(result.stderr).not.toContain("fake-github-token");
      expect(result.stdout).not.toContain("fake-cnb-token");
      const log = fs.existsSync(fixture.log)
        ? fs.readFileSync(fixture.log, "utf8")
        : "";
      expect(log).toContain("ls-remote");
      expect(log).not.toContain(" push ");
    } finally {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    }
  },
  { timeout: 120_000 },
);

it(
  "pushes only after both mirrors agree on main",
  () => {
    const fixture = makeOfflineFixture("same-sha-333", "same-sha-333");
    try {
      const result = runPublish(fixture.env);
      expect(result.status).toBe(0);
      expect(result.stderr).not.toContain("fake-cnb-token");
      expect(result.stderr).not.toContain("fake-github-token");
      const log = fs.readFileSync(fixture.log, "utf8");
      expect(log).toContain("ls-remote");
      expect(log).toContain(
        "push -q https://cnb.cool/h1s97x/plugins/contrib-arcade-snake.git main:main",
      );
      expect(log).toContain(
        "push -q https://github.com/h1s97x/contrib-arcade-snake.git main:main",
      );
    } finally {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    }
  },
  { timeout: 120_000 },
);
