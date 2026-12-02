# Working on ShotLuma Design (for AI agents and maintainers)

ShotLuma Design is an MCP server (npm `shotluma-design-mcp`) plus a Codex / Claude Code plugin in `plugins/shotluma-design/`. Source in `src/`, tests in `tests/`, release tooling in `scripts/` and `.github/workflows/`. Details: [docs/RELEASING.md](docs/RELEASING.md).

## Development model: trunk-based on `main`

- `main` is the only development branch. Maintainers and authorized AI agents **commit directly to `main`** and push. Do not create a feature branch or a pull request unless the maintainer asks for one.
- External contributors (no write access) still fork and open pull requests against `main`; CI runs on them.
- Keep each commit small and working. Before pushing, run the same checks as CI:
  ```bash
  npm run typecheck && npm run check:version && npm run check:plugin && npm run test:unit
  ```
  Run `npm run build && npm test` as well when you change rendering, the MCP server, the CLI or packaging (needs Chromium: `npx playwright-core install chromium`).
- `git pull --rebase` before pushing. **Never force-push `main`**, never rewrite or drop someone else's commits. If a push is rejected, rebase onto `origin/main` and push again.
- Note user-visible changes under `## [Unreleased]` in `CHANGELOG.md` in the same commit.

## Releases: only when the maintainer explicitly asks

- An ordinary commit never releases anything. Do **not** bump versions, edit version fields, create `v*` tags or run `npm run release:*` unless the maintainer explicitly asks for a release in this conversation.
- When asked: `npm run release:patch` (or `release:minor`, `release:major`, `release:beta`). It checks the branch, sync and CHANGELOG, bumps and syncs every version declaration, commits, tags and pushes; GitHub Actions does the rest. Use `--dry-run` first if unsure.
- `package.json` `version` is the single source; never edit the plugin manifests, `.mcp.json`, skills, marketplace or `server.json` versions by hand (`scripts/version-sync.mjs` does it).

## Branches you must not touch

- `stable` and `beta` are **user distribution channels**, not development branches. Codex and Claude Code users install from them. Only the Release workflow moves them (fast-forward, after the npm version is verified installable). Never commit, push, merge or rebase onto them; a rollback is a maintainer decision (see docs/RELEASING.md → Rollback).
- Do not delete or move existing `v*` tags.

## CI

- Every push to `main` and every PR: `.github/workflows/ci.yml`, one Ubuntu + Node 22 job (type check, version consistency, plugin manifests, unit tests). A newer push cancels the outdated run.
- The required release suite (`full-ci.yml`) tests the exact release tarball on Ubuntu + Node 22, Windows + Node 22, and Ubuntu + Node 20. It covers rendering pixel fidelity, MCP stdio, CLI doctor, and clean install. Run it on demand with `gh workflow run full-ci.yml`.
- macOS compatibility runs only on demand with `gh workflow run macos-ci.yml --ref main -f ref=<tag-or-sha>`. It is independent of release. Report a macOS pass only when the selected revision completed that workflow successfully.
- To finish an existing tag with newer workflow definitions, run `gh workflow run release.yml --ref main -f tag=vX.Y.Z`. Release builds and tests the commit behind the tag.

## Code conventions

- TypeScript, ESM, Node ≥ 20.10. Keep `serve` stdout clean (MCP protocol only); log to stderr through `src/log.ts`.
- Tool names, required inputs and output meanings are public API (see docs/RELEASING.md → Compatibility rules).
- Screenshots are never redrawn or altered; keep the fidelity tests passing.
