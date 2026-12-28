import { zipSync } from 'fflate'
import { table } from './localText.js'
export function check(ok, message) {
  if (!ok) throw Error(message)
}
export function zip(entries, text) {
  check(
    Object.values(entries).reduce((n, b) => n + b.length, 0) <= 80 * 1024 * 1024,
    '打包体积超过 80 MB，请分批处理',
  )
  return { text, ext: 'zip', blob: new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' }) }
}
export function pages(range, count) {
  if (!range.trim()) return Array.from({ length: count }, (_, i) => i)
  const indices = []
  for (const part of range.replaceAll('，', ',').split(',')) {
    const match = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part)
    check(match, '页码示例 1,3-5,2')
    const a = Number(match[1]),
      b = Number(match[2] || a)
    check(
      a >= 1 && a <= count && b >= a && b <= count && indices.length + b - a < 1000,
      '请检查页码范围 1–' + count + '，最多选取 1000 页',
    )
    for (let i = a; i <= b; i++) indices.push(i - 1)
  }
  return indices
}
export function names(files, o) {
  const prefix = o.other.trim()
  check(!/[\\\/:*?"<>|\u0000-\u001f]/.test(prefix), '前缀不能包含路径或文件名禁用字符')
  const start = Number(o.amount)
  check(o.m === 1 || (Number.isInteger(start) && start > 0 && start <= 999999), '起始编号应在 1–999999 之间')
  const seen = new Set()
  return files.map(({ name }, i) => {
    const ext = name.lastIndexOf('.') > 0 ? name.slice(name.lastIndexOf('.')) : ''
    const n = String(start + i).padStart(3, '0')
    const dest = [prefix + n + ext, prefix + name, n + '-' + name][o.m]
    check(
      dest.length <= 200 &&
        !/[\\\/:*?"<>|\u0000-\u001f]|[. ]$|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(dest) &&
        !(dest in Object.prototype),
      '无效文件名，请检查前缀和原始名称',
    )
    check(!seen.has(dest.toLowerCase()), '文件名重复，请使用带编号的模式')
    seen.add(dest.toLowerCase())
    return dest
  })
}
async function documentJob(id, files, o) {
  const { PDFDocument, degrees } = await import('pdf-lib')
  if (!files.length) {
    for (let n = 0; n < (id === 'pdfmerge' ? 2 : 1); n++) {
      const demo = await PDFDocument.create()
      for (let i = 1; i <= 3; i++)
        demo.addPage([420, 595]).drawText('TaoTao  /  ' + (n ? 'B' : 'A') + '-' + i, { x: 50, y: 420, size: 34 })
      files.push(new Blob([await demo.save()], { type: 'application/pdf' }))
    }
  }
  const doc = await PDFDocument.create()
  let total = 0
  const summary = []
  for (const file of files) {
    let src
    try {
      src = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })
    } catch {
      throw Error('请使用未加密、未损坏的 PDF 文件')
    }
    const count = src.getPageCount()
    total += count
    check(count > 0 && total <= 1000, 'PDF 不能为空，总计最多 1000 页')
    summary.push((file.name || '示例 PDF') + ' · ' + count + ' 页')
    if (id === 'pdfsplit') {
      const groups = o.m
        ? o.other.replaceAll('，', ',').split(',')
        : Array.from({ length: count }, (_, i) => String(i + 1))
      check(groups.length <= 150 && groups.every((g) => g.trim()), '请输入有效分组，每次最多导出 150 份')
      const entries = {}
      let size = 0
      for (const [i, g] of groups.entries()) {
        const part = await PDFDocument.create()
        for (const page of await part.copyPages(src, pages(g, count))) part.addPage(page)
        const bytes = await part.save()
        size += bytes.length
        check(size < 80000000, '拆分结果过大，请缩小范围')
        entries[String(i + 1).padStart(3, '0') + '-pages-' + g.trim() + '.pdf'] = bytes
      }
      return zip(entries, '共 ' + groups.length + ' 份 PDF\n\n' + Object.keys(entries).join('\n'))
    }
    const all = src.getPageIndices()
    const chosen = id === 'pdfedit' ? pages(o.other, count) : all
    const selected = new Set(chosen)
    const order = id !== 'pdfedit' || o.m >= 2 ? all : o.m === 1 ? all.filter((i) => !selected.has(i)) : chosen
    check(order.length, '至少保留一页，请填写要删除的页码')
    if (id === 'pdfedit') summary.push('输出页序 · ' + order.map((i) => i + 1).join(', '))
    const copies = await doc.copyPages(src, order)
    for (const [i, p] of copies.entries()) {
      if (id === 'pdfedit' && o.m >= 2 && selected.has(i))
        p.setRotation(degrees((p.getRotation().angle + (o.m - 1) * 90) % 360))
      doc.addPage(p)
    }
  }
  if (id === 'pdfnumber') {
    const start = Number(o.amount)
    check(Number.isInteger(start) && start >= 1 && start <= 999999, '起始页码应在 1–999999 之间')
    const font = await doc.embedFont('Helvetica')
    for (const [i, p] of doc.getPages().entries()) {
      const value = String(i + start),
        { x, y, width: w, height: h } = p.getCropBox(),
        rot = ((p.getRotation().angle % 360) + 360) % 360
      const width = rot % 180 ? h : w
      const size = Math.min(12, w / 10, h / 10),
        gap = size * 1.5,
        length = font.widthOfTextAtSize(value, size)
      const u = [(width - length) / 2, width - gap - length, gap][o.m]
      const [dx, dy] = { 0: [u, gap], 90: [w - gap, u], 180: [w - u, h - gap], 270: [gap, h - u] }[rot]
      p.drawText(value, { font, size, x: x + dx, y: y + dy, rotate: degrees(rot) })
    }
    summary.push('页码 · ' + start + '–' + (start + total - 1))
  }
  return pdfResult(doc, summary)
}
export async function pdfResult(doc, summary) {
  return {
    blob: new Blob([await doc.save()], { type: 'application/pdf' }),
    ext: 'pdf',
    text: '输出 PDF · ' + doc.getPageCount() + ' 页\n\n' + summary.join('\n'),
    note: '点击下载保存副本。表单、书签和电子签章可能无法保留。',
  }
}
async function magic(f) {
  const { fileType, typeLabel } = await import('./fileTypes.js')
  const a = new Uint8Array(await f.arrayBuffer())
  check(a.length, '空文件没有文件头')
  const header = Array.from(a.subarray(0, 32), (b) => b.toString(16).padStart(2, '0'))
    .join(' ')
    .toUpperCase()
  return {
    text: [f.name, typeLabel(fileType(a)), f.size + ' B', header].join('\n'),
    note: '根据文件头与 Office 容器目录识别格式，仅供参考。',
  }
}
export async function filesJob(id, o, files) {
  if (id === 'rename') {
    if (!files.length) files = ['notes.txt', 'report.csv'].map((name) => new File(['TaoTao'], name))
    const next = names(files, o),
      entries = Object.create(null)
    for (const [i, f] of files.entries()) entries[next[i]] = new Uint8Array(await f.arrayBuffer())
    const view = table(
      ['原始文件', '新文件名'],
      files.map((f, i) => [f.name, next[i]]),
    )
    return { ...zip(entries, view.text), table: view.table, note: '下载 ZIP 获得重命名的文件副本。' }
  }
  if (id === 'magic') return magic(files[0] || new File(['%PDF-1.7\n'], 'sample.bin'))
  if (id.startsWith('pdf')) return documentJob(id, files, o)
  return (await import('./localPixels.js')).pixels(id, o, files)
}
