# CI 治理模板：contrib-core/docs/ci-template.md
# profile: shell-static（只读分发壳：只校验生成物，不生成、不提交、不发布）
.check: &check
  docker:
    image: alpine:3.20
  lock:
    cancel-in-progress: true
  stages:
    - name: lint
      timeout: 30m
      script: |
        set -eu
        for f in action.yml README.md CONTRIBUTING.md LICENSE; do
          test -s "$f"
        done
        grep -Eq 'uses: h1s97x/contrib-core@v[0-9]+\.[0-9]+\.[0-9]+' action.yml
        grep -q 'renderer: {{GAME}}' action.yml
        if [ -d .github/workflows ] && [ -n "$(ls -A .github/workflows)" ]; then
          echo "unexpected GitHub workflow in generated shell" >&2
          exit 1
        fi
    - name: test
      timeout: 30m
      script: |
        set -eu
        for f in {{GAME}}.svg {{GAME}}-dark.svg; do
          test -s "$f"
          head -c 4 "$f" | grep -q '<svg'
          cells=$(tr '<' '\n' < "$f" | grep -c '^rect' || true)
          test "$cells" -ge 371
          bytes=$(wc -c < "$f" | tr -d ' ')
          test "$bytes" -ge 10000
        done
        grep -q './{{GAME}}.svg' README.md
        grep -q './{{GAME}}-dark.svg' README.md

main:
  push:
    - name: check
      <<: *check
  pull_request:
    - name: check
      <<: *check
