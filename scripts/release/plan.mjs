import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseChangesetFile } from '@changesets/parse'
import semver from 'semver'

const [previousPath, pagesPath, currentPath, output] = process.argv.slice(2)
const previous = JSON.parse(readFileSync(previousPath))
const pages = JSON.parse(readFileSync(pagesPath))
const current = JSON.parse(readFileSync(currentPath))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd()
const changes = []
// A retry of an older main run must never roll Pages or a package version back.
const superseded = commit =>
  commit && commit !== current.commit && git('merge-base', commit, current.commit) === current.commit
const storybook = !superseded(pages?.commit) && current.storybook !== pages?.storybook
mkdirSync(output, { recursive: true })
const assets = []
const notes = []
if (!superseded(previous.commit)) {
  const paths = git('diff', '--name-only', '--diff-filter=AM', '-z', previous.commit, current.commit, '--', '.changeset/*.md')
  for (const path of paths.split('\0').filter(Boolean)) {
    if (path !== '.changeset/README.md') changes.push(parseChangesetFile(readFileSync(path, 'utf8')))
  }
  for (const [name, pkg] of Object.entries(current.packages)) {
    const old = previous.packages[name]
    if (old?.sourceIntegrity === pkg.sourceIntegrity) {
      pkg.version = old.version
      continue
    }
    const relevant = changes.filter(change => change.releases.some(release => release.name === name))
    const types = relevant.flatMap(change => change.releases.filter(r => r.name === name).map(r => r.type))
    const bump = ['major', 'minor', 'patch'].find(type => types.includes(type)) ?? 'patch'
    // An explicit major changeset may skip a generation (e.g. 0.x to 2.0.0).
    // Only stable major boundaries ahead of the normal bump qualify.
    if (old) {
      const next = semver.inc(old.version, bump)
      const explicit = bump === 'major' && /^[1-9]\d*\.0\.0$/.test(pkg.version) && semver.gt(pkg.version, next)
      if (!explicit) pkg.version = next
    }
    if (!pkg.version) throw Error('Invalid release version for ' + name)
    const cwd = join('packages', pkg.dir)
    const manifestPath = join(cwd, 'package.json')
    const original = readFileSync(manifestPath, 'utf8')
    try {
      writeFileSync(manifestPath, JSON.stringify({ ...JSON.parse(original), version: pkg.version }, null, 2) + '\n')
      const [asset] = JSON.parse(execFileSync('npm', [
        'pack', '--silent', '--json', '--pack-destination', resolve(output),
      ], { cwd, encoding: 'utf8' }))
      const fixture = join(cwd, 'tests/packed.mjs')
      if (existsSync(fixture)) execFileSync(process.execPath, [fixture, resolve(output, asset.filename)], { stdio: 'inherit' })
      assets.push({ ...(!old && pkg.manualFirstPublish ? { manual: true } : {}), name, version: pkg.version, filename: asset.filename, integrity: asset.integrity })
    } finally {
      writeFileSync(manifestPath, original)
    }
    notes.push('## ' + name + '@' + pkg.version, ...relevant.map(change => change.summary), '')
  }
}
const release = assets.length > 0
if (release) {
  writeFileSync(join(output, 'release.json'), JSON.stringify({ ...current, assets }, null, 2))
  writeFileSync(join(output, 'notes.md'), notes.join('\n'))
}
appendFileSync(process.env.GITHUB_OUTPUT, `release=${release}\nstorybook=${storybook}\n`)
const summary = [...assets.map(a => a.name + '@' + a.version), ...(storybook ? ['Storybook → GitHub Pages'] : [])]
appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Release plan\n\n' +
  (summary.length ? summary.map(item => '- ' + item).join('\n') : 'No changed release artifacts.') + '\n')
