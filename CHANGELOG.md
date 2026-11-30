# Changelog

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/):
MAJOR = incompatible changes (tools, project schema, CLI), MINOR = compatible features, PATCH = compatible fixes, `-beta.N` = pre-releases.

The release workflow publishes the section matching the tag as the GitHub Release notes.

## [Unreleased]

## [0.2.0] - 2026-11-30

Plugin release: ShotLuma Design can now be installed as a Codex plugin or a Claude Code plugin from this repository's marketplace, and the engine is distributed on npm as `@shotluma/design-mcp`.

### Added
- Codex plugin (`plugins/shotluma-design/.codex-plugin/plugin.json`) and Claude Code plugin (`.claude-plugin/plugin.json`) sharing one `.mcp.json`, which runs the engine with an exact pinned version: `npx -y @shotluma/design-mcp@<version> serve`.
- Marketplace catalogs `shotluma` for Codex (`.agents/plugins/marketplace.json`) and Claude Code (`.claude-plugin/marketplace.json`).
- Skills: `shotluma-design` (when and how to use the tools, screenshot-preservation rules) and `shotluma-setup` (first run, diagnostics, folder access, updates).
- MCP tool `get_server_info`: running version, project schema version, Node/platform, allowed directories, browser status, optional render/export self-test.
- CLI `setup` (idempotent first-run initialisation: config folder, workspace, browser reuse or one-time Chromium download, render/export self-test, font check), `info`, `allow` / `disallow` / `allowed` (persistent folder grants in the user config file).
- Per-user directories following platform conventions (config, cache, default workspace `Documents/ShotLuma`), separate from the plugin and npm install folders.
- Single version source (`package.json`) with `scripts/version-sync.mjs`; plugin/marketplace validation (`scripts/check-plugin.mjs`); release-artifact check (`scripts/check-package.mjs`).
- GitHub Actions: cross-platform CI (Windows, macOS, Linux) and tag-driven release (npm with provenance, GitHub Release with SHA-256 checksums, `stable`/`beta` marketplace branches).
- English and Chinese user documentation.

### Changed
- npm package renamed from `shotluma-design-mcp` (never published) to `@shotluma/design-mcp`. The CLI binary keeps the name `shotluma-design-mcp`.
- `doctor` now runs a real create → import → render → PNG export self-test and reports fonts as available/missing.
- When started by the CLI without `--allow`, the working directory is no longer allowed if it is a filesystem root, the home folder itself, or a package/plugin installation folder; the default workspace and user-granted folders are allowed instead.

### Unchanged
- Design engine, project schema (version 1), rendering, screenshot protection and fidelity checks. Existing projects open without migration.

## [0.1.0] - 2026-11-29

### Added
- Initial MCP stdio design engine: projects, byte-exact asset import with protection, layout generation, structured operations, local headless rendering, inspection, validation with protected-pixel fidelity checks, PNG/ZIP/project export, CLI.

[Unreleased]: https://github.com/Aana11/shotluma-design-mcp/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Aana11/shotluma-design-mcp/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Aana11/shotluma-design-mcp/releases/tag/v0.1.0
