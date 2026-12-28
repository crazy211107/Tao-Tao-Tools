import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, unlinkSync, rmdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { keyOf, validate } from '../src/window/cards.js'
import { knowledgeApi } from '../server/knowledge.mjs'

const base = JSON.parse(readFileSync(new URL('../src/window/knowledge.json', import.meta.url), 'utf8'))
test('knowledge deck contains 10k independently searchable texts and source links', () => {
  assert.equal(base.length, 10000)
  assert.equal(new Set(base.map((c) => keyOf(c.text))).size, 10000)
  for (const topic of ['Java', 'C++', 'Linux', 'Docker', '计算机硬件', '系统软件', '大模型'])
    assert.ok(base.filter((c) => c.topic === topic).length >= 500, topic)
  for (const c of base) assert.ok(c.title && c.text && c.topic && c.origin && new URL(c.url).protocol === 'https:')
})
test('imports normalize duplicate bodies, handle bilingual fields, reject unsafe links and malformed batches', () => {
  const row = { 标题: '示例', 正文: '测试 abc' }
  const result = validate([row, { title: 'dup', text: '测试ＡＢＣ' }, base[0]], base)
  assert.equal(result.duplicates, 2)
  assert.equal(result.cards[0].origin, '本机导入')
  assert.throws(() => validate([{ ...row, 来源: 'javascript:alert(0)' }], []))
  assert.throws(() => validate([{ ...row, 来源: 'https://user:pass@example.com' }], []))
  assert.throws(() => validate(Array(501).fill(row), []))
  assert.throws(() => validate([row, null], []))
})
test('local API persists once on concurrent commits and does not accept cross-origin requests', async (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'tt-knowledge-'))
  const file = join(temp, 'deck.json')
  const server = createServer(knowledgeApi(file))
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => {
    server.close()
    if (existsSync(file)) unlinkSync(file)
    rmdirSync(temp)
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const headers = { 'X-TaoTao-Home': '1', 'content-type': 'application/json', origin }
  const row = { title: '测试', text: '临时文件里的测试数据' }
  const post = (rows, opts = {}) =>
    fetch(origin, { method: 'POST', headers: { ...headers, ...opts }, body: JSON.stringify(rows) })
  assert.equal((await post([row], { origin: 'https://example.org' })).status, 403)
  assert.equal((await post([row, {}])).status, 400)
  assert.equal((await fetch(origin)).status, 403)
  assert.equal((await post(['x'.repeat(1048576)])).status, 413)
  const results = await Promise.all([post([row]), post([row])])
  assert.deepEqual((await Promise.all(results.map(async (r) => (await r.json()).added))).sort(), [0, 1])
  assert.equal((await (await fetch(origin, { headers })).json()).cards.length, 1)
  assert.equal(JSON.parse(readFileSync(file, 'utf8'))[0].text, row.text)
})

test('native desktop knowledge bridge stores imports in the profile and deduplicates on reopen', async (t) => {
  const { dispatcher } = await import('../desktop/backend.mjs')
  const { randomUUID } = await import('node:crypto')
  const dir = mkdtempSync(join(tmpdir(), 'taotao-native-'))
  const file = join(dir, 'knowledge.json')
  t.after(() => {
    if (existsSync(file)) unlinkSync(file)
    rmdirSync(dir)
  })
  const send = async (rows) => {
    let result
    await dispatcher({ TAOTAO_DESKTOP_DATA: dir }, (r) => {
      result = r
    })({ id: randomUUID(), path: '/api/knowledge', body: JSON.stringify(rows) })
    assert.equal(result.status, 200)
    return JSON.parse(result.body)
  }
  assert.equal((await send({})).cards.length, 0)
  const rows = [{ title: '测试知识', text: '桌面离线导入测试内容' }]
  assert.equal((await send(rows)).added, 1)
  assert.equal((await send(rows)).added, 0)
  assert.equal((await send({})).cards[0].text, rows[0].text)
})
