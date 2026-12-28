export const defaults = (id) => ({
  m: 0,
  schema:
    id === 'json'
      ? JSON.stringify(
          {
            $schema: 'https://json-schema.org/draft/2020-12/schema',
            type: 'object',
            required: ['project', 'version'],
            properties: {
              project: { type: 'string', minLength: 1 },
              version: { type: 'integer', minimum: 1 },
              tools: { type: 'array', items: { type: 'object', required: ['name'] } },
            },
          },
          null,
          2,
        )
      : '',
  indent: 2,
  amount: 5,
  length: 20,
  types: [true, true, true, true],
  flags: 'g',
  pattern: 'TT-(\\d+)',
  other: '',
  unit: 'auto',
  path: '$.tools[*].name',
  bind: '',
  execute: false,
  safe64: false,
  byLine: false,
  upper: false,
  lower: false,
  spaces: false,
  sep: ',',
  speed: 400,
  region: 'all',
  clock: false,
  slash: false,
  fg: '#112739',
  bg: '#ffffff',
  ecc: 'M',
  quality: 80,
  width: 800,
  height: 720,
  ...(id === 'date' ? { other: '2026-01-31' } : {}),
})
export function sampleOptions(id) {
  return {
    ...defaults(id),
    ...{
      diff: { other: 'TaoTao Tools\n轻量高效\n支持复制\n本地运行' },
      sql: { bind: '["TaoTao Tools"]', execute: true },
      hmac: { other: 'example-key' },
    }[id],
  }
}
// 参数历史与链接共享同一白名单，仅序列化当前工具的公开选项。
const allowed = {
  json: 'indent',
  sql: 'indent',
  js: 'indent',
  css: 'indent',
  xml: 'indent',
  regex: 'flags',
  base64: 'safe64',
  jwt: 'indent',
  radix: 'lower',
  diff: 'spaces lower',
  lines: 'spaces lower',
  case: 'byLine',
  count: 'speed',
  csv: 'sep indent',
  date: 'slash',
  zone: 'region clock',
  timestamp: 'region clock unit',
  password: 'types length amount',
  uuid: 'amount',
  hash: 'upper',
  hmac: 'upper',
  qr: 'fg bg ecc',
  compress: 'quality',
  resize: 'width quality',
  giflab: 'width height',
  collage: 'width bg',
  placeholder: 'width height fg bg',
  picformat: 'quality bg',
  watermark: 'quality fg',
  pdfnumber: 'amount',
  rename: 'amount',
}
export function clean(tool, data = {}) {
  const d = defaults(tool.id),
    out = {}
  for (const key of ('m ' + (allowed[tool.id] || '')).trim().split(' ')) {
    const v = data?.[key]
    if (v === undefined) continue
    if (key === 'types') {
      if (Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === 'boolean')) out.types = v
    } else if (typeof d[key] === 'number') {
      const max =
        { m: (tool.modes?.length || 1) - 1, width: 16000, height: 16000, length: 128, speed: 100000, indent: 8 }[
          key
        ] ?? 100
      if (Number.isInteger(+v) && +v >= (key === 'm' ? 0 : 1) && +v <= max) out[key] = +v
    } else if (typeof d[key] === 'boolean') {
      if (typeof v === 'boolean') out[key] = v
    } else if (
      typeof v === 'string' &&
      {
        fg: /^#[a-f0-9]{6}$/i,
        bg: /^#[a-f0-9]{6}$/i,
        flags: /^[gimsuyd]{0,7}$/,
        sep: /^[,;\t]$/,
        unit: /^(ms|s|auto)$/,
        region: /^(all|west|asia)$/,
        ecc: /^[LMQH]$/,
      }[key]?.test(v)
    )
      out[key] = v
  }
  return out
}
export function loadHistory(tool) {
  try {
    return JSON.parse(localStorage.getItem('tao:params:' + tool.id)).map((row) => ({
      at: row.at,
      params: clean(tool, row.params),
    }))
  } catch {
    return []
  }
}
export function getOptions(tool) {
  let params = loadHistory(tool)[0]?.params
  try {
    const encoded = new URLSearchParams(location.hash.split('?')[1]).get('p')
    if (encoded) params = JSON.parse(encoded)
  } catch {}
  return { ...defaults(tool.id), ...fieldDefaults(tool), ...clean(tool, params) }
}
export function share(tool, o) {
  return location.href.split('#')[0] + '#' + tool.id + '?p=' + encodeURIComponent(JSON.stringify(clean(tool, o)))
}
export const fieldDefaults = (tool) => Object.fromEntries((tool.fields || []).map(([key, , v]) => [key, v]))
