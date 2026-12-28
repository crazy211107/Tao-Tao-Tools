import test from 'node:test'
import assert from 'node:assert/strict'
import { BSON, MongoClient } from 'mongodb'
import { mongoOptions, runMongo, mongoBridge, errorText } from '../server/mongo.mjs'
import { dispatcher } from '../desktop/backend.mjs'
import { identity, lock, unlock } from '../src/locker.js'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
const connection = {
  kind: 'mongo',
  name: 'QA',
  host: 'db.test:27017',
  tls: true,
  direct: true,
  replica: '',
  authSource: 'admin',
  user: 'fake',
  password: 'synthetic',
}
const base = {
  connection,
  database: 'qa',
  collection: 'items',
  operation: 'find',
  skip: 0,
  limit: 10,
  projection: '{}',
  filter: '{}',
  sort: '{"_id":-1}',
}
const oid = '507f1f77bcf86cd799439011'
const write = {
  write: true,
  confirm: 'qa.items',
  id: JSON.stringify({ _id: { $oid: oid } }),
  document: '{"active":true}',
}
function mock() {
  const calls = []
  const col = {
    find: (f, o) => {
      calls.push([f, o])
      return Array.from({ length: 11 }, () => ({
        _id: new BSON.ObjectId(oid),
        amount: BSON.Long.fromString('9223372036854775806'),
      }))
    },
    aggregate: (pipeline) => {
      calls.push(pipeline)
      return [{ count: 1 }]
    },
    listIndexes: () => [{ name: '_id_' }],
    drop: async () => true,
    createIndex: async (k, o) => calls.push(['index', k, o]),
    dropIndex: async (n) => calls.push(['dropIndex', n]),
    insertMany: async (data) => ({ insertedCount: data.length }),
    updateMany: async (f, u) => {
      calls.push(['batch', f, u])
      return { matchedCount: 2, modifiedCount: 2 }
    },
    deleteMany: async () => ({ deletedCount: 2 }),
    insertOne: async (x) => calls.push(['insert', x]),
    updateOne: async (f, u) => {
      calls.push(['patch', f, u])
      return { matchedCount: 1 }
    },
    deleteOne: async (f) => {
      calls.push(['delete', f])
      return { deletedCount: 1 }
    },
  }
  const client = {
    connect: async () => {},
    close: async () => {
      calls.push('close')
    },
    db: () => ({
      dropDatabase: async () => true,
      admin: () => ({ listDatabases: async () => ({ databases: [{ name: 'qa' }] }) }),
      listCollections: () => ({ toArray: async () => [{ name: 'items' }] }),
      collection: () => col,
      createCollection: async (n) => calls.push(['create', n]),
    }),
  }
  return { calls, run: (q = {}) => runMongo({ ...base, ...q }, undefined, () => client) }
}
test('Mongo option validation and local encryption bind each target', async () => {
  const args = mongoOptions(connection)
  assert(!args[0].includes(connection.password))
  const client = new MongoClient(...args)
  assert.equal(client.options.directConnection, true)
  await client.close()
  for (const diff of [
    { host: 'mongodb://user:pw@invalid' },
    { host: 'x:99999' },
    { host: 'foo,bar' },
    { tls: false },
    { host: 'db.test/?authSource=oops' },
  ])
    assert.throws(() => mongoOptions({ ...connection, ...diff }))
  const pass = 'test-only-key-material'
  const sealed = await lock(connection, connection, pass)
  const changed = { ...connection, authSource: 'other', sealed }
  assert.notEqual(identity(connection), identity(changed))
  await assert.rejects(unlock(changed, pass))
})
test('Mongo metadata, BSON IDs, long values, clipping, server-side pagination and read-only pipelines', async () => {
  const { calls, run } = mock()
  const page = await run({ filter: write.id })
  assert.equal(calls[0][0]._id.toHexString(), oid)
  assert.equal(calls[0][1].limit, 11)
  assert.equal(page.documents.length, 10)
  assert.equal(page.more, true)
  assert.equal(page.documents[0].amount.$numberLong, '9223372036854775806')
  assert.equal(page.documents[0]._id.$oid, oid)
  assert.deepEqual((await run({ operation: 'connect' })).names, ['qa'])
  assert.deepEqual((await run({ operation: 'collections' })).names, ['items'])
  assert.equal((await run({ operation: 'indexes' })).documents[0].name, '_id_')
  await run({ operation: 'aggregate', pipeline: '[{"$match":{}}]', skip: 10 })
  assert.deepEqual(calls.at(-2).slice(-2), [{ $skip: 10 }, { $limit: 11 }])
  assert.equal(calls.filter((x) => x === 'close').length, 5)
})
test('Mongo rejects executable filters, unconfirmed writes and injected identifiers before opening any socket', async () => {
  const bad = [
    { filter: '{"$where":"true"}' },
    { filter: '{"x":9223372036854775807}' },
    { projection: '{"a":{"$function":{}}}' },
    { operation: 'drop' },
    { operation: 'create' },
    { operation: 'aggregate', pipeline: '[{"$out":"x"}]' },
    { operation: 'aggregate', pipeline: '[{"$merge":"x"}]' },
    { operation: 'aggregate', pipeline: '[{"$lookup":{}}]' },
    { operation: 'patch', ...write, document: '{"_id":1}' },
    { operation: 'insert', ...write, confirm: 'wrong' },
    { operation: 'delete', ...write, id: '{"_id":{"$ne":0}}' },
    { operation: 'delete', ...write, database: 'admin', confirm: 'admin.items' },
    { operation: 'delete', ...write, write: false },
  ]
  let opened = 0
  for (const q of bad)
    await assert.rejects(
      runMongo({ ...base, ...q }, undefined, () => {
        opened++
        throw Error()
      }),
    )
  assert.equal(opened, 0)
})
test('Mongo writes use a scalar _id and exactly one document', async () => {
  const { run, calls } = mock()
  for (const operation of ['create', 'insert', 'patch', 'delete']) {
    const { ticket } = await run({ ...write, operation, phase: 'preview' })
    await run({ ...write, operation, phase: 'commit', ack: true, ticket })
  }
  assert.deepEqual(calls[4][2], { $set: { active: true } })
  assert.equal(calls[6][1]._id.$eq.toHexString(), oid)
})
test('Mongo bridges expose local status without driver connections, reject foreign origins and redact errors', async () => {
  const answers = []
  await dispatcher({}, (x) => answers.push(x))({
    id: randomUUID(),
    path: '/api/mongo',
    body: '{"operation":"status"}',
  })
  assert.equal(JSON.parse(answers[0].body).available, true)
  const handle = mongoBridge(() => {
    throw Error(connection.password)
  })
  for (const origin of ['https://invalid.test', 'http://127.0.0.1:5195']) {
    const req = Object.assign(Readable.from([JSON.stringify(base)]), {
      method: 'POST',
      url: '/api/mongo',
      socket: { remoteAddress: '127.0.0.1' },
      headers: { host: '127.0.0.1:5195', origin, 'content-type': 'application/json', 'x-taotao': 'mongo' },
    })
    const res = Object.assign(new EventEmitter(), {
      setHeader() {},
      end(body) {
        assert(!body.includes(connection.password))
      },
    })
    await handle(req, res)
    assert.equal(res.statusCode, origin.startsWith('https') ? 403 : 502)
  }
})
test('management previews bind the action, account, payload and target to a single confirmation', async () => {
  const { run, calls } = mock()
  for (const body of [
    { operation: 'dropDatabase', database: 'local' },
    { operation: 'dropCollection', collection: 'system.users' },
    { operation: 'dropIndex', index: '*' },
    { operation: 'dropIndex', index: '_id_' },
    { operation: 'createIndex', index: 'bad', keys: '{"price":"desc"}' },
    { operation: 'import', document: '[]' },
    { operation: 'patchMany', ids: '[{"$ne":1}]' },
    { operation: 'deleteMany', ids: '[]' },
    { operation: 'deleteMany', ids: '[1,1]' },
    { operation: 'deleteMany', ids: '[{"$regex":"x"}]' },
    { operation: 'patchMany', ids: '[1]', document: '{"_id":4}' },
  ])
    await assert.rejects(run({ ...write, ...body, phase: 'preview' }))
  for (const corrupt of [
    { ack: false },
    { confirm: 'qa.other' },
    { ids: '[8]' },
    { connection: { ...connection, user: 'other' } },
    { collection: 'other' },
  ]) {
    const q = { ...write, operation: 'deleteMany', ids: '[1,2]' }
    const { ticket } = await run({ ...q, phase: 'preview' })
    const final = { ...q, ticket, ack: true, phase: 'commit' }
    await assert.rejects(run({ ...final, ...corrupt }))
    await assert.rejects(run(final))
  }
  assert.equal(calls.length, 0)
  for (const q of [
    { operation: 'createDatabase', database: 'demo' },
    { operation: 'dropDatabase' },
    { operation: 'dropCollection' },
    { operation: 'createIndex', index: 'by_item', keys: '{"name":1,"level":-1}', unique: true },
    { operation: 'dropIndex', index: 'by_item' },
    { operation: 'patchMany', ids: '[1,2]' },
    { operation: 'deleteMany', ids: '[1,2]' },
    { operation: 'import', document: '[{"a":1},{"a":2}]' },
  ]) {
    const req = { ...write, ...q }
    const before = calls.length
    const { target, ticket } = await run({ ...req, phase: 'preview' })
    assert.equal(calls.length, before)
    const final = { ...req, phase: 'commit', confirm: target, ticket, ack: true }
    const r = await run(final)
    assert.equal(r.target, target)
    if (q.operation.endsWith('Many') || q.operation === 'import') assert.equal(r.affected, 2)
    await assert.rejects(run(final))
  }
  assert.equal(calls.find((x) => x[0] === 'batch')[1]._id.$in.length, 2)
  assert.equal(calls.find((x) => x[0] === 'index')[2].unique, true)
  const page = await run({ exportAll: true, skip: 10 })
  assert.equal(page.documents.length, 11)
  assert.equal(calls.at(-2)[1].skip, 0)
})
import { parseUri, buildFilter, fieldHints } from '../src/mongoTools.js'
import { parseBatch, serializeRows } from '../src/mongoFiles.js'
test('URI is parsed locally, visualization preserves types and escapes literal matches', async () => {
  const u = parseUri('mongodb://qa:a%40b@db.test:27017/demo')
  assert.equal(u.authSource, 'demo')
  assert.equal(u.password, 'a@b')
  assert.equal(u.tls, false)
  assert.equal(parseUri('mongodb://db.test/app?authSource=admin&tls=true').authSource, 'admin')
  assert.throws(() => parseUri('mongodb://db.test/?unexpected=1'))
  const row = { field: 'user.name', op: 'contains', type: 'text', value: 'a.*', ignore: true }
  const f = buildFilter(
    [
      row,
      { field: 'cost', op: 'between', type: 'number', value: '1', end: '10' },
      { field: '_id', type: 'id', value: oid, op: 'eq' },
    ],
    'or',
  )
  assert.equal(f.$or[0]['user.name'].$regex, 'a\\.\\*')
  assert.equal(f.$or[1].cost.$lte, 10)
  assert.equal(f.$or[2]._id.$eq.$oid, oid)
  assert.equal(fieldHints([{ user: { age: 4 } }]).get('user.age'), 'number')
  assert.throws(() => buildFilter([{ ...row, field: '$where' }]))
  const { run, calls } = mock()
  await run({ filter: JSON.stringify(f) })
  assert.equal(calls[0][0].$or[2]._id.$eq.toHexString(), oid)
})
test('file round trip, chunking, unsafe integers, CSV quoting', () => {
  const docs = Array.from({ length: 501 }, () => ({ _id: { $oid: oid }, name: '测试' }))
  for (const fmt of ['jsonl', 'json']) {
    const batch = parseBatch(serializeRows(docs, fmt), fmt)
    assert.equal(batch.chunks.length, 2)
    assert.deepEqual(batch.sample[0], docs[0])
  }
  assert.equal(parseBatch('code,value\n0003,"a,b"', 'csv').sample[0].code, '0003')
  assert.throws(() => parseBatch('[{"n":9223372036854775807}]', 'json'))
  assert.throws(() => parseBatch('a,a\n1,2', 'csv'))
  assert.match(serializeRows([{ name: '=1+2' }], 'csv'), /'=1/)
})
test('connection diagnostics are local, specific and redact secrets', () => {
  const request = { operation: 'connect', connection }
  for (const [code, pattern] of [
    [18, /认证库/],
    ['ECONNREFUSED', /拒绝/],
    ['ENOTFOUND', /解析/],
    ['CERT_HAS_EXPIRED', /证书/],
    ['ECONNRESET', /TLS/],
  ]) {
    const msg = errorText({ cause: { code, message: connection.password } }, request)
    assert.match(msg, pattern)
    assert(!msg.includes(connection.password))
  }
  const c = parseUri('mongodb://qa:synthetic!@db.test:27017/testdb')
  assert.equal(c.authSource, 'testdb')
  assert.equal(c.direct, false)
  assert.equal(c.tls, false)
  assert.equal(c.password, 'synthetic!')
  assert.throws(() => mongoOptions(c))
  const [, opts] = mongoOptions({ ...c, confirmed: c.host })
  assert.equal(opts.authSource, 'testdb')
})
test('handshake fallback is limited to wire 6/7, keeps TLS and handles a scoped login without listing collections', async () => {
  const calls = []
  const compatError = (version) =>
    Object.assign(
      Error(
        'Server at db.test:27017 reports maximum wire version ' +
          version +
          ', but this version of the Node.js Driver requires at least 8 (MongoDB 4.2)',
      ),
      { name: 'MongoServerSelectionError' },
    )
  const denied = Object.assign(Error('Not authorized'), { code: 13 })
  const open = (uri, opts, compat) => {
    assert.equal(opts.tls, connection.tls)
    assert.equal(opts.authSource, connection.authSource)
    assert.equal(opts.directConnection, true)
    calls.push(compat)
    return {
      connect: async () => {
        if (!compat) throw compatError(6)
      },
      close: async () => {},
      db: (name) => ({
        admin: () => ({
          listDatabases: async () => {
            throw denied
          },
        }),
        command: async (cmd) => {
          assert.deepEqual(cmd, { ping: 1 })
          assert.equal(name, 'demo')
          calls.push('ping')
          return { ok: 1 }
        },
        listCollections: () => ({
          toArray: async () => {
            throw denied
          },
        }),
      }),
    }
  }
  const c = { ...connection, defaultDb: 'demo' }
  const login = await runMongo({ operation: 'connect', connection: c }, undefined, open)
  assert.deepEqual(calls, [false, true, 'ping'])
  assert.equal(login.legacy, true)
  assert.equal(login.restricted, true)
  assert.equal(login.suggested, 'demo')
  assert.deepEqual(login.names, [])
  const coll = await runMongo(
    { operation: 'collections', connection: { ...c, legacy: true }, database: 'demo' },
    undefined,
    open,
  )
  assert.equal(coll.restricted, true)
  assert.equal(calls.at(-1), true)
  for (const error of [
    compatError(5),
    compatError(8),
    Object.assign(Error('auth failed'), { code: 18 }),
    Error('timeout'),
  ]) {
    let opens = 0
    await assert.rejects(
      runMongo({ operation: 'connect', connection: c }, null, () => ({
        connect: async () => {
          opens++
          throw error
        },
        close: async () => {},
      })),
    )
    assert.equal(opens, 1)
  }
  const uri = parseUri('mongodb://db.test/demo?authSource=admin')
  assert.equal(uri.defaultDb, 'demo')
  assert.equal(uri.authSource, 'admin')
})
test('does not route a write to a second driver or hide failures to ping', async () => {
  const error = Object.assign(
    Error(
      'Server at db.test reports maximum wire version 6, but this version of the Node.js Driver requires at least 8',
    ),
    { name: 'MongoServerSelectionError' },
  )
  let opened = 0
  const factory = () => ({
    connect: async () => {
      opened++
      throw error
    },
    close: async () => {},
  })
  const req = { ...base, operation: 'insert', ...write }
  const { ticket } = await runMongo({ ...req, phase: 'preview' }, null, factory)
  await assert.rejects(runMongo({ ...req, phase: 'commit', ack: true, ticket }, null, factory))
  assert.equal(opened, 1)
  const fail = async () => {
    throw Object.assign(Error('denied'), { code: 13 })
  }
  await assert.rejects(
    runMongo({ operation: 'connect', connection }, null, () => ({
      connect: async () => {},
      close: async () => {},
      db: () => ({ admin: () => ({ listDatabases: fail }), command: fail }),
    })),
    /denied/,
  )
})
