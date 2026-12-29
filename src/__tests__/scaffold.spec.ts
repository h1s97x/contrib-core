import { expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..", "..");
const scaffold = path.join(repoRoot, "scripts", "scaffold-shells.ts");

it(
  "regenerates clean shell dirs and forwards every core input",
  () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "contrib-shells-"));
    try {
      const stale = path.join(out, "contrib-arcade-snake", "stale.txt");
      fs.mkdirSync(path.dirname(stale), { recursive: true });
      fs.writeFileSync(stale, "old");

      const result = spawnSync(
        process.execPath,
        [scaffold, `--out=${out}`, "--core-ref=v9.9.9"],
        { cwd: repoRoot, encoding: "utf8", timeout: 10_000 },
      );
      expect(result.status).toBe(0);
      expect(fs.existsSync(stale)).toBe(false);

      const shellDir = path.join(out, "contrib-arcade-snake");
      const action = fs.readFileSync(path.join(shellDir, "action.yml"), "utf8");
      expect(action).toContain("- uses: h1s97x/contrib-core@v9.9.9");
      expect(action).toContain("renderer: snake");
      expect(action).toContain("cnb_token: ${{ inputs.cnb_token }}");
      expect(action).toContain("gitlab_token: ${{ inputs.gitlab_token }}");
      expect(action).toContain("days: ${{ inputs.days }}");
      expect(action).toContain("base_url: ${{ inputs.base_url }}");
      expect(action).toContain("svg_out_path: ${{ inputs.svg_out_path }}");
      expect(
        fs.readFileSync(path.join(shellDir, "README.md"), "utf8"),
      ).toContain("cnb_token");
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  },
  { timeout: 20_000 },
);
