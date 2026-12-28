import { generate } from './model.mjs'
export function studioBridge(infer = generate) {
  let busy = false
  return async (req, res, next) => {
    if (req.url !== '/api/studio') return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    const reply = (status, value) => {
      if (!res.destroyed) {
        res.statusCode = status
        res.end(JSON.stringify(value))
      }
    }
    const h = req.headers
    if (
      req.method !== 'POST' ||
      h.host !== '127.0.0.1:5195' ||
      h.origin !== 'http://127.0.0.1:5195' ||
      h['x-taotao'] !== 'create' ||
      h['content-type'] !== 'application/json' ||
      req.socket.remoteAddress !== '127.0.0.1'
    )
      return reply(403, { error: '仅允许本机同源访问' })
    if (busy) return reply(429, { error: '已有任务在生成，请稍后重试' })
    const ctrl = new AbortController()
    res.once('close', () => ctrl.abort())
    busy = true
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        raw += part
        if (raw.length > 26000) return reply(413, { error: '请求超长' })
      }
      const data = JSON.parse(raw)
      if (
        typeof data?.prompt !== 'string' ||
        !data.prompt.trim() ||
        data.prompt.length > 12000 ||
        Object.keys(data).length !== 1
      )
        return reply(400, { error: '请检查提示内容及长度' })
      if (ctrl.signal.aborted) return
      reply(200, await infer(data.prompt, ctrl.signal))
    } catch (e) {
      reply(e instanceof SyntaxError ? 400 : 502, {
        error: /^请先登录|^当前模型|^未获得有效/.test(e.message)
          ? e.message
          : '请检查请求格式和本机 Codex CLI 是否可用',
      })
    } finally {
      busy = false
    }
  }
}
export function studioPlugin() {
  return {
    name: 'taotao-studio',
    configurePreviewServer(server) {
      server.middlewares.use(studioBridge())
    },
  }
}
