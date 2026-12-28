import { download } from '../helpers'
import { localStep, workerTask, output, unit, createProject, link, sanitize } from './graph'
export function worker(data, signal) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('../worker.js', import.meta.url), { type: 'module' })
    const abort = () => end(null, '已停止')
    const timer = setTimeout(() => end(null, '节点超时，请精简内容'), data.id === 'regex' ? 2700 : 20000)
    function end(result, message) {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      w.terminate()
      if (message) reject(Error(message))
      else resolve(result)
    }
    signal?.addEventListener('abort', abort, { once: true })
    w.onmessage = (e) => end(e.data, e.data.error)
    w.onerror = (e) => {
      e.preventDefault()
      end(null, e.message || '加载节点失败')
    }
    w.postMessage(data)
  })
}
export function uriOf(blob) {
  return new Promise((ok, no) => {
    const reader = new FileReader()
    reader.onload = () => ok(reader.result)
    reader.onerror = () => no(Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })
}
export async function compute(n, inputs, signal) {
  const local = localStep(n, inputs)
  if (local) return local
  if (n.kind === 'photo') {
    if (!n.text.startsWith('data:image/')) throw Error('请导入 PNG、JPEG 或 WebP')
    const blob = await (await fetch(n.text)).blob()
    const bitmap = await createImageBitmap(blob)
    bitmap.close()
    return { blob, uri: n.text, text: '本地图片', ext: blob.type.split('/')[1] }
  }
  const r = await worker(workerTask(n, inputs), signal)
  if (r.invalid) throw Error('内容未通过校验')
  if (output(n.kind) === 'image') r.uri = await uriOf(r.blob)
  return {
    title: n.kind === 'poster' ? inputs.in?.text || n.text : undefined,
    text: r.text,
    ext: r.ext === 'html' ? 'html.txt' : r.ext,
    blob: r.blob,
    uri: r.uri,
    palette: r.palette,
  }
}
export function saveFile(r, title) {
  const ext = r.ext || 'txt'
  // 用户输入的 HTML 或 Markdown 代码仅作为文本保存，只有转义后的单页节点生成可直接打开的网页。
  const blob = r.blob || new Blob([r.text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  download(url, title.slice(0, 64).replace(/[\\/:*?"<>|]/g, '_') + '.' + ext)
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function exportGraph(doc) {
  saveFile({ text: JSON.stringify(doc, null, 2), ext: 'tao.json' }, doc.title)
}
let active
export function startFlow(project, auto = false) {
  active = project
  location.hash = 'canvas?new=' + project.id + (auto ? '&auto=1' : '')
}
export function initial(params) {
  if (params.has('new') && active?.id === params.get('new')) return active
  if (params.has('new')) throw Error('临时画布已过期，请从原素材重新创建')
  return createProject(params.get('template') || 'print')
}
export async function sendToCanvas(result, title) {
  const doc = createProject('blank')
  const picture = result.blob?.type.startsWith('image/')
  if ((picture && result.blob.size > 3000000) || (!picture && result.text.length > 200000))
    throw Error('转入画布最多支持三兆图片或二十万字符')
  const a = unit(picture ? 'photo' : 'idea', 0, 0),
    b = unit(picture ? 'resize' : 'count', 350, 0)
  a.text = picture ? await uriOf(result.blob) : result.text
  doc.title = title + ' · 新作'
  doc.nodes = [a, b]
  doc.edges = [link(a.id, b.id)]
  startFlow(doc, true)
}
let db
function storage(method, ...args) {
  db ??= new Promise((resolve, reject) => {
    const open = indexedDB.open('taotao-projects', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('works', { keyPath: 'id' })
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(Error('本地作品库不可用'))
  })
  return db.then(
    (conn) =>
      new Promise((resolve, reject) => {
        const tx = conn.transaction('works', method.startsWith('get') ? 'readonly' : 'readwrite')
        const request = tx.objectStore('works')[method](...args)
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(Error('保存失败，请检查浏览器可用空间'))
      }),
  )
}
export const works = {
  list: async () => (await storage('getAll')).sort((a, b) => b.time - a.time),
  get: (id) => storage('get', id),
  remove: (id) => storage('delete', id),
  async put(doc, result, cache = {}) {
    sanitize(doc)
    const record = { id: doc.id, doc, time: Date.now(), result, cache }
    await storage('put', record)
    return record
  },
}
