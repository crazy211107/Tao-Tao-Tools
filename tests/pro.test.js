import test from 'node:test'
import assert from 'node:assert/strict'
import { validateSchema } from '../src/schema.js'
import { defaults, clean } from '../src/prefs.js'
import { findTool, directory } from '../src/catalog.js'
import { summary } from '../src/kafka.js'
import { snapshot, kafkaOptions, bridge } from '../server/kafka.mjs'
test('Schema 三种草案、错误位置和白名单', () => {
  for (const version of [
    'http://json-schema.org/draft-07/schema#',
    'https://json-schema.org/draft/2019-09/schema',
    'https://json-schema.org/draft/2020-12/schema',
  ]) {
    const rule = JSON.stringify({
      $schema: version,
      type: 'object',
      properties: { 'a/b': { type: 'array', items: { type: 'string', format: 'email' } } },
    })
    const doc = '{"a/b":["invalid",12]}'
    const r = validateSchema(doc, rule)
    assert.equal(r.issues.length, 2)
    assert.equal(r.issues[1].offset, doc.indexOf('12'))
    assert.equal(validateSchema('{"a/b":["a@b.cn"]}', rule).invalid, false)
  }
  assert.equal(validateSchema(findTool('json').sample, defaults('json').schema).invalid, false)
  assert.deepEqual(clean(findTool('json'), { m: 9, schema: 'secret' }), { m: 9 })
})
test('无效 Schema 与外部引用被拒绝', () => {
  for (const bad of ['{', '{"type":"bad"}', '{"$ref":"https://example.invalid/schema"}', '{"$async":true}'])
    assert.throws(() => validateSchema('null', bad), /Schema/)
  assert.throws(() => validateSchema('{', '{}'), /数据语法/)
})
test('Kafka 位点越界、未提交和长整数', () => {
  assert.equal(directory.length, 66)
  const row = { low: '0', isr: [1], replicas: [1] }
  const stats = summary(
    ['9007199254740993', '-1', '9007199254740997'].map((offset) => ({ ...row, offset, high: '9007199254740995' })),
  )
  assert.equal(stats.lag, '2')
  assert.equal(stats.unknown, 2)
})
test('只读适配器只访问允许的主题，关闭位点写回', async () => {
  const admin = {
    describeCluster: async () => ({ brokers: [] }),
    listTopics: async () => ['orders'],
    listGroups: async () => ({ groups: [{ groupId: 'ops' }] }),
    fetchTopicMetadata: async ({ topics }) => {
      assert.deepEqual(topics, ['orders'])
      return { topics: [{ partitions: [{ partitionId: 0, leader: 1 }] }] }
    },
    fetchTopicOffsets: async () => [{ partition: 0, low: '0', high: '44' }],
    fetchOffsets: async (args) => {
      assert.deepEqual(args, { groupId: 'ops', topics: ['orders'], resolveOffsets: false })
      return [{ topic: 'orders', partitions: [{ partition: 0, offset: '30' }] }]
    },
  }
  const data = await snapshot(admin, { topic: 'unlisted', group: 'ops' })
  assert.equal(summary(data.rows).lag, '14')
  assert.equal(data.rows[0].leader, 1)
  assert.equal((await snapshot(admin, { topic: 'orders', group: 'unknown' })).rows[0].offset, '-1')
})
test('桥接服务拒绝外域请求，缺少配置不会发起连接', async () => {
  assert.throws(() => kafkaOptions({}), /BROKERS/)
  const handler = bridge({}),
    res = { setHeader() {}, end() {} }
  const req = {
    url: '/api/kafka/snapshot',
    method: 'POST',
    headers: {
      origin: 'https://other.invalid',
      host: '127.0.0.1:5195',
      'x-taotao': 'snapshot',
      'content-type': 'application/json',
    },
    socket: { remoteAddress: '127.0.0.1' },
  }
  await handler(req, res)
  assert.equal(res.statusCode, 403)
  req.headers.origin = 'http://127.0.0.1:5195'
  await handler(req, res)
  assert.equal(res.statusCode, 503)
})
