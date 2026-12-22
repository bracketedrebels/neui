import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import semver from 'semver'

const dir = process.argv[2]
const { NEUI_JSON_SCHEMA_FIRST_PUBLISH_TOKEN: firstPublishToken, ...npmEnv } = process.env
const { commit, assets } = JSON.parse(readFileSync(join(dir, 'release.json')))
if (commit !== process.env.GITHUB_SHA) throw Error('Release manifest belongs to a different commit')
for (const { name, version, filename, integrity } of assets) {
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
  // An older failed run can be retried after a newer version has reached npm.
  const latest = metadata['dist-tags']?.latest
  const tag = latest && semver.lt(version, latest) ? 'backfill' : 'latest'
  const firstJsonSchemaPublish = name === '@neui-tools/json-schema' && response.status === 404
  const env = firstJsonSchemaPublish && firstPublishToken
    ? { ...npmEnv, NODE_AUTH_TOKEN: firstPublishToken }
    : npmEnv
  execFileSync('npm', ['publish', archive, '--access', 'public', '--provenance', '--tag', tag], { stdio: 'inherit', env })
}
