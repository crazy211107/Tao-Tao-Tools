import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog } from '../src/catalog.js'
import { recipes, seed, prepare, promptFor } from '../src/recipes.js'
import { transform } from '../src/enhance.js'
import { studioBridge } from '../server/studio.mjs'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
const localTools = catalog
test('Every local tool has a pair of different starting points', () => {
  assert.deepEqual(Object.keys(recipes).sort(), localTools.map((x) => x.id).sort())
})
for (const { id } of localTools)
  test('Studio • ' + id, async () => {
    assert.notEqual(seed(id, 0), seed(id, 1))
    for (const n of [0, 1]) {
      const { o, s, id: target, pigments } = prepare(id, seed(id, n))
      assert.equal(o.execute, false)
      if (pigments) {
        assert.equal(pigments.length, 3)
        continue
      }
      const r = await transform({ o, s, id: target, m: o.m })
      assert.ok(r.text)
    }
  })
test('Invalid options cannot be applied', () => {
  for (const [key, value] of [
    ['password', '{"amount":3,"length":4}'],
    ['qr', '{}'],
    ['json', '[1]'],
    ['img64', '[1,2,3]'],
  ])
    assert.throws(() => prepare(key, value))
  assert.ok(!promptFor('hmac', 'demo', '').includes('demo-only'))
})
test('Local origin, limit, error sanitization and concurrency', async () => {
  const send = async (fn, body, origin = 'http://127.0.0.1:5195') => {
    const req = Object.assign(Readable.from([body]), {
      method: 'POST',
      url: '/api/studio',
      headers: { origin, host: '127.0.0.1:5195', 'content-type': 'application/json', 'x-taotao': 'create' },
      socket: { remoteAddress: '127.0.0.1' },
    })
    const res = Object.assign(new EventEmitter(), {
      setHeader() {},
      end(data) {
        this.result = JSON.parse(data)
      },
    })
    await fn(req, res)
    return res
  }
  const fn = studioBridge(async () => {
    throw Error('private')
  })
  const valid = '{"prompt":"hello"}'
  assert.equal((await send(fn, valid, 'https://example.org')).statusCode, 403)
  assert.equal((await send(fn, '{}')).statusCode, 400)
  assert.equal((await send(fn, 'x'.repeat(27000))).statusCode, 413)
  assert.ok(!(await send(fn, valid)).result.error.includes('private'))
  const fake = studioBridge(async (prompt) => ({ material: prompt }))
  const [a, b] = await Promise.all([send(fake, valid), send(fake, valid)])
  assert.equal(a.result.material, 'hello')
  assert.equal(b.statusCode, 429)
})
