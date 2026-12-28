// Offset 全程使用十进制字符串与 BigInt，不转换成可能丢失精度的 Number。
export class QueryError extends Error {}
export function check(ok, message) {
  if (!ok) throw new QueryError(message)
}
function offset(x) {
  check(
    typeof x === 'string' && /^\d{1,19}$/.test(x) && BigInt(x) <= 9223372036854775807n,
    '请输入非负 64 位 Offset',
  )
  return BigInt(x)
}
export function validate(q) {
  check(typeof q.topic === 'string' && q.topic.length > 0 && q.topic.length <= 249, '请选择主题')
  check(Number.isInteger(q.partition) && q.partition >= 0, '请选择有效分区')
  check([10, 25, 50, 100].includes(q.limit), '不支持的分页大小')
  check(['latest', 'earliest', 'offset', 'time'].includes(q.mode), '未知检索方式')
  if (q.mode === 'offset') {
    const start = offset(q.start)
    if (q.end) check(offset(q.end) >= start, '结束 Offset 不能早于起始 Offset')
  }
  if (q.mode === 'time') {
    const valid = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000
    check(valid(q.start), '请填写有效的起始时间')
    if (q.end != null) check(valid(q.end) && q.end >= q.start, '结束时间无效或早于起始时间')
  }
  if (q.cursor != null) offset(q.cursor)
}
export async function readPage(q, source) {
  validate(q)
  const { low, high } = await source.bounds(),
    lo = BigInt(low),
    hi = BigInt(high),
    size = BigInt(q.limit)
  check(lo >= 0n && hi >= lo, '分区位点不可用，请刷新')
  let start = lo,
    stop = hi
  if (q.mode === 'offset') {
    start = BigInt(q.start)
    check(start >= lo && start <= hi, '起始 Offset 超出当前范围 ' + low + ' – ' + high + '（末端不含消息）')
    if (q.end && BigInt(q.end) < hi) stop = BigInt(q.end) + 1n
  } else if (q.mode === 'time' && lo < hi) {
    const match = BigInt(await source.at(q.start))
    start = match < 0n ? hi : match < lo ? lo : match
  }
  if (q.mode === 'latest') {
    if (q.cursor != null && BigInt(q.cursor) < hi) stop = BigInt(q.cursor)
    start = stop - size > lo ? stop - size : lo
  } else if (q.cursor != null && BigInt(q.cursor) > start) start = BigInt(q.cursor)
  let cursor = start,
    bytes = 0
  const messages = []
  let limited = false
  // 稀疏日志、事务标记和时间筛选可能让一页不足 limit 条。按扫描位置翻页。
  for (let pass = 0; pass < 4 && cursor < stop; pass++) {
    const before = cursor,
      batch = await source.fetch(String(cursor))
    for (const msg of batch.messages) {
      const position = BigInt(msg.offset)
      // Fetch is ordered by offset. Avoid decoding the rest of a 2 MiB batch for a single-offset query.
      if (position >= stop) {
        cursor = stop
        break
      }
      if (position < cursor) continue
      if (
        q.mode === 'time' &&
        (msg.timestamp == null ||
          Number(msg.timestamp) < q.start ||
          (q.end != null && Number(msg.timestamp) > q.end))
      )
        continue
      const length = msg.size || 0
      if (messages.length && bytes + length > 2097152) {
        limited = true
        break
      }
      messages.push(msg)
      bytes += length
      cursor = position + 1n
      if (messages.length === q.limit || cursor >= stop) break
    }
    if (limited || messages.length === q.limit || cursor >= stop) break
    if (batch.next == null) {
      cursor = stop
      break
    }
    if (BigInt(batch.next) <= before) break
    cursor = BigInt(batch.next) > cursor ? BigInt(batch.next) : cursor
  }
  if (q.mode === 'latest' && limited)
    throw new QueryError('此页消息超过 2 MiB，请减小条数，或切换到 Offset 模式读取')
  const next =
    q.mode === 'latest'
      ? start > lo
        ? String(start)
        : null
      : cursor < stop && cursor > start
        ? String(cursor)
        : null
  return { low, high, start: String(start), stop: String(stop), next, messages }
}
