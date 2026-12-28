import { check, zip, pdfResult } from './localFiles.js'
function canvas(w, h, bg) {
  check(
    [w, h].every((n) => Number.isInteger(n) && n > 0 && n <= 16000) && w * h <= 24000000,
    '尺寸需为 1–16000 的整数，最多 2400 万像素',
  )
  const c = new OffscreenCanvas(w, h),
    ctx = c.getContext('2d')
  if (bg) {
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)
  }
  ctx.imageSmoothingQuality = 'high'
  return c
}
const bytes = async (c) => new Uint8Array(await (await c.convertToBlob()).arrayBuffer())
async function image(c, m = 0, q = 92, note) {
  const ext = ['png', 'jpeg', 'webp'][m]
  check(+q >= 1 && +q <= 100, '质量应在 1–100 之间')
  const blob = await c.convertToBlob({ type: 'image/' + ext, quality: q / 100 })
  check(blob.type === 'image/' + ext, '当前浏览器不支持该格式')
  return { text: c.width + ' × ' + c.height + ' px · ' + ext.toUpperCase(), blob, ext, image: true, note }
}
function fit(c, b, x = 0, y = 0, w = c.width, h = c.height, cover = false) {
  const ctx = c.getContext('2d'),
    ratio = (cover ? Math.max : Math.min)(w / b.width, h / b.height)
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(
    b,
    x + (w - b.width * ratio) / 2,
    y + (h - b.height * ratio) / 2,
    b.width * ratio,
    b.height * ratio,
  )
  ctx.restore()
  return c
}
export async function generate(id, s, o) {
  check(s.length <= 160, '文字最多 160 字符')
  if (id === 'barcode') {
    const { default: barcode } = await import('jsbarcode')
    const c = canvas(1, 1)
    try {
      barcode(c, s, {
        format: ['CODE128', 'CODE39', 'EAN13'][o.m],
        width: 3,
        height: 124,
        margin: 34,
        fontSize: 24,
      })
    } catch {
      throw Error('请核对编码格式与内容。EAN-13 需要 12 位数字或含正确校验位的 13 位数字。')
    }
    return image(c)
  }
  const w = +o.width,
    h = +o.height,
    c = canvas(w, h, o.bg),
    ctx = c.getContext('2d')
  ctx.fillStyle = o.fg
  ctx.font = 'bold ' + Math.max(1, Math.round(Math.min(w / 9, h / 5))) + 'px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(s, w / 2, h / 2, w * 0.87)
  return image(c, o.m)
}
async function demo(n) {
  const c = canvas(640, 420, ['#154865', '#672853'][n]),
    ctx = c.getContext('2d')
  ctx.fillStyle = ['#ffbf5d', '#ffded4'][n]
  ctx.beginPath()
  ctx.arc(320, 167, 103, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.font = 'bold 44px sans-serif'
  ctx.fillText('TaoTao  /  0' + (n + 1), 320, 345)
  return new File([await c.convertToBlob()], 'Studio-' + n + '.png', { type: 'image/png' })
}
async function icons(b, id, m) {
  const square = (n) => fit(canvas(n, n), b)
  if (id === 'favicon' && m) return image(square(m === 1 ? 32 : 64))
  const sizes =
    id === 'favicon'
      ? [16, 32, 48, 128, 256]
      : [
          [16, 32, 48, 64, 128, 192, 256, 512, 1024],
          [48, 72, 96, 144, 192, 512],
          [40, 58, 60, 80, 87, 120, 152, 167, 180, 1024],
        ][m]
  const entries = {}
  for (const n of sizes) entries[n + '.png'] = await bytes(square(n))
  const text = sizes.join(' / ') + ' px'
  if (id === 'appicons') return zip(entries, text)
  const head = new DataView(new ArrayBuffer(6 + 16 * sizes.length))
  head.setUint16(2, 1, true)
  head.setUint16(4, sizes.length, true)
  let offset = head.byteLength
  const parts = [head.buffer]
  for (const [i, n] of sizes.entries()) {
    const data = entries[n + '.png'],
      p = 6 + i * 16
    head.setUint8(p, n % 256)
    head.setUint8(p + 1, n % 256)
    head.setUint16(p + 4, 1, true)
    head.setUint16(p + 6, 32, true)
    head.setUint32(p + 8, data.length, true)
    head.setUint32(p + 12, offset, true)
    offset += data.length
    parts.push(data)
  }
  return { text, blob: new Blob(parts, { type: 'image/x-icon' }), ext: 'ico' }
}
async function gif(file, o) {
  const { GIFEncoder, applyPalette, quantize } = await import('gifenc')
  const output = GIFEncoder(),
    entries = {}
  let frames, w, h
  if (file) {
    const { parseGIF, decompressFrames } = await import('gifuct-js')
    const g = parseGIF(await file.arrayBuffer())
    w = g.lsd.width
    h = g.lsd.height
    const list = g.frames.filter((f) => f.image)
    check(
      list.length &&
        list.length <= 180 &&
        w * h * list.length <= 18000000 &&
        list.every(({ image: { descriptor: d } }) => d.width * d.height <= w * h),
      'GIF 最多 180 帧，累计不超过 1800 万像素',
    )
    frames = decompressFrames(g, true)
  } else {
    w = 320
    h = 240
    frames = Array.from({ length: 8 }, (_, i) => {
      const c = canvas(w, h, '#173b51'),
        ctx = c.getContext('2d')
      ctx.fillStyle = '#ff9246'
      ctx.beginPath()
      ctx.arc(160 + 85 * Math.sin((i * Math.PI) / 4), 120, 44, 0, Math.PI * 2)
      ctx.fill()
      return {
        dims: { left: 0, top: 0, width: w, height: h },
        patch: ctx.getImageData(0, 0, w, h).data,
        delay: 120,
      }
    })
  }
  const ow = o.m ? +o.width : w,
    oh = o.m === 1 ? Math.round((h * ow) / w) : o.m === 2 ? +o.height : h
  check(o.m !== 2 || (ow <= w && oh <= h), '裁剪尺寸不能大于原图 ' + w + ' × ' + h)
  check(ow * oh * frames.length <= 18000000, '输出尺寸过大，请减小宽度')
  const c = canvas(w, h),
    ctx = c.getContext('2d'),
    t = canvas(ow, oh),
    dst = t.getContext('2d')
  for (const [i, f] of frames.entries()) {
    const d = f.dims,
      prev = f.disposalType === 3 ? ctx.getImageData(0, 0, w, h) : null,
      layer = canvas(d.width, d.height)
    layer.getContext('2d').putImageData(new ImageData(f.patch, d.width, d.height), 0, 0)
    ctx.drawImage(layer, d.left, d.top)
    if (!o.m) entries['frame-' + String(i + 1).padStart(3, '0') + '.png'] = await bytes(c)
    else {
      dst.fillStyle = '#fff'
      dst.fillRect(0, 0, ow, oh)
      if (o.m === 1) dst.drawImage(c, 0, 0, ow, oh)
      else dst.drawImage(c, Math.floor((ow - w) / 2), Math.floor((oh - h) / 2))
      const pixels = dst.getImageData(0, 0, ow, oh).data,
        palette = quantize(pixels, 256)
      output.writeFrame(applyPalette(pixels, palette), ow, oh, { palette, delay: f.delay || 100 })
    }
    if (prev) ctx.putImageData(prev, 0, 0)
    if (f.disposalType === 2) ctx.clearRect(d.left, d.top, d.width, d.height)
  }
  const text = frames.length + ' 帧 · ' + ow + ' × ' + oh + ' px'
  if (!o.m) return zip(entries, text)
  output.finish()
  return {
    blob: new Blob([output.bytes()], { type: 'image/gif' }),
    ext: 'gif',
    text,
    image: true,
    note: '动画重新量化并循环播放，透明区域填充白色。',
  }
}
export async function pixels(id, o, files) {
  if (id === 'giflab') return gif(files[0], o)
  if (!files.length) {
    files.push(await demo(0))
    if (['collage', 'photos2pdf'].includes(id)) files.push(await demo(1))
  }
  const m = o.m,
    images = []
  try {
    let total = 0
    for (const f of files) {
      check(['image/png', 'image/webp', 'image/jpeg'].includes(f.type), '请使用 PNG、JPEG 或 WebP 文件')
      const b = await createImageBitmap(f)
      images.push(b)
      total += b.width * b.height
      check(total <= 36000000, '图片合计超过 3600 万像素，请缩小尺寸或分批处理')
    }
    const [b] = images,
      w = b.width,
      h = b.height
    if (id === 'photos2pdf') {
      const { PDFDocument } = await import('pdf-lib'),
        doc = await PDFDocument.create()
      for (const [i, bmp] of images.entries()) {
        const embedded = await doc.embedPng(await bytes(fit(canvas(bmp.width, bmp.height), bmp)))
        const [pw, ph] = m ? [bmp.width, bmp.height] : bmp.width > bmp.height ? [842, 595] : [595, 842]
        const page = doc.addPage([pw, ph]),
          { width, height } = embedded.scaleToFit(pw, ph)
        page.drawImage(embedded, { x: (pw - width) / 2, y: (ph - height) / 2, width, height })
      }
      return pdfResult(
        doc,
        files.map((f) => f.name),
      )
    }
    if (id === 'picinfo') {
      const file = files[0]
      const exif = await import('exifr')
      const meta = await exif
        .parse(await file.arrayBuffer(), {
          pick: [
            'Make',
            'Model',
            'LensModel',
            'DateTimeOriginal',
            'ISO',
            'ExposureTime',
            'FNumber',
            'FocalLength',
            'Orientation',
          ],
        })
        .catch(() => null)
      return {
        text: JSON.stringify(
          { name: file.name, type: file.type, bytes: file.size, width: w, height: h, exif: meta || null },
          null,
          2,
        ),
        ext: 'json',
        note: '仅提取常见拍摄字段。没有元数据时显示 null。',
      }
    }
    if (id === 'favicon' || id === 'appicons') return await icons(b, id, m)
    if (id === 'picformat') return image(fit(canvas(w, h, m === 1 ? o.bg : null), b), m, o.quality)
    if (id === 'watermark') {
      check(
        o.other.trim() && o.other.length <= 100 && +o.quality > 0 && +o.quality <= 100,
        '请输入 1–100 个字符，不透明度为 1–100',
      )
      const c = fit(canvas(w, h), b),
        ctx = c.getContext('2d'),
        size = Math.max(1, Math.round(Math.min(w, h) / 15))
      ctx.font = 'bold ' + size + 'px sans-serif'
      ctx.fillStyle = o.fg
      ctx.globalAlpha = o.quality / 100
      ctx.textBaseline = 'middle'
      if (m === 1) {
        ctx.textAlign = 'center'
        for (let y = h / 10; y < h; y += h / 5)
          for (let x = w / 6; x < w; x += w / 3) {
            ctx.save()
            ctx.translate(x, y)
            ctx.rotate(-0.35)
            ctx.fillText(o.other, 0, 0, w * 0.27)
            ctx.restore()
          }
      } else {
        ctx.textAlign = m ? 'center' : 'right'
        ctx.fillText(o.other, m ? w / 2 : w * 0.95, m ? h / 2 : h * 0.9, w * 0.85)
      }
      return image(c)
    }
    if (id === 'tiles') {
      const [cols, rows] = [
          [3, 3],
          [2, 2],
          [3, 1],
          [1, 3],
        ][m],
        entries = {}
      check(w >= cols && h >= rows, '原图小于切片网格')
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const sx = Math.floor((w * x) / cols),
            sy = Math.floor((h * y) / rows)
          const c = canvas(Math.floor((w * (x + 1)) / cols) - sx, Math.floor((h * (y + 1)) / rows) - sy)
          c.getContext('2d').drawImage(b, -sx, -sy)
          entries['tile-' + (y + 1) + '-' + (x + 1) + '.png'] = await bytes(c)
        }
      return zip(entries, '已切分为 ' + rows + ' 行 × ' + cols + ' 列\n\n' + Object.keys(entries).join('\n'))
    }
    if (id === 'idprint') {
      const c = canvas(1800, 1200, '#fff'),
        [cw, ch] = [
          [295, 413],
          [413, 579],
          [390, 567],
        ][m]
      const cols = Math.floor(1800 / (cw + 14)),
        rows = Math.floor(1200 / (ch + 14))
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++)
          fit(
            c,
            b,
            (1800 - cols * (cw + 14)) / 2 + 7 + i * (cw + 14),
            (1200 - rows * (ch + 14)) / 2 + 7 + j * (ch + 14),
            cw,
            ch,
            true,
          )
      return image(c, 0, 92, cols * rows + ' 张 · 按 6 × 4 英寸满版打印，请检查裁剪位置。')
    }
    if (id === 'collage') {
      const n = +o.width
      check(Number.isInteger(n) && n >= 16 && n <= 8000, '单格尺寸应为 16–8000 px')
      const dims = images.map((i) =>
        m === 2
          ? [n, n]
          : m
            ? [Math.max(1, Math.round((n * i.width) / i.height)), n]
            : [n, Math.max(1, Math.round((n * i.height) / i.width))],
      )
      const sum = (k) => dims.reduce((a, v) => a + v[k], 0)
      const c = canvas(
        m === 2 ? 2 * n : m ? sum(0) : n,
        m === 2 ? n * Math.ceil(images.length / 2) : m ? n : sum(1),
        o.bg,
      )
      let cursor = 0
      images.forEach((i, k) => {
        const [cw, ch] = dims[k]
        fit(c, i, m === 2 ? (k % 2) * n : m ? cursor : 0, m === 2 ? Math.floor(k / 2) * n : m ? 0 : cursor, cw, ch)
        cursor += m ? cw : ch
      })
      return image(c)
    }
    throw Error('不支持的图片类型')
  } finally {
    images.forEach((i) => i.close())
  }
}
