import { fileType, typeLabel } from './fileTypes.js'

export const rawLimit = 20 * 1024 * 1024
export const encodedLimit = 30 * 1024 * 1024
const office = 'application/vnd.openxmlformats-officedocument.'
const mime = {
  xlsx: office + 'spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  xlsb: 'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
  docx: office + 'wordprocessingml.document',
  doc: 'application/msword',
  pptx: office + 'presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  pdf: 'application/pdf',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  bin: 'application/octet-stream',
}
export const restoreTypes = Object.keys(mime)
export function decodeBytes(input) {
  if (input.length > encodedLimit) throw Error('Base64 输入请控制在 30 MB 以内')
  let data = input.trim(),
    hint
  if (/^data:/i.test(data)) {
    const comma = data.indexOf(',')
    if (comma < 0 || comma > 4096 || !/;base64$/i.test(data.slice(0, comma)))
      throw Error('请使用带 ;base64, 的 Data URL')
    const media = data.slice(5, comma).split(';')[0].toLowerCase()
    hint = restoreTypes.find((k) => mime[k].toLowerCase() === media)
    data = data.slice(comma + 1)
  }
  data = data.replace(/\s+/g, '').replaceAll('-', '+').replaceAll('_', '/')
  if (!data) throw Error('请提供非空的 Base64 编码')
  if (data.length > 4 * Math.ceil(rawLimit / 3)) throw Error('还原后的文件不能超过 20 MB')
  let decoded
  try {
    decoded = atob(data)
  } catch {
    throw Error('Base64 格式错误，请检查字符、末尾补位和内容是否完整')
  }
  if (decoded.length > rawLimit) throw Error('还原后的文件不能超过 20 MB')
  const raw = new Uint8Array(decoded.length)
  for (let i = 0; i < decoded.length; i++) raw[i] = decoded.charCodeAt(i)
  return { raw, hint }
}

export function decodeFile(input) {
  const { raw, hint } = decodeBytes(input)
  const detected = fileType(raw)
  let ext = detected,
    text
  // Short signatures such as BM or MZ can also be the start of ordinary UTF-8 text.
  if (!detected || ['bmp', 'mp3', 'exe', 'gif', 'rar', 'ogg', 'flac', 'bmff'].includes(detected)) {
    try {
      const value = new TextDecoder('utf-8', { fatal: true }).decode(raw)
      if (!/[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(value)) {
        text = value
        ext = ['json', 'csv'].includes(hint) ? hint : 'txt'
      }
    } catch {
      /* Keep original bytes for arbitrary binary input. */
    }
  }
  if (!ext || ['ole', 'bmff', 'exe', 'elf'].includes(ext)) ext = 'bin'
  const binary = text === undefined
  const note =
    typeLabel(ext === 'bin' ? detected || ext : ext) + ' · ' + raw.length.toLocaleString('zh-CN') + ' 字节'
  return {
    text: binary ? note : text,
    decoded: true,
    binary,
    ext,
    note,
    blob: new Blob([raw], { type: mime[ext] || mime.bin }),
  }
}

export function restoredName(inputName, ext) {
  let name = (inputName || '').replace(/\.(?:txt|base64|b64)$/i, '')
  if (name.toLowerCase().endsWith('.' + ext)) name = name.slice(0, -ext.length - 1)
  return (name || 'decoded') + '.' + ext
}
