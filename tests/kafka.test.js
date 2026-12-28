import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { kafkaOptions, getOptions, profiles } from '../server/kafka.mjs'
import { createReader, scan, serializeMessage } from '../server/reader.mjs'
import { readPage } from '../src/kafkaQuery.js'
const q = { topic: 'orders', partition: 0, limit: 10, mode: 'offset', start: '7' }
test('KafkaJS 真实协议编码和解析，使用内存传输，不加入消费组', async () => {
  const seen = [],
    cat = (...args) => Buffer.concat(args)
  const n = (x) => {
    const b = Buffer.alloc(4)
    b.writeInt32BE(x)
    return b
  }
  const s = (x) => {
    const b = Buffer.alloc(2)
    b.writeInt16BE(x)
    return b
  }
  const l = (x) => {
    const b = Buffer.alloc(8)
    b.writeBigInt64BE(BigInt(x))
    return b
  }
  const str = (x) => cat(s(x.length), Buffer.from(x)),
    bytes = (x) => cat(n(x.length), Buffer.from(x))
  const socketFactory = ({ onConnect }) => {
    const socket = new EventEmitter()
    socket.end = socket.unref = () => {}
    socket.write = (req) => {
      const key = req.readInt16BE(4),
        correlationId = req.readInt32BE(8)
      seen.push(key)
      let data
      if (key === 18)
        data = cat(s(0), n(4), s(18), s(0), s(2), s(3), s(0), s(1), s(2), s(0), s(2), s(1), s(0), s(4), n(0))
      if (key === 3)
        data = cat(
          n(1),
          n(1),
          str('broker.test'),
          n(9092),
          s(-1),
          n(1),
          n(1),
          s(0),
          str('orders'),
          Buffer.from([0]),
          n(1),
          s(0),
          n(0),
          n(1),
          n(1),
          n(1),
          n(1),
          n(1),
        )
      if (key === 2) {
        const time = req.readBigInt64BE(req.length - 8)
        data = cat(
          n(0),
          n(1),
          str('orders'),
          n(1),
          n(0),
          s(0),
          l(1000),
          l(time === -2n ? 0 : time === -1n ? 8 : 7),
        )
      }
      if (key === 1) {
        const msg = cat(n(0), Buffer.from([1, 0]), l(1000), bytes('k'), bytes('{"id":7}'))
        data = cat(n(0), n(1), str('orders'), n(1), n(0), s(0), l(8), l(8), n(0), bytes(cat(l(7), bytes(msg))))
      }
      if (!data) throw Error('未授权的协议请求 ' + key)
      setImmediate(() => socket.emit('data', cat(n(data.length + 4), n(correlationId), data)))
    }
    queueMicrotask(onConnect)
    return socket
  }
  const client = createReader({
    ...kafkaOptions({ TAOTAO_KAFKA_BROKERS: 'broker.test:9092' }),
    socketFactory,
    retry: { retries: 0 },
  })
  try {
    await client.connect()
    for (const request of [q, { ...q, mode: 'time', start: 1000 }]) {
      const r = await scan(client, request)
      assert.equal(r.start, '7')
      assert.equal(r.messages[0]?.value.text, '{"id":7}')
    }
    assert.deepEqual([...new Set(seen)].sort(), [1, 18, 2, 3])
  } finally {
    await client.disconnect()
  }
})
test('大位点、稀疏日志、终止边界与时间过滤', async () => {
  const low = 9007199254740995n
  const source = {
    bounds: () => ({ low: String(low), high: String(low + 80n) }),
    at: () => low,
    fetch: (x) => ({
      messages: Array.from({ length: 20 }, (_, i) => ({
        offset: String(BigInt(x) + BigInt(i) * 2n),
        timestamp: String(100 + i),
      })),
      next: null,
    }),
  }
  const a = await readPage({ ...q, start: String(low) }, source)
  assert.equal(a.next, String(low + 19n))
  assert.equal((await readPage({ ...q, start: String(low), end: String(low + 2n) }, source)).messages.length, 2)
  assert.equal((await readPage({ ...q, mode: 'time', start: 101, end: 103 }, source)).messages.length, 3)
  await assert.rejects(readPage({ ...q, start: '-1' }, source))
  assert.equal(
    serializeMessage({ offset: '7', value: Buffer.from([0xff]), headers: { x: [Buffer.from('a'), null] } }).value
      .encoding,
    'base64',
  )
})
test('多集群账号隔离，连接预设不能被自定义地址覆盖', () => {
  const env = {
    TAOTAO_KAFKA_BROKERS: 'a:9092',
    TAOTAO_KAFKA_B_BROKERS: 'b:9092',
    TAOTAO_KAFKA_B_PASSWORD: 'test-password',
    TAOTAO_KAFKA_B_USER: 'test',
  }
  assert.equal(profiles(env).size, 2)
  assert.equal(getOptions(env, 'B').sasl.username, 'test')
  assert.equal(getOptions(env, 'default').sasl, undefined)
  assert.throws(() => getOptions(env, 'B', { brokers: 'test:9092' }))
  assert.throws(() => getOptions(env, 'absent'))
})
import { partitionMetrics, matchMessage } from '../src/kafka.js'
import { friendlyFailure } from '../server/kafka.mjs'
test('Kafka 分开诊断端口、握手断连、认证和快照超时，不回显原始错误', () => {
  assert.match(friendlyFailure(Error('ECONNREFUSED')), /端口拒绝/)
  assert.match(friendlyFailure(Error('ENOTFOUND')), /无法解析/)
  assert.match(friendlyFailure(Error('Connection timeout'), 'TLS 握手'), /TCP 已接通，TLS 握手未完成/)
  assert.match(friendlyFailure(Error('Network disconnected'), 'Kafka 握手与认证'), /握手与认证时连接中断/)
  assert.match(friendlyFailure(Error('SASL_AUTHENTICATION_FAILED')), /检查用户名和密码/)
  const nested = Object.assign(Error('retry'), { cause: Error('Request timeout confidential') })
  const text = friendlyFailure(nested, '读取集群快照')
  assert.match(text, /读取集群快照超时/)
  assert.doesNotMatch(text, /confidential/)
})
test('明文 PLAIN 需确认单个内网地址，且禁止跟随未确认的发布地址', () => {
  // Synthetic RFC 1918 fixtures. Tests reject the mismatched destinations before opening a socket.
  const mockBroker = (hostNumber) => `10.0.0.${hostNumber}`
  const primary = mockBroker(1)
  const other = mockBroker(2)
  const connection = {
    tls: false,
    mechanism: 'plain',
    user: 'reader',
    password: 'synthetic',
    brokers: primary + ':9092',
  }
  const get = (c) => getOptions({}, undefined, c)
  assert.throws(() => get(connection), /TLS/)
  const allowed = { ...connection, plainTarget: connection.brokers }
  const opts = get(allowed)
  assert.equal(opts.sasl.mechanism, 'plain')
  assert.throws(() => opts.socketFactory({ host: other, port: 9092 }), /未获准/)
  assert.throws(() => opts.socketFactory({ host: primary, port: 9093 }), /未获准/)
  assert.throws(() => get({ ...allowed, brokers: other + ':9092' }), /TLS/)
  for (const brokers of [
    '192.0.2.1:9092',
    [primary, other].map((host) => host + ':9092').join(','),
    'host.test:9092',
    '172.32.0.1:9092',
  ])
    assert.throws(() => get({ ...allowed, brokers, plainTarget: brokers }))
  assert.equal(get({ ...connection, tls: true }).ssl, true)
  assert(!friendlyFailure(Error('SASL authentication failed synthetic')).includes('synthetic'))
})
test('分区统计保留 64 位精度，标出副本异常，未选组不误报未提交', () => {
  const row = {
    partition: 0,
    low: '1',
    high: '9007199254740995',
    offset: '-1',
    isr: [1],
    replicas: [1],
    leader: 1,
  }
  const plain = partitionMetrics([row], false)
  assert.equal(plain.span, '9007199254740994')
  assert.equal(plain.partitions[0].issue, false)
  const stats = partitionMetrics([row, { ...row, partition: 1, offset: '2', replicas: [1, 2] }], true)
  assert.equal(stats.peak, '9007199254740993')
  assert.equal(stats.healthy, 1)
  assert.equal(stats.unknown, 1)
  assert.equal(stats.partitions.filter((p) => p.issue).length, 2)
})
test('消息按字段筛选，支持空值、二进制、重复 Header', () => {
  const msg = serializeMessage({
    offset: '24',
    headers: { trace: [null, Buffer.from('Alpha')] },
    key: Buffer.from('red'),
    value: null,
  })
  assert(matchMessage(msg, 'any', 'Alph'))
  assert(matchMessage(msg, 'headers', 'TRACE'))
  assert(!matchMessage(msg, 'key', 'Alpha'))
  assert(matchMessage(msg, 'offset', '24'))
  assert(!matchMessage(msg, 'value', 'red'))
})
test('精确读取一条不继续序列化后续消息', async () => {
  const page = await readPage(
    { ...q, end: '7' },
    {
      bounds: () => ({ low: '0', high: '1000' }),
      fetch: () => ({
        messages: (function* () {
          yield { offset: '7' }
          throw Error('unexpected read')
        })(),
        next: '9',
      }),
    },
  )
  assert.equal(page.next, null)
  assert.equal(page.messages.length, 1)
})
