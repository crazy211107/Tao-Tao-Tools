import { check } from '../src/kafkaQuery.js'
import { writePlan } from '../src/kafkaWrite.js'

// Separate from the reader. Recheck the cluster identity and metadata immediately before a write.
export async function executeWrite(kafka, admin, q, closed = () => false) {
  const plan = writePlan(q)
  check(q.confirm === q.topic && typeof q.clusterId === 'string' && q.clusterId.length > 0, '请核实集群及主题名称')
  const cluster = await admin.describeCluster()
  check(cluster.clusterId === q.clusterId, '集群已变化，请重新连接')
  const exists = (await admin.listTopics()).includes(q.topic)
  if (q.action === 'create') {
    check(!exists, '主题已存在')
    check(q.replicas <= cluster.brokers.length, '副本数不能超过 Broker 数')
    check(!closed(), '已取消')
    const created = await admin.createTopics({ topics: [plan], waitForLeaders: true, timeout: 15000 })
    check(created, '主题已存在，请刷新列表')
    return { created, topic: q.topic }
  }
  check(exists, '目标主题不存在，请先创建')
  if (q.action === 'expand') {
    const { topics } = await admin.fetchTopicMetadata({ topics: [q.topic] })
    const current = topics.find((t) => t.name === q.topic)
    check(
      current && !current.isInternal && current.partitions.length === q.previous,
      '主题或分区数已变化，请刷新后重新核对',
    )
    check(!closed(), '已取消')
    await admin.createPartitions({ topicPartitions: [plan], validateOnly: false, timeout: 15000 })
    return { topic: q.topic, partitions: q.partitions }
  }
  if (q.partition !== null) {
    const { topics } = await admin.fetchTopicMetadata({ topics: [q.topic] })
    check(
      topics.find((t) => t.name === q.topic)?.partitions.some((p) => p.partitionId === q.partition),
      '目标分区不存在',
    )
  }
  const producer = kafka.producer({ allowAutoTopicCreation: false, retry: { retries: 0 } })
  try {
    await producer.connect()
    check(!closed(), '已取消')
    const result = await producer.send({ ...plan, acks: -1, timeout: 15000 })
    return {
      count: plan.messages.length,
      receipt: result.map(({ partition, baseOffset }) => ({ partition, baseOffset })),
    }
  } finally {
    await producer.disconnect().catch(() => {})
  }
}
