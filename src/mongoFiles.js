import Papa from 'papaparse'
export function parseBatch(raw, ext) {
  const text = raw.replace(/^\ufeff/, '').trim()
  const json = (s) => {
    try {
      return JSON.parse(s, (_, v) => {
        if (typeof v === 'number' && (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v))))
          throw Error()
        return v
      })
    } catch {
      throw Error('JSON 格式无效或整数超出精度，请用 $numberLong 字符串')
    }
  }
  let docs
  if (ext === 'csv') {
    const { data, errors } = Papa.parse(text, { delimiter: ',', skipEmptyLines: 'greedy' })
    const [keys, ...rows] = data
    if (
      errors.length ||
      !keys ||
      keys.some((k) => !k.trim()) ||
      new Set(keys).size !== keys.length ||
      rows.some((r) => r.length !== keys.length)
    )
      throw Error('请检查 CSV 表头、列数和引号')
    docs = rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]])))
  } else if (['jsonl', 'ndjson'].includes(ext)) {
    docs = text
      .split(/\r?\n/)
      .filter((s) => s.trim())
      .map((s, i) => {
        try {
          return json(s)
        } catch (e) {
          throw Error('第 ' + (i + 1) + ' 条 · ' + e.message)
        }
      })
  } else docs = json(text)
  if (!Array.isArray(docs) || !docs.length || docs.length > 5000)
    throw Error('需提供 1–5000 条记录，JSON 请使用数组')
  const chunks = []
  let chunk = [],
    size = 2
  for (const [i, d] of docs.entries()) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || !Object.keys(d).length)
      throw Error('第 ' + (i + 1) + ' 条须为非空对象')
    const len = JSON.stringify(JSON.stringify(d)).length + 1
    if (len > 90000) throw Error('第 ' + (i + 1) + ' 条记录过大，请缩小文档')
    if (size + len > 90000 || chunk.length === 500) {
      chunks.push(JSON.stringify(chunk))
      chunk = []
      size = 2
    }
    chunk.push(d)
    size += len
  }
  chunks.push(JSON.stringify(chunk))
  return { count: docs.length, chunks, sample: docs.slice(0, 3) }
}
export function serializeRows(rows, format) {
  if (format === 'json') return JSON.stringify(rows, null, 2)
  if (format === 'jsonl') return rows.map((d) => JSON.stringify(d)).join('\n')
  const keys = [...new Set(rows.flatMap(Object.keys))]
  if (keys.length * Math.max(rows.length, 1) > 1000000) throw Error('列数过多，请缩小投影或用 JSON 导出')
  const csv = (v) => {
    if (v == null) return v === null ? 'null' : ''
    if (typeof v !== 'object') return String(v)
    return v.$oid ?? v.$numberLong ?? v.$numberDecimal ?? v.$numberInt ?? v.$numberDouble ?? JSON.stringify(v)
  }
  return (
    '\ufeff' +
    Papa.unparse([keys, ...rows.map((d) => keys.map((k) => (Object.hasOwn(d, k) ? csv(d[k]) : '')))], {
      quotes: true,
      escapeFormulae: /^\s*[=+@\-\t\r]/,
    })
  )
}
