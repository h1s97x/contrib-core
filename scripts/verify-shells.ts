/**
 * 冒烟检查 8 个壳目录：产物、README 本地引用、action.yml 的不可变引用。
 * 用法：bun scripts/verify-shells.ts [--out=shells] [--core-ref=vX.Y.Z]
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { CORE_REPO, shellTargets } from "../src/games";

const argv = process.argv.slice(2);
const outDir = path.resolve(
  argv.find((a) => a.startsWith("--out="))?.slice("--out=".length) ?? "shells",
);
const expectedCoreRef = argv
  .find((a) => a.startsWith("--core-ref="))
  ?.slice("--core-ref=".length);
const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pinnedCoreRef = new RegExp(
  `- uses: ${escapeRegExp(CORE_REPO)}@v\\d+\\.\\d+\\.\\d+`,
);

let failed = 0;
const rows: string[] = [];

for (const g of shellTargets) {
  const dir = path.join(outDir, g.shellRepo.split("/").at(-1) ?? g.name);
  const problems: string[] = [];
  const light = path.join(dir, `${g.name}.svg`);
  const dark = path.join(dir, `${g.name}-dark.svg`);

  for (const [label, file] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    if (!fs.existsSync(file)) {
      problems.push(`missing ${label} svg`);
      continue;
    }
    const svg = fs.readFileSync(file, "utf8");
    if (!svg.startsWith("<svg")) problems.push(`${label}: not an svg`);
    const rects = (svg.match(/<rect\b/g) ?? []).length;
    if (rects < 371) problems.push(`${label}: only ${rects} cells`);
    if (svg.length < 10_000) {
      problems.push(`${label}: too small (${svg.length}B)`);
    }
  }

  const readme = path.join(dir, "README.md");
  if (!fs.existsSync(readme)) problems.push("missing README");
  else {
    const text = fs.readFileSync(readme, "utf8");
    if (!text.includes(`./${g.name}.svg`)) {
      problems.push("README missing light preview");
    }
    if (!text.includes(`./${g.name}-dark.svg`)) {
      problems.push("README missing dark preview");
    }
  }

  const action = path.join(dir, "action.yml");
  if (!fs.existsSync(action)) problems.push("missing action.yml");
  else {
    const text = fs.readFileSync(action, "utf8");
    if (!pinnedCoreRef.test(text)) {
      problems.push("core ref not pinned to vX.Y.Z");
    }
    if (
      expectedCoreRef &&
      !text.includes(`- uses: ${CORE_REPO}@${expectedCoreRef}`)
    ) {
      problems.push(`core ref is not ${expectedCoreRef}`);
    }
    if (!text.includes(`renderer: ${g.name}`)) {
      problems.push("renderer not fixed");
    }
  }

  const cnb = path.join(dir, ".cnb.yml");
  if (!fs.existsSync(cnb)) problems.push("missing .cnb.yml");
  else {
    const text = fs.readFileSync(cnb, "utf8");
    if (!text.includes("name: check")) {
      problems.push(".cnb.yml missing check pipeline");
    }
    if (!text.includes("pull_request:")) {
      problems.push(".cnb.yml missing pull_request trigger");
    }
    if (!text.includes(`renderer: ${g.name}`)) {
      problems.push(".cnb.yml renderer not fixed");
    }
  }

  const workflowsDir = path.join(dir, ".github", "workflows");
  if (fs.existsSync(workflowsDir) && fs.readdirSync(workflowsDir).length > 0) {
    problems.push("unexpected shell workflow");
  }

  const size = fs.existsSync(light) ? fs.statSync(light).size : 0;
  rows.push(
    `${problems.length ? "FAIL" : "PASS"} ${g.name.padEnd(14)} ${String(size).padStart(7)}B  ${problems.join("; ")}`,
  );
  if (problems.length) failed++;
}

console.log(rows.join("\n"));
console.log(
  `\n${shellTargets.length - failed}/${shellTargets.length} shells passed`,
);
if (failed) process.exit(1);
