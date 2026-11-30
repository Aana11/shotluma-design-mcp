# Development and release process

## Architecture

```
GitHub repo (marketplace source)                      npm registry
├── .agents/plugins/marketplace.json   (Codex)        @shotluma/design-mcp@X.Y.Z
├── .claude-plugin/marketplace.json    (Claude Code)    dist/cli.js  (bundled; deps: sharp, playwright-core)
└── plugins/shotluma-design/                                  ▲
    ├── .codex-plugin/plugin.json   version X.Y.Z             │ npx -y @shotluma/design-mcp@X.Y.Z serve
    ├── .claude-plugin/plugin.json  version X.Y.Z             │ (exact pin, never "latest")
    ├── .mcp.json  ───────────────────────────────────────────┘
    ├── skills/shotluma-design, skills/shotluma-setup
    └── assets/ (icon.svg, logo.png)
```

- The **plugin** is small and contains no engine code: manifests, skills, icons and one MCP server entry that runs the engine from npm with an **exact** version. Updating the plugin therefore always changes the engine version, and an engine version never changes under an installed plugin.
- The **engine** is the npm package. Its pure-JavaScript dependencies (MCP SDK, zod, jszip) are bundled into `dist/` by `scripts/bundle.mjs`, so a cold `npx` installs 7 packages instead of about 110. This keeps the first start inside MCP clients' startup timeouts (Claude Code: 30 s by default; measured cold start 22 s on Windows).
- **Channels** are git branches that the marketplaces are added from: `stable` (tested releases) and `beta` (pre-releases). The release workflow moves them only after the npm version is confirmed installable. `main` may be ahead of every published version and is not a user channel.
- **User data** never lives in the plugin or npm folders (see [file locations](REFERENCE.md#file-locations)).

## Single version source

`package.json` → `version` is the only place a version is edited. `scripts/version-sync.mjs` copies it into:

| File | Field |
|---|---|
| `plugins/shotluma-design/.codex-plugin/plugin.json` | `version` |
| `plugins/shotluma-design/.claude-plugin/plugin.json` | `version` |
| `plugins/shotluma-design/.mcp.json` | `@shotluma/design-mcp@<version>` |
| `plugins/shotluma-design/skills/*/SKILL.md` | `@shotluma/design-mcp@<version>` in commands |
| `README.md`, `README.zh-CN.md` | `@shotluma/design-mcp@<version>` in commands |
| `.claude-plugin/marketplace.json` | plugin entry `version` |

The MCP server (`initialize` → `serverInfo.version`, `get_server_info`) and the CLI (`--version`) read `package.json` at runtime. The Codex marketplace has no version field. `npm version` runs the sync automatically (the `version` lifecycle script). `npm run check:version` fails when anything is out of sync, or when `CHANGELOG.md` has no section for the version; the release workflow also checks that the tag equals the version.

## Everyday commands

```bash
npm ci
npm run build              # declarations (tsc) + bundled runtime (esbuild)
npm test                   # unit + rendering fidelity + MCP stdio (needs a browser and a build)
npm run check:version
npm run check:plugin       # manifests, marketplaces, portable paths, skills
npm run test:package       # npm pack → clean install → stdio MCP → render/export self-test
node scripts/e2e/plugin-lifecycle.mjs --claude <path to claude>   # real Claude Code install/update/uninstall rehearsal
```

`plugin-lifecycle.mjs` runs Claude Code with a temporary `CLAUDE_CONFIG_DIR`, npm cache and ShotLuma config, and serves two engine builds (current and next patch `-e2e.1`) from a local registry. Nothing is published and your own Claude Code setup is not touched.

## One-time setup (maintainer)

1. **npm scope.** Create the npm organization `shotluma` (free for public packages) or make sure your npm user owns the `@shotluma` scope. If the scope is unavailable, change `name` in `package.json` (for example to `shotluma-design-mcp`) and run `node scripts/version-sync.mjs`: every pinned reference follows the package name.
2. **First publish.** Trusted publishing can only be configured for a package that already exists. Either publish 0.2.0 once by hand (`npm ci && npm run build && npm run test:package && npm publish --access public`), or add a granular npm automation token as the repository secret `NPM_TOKEN` and let the workflow publish.
3. **Trusted publishing (recommended).** On npmjs.com → package settings → *Trusted publishers* → GitHub Actions: repository `Aana11/shotluma-design-mcp`, workflow `release.yml`, environment `release`. Then delete the `NPM_TOKEN` secret. The workflow already requests `id-token: write` and publishes with `--provenance`.
4. **GitHub environment.** Create the environment `release` (Settings → Environments). Optionally add required reviewers so every publish needs a manual approval.
5. **Channel branches.** The first stable release creates `stable` and `beta`. If you protect them, allow `github-actions[bot]` to push.

## Releasing a version

```bash
git switch main && git pull
# 1. Move the notes from [Unreleased] to a new section in CHANGELOG.md:  ## [0.3.0] - YYYY-MM-DD
git commit -am "docs: changelog for 0.3.0"
# 2. Bump, sync every manifest, commit and tag (vX.Y.Z)
npm version minor          # or patch / major / prerelease --preid beta  (e.g. 0.3.0-beta.0)
# 3. Publish
git push origin main --follow-tags
```

The tag starts `.github/workflows/release.yml`:

1. version consistency (tag = package = manifests = marketplace = CHANGELOG) and the tag is on `main`;
2. full CI matrix (Windows, macOS, Linux; unit, rendering fidelity, MCP stdio, package);
3. `npm pack`, release-artifact check of the exact tarball, plugin zip, `SHA256SUMS`;
4. `npm publish --provenance` with dist-tag `latest` (or `beta` for `-beta.N`); skipped if already published, so the workflow can be re-run;
5. waits until `npx @shotluma/design-mcp@X.Y.Z --version` works from the public registry;
6. GitHub Release with the CHANGELOG section as notes (marked pre-release for betas);
7. fast-forwards `stable` (and `beta`), or only `beta` for pre-releases. Users see the update only from this step on.

If a step fails, nothing after it happens: in particular, a version that is not installable from npm never reaches a marketplace channel.

## Rollback

- **Users** pin a tag: Codex `codex plugin marketplace add Aana11/shotluma-design-mcp --ref v0.2.0`; Claude Code `…shotluma-design-mcp.git#v0.2.0`; standalone `@shotluma/design-mcp@0.2.0`.
- **Maintainer, bad release on `stable`:** move the channel back, then ship a fixed patch release:
  ```bash
  git push --force origin v0.2.0^{commit}:refs/heads/stable
  npm dist-tag add @shotluma/design-mcp@0.2.0 latest
  npm deprecate @shotluma/design-mcp@0.2.1 "broken, use 0.2.0 or 0.2.2"
  ```
  Never unpublish: pinned plugins reference exact versions. Because the next release fast-forwards `stable`, release the fix from a commit that contains the rollback target (normal `main` history does).
- **Project files:** the project schema version is independent of the package version. A newer engine reads older projects; an older engine refuses newer projects with `SCHEMA_TOO_NEW`. Any schema change must bump `SCHEMA_VERSION`, add a migration in `src/project/store.ts` and be at least a minor release (major if old projects can no longer be read).

## Compatibility rules for changes

- Tool names, required inputs and the meaning of outputs are part of the public API: removing or renaming them is a **major** change. Adding tools or optional inputs is **minor**.
- New CLI commands or flags are minor; changing default behaviour that users rely on (for example allowed directories) must be called out in the CHANGELOG.
- Keep stdout clean in `serve` mode (MCP protocol only). Log to stderr through `src/log.ts`.
- Keep new runtime dependencies pure JavaScript where possible so they are bundled; `check-package.mjs` fails when a cold install exceeds 15 packages.
