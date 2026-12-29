import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify, stripVTControlCharacters } from 'node:util'

export async function testVersions(cli) {
  const root = mkdtempSync(join(tmpdir(), 'neui-version-'))
  const pkg = join(root, 'package'), app = join(root, 'app')
  const name = '@neui-tools/leaving'
  const markdown = [
    '# New utility', '', 'A **formatted** paragraph.', '', '~~~js', 'const value = 42', '~~~', '',
    '| Name | Type |', '| --- | --- |', '| count | number |', '',
  ].join('\n')
  const manifests = {}, archives = {}
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url)
    if (path === '/-/org/neui-tools/package') {
      const names = ['@other/unsafe', '@neui-tools/cli', '@neui-tools/new-one', '@neui-tools/schema-import', '@neui-tools/unsupported', name]
      res.end(JSON.stringify(Object.fromEntries(names.map(name => [name, 'read-write']))))
    } else if (['/@neui-tools/new-one/latest', '/@neui-tools/cli/latest', '/' + name + '/latest'].includes(path)) {
      res.end(JSON.stringify({ ...manifests['2.0.0'], name: path.slice(1, -7) }))
    } else if (path === '/@neui-tools/schema-import/latest') {
      res.end(JSON.stringify({
        name: '@neui-tools/schema-import', version: '1.0.0',
        neui: { install: { version: 1, dependency: 'devDependencies', typescript: { contentMapper: true } } },
        typescript: { contentMapper: { exec: ['node', 'mapper.js'], extensions: ['.schema.yaml'] } },
      }))
    } else if (path === '/@neui-tools/unsupported/latest') {
      res.end(JSON.stringify({ name: '@neui-tools/unsupported', version: '1.0.0' }))
    } else if (path === '/a=b/@neui-tools/new-one') {
      res.end(JSON.stringify({ name: '@neui-tools/new-one', readme: markdown }))
    } else if (path === '/' + name) {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ name, 'dist-tags': { latest: '2.0.0' }, versions: manifests }))
    } else if (archives[path]) res.end(archives[path])
    else { res.writeHead(404); res.end() }
  })
  try {
    await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
    const registry = 'http://127.0.0.1:' + server.address().port
    mkdirSync(pkg)
    mkdirSync(app)
    writeFileSync(join(app, 'package.json'), '{"name":"consumer","private":true}')
    writeFileSync(join(app, 'style.css'), '@import "tailwindcss";\n')
    for (const version of ['0.1.0', '1.0.0', '2.0.0']) {
      const manifest = { name, version }
      if (version === '1.0.0') manifest.neui = { install: { version: 1, dependency: 'devDependencies', tailwind: { import: name + '/historic.css' } } }
      if (version === '2.0.0') manifest.neui = { install: { version: 1, dependency: 'dependencies' } }
      writeFileSync(join(pkg, 'package.json'), JSON.stringify(manifest))
      const [tar] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', root], { cwd: pkg }))
      const path = '/' + tar.filename
      archives[path] = readFileSync(join(root, tar.filename))
      manifests[version] = { ...manifest, dist: { tarball: registry + path, integrity: tar.integrity, shasum: tar.shasum } }
    }
    const run = (...args) => promisify(execFile)(process.execPath, [cli, ...args], {
      cwd: app, env: { ...process.env, npm_config_registry: registry, npm_config_audit: 'false', npm_config_cache: join(root, 'cache') },
    })
    const add = (...args) => run('add', ...args)
    const config = join(app, '.npmrc')
    writeFileSync(config, 'python=/unused/python\n')
    const listed = await run('list')
    assert.equal(listed.stdout, 'leaving\nnew-one\nschema-import\n')
    assert.equal(listed.stderr, '')
    writeFileSync(config, 'python=/unused/python\n@neui-tools:registry=' + registry + '/a=b/\n')
    const docs = await run('readme', 'new-one')
    assert.equal(docs.stdout, markdown)
    assert.equal(docs.stderr, '')
    const terminal = join(root, 'tty.cjs')
    writeFileSync(terminal, `Object.defineProperties(process.stdout, { isTTY: { value: true }, columns: { value: 60 } })`)
    const preview = noColor => promisify(execFile)(process.execPath, ['--require', terminal, cli, 'readme', 'new-one'], {
      cwd: app, env: { ...process.env, TERM: 'xterm-256color', NO_COLOR: noColor, FORCE_COLOR: undefined },
    })
    const plain = await preview('1')
    assert.doesNotMatch(plain.stdout, /\x1b|# New utility|\*\*|~~~/)
    assert.match(plain.stdout, /New utility/)
    assert.match(plain.stdout, /const value = 42/)
    assert.match(plain.stdout, /count.*number/)
    assert.ok(plain.stdout.split('\n').every(line => line.length <= 60))
    const colored = await preview('')
    assert.match(colored.stdout, /\x1b\[/)
    assert.equal(stripVTControlCharacters(colored.stdout), plain.stdout)
    rmSync(config)
    await assert.rejects(run('readme', '../other'), /Expected a utility name/)
    for (const spec of ['cli', 'cli@latest', 'cli@0.4.1', '@neui-tools/cli']) {
      await assert.rejects(add(spec), /Expected name/)
    }
    await assert.rejects(run('readme', 'cli'), /Expected a utility name/)
    await assert.rejects(add('leaving@0.1.0'), /no supported neui.install/)
    assert.equal(readFileSync(join(app, 'package.json'), 'utf8'), '{"name":"consumer","private":true}')
    await add('leaving@1.0.0')
    const manifest = JSON.parse(readFileSync(join(app, 'package.json')))
    assert.equal(manifest.devDependencies[name], '1.0.0')
    assert.deepEqual(readFileSync(join(app, 'style.css'), 'utf8').trim().split('\n'), ['@import "tailwindcss";', '@import "' + name + '/historic.css";'])
    const lock = readFileSync(join(app, 'package-lock.json'), 'utf8')
    await add('leaving')
    assert.equal(readFileSync(join(app, 'package-lock.json'), 'utf8'), lock)
    await add('leaving@latest')
    assert.equal(JSON.parse(readFileSync(join(app, 'package.json'))).dependencies[name], '2.0.0')
    const updated = readFileSync(join(app, 'package-lock.json'), 'utf8')
    await new Promise(ok => server.close(ok))
    await add('leaving')
    assert.equal(readFileSync(join(app, 'package-lock.json'), 'utf8'), updated)
    const legacy = '@neui-tools/morph'
    const dir = join(app, 'node_modules', legacy)
    mkdirSync(dir, { recursive: true })
    const writeLegacy = fields => writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: legacy, version: '0.1.0', ...fields }))
    writeFileSync(join(app, 'package.json'), JSON.stringify({ dependencies: { [legacy]: '0.1.0' } }))
    writeLegacy({})
    await add('morph')
    writeLegacy({ neui: { install: { version: 2 } } })
    await assert.rejects(add('morph'), /no supported neui.install/)
    assert.throws(() => readFileSync(join(app, 'vite.config.mjs')), { code: 'ENOENT' })
  } finally { server.close(); rmSync(root, { recursive: true, force: true }) }
}
