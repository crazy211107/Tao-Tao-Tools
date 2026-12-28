import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tdPlan } from '../src/tdPlan.js'
import { queryTD } from '../server/tdengine.mjs'
import { writePlan } from '../src/kafkaWrite.js'
import { executeWrite } from '../server/kafkaWrite.mjs'

const stable = {
  action: 'stable',
  db: 'plant',
  table: 'meter',
  columns: [
    { name: 'ts', type: 'TIMESTAMP' },
    { name: 'v', type: 'DOUBLE' },
  ],
  tags: [{ name: 'zone', type: 'NCHAR', size: 64 }],
}
const db = { action: 'database', db: 'plant', precision: 'ms', duration: 10, keep: 365 }
test('TD structured operations validate field names, types, reserved DBs and retention', () => {
  assert.deepEqual(tdPlan({ ...db, rows: 'x'.repeat(30000), table: 'other' }).params, db)
  assert.match(tdPlan(db).sql, /DURATION 10 KEEP 365 PRECISION 'ms'/)
  assert.match(tdPlan(stable).sql, /CREATE STABLE.*\([\s\S]+TAGS \([\s\S]+NCHAR\(64\)/)
  assert.match(tdPlan({ ...stable, action: 'table' }).sql, /^CREATE TABLE/)
  assert.match(
    tdPlan({ ...stable, action: 'child', parent: 'base', tagValues: '{"zone":"北区"}' }).sql,
    /USING .*TAGS \('北区'\)/s,
  )
  for (const action of ['column', 'tag'])
    assert.match(
      tdPlan({ ...stable, action, field: { name: 'id', type: 'INT' }, kind: 'STABLE' }).sql,
      /ALTER STABLE .*ADD (COLUMN|TAG)/s,
    )
  for (const q of [
    { ...db, keep: 2 },
    { ...db, precision: 'ms;' },
    { ...stable, tags: [{ name: 'TS', type: 'INT' }] },
    { ...stable, db: 'information_schema' },
    { ...stable, table: 'a.b' },
    { ...stable, columns: [null, null] },
    { ...stable, tags: [{ name: 'foo', type: 'INT)' }] },
    { ...stable, action: 'tag', kind: 'TABLE' },
    { ...stable, action: 'drop' },
  ])
    assert.throws(() => tdPlan(q))
})
test('TD validates batch structure and preserves nanoseconds', () => {
  const plan = (rows) => tdPlan({ action: 'insert', db: 'plant', table: 'm', time: 'ts', rows })
  const q = plan('[{"ts":"1721234567890123456","v":0},{"v":1,"ts":"1721234567890123457"}]')
  assert.equal(q.count, 2)
  assert.match(q.sql, /\(1721234567890123456, 0\)\n\(1721234567890123457, 1\)/)
  for (const rows of [
    [],
    [
      { ts: 0, v: 1 },
      { ts: '00', v: 1 },
    ],
    [{ ts: 1, v: "' ; DROP" }],
    [{ ts: 1, v: {} }],
    [
      { ts: 1, v: 2 },
      { ts: 2, z: 3 },
    ],
    Array(101).fill({ ts: 0, v: 1 }),
    [{ ts: 1, v: 9007199254740992 }],
  ])
    assert.throws(() => plan(JSON.stringify(rows)))
})
test('TD bridge verifies typed target, endpoint and generated SQL before transport', async () => {
  const address = 'https://db.invalid'
  const body = {
    operation: 'manage',
    address,
    user: 'u',
    password: 'p',
    origin: address,
    confirm: 'plant',
    preview: tdPlan(db).sql,
    plan: db,
  }
  let sent = 0
  const mock = async (url, opts) => {
    sent++
    assert.equal(opts.body, body.preview)
    assert.equal(url, address + '/rest/sql')
    return Response.json({ code: 0 })
  }
  for (const patch of [
    { origin: '' },
    { confirm: '' },
    { preview: 'SELECT 1' },
    { sql: 'DELETE' },
    { plan: { ...db, keep: 22 } },
  ])
    await assert.rejects(queryTD({ ...body, ...patch }, mock))
  assert.equal(sent, 0)
  assert.equal((await queryTD(body, mock)).target, 'plant')
  assert.equal(sent, 1)
  await assert.rejects(queryTD(body, async () => Response.json({})))
})
test('Kafka checks retention settings and current partition count against snapshot', async () => {
  const create = { action: 'create', topic: 'events', replicas: 1, partitions: 3, hours: 24, cleanup: 'delete' }
  assert.deepEqual(writePlan(create).configEntries, [
    { name: 'cleanup.policy', value: 'delete' },
    { name: 'retention.ms', value: '86400000' },
  ])
  for (const patch of [{ hours: -1 }, { cleanup: 'compact' }, { cleanup: 'unsupported' }])
    assert.throws(() => writePlan({ ...create, ...patch }))
  const q = { action: 'expand', previous: 1, partitions: 4, topic: 'events', clusterId: 'test', confirm: 'events' }
  let calls = 0
  const admin = {
    describeCluster: async () => ({ clusterId: 'test' }),
    listTopics: async () => ['events'],
    fetchTopicMetadata: async () => ({ topics: [{ name: 'events', partitions: [{}] }] }),
    createPartitions: async (opts) => {
      calls++
      assert.deepEqual(opts.topicPartitions, [{ topic: 'events', count: 4 }])
    },
  }
  for (const diff of [
    { previous: 2 },
    { partitions: 1 },
    { partitions: 1001 },
    { confirm: '' },
    { clusterId: 'other' },
  ])
    await assert.rejects(executeWrite({}, admin, { ...q, ...diff }))
  await assert.rejects(executeWrite({}, admin, q, () => true))
  assert.equal(calls, 0)
  assert.equal((await executeWrite({}, admin, q)).partitions, 4)
  assert.equal(calls, 1)
})
