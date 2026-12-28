// Kafka 位点是有符号 64 位整数，避免经过 Number 导致积压量失真。
export function summary(rows) {
  let lag = 0n,
    unknown = 0
  const partitions = rows.map((row) => {
    const end = BigInt(row.high),
      begin = BigInt(row.low),
      committed = BigInt(row.offset)
    const valid = committed >= 0n && committed <= end
    if (valid) lag += end - committed
    else unknown++
    return {
      ...row,
      lag: valid ? String(end - committed) : null,
      status:
        committed < 0n
          ? '未提交'
          : committed < begin
            ? '早于保留范围'
            : committed > end
              ? '超出末端'
              : row.isr.length < row.replicas.length
                ? '副本未同步'
                : '正常',
    }
  })
  return { partitions, lag: String(lag), unknown }
}
export function partitionMetrics(rows, hasGroup) {
  const result = summary(rows)
  let span = 0n,
    healthy = 0,
    peak = 0n
  for (const p of result.partitions) {
    const width = BigInt(p.high) - BigInt(p.low)
    p.span = String(width)
    p.sync = p.leader >= 0 && p.isr.length === p.replicas.length && p.isr.length > 0
    p.issue = !p.sync || (hasGroup && p.status !== '正常')
    if (p.sync) healthy++
    if (!hasGroup) p.status = p.sync ? '正常' : '副本异常'
    span += width
    const value = BigInt((hasGroup ? p.lag : p.span) ?? 0)
    if (value > peak) peak = value
  }
  return { ...result, span: String(span), healthy, peak: String(peak) }
}

export function matchMessage(m, field, needle) {
  if (!needle) return true
  const values = { offset: m.offset, key: m.key?.text, value: m.value?.text }
  if (field === 'headers' || field === 'any')
    values.headers = m.headers.map((h) => h.name + ' ' + (h.value?.text ?? '')).join(' ')
  return (field === 'any' ? Object.values(values) : [values[field]]).some((x) =>
    x?.toLowerCase().includes(needle.toLowerCase()),
  )
}
