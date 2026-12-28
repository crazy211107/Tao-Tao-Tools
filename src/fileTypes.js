// Read only the ZIP directory. Never inflate workbook contents or trust an embedded path as a download name.
function officeZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const u16 = (i) => v.getUint16(i, true),
    u32 = (i) => v.getUint32(i, true)
  const names = new Set()
  const decoder = new TextDecoder()
  for (let end = bytes.length - 22; end >= Math.max(0, bytes.length - 65557); end--) {
    if (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length) continue
    const count = u16(end + 10)
    let p = u32(end + 16)
    if (p + u32(end + 12) !== end || count === 65535) return
    for (let i = 0; i < count; i++) {
      if (p + 46 > end || u32(p) !== 0x02014b50) return
      const length = u16(p + 28)
      if (length <= 64) names.add(decoder.decode(bytes.subarray(p + 46, p + 46 + length)).toLowerCase())
      p += 46 + length + u16(p + 30) + u16(p + 32)
    }
    if (p !== end || !names.has('[content_types].xml')) return
    if (names.has('xl/workbook.bin')) return 'xlsb'
    if (names.has('xl/workbook.xml')) return names.has('xl/vbaproject.bin') ? 'xlsm' : 'xlsx'
    if (names.has('word/document.xml')) return names.has('word/vbaproject.bin') ? 'docm' : 'docx'
    if (names.has('ppt/presentation.xml')) return names.has('ppt/vbaproject.bin') ? 'pptm' : 'pptx'
    return
  }
}

// Legacy Office shares an OLE header. Directory entries carry UTF-16 stream names.
function oleType(bytes) {
  const decoder = new TextDecoder('utf-16le')
  for (let i = 512; i + 128 <= bytes.length; i += 128) {
    const length = bytes[i + 64]
    if (bytes[i + 66] !== 2 || bytes[i + 65] || length < 4 || length > 64 || length % 2) continue
    const stream = decoder.decode(bytes.subarray(i, i + length - 2))
    if (stream === 'Workbook' || stream === 'Book') return 'xls'
    if (stream === 'WordDocument') return 'doc'
    if (stream === 'PowerPoint Document') return 'ppt'
  }
  return 'ole'
}

const signatures = {
  '89504e470d0a1a0a': 'png',
  ffd8ff: 'jpg',
  47494638: 'gif',
  25504446: 'pdf',
  '1f8b': 'gz',
  '377abcaf271c': '7z',
  52617221: 'rar',
  '7f454c46': 'elf',
  '4d5a': 'exe',
  '424d': 'bmp',
  '00000100': 'ico',
  '53514c69746520666f726d6174203300': 'sqlite',
  '49492a00': 'tiff',
  '4d4d002a': 'tiff',
  '664c6143': 'flac',
  494433: 'mp3',
  '4f676753': 'ogg',
}
export function fileType(bytes) {
  const h = Array.from(bytes.subarray(0, 32), (b) => b.toString(16).padStart(2, '0')).join('')
  if (h.startsWith('504b0304')) return officeZip(bytes) || 'zip'
  if (h.startsWith('504b0506')) return 'zip'
  if (h.startsWith('d0cf11e0a1b11ae1')) return oleType(bytes)
  if (/^52494646.{8}57454250/.test(h)) return 'webp'
  if (/^52494646.{8}57415645/.test(h)) return 'wav'
  if (/^.{8}66747970/.test(h)) return 'bmff'
  return Object.entries(signatures).find(([prefix]) => h.startsWith(prefix))?.[1]
}

export function typeLabel(ext) {
  return (
    {
      ole: 'OLE 复合文档',
      bmff: 'ISO BMFF（MP4 / HEIF 等）',
      exe: 'DOS / Windows 可执行格式',
      jpg: 'JPEG',
      gz: 'GZIP',
      '7z': '7-Zip',
      xls: 'Excel 工作簿 · XLS',
      xlsx: 'Excel 工作簿 · XLSX',
      xlsm: 'Excel 启用宏的工作簿 · XLSM',
      xlsb: 'Excel 二进制工作簿 · XLSB',
      txt: 'UTF-8 文本',
      bin: '未识别的二进制文件',
    }[ext] ||
    ext?.toUpperCase() ||
    '未知签名'
  )
}
