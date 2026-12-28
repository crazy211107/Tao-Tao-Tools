import { catalog, findTool } from '../catalog.js'
import { defaults, clean } from '../prefs.js'
import { isImage, generator } from '../kind.js'
import { editions, pigment, hash } from './print.js'

export const crafts = {
  idea: '创意文本',
  photo: '导入图片',
  colors: '主题配色',
  brief: '设计数据',
  tokens: 'CSS 变量',
  poster: '艺术海报',
  join: '合并文本',
  page: '单页作品',
}
export const label = (k) => crafts[k] || findTool(k)?.name
export const kinds = [...Object.keys(crafts), ...catalog.map((t) => t.id)]
export const output = (k) =>
  ['photo', 'poster', 'compress', 'resize', 'qr'].includes(k)
    ? 'image'
    : k === 'colors' || k === 'color'
      ? 'palette'
      : 'text'
export const ports = (k) => {
  if (['idea', 'photo'].includes(k) || generator(k)) return []
  if (['brief', 'poster'].includes(k))
    return [
      ['in', '标题', 'text'],
      ['palette', '配色', 'palette'],
    ]
  if (k === 'page')
    return [
      ['in', '文案', 'text'],
      ['image', '插图', 'image'],
    ]
  if (k === 'join' || k === 'diff')
    return [
      ['in', '文本 A', 'text'],
      ['other', '文本 B', 'text'],
    ]
  if (k === 'tokens') return [['in', '配色', 'palette']]
  if (isImage(k)) return [['in', '图片', 'image']]
  return [['in', '输入', 'text']]
}
export const supports = (type, port) => type === port || (type === 'palette' && port === 'text')
export const templates = [
  ['print', '海报印刷室', '主题 → 配色 → 海报', 0],
  ['site', '独立音乐主页', '文案 + 封面 → HTML', 1],
  ['brand', '品牌配色系统', '配色 → CSS 变量', 2],
  ['image', '山野壁纸集', '插画 → 缩放 → 压缩', 3],
  ['data', '设计数据建模', '数据 → TypeScript', 4],
  ['table', '表格转接口', 'CSV → JSON → 类型', 4],
]
export function unit(kind, x, y, id = crypto.randomUUID()) {
  const text = kind === 'idea' ? '潮汐之间' : findTool(kind)?.sample || ''
  return { id, kind, x, y, text, opts: { m: 0 } }
}
export function link(source, target, port = 'in') {
  return { source, target, port }
}
export function themeFor(s) {
  if (/夜|乐|音|曲|乐队/.test(s)) return 1
  if (/花|春|夏|植/.test(s)) return 2
  if (/山|林|野/.test(s)) return 3
  if (/星|数|轨/.test(s)) return 4
  return 0
}
export function createProject(key = 'print', idea = '', style) {
  const template = templates.find((t) => t[0] === key) || templates[0]
  const m = style ?? template[3]
  const title = idea.trim() || editions[m][0]
  const doc = {
    version: 1,
    id: crypto.randomUUID(),
    title: key === 'blank' ? '未命名画布' : title.slice(0, 50),
    nodes: [],
    edges: [],
  }
  function add(k, x, y, text, opts = {}) {
    const n = unit(k, x, y)
    if (text !== undefined) n.text = text
    n.opts = { ...n.opts, ...opts }
    doc.nodes.push(n)
    return n.id
  }
  const connect = (...args) => doc.edges.push(link(...args))
  if (key === 'blank') return doc
  if (key === 'kit') {
    const a = add('idea', 0, 92, title),
      b = add('colors', 345, 425, '', { m }),
      pic = add('poster', 695, -188, '', { m }),
      meta = add('brief', 695, 258, '', { m })
    connect(a, b)
    connect(a, pic)
    connect(b, pic, 'palette')
    connect(a, meta)
    connect(b, meta, 'palette')
    connect(meta, add('json', 1050, 302, undefined, { m: 7 }))
    const tokens = add('tokens', 695, 578)
    connect(b, tokens)
    const final = add('page', 1050, -138)
    connect(pic, final, 'image')
    doc.final = final
    return doc
  }
  if (key === 'table') {
    doc.title = '城市索引'
    const a = add('idea', 0, 40, 'city,station,visits\n上海,衡山路,157\n杭州,龙井,207'),
      b = add('csv', 350, 40),
      c = add('json', 700, 40, undefined, { m: 7 })
    connect(a, b)
    connect(b, c)
    return doc
  }
  const a = add('idea', 0, key === 'site' ? -170 : 0, title),
    b = add('colors', 350, 245, '', { m })
  connect(a, b)
  const c = add(key === 'data' ? 'brief' : 'poster', 706, 0, '', { m, wide: key === 'image' })
  connect(a, c)
  connect(b, c, 'palette')
  if (key === 'site') {
    const d = add('page', 1070, -150)
    connect(c, d, 'image')
  } else if (key === 'data') {
    connect(c, add('json', 1060, 0, undefined, { m: 7 }))
  } else if (key === 'image') {
    const d = add('resize', 1060, 0, undefined, { width: 960, m: 1 })
    connect(c, d)
    connect(d, add('compress', 1410, 0))
  } else if (key === 'brand') {
    const d = add('tokens', 706, 500)
    connect(b, d)
    connect(d, add('css', 1060, 500))
  }
  return doc
}
function requireValue(ok, message) {
  if (!ok) throw Error(message)
}
function own(obj, k) {
  return Object.prototype.hasOwnProperty.call(obj, k)
}
// 拓扑排序同时用于连接校验和指定节点的最小依赖子图。
export function plan(doc, end) {
  const nodes = new Map(doc.nodes.map((n) => [n.id, n])),
    visiting = new Set(),
    ordered = new Set()
  function visit(id) {
    if (ordered.has(id)) return
    requireValue(nodes.has(id), '节点不存在')
    requireValue(!visiting.has(id), '连接会形成循环，请选择其他节点')
    visiting.add(id)
    for (const e of doc.edges) if (e.target === id) visit(e.source)
    visiting.delete(id)
    ordered.add(id)
  }
  if (end) visit(end)
  else doc.nodes.forEach((n) => visit(n.id))
  return Array.from(ordered).map((id) => nodes.get(id))
}
export function wire(doc, e) {
  const a = doc.nodes.find((n) => n.id === e.source),
    b = doc.nodes.find((n) => n.id === e.target)
  const port = b && ports(b.kind).find((p) => p[0] === e.port)
  requireValue(a && port, '找不到连接端口')
  requireValue(supports(output(a.kind), port[2]), '端口类型不匹配，请检查文字、配色或图片')
  const edges = doc.edges.filter((x) => x.target !== e.target || x.port !== e.port)
  const next = { ...doc, edges: [...edges, e] }
  plan(next)
  return next
}
export function affected(doc, from) {
  const set = new Set([from])
  for (const n of plan(doc)) if (doc.edges.some((e) => set.has(e.source) && e.target === n.id)) set.add(n.id)
  return set
}
const validId = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s) && !(s in Object.prototype)
const validColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)
export function sanitize(raw) {
  requireValue(
    raw?.version === 1 &&
      Array.isArray(raw.nodes) &&
      raw.nodes.length <= 60 &&
      Array.isArray(raw.edges) &&
      raw.edges.length <= 120,
    '仅支持 1 版工作流，最多 60 个节点',
  )
  const seen = new Set()
  const nodes = raw.nodes.map(({ id, kind, x, y, text, opts }) => {
    requireValue(validId(id) && !seen.has(id) && kinds.includes(kind), '未知节点或重复的节点编号')
    seen.add(id)
    requireValue(
      [x, y].every((n) => Number.isFinite(n) && Math.abs(n) < 1e7) &&
        typeof text === 'string' &&
        text.length <= (kind === 'photo' ? 4200000 : 200000),
      '节点内容或位置超出限制',
    )
    if (kind === 'photo' && text)
      requireValue(/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(text), '不支持该图片')
    const tool = findTool(kind)
    const o = tool
      ? clean(tool, opts)
      : { m: editions[opts?.m] && Number.isInteger(opts.m) ? opts.m : 0, wide: opts?.wide === true }
    if (
      kind === 'colors' &&
      Array.isArray(opts?.palette) &&
      opts.palette.length === 5 &&
      opts.palette.every(validColor)
    )
      o.palette = opts.palette
    if (kind === 'regex' && typeof opts?.pattern === 'string') o.pattern = opts.pattern.slice(0, 1024)
    if (kind === 'date' && typeof opts?.other === 'string') o.other = opts.other.slice(0, 32)
    return { id, kind, x, y, text, opts: o }
  })
  let doc = {
    version: 1,
    title: String(raw.title || '未命名画布').slice(0, 64),
    nodes,
    id: crypto.randomUUID(),
    edges: [],
  }
  const v = raw.viewport
  if (v && [v.x, v.y, v.zoom].every(Number.isFinite) && v.zoom >= 0.1 && v.zoom <= 2.5)
    doc.viewport = { x: v.x, y: v.y, zoom: v.zoom }
  for (const e of raw.edges) {
    const next = wire(doc, link(e.source, e.target, e.port))
    requireValue(next.edges.length > doc.edges.length, '一个端口只能有一条输入')
    doc = next
  }
  if (seen.has(raw.final)) doc.final = raw.final
  return doc
}
export const fileResult = (text, ext = 'txt') => ({ text, ext })
const escape = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export function localStep(n, inputs) {
  const { kind: k, opts: o } = n,
    s = inputs.in?.text ?? n.text,
    m = o.m || 0
  if (k === 'idea') {
    requireValue(s.trim(), '请输入想法或文字')
    return fileResult(s)
  }
  if (k === 'colors') {
    const palette = o.palette || pigment(s, m)
    return { ...fileResult(JSON.stringify(palette, null, 2), 'json'), palette }
  }
  if (k === 'join') return fileResult([s, inputs.other?.text].filter(Boolean).join(n.text || '\n\n'))
  if (k === 'tokens') {
    const p = inputs.in?.palette
    requireValue(p, '请连接配色节点')
    return fileResult(
      ':root {\n' + p.map((v, i) => '  --color-' + (i + 1) + ': ' + v + ';').join('\n') + '\n}',
      'css',
    )
  }
  if (k === 'brief') {
    const data = {
      title: s,
      collection: editions[m][1],
      id: hash(s),
      colors: inputs.palette?.palette || pigment(s, m),
    }
    return fileResult(JSON.stringify(data, null, 2), 'json')
  }
  if (k === 'page') {
    requireValue(/^data:image\/(png|webp|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(inputs.image?.uri), '请连接一张图片')
    const title = escape((s || inputs.image.title || '我的作品').slice(0, 120))
    const cover = inputs.image.uri
    return {
      ...fileResult(
        `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>*{box-sizing:border-box}body{margin:0;padding:5vw;color:#f9f7ed;background:#16161b;font-family:Arial,sans-serif}header,footer{display:flex;justify-content:space-between;letter-spacing:.15em;font-size:clamp(9px,1vw,14px);font-weight:bold}main{display:flex;gap:6vw;align-items:center;justify-content:center;min-height:78vh}img{width:42%;max-height:72vh;object-fit:contain}h1{font-size:clamp(27px,6vw,95px);letter-spacing:-.055em;white-space:pre-wrap;overflow-wrap:anywhere;max-width:40vw}b{display:block;color:#fd6948;font-size:.35em;margin-bottom:1em}@media(max-width:640px){main{flex-direction:column;gap:1em}h1{max-width:90vw}img{width:69%;max-height:55vh}}</style><header>TAOTAO STUDIO <span>PRINT SERIES</span></header><main><img src="${cover}" alt=""><h1><b>01 /</b>${title}</h1></main><footer>INDEPENDENT EDITION <span>01</span></footer></html>`,
        'html',
      ),
      cover,
      headline: title,
    }
  }
  if (k === 'photo' || k === 'poster') return
  if (isImage(k)) requireValue(inputs.in?.blob, '请先连接图片')
  if (!isImage(k) && !generator(k)) requireValue(s.trim() || k === 'diff', '请填写素材或连接上游')
}
export function workerTask(n, inputs) {
  const { kind: id, opts } = n
  const o = { ...defaults(id), ...opts, execute: false }
  if (id === 'diff') o.other = inputs.other?.text || ''
  if (id === 'hmac') o.other = 'demo-only'
  if (id === 'poster')
    return {
      print: {
        title: inputs.in?.text || n.text || editions[o.m][0],
        palette: inputs.palette?.palette,
        mode: o.m,
        wide: o.wide,
        caption: n.text,
      },
    }
  return { id, s: inputs.in?.text ?? n.text, o, file: isImage(id) ? inputs.in?.blob : undefined }
}
export async function execute(doc, until, run, previous = {}, update = () => {}, signal) {
  let bytes = 0
  const out = { ...previous }
  for (const n of plan(doc, until)) {
    if (signal?.aborted) throw Error('已停止')
    if (own(out, n.id) && out[n.id]?.done && until && n.id !== until) continue
    const inputs = {}
    for (const e of doc.edges.filter((e) => e.target === n.id)) inputs[e.port] = out[e.source]
    update(n.id, { busy: true })
    try {
      requireValue(!Object.values(inputs).some((i) => i?.error), '上游失败，检查输入后重跑')
      for (const r of Object.values(inputs))
        requireValue(!r.text || r.text.length <= 3000000, '上游文本超过 300 万字符')
      const r = await run(n, inputs, signal)
      if (r.error) throw Error(r.error)
      if (signal?.aborted) throw Error('已停止')
      bytes += (r.text?.length || 0) + (r.uri?.length || 0) + (r.blob?.size || 0)
      requireValue(bytes <= 64000000, '本次运行结果过大，请分开处理')
      out[n.id] = { ...r, done: true }
    } catch (e) {
      out[n.id] = { error: e.message || '运行失败' }
    }
    update(n.id, out[n.id])
  }
  return out
}
