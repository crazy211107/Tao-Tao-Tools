import { calculate, to64, dateValue } from './core.js'
import { parse, stringify, isLosslessNumber } from 'lossless-json'

const check = (condition, message) => {
  if (!condition) throw Error(message)
}
const grid = (columns, rows) => ({ columns, rows: rows.slice(0, 200), total: rows.length })
const asText = ({ columns, rows }) => [columns, ...rows].map((row) => row.join('\t')).join('\n')
const object = (x) => x !== null && typeof x === 'object' && !isLosslessNumber(x)
// 仅解析属性、索引与通配符，不运行用户表达式。
function query(data, path) {
  check(path?.startsWith('$'), '路径须以 $ 开头，例如 $.tools[*].name')
  let nodes = [data],
    rest = path.slice(1)
  while (rest) {
    const part = /^(?:\.([\p{L}\d_$-]+|\*)|\[(\d+|\*|"(?:[^"\\]|\\.)*")\])/u.exec(rest)
    check(part, '不支持的路径片段 ' + rest.slice(0, 40))
    const key = part[1] ?? part[2]
    nodes = nodes.flatMap((item) => {
      if (!object(item)) return []
      if (key === '*') return Object.values(item)
      const k = key.startsWith('"') ? JSON.parse(key) : key
      return Object.hasOwn(item, k) ? [item[k]] : []
    })
    rest = rest.slice(part[0].length)
  }
  return nodes
}
function entity(data, java) {
  const classes = [],
    used = new Set()
  function type(x, key) {
    if (isLosslessNumber(x))
      return java ? (/^-?\d{1,18}$/.test(x.value) ? 'Long' : 'java.math.BigDecimal') : 'number'
    if (x === null || x === undefined) return java ? 'Object' : 'unknown'
    if (!object(x)) return java ? (typeof x === 'string' ? 'String' : 'Boolean') : typeof x
    if (Array.isArray(x)) {
      const item = type(x[0], key + 'Item')
      return java ? 'java.util.List<' + item + '>' : item + '[]'
    }
    if (!java)
      return (
        '{ ' +
        Object.entries(x)
          .map(([k, v]) => JSON.stringify(k) + ': ' + type(v, k))
          .join('; ') +
        ' }'
      )
    let name = 'Model' + key.replace(/\W/g, '_')
    while (used.has(name)) name += '_'
    used.add(name)
    const fields = Object.entries(x).map(
      ([k, v], i) => '    public ' + type(v, k) + ' f' + i + '_' + k.replace(/\W/g, '_') + ';',
    )
    classes.push('class ' + name + ' {\n' + fields.join('\n') + '\n}')
    return name
  }
  const root = type(data, 'Root')
  return java
    ? classes.join('\n\n') + (root === 'ModelRoot' ? '' : '\nclass Root { public ' + root + ' value; }')
    : 'export type Root = ' + root.replaceAll('; ', ';\n  ') + ';'
}
async function sql(s, m, o) {
  const input = JSON.parse(o.bind || '[]')
  check(Array.isArray(input), '请使用 JSON 数组，例如 ["Tao", 12]')
  const params = input.map((x) => {
    check(x === null || ['string', 'boolean', 'number'].includes(typeof x), '仅接受字符串、布尔、数字和 null')
    return typeof x === 'string' ? "'" + x.replaceAll("'", "''") + "'" : String(x)
  })
  const text = await calculate({ id: 'sql', s, m, o: { ...o, params: params.length ? params : undefined } })
  if (!o.execute) return { text }
  check(/^\s*select\b/i.test(s), '临时库只接受 SELECT 查询')
  const [{ default: init }, { default: wasm }] = await Promise.all([
    import('sql.js'),
    import('sql.js/dist/sql-wasm.wasm?url'),
  ])
  const SQL = await init({ locateFile: () => wasm }),
    db = new SQL.Database()
  try {
    // 临时 SQLite 的绑定与展示用方言格式化分开，不连接外部数据库。
    const statement = db.prepare(s)
    statement.bind(input.map((v) => (typeof v === 'boolean' ? Number(v) : v)))
    const rows = []
    while (statement.step() && rows.length < 200)
      rows.push(statement.get(null, { useBigInt: true }).map((v) => String(v)))
    const table = grid(statement.getColumnNames(), rows)
    const { default: csv } = await import('papaparse')
    return {
      text,
      table,
      csv: csv.unparse([table.columns, ...rows], { escapeFormulae: true }),
      note: '本地 SQLite · 首条查询，最多 200 行',
    }
  } finally {
    db.close()
  }
}

function timeline(id, s, m, o, text) {
  const zones = [
    'UTC',
    'Asia/Shanghai',
    'Asia/Tokyo',
    'Australia/Sydney',
    'Europe/London',
    'Europe/Paris',
    'America/New_York',
    'America/Los_Angeles',
  ]
  let dates = []
  if (id === 'date') {
    const end = m ? text : o.other
    dates = [
      ['起点', s],
      ['终点', end],
    ].map(([name, v]) => [
      name,
      dateValue(v.trim() + 'T00:00:00Z').toLocaleDateString('sv-SE', {
        timeZone: 'UTC',
        weekday: 'short',
        year: 'numeric',
        day: '2-digit',
        month: '2-digit',
      }),
    ])
  } else {
    const d = id === 'timestamp' ? new Date(Number(text.split(/\s+/).at(-1))) : dateValue(s)
    dates = (
      o.region === 'asia' ? zones.slice(0, 4) : o.region === 'west' ? [zones[0], ...zones.slice(4)] : zones
    ).map((z) => [z, d.toLocaleString(o.clock ? 'en-US' : 'sv-SE', { timeZone: z, hour12: !!o.clock })])
    if (id === 'zone') text = d.toISOString()
  }
  if (o.slash) dates = dates.map(([k, v]) => [k, v.replaceAll('-', '/')])
  return { text: text + '\n\n' + dates.map((v) => v.join('    ')).join('\n'), dates, summary: text }
}

export async function transform({ id, s = '', m = 0, o = {}, bytes }) {
  const run = () => calculate({ id, s, m, o, bytes })
  if (id === 'json' && m === 9) {
    const { validateSchema } = await import('./schema.js')
    return validateSchema(s, o.schema)
  }
  if (id === 'json' && m >= 5) {
    const data = parse(s)
    if (m === 5) return { text: s, note: 'JSON 校验通过' }
    if (m === 6) return { text: stringify(query(data, o.path), null, +o.indent || 2) }
    return { text: entity(data, m === 8), note: '类型骨架 · 数组取首项推断', ext: m === 7 ? 'ts' : 'java' }
  }
  if (id === 'sql') return sql(s, m, o)
  if (id === 'js' && m === 2) {
    const { minify } = await import('terser')
    try {
      return { text: (await minify(s, { mangle: false, compress: false })).code }
    } catch (e) {
      throw Error('第 ' + e.line + ' 行，第 ' + (e.col + 1) + ' 列 · ' + e.message)
    }
  }
  if (id === 'css' && m === 3) {
    await calculate({ id, s })
    const { minify } = await import('csso')
    return { text: minify(s, { restructure: false }).css }
  }
  if (id === 'xml') {
    const { XMLValidator } = await import('fast-xml-parser')
    const { err } = XMLValidator.validate(s)
    if (err) throw Error('第 ' + err.line + ' 行，第 ' + err.col + ' 列 · ' + err.msg)
  }
  if (id === 'base64') {
    if (!m) {
      let text = bytes ? to64(bytes) : await run()
      if (o.safe64) text = text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
      return { text, note: (bytes?.length ?? new TextEncoder().encode(s).length) + ' 字节' }
    }
    const { decodeFile } = await import('./base64.js')
    return decodeFile(s)
  }
  if (id === 'url' && m === 4) {
    const url = new URL(s)
    const rows = [
      ['协议', url.protocol],
      ['主机', url.host],
      ['路径', url.pathname],
      ['锚点', url.hash],
      ...url.searchParams,
    ]
    const table = grid(['字段', '内容'], rows)
    return { text: asText({ ...table, rows }), table }
  }
  if (id === 'unicode') {
    if (m === 2)
      return {
        text: Array.from(
          s,
          (c) => c + '    U+' + c.codePointAt(0).toString(16).padStart(4, '0').toUpperCase(),
        ).join('\n'),
      }
    if (m === 1) check(!/\\u(?![\da-f]{4})/i.test(s), '转义格式应为 \\u 加四位十六进制数')
  }
  if (id === 'html' && m === 2) return { text: Array.from(s, (c) => '&#' + c.codePointAt(0) + ';').join('') }
  if (id === 'case' && o.byLine) {
    // 大文件逐行覆盖，避免同时分配大量 Promise。
    const lines = s.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) lines[i] = await calculate({ id, s: lines[i], m })
    return { text: lines.join('\n') }
  }
  if (id === 'qr') check(o.fg !== o.bg || !o.fg, '二维码前景和背景不能相同')
  let value = await run()
  const result = typeof value === 'string' ? { text: value } : value
  const { text } = result
  if (id === 'jwt') {
    const { header, payload } = parse(text)
    check(header?.alg && object(payload), 'JWT 头部或载荷无效')
    result.note =
      '未验签 · ' +
      String(header.alg) +
      ' · ' +
      (payload.exp == null
        ? '无过期时间'
        : (+payload.exp * 1000 < Date.now() ? '已过期 ' : '到期 ') + new Date(+payload.exp * 1000).toISOString()) +
      ' · 请用可信密钥验证后再使用'
  }
  if (id === 'regex') result.source = s
  if (['hash', 'hmac'].includes(id))
    result.note =
      { 32: 'MD5', 40: 'SHA-1', 64: 'SHA-256', 128: 'SHA-512' }[text.length] +
      ' · ' +
      text.length * 4 +
      ' bit · ' +
      (bytes?.length ?? new TextEncoder().encode(s).length) +
      ' 字节输入'
  if (['password', 'uuid'].includes(id)) result.list = text.split('\n')
  if (id === 'markdown') result.note = '预览已过滤外部内容，导出的 HTML 为原始转换结果'

  if (id === 'radix')
    result.note = '数值位长 ' + text.split('\n')[0].split(/\s+/).at(-1).replace('-', '').length + ' bit'
  if ((['hash', 'hmac'].includes(id) && o.upper) || (id === 'radix' && o.lower))
    result.text = id === 'radix' ? text.toLowerCase() : text.toUpperCase()
  if (id === 'radix')
    result.table = grid(
      ['进制', '结果'],
      result.text.split('\n\n').map((x) => x.split(/\s{2,}/)),
    )
  if (id === 'count') {
    check(Number.isInteger(+o.speed) && +o.speed > 0, '阅读速度需为正整数')
    result.text += '\n\n预计阅读（分钟）    ' + Math.ceil(Array.from(s).length / +o.speed)
    result.table = grid(
      ['项目', '统计'],
      result.text.split('\n\n').map((x) => x.split(/\s{2,}/)),
    )
  }
  if (id === 'csv') {
    const rows = parse(m ? s : text)
    const columns = [...new Set(rows.slice(0, 200).flatMap(Object.keys))].slice(0, 40)
    result.table = grid(
      columns,
      rows
        .slice(0, 200)
        .map((row) => columns.map((k) => (Object.hasOwn(row, k) ? stringify(row[k])?.replace(/^"|"$/g, '') : ''))),
    )
    result.table.total = rows.length
  }
  if (id === 'color') {
    const { colord } = await import('colord')
    const c = colord(s.trim()),
      h = c.toHsl()
    result.palette = [-2, -1, 0, 1, 2].map((i) =>
      (m
        ? colord({ ...h, h: (h.h + i * (m === 1 ? 25 : 90) + 360) % 360 })
        : i < 0
          ? c.darken(-i * 0.12)
          : c.lighten(i * 0.12)
      ).toHex(),
    )
    result.text += '\n\n' + result.palette.join(' ')
  }
  if (['timestamp', 'date', 'zone'].includes(id)) return timeline(id, s, m, o, text)
  if (id === 'password') {
    const bits = Math.floor(
      o.length * Math.log2(o.types.reduce((sum, on, i) => sum + (on ? [26, 26, 10, 22][i] : 0), 0)),
    )
    result.note = '理论上限 ' + bits + ' bit · ' + (bits >= 100 ? '较强' : bits >= 65 ? '中等' : '建议增加长度')
  }
  return result
}
