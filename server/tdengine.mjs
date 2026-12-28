import { tdPlan } from '../src/tdPlan.js'
import { check, QueryError } from '../src/kafkaQuery.js'
const maxBytes = 4 * 1024 * 1024
function identifier(value) {
  check(
    typeof value === 'string' && /^[\p{L}\p{N}_.-]{1,192}$/u.test(value) && value !== '.' && value !== '..',
    '库表名无效',
  )
  return value
}
export function planTD({ operation, database, table, sql, limit = 200 }) {
  if (operation === 'connect') return { sql: 'SHOW DATABASES' }
  identifier(database)
  if (operation === 'tables') return { database, sql: 'SHOW TABLES' }
  if (operation === 'stables') return { database, sql: 'SHOW STABLES' }
  if (operation === 'describe')
    return { database, sql: 'DESCRIBE ' + String.fromCharCode(96) + identifier(table) + String.fromCharCode(96) }
  check(operation === 'query' && typeof sql === 'string' && sql.length <= 12000, '查询无效，SQL 限 12000 字符')
  sql = sql.trim().replace(/;\s*$/, '').trim()
  // Restrict to one SELECT. Do not treat client-side validation as a database privilege boundary.
  check(
    /^select\s/i.test(sql) &&
      !/[;\0]|--|\/\*|\*\/|#|\\/.test(sql) &&
      !/\b(insert|delete|drop|create|alter|attach|detach|replace|grant|revoke|update|into|outfile|load|kill|truncate|use|union|import|export|execute|exec|reset|flush)\b/i.test(
        sql,
      ),
    '仅支持无注释的单条 SELECT 查询',
  )
  check([100, 200, 500, 1000].includes(limit), '无效行数')
  if (/\blimit\b/i.test(sql)) {
    const m = /\blimit\s+(\d+)(?:\s+offset\s+\d+)?$/i.exec(sql)
    check(
      m && +m[1] <= limit && (sql.match(/\blimit\b/gi) || []).length === 1,
      '请在末尾使用 LIMIT n，且不超过当前行数上限',
    )
  } else sql += ' LIMIT ' + limit
  return { database, sql }
}
export async function queryTD(body, fetcher = fetch, signal) {
  const { address, user, password, confirmed } = body
  let url
  try {
    url = new URL(address)
  } catch {
    throw new QueryError('请输入完整的 http 或 https 地址')
  }
  check(
    ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === '/',
    '请只填写协议、主机与端口',
  )
  check(url.protocol === 'https:' || confirmed === url.origin, '请确认此地址的 HTTP 明文认证风险')
  check(
    typeof user === 'string' &&
      user.trim() &&
      !/[:\r\n]/.test(user) &&
      typeof password === 'string' &&
      password.length,
    '请填写账号和密码',
  )
  const managing = body.operation === 'manage'
  const plan = managing ? tdPlan(body.plan) : planTD(body)
  if (managing) {
    check(
      body.confirm === plan.target &&
        body.origin === url.origin &&
        body.preview === plan.sql &&
        body.sql === undefined,
      '请重新核对地址、操作对象与 SQL',
    )
  }
  const { sql, database } = plan
  const req = url.origin + '/rest/sql' + (database ? '/' + encodeURIComponent(database) : '')
  const start = Date.now()
  const response = await fetcher(req, {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    body: sql,
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
      Authorization: 'Basic ' + Buffer.from(user + ':' + password).toString('base64'),
    },
    signal: AbortSignal.any([AbortSignal.timeout(18000), ...(signal ? [signal] : [])]),
  })
  check(![401, 403].includes(response.status), '认证失败或账号无权限')
  check(response.ok, 'HTTP ' + response.status + '，请核对 taosAdapter 的 REST 服务端口')
  let size = 0
  const chunks = []
  for await (const chunk of response.body) {
    size += chunk.length
    check(size <= maxBytes, '结果超过 4 MiB，请缩小查询范围')
    chunks.push(chunk)
  }
  let r
  try {
    // TDengine can return exact 64-bit integers as JSON numbers.
    r = JSON.parse(Buffer.concat(chunks).toString('utf8'), (_, n, ctx) =>
      typeof n === 'number' && Number.isInteger(n) && !Number.isSafeInteger(n) ? ctx.source : n,
    )
  } catch {
    throw new QueryError('返回内容不是 TDengine JSON，请确认端口提供 /rest/sql 接口')
  }
  check(r && typeof r === 'object', '响应无效')
  if (r.status === 'error' || (r.code !== undefined && Number(r.code) !== 0)) {
    const code = Number.isInteger(r.code) ? r.code : '未知'
    throw new QueryError(
      'TDengine 错误 ' +
        code +
        ' · ' +
        (/auth|password|user|permission|privilege/i.test(r.desc)
          ? '请核对账号与权限'
          : '请核对 SQL、库表名和版本'),
    )
  }
  if (managing) {
    check(r.code === 0 || r.status === 'succ', '无法确认操作结果，请先刷新核对')
    const affected = r.affected_rows ?? r.data?.[0]?.[0]
    return {
      target: plan.target,
      ms: Date.now() - start,
      affected: Number.isSafeInteger(affected) ? affected : null,
    }
  }
  const meta = r.column_meta || r.head
  check(
    Array.isArray(meta) && Array.isArray(r.data) && r.data.every(Array.isArray),
    '无法识别列信息，请核对 taosAdapter 版本',
  )
  const count = body.operation === 'query' ? body.limit || 200 : 10000
  return {
    columns: meta.map((x) => (Array.isArray(x) ? String(x[0]) : String(x))),
    rows: r.data.slice(0, count),
    truncated: r.data.length > count,
    ms: Date.now() - start,
  }
}

export function tdBridge(env = {}, fetcher = fetch) {
  let running = 0
  return async (req, res, next) => {
    if (req.url !== '/api/tdengine') return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    function reply(status, value) {
      if (!res.destroyed) {
        res.statusCode = status
        res.end(JSON.stringify(value))
      }
    }
    const h = req.headers
    if (
      req.method !== 'POST' ||
      h.origin !== 'http://127.0.0.1:5195' ||
      h.host !== '127.0.0.1:5195' ||
      h['x-taotao'] !== 'tdengine' ||
      h['content-type'] !== 'application/json' ||
      req.socket.remoteAddress !== '127.0.0.1'
    )
      return reply(403, { error: '仅允许本机同源访问' })
    if (running >= 4) return reply(429, { error: '查询繁忙，请稍后再试' })
    const ctrl = new AbortController()
    res.once('close', () => ctrl.abort())
    running++
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        check(raw.length <= 26000, '请求太长')
      }
      const b = JSON.parse(raw)
      if (b.operation === 'defaults') return reply(200, { address: env.TAOTAO_TD_ADDRESS || '' })
      reply(200, await queryTD(b, fetcher, ctrl.signal))
    } catch (e) {
      reply(e instanceof QueryError ? 400 : 502, {
        error:
          e instanceof QueryError
            ? e.message
            : e.name === 'TimeoutError'
              ? '请求超时，请核对网络与服务端口'
              : '无法访问 taosAdapter，请检查协议、证书和端口。不会跟随重定向。',
      })
    } finally {
      running--
    }
  }
}
