import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planTD, queryTD } from '../server/tdengine.mjs'
import { executeWrite } from '../server/kafkaWrite.mjs'
import { writePlan } from '../src/kafkaWrite.js'
import { dispatcher } from '../desktop/backend.mjs'
import { randomUUID } from 'node:crypto'

test('TDengine rejects writes, multi-statements, unsafe names and excessive limits', () => {
  const q = (sql) => planTD({ operation: 'query', database: 'meters', sql })
  for (const s of [
    'DROP TABLE foo',
    'select 1;drop table foo',
    'select * into outfile',
    'SELECT /* hidden */ 1',
    'SELECT 1 LIMIT 900',
    'select 1 -- foo',
    'select 1 limit 10; select 2',
  ])
    assert.throws(() => q(s))
  assert.equal(q('select ts from meter;').sql, 'select ts from meter LIMIT 200')
  assert.equal(q('select ts from meter LIMIT 20 OFFSET 50').sql, 'select ts from meter LIMIT 20 OFFSET 50')
  assert.throws(() => planTD({ operation: 'describe', database: 't', table: 'x;drop' }))
})
test('TDengine REST never follows redirects; credentials stay out of URLs; supports 64-bit data', async () => {
  const input = { address: 'http://db.test:6041', user: 'u', password: 'p', operation: 'stables', database: 'd' }
  let count = 0
  const fake = async (url, options) => {
    count++
    assert.equal(url, 'http://db.test:6041/rest/sql/d')
    assert.equal(options.method, 'POST')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Basic dTpw')
    assert.equal(options.body, 'SHOW STABLES')
    return new Response('{"code":0,"column_meta":[["id","BIGINT",8]],"data":[[9007199254740993]]}')
  }
  await assert.rejects(queryTD(input, fake), /HTTP/)
  assert.equal(count, 0)
  const result = await queryTD({ ...input, confirmed: input.address }, fake)
  assert.deepEqual(result.rows, [['9007199254740993']])
  assert.equal(count, 1)
  await assert.rejects(
    queryTD({ ...input, confirmed: input.address }, async () => new Response('{"code":1,"desc":"secret"}')),
    (e) => !e.message.includes('secret'),
  )
})
test('Kafka creates only confirmed topics and checks replica and cluster constraints', async () => {
  const q = { action: 'create', topic: 'audit', confirm: 'audit', clusterId: 'qa', partitions: 4, replicas: 1 }
  let calls = 0
  const admin = {
    describeCluster: async () => ({ clusterId: 'qa', brokers: [{}] }),
    listTopics: async () => [],
    createTopics: async ({ topics }) => {
      calls++
      assert.equal(topics[0].numPartitions, 4)
      return true
    },
  }
  for (const diff of [
    { confirm: 'other' },
    { clusterId: 'other' },
    { replicas: 2 },
    { topic: '__internal' },
    { partitions: 1.5 },
  ])
    await assert.rejects(executeWrite({}, admin, { ...q, ...diff }))
  assert.equal(calls, 0)
  assert((await executeWrite({}, admin, q)).created)
  assert.equal(calls, 1)
})
test('Kafka producer validates batch, existing partition, headers, acks and cleanup', async () => {
  const q = {
    action: 'send',
    topic: 'audit',
    confirm: 'audit',
    clusterId: 'qa',
    key: 'key',
    partition: 0,
    headers: '{"trace":"a"}',
    format: 'lines',
    value: '{"id":1}\n{"id":2}',
  }
  const admin = {
    describeCluster: async () => ({ clusterId: 'qa' }),
    listTopics: async () => ['audit'],
    fetchTopicMetadata: async () => ({ topics: [{ name: 'audit', partitions: [{ partitionId: 0 }] }] }),
  }
  let calls = 0,
    closed = 0
  const kafka = {
    producer: (opts) => {
      assert.equal(opts.allowAutoTopicCreation, false)
      return {
        connect: async () => {},
        disconnect: async () => closed++,
        send: async (req) => {
          calls++
          assert.equal(req.acks, -1)
          assert.equal(req.messages[1].headers.trace, 'a')
          assert.equal(req.messages[1].partition, 0)
          return [{ partition: 0, baseOffset: '9223372036854775800' }]
        },
      }
    },
  }
  assert.throws(() => writePlan({ ...q, value: '{' }))
  assert.throws(() => writePlan({ ...q, value: '1\n'.repeat(101) }))
  await assert.rejects(executeWrite(kafka, admin, { ...q, partition: 2 }))
  assert.equal(calls, 0)
  const r = await executeWrite(kafka, admin, q)
  assert.equal(r.count, 2)
  assert.equal(r.receipt[0].baseOffset, '9223372036854775800')
  assert.equal(closed, 1)
})
test('desktop defaults never initiate an external connection; env profiles default to read-only', async () => {
  const run = dispatcher({ TAOTAO_TD_ADDRESS: 'http://db.test:6041', TAOTAO_KAFKA_BROKERS: 'k.test:9092' }, (r) =>
    results.push(r),
  )
  const results = []
  await run({ id: randomUUID(), path: '/api/tdengine', body: '{"operation":"defaults"}' })
  assert.equal(JSON.parse(results[0].body).address, 'http://db.test:6041')
  await run({ id: randomUUID(), path: '/api/kafka/write', body: '{"profile":"default","plan":{}}' })
  assert.equal(results[1].status, 400)
})
