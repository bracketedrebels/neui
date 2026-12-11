import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import semver from 'semver'

async function readManifest(name, selector) {
  const path = name.split('/').map(encodeURIComponent).join('/')
  const response = await fetch('https://registry.npmjs.org/' + path + '/' + encodeURIComponent(selector), {
    cache: 'no-store', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw Error('npm registry returned HTTP ' + response.status + ' for ' + name + '@' + selector)
  const manifest = await response.json()
  if (manifest.name !== name || !semver.valid(manifest.version) || (selector !== 'latest' && manifest.version !== selector)) {
    throw Error('Unexpected registry manifest for ' + name + '@' + selector)
  }
  return manifest
}

function matchesRelease(manifest, asset) {
  if (!manifest) return false
  if (manifest.dist?.integrity !== asset.integrity) throw Error('Published bytes differ for ' + asset.name + '@' + asset.version)
  return true
}

function publish(archive, tag) {
  execFileSync('npm', ['publish', archive, '--access', 'public', '--provenance', '--tag', tag], { stdio: 'inherit' })
}

export async function publishAsset(asset, archive, { lookup = readManifest, upload = publish, wait = delay } = {}) {
  const { name, version } = asset
  if (matchesRelease(await lookup(name, version), asset)) {
    console.log('Already published', name, version)
    return
  }
  const latest = await lookup(name, 'latest')
  if (latest?.version === version && matchesRelease(latest, asset)) return
  const tag = latest && semver.lt(version, latest.version) ? 'backfill' : 'latest'
  try {
    await upload(archive, tag)
  } catch (error) {
    // A competing publish or a lost response may have committed the same bytes.
    // Retry reads only. Preserve the npm error if the requested version stays absent.
    for (const ms of [0, 1000, 3000, 8000]) {
      if (ms) await wait(ms)
      if (matchesRelease(await lookup(name, version), asset)) {
        console.log('Confirmed published after npm error', name, version)
        return
      }
    }
    throw error
  }
}

if (import.meta.main) {
  const dir = process.argv[2]
  const { commit, assets } = JSON.parse(readFileSync(join(dir, 'release.json')))
  if (commit !== process.env.GITHUB_SHA) throw Error('Release manifest belongs to a different commit')
  for (const asset of assets) {
    const archive = join(dir, asset.filename)
    const digest = 'sha512-' + createHash('sha512').update(readFileSync(archive)).digest('base64')
    if (digest !== asset.integrity) throw Error('Release tarball integrity mismatch for ' + asset.filename)
    await publishAsset(asset, archive)
  }
}
