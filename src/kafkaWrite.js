import { check } from './kafkaQuery.js'

export function writePlan(q) {
  const { topic, action } = q
  check(
    typeof topic === 'string' &&
      /^[a-zA-Z0-9_.-]{1,249}$/.test(topic) &&
      !['.', '..'].includes(topic) &&
      !topic.startsWith('__'),
    '请填写有效的非内部主题名',
  )
  if (action === 'create') {
    check(Number.isInteger(q.partitions) && q.partitions >= 1 && q.partitions <= 1000, '分区数应为 1–1000')
    check(Number.isInteger(q.replicas) && q.replicas >= 1 && q.replicas <= 100, '副本数无效')
    const configEntries = []
    if (q.cleanup !== undefined && q.cleanup !== '') {
      check(['compact', 'delete', 'compact,delete'].includes(q.cleanup), '清理策略无效')
      configEntries.push({ name: 'cleanup.policy', value: q.cleanup })
    }
    if (q.hours != null) {
      check(
        q.cleanup !== 'compact' && Number.isInteger(q.hours) && q.hours >= 1 && q.hours <= 87600,
        '保留时长限 1–87600 小时，单独压缩不适用',
      )
      configEntries.push({ name: 'retention.ms', value: String(q.hours * 3600000) })
    }
    return {
      topic,
      numPartitions: q.partitions,
      replicationFactor: q.replicas,
      ...(configEntries.length ? { configEntries } : {}),
    }
  }
  if (action === 'expand') {
    check(
      Number.isInteger(q.previous) &&
        q.previous > 0 &&
        Number.isInteger(q.partitions) &&
        q.partitions > q.previous &&
        q.partitions <= 1000,
      '新分区总数必须大于当前数量，最多 1000',
    )
    return { topic, count: q.partitions }
  }
  check(action === 'send' && ['text', 'json', 'lines'].includes(q.format), '请选择发送格式')
  check(typeof q.value === 'string' && q.value.trim(), '消息不能为空')
  check(typeof q.key === 'string' && q.key.length <= 1024, 'Key 过长')
  check(q.partition === null || (Number.isInteger(q.partition) && q.partition >= 0), '分区号无效')
  let headers
  try {
    headers = JSON.parse(q.headers || '{}')
  } catch {
    check(false, 'Headers 需要 JSON 对象')
  }
  check(
    headers &&
      typeof headers === 'object' &&
      !Array.isArray(headers) &&
      Object.keys(headers).length <= 32 &&
      Object.entries(headers).every(
        ([k, v]) => /^[\w.-]{1,128}$/.test(k) && !(k in Object.prototype) && typeof v === 'string',
      ),
    'Headers 最多 32 项，字段名为字母、数字、点、下划线或短横线，值为字符串',
  )
  const values = q.format === 'lines' ? q.value.split(/\r?\n/).filter((v) => v.trim()) : [q.value]
  check(values.length > 0 && values.length <= 100, '每批限 1–100 条')
  let bytes = 0
  const messages = values.map((value, i) => {
    if (q.format !== 'text') {
      try {
        JSON.parse(value)
      } catch {
        check(false, '第 ' + (i + 1) + ' 条消息不是有效 JSON')
      }
    }
    const message = {
      value,
      headers,
      ...(q.key ? { key: q.key } : {}),
      ...(q.partition === null ? {} : { partition: q.partition }),
    }
    bytes += new TextEncoder().encode(JSON.stringify(message)).length
    check(bytes <= 256 * 1024, '批次过大，请拆分为 256 KiB 以内的消息')
    return message
  })
  return { topic, messages }
}
