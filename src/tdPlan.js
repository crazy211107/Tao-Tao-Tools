import { check } from './kafkaQuery.js'

// A finite set of operations shared by the preview and the local bridge.
// Never interpolate a user-supplied SQL fragment, even after a preview.
export const types = [
  'TIMESTAMP',
  'BOOL',
  'TINYINT',
  'SMALLINT',
  'INT',
  'BIGINT',
  'FLOAT',
  'DOUBLE',
  'VARCHAR',
  'NCHAR',
]
function id(s) {
  check(
    typeof s === 'string' && /^[\p{L}_][\p{L}\p{N}_]{0,63}$/u.test(s) && new TextEncoder().encode(s).length <= 64,
    '名称限 64 字节，以字母、汉字或下划线开头，仅含字母、汉字、数字与下划线',
  )
  return String.fromCharCode(96) + s + String.fromCharCode(96)
}
function integer(n, min, max, label) {
  check(Number.isInteger(n) && n >= min && n <= max, label + ' 应为 ' + min + '–' + max + ' 的整数')
  return n
}
function literal(v) {
  if (v === null) return 'NULL'
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  if (typeof v === 'number') {
    check(
      Number.isFinite(v) && (!Number.isInteger(v) || Number.isSafeInteger(v)),
      '超长整数请用引号包裹，避免精度损失',
    )
    return String(v)
  }
  check(
    typeof v === 'string' && !/['\\\x00-\x1f;]/.test(v),
    '仅支持基础值，文本不能包含单引号、反斜线、分号或控制字符',
  )
  return "'" + v + "'"
}
function parse(s) {
  check(typeof s === 'string' && s.trim(), '请填写 JSON 数据')
  try {
    return JSON.parse(s)
  } catch {
    check(false, 'JSON 格式有误，请检查引号和逗号')
  }
}
export function tdPlan(q) {
  check(q && typeof q === 'object', '缺少操作参数')
  const { action, db, table } = q
  const target = action === 'database' ? db : db + '.' + table
  const path = action === 'database' ? id(db) : id(db) + '.' + id(table)
  check(!['information_schema', 'performance_schema', 'log'].includes(db.toLowerCase()), '不支持修改系统库')
  const used = new Set()
  function name(n) {
    const value = id(n)
    check(!used.has(n.toLowerCase()), '重复字段 · ' + n)
    used.add(n.toLowerCase())
    return value
  }
  function field(f) {
    check(f && types.includes(f.type), '请选择有效字段类型')
    const width = ['VARCHAR', 'NCHAR'].includes(f.type)
      ? '(' + integer(f.size, 1, f.type === 'NCHAR' ? 4095 : 16374, '长度') + ')'
      : ''
    return name(f.name) + ' ' + f.type + width
  }
  let sql,
    count = 1
  switch (action) {
    case 'database': {
      check(['ms', 'us', 'ns'].includes(q.precision), '时间精度无效')
      const days = integer(q.duration, 1, 3650, '文件周期（天）')
      sql =
        'CREATE DATABASE ' +
        path +
        '\nDURATION ' +
        days +
        ' KEEP ' +
        integer(q.keep, days, 365000, '保留天数') +
        " PRECISION '" +
        q.precision +
        "'"
      break
    }
    case 'table':
    case 'stable': {
      const stable = action === 'stable'
      check(
        Array.isArray(q.columns) &&
          q.columns.length >= 2 &&
          q.columns.length <= 64 &&
          q.columns[0]?.type === 'TIMESTAMP',
        '需 2–64 列，首列为 TIMESTAMP',
      )
      sql =
        (stable ? 'CREATE STABLE ' : 'CREATE TABLE ') +
        path +
        ' (\n  ' +
        q.columns.map(field).join(',\n  ') +
        '\n)'
      if (stable) {
        check(Array.isArray(q.tags) && q.tags.length > 0 && q.tags.length <= 32, '超级表需 1–32 个标签')
        sql += ' TAGS (\n  ' + q.tags.map(field).join(',\n  ') + '\n)'
      }
      break
    }
    case 'child': {
      const obj = parse(q.tagValues)
      check(
        obj &&
          typeof obj === 'object' &&
          !Array.isArray(obj) &&
          Object.keys(obj).length > 0 &&
          Object.keys(obj).length <= 32,
        '请提供 1–32 个标签的 JSON 对象',
      )
      sql =
        'CREATE TABLE ' +
        path +
        '\nUSING ' +
        id(db) +
        '.' +
        id(q.parent) +
        ' (' +
        Object.keys(obj).map(name).join(', ') +
        ')\nTAGS (' +
        Object.values(obj).map(literal).join(', ') +
        ')'
      break
    }
    case 'column':
    case 'tag': {
      check(
        ['TABLE', 'STABLE'].includes(q.kind) && (action !== 'tag' || q.kind === 'STABLE'),
        '标签仅可添加到超级表',
      )
      sql = 'ALTER ' + q.kind + ' ' + path + '\nADD ' + (action === 'tag' ? 'TAG ' : 'COLUMN ') + field(q.field)
      break
    }
    case 'insert': {
      const rows = parse(q.rows)
      check(Array.isArray(rows) && rows.length > 0 && rows.length <= 100, '请输入 1–100 行 JSON 对象数组')
      const keys = Object.keys(rows[0] || {})
      check(keys.length >= 2 && keys.length <= 64 && keys.includes(q.time), '每行需包含时间列和数据列')
      const order = [q.time, ...keys.filter((k) => k !== q.time)]
      const times = new Set()
      sql =
        'INSERT INTO ' +
        path +
        ' (' +
        order.map(name).join(', ') +
        ') VALUES\n' +
        rows
          .map((r, i) => {
            check(
              r &&
                typeof r === 'object' &&
                !Array.isArray(r) &&
                Object.keys(r).length === keys.length &&
                keys.every((k) => Object.hasOwn(r, k)),
              '第 ' + (i + 1) + ' 行字段与首行不一致',
            )
            const t = r[q.time]
            check(
              (Number.isSafeInteger(t) || typeof t === 'string') &&
                /^[0-9]{1,19}$/.test(String(t)) &&
                BigInt(t) <= 9223372036854775807n,
              '时间列请用非负整数时间戳，微秒或纳秒建议用数字字符串',
            )
            const stamp = BigInt(t).toString()
            check(!times.has(stamp), '本批包含重复时间戳')
            times.add(stamp)
            return '(' + [stamp, ...order.slice(1).map((k) => literal(r[k]))].join(', ') + ')'
          })
          .join('\n')
      count = rows.length
      break
    }
    default:
      check(false, '不支持此管理操作')
  }
  // Do not send data left in the editor of another operation.
  const keys = {
    database: ['precision', 'duration', 'keep'],
    stable: ['table', 'columns', 'tags'],
    table: ['table', 'columns'],
    child: ['table', 'parent', 'tagValues'],
    column: ['table', 'kind', 'field'],
    tag: ['table', 'kind', 'field'],
    insert: ['table', 'time', 'rows'],
  }[action]
  const params = Object.fromEntries(['action', 'db', ...keys].map((key) => [key, q[key]]))
  check(JSON.stringify({ plan: params, preview: sql }).length <= 22000, '内容过大，请缩减字段或拆分批次')
  return { target, sql, count, params }
}
