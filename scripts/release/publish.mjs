import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import semver from 'semver'

const dir = process.argv[2]
const { commit, assets } = JSON.parse(readFileSync(join(dir, 'release.json')))
if (commit !== process.env.GITHUB_SHA) throw Error('Release manifest belongs to a different commit')
for (const { name, version, filename, integrity, manual } of assets) {
  const archive = join(dir, filename)
  const digest = 'sha512-' + createHash('sha512').update(readFileSync(archive)).digest('base64')
  if (digest !== integrity) throw Error('Release tarball integrity mismatch for ' + filename)
  const response = await fetch('https://registry.npmjs.org/' + encodeURIComponent(name))
  if (!response.ok && response.status !== 404) throw Error('npm registry returned HTTP ' + response.status)
  const metadata = response.ok ? await response.json() : {}
  const existing = metadata.versions?.[version]
  if (existing) {
    if (existing.dist.integrity !== integrity) throw Error('Published bytes differ for ' + name + '@' + version)
    console.log('Already published', name, version)
    continue
  }
  if (manual) {
    console.log('Manual first publication requested:', name, version, filename)
    continue
  }
  // An older failed run can be retried after a newer version has reached npm.
  const latest = metadata['dist-tags']?.latest
  const tag = latest && semver.lt(version, latest) ? 'backfill' : 'latest'
  execFileSync('npm', ['publish', archive, '--access', 'public', '--provenance', '--tag', tag], { stdio: 'inherit' })
}
