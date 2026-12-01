#!/usr/bin/env node
/**
 * Maintainer release command. Run only when a release is explicitly wanted:
 *
 *   npm run release:patch | release:minor | release:major | release:beta
 *   node scripts/release.mjs <patch|minor|major|prerelease|X.Y.Z[-beta.N]> [options]
 *
 *   --dry-run       check everything and print the plan; change nothing
 *   --yes           do not ask for confirmation (required when stdin is not a terminal)
 *   --skip-checks   skip the local type check and unit tests (CI runs them anyway)
 *   --no-push       commit and tag locally, do not push
 *
 * Steps: main is checked out, clean and identical to origin/main → the tag is new →
 * CHANGELOG [Unreleased] has entries → type check + unit tests → bump package.json and
 * package-lock.json → move [Unreleased] to "## [X.Y.Z] - date" → scripts/version-sync.mjs
 * (Codex + Claude Code manifests, .mcp.json, skills, marketplace, server.json, docs) →
 * commit "chore(release): X.Y.Z" + annotated tag vX.Y.Z → `git push --atomic` of main and
 * the tag → confirms that the Release workflow started for the tag.
 *
 * The tag is pushed with your own git credentials, which is what starts release.yml.
 * (Tags pushed by a workflow with GITHUB_TOKEN would not start it.)
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/

/** Next version, with `npm version` semantics for patch / minor / major / prerelease. */
export function nextVersion(current, bump, preid = 'beta') {
  const match = SEMVER.exec(current)
  if (!match) throw new Error(`current version "${current}" is not SemVer`)
  const [major, minor, patch] = match.slice(1, 4).map(Number)
  const pre = match[4]
  switch (bump) {
    case 'major':
      return pre && minor === 0 && patch === 0 ? `${major}.0.0` : `${major + 1}.0.0`
    case 'minor':
      return pre && patch === 0 ? `${major}.${minor}.0` : `${major}.${minor + 1}.0`
    case 'patch':
      return pre ? `${major}.${minor}.${patch}` : `${major}.${minor}.${patch + 1}`
    case 'prerelease': {
      const same = pre && new RegExp(`^${preid}\\.(\\d+)$`).exec(pre)
      if (same) return `${major}.${minor}.${patch}-${preid}.${Number(same[1]) + 1}`
      return pre ? `${major}.${minor}.${patch}-${preid}.0` : `${major}.${minor}.${patch + 1}-${preid}.0`
    }
    default:
      if (SEMVER.test(bump)) return bump
      throw new Error(`unknown release type "${bump}" (patch, minor, major, prerelease or an exact X.Y.Z)`)
  }
}

/** Is `a` a higher SemVer than `b`? (prerelease < release of the same X.Y.Z) */
export function isNewer(a, b) {
  const pa = SEMVER.exec(a)
  const pb = SEMVER.exec(b)
  for (let i = 1; i <= 3; i++) if (Number(pa[i]) !== Number(pb[i])) return Number(pa[i]) > Number(pb[i])
  if (!pa[4] || !pb[4]) return !pa[4] && Boolean(pb[4])
  return pa[4].localeCompare(pb[4], 'en', { numeric: true }) > 0
}

/**
 * Moves the [Unreleased] entries into a new "## [version] - date" section and updates
 * the compare links. If a section for the version already exists (written by hand),
 * [Unreleased] must be empty and the text is returned unchanged.
 */
export function promoteChangelog(text, version, date) {
  const lines = text.split('\n')
  const heading = (line) => /^## \[/.test(line)
  const unreleased = lines.findIndex((line) => /^## \[Unreleased\]/i.test(line))
  const hasSection = lines.some((line) => line.startsWith(`## [${version}]`))
  if (unreleased < 0) {
    if (hasSection) return { text, moved: false }
    throw new Error(`CHANGELOG.md has neither "## [Unreleased]" nor "## [${version}]"`)
  }
  let end = lines.findIndex((line, index) => index > unreleased && heading(line))
  if (end < 0) {
    end = lines.findIndex((line, index) => index > unreleased && /^\[[^\]]+\]: /.test(line))
    if (end < 0) end = lines.length
  }
  const body = lines.slice(unreleased + 1, end).join('\n').trim()
  if (hasSection) {
    if (body) throw new Error(`CHANGELOG.md has entries under [Unreleased] and a "## [${version}]" section: merge them by hand`)
    return { text, moved: false }
  }
  if (!body) throw new Error('CHANGELOG.md [Unreleased] is empty: describe the changes before releasing')
  const out = [...lines.slice(0, unreleased + 1), '', `## [${version}] - ${date}`, '', body, '', ...lines.slice(end)]
  let result = out.join('\n')
  result = result.replace(/^\[Unreleased\]: (\S+)\/compare\/(\S+)\.\.\.HEAD$/m, (_, base, previous) =>
    `[Unreleased]: ${base}/compare/v${version}...HEAD\n[${version}]: ${base}/compare/${previous}...v${version}`)
  return { text: result, moved: true }
}

// ---------------------------------------------------------------------------

const isWin = process.platform === 'win32'
function run(command, args, { capture = true, allowFail = false } = {}) {
  const result = isWin
    ? spawnSync([command, ...args.map((arg) => (/[\s"&|<>^]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg))].join(' '), { cwd: ROOT, encoding: 'utf8', shell: true, stdio: capture ? 'pipe' : 'inherit' })
    : spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit' })
  if (result.status !== 0 && !allowFail) {
    throw new Error(`${command} ${args.join(' ')} failed${capture ? `:\n${(result.stderr || result.stdout || '').trim()}` : ''}`)
  }
  return { ok: result.status === 0, out: (result.stdout ?? '').trim() }
}
const git = (...args) => run('git', args).out
const step = (message) => console.log(`\n▸ ${message}`)
const fail = (message) => {
  console.error(`\n✘ ${message}`)
  process.exit(1)
}
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'))
function writeJson(file, data) {
  fs.writeFileSync(path.join(ROOT, file), `${JSON.stringify(data, null, 2)}\n`)
}
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function main() {
  const args = process.argv.slice(2)
  const flag = (name) => args.includes(name)
  const bump = args.find((arg) => !arg.startsWith('--'))
  const dryRun = flag('--dry-run')
  if (!bump) fail('usage: node scripts/release.mjs <patch|minor|major|prerelease|X.Y.Z> [--dry-run] [--yes] [--skip-checks] [--no-push]')

  step('Git: branch, working tree, remote')
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD')
  if (branch !== 'main') fail(`releases are made from main (current branch: ${branch})`)
  if (git('status', '--porcelain')) fail('the working tree has uncommitted changes: commit or stash them first')
  run('git', ['fetch', '--quiet', '--tags', 'origin', 'main'])
  const head = git('rev-parse', 'HEAD')
  const remote = git('rev-parse', 'origin/main')
  if (head !== remote) {
    const [behind, ahead] = git('rev-list', '--left-right', '--count', 'origin/main...HEAD').split(/\s+/).map(Number)
    if (behind) fail(`main is ${behind} commit(s) behind origin/main: git pull --ff-only`)
    fail(`main has ${ahead} unpushed commit(s): push them first (git push origin main) so they run through CI, then release`)
  }
  console.log(`  main = origin/main = ${head.slice(0, 12)}, clean`)

  step('Version')
  const pkg = readJson('package.json')
  const version = nextVersion(pkg.version, bump, 'beta')
  if (!isNewer(version, pkg.version)) fail(`${version} is not newer than ${pkg.version}`)
  const tag = `v${version}`
  if (git('tag', '-l', tag)) fail(`tag ${tag} already exists locally`)
  if (run('git', ['ls-remote', '--exit-code', '--tags', 'origin', `refs/tags/${tag}`], { allowFail: true }).ok) fail(`tag ${tag} already exists on origin`)
  console.log(`  ${pkg.version} → ${version} (${version.includes('-') ? 'pre-release: npm "beta", channel beta' : 'stable: npm "latest", channels stable + beta'})`)

  step('CHANGELOG')
  const changelogPath = path.join(ROOT, 'CHANGELOG.md')
  let changelog
  try {
    changelog = promoteChangelog(fs.readFileSync(changelogPath, 'utf8'), version, today())
  } catch (error) {
    fail(error.message)
  }
  console.log(changelog.moved ? `  [Unreleased] entries become "## [${version}] - ${today()}"` : `  using the existing "## [${version}]" section`)

  if (!flag('--skip-checks')) {
    step('Local checks: type check, versions, plugin manifests, unit tests')
    for (const script of ['typecheck', 'check:version', 'check:plugin', 'test:unit']) run('npm', ['run', '--silent', script], { capture: false })
    if (git('status', '--porcelain')) fail('the checks left changes in the working tree; clean it up and retry')
  }

  if (dryRun) {
    console.log(`\n✔ dry run: would release ${tag} from ${head.slice(0, 12)} (commit "chore(release): ${version}", tag ${tag}, push main + tag). Nothing was changed.`)
    return
  }

  if (!flag('--yes')) {
    if (!process.stdin.isTTY) fail('not a terminal: pass --yes to confirm the release')
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    const answer = await rl.question(`\nRelease ${tag}? This commits, tags and pushes main + ${tag}, which publishes to npm. [y/N] `)
    rl.close()
    if (!/^y(es)?$/i.test(answer.trim())) fail('cancelled; nothing was changed')
  }

  step('Bump and sync every version declaration')
  try {
    pkg.version = version
    writeJson('package.json', pkg)
    const lock = readJson('package-lock.json')
    lock.version = version
    if (lock.packages?.['']) lock.packages[''].version = version
    writeJson('package-lock.json', lock)
    fs.writeFileSync(changelogPath, changelog.text)
    run('node', ['scripts/version-sync.mjs'], { capture: false })
    run('node', ['scripts/version-sync.mjs', '--check', '--tag', tag], { capture: false })
    run('node', ['scripts/check-plugin.mjs'], { capture: false })
  } catch (error) {
    // The tree was clean before this step, so restoring it only drops this script's edits.
    run('git', ['checkout', '--', '.'], { allowFail: true })
    fail(`${error.message}\nThe version edits were reverted; nothing was committed.`)
  }
  console.log(git('status', '--short'))

  step(`Commit and tag ${tag}`)
  run('git', ['add', '-A'])
  run('git', ['commit', '--quiet', '-m', `chore(release): ${version}`])
  run('git', ['tag', '-a', tag, '-m', `ShotLuma Design ${tag}`])
  const sha = git('rev-parse', 'HEAD')
  console.log(`  ${sha.slice(0, 12)} chore(release): ${version}  (${tag})`)

  if (flag('--no-push')) {
    console.log(`\n✔ ${tag} committed and tagged locally. Publish with: git push --atomic origin main refs/tags/${tag}`)
    console.log(`  Undo instead: git tag -d ${tag} && git reset --hard HEAD~1`)
    return
  }

  step('Push main and the tag (atomic)')
  const pushed = run('git', ['push', '--atomic', 'origin', 'HEAD:refs/heads/main', `refs/tags/${tag}`], { capture: false, allowFail: true })
  if (!pushed.ok) {
    fail(`push failed; nothing reached origin. Fix the cause and run: git push --atomic origin main refs/tags/${tag}\n  Or undo: git tag -d ${tag} && git reset --hard HEAD~1`)
  }

  step('Release workflow')
  if (!run('gh', ['--version'], { allowFail: true }).ok) {
    console.log(`  gh is not installed: check https://github.com/Aana11/shotluma-design-mcp/actions/workflows/release.yml`)
    console.log(`  If no run started for ${tag}: gh workflow run release.yml -f tag=${tag}`)
    return
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 5000))
    const list = run('gh', ['run', 'list', '--workflow', 'release.yml', '--limit', '10', '--json', 'headSha,url,status,event'], { allowFail: true })
    const found = list.ok ? JSON.parse(list.out || '[]').find((entry) => entry.headSha === sha) : undefined
    if (found) {
      console.log(`\n✔ ${tag} pushed; the Release workflow is ${found.status}: ${found.url}`)
      console.log('  It runs the full test matrix, publishes to npm, verifies the install, creates the GitHub Release and then moves the channels.')
      return
    }
  }
  console.log(`\n⚠ ${tag} was pushed, but no Release run for ${sha.slice(0, 12)} appeared within a minute.`)
  console.log(`  Check Actions, or start it by hand: gh workflow run release.yml -f tag=${tag}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => fail(error.message))
}
