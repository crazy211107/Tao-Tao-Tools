import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { validate, MAX_BYTES } from '../src/window/cards.js'

export function knowledgeApi(file = resolve('.taotao-data/knowledge.json')) {
  const base = JSON.parse(readFileSync(new URL('../src/window/knowledge.json', import.meta.url), 'utf8'))
  const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [])
  return async (req, res) => {
    const send = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    const host = req.headers.host
    if (
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
      !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      req.headers['x-taotao-home'] !== '1' ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)
    )
      return send(403, { error: '仅允许本机同源访问' })
    try {
      if (req.method === 'GET') return send(200, { cards: read() })
      if (
        req.method !== 'POST' ||
        req.headers.origin !== 'http://' + host ||
        req.headers['content-type'] !== 'application/json'
      )
        return send(403, { error: '仅接受本机页面导入' })
      const chunks = []
      let size = 0
      for await (const part of req) {
        size += part.length
        if (size > MAX_BYTES) return send(413, { error: '文件超过 1 MB' })
        chunks.push(part)
      }
      // Keep the read/merge/rename together within a single local server process.
      const prev = read()
      let result
      try {
        result = validate(JSON.parse(Buffer.concat(chunks).toString()), base.concat(prev))
      } catch (e) {
        return send(400, { error: e instanceof SyntaxError ? 'JSON 格式错误' : e.message })
      }
      if (prev.length + result.cards.length > 10000) return send(400, { error: '本机扩展库最多 10,000 条' })
      const cards = result.cards.concat(prev)
      if (result.cards.length) {
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file + '.tmp', JSON.stringify(cards), { mode: 0o600 })
        renameSync(file + '.tmp', file)
      }
      send(200, { cards, added: result.cards.length })
    } catch {
      send(500, { error: '本机知识库读写失败，请检查文件和目录权限' })
    }
  }
}
export function knowledgePlugin() {
  const mount = (server) => {
    server.middlewares.use('/api/knowledge', knowledgeApi())
  }
  return { name: 'taotao-home', configureServer: mount, configurePreviewServer: mount }
}
