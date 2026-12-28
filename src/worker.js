import { transform } from './enhance'
import { isImage } from './kind'
import { encodedLimit, restoredName } from './base64.js'

import { imageJob, qrPng } from './image'
async function job({ id, o, s, file, files, extra, inputKind }) {
  if (extra && inputKind) {
    const { filesJob } = await import('./localFiles.js')
    return filesJob(id, o, files?.length ? files : file ? [file] : [])
  }
  const m = o.m
  if (isImage(id)) return imageJob(id, file, o)
  const decoding = id === 'base64' && m === 1
  let bytes
  if (file) {
    if (['hash', 'hmac'].includes(id) || (id === 'base64' && !m)) bytes = new Uint8Array(await file.arrayBuffer())
    else {
      if (file.size > (decoding ? encodedLimit : 6000000))
        throw Error(decoding ? 'Base64 文件请控制在 30 MB 以内' : '文本文件请控制在 6 MB 以内')
      const buffer = await file.arrayBuffer()
      try {
        s = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
      } catch {
        throw Error(
          decoding
            ? '请导入包含 Base64 的文本文件。要将原文件转为 Base64，请先选择编码。'
            : '请导入 UTF-8 编码的文本文件',
        )
      }
      if (!s && !['hash', 'base64', 'count', 'hmac', 'diff'].includes(id)) throw Error('文件为空')
    }
  }
  if (!decoding && s.length + o.other.length > 3000000) throw Error('请控制在 300 万字符以内')
  const r = extra
    ? await (await import('./localText.js')).textJob(id, s, o)
    : await transform({ id, m, o, s, bytes })
  if (decoding) r.filename = restoredName(file?.name, r.ext)
  if (r.text.length > 35000000) throw Error('结果超过 3500 万字符，请拆分输入')
  r.ext ??=
    {
      json: m === 3 || m === 4 ? 'txt' : 'json',
      sql: 'sql',
      js: m === 1 ? 'ts' : 'js',
      css: ['css', 'scss', 'less', 'css'][m],
      xml: 'xml',
      csv: m ? 'csv' : 'json',
      jwt: 'json',
      markdown: 'html',
      qr: 'svg',
    }[id] || 'txt'
  if (id === 'qr') {
    r.blob = await qrPng(s, o)
    r.ext = 'png'
  }
  if (r.text.length < 60000 && ['js', 'css', 'xml', 'json', 'ts', 'sql', 'java'].includes(r.ext)) {
    const { highlight } = await import('./syntax')
    r.html = highlight(r.ext, r.text)
  }
  if (id === 'json' && s.length < 16000 && !file) r.treeSource = s
  if (file && !bytes) r.input = s.slice(0, 32000)
  return r
}
self.onmessage = async ({ data }) => {
  try {
    if (data.print) {
      const { drawPrint } = await import('./flow/print.js')
      const w = data.print.wide ? 1920 : 1200,
        h = data.print.wide ? 1200 : 1500
      const canvas = new OffscreenCanvas(w, h)
      drawPrint(canvas, data.print)
      self.postMessage({
        blob: await canvas.convertToBlob(),
        text: w + ' × ' + h + ' px',
        image: true,
        ext: 'png',
      })
      return
    }
    if (data.schemaFile) {
      self.postMessage({ raw: await data.schemaFile.text() })
      return
    }
    if (data.clipboard) {
      const bmp = await createImageBitmap(data.clipboard),
        canvas = new OffscreenCanvas(bmp.width, bmp.height)
      canvas.getContext('2d').drawImage(bmp, 0, 0)
      bmp.close()
      self.postMessage({ png: await canvas.convertToBlob() })
      return
    }
    if (data.archive) {
      const { zipSync, strToU8 } = await import('fflate')
      const entries = {}
      for (const [i, r] of data.archive.entries()) {
        const name = i + 1 + '-' + (r.filename || r.name).replace(/[^\p{L}\d._-]/gu, '_')
        entries[
          (r.ext && name.endsWith('.' + r.ext) ? name.slice(0, -r.ext.length - 1) : name) +
            '.' +
            (r.error ? 'error.txt' : r.ext)
        ] = r.blob ? new Uint8Array(await r.blob.arrayBuffer()) : strToU8(r.error || r.text)
      }
      self.postMessage({ zip: new Blob([zipSync(entries, { level: 1 })]) })
      return
    }
    if (data.pigments) {
      const [paper, ink, sun] = data.pigments
      const w = data.id === 'img64' ? 192 : 1440,
        h = w * 0.625
      const canvas = new OffscreenCanvas(w, h),
        ctx = canvas.getContext('2d')
      ctx.scale(w / 1440, w / 1440)
      ctx.fillStyle = paper
      ctx.fillRect(0, 0, 1440, 900)
      ctx.fillStyle = sun
      ctx.beginPath()
      ctx.arc(968, 376, 245, 0, Math.PI * 2)
      ctx.fill()
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = ink
        ctx.globalAlpha = 0.24 + i * 0.13
        ctx.beginPath()
        for (let x = 0; x <= 1440; x += 4)
          ctx.lineTo(x, 405 + i * 78 + 98 * Math.sin(x / 265 + i * 1.75) + 17 * Math.cos(x / 67 + i))
        ctx.lineTo(1440, 920)
        ctx.lineTo(0, 920)
        ctx.fill()
      }
      data.file = new File([await canvas.convertToBlob()], 'Horizon.png', { type: 'image/png' })
    }
    const result = await job(data)
    if (data.pigments) result.art = data.file
    self.postMessage(result)
  } catch (e) {
    self.postMessage({ error: e.message || '处理失败，请检查文件和参数' })
  }
}
