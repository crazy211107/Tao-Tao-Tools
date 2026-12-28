import { MongoClient, BSON } from 'mongodb'
import { MongoClient as LegacyClient } from 'mongodb-legacy'
import { check, QueryError } from '../src/kafkaQuery.js'

const { EJSON } = BSON
const plain = (x) => x !== null && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype
const short = (x, n) => typeof x === 'string' && x.length <= n && !/[\0-\x1f]/.test(x)
const stages = new Set([
  '$match',
  '$sort',
  '$project',
  '$group',
  '$addFields',
  '$set',
  '$unset',
  '$unwind',
  '$count',
  '$limit',
  '$skip',
  '$sortByCount',
  '$bucket',
  '$bucketAuto',
  '$replaceRoot',
  '$replaceWith',
])
import { writes, prepareChange, applyChange } from './mongoChanges.mjs'
const forbidden = new Set([
  '$where',
  '$function',
  '$accumulator',
  '$out',
  '$merge',
  '$eval',
  '$code',
  '__proto__',
  'prototype',
  'constructor',
  '_bsontype',
])
function validate(x, level = 0) {
  check(level < 40, '嵌套超过 40 层')
  if (typeof x === 'number')
    check(
      Number.isFinite(x) && (!Number.isInteger(x) || Number.isSafeInteger(x)),
      '大整数请使用 $numberLong 字符串',
    )
  if (x && typeof x === 'object')
    for (const [key, value] of Object.entries(x)) {
      check(!key.includes('\0') && !forbidden.has(key), '包含不允许的操作符或字段')
      validate(value, level + 1)
    }
}
function parse(source, label, array = false, convert = true) {
  check(typeof source === 'string' && source.length <= 120000, label + ' 内容过长或缺失')
  try {
    const obj = JSON.parse(source)
    validate(obj)
    const result = convert ? EJSON.deserialize(obj, { relaxed: false }) : obj
    check(array ? Array.isArray(result) : plain(result), label + ' 需要 JSON ' + (array ? '数组' : '对象'))
    return result
  } catch (e) {
    if (e instanceof QueryError) throw e
    throw new QueryError(label + ' 无效，请检查双引号、逗号和扩展 JSON 类型')
  }
}
function dbName(s) {
  check(
    short(s, 63) && s.trim() === s && s.length && !/[ \\/."$*<>:|?]/.test(s) && Buffer.byteLength(s) <= 63,
    '数据库名无效',
  )
  return s
}
export function mongoOptions(c) {
  check(
    plain(c) && short(c.host, 600) && typeof c.tls === 'boolean' && typeof c.direct === 'boolean',
    '请检查连接参数',
  )
  const nodes = c.host.split(',')
  check(
    nodes.length <= 10 &&
      (!c.direct || nodes.length === 1) &&
      nodes.every((n) => {
        const match = /^([a-z0-9][a-z0-9.-]*|\[[0-9a-f:]+\])(?::([1-9]\d{0,4}))?$/i.exec(n)
        return match && (!match[2] || Number(match[2]) <= 65535)
      }),
    '请填写主机:端口，多个节点以逗号分隔。直连时只填一个节点',
  )
  check(short(c.replica, 100) && (!c.replica || /^[\w.-]+$/.test(c.replica)), '副本集名称无效')
  check(
    short(c.user, 256) && typeof c.password === 'string' && c.password.length <= 2048 && !!c.user === !!c.password,
    '请同时填写用户名与密码，或都留空',
  )
  check(c.tls || c.confirmed === c.host, '请确认此次连接未启用 TLS')
  const options = {
    appName: 'TaoTao Tools',
    tls: c.tls,
    directConnection: c.direct,
    maxPoolSize: 2,
    serverSelectionTimeoutMS: 6000,
    connectTimeoutMS: 5000,
    socketTimeoutMS: 15000,
    retryWrites: false,
    retryReads: false,
    promoteLongs: false,
  }
  if (c.user) {
    options.auth = { username: c.user, password: c.password }
    options.authSource = dbName(c.authSource)
  }
  if (c.replica) options.replicaSet = c.replica
  return ['mongodb://' + c.host + '/', options]
}
function prepare(q) {
  const op = q.operation
  if (op === 'connect') return {}
  const database = dbName(q.database)
  if (op === 'collections') return { database }
  if (writes.has(op)) return prepareChange(q, database, parse)
  const name = q.collection
  check(short(name, 200) && name.trim() === name && name && !name.includes('$'), '请检查集合名')
  if (op === 'indexes') return { database, name }
  check(op === 'find' || op === 'aggregate', '不支持的操作')
  check(
    [10, 25, 50, 100].includes(q.limit) && Number.isInteger(q.skip) && q.skip >= 0 && q.skip <= 100000,
    '分页超出范围',
  )
  if (op === 'aggregate') {
    const pipeline = parse(q.pipeline, '聚合管道', true)
    check(
      pipeline.length <= 30 &&
        pipeline.every((s) => plain(s) && Object.keys(s).length === 1 && stages.has(Object.keys(s)[0])),
      '仅支持最多 30 个只读聚合阶段，禁止写出和跨集合操作',
    )
    return { database, name, pipeline }
  }
  const filter = parse(q.filter, '筛选条件')
  const sort = parse(q.sort, '排序', false, false),
    projection = parse(q.projection, '投影', false, false)
  check(
    Object.values(sort).every((x) => x === 1 || x === -1),
    '排序值只能是 1 或 -1',
  )
  check(
    Object.values(projection).every((x) => x === 1 || x === 0),
    '投影值只能是 1 或 0',
  )
  return { database, name, filter, sort, projection }
}
const canonical = (value) => EJSON.serialize(value, { relaxed: false })
// A new connection can fall back only at handshake. Never retry a command or change TLS/auth settings.
function openClient(uri, options, legacy) {
  const Driver = legacy ? LegacyClient : MongoClient
  return new Driver(uri, options)
}
function wireVersion(error) {
  if (error?.name !== 'MongoServerSelectionError' && error?.name !== 'MongoCompatibilityError') return null
  const match =
    /reports maximum wire version (\d+), but this version of the Node\.js Driver requires at least/i.exec(
      error.message,
    )
  return match ? Number(match[1]) : null
}
export async function runMongo(q, signal, open = openClient) {
  const start = Date.now(),
    op = q.operation
  const config = mongoOptions(q.connection)
  const plan = prepare(q)
  if (plan.preview) return plan.preview
  const { database, name, pipeline, filter, sort, projection } = plan
  const preferred = op === 'connect' && q.connection.defaultDb ? dbName(q.connection.defaultDb) : ''
  let legacy = op !== 'connect' && q.connection.legacy === true
  let client = open(...config, legacy)
  const stop = () => {
    void client.close(true).catch(() => {})
  }
  const opts = { maxTimeMS: 10000, signal }
  signal?.addEventListener('abort', stop, { once: true })
  try {
    signal?.throwIfAborted()
    try {
      await client.connect()
    } catch (e) {
      if (op !== 'connect' || ![6, 7].includes(wireVersion(e))) throw e
      await client.close().catch(() => {})
      signal?.throwIfAborted()
      legacy = true
      client = open(...config, true)
      await client.connect()
    }
    signal?.throwIfAborted()
    if (op === 'connect') {
      let names = [],
        restricted = false
      try {
        const list = await client
          .db('admin')
          .admin()
          .listDatabases({ ...opts, nameOnly: true, authorizedDatabases: true })
        names = list.databases.map((x) => x.name).sort()
      } catch (e) {
        if (e.code !== 13 || !q.connection.user) throw e
        // A scoped account can authenticate but lack the cluster-level listDatabases privilege.
        signal?.throwIfAborted()
        await client.db(preferred || config[1].authSource).command({ ping: 1 }, opts)
        restricted = true
      }
      const authDb = config[1].authSource
      const hint =
        preferred ||
        (!names.length && authDb && !['admin', 'config', 'local'].includes(authDb.toLowerCase()) ? authDb : '')
      const suggested = hint && !names.includes(hint) ? hint : ''
      return { names, legacy, restricted, suggested, ms: Date.now() - start }
    }
    const db = client.db(database)
    if (op === 'collections') {
      try {
        const list = await db
          .listCollections({}, { ...opts, nameOnly: true, authorizedCollections: true })
          .toArray()
        return { names: list.map((x) => x.name).sort(), ms: Date.now() - start }
      } catch (e) {
        if (e.code !== 13) throw e
        return { names: [], restricted: true, ms: Date.now() - start }
      }
    }
    if (writes.has(op)) {
      signal?.throwIfAborted()
      return { target: plan.target, ...(await applyChange(op, db, plan, opts)), ms: Date.now() - start }
    }
    const col = db.collection(name)
    const exporting = op === 'find' && q.exportAll === true
    const limit = exporting ? 10000 : q.limit
    const page = { ...opts, batchSize: 10 }
    const cursor =
      op === 'indexes'
        ? col.listIndexes(page)
        : pipeline
          ? col.aggregate([...pipeline, { $skip: q.skip }, { $limit: q.limit + 1 }], {
              ...page,
              allowDiskUse: false,
            })
          : col.find(filter, { ...page, sort, projection, skip: exporting ? 0 : q.skip, limit: limit + 1 })
    const documents = []
    let total = 0,
      more = false
    for await (const row of cursor) {
      if (op !== 'indexes' && documents.length >= limit) {
        check(!exporting, '超过 10000 条，请缩小筛选范围后分次导出')
        more = true
        break
      }
      const doc = canonical(row)
      const size = Buffer.byteLength(JSON.stringify(doc))
      check(size <= 3000000, '单条文档超过 3 MB，请通过投影排除大字段')
      if (total + size > (exporting ? 12000000 : 5000000)) {
        check(!exporting, '超过 12 MB，请缩小筛选范围后分次导出')
        more = true
        break
      }
      documents.push(doc)
      total += size
    }
    return { documents, more, ms: Date.now() - start }
  } finally {
    signal?.removeEventListener('abort', stop)
    await client.close().catch(() => {})
  }
}
export function errorText(e, request) {
  if (e instanceof QueryError) return e.message
  // Classify driver errors locally. Never return the raw message or endpoint credentials.
  const chain = [e, e.cause, ...Array.from(e.reason?.servers?.values?.() || [], (x) => x.error)].filter(Boolean)
  const clues = chain.map((x) => [x.name, x.code, x.message, x.cause?.code].join(' ')).join(' ')
  if (chain.some((x) => x.code === 18) || /Authentication failed/i.test(clues))
    return '认证失败，请检查用户名、密码和认证库 authSource'
  const wire = wireVersion(e)
  if (wire !== null) return '服务器协议版本 ' + wire + ' 与当前驱动不兼容，最低支持 MongoDB 3.6（协议 6）'
  if (e.code === 13) return '账号权限不足，请核对库和集合的访问权限'
  if (e.code === 11000) return '唯一键重复，请核对 _id 或唯一索引'
  if (e.code === 48) return '集合已存在'
  if (e.code === 50) return '查询超时，请缩小筛选范围或检查索引'
  if (e.code === 121) return '文档未通过集合校验规则'
  if (e.name === 'MongoServerError')
    return '服务端拒绝操作，请检查字段、操作符与权限（代码 ' + Number(e.code) + '）'
  if (request?.operation === 'connect') {
    if (e.reason?.type === 'ReplicaSetNoPrimary' && !request.connection?.direct)
      return '无法发现副本集主节点。请核对公布的节点地址和副本集名称。仅访问一个指定节点时可勾选「直连单节点」。'
    if (/ECONNREFUSED/.test(clues)) return '端口拒绝连接，请检查 MongoDB 监听地址和端口'
    if (/ENOTFOUND|EAI_AGAIN/.test(clues)) return '无法解析主机名，请核对节点地址和副本集公布的主机名'
    if (/CERT_|SELF_SIGNED|certificate|UNABLE_TO_VERIFY/i.test(clues))
      return '证书验证失败，请核对证书信任链与主机名'
    if (/ETIMEDOUT|connect timed out/i.test(clues)) return '连接超时，请检查内网、端口和访问限制'
    return request.connection?.tls
      ? '连接未建立。请核对服务器是否支持 TLS，标准 mongodb:// 地址未指定 tls 时通常不启用。也请检查可达性与副本集。'
      : '连接未建立。请核对网络、端口、服务端 TLS 要求和副本集节点地址。'
  }
  return '无法完成请求，请检查网络、TLS 及副本集。写入超时请先刷新核实。'
}
export function mongoBridge(open) {
  let active = 0
  return async (req, res, next) => {
    if (req.url !== '/api/mongo') return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    function send(status, value) {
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
      h['x-taotao'] !== 'mongo' ||
      h['content-type'] !== 'application/json' ||
      req.socket.remoteAddress !== '127.0.0.1'
    )
      return send(403, { error: '仅允许本机同源访问' })
    if (active >= 4) return send(429, { error: '请求繁忙，请稍后重试' })
    const ctrl = new AbortController()
    res.once('close', () => ctrl.abort())
    active++
    let body
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        check(raw.length <= 200000, '请求超过 20 万字符，请缩小文档')
      }
      try {
        body = JSON.parse(raw)
      } catch {
        throw new QueryError('请求格式无效')
      }
      if (body?.operation === 'status') return send(200, { available: true })
      check(plain(body), '无效请求')
      send(200, await runMongo(body, ctrl.signal, open))
    } catch (e) {
      send(e instanceof QueryError ? 400 : 502, { error: errorText(e, body) })
    } finally {
      active--
    }
  }
}
