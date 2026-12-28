import { to64 } from './core'
export async function imageJob(id, file, o) {
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw Error('请使用 PNG、JPEG 或 WebP 文件')
  const img = await createImageBitmap(file)
  try {
    const w = id === 'resize' ? Number(o.width) : img.width,
      h = Math.max(1, Math.round((w * img.height) / img.width))
    if (
      !Number.isInteger(w) ||
      w < 1 ||
      Math.max(w, h) > 16000 ||
      Math.max(w * h, img.width * img.height) > 32000000
    )
      throw Error('宽度至少 1 px，单边上限 16000 px，总计不超过 3200 万像素')
    if (id === 'img64')
      return {
        text: (o.m ? '' : 'data:' + file.type + ';base64,') + to64(new Uint8Array(await file.arrayBuffer())),
        ext: 'txt',
        note: w + ' × ' + h,
      }
    const canvas = new OffscreenCanvas(w, h),
      ctx = canvas.getContext('2d')
    const ext = (id === 'resize' ? ['png', 'webp', 'jpeg'] : ['webp', 'jpeg'])[o.m]
    if (ext === 'jpeg') {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
    }
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, w, h)
    const blob = await canvas.convertToBlob({ type: 'image/' + ext, quality: o.quality / 100 })
    return {
      blob,
      ext: blob.type.split('/')[1],
      image: true,
      text:
        w +
        ' × ' +
        h +
        ' px · ' +
        (file.size / 1024).toFixed(1) +
        ' → ' +
        (blob.size / 1024).toFixed(1) +
        ' KB (' +
        ((blob.size / file.size) * 100 - 100).toFixed(1) +
        '%)',
    }
  } finally {
    img.close()
  }
}
export async function qrPng(s, o) {
  const { default: qr } = await import('qrcode')
  const { modules } = qr.create(s, { errorCorrectionLevel: o.ecc })
  const size = [256, 512, 1024][o.m],
    canvas = new OffscreenCanvas(size, size),
    ctx = canvas.getContext('2d')
  const step = Math.floor(size / (modules.size + 8)),
    offset = Math.floor((size - step * modules.size) / 2)
  ctx.fillStyle = o.bg
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = o.fg
  for (let y = 0; y < modules.size; y++)
    for (let x = 0; x < modules.size; x++)
      if (modules.get(y, x)) ctx.fillRect(offset + x * step, offset + y * step, step, step)
  return canvas.convertToBlob()
}
