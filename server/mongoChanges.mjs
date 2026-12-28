import { createHash, randomUUID } from 'node:crypto'
import { check, QueryError } from '../src/kafkaQuery.js'

export const writes = new Set([
  'createDatabase',
  'dropDatabase',
  'create',
  'dropCollection',
  'insert',
  'patch',
  'delete',
  'patchMany',
  'deleteMany',
  'import',
  'createIndex',
  'dropIndex',
])
const object = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype
const validId = (v) =>
  ['string', 'boolean', 'number'].includes(typeof v) ||
  (!object(v) &&
    ['ObjectId', 'Int32', 'Long', 'Double', 'Decimal128', 'Timestamp', 'Binary'].includes(v?._bsontype)) ||
  v instanceof Date
function checkDocument(doc, patch = false) {
  check(
    object(doc) &&
      Object.keys(doc).length > 0 &&
      Object.keys(doc).every((k) => k && !k.startsWith('$') && !k.includes('.')),
    '文档须为非空对象，顶层字段不能含点或以 $ 开头',
  )
  if (patch) check(!Object.hasOwn(doc, '_id'), '不可修改 _id')
  return doc
}
const tickets = new Map()
// Preview is local validation only. Keep a short-lived digest, never a connection string or document.
function gate(q, plan) {
  const { phase, ticket, confirm, ack, ...body } = q
  const digest = createHash('sha256').update(JSON.stringify(body)).digest('hex')
  const now = Date.now()
  for (const [k, t] of tickets) if (t.until <= now) tickets.delete(k)
  if (phase === 'preview') {
    check(tickets.size < 512, '待确认的操作过多，请稍后重试')
    const token = randomUUID()
    tickets.set(token, { digest, until: now + 120000 })
    return { preview: true, ticket: token, target: plan.target, count: plan.count, operation: q.operation }
  }
  const entry = tickets.get(ticket)
  tickets.delete(ticket)
  check(phase === 'commit' && entry?.digest === digest, '预览已失效或内容有变化，请重新预览')
  check(confirm === plan.target && ack === true, '请核对影响范围并输入完整目标名称')
}

export function prepareChange(q, database, parse) {
  const op = q.operation
  const name = op === 'dropDatabase' ? '' : q.collection
  check(q.write === true, '请先开启允许写入')
  check(!['admin', 'config', 'local'].includes(database.toLowerCase()), '系统数据库禁止变更')
  if (op !== 'dropDatabase') {
    check(
      typeof name === 'string' &&
        name.trim() === name &&
        name.length > 0 &&
        name.length <= 200 &&
        !/[\0-\x1f$]/.test(name) &&
        !/^system\./i.test(name),
      '集合名称无效或属于系统集合',
    )
  }
  const p = { database, name, target: name ? database + '.' + name : database, count: 1 }
  if (op === 'dropDatabase' || op === 'dropCollection') p.count = null
  if (['patch', 'patchMany', 'insert'].includes(op))
    p.data = checkDocument(parse(q.document, '文档'), op !== 'insert')
  if (['patch', 'delete'].includes(op)) {
    const obj = parse(q.id, '文档标识')
    check(Object.keys(obj).length === 1 && validId(obj._id), '请使用单一标量 _id')
    p.filter = { _id: { $eq: obj._id } }
  }
  if (['patchMany', 'deleteMany'].includes(op)) {
    const ids = parse(q.ids, '所选文档', true)
    check(ids.length > 0 && ids.length <= 100 && ids.every(validId), '只允许操作本页勾选的 1–100 个标量 _id')
    check(new Set(JSON.parse(q.ids).map((x) => JSON.stringify(x))).size === ids.length, '勾选项包含重复 _id')
    p.count = ids.length
    p.filter = { _id: { $in: ids } }
  }
  if (op === 'import') {
    p.data = parse(q.document, '导入数据', true)
    check(p.data.length > 0 && p.data.length <= 500, '每个导入分片限 1–500 条')
    for (const doc of p.data) checkDocument(doc)
    p.count = p.data.length
  }
  if (op === 'createIndex' || op === 'dropIndex') {
    const idx = q.index
    check(
      typeof idx === 'string' &&
        idx.trim() === idx &&
        idx.length &&
        idx.length <= 127 &&
        !/[\0-\x1f*$]/.test(idx) &&
        idx !== '_id_',
      '索引名无效，禁止操作默认索引或通配符',
    )
    p.index = idx
    p.target += '#' + idx
    if (op === 'createIndex') {
      p.keys = parse(q.keys, '索引定义', false, false)
      const fields = Object.keys(p.keys)
      check(
        fields.length &&
          fields.length <= 32 &&
          fields.every((k) => k.split('.').every((s) => s && !s.startsWith('$')) && [1, -1].includes(p.keys[k])),
        '请提供 1–32 个索引字段，方向为 1 或 -1',
      )
      check(fields.length !== 1 || fields[0] !== '_id', '_id 已有默认索引')
      p.options = { name: idx, unique: q.unique === true, sparse: q.sparse === true }
    }
  }
  p.preview = gate(q, p)
  return p
}

export async function applyChange(op, db, p, opts) {
  const { name, filter, data } = p
  if (op === 'dropDatabase') {
    check(await db.dropDatabase(opts), '未确认数据库删除结果')
    return {}
  }
  if (op === 'createDatabase' || op === 'create') {
    if (op === 'createDatabase') {
      const list = await db.admin().listDatabases({ ...opts, nameOnly: true, authorizedDatabases: true })
      check(
        !list.databases.some((d) => d.name.toLowerCase() === p.database.toLowerCase()),
        '同名数据库已存在，请改用新建集合',
      )
    }
    await db.createCollection(name, opts)
    return {}
  }
  const col = db.collection(name)
  // Avoid matching additional string IDs under case-insensitive collection collations.
  const exact = { ...opts, collation: { locale: 'simple' } }
  switch (op) {
    case 'dropCollection':
      check(await col.drop(opts), '集合不存在或已移除')
      break
    case 'createIndex':
      await col.createIndex(p.keys, { ...opts, ...p.options })
      break
    case 'dropIndex':
      await col.dropIndex(p.index, opts)
      break
    case 'insert':
      await col.insertOne(data, opts)
      break
    case 'patch':
      check((await col.updateOne(filter, { $set: data }, exact)).matchedCount === 1, '文档不存在，请刷新')
      break
    case 'delete':
      check((await col.deleteOne(filter, exact)).deletedCount === 1, '文档不存在，请刷新')
      break
    case 'patchMany': {
      const r = await col.updateMany(filter, { $set: data }, exact)
      return { matched: r.matchedCount, affected: r.modifiedCount }
    }
    case 'deleteMany':
      return { affected: (await col.deleteMany(filter, exact)).deletedCount }
    case 'import':
      try {
        return { affected: (await col.insertMany(data, { ...opts, ordered: true })).insertedCount }
      } catch (e) {
        if (e.name === 'MongoBulkWriteError') {
          const n = e.result?.insertedCount
          throw new QueryError(
            '当前分片' +
              (Number.isInteger(n) ? '已插入 ' + n + ' 条' : '可能部分写入') +
              '，' +
              (e.code === 11000 ? '唯一键冲突。' : '写入失败。') +
              '请刷新核对后再导入剩余记录。',
          )
        }
        throw e
      }
    default:
      throw new QueryError('不支持的操作')
  }
  return {}
}
