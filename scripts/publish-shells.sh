#!/usr/bin/env bash
# 按 tag 发布 8 个只读分发壳（幂等，可重复运行）。
#
# 用法：CORE_REF=v3.6.0 bash scripts/publish-shells.sh
#   或：bash scripts/publish-shells.sh v3.6.0
#   在 tag_push 流水线中，CORE_REF 由 git describe 自动取当前 tag。
#
# 环境变量：
#   CORE_REF              必填，vX.Y.Z 不可变 tag
#   CNB_TOKEN             CNB 推送凭据（repo-code:rw），必填
#   CNB_TOKEN_USER_NAME   Basic 用户名，默认 cnb
#   GITHUB_TOKEN          GitHub 推送凭据，必填
#   CNB_GROUP / GH_OWNER  默认 h1s97x/plugins / h1s97x
#   SHELLS_DIR            可选，默认 $ROOT/shells（测试时可指向临时目录）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
CNB_GROUP="${CNB_GROUP:-h1s97x/plugins}"
GH_OWNER="${GH_OWNER:-h1s97x}"
SHELLS_DIR="${SHELLS_DIR:-$ROOT/shells}"
CORE_REF="${1:-${CORE_REF:-$(git describe --tags --exact-match HEAD 2>/dev/null || true)}}"

if [[ ! "$CORE_REF" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "::error::CORE_REF must be a vX.Y.Z tag, got '${CORE_REF:-<empty>}'" >&2
  exit 1
fi

missing_credentials=()
if [ -z "${CNB_TOKEN:-}" ]; then missing_credentials+=(CNB_TOKEN); fi
if [ -z "${GITHUB_TOKEN:-}" ]; then missing_credentials+=(GITHUB_TOKEN); fi
if [ "${#missing_credentials[@]}" -gt 0 ]; then
  echo "::error::missing required credentials: ${missing_credentials[*]} (both CNB and GitHub mirrors must be published)" >&2
  exit 1
fi
echo "▸ publishing shells for $CORE_REF"

# 从模板渲染 8 份壳，注入不可变 tag
npx -y bun scripts/scaffold-shells.ts --core-ref="$CORE_REF" >/dev/null || {
  echo "::error::scaffold failed" >&2
  exit 1
}

# 为每个壳生成仓库自身的预览 SVG，并在推送前逐壳冒烟
npx -y bun scripts/render-demo.ts --out=shells --shells >/dev/null || {
  echo "::error::demo rendering failed" >&2
  exit 1
}
npx -y bun scripts/verify-shells.ts --out=shells --core-ref="$CORE_REF" || {
  echo "::error::shell verification failed" >&2
  exit 1
}

cnb_auth="Authorization: Basic $(printf '%s' "${CNB_TOKEN_USER_NAME:-cnb}:$CNB_TOKEN" | base64 -w0)"
gh_auth="Authorization: Basic $(printf 'x-access-token:%s' "$GITHUB_TOKEN" | base64 -w0)"

# 推送前预检：8 个壳在 CNB 与 GitHub 的 main 必须都已存在且指向同一提交。
# 只要有一个壳不一致就整体失败，避免先把 CNB 推进去造成双端 main 漂移。
remote_main_sha() {
  local url="$1" auth="$2"
  git -c "http.extraHeader=$auth" ls-remote "$url" refs/heads/main \
    | awk 'NR == 1 { print $1 }'
}

preflight_failures=()
for dir in "$SHELLS_DIR"/contrib-arcade-*; do
  [ -d "$dir" ] || continue
  name="$(basename "$dir")"
  cnb_url="https://cnb.cool/$CNB_GROUP/$name.git"
  gh_url="https://github.com/$GH_OWNER/$name.git"
  cnb_head=""
  gh_head=""
  if ! cnb_head="$(remote_main_sha "$cnb_url" "$cnb_auth")"; then
    echo "::error::$name failed to read CNB main" >&2
    preflight_failures+=("$name(CNB)")
    continue
  fi
  if ! gh_head="$(remote_main_sha "$gh_url" "$gh_auth")"; then
    echo "::error::$name failed to read GitHub main" >&2
    preflight_failures+=("$name(GitHub)")
    continue
  fi
  if [ -z "$cnb_head" ] || [ -z "$gh_head" ]; then
    echo "::error::$name missing main on one mirror (cnb=${cnb_head:-none}, github=${gh_head:-none})" >&2
    preflight_failures+=("$name")
  elif [ "$cnb_head" != "$gh_head" ]; then
    echo "::error::$name mirrors diverged (cnb=${cnb_head:0:12} github=${gh_head:0:12}); sync both mains before publishing" >&2
    preflight_failures+=("$name")
  fi
done
if [ "${#preflight_failures[@]}" -gt 0 ]; then
  echo "::error::dual-remote preflight failed, refusing to push: ${preflight_failures[*]}" >&2
  exit 1
fi

failures=()
for dir in "$SHELLS_DIR"/contrib-arcade-*; do
  [ -d "$dir" ] || continue
  name="$(basename "$dir")"
  echo "▸ $name"
  (
    cd "$dir" || exit 1
    if [ ! -d .git ]; then git init -b main -q; fi
    # 以 CNB 远端 main 为基线：即使本地是刚生成的干净目录（无 .git 历史），
    # 发布提交也一定是 fast-forward，不会重写分发仓库的历史。
    if git -c "http.extraHeader=$cnb_auth" fetch -q \
      "https://cnb.cool/$CNB_GROUP/$name.git" main 2>/dev/null; then
      git reset --mixed -q FETCH_HEAD
    fi
    git add -A
    if ! git diff --cached --quiet; then
      git -c commit.gpgsign=false \
          -c user.name="${CNB_BUILD_USER:-h1s97x}" \
          -c user.email="${CNB_COMMITTER_EMAIL:-bot@cnb.cool}" \
          commit --no-gpg-sign -q -m "release: $CORE_REF $name"
    fi
    git -c http.extraHeader="$cnb_auth" push -q \
      "https://cnb.cool/$CNB_GROUP/$name.git" main:main
    git -c http.extraHeader="$gh_auth" push -q \
      "https://github.com/$GH_OWNER/$name.git" main:main
  ) || { echo "  ✗ $name"; failures+=("$name"); continue; }
  echo "  ✓ $name → $CORE_REF"
done

echo "▸ compatibility: 8 shells → $CORE_REF"
if [ "${#failures[@]}" -gt 0 ]; then
  echo "::error::failed: ${failures[*]}" >&2
  exit 1
fi
