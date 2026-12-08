import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseChangesetFile } from '@changesets/parse'
import semver from 'semver'

const [previousPath, currentPath, output] = process.argv.slice(2)
const previous = JSON.parse(readFileSync(previousPath))
const current = JSON.parse(readFileSync(currentPath))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd()
const changes = []
// A retry of an older main run must never roll Pages or a package version back.
const superseded = previous.commit !== current.commit &&
  git('merge-base', previous.commit, current.commit) === current.commit
const storybook = !superseded && current.storybook !== previous.storybook
mkdirSync(output, { recursive: true })
const assets = []
const notes = []
if (!superseded) {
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
    pkg.version = old ? semver.inc(old.version, bump) : pkg.version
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
      assets.push({ name, version: pkg.version, filename: asset.filename, integrity: asset.integrity })
    } finally {
      writeFileSync(manifestPath, original)
    }
    notes.push('## ' + name + '@' + pkg.version, ...relevant.map(change => change.summary), '')
  }
}
if (storybook) notes.push('## Storybook', 'Updated the public Storybook on GitHub Pages.', '')
const release = storybook || assets.length > 0
writeFileSync(join(output, 'release.json'), JSON.stringify({ ...current, assets }, null, 2))
writeFileSync(join(output, 'notes.md'), notes.join('\n'))
appendFileSync(process.env.GITHUB_OUTPUT, `release=${release}\nstorybook=${storybook}\nnpm=${assets.length > 0}\n`)
const summary = [...assets.map(a => a.name + '@' + a.version), ...(storybook ? ['Storybook → GitHub Pages'] : [])]
appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Release plan\n\n' +
  (summary.length ? summary.map(item => '- ' + item).join('\n') : 'No changed release artifacts.') + '\n')
