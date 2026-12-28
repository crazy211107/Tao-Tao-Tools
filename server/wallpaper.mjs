import { createServer } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createReadStream } from 'node:fs'
import { stat, realpath, readdir, readFile } from 'node:fs/promises'
import { resolve, join, basename, dirname, extname, isAbsolute, sep } from 'node:path'
import { homedir } from 'node:os'

const mediaTypes = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
}
const types = {
  ...mediaTypes,
  '.pkg': 'application/octet-stream',
  '.json': 'application/json',
  '.tex': 'application/octet-stream',
  '.mdl': 'application/octet-stream',
  '.vert': 'text/plain',
  '.frag': 'text/plain',
  '.h': 'text/plain',
  '.glsl': 'text/plain',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
}
const token = () => randomBytes(24).toString('hex')
const idFor = (folder) => createHash('sha256').update(folder).digest('hex').slice(0, 24)
const under = (root, path) => path.startsWith(root + sep)
async function child(root, file) {
  if (
    typeof file !== 'string' ||
    !file ||
    file.length > 512 ||
    /[:\x00-\x1f]/.test(file) ||
    file.split(/[\\/]/).some((x) => !x || x === '.' || x === '..')
  )
    return
  const path = resolve(root, file)
  if (!under(root, path)) return
  try {
    const abs = await realpath(path)
    if (under(root, abs) && (await stat(abs)).isFile()) return abs
  } catch {}
}
async function projects(parent, source, assets) {
  const out = []
  let root
  try {
    root = await realpath(parent)
  } catch {
    return out
  }
  for (const dir of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!dir.isDirectory() || out.length >= 2000) continue
    try {
      const folder = await realpath(join(root, dir.name))
      if (!under(root, folder)) continue
      const project = await child(folder, 'project.json')
      if (!project || (await stat(project)).size > 4 * 1024 * 1024) continue
      const meta = JSON.parse((await readFile(project, 'utf8')).replace(/^\uFEFF/, ''))
      const kind = String(meta.type || '').toLowerCase()
      if (!['scene', 'video', 'web'].includes(kind)) continue
      const file = String(meta.file || '').replaceAll('\\', '/')
      const pkg = kind === 'scene' && (await child(folder, 'scene.pkg'))
      const entry = pkg ? 'scene.pkg' : file
      if (!entry || !(await child(folder, entry))) continue
      if (!{ scene: /\.(pkg|json)$/i, video: /\.(mp4|webm|mov|m4v)$/i, web: /\.html?$/i }[kind].test(entry))
        continue
      let preview = ''
      for (const name of [meta.preview, 'preview.jpg', 'preview.png', 'preview.gif', 'preview.webp']) {
        if (
          typeof name === 'string' &&
          mediaTypes[extname(name).toLowerCase()]?.startsWith('image/') &&
          (await child(folder, name))
        ) {
          preview = name.replaceAll('\\', '/')
          break
        }
      }
      out.push({
        id: idFor(folder),
        folder,
        assets,
        entry,
        preview,
        kind,
        source,
        title: ((typeof meta.title === 'string' && meta.title.trim()) || dir.name).slice(0, 100),
      })
    } catch {
      /* An incomplete Workshop download must not hide other wallpapers. */
    }
  }
  return out
}
export function libraryPaths(vdf) {
  return [...vdf.matchAll(/"path"\s+"([^"]+)"/gi)].map((m) => m[1].replaceAll('\\\\', '\\'))
}
function local(s) {
  return typeof s === 'string' && isAbsolute(s) && !/^[/\\]{2}/.test(s) && !s.includes('\0')
}
async function roots() {
  const options = [process.env.TAOTAO_STEAM_ROOT]
  if (process.platform === 'win32') {
    try {
      const { stdout } = await promisify(execFile)(
        join(process.env.SystemRoot, 'System32', 'reg.exe'),
        ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'],
        { windowsHide: true, timeout: 3500 },
      )
      options.push(stdout.match(/SteamPath\s+REG_SZ\s+(.+)/i)?.[1].trim())
    } catch {}
    for (const drive of ['C', 'D', 'E', 'F'])
      for (const path of ['Program Files (x86)/Steam', 'Steam', 'SteamLibrary']) options.push(drive + ':/' + path)
  } else
    options.push(
      join(homedir(), '.steam/steam'),
      join(homedir(), '.local/share/Steam'),
      join(homedir(), '.var/app/com.valvesoftware.Steam/.local/share/Steam'),
    )
  return options.filter(local)
}
export async function discover(options) {
  const libs = new Set()
  for (const root of options ?? (await roots())) {
    if (!local(root)) continue
    const steam = basename(root).toLowerCase() === 'steamapps' ? dirname(root) : root
    libs.add(steam)
    try {
      const data = await readFile(join(steam, 'steamapps/libraryfolders.vdf'), 'utf8')
      for (const path of libraryPaths(data)) if (local(path)) libs.add(path)
    } catch {}
  }
  const unique = new Map()
  for (const lib of libs) {
    const we = join(lib, 'steamapps/common/wallpaper_engine/projects')
    for (const [p, s] of [
      [join(lib, 'steamapps/workshop/content/431960'), '工坊'],
      [join(we, 'myprojects'), '本地'],
      [join(we, 'defaultprojects'), '内置'],
    ]) {
      for (const item of await projects(p, s, join(we, '../assets'))) unique.set(item.id, item)
    }
  }
  return [...unique.values()]
}
export function byteRange(header, size) {
  if (!header) return { start: 0, end: size - 1 }
  const m = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!m || !(m[1] || m[2])) return null
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1
  return start >= 0 && start <= end && start < size ? { start, end } : null
}
const encode = (file) => file.split('/').map(encodeURIComponent).join('/')
let script
async function renderer() {
  // Bundled MIT WebWallGL 2.1.0 from the DSH renderer. The standalone page has no modulepreload links.
  return (script ??= (await readFile(new URL('../src/wallpaper/WebWallGL.js.txt', import.meta.url), 'utf8'))
    .replace(/^import"[^"]+";/, '')
    .replace('a.src=ab(s,e.src,n,i)', 'void 0'))
}
function scenePage(base) {
  return (
    '<!doctype html><meta charset="utf-8"><style>body,html{margin:0;width:100%;height:100%;overflow:hidden}</style><body><script type="module" src="' +
    base +
    'runtime.js"></script><script>let first=false;const ping=()=>{if(!first&&window.__wpStats?.frame().running){first=true;parent.postMessage("tao-ready","*")}};setInterval(ping,350);onmessage=e=>{if(e.source!==parent)return;if(e.data==="freeze")window.__wp?.pause();if(e.data==="play")window.__wp?.resume()}</script>'
  )
}
// Dedicated loopback media origin, created only after the user opens or restores a wallpaper.
// Unpredictable, per-project capabilities are memory-only. No router for arbitrary filesystem paths.
export function createLibrary(scan = discover) {
  const files = new Map(),
    keys = new Map()
  let server, origin, pending
  async function serve(req, res) {
    const refuse = (code = 404) => res.writeHead(code).end()
    if (!['GET', 'HEAD'].includes(req.method) || 'http://' + req.headers.host !== origin) return refuse(403)
    const match = /^\/([0-9a-f]{48})\/(.+)$/.exec(req.url.split('?')[0])
    const item = match && files.get(match[1])
    if (!item) return refuse()
    const base = origin + '/' + match[1] + '/'
    const rel = decodeURIComponent(match[2])
    const allow = base + 'files/'
    const csp =
      "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: " +
      base +
      "; style-src 'unsafe-inline' " +
      allow +
      '; img-src data: blob: ' +
      allow +
      '; connect-src blob: data: ' +
      allow +
      '; media-src blob: data: ' +
      allow +
      '; font-src data: ' +
      allow +
      "; worker-src blob:; frame-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"
    res.setHeader('Content-Security-Policy', csp)
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Permissions-Policy', 'microphone=(),camera=(),geolocation=(),display-capture=()')
    if (item.kind === 'scene' && rel === 'scene') {
      res.setHeader('Content-Type', 'text/html;charset=utf-8')
      return res.end(scenePage(base))
    }
    if (item.kind === 'scene' && rel === 'runtime.js') {
      res.setHeader('Content-Type', 'text/javascript')
      return res.end(await renderer())
    }
    if (!rel.startsWith('files/')) return refuse()
    const name = rel.slice(6),
      ext = extname(name).toLowerCase()
    if (!types[ext] || (item.kind === 'video' && ![item.preview, item.entry].includes(name))) return refuse()
    if (item.kind !== 'web' && /\.(m?js|html?|svg)$/i.test(name)) return refuse()
    let path = await child(item.folder, name)
    // Loose built-in scenes can refer to shared WE shader sources outside the project.
    if (
      !path &&
      item.kind === 'scene' &&
      item.assets &&
      /^shaders\/[a-z0-9_./-]+\.(frag|vert|h|glsl)$/i.test(name)
    ) {
      const root = await realpath(item.assets).catch(() => null)
      if (root) path = await child(root, name)
    }
    if (!path) return refuse()
    const { size } = await stat(path),
      range = byteRange(req.headers.range, size)
    if (!range) {
      res.setHeader('Content-Range', 'bytes */' + size)
      return refuse(416)
    }
    const { start, end } = range
    res.setHeader('Content-Type', types[ext])
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Content-Length', end - start + 1)
    if (req.headers.range) {
      res.statusCode = 206
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
    }
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(path, { start, end })
    res.on('close', () => stream.destroy())
    stream.on('error', () => res.destroy())
    stream.pipe(res)
  }
  async function inventory() {
    const rows = await scan()
    if (!server && rows.length) {
      const http = createServer((req, res) =>
        serve(req, res).catch(() => {
          if (!res.headersSent) res.writeHead(404)
          res.end()
        }),
      )
      await new Promise((ok, bad) => {
        http.once('error', bad)
        http.listen(0, '127.0.0.1', ok)
      })
      server = http
      server.unref()
      origin = 'http://127.0.0.1:' + http.address().port
    }
    files.clear()
    return rows.map((item) => {
      const { id, title, kind, source, entry, preview } = item
      if (!keys.has(id)) keys.set(id, token())
      const key = keys.get(id)
      files.set(key, item)
      const base = origin + '/' + key + '/'
      const query = new URLSearchParams({
        type: 'scene',
        src: 'files',
        mediaBase: base.slice(0, -1),
        form: entry.endsWith('.pkg') ? 'pkg' : 'loose',
        muted: 'true',
        sceneFps: '24',
        fit: 'cover',
        bake: '0',
        renderDpr: '1',
      })
      return {
        id,
        title,
        kind,
        source,
        preview: preview ? base + 'files/' + encode(preview) : '',
        url: kind === 'scene' ? base + 'scene?' + query : base + 'files/' + encode(entry),
      }
    })
  }
  return {
    list() {
      return (pending ??= inventory().finally(() => (pending = null)))
    },
    close() {
      server?.closeAllConnections()
      server?.close()
      server = null
      files.clear()
      keys.clear()
    },
  }
}
export function wallpaperPlugin(home = false) {
  const allowedHost = home ? '127.0.0.1:5208' : '127.0.0.1:5195'
  function mount(vite) {
    const library = createLibrary()
    vite.httpServer?.once('close', () => library.close())
    vite.middlewares.use(async (req, res, next) => {
      if (req.url !== '/api/wallpapers') return next()
      if (
        req.method !== 'POST' ||
        req.headers.host !== allowedHost ||
        req.headers.origin !== 'http://' + allowedHost ||
        req.headers['x-taotao'] !== 'wallpapers' ||
        req.socket.remoteAddress !== '127.0.0.1'
      ) {
        res.writeHead(403).end()
        return
      }
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', 'application/json')
      try {
        res.end(JSON.stringify(await library.list()))
      } catch {
        res.writeHead(500).end('[]')
      }
    })
  }
  return { name: 'taotao-wallpapers', configurePreviewServer: mount, ...(home ? { configureServer: mount } : {}) }
}
