import { Kafka } from 'kafkajs'
import Cluster from 'kafkajs/src/cluster/index.js'
import Batch from 'kafkajs/src/consumer/batch.js'
import socketFactory from 'kafkajs/src/network/socketFactory.js'
import levels from 'kafkajs/src/protocol/isolationLevel.js'
import { check, readPage, validate } from '../src/kafkaQuery.js'

// 隔离 KafkaJS 2.2.4 的内部 Fetch 接口，直接指定分区，不加入或提交消费者组。
export function createReader(options) {
  return new Cluster({
    ...options,
    logger: new Kafka(options).logger(),
    socketFactory: options.socketFactory ?? socketFactory(),
    metadataMaxAge: 300000,
    enforceRequestTimeout: true,
    allowAutoTopicCreation: false,
    isolationLevel: levels.READ_COMMITTED,
  })
}
function field(value, limit) {
  if (value == null) return null
  const b = Buffer.from(value),
    part = b.subarray(0, limit)
  let text,
    encoding = 'utf8'
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(part)
    if (/[\u0000-\u0008\u000e-\u001f]/.test(text)) throw Error()
  } catch {
    encoding = 'base64'
    text = part.toString('base64')
  }
  return { text, encoding, bytes: b.length, truncated: b.length > limit }
}
export function serializeMessage(msg) {
  const headers = []
  let omitted = 0
  for (const [name, values] of Object.entries(msg.headers || {})) {
    for (const value of Array.isArray(values) ? values : [values]) {
      if (headers.length < 32) headers.push({ name: name.slice(0, 256), value: field(value, 2048) })
      else omitted++
    }
  }
  const row = {
    offset: String(msg.offset),
    timestamp: msg.timestamp == null ? null : String(msg.timestamp),
    key: field(msg.key, 8192),
    value: field(msg.value, 262144),
    headers,
    omitted,
  }
  row.size = Buffer.byteLength(JSON.stringify(row))
  return row
}
export async function scan(cluster, q) {
  validate(q)
  const { topic, partition } = q
  await cluster.addTargetTopic(topic)
  const meta = cluster.findTopicPartitionMetadata(topic).find((p) => p.partitionId === partition)
  check(meta && meta.leader >= 0, '主题或分区不可用，请刷新后重试')
  const broker = await cluster.findBroker({ nodeId: meta.leader })
  async function position(options) {
    const [result] = await cluster.fetchTopicsOffset([{ topic, partitions: [{ partition }], ...options }])
    const item = result?.partitions.find((p) => p.partition === partition)
    check(item, '无法取得该分区的位点')
    return String(item.offset)
  }
  return readPage(q, {
    bounds: async () => ({
      low: await position({ fromBeginning: true }),
      high: await position({ fromBeginning: false }),
    }),
    at: (fromTimestamp) => position({ fromTimestamp }),
    async fetch(fetchOffset) {
      const maxBytes = 2097152
      const { responses } = await broker.fetch({
        isolationLevel: levels.READ_COMMITTED,
        minBytes: 1,
        maxWaitTime: 350,
        maxBytes,
        topics: [{ topic, partitions: [{ partition, fetchOffset, maxBytes }] }],
      })
      const data = responses.find((x) => x.topicName === topic)?.partitions.find((p) => p.partition === partition)
      check(data && !data.errorCode, '读取分区失败，请刷新元数据并检查读取权限')
      const batch = new Batch(topic, fetchOffset, data)
      const last = batch.messagesWithinOffset.at(-1)
      return {
        messages: (function* () {
          for (const m of batch.messages) yield serializeMessage(m)
        })(),
        next: last ? String(BigInt(last.offset) + 1n) : null,
      }
    },
  })
}
