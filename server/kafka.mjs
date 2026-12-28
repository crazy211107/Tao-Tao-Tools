import { executeWrite } from './kafkaWrite.mjs'
import socketFactory from 'kafkajs/src/network/socketFactory.js'
import { isIPv4 } from 'node:net'
import { createReader, scan } from './reader.mjs'
import { check, QueryError, validate } from '../src/kafkaQuery.js'
import { Kafka, logLevel } from 'kafkajs'
const origin = 'http://127.0.0.1:5195'
export function kafkaOptions(env) {
  const brokers = (env.TAOTAO_KAFKA_BROKERS || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
  if (!brokers.length) throw Error('请先在 .env.kafka.local 配置 TAOTAO_KAFKA_BROKERS，再启动 npm run kafka')
  const ssl = env.TAOTAO_KAFKA_TLS === 'true'
  const username = env.TAOTAO_KAFKA_USER,
    password = env.TAOTAO_KAFKA_PASSWORD
  const mechanism = env.TAOTAO_KAFKA_MECHANISM || 'scram-sha-256'
  if (
    (username || password) &&
    (!username || !password || !['plain', 'scram-sha-256', 'scram-sha-512'].includes(mechanism))
  )
    throw Error('请检查 SASL 用户、密码与认证机制')
  // Only the expressly approved private endpoint may ever receive a cleartext credential.
  // Pin the socket too: Kafka can redirect subsequent requests via advertised.listeners.
  let pinned
  if (username && mechanism === 'plain' && !ssl) {
    const [host, port] = brokers[0].split(':')
    const privateIp = isIPv4(host) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
    check(
      privateIp &&
        brokers.length === 1 &&
        /^[1-9]\d{0,4}$/.test(port) &&
        +port <= 65535 &&
        brokers[0] === host + ':' + port,
      '非 TLS 的 PLAIN 仅允许单个内网 IPv4:端口',
    )
    check(env.TAOTAO_KAFKA_PLAIN_TARGET === brokers[0], 'PLAIN 认证请启用 TLS，或明确确认该内网地址的明文风险')
    const open = socketFactory()
    pinned = (options) => {
      check(
        options.host === host && String(options.port) === port,
        '集群发布了未获准的地址，已阻止明文凭据转发。请使用 TLS 或核对 advertised.listeners',
      )
      return open(options)
    }
  }
  return {
    clientId: 'taotao-readonly',
    ...(pinned ? { socketFactory: pinned } : {}),
    brokers,
    ssl,
    sasl: username ? { username, password, mechanism } : undefined,
    logLevel: logLevel.NOTHING,
    connectionTimeout: 6000,
    requestTimeout: 8000,
    retry: { retries: 1 },
  }
}
// 不信任请求传入的服务器地址。选择项限定在当前账号可见的主题和消费者组内。
export async function snapshot(admin, { topic, group }) {
  const cluster = await admin.describeCluster()
  const topics = (await admin.listTopics()).sort()
  let groups = [],
    warning = ''
  try {
    groups = (await admin.listGroups()).groups.map((g) => g.groupId).sort()
  } catch {
    warning = '消费者组列表不可用，请核对读取权限。'
  }
  const selected = topics.includes(topic) ? topic : topics.find((x) => !x.startsWith('__')) || topics[0]
  const chosen = groups.includes(group) ? group : ''
  const result = { cluster, topics, groups, topic: selected || '', group: chosen, warning, rows: [] }
  if (!selected) return result
  const {
    topics: [details],
  } = await admin.fetchTopicMetadata({ topics: [selected] })
  const offsets = await admin.fetchTopicOffsets(selected)
  const committed = new Map()
  if (chosen) {
    // resolveOffsets=true 可能写回位点，必须显式禁用。
    try {
      const values = await admin.fetchOffsets({ groupId: chosen, topics: [selected], resolveOffsets: false })
      for (const p of values.find((v) => v.topic === selected)?.partitions || [])
        committed.set(p.partition, p.offset)
    } catch {
      result.warning = '无法读取该组提交位点，已保留分区数据。请检查消费者组权限。'
      result.offsetsUnavailable = true
    }
    if (admin.describeGroups) {
      try {
        const {
          groups: [detail],
        } = await admin.describeGroups([chosen])
        if (detail && !detail.errorCode)
          result.groupInfo = {
            state: detail.state,
            members: detail.members?.length ?? 0,
            protocol: detail.protocol || '',
          }
      } catch {
        result.warning ||= '无法读取组成员信息，已保留位点。'
      }
    }
  }
  const meta = new Map(details.partitions.map((p) => [p.partitionId, p]))
  result.rows = offsets.map(({ partition, low, high }) => {
    const p = meta.get(partition)
    return {
      partition,
      low,
      high,
      leader: p?.leader,
      replicas: p?.replicas || [],
      isr: p?.isr || [],
      offset: committed.get(partition) ?? '-1',
    }
  })
  return result
}

export function profiles(env) {
  const items = new Map()
  function add(id, prefix) {
    if (!env[prefix + 'BROKERS']?.trim()) return
    const values = {}
    for (const k of ['BROKERS', 'TLS', 'USER', 'PASSWORD', 'MECHANISM', 'PLAIN_TARGET', 'ALLOW_WRITES'])
      values['TAOTAO_KAFKA_' + k] = env[prefix + k]
    items.set(id, { id, name: env[prefix + 'NAME'] || (id === 'default' ? '默认集群' : id), values })
  }
  add('default', 'TAOTAO_KAFKA_')
  for (const key of Object.keys(env)) {
    const id = /^TAOTAO_KAFKA_([A-Z][A-Z0-9_]{0,39})_BROKERS$/.exec(key)?.[1]
    if (id) add(id, 'TAOTAO_KAFKA_' + id + '_')
  }
  return items
}
// 自定义地址不能借用任何环境预设的凭证。
export function getOptions(env, profile, connection) {
  if (connection !== undefined) {
    check(!profile && connection && typeof connection === 'object', '请选择一种连接方式')
    const { brokers, tls, mechanism, user, password } = connection
    check(typeof brokers === 'string' && brokers.length < 2048 && typeof tls === 'boolean', '请检查 Broker 配置')
    const addresses = brokers.split(',').map((x) => x.trim())
    check(
      addresses.length <= 20 &&
        addresses.every((x) => /^[A-Za-z0-9_.-]+:[1-9]\d{0,4}$/.test(x) && +x.split(':')[1] <= 65535),
      '请输入 host:port，多个地址用逗号分隔',
    )
    check(['none', 'plain', 'scram-sha-256', 'scram-sha-512'].includes(mechanism), '不支持的认证机制')
    const auth = mechanism !== 'none'
    check(
      !auth || (typeof user === 'string' && user.trim() && typeof password === 'string' && password),
      '请填写用户名与密码',
    )

    return kafkaOptions({
      TAOTAO_KAFKA_BROKERS: addresses.join(','),
      TAOTAO_KAFKA_PLAIN_TARGET: connection.plainTarget,
      TAOTAO_KAFKA_TLS: String(tls),
      TAOTAO_KAFKA_MECHANISM: mechanism,
      TAOTAO_KAFKA_USER: auth ? user : undefined,
      TAOTAO_KAFKA_PASSWORD: auth ? password : undefined,
    })
  }
  const item = profiles(env).get(profile || 'default')
  check(item, '未配置此集群，请检查 .env.kafka.local 并重启服务')
  try {
    return kafkaOptions(item.values)
  } catch (e) {
    throw new QueryError(e.message)
  }
}
// Never return raw driver errors (they may contain broker names or credentials).
export function friendlyFailure(e, stage = '建立连接') {
  const chain = []
  for (let c = e; c && chain.length < 6; c = c.cause || c.originalError) {
    if (c instanceof QueryError) return c.message
    chain.push([c.name, c.code, c.type, c.message].join(' '))
  }
  const why = chain.join(' ')
  if (/未获准的地址/.test(why)) return '已阻止连接到未确认的 Broker，请核对 advertised.listeners 或使用 TLS。'
  if (/SSL|CERT_|certificate|wrong version number/i.test(why))
    return 'TLS 握手失败，请核对监听端口、证书和 TLS 设置。'
  if (/UNSUPPORTED_SASL_MECHANISM|mechanism is not supported/i.test(why)) return 'Broker 不支持所选 SASL 机制。'
  if (/SASL_AUTHENTICATION_FAILED|invalid username or password|invalid credentials/i.test(why))
    return 'SASL 认证失败，请检查用户名和密码。'
  if (/AUTHORIZATION|not authorized/i.test(why)) return '当前账户没有读取该主题或消费者组的权限。'
  if (/ECONNREFUSED/i.test(why)) return stage + '时端口拒绝连接，请检查 Broker 监听端口。'
  if (/ENOTFOUND|EAI_AGAIN/i.test(why)) return stage + '时无法解析 Broker 主机名，请核对地址及 DNS。'
  if (/EHOSTUNREACH|ENETUNREACH/i.test(why)) return stage + '时网络不可达，请检查内网连接和路由。'
  if (stage === 'TLS 握手' && /timeout|timed? out|ETIMEDOUT|disconnected|closed|ECONNRESET|EPIPE/i.test(why))
    return 'TCP 已接通，TLS 握手未完成。请核对该端口是否启用了 TLS。'
  if (/timeout|timed? out|ETIMEDOUT/i.test(why)) return stage + '超时，请检查网络或 Broker 负载后重试。'
  if (/disconnected|closed connection|connection closed|ECONNRESET|EPIPE/i.test(why))
    return stage + '时连接中断，请核对监听协议、TLS 和 SASL 设置后重试。'
  if (/authentication/i.test(why)) return '认证失败，请检查用户名、密码和 SASL 机制。'
  if (/compression|codec/i.test(why)) return '消息压缩格式不可用，请检查压缩编解码支持。'
  return '无法读取 Kafka，请检查监听协议、主题状态与访问权限。'
}
export function bridge(env) {
  let inflight = 0
  return async (req, res, next) => {
    const action = {
      '/api/kafka/snapshot': 'snapshot',
      '/api/kafka/messages': 'messages',
      '/api/kafka/write': 'write',
      '/api/kafka/profiles': 'profiles',
    }[req.url]
    if (!action) return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    function reply(status, data) {
      res.statusCode = status
      res.end(JSON.stringify(data))
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== origin ||
      'http://' + req.headers.host !== origin ||
      req.headers['x-taotao'] !== action ||
      req.headers['content-type'] !== 'application/json' ||
      req.socket.remoteAddress !== '127.0.0.1'
    )
      return reply(403, { error: '仅允许本机同源访问' })
    if (action === 'profiles') {
      // Local form defaults only. Never expose preset secrets or grant permission to send credentials.
      const address = env.TAOTAO_KAFKA_QUICK_ADDRESS?.trim()
      const quick = address && {
        brokers: address,
        mechanism: env.TAOTAO_KAFKA_QUICK_AUTH || 'none',
        tls: env.TAOTAO_KAFKA_QUICK_TLS !== 'false',
      }
      return reply(200, { profiles: [...profiles(env).values()].map(({ id, name }) => ({ id, name })), quick })
    }
    if (inflight >= 3) return reply(429, { error: '正在处理多个查询，请稍后再试' })
    if (!req.headers['content-length'] && !req.headers['transfer-encoding'] && !profiles(env).size)
      return reply(503, { error: '未配置集群' })
    let client
    let stage = '建立连接'
    inflight++
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > (action === 'write' ? 400000 : 16384)) return reply(400, { error: '请求太长' })
      }
      let body
      try {
        body = JSON.parse(raw)
      } catch {
        return reply(400, { error: '无效请求' })
      }
      check(body && typeof body === 'object' && !Array.isArray(body), '无效请求')
      const { connection, profile, ...query } = body
      const allowed =
        action === 'write'
          ? ['plan']
          : action === 'snapshot'
            ? ['topic', 'group']
            : ['topic', 'partition', 'mode', 'start', 'end', 'limit', 'cursor']
      check(
        Object.keys(query).every((k) => allowed.includes(k)),
        '未知参数',
      )
      if (action === 'write') {
        check(
          connection || profiles(env).get(profile || 'default')?.values.TAOTAO_KAFKA_ALLOW_WRITES === 'true',
          '本机预设仅允许读取，请改用手动连接或在预设中明确启用写入',
        )
        check(query.plan && typeof query.plan === 'object', '缺少操作信息')
      } else if (action === 'messages') validate(query)
      else
        check(
          Object.values(query).every((x) => typeof x === 'string'),
          '无效的主题或消费者组',
        )
      const options = getOptions(env, profile, connection)
      // Keep the address restriction in the original factory, including broker redirects.
      const open = options.socketFactory ?? socketFactory()
      options.socketFactory = (args) => {
        const socket = open(args)
        if (args.ssl && stage === '建立连接') {
          socket.once('connect', () => {
            if (stage === '建立连接') stage = 'TLS 握手'
          })
          socket.once('secureConnect', () => {
            if (stage === 'TLS 握手') stage = options.sasl ? 'Kafka 握手与认证' : 'Kafka 握手'
          })
          return socket
        }
        socket.once('connect', () => {
          if (stage === '建立连接') stage = options.sasl ? 'Kafka 握手与认证' : 'Kafka 握手'
        })
        return socket
      }
      const kafka = action === 'messages' ? null : new Kafka(options)
      client = kafka ? kafka.admin() : createReader(options)
      await client.connect()
      stage = action === 'messages' ? '读取分区消息' : '读取集群快照'
      if (res.destroyed) return
      if (action === 'write') {
        stage = '写入 Kafka'
        return reply(200, await executeWrite(kafka, client, query.plan, () => res.destroyed))
      }
      reply(200, action === 'messages' ? await scan(client, query) : await snapshot(client, query))
    } catch (e) {
      if (e instanceof QueryError) reply(400, { error: e.message })
      else if (stage === '写入 Kafka')
        reply(502, {
          error: /AUTHORIZATION|authorized/i.test(e.type + ' ' + e.message)
            ? '当前账号没有写入权限'
            : '写入结果未确认，请先核对主题或消息，避免重复提交。',
        })
      else reply(502, { error: friendlyFailure(e, stage) })
    } finally {
      await client?.disconnect().catch(() => {})
      inflight--
    }
  }
}
export function localPlugin(loadEnv) {
  return {
    name: 'taotao-kafka-local',
    configurePreviewServer(server) {
      server.middlewares.use(bridge(loadEnv('kafka', process.cwd(), 'TAOTAO_KAFKA_')))
    },
  }
}
