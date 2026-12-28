export function parseUri(raw) {
  const fail = () => {
    throw Error('请检查标准 mongodb:// 地址及转义。仅支持 authSource、replicaSet、tls/ssl、directConnection')
  }
  try {
    const m = /^mongodb:\/\/(?:([^@\/?#]+)@)?([^@\/?#\s]+)(?:\/([^\/?#]*))?(?:\?([^#]+))?$/.exec(raw.trim())
    if (!m) fail()
    const [, login, host, path = '', params = ''] = m
    const opts = new Map()
    for (let [k, v] of new URLSearchParams(params)) {
      k = k.toLowerCase()
      if (k === 'ssl') k = 'tls'
      if (!v || opts.has(k) || !['authsource', 'replicaset', 'directconnection', 'tls'].includes(k)) fail()
      if (['directconnection', 'tls'].includes(k) && !['true', 'false'].includes(v)) fail()
      opts.set(k, v)
    }
    const split = login?.indexOf(':')
    if (login && (!split || split < 0 || split === login.length - 1)) fail()
    if (!host.split(',').every((h) => /^(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?$/i.test(h))) fail()
    return {
      host,
      user: login ? decodeURIComponent(login.slice(0, split)) : '',
      password: login ? decodeURIComponent(login.slice(split + 1)) : '',
      authSource: opts.get('authsource') || decodeURIComponent(path) || 'admin',
      defaultDb: decodeURIComponent(path),
      replica: opts.get('replicaset') || '',
      tls: opts.get('tls') === 'true',
      direct: opts.get('directconnection') === 'true',
    }
  } catch {
    fail()
  }
}
export const ops = {
  eq: '等于',
  ne: '不等于',
  gt: '大于',
  gte: '大于等于',
  lt: '小于',
  lte: '小于等于',
  between: '介于（含）',
  contains: '包含',
  prefix: '开头为',
  suffix: '结尾为',
  in: '属于列表',
  nin: '不在列表',
  exists: '存在',
  missing: '不存在',
  null: '为 null',
}
export const types = { text: '文本', number: '数字', bool: '布尔', date: '日期', id: 'ObjectId', long: 'Int64' }
function typed(v, type) {
  const t = v.trim()
  if (type === 'text') return v
  if (type === 'bool' && /^(true|false)$/.test(t)) return t === 'true'
  if (type === 'number' && t && Number.isFinite(+t) && (!Number.isInteger(+t) || Number.isSafeInteger(+t)))
    return +t
  if (type === 'id' && /^[a-f\d]{24}$/i.test(t)) return { $oid: t }
  if (type === 'long' && /^-?\d{1,19}$/.test(t) && BigInt(t) >= -(2n ** 63n) && BigInt(t) < 2n ** 63n)
    return { $numberLong: t }
  if (type === 'date' && Number.isFinite(Date.parse(t))) return { $date: new Date(t).toISOString() }
  throw Error('请检查' + types[type] + '值')
}
export function buildFilter(rows, logic) {
  const parts = rows.map(({ field, op, type, value, end, ignore }) => {
    const key = field.trim()
    if (
      !key
        .split('.')
        .every((k) => k && !k.startsWith('$') && !['__proto__', 'constructor', 'prototype'].includes(k))
    )
      throw Error('请填写有效的字段路径')
    let test
    if (op === 'exists' || op === 'missing') test = { $exists: op === 'exists' }
    else if (op === 'null') test = { $type: 10 }
    else if (['contains', 'prefix', 'suffix'].includes(op)) {
      if (!value) throw Error('请输入查找的文本')
      const literal = value.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')
      test = {
        $regex: (op === 'prefix' ? '^' : '') + literal + (op === 'suffix' ? '$' : ''),
        ...(ignore ? { $options: 'i' } : {}),
      }
    } else if (['in', 'nin'].includes(op)) {
      if (!value.trim()) throw Error('请用逗号分隔列表')
      test = { ['$' + op]: value.split(',').map((v) => typed(v.trim(), type)) }
    } else if (op === 'between') {
      if (!value || !end) throw Error('请填写区间两端')
      test = { $gte: typed(value, type), $lte: typed(end, type) }
    } else test = { ['$' + op]: typed(value, type) }
    return { [key]: test }
  })
  return parts.length === 1 ? parts[0] : parts.length ? { [logic === 'or' ? '$or' : '$and']: parts } : {}
}
export function fieldHints(docs) {
  const fields = new Map()
  function walk(obj, path, level) {
    if (level > 5 || fields.size >= 200) return
    for (const [k, v] of Object.entries(obj)) {
      if (fields.size >= 200) break
      const name = path + k
      const type = v?.$oid
        ? 'id'
        : v?.$date
          ? 'date'
          : v?.$numberLong
            ? 'long'
            : typeof v === 'boolean'
              ? 'bool'
              : typeof v === 'number' || v?.$numberInt || v?.$numberDouble || v?.$numberDecimal
                ? 'number'
                : 'text'
      if (!fields.has(name) || v != null) fields.set(name, type)
      if (v && typeof v === 'object' && !Array.isArray(v) && type === 'text') walk(v, name + '.', level + 1)
    }
  }
  docs.forEach((d) => walk(d, '', 0))
  return fields
}
