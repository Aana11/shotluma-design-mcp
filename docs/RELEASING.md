# Development and release process

## Architecture

```
GitHub repo (marketplace source)                      npm registry
├── .agents/plugins/marketplace.json   (Codex)        shotluma-design-mcp@X.Y.Z
├── .claude-plugin/marketplace.json    (Claude Code)    dist/cli.js  (bundled; deps: sharp, playwright-core)
└── plugins/shotluma-design/                                  ▲
    ├── .codex-plugin/plugin.json   version X.Y.Z             │ npx -y shotluma-design-mcp@X.Y.Z serve
    ├── .claude-plugin/plugin.json  version X.Y.Z             │ (exact pin, never "latest")
    ├── .mcp.json  ───────────────────────────────────────────┘
    ├── skills/shotluma-design, skills/shotluma-setup
    └── assets/ (icon.svg, logo.png)
```

- The **plugin** is small and contains no engine code: manifests, skills, icons and one MCP server entry that runs the engine from npm with an **exact** version. Updating the plugin therefore always changes the engine version, and an engine version never changes under an installed plugin.
- The **engine** is the npm package. Its pure-JavaScript dependencies (MCP SDK, zod, jszip) are bundled into `dist/` by `scripts/bundle.mjs`, so a cold `npx` installs 7 packages instead of about 110. This keeps the first start inside MCP clients' startup timeouts (Claude Code: 30 s by default; measured cold start 22 s on Windows).
- **Channels** are git branches that the marketplaces are added from: `stable` (tested releases) and `beta` (pre-releases). The release workflow moves them only after the npm version is confirmed installable. `main` may be ahead of every published version and is not a user channel.
- **User data** never lives in the plugin or npm folders (see [file locations](REFERENCE.md#file-locations)).

## Development model

Trunk-based: `main` is the only development branch.

- Maintainers and authorized AI agents commit **directly to `main`**; no feature branch, pull request or review wait is required. External contributors fork and open pull requests as usual.
- Never force-push `main` and never overwrite other people's commits (`git pull --rebase`, then push). The repository ruleset blocks force pushes and deletion of `main`.
- `stable` and `beta` are user distribution channels moved only by the Release workflow, never development branches.
- Ordinary commits never release. A release happens only when a maintainer runs `npm run release:*` (below). Agent rules: [AGENTS.md](../AGENTS.md).

## CI

| Workflow | Runs on | What |
|---|---|---|
| [`ci.yml`](../.github/workflows/ci.yml) | every push to `main`, every pull request (forks included) | one Ubuntu + Node 22 job: `typecheck`, `check:version`, `check:plugin`, `test:unit`. No browser, no build. A newer commit cancels the outdated run on the same branch / PR |
| [`full-ci.yml`](../.github/workflows/full-ci.yml) | once per release (called by `release.yml`), or by hand: `gh workflow run full-ci.yml [-f ref=<sha>]` | builds and packs **once**, then Ubuntu + Node 22, Windows + Node 22 and Ubuntu + Node 20 run unit, rendering pixel fidelity, MCP stdio, CLI doctor and a clean install of that exact tarball |
| [`macos-ci.yml`](../.github/workflows/macos-ci.yml) | manual only: `gh workflow run macos-ci.yml --ref main -f ref=<tag-or-sha>` | macOS + Node 22 runs the build, unit, rendering fidelity, MCP stdio, CLI doctor and clean install checks on the selected revision, independently of Release |
| [`release.yml`](../.github/workflows/release.yml) | a pushed `v*` tag, or by hand for an existing tag | see below |
| [`mcp-registry.yml`](../.github/workflows/mcp-registry.yml) | called by `release.yml`, or by hand: `gh workflow run mcp-registry.yml -f tag=vX.Y.Z` | official MCP Registry listing |

## Single version source

`package.json` → `version` is the only place a version is edited. `scripts/version-sync.mjs` copies it into:

| File | Field |
|---|---|
| `plugins/shotluma-design/.codex-plugin/plugin.json` | `version` (Codex) |
| `plugins/shotluma-design/.claude-plugin/plugin.json` | `version` (Claude Code) |
| `plugins/shotluma-design/.mcp.json` | `shotluma-design-mcp@<version>` (MCP) |
| `plugins/shotluma-design/skills/*/SKILL.md` | `shotluma-design-mcp@<version>` in commands (Skills) |
| `.claude-plugin/marketplace.json` | plugin entry `version` |
| `server.json` | `version`, npm package `version` (MCP Registry) |
| `README.md`, `README.zh-CN.md`, `INSTALL.md`, `llms.txt`, `docs/INSTALL-CLIENTS.md` | `shotluma-design-mcp@<version>` in commands |

The MCP server (`initialize` → `serverInfo.version`, `get_server_info`) and the CLI (`--version`) read `package.json` at runtime. The Codex marketplace has no version field. `npm run check:version` fails when anything is out of sync, or when `CHANGELOG.md` has no section for the version; the release workflow also checks that the tag equals the version.

## Everyday commands

```bash
npm ci
npm run typecheck && npm run check:version && npm run check:plugin && npm run test:unit   # = ci.yml
npm run build              # declarations (tsc) + bundled runtime (esbuild)
npm test                   # unit + rendering fidelity + MCP stdio (needs a browser and a build)
npm run test:package       # npm pack → clean install → stdio MCP → render/export self-test
node scripts/e2e/plugin-lifecycle.mjs --claude <path to claude>   # real Claude Code install/update/uninstall rehearsal
```

`plugin-lifecycle.mjs` runs Claude Code with a temporary `CLAUDE_CONFIG_DIR`, npm cache and ShotLuma config, and serves two engine builds (current and next patch `-e2e.1`) from a local registry. Nothing is published and your own Claude Code setup is not touched.

## One-time setup (maintainer)

1. **npm account.** Sign in to your personal npm account and verify your email. The public package name is `shotluma-design-mcp`; it does not need an npm organization.
2. **Trusted publishing.** On npmjs.com → package settings → *Trusted publishers* → GitHub Actions: repository `Aana11/shotluma-design-mcp`, workflow `release.yml`, environment `release`. The `publish-npm` job requests `id-token: write` and publishes with `--provenance`. A repository secret `NPM_TOKEN` is only a fallback until trusted publishing is configured; delete it afterwards.
3. **GitHub environment.** The environment `release` guards the `publish-npm` job. Optionally add required reviewers so every publish needs a manual approval (everything after npm waits for it).
4. **Ruleset for `main`.** Keep only "Restrict deletions" and "Block force pushes". Do not require pull requests or status checks on `main`: they block direct commits (a status check cannot pass before the commit is pushed).
5. **Channel branches.** The first stable release creates `stable` and `beta`. The workflow updates existing branches through GitHub's reference API with `force: false`. If GitHub requires workflow write access for advancing a channel across workflow changes, configure the repository Actions secret `CHANNEL_PUSH_TOKEN` with a fine-grained token scoped to this repository and **Contents: write** and **Workflows: write**. Only the channel job uses that optional credential. Apply any branch rules to allow the configured actor to fast-forward the channel.

## Releasing a version

Only when a release is explicitly wanted. On an up-to-date, clean `main`, with the changes listed under `## [Unreleased]` in `CHANGELOG.md`:

```bash
npm run release:patch      # 0.4.0 → 0.4.1
npm run release:minor      # 0.4.0 → 0.5.0
npm run release:major      # 0.4.0 → 1.0.0
npm run release:beta       # 0.4.0 → 0.4.1-beta.0, then -beta.1 …
npm run release:patch -- --dry-run    # check everything, change nothing
```

[`scripts/release.mjs`](../scripts/release.mjs):

1. checks: on `main`, clean working tree, identical to `origin/main` (unpushed commits must go through CI first), the tag does not exist yet;
2. checks `CHANGELOG.md`: `[Unreleased]` must have entries (or a `## [X.Y.Z]` section must already exist);
3. runs the CI checks locally (`typecheck`, `check:version`, `check:plugin`, `test:unit`; `--skip-checks` skips them);
4. asks for confirmation (`--yes` skips it; required without a terminal);
5. bumps `package.json` / `package-lock.json`, moves `[Unreleased]` to `## [X.Y.Z] - date` (with compare links) and runs `version-sync.mjs` for Codex, Claude Code, `.mcp.json`, Skills, marketplace and `server.json`;
6. commits `chore(release): X.Y.Z`, creates the annotated tag `vX.Y.Z`, and pushes `main` and the tag together (`git push --atomic`);
7. waits up to a minute for the Release workflow run of that commit and prints its URL (needs `gh`); otherwise prints the manual start command.

`--no-push` stops after the local commit and tag. If anything fails before the commit, the script reverts its own edits.

The tag is pushed with the maintainer's git credentials, and that push is what starts `release.yml`. A tag created inside a workflow with `GITHUB_TOKEN` does **not** start other workflows; in that case start the release by hand: `gh workflow run release.yml -f tag=vX.Y.Z`.

### What the Release workflow does

Release takes its workflow definitions from the selected workflow ref and its product source from the exact commit behind the tag. A manual run from `main` uses the current workflow and still tests and publishes the tagged source.

| Job | Needs | What |
|---|---|---|
| `resolve` | | tag format; tag = package = manifests = `server.json` = CHANGELOG; tag is on `main`; tag → SHA |
| `full-ci` | resolve | Builds and packs once from the resolved SHA, then tests that tarball on the required Ubuntu and Windows environments. Uploads the tarball, plugin zip and `SHA256SUMS` |
| `publish-npm` | full-ci | (environment `release`) checks that the tag still points at the tested SHA and the artifact checksums, then `npm publish` of **the tested tarball** with `--provenance`, dist-tag `latest` (or `beta` for `-beta.N`); skipped if the version is already on npm |
| `verify-npm` | publish-npm | npm's `dist.integrity` equals the tested tarball, and `npx shotluma-design-mcp@X.Y.Z --version` works from the public registry (retried for a few minutes) |
| `github-release` | verify-npm | GitHub Release with the CHANGELOG section as notes and the same tarball, plugin zip and `SHA256SUMS` (pre-release for betas; an older tag never takes "Latest") |
| `channels` | github-release | fast-forwards `stable` (and `beta`), or only `beta` for pre-releases. Users see the update only from here on |
| `mcp-registry` | verify-npm | official MCP Registry listing (`mcp-registry.yml`). **Non-blocking**: nothing waits for it. If the registry is down the job fails with a retry hint; npm, the Release and the channels are unaffected |

A failed test publishes nothing; a version that npm does not serve (or serves with different bytes) never reaches a GitHub Release or a marketplace channel.

### Retrying and recovering

- **Re-run failed jobs** in the Actions UI re-runs only what failed (and what depends on it), with the artifacts of the same run.
- **Finish an interrupted release with the current workflow**: `gh workflow run release.yml --ref main -f tag=vX.Y.Z`. This starts a new run and resolves the existing tag to its SHA. If the version is already on npm, the matrix tests the published tarball and the publish step reuses it. The workflow updates the GitHub Release and leaves channels that already contain the tag alone.
- **Release run blocked in the runner queue**: inspect the current and prior attempts and check npm before cancelling the blocked run. Once it is cancelled, use the command above to run the current workflow against the same tag.
- **Rehearse without publishing**: `gh workflow run release.yml --ref main -f tag=vX.Y.Z -f dry_run=true` runs `resolve` and the required matrix only.
- **MCP Registry only**: `gh workflow run mcp-registry.yml -f tag=vX.Y.Z` (skips if already listed; needs the version on npm).

## Rollback

- **Users** pin a tag: Codex `codex plugin marketplace add Aana11/shotluma-design-mcp --ref v0.2.0`; Claude Code `…shotluma-design-mcp.git#v0.2.0`; standalone `shotluma-design-mcp@0.2.0`.
- **Maintainer, bad release on `stable`:** move the channel back, then ship a fixed patch release:
  ```bash
  git push --force origin v0.2.0^{commit}:refs/heads/stable
  npm dist-tag add shotluma-design-mcp@0.2.0 latest
  npm deprecate shotluma-design-mcp@0.2.1 "broken, use 0.2.0 or 0.2.2"
  ```
  Never unpublish: pinned plugins reference exact versions. Because the next release fast-forwards `stable`, release the fix from a commit that contains the rollback target (normal `main` history does).
- **Project files:** the project schema version is independent of the package version. A newer engine reads older projects; an older engine refuses newer projects with `SCHEMA_TOO_NEW`. Any schema change must bump `SCHEMA_VERSION`, add a migration in `src/project/store.ts` and be at least a minor release (major if old projects can no longer be read).

## Compatibility rules for changes

- Tool names, required inputs and the meaning of outputs are part of the public API: removing or renaming them is a **major** change. Adding tools or optional inputs is **minor**.
- New CLI commands or flags are minor; changing default behaviour that users rely on (for example allowed directories) must be called out in the CHANGELOG.
- Keep stdout clean in `serve` mode (MCP protocol only). Log to stderr through `src/log.ts`.
- Keep new runtime dependencies pure JavaScript where possible so they are bundled; `check-package.mjs` fails when a cold install exceeds 15 packages.
