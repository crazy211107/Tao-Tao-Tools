import { knowledgeApi } from '../server/knowledge.mjs'
import { createLibrary } from '../server/wallpaper.mjs'
import { tdBridge } from '../server/tdengine.mjs'
import { mongoBridge } from '../server/mongo.mjs'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { join } from 'node:path'
import { bridge } from '../server/kafka.mjs'
import { studioBridge } from '../server/studio.mjs'

// Only allowlisted operations are available over the window's private stdin/stdout pipes.
// The optional wallpaper stream serves opaque media capabilities only. App APIs stay on the private pipe.
const actions = new Map([
  ['/api/kafka/profiles', 'profiles'],
  ['/api/kafka/snapshot', 'snapshot'],
  ['/api/kafka/messages', 'messages'],
  ['/api/studio', 'create'],
  ['/api/tdengine', 'tdengine'],
  ['/api/mongo', 'mongo'],
  ['/api/kafka/write', 'write'],
])
export function dispatcher(env, send) {
  let knowledge
  const kafka = bridge(env),
    studio = studioBridge(),
    td = tdBridge(env),
    mongo = mongoBridge(),
    wallpapers = createLibrary(),
    running = new Map()
  return async function dispatch(message) {
    const { id, path, body, cancel } = message || {}
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) return
    const previous = running.get(id)
    if (cancel) {
      if (previous) {
        previous.destroyed = true
        previous.emit('close')
        running.delete(id)
      }
      return
    }
    if (previous) return
    const fail = (status, error) => send({ id, status, body: JSON.stringify({ error }) })
    if (path === '/api/wallpapers' && body === '{}') {
      try {
        send({ id, status: 200, body: JSON.stringify(await wallpapers.list()) })
      } catch {
        fail(500, '无法读取 Steam 壁纸目录')
      }
      return
    }
    if (path === '/api/knowledge') {
      if (!env.TAOTAO_DESKTOP_DATA || typeof body !== 'string') return fail(400, '无效的本地知识库请求')
      try {
        knowledge ??= knowledgeApi(join(env.TAOTAO_DESKTOP_DATA, 'knowledge.json'))
        const req = Object.assign(Readable.from([Buffer.from(body)]), {
          method: body === '{}' ? 'GET' : 'POST',
          socket: { remoteAddress: '127.0.0.1' },
          headers: {
            host: '127.0.0.1',
            origin: 'http://127.0.0.1',
            'x-taotao-home': '1',
            'content-type': 'application/json',
          },
        })
        await knowledge(req, {
          writeHead(status) {
            this.status = status
          },
          end(body) {
            send({ id, status: this.status, body })
          },
        })
      } catch {
        fail(500, '无法访问桌面知识库')
      }
      return
    }
    const action = actions.get(path)
    if (
      !action ||
      typeof body !== 'string' ||
      body.length > (action === 'write' ? 400000 : action === 'mongo' ? 200000 : 26000)
    )
      return fail(400, '无效的桌面请求')
    // Adapt the trusted pipe to the same validation, concurrency limits and operation handlers as loopback.
    const req = Object.assign(Readable.from([body]), {
      url: path,
      method: 'POST',
      socket: { remoteAddress: '127.0.0.1' },
      headers: {
        host: '127.0.0.1:5195',
        origin: 'http://127.0.0.1:5195',
        'x-taotao': action,
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(body)),
      },
    })
    const res = Object.assign(new EventEmitter(), {
      destroyed: false,
      setHeader() {},
      end(value) {
        if (!this.destroyed) send({ id, status: this.statusCode, body: value })
      },
    })
    running.set(id, res)
    try {
      await (action === 'create' ? studio : action === 'tdengine' ? td : action === 'mongo' ? mongo : kafka)(
        req,
        res,
        () => fail(404, '未知操作'),
      )
    } catch {
      if (!res.destroyed) fail(500, '本机服务异常，请重试')
    } finally {
      if (running.get(id) === res) running.delete(id)
    }
  }
}
if (!process.versions.electron && process.argv[2] === '--desktop') {
  const env = { ...process.env }
  try {
    const config = parseEnv(readFileSync(join(process.env.LOCALAPPDATA, 'TaoTaoTools', 'kafka.env'), 'utf8'))
    for (const key of Object.keys(config))
      if (key.startsWith('TAOTAO_KAFKA_') || key === 'TAOTAO_TD_ADDRESS') env[key] = config[key]
  } catch (e) {
    if (e.code !== 'ENOENT') process.exit(2)
  }
  const run = dispatcher(env, (data) => process.stdout.write(JSON.stringify(data) + '\n'))
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity })
  input.on('line', (line) => {
    try {
      if (line.length <= 1000000) void run(JSON.parse(line))
    } catch {
      /* reject malformed input */
    }
  })
  input.on('close', () => process.exit(0))
}
