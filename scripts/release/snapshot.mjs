// Can run against the last pre-migration checkout, before release tooling existed there.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const site = 'apps/storybook/storybook-static'
const hash = createHash('sha256')
for (const path of readdirSync(site, { recursive: true }).sort()) {
  if (!statSync(join(site, path)).isFile()) continue
  let bytes = readFileSync(join(site, path))
  if (path === 'project.json') {
    // Storybook telemetry records the build time and local installation time.
    const { generatedAt, userSince, ...project } = JSON.parse(bytes)
    bytes = Buffer.from(JSON.stringify(project))
  }
  hash.update(JSON.stringify([path, bytes.length])).update(bytes)
}

const packages = {}
const output = mkdtempSync(join(tmpdir(), 'neui-snapshot-'))
try {
  const dirs = process.argv[3] === '--site-only' ? [] : readdirSync('packages')
  for (const dir of dirs) {
    const cwd = join('packages', dir)
    const manifest = JSON.parse(readFileSync(join(cwd, 'package.json')))
    if (manifest.private) continue
    const [archive] = JSON.parse(execFileSync('npm', [
      'pack', '--silent', '--json', '--pack-destination', output,
    ], { cwd, encoding: 'utf8' }))
    packages[manifest.name] = { ...(manifest.neui?.manualFirstPublish ? { manualFirstPublish: true } : {}), dir, version: manifest.version, sourceIntegrity: archive.integrity }
  }
  writeFileSync(process.argv[2], JSON.stringify({
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    storybook: hash.digest('hex'), packages,
  }, null, 2))
} finally {
  rmSync(output, { recursive: true, force: true })
}
