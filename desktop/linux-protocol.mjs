import { byteRange } from '../server/wallpaper.mjs'
import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'
import { stat } from 'node:fs/promises'
import { dispatcher } from './backend.mjs'
import { randomUUID, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

export const home = 'taotao://desktop/index.html'
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
}
const policy =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: http://127.0.0.1:*; media-src 'self' blob: http://127.0.0.1:*; worker-src 'self' blob:; connect-src 'self' blob: data:; frame-src 'self' http://127.0.0.1:*; object-src 'none'; base-uri 'none'; form-action 'none'"
export function isHome(url) {
  return url.split('#')[0] === home
}
// Accept no caller-supplied plaintext. Only this app's random keys are wrapped by the OS.
export async function systemKey(storage, q, platform = process.platform) {
  const supported =
    !!storage &&
    (await storage.isAsyncEncryptionAvailable()) &&
    (platform !== 'linux' ||
      ['gnome_libsecret', 'gnome-libsecret', 'kwallet', 'kwallet5', 'kwallet6'].includes(
        storage.getSelectedStorageBackend(),
      ))
  if (q.operation === 'available') return { available: supported }
  if (!supported) throw Error('No keychain')
  const tag = 'TaoTaoTools.ConnectionKey.v2:'
  if (q.operation === 'create') {
    const key = randomBytes(32).toString('base64')
    const wrapped = (await storage.encryptStringAsync(tag + key)).toString('base64')
    return { key, wrapped }
  }
  if (q.operation === 'open' && typeof q.wrapped === 'string' && q.wrapped.length < 8192) {
    const { result } = await storage.decryptStringAsync(Buffer.from(q.wrapped, 'base64'))
    if (result.startsWith(tag) && /^[A-Za-z0-9+/]{43}=$/.test(result.slice(tag.length)))
      return { key: result.slice(tag.length) }
  }
  throw Error('Invalid wrapped key')
}
export function handler(webRoot, env, storage) {
  const waiting = new Map()
  const run = dispatcher(env, ({ id, status, body }) => {
    waiting.get(id)?.(
      new Response(body, { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }),
    )
  })
  return async (req) => {
    const url = new URL(req.url)
    if (url.protocol !== 'taotao:' || url.host !== 'desktop' || url.username || url.password)
      return new Response(null, { status: 403 })
    const path = url.pathname
    if (path.startsWith('/api/')) {
      const marker = path === '/api/studio' ? 'create' : path.split('/').pop()
      if (
        req.method !== 'POST' ||
        req.headers.get('content-type') !== 'application/json' ||
        req.headers.get('x-taotao') !== marker
      )
        return new Response(null, { status: 403 })
      const body = await req.text()
      if (path === '/api/locker') {
        try {
          if (body.length > 12000) throw Error()
          const data = await systemKey(storage, JSON.parse(body))
          return Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
        } catch {
          return Response.json({ error: '系统密钥不可用' }, { status: 400 })
        }
      }
      const id = randomUUID()
      return new Promise((resolve) => {
        function finish(response) {
          clearTimeout(timer)
          req.signal.removeEventListener('abort', cancel)
          waiting.delete(id)
          resolve(response)
        }
        function cancel() {
          void run({ id, cancel: true })
          finish(new Response(null, { status: 408 }))
        }
        const timer = setTimeout(cancel, 105000)
        if (req.signal.aborted) return cancel()
        req.signal.addEventListener('abort', cancel, { once: true })
        waiting.set(id, finish)
        void run({ id, path, body }).catch(() => finish(new Response(null, { status: 500 })))
      })
    }
    // Serve only deployable assets, never the app scripts, user settings or arbitrary local paths.
    if (req.method !== 'GET' || !/^\/(assets\/)?[\w.-]+$/.test(path) || !types[extname(path)])
      return new Response(null, { status: 404 })
    try {
      const file = join(webRoot, path.slice(1))
      if (extname(path) === '.mp4') {
        // Chromium requests byte ranges when seeking and looping the bundled video.
        const { size } = await stat(file)
        const range = req.headers.get('range')
        const slice = byteRange(range, size)
        if (!slice) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
        const { start, end } = slice
        return new Response(Readable.toWeb(createReadStream(file, { start, end, signal: req.signal })), {
          status: range ? 206 : 200,
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Length': String(end - start + 1),
            'Accept-Ranges': 'bytes',
            ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
          },
        })
      }
      const data = await readFile(file)
      return new Response(data, {
        headers: {
          'Content-Type': types[extname(path)],
          'Content-Security-Policy': policy,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  }
}
