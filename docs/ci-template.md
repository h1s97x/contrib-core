# 插件仓库 CI 治理模板（17 仓）

> 更新：2026-12-30。本文是 17 个插件仓库 `.cnb.yml` 的统一治理总册。
> 适用仓库：`gh-readme-card`、`mcd-readme-cards`、`action-gh-social-graph`、
> `gh-repo-visualize`、`git-sync`、`git-sync-composite`、`contrib-core`、
> `contrib-snake`、8 个 `contrib-arcade-*` 壳、`mcd-annual-review`。
> 注：任务口头称为「18 仓」，但按明确列出的仓库名逐项清点共 17 个；
> 本册与 `docs/architecture.md` 均按实际清单的 17 仓统计。

## 1. 目标与边界

- **只保留 CNB 流水线**：CI 统一写在 `.cnb.yml`，不再维护或新增 GitHub Actions
  workflow。`action.yml` 是 GitHub Action 消费者的入口，**任何情况下都不删除**。
- **统一的是骨架和约定，不是同一套命令**：所有仓共用相同的触发、stage 命名、
  超时、并发锁、失败即停约定；语言/仓库差异收进 profile 或少量仓级 override。
- **不改变发布语义**：tag、版本号、release、已有 CNB 同步/发布/自动分配流水线
  保持原样；本轮只补/对齐 check 流水线并修复过时文档。

## 2. 统一骨架

```yaml
# CI 治理模板：contrib-core/docs/ci-template.md
# profile: <node-npm | bun | python | go | shell | shell-static>
.check: &check
  docker:
    image: <profile 镜像>
  lock:
    cancel-in-progress: true
  stages:
    - name: lint
      timeout: 30m
      script: |
        <profile 命令块>
    - name: typecheck
      timeout: 30m
      script: |
        <profile 命令块>
    - name: test
      timeout: 30m
      script: |
        <profile 命令块>
    - name: build
      timeout: 30m
      script: |
        <profile 命令块>

main:
  push:
    - name: check
      <<: *check
  pull_request:
    - name: check
      <<: *check
```

### 2.1 统一的约定

- **触发规则**：所有仓都在 `main.push` 与 `main.pull_request` 上跑 `check`。
- **Stage 命名**：固定使用 `lint` → `typecheck` → `test` → `build`，按顺序执行；
  仓库用不到的步骤可以省略，但名称不能改写（例如 Go 的 `go vet` 放在 `lint`，
  Shell 的语法检查放在 `lint`）。
- **依赖安装只做一次**：`npm ci` / `bun install --frozen-lockfile` / `apk add` 写在第一个实际执行
  的 stage；省略 `lint` 时把安装挪到 `typecheck`。
- **超时**：CNB 没有 pipeline 级 timeout，统一在每个 stage/job 上写
  `timeout: 30m`（CNB 默认 2h、上限 12h）。
- **并发**：所有 `check` 流水线带 `lock: { cancel-in-progress: true }`，同分支
  后一次运行会取消前一次未完成的 check，避免堆积（默认 key 为分支名-流水线名）。
- **失败即停**：脚本非 0 退出码会立即中断后续 stage；check 流水线不设置
  `allowFailure`、`retry`。
- **YAML 锚点**：沿用仓内已验证的写法，顶层点号键（`.check`、`.pr-gate` 等）
  只作为 YAML 锚点容器，不是 CNB 配置字段；每个 `.cnb.yml` 文件内自包含，
  不使用跨仓库 `include`。
- **保留既有流水线**：已有 `sync-to-github`、tag 发布、PR 自动分配、issue 自动
  分配等流水线原样保留在同一文件；需要发布门禁的仓（`git-sync`）把同样的
  `lint` / `test` stage 也放在发布 job 的 docker build/push 之前。

## 3. Profile 标准命令块

### 3.1 `node-npm`（TS/Node + npm）

- 镜像：`node:22`
- `lint`：`npm ci` 后 `npm run lint`
- `typecheck`：`npm run typecheck`
- `test`：`npm run test`
- `build`：`npm run build`

仓级 override：

| 仓库 | override |
| --- | --- |
| `gh-readme-card` | `lint` 额外跑 `npm run format:check`；无 `build` 脚本，省略 `build` |
| `mcd-readme-cards` | 无 `lint` 脚本，省略 `lint` 并把 `npm ci` 移到 `typecheck`；`test` 内置 build，`build` 仍单独保留验证 |
| `action-gh-social-graph` | 标准四阶段齐全（`npm run build` 为 ncc 打包，随后 `git diff --exit-code -- dist` 校验跟踪的 `dist/` 与源码一致） |

### 3.2 `bun`

- 镜像：`oven/bun:1.3`
- `lint`：`bun install --frozen-lockfile`（仓库跟踪 `bun.lock`）后 `bun run lint`
- `typecheck`：`bun run type`
- `test`：`bun test`
- `build`：无构建脚本，省略（Docker 插件镜像仍由各自 `tag_push` 流水线构建）

仓库：`contrib-core`、`contrib-snake`。

### 3.3 `python`

- 镜像：`python:3.12`
- `lint`：`python -m compileall -q src scripts tests`
- `typecheck`：省略（纯标准库项目，无静态类型检查器）
- `test`：`python -m unittest discover -s tests -v`
- `build`（离线冒烟）：用仓库自带样例生成报告到 `/tmp`，不访问网络、不改仓库文件：

```sh
python scripts/generate_report.py sample_orders.json /tmp/mcd-annual-review.html
test -s /tmp/mcd-annual-review.html
```

仓库：`mcd-annual-review`。

### 3.4 `go`

- 镜像：`golang:1.22`
- 环境变量：`GOPROXY: https://goproxy.cn,direct`
- `lint`：`go vet ./...`
- `typecheck`：省略（`go vet` 放在 `lint`）
- `test`：`go test ./...`
- `build`：`go build -o /tmp/gh-repo-visualize ./cmd/gh-repo-visualize`

> 仓根跟踪了一个名为 `gh-repo-visualize` 的 shell 包装脚本；不带 `-o` 的
> `go build` 会试图写同名输出并报 `build output "gh-repo-visualize" already
> exists and is not an object file`。输出到 `/tmp` 规避且不修改仓内文件。

仓库：`gh-repo-visualize`。

### 3.5 `shell`

- 镜像：`alpine:3.20`
- `lint`：语法检查 + CRLF 检查（`sh -n` 或安装 `bash` 后 `bash -n`）
- `typecheck` / `build`：省略
- `test`：安装 `git` / `git-lfs`（composite 还需要 `bash`）后运行仓内离线测试脚本

仓级 override：

| 仓库 | lint | test |
| --- | --- | --- |
| `git-sync` | `sh -n entrypoint.sh` + 对 `entrypoint.sh Dockerfile action.yml .cnb.yml tests/smoke.sh` 做 awk CRLF 检查 | `apk add --no-cache git git-lfs` + `sh tests/smoke.sh` |
| `git-sync-composite` | `apk add --no-cache bash` + `bash -n sync.sh test.sh` | `apk add --no-cache bash git git-lfs` + `bash test.sh` |

### 3.6 `shell-static`（8 个 contrib-arcade 只读分发壳）

- 镜像：`alpine:3.20`
- `lint`：必需文件存在（`action.yml` / `README.md` / `CONTRIBUTING.md` /
  `LICENSE`）；`action.yml` 的 core 引用是 `h1s97x/contrib-core@vX.Y.Z` 且
  `renderer: <game>` 固定；`.github/workflows` 不得有文件
- `typecheck` / `build`：省略
- `test`：`<game>.svg` 与 `<game>-dark.svg` 存在、以 `<svg` 开头、`<rect` 数
  `>= 371`、体积 `>= 10000` 字节；README 引用两份本地预览
- 该 `.cnb.yml` 由 `contrib-core/templates/shell/.cnb.yml.tpl` 生成，是只读
  校验流水线，不生成、不提交、不发布任何文件。

仓库：`contrib-arcade-pacman`、`contrib-arcade-breakout`、
`contrib-space-invaders`、`contrib-arcade-puzzle-bobble`、
`contrib-arcade-bomberman`、`contrib-arcade-minesweeper`、
`contrib-arcade-snake`、`contrib-arcade-tetris`。

## 4. 17 仓 → profile 对照

| 仓库 | profile | 覆盖项 / 特殊检查 |
| --- | --- | --- |
| `gh-readme-card` | `node-npm` | lint 额外 `format:check`；无 build |
| `mcd-readme-cards` | `node-npm` | 无 lint（省略）；typecheck/test/build |
| `action-gh-social-graph` | `node-npm` | 标准四阶段 + `git diff --exit-code -- dist`；保留 sync / tag release / PR 与 issue 自动分配 |
| `gh-repo-visualize` | `go` | `go vet` + `go test` + `go build -o /tmp/...` |
| `git-sync` | `shell` | `sh -n` + CRLF awk；`tests/smoke.sh`；发布 job 保留同样 lint/test |
| `git-sync-composite` | `shell` | `bash -n`；`bash test.sh` |
| `contrib-core` | `bun` | 无 build；发布壳模板/校验/publish 预检；保留 sync/tag 流水线 |
| `contrib-snake` | `bun` | 无 build；保留 sync/tag 流水线 |
| `contrib-arcade-pacman` | `shell-static` | 静态文件 + SVG 快速校验 |
| `contrib-arcade-breakout` | `shell-static` | 同上 |
| `contrib-space-invaders` | `shell-static` | 同上 |
| `contrib-arcade-puzzle-bobble` | `shell-static` | 同上 |
| `contrib-arcade-bomberman` | `shell-static` | 同上 |
| `contrib-arcade-minesweeper` | `shell-static` | 同上 |
| `contrib-arcade-snake` | `shell-static` | 同上 |
| `contrib-arcade-tetris` | `shell-static` | 同上 |
| `mcd-annual-review` | `python` | `compileall` + unittest + 离线报告生成冒烟 |

## 5. GitHub Actions 清理政策

- 已删除所有只做 CI 检查、演示、自动提交构建产物、同步的 workflow：
  `gh-readme-card`（`test.yml`、`codeql-analysis.yml`）、`mcd-readme-cards`（`ci.yml`）、
  `action-gh-social-graph`（`build.yml`、`social-graph-demo.yml`、`sync-cnb.yml`）、
  `gh-repo-visualize`（`ci.yml`）、`git-sync-composite`（`ci.yml`）、
  `contrib-core`（`main.yml`、`sync-cnb.yml`）、`contrib-snake`（`main.yml`、
  `sync-cnb.yml`）、`mcd-annual-review`（`ci.yml`）。
- 只做 GitHub → CNB 反向同步的 `sync-cnb.yml` 一并删除：CNB 是唯一源仓库，
  `.cnb.yml` 里的 CNB → GitHub 同步保留；需要从 GitHub 拉取时仍可用 CNB 页面
  手动 web trigger。
- **保留的例外**：`gh-repo-visualize/.github/workflows/release.yml` 与
  `action-gh-social-graph/.github/workflows/release.yml` 仅在 `v*` tag 上执行
  GitHub Release 发布（GoReleaser / GitHub Release 资产），属于发布职责而非
  CI 门禁，CNB 侧没有等价的 GitHub Release 发布步骤，因此按「删除前确认不承担
  发布/同步职责」保留，不再维护或扩展；其余校验与构建全部由 CNB 负责。
- `.github` 下的非 workflow 元数据保留：`gh-readme-card/.github/dependabot.yml`、
  `action-gh-social-graph/.github/{CODEOWNERS,ISSUE_TEMPLATE,PULL_REQUEST_TEMPLATE.md}`。
- 所有仓库的 `action.yml` 原样保留；壳仓库的 `action.yml` 由 core 模板生成。

## 6. 维护规则

1. 新增检查先判断能否复用现有 profile；只有真正仓级差异才写 override，并同步
   更新本表。
2. 改 core 的壳模板（含 `.cnb.yml.tpl`）后必须跑 `bun run verify:shells` 与
   `bun test`，发布脚本 `scripts/publish-shells.sh` 在推送前会先检查 8 个壳的
   CNB 与 GitHub `main` 是否一致，不一致直接失败、不推送任何仓库。
3. 不新增 GitHub workflow；不在 `.cnb.yml` 写凭据；不修改 tag/版本号/release。
