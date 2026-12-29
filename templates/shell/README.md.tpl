# {{SHELL_NAME}}

> **Read-only distribution channel.** This repository is generated from
> [`contrib-core`]({{CORE_URL}}) by the release pipeline. Please open issues
> and pull requests in the core repository, not here.

{{STATUS_LINE}}

{{SUMMARY}}

## Preview

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./{{GAME}}-dark.svg" />
  <img alt="{{LABEL}} preview" src="./{{GAME}}.svg" />
</picture>

`{{GAME}}.svg` and `{{GAME}}-dark.svg` are committed previews rendered offline
from a fixed 53×7 sample grid by `contrib-core`; no API token is needed to view
them. Regenerate with `bun run demo:shells` in the core repo.

CNB: `{{SHELL_CNB_PATH}}`. GitHub mirror: `{{SHELL_REPO}}`.
`action.yml` points at the core repository `{{CORE_REPO}}`, which must exist
before this shell can run. This repository has a generated CNB check pipeline
(`.cnb.yml`) that only validates the shell files; it never regenerates, commits
or publishes anything. There is no scheduled workflow in this repository:
previews are refreshed only when core publishes a new release, so CNB and
GitHub stay on the same commit.

This repository is a **thin shell**. It contains no game code: it fixes
`renderer: {{GAME}}` and forwards every other input to the shared
[core]({{CORE_URL}}). The core owns the contribution data sources, the 53×7
grid, palettes, all renderers, the CLI, the GitHub Action and the CNB plugin.

## Usage

```yaml
- uses: {{SHELL_REPO}}@main
  with:
    github_user_name: ${{ github.repository_owner }}
    outputs: |
      {{GAME}}.svg
      {{GAME}}-dark.svg?palette=github-dark
```

Everything else from the core Action works here too: `platform`, `user_name`,
`github_token`, `cnb_token`, `gitlab_token`, `metric`, `days`, `base_url`,
`svg_out_path` and the per-output query options (`palette`, `color_dots`,
`color_snake`, `renderer`). See the [core README]({{CORE_URL}}#readme).

## Why a separate channel

Each game gets its own Marketplace listing, `uses:` path, version tag and
README. This repository is a **read-only** artifact generated from
`templates/shell/` in the core: open issues and pull requests in
`contrib-core`. Upgrades happen once in the core and are published to every
channel by `publish-shells.sh`.

## Forking

Fork this repo to change branding, default outputs, issue templates or
maintainers without touching game logic. To use your own core, edit the `uses:`
line in `action.yml` from `{{CORE_REPO}}@{{CORE_REF}}` to your fork and ref.

To change how the game actually plays, open a PR against the core renderer in
[{{CORE_REPO}}]({{CORE_URL}}) instead — every shell picks up the change
automatically.

## Regenerating

This shell was produced by `bun run scaffold` (plus `bun run demo:shells`
for the previews) in the core repo. To keep all shells in sync, change
`templates/shell/` there and re-run it, rather than editing generated files
by hand.

## License

MIT. See [LICENSE](./LICENSE).
