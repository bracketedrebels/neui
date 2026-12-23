import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = name => fileURLToPath(new URL(name + '.mjs', import.meta.url))

test('independent deliverables, version selection and exact release tarball', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'neui-release-test-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const file = path => join(cwd, path)
  const json = path => JSON.parse(readFileSync(file(path)))
  const write = (path, contents) => writeFileSync(file(path), contents)
  const run = (command, args) => execFileSync(command, args, { cwd, encoding: 'utf8', env: {
    ...process.env, GITHUB_OUTPUT: file('outputs'), GITHUB_STEP_SUMMARY: file('summary'),
  } })
  const commit = () => {
    run('git', ['add', 'packages', '.changeset', 'apps'])
    run('git', ['-c', 'user.name=CI', '-c', 'user.email=ci@example.org', 'commit', '-qm', 'fixture'])
  }
  const plan = (previous = 'base.json', pages = 'base.json') => {
    run(process.execPath, [script('snapshot'), file('current.json')])
    write('outputs', '')
    run(process.execPath, [script('plan'), previous, pages, 'current.json', 'release'])
    return readFileSync(file('outputs'), 'utf8').trim().split('\n')
  }
  for (const dir of ['packages/ui', '.changeset', 'apps/storybook/storybook-static']) mkdirSync(file(dir), { recursive: true })
  const site = 'apps/storybook/storybook-static/'
  write('packages/ui/package.json', '{"name":"@fixture/ui","version":"1.0.0","files":["runtime.js"]}')
  write('packages/ui/runtime.js', 'export const x = 1')
  write(site + 'index.html', '<p>One</p>')
  write(site + 'project.json', '{"generatedAt":1,"userSince":1}')
  run('git', ['init', '-q'])
  commit()
  run(process.execPath, [script('snapshot'), 'base.json'])
  write('packages/ui/test.js', '// not in the published files list')
  write(site + 'project.json', '{"generatedAt":2,"userSince":4}')
  commit()
  assert.deepEqual(plan(), ['release=false', 'storybook=false'])

  write(site + 'index.html', '<p>Two</p>')
  commit()
  assert.deepEqual(plan(), ['release=false', 'storybook=true'])
  assert.equal(existsSync(file('release/release.json')), false)
  assert.equal(existsSync(file('release/notes.md')), false)
  write('deployed-pages.json', JSON.stringify(json('current.json')))
  assert.deepEqual(plan('base.json', 'deployed-pages.json'), ['release=false', 'storybook=false'])
  // A failed Pages deployment keeps the previous baseline and can be retried.
  assert.deepEqual(plan(), ['release=false', 'storybook=true'])

  write('packages/ui/runtime.js', 'export const x = 2')
  write('.changeset/feature.md', '---\n"@fixture/ui": minor\n---\nNew public feature.\n')
  commit()
  assert.deepEqual(plan('base.json', 'deployed-pages.json'), ['release=true', 'storybook=false'])
  assert.deepEqual(plan(), ['release=true', 'storybook=true'])
  const released = json('release/release.json')
  const [asset] = released.assets
  const archive = 'release/' + asset.filename
  const packed = JSON.parse(run('tar', ['-xOzf', archive, 'package/package.json']))
  assert.equal(packed.version, '1.1.0')
  assert.equal(json('packages/ui/package.json').version, '1.0.0')
  assert.equal(asset.integrity, 'sha512-' + createHash('sha512').update(readFileSync(file(archive))).digest('base64'))
  write('published.json', JSON.stringify(released))
  assert.deepEqual(plan('published.json', 'deployed-pages.json'), ['release=false', 'storybook=false'])
  // A docs revert must redeploy even when it restores the site from the old package release.
  write(site + 'index.html', '<p>One</p>')
  commit()
  assert.deepEqual(plan('published.json', 'deployed-pages.json'), ['release=false', 'storybook=true'])
  write('packages/ui/runtime.js', 'export const x = 3')
  commit()
  plan('published.json', 'deployed-pages.json')
  assert.equal(json('release/release.json').assets[0].version, '1.1.1')
  write('packages/ui/package.json', '{"name":"@fixture/ui","version":"3.0.0","files":["runtime.js"]}')
  write('.changeset/major.md', '---\n"@fixture/ui": major\n---\nSkip a major.\n')
  commit()
  plan('published.json', 'deployed-pages.json')
  assert.equal(json('release/release.json').assets[0].version, '3.0.0')
  // Retry an earlier commit after only one destination advanced.
  const newer = json('current.json')
  write('newer.json', JSON.stringify(newer))
  run('git', ['checkout', '--detach', '--quiet', released.commit])
  assert.deepEqual(plan('base.json', 'newer.json'), ['release=true', 'storybook=false'])
  assert.deepEqual(plan('newer.json', 'base.json'), ['release=false', 'storybook=true'])
})

test('manual flag is limited to the first release of an opted-in package', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'neui-manual-'))
  try {
    const git = (...args) => execFileSync('git', args, {cwd,encoding:'utf8'}).trim()
    git('init','-q')
    const save = (path, data) => writeFileSync(join(cwd,path),JSON.stringify(data))
    const commit = () => {
      git('add','packages')
      git('-c','user.name=CI','-c','user.email=ci@example.org','commit','-qm','fixture')
      return git('rev-parse','HEAD')
    }
    mkdirSync(join(cwd,'packages/ui'),{recursive:true})
    mkdirSync(join(cwd,'apps/storybook/storybook-static'),{recursive:true})
    save('packages/ui/package.json',{name:'ui',version:'0.1.0',neui:{manualFirstPublish:true}})
    save('previous.json',{commit:commit(),packages:{}})
    const run = name => execFileSync(process.execPath,[script(name),...(name==='snapshot'?['current.json']:['previous.json','previous.json','current.json','out'])],{cwd,env:{...process.env,GITHUB_OUTPUT:join(cwd,'outputs'),GITHUB_STEP_SUMMARY:join(cwd,'summary')}})
    for(const manual of [true,false]){
      save('packages/ui/data.json',{manual})
      commit()
      run('snapshot')
      run('plan')
      const release=JSON.parse(readFileSync(join(cwd,'out/release.json')))
      assert.equal(!!release.assets[0].manual,manual)
      save('previous.json',release)
    }
  } finally {rmSync(cwd,{recursive:true,force:true})}
})
