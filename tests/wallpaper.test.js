import test from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { byteRange, createLibrary, discover, libraryPaths } from '../server/wallpaper.mjs'
test('Steam parses library folders and video ranges including suffix/invalid', () => {
  assert.deepEqual(libraryPaths('"path" "D:\\\\Games"'), ['D:\\Games'])
  assert.deepEqual(byteRange('bytes=-3', 7), { start: 4, end: 6 })
  assert.deepEqual(byteRange('bytes=1-30', 7), { start: 1, end: 6 })
  assert.equal(byteRange('bytes=9-', 7), null)
  assert.equal(byteRange('bytes=3-1', 7), null)
})
test('Only supported wallpaper media is available by transient loopback capability', async () => {
  const cache = resolve('node_modules/.cache')
  await mkdir(cache, { recursive: true })
  const dir = await mkdtemp(join(cache, 'wall-'))
  const root = join(dir, 'steamapps/workshop/content/431960')
  for (const [id, type, file] of [
    ['1', 'video', 'a.mp4'],
    ['2', 'application', 'thing.exe'],
    ['3', 'Web', 'index.html'],
    ['4', 'Scene', 'scene.json'],
    ['5', 'video', '../a.mp4'],
  ]) {
    const folder = join(root, id)
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, 'project.json'), JSON.stringify({ type, file, title: 'Unit' }))
    await writeFile(join(folder, id === '4' ? 'scene.pkg' : file), '0123456')
  }
  const lib = createLibrary(() => discover([dir]))
  try {
    const list = await lib.list()
    assert.equal(list.length, 3)
    assert(!JSON.stringify(list).includes('steamapps'))
    const url = list.find((x) => x.kind === 'video').url
    const part = await fetch(url, { headers: { Range: 'bytes=2-4' } })
    assert.equal(part.status, 206)
    assert.equal(await part.text(), '234')
    assert.equal((await fetch(url.replace('a.mp4', 'project.json'))).status, 404)
    assert.equal((await fetch(url.replace('a.mp4', '..%2Fproject.json'))).status, 404)
    assert.equal((await fetch(url.replace(/\/[a-f0-9]{48}\//, '/bad/'))).status, 404)
    assert.equal((await fetch(url, { method: 'POST' })).status, 403)
    const web = await fetch(list.find((x) => x.kind === 'web').url)
    assert.match(web.headers.get('content-security-policy'), /sandbox allow-scripts;/)
    assert(!web.headers.get('content-security-policy').includes('allow-same-origin'))
    assert(list.find((x) => x.kind === 'scene').url.includes('form=pkg'))
  } finally {
    lib.close()
  }
})
