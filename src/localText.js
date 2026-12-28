import Papa from 'papaparse'
import width from 'string-width'
const requireValue = (test, message) => {
  if (!test) throw Error(message)
}
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,?!/-'
const codes =
  '.- -... -.-. -.. . ..-. --. .... .. .--- -.- .-.. -- -. --- .--. --.- .-. ... - ..- ...- .-- -..- -.-- --.. ----- .---- ..--- ...-- ....- ..... -.... --... ---.. ----. .-.-.- --..-- ..--.. -.-.-- -..-. -....-'.split(
    ' ',
  )
function morse(s, decode) {
  return s
    .trim()
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .split(decode ? /\s*\/\s*/ : /\s+/)
        .map((word) =>
          (decode ? word.trim().split(/\s+/) : Array.from(word.toUpperCase()))
            .map((c) => {
              const out = decode ? alphabet[codes.indexOf(c)] : codes[alphabet.indexOf(c)]
              requireValue(out, '无法识别 ' + c + '，支持 A–Z、数字、.,?!/-，电码单词之间用 / 分隔')
              return out
            })
            .join(decode ? '' : ' '),
        )
        .join(decode ? ' ' : ' / '),
    )
    .join('\n')
}
export function amount(line, small = false) {
  const match = /^(-?)(\d{1,16})(?:\.(\d{1,2}))?$/.exec(line.trim())
  requireValue(match, '请输入最多 16 位整数和 2 位小数，每行一个数字')
  const [, sign, raw, f = ''] = match,
    n = raw.replace(/^0+(?=\d)/, ''),
    digits = small ? '零一二三四五六七八九' : '零壹贰叁肆伍陆柒捌玖'
  let out = '',
    pending = false
  for (let i = 0; i < n.length; ) {
    const len = ((n.length - i - 1) % 4) + 1,
      group = n.slice(i, i + len),
      power = (n.length - i - len) / 4
    i += len
    if (+group === 0) {
      pending = true
      continue
    }
    if (out && (pending || +group < 1000)) out += '零'
    pending = false
    for (let j = 0; j < len; j++) {
      const v = +group[j]
      if (!v) {
        pending = true
        continue
      }
      if (pending && j > 0 && +group.slice(0, j) > 0) out += '零'
      pending = false
      out += digits[v] + (small ? ' 十百千' : ' 拾佰仟')[len - j - 1].trim()
    }
    pending = false
    out += ' 万亿兆'[power].trim()
  }
  out = (sign && (+n || +f) ? '负' : '') + (out || '零')
  if (small)
    return out.replace(/^(-|负)?一十/, '$1十') + (f ? '点' + Array.from(f, (x) => digits[+x]).join('') : '')
  const [j, k] = (f + '00').split('').map(Number)
  return out + '元' + (!j && !k ? '整' : (j ? digits[j] + '角' : +n ? '零' : '') + (k ? digits[k] + '分' : ''))
}
const statuses = [
  [100, 'Continue', '继续请求'],
  [101, 'Switching Protocols', '切换协议'],
  [200, 'OK', '请求成功'],
  [201, 'Created', '已创建'],
  [202, 'Accepted', '已受理'],
  [204, 'No Content', '成功，无响应正文'],
  [206, 'Partial Content', '部分内容'],
  [301, 'Moved Permanently', '永久重定向'],
  [302, 'Found', '临时重定向'],
  [303, 'See Other', '查看其他资源'],
  [304, 'Not Modified', '使用缓存'],
  [307, 'Temporary Redirect', '临时重定向，保留方法'],
  [308, 'Permanent Redirect', '永久重定向，保留方法'],
  [400, 'Bad Request', '请求有误'],
  [401, 'Unauthorized', '需要认证'],
  [403, 'Forbidden', '拒绝访问'],
  [404, 'Not Found', '资源未找到'],
  [405, 'Method Not Allowed', '方法不允许'],
  [408, 'Request Timeout', '请求超时'],
  [409, 'Conflict', '状态冲突'],
  [410, 'Gone', '资源已移除'],
  [413, 'Content Too Large', '请求体过大'],
  [415, 'Unsupported Media Type', '不支持的媒体类型'],
  [416, 'Range Not Satisfiable', '请求范围无效'],
  [418, 'Unused', '保留状态码'],
  [422, 'Unprocessable Content', '内容无法处理'],
  [429, 'Too Many Requests', '请求过多'],
  [500, 'Internal Server Error', '服务器内部错误'],
  [501, 'Not Implemented', '未实现'],
  [502, 'Bad Gateway', '网关错误'],
  [503, 'Service Unavailable', '服务不可用'],
  [504, 'Gateway Timeout', '网关超时'],
  [505, 'HTTP Version Not Supported', '不支持的协议版本'],
]
export function table(columns, rows) {
  return {
    table: { columns, rows: rows.slice(0, 200), total: rows.length },
    text: [columns, ...rows].map((r) => r.join('\t')).join('\n'),
    ext: 'tsv',
  }
}
function ascii(s, m) {
  const { data, errors } = Papa.parse(s, { delimiter: m ? '\t' : ',', skipEmptyLines: true })
  requireValue(
    !errors.length &&
      data.length &&
      data.length <= 2000 &&
      data[0].length <= 60 &&
      data.every((r) => r.length === data[0].length),
    '请检查引号、分隔符和列数，最多 2000 行、60 列',
  )
  const rows = data.map((r) => r.map((c) => c.replace(/[\n\r\t]/g, ' ')))
  const sizes = rows[0].map((_, i) => Math.max(...rows.map((r) => width(r[i]))))
  requireValue(sizes.reduce((a, b) => a + b, 0) * rows.length <= 2000000, '展开后表格过大，请拆分数据')
  const border = '+' + sizes.map((n) => '-'.repeat(n + 2)).join('+') + '+'
  const lines = rows.map((r) => '| ' + r.map((c, i) => c + ' '.repeat(sizes[i] - width(c))).join(' | ') + ' |')
  return [border, lines[0], border, ...lines.slice(1), ...(lines.length > 1 ? [border] : [])].join('\n')
}
export async function textJob(id, s, o) {
  const m = o.m || 0
  requireValue(s.trim() || (id === 'hextext' && !m), '请输入内容或载入示例')
  requireValue(s.length <= 500000, '请将单份输入限制在 50 万字符内')
  switch (id) {
    case 'rmb':
      return {
        text: s
          .trim()
          .split(/\r?\n/)
          .map((l, i) => {
            try {
              return amount(l, m)
            } catch (e) {
              throw Error('第 ' + (i + 1) + ' 行，' + e.message)
            }
          })
          .join('\n'),
      }
    case 'morse':
      return { text: morse(s, m) }
    case 'hextext': {
      if (!m)
        return { text: Array.from(new TextEncoder().encode(s), (x) => x.toString(16).padStart(2, '0')).join(' ') }
      const h = s.replace(/(?:0x|\\x|\s)/gi, '')
      requireValue(/^(?:[\da-f]{2})+$/i.test(h), '每个字节需要两位十六进制数')
      try {
        return {
          text: new TextDecoder('utf-8', { fatal: true }).decode(
            Uint8Array.from(h.match(/../g), (b) => parseInt(b, 16)),
          ),
        }
      } catch {
        throw Error('这些字节无法按 UTF-8 解码')
      }
    }
    case 'pinyin': {
      requireValue(s.length <= 30000, '单份拼音转换最多 3 万字符')
      const { pinyin } = await import('pinyin-pro')
      return {
        text: s
          .split('\n')
          .map((line) =>
            pinyin(line, {
              toneType: m ? 'none' : 'symbol',
              pattern: m === 2 ? 'first' : 'pinyin',
              separator: m === 2 ? '' : ' ',
            }),
          )
          .join('\n'),
      }
    }
    case 'hant': {
      const { Converter } = await import('opencc-js')
      return { text: Converter({ from: ['cn', 't', 'cn', 'twp'][m], to: ['t', 'cn', 'twp', 'cn'][m] })(s) }
    }
    case 'asciitable':
      return { text: ascii(s, m) }
    case 'htmlfmt':
    case 'javafmt': {
      const java = id === 'javafmt'
      const { format } = await import('prettier/standalone')
      const plugin = java ? (await import('prettier-plugin-java')).default : await import('prettier/plugins/html')
      return {
        text: await format(s, {
          parser: java ? 'java' : 'html',
          plugins: [plugin],
          tabWidth: m === 1 ? 4 : 2,
          useTabs: m === 2,
        }),
        ext: java ? 'java' : 'html',
      }
    }
    case 'yaml': {
      const { stringify, parseDocument } = await import('yaml')
      if (m === 1) {
        const { parse, isLosslessNumber } = await import('lossless-json')
        const data = parse(s, (_, value) =>
          isLosslessNumber(value) ? (/^-?\d+$/.test(value.value) ? BigInt(value.value) : value.valueOf()) : value,
        )
        return { text: stringify(data), ext: 'yaml' }
      }
      const doc = parseDocument(s, { intAsBigInt: true })
      if (doc.errors.length || doc.warnings.length) throw doc.errors[0] || doc.warnings[0]
      if (m === 2) return { text: doc.toString(), ext: 'yaml' }
      const data = doc.toJS({ maxAliasCount: 40 })
      return {
        text: JSON.stringify(
          data,
          (_, v) => {
            if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : String(v)
            if (typeof v === 'number' && !Number.isFinite(v)) throw Error('JSON 不支持无穷或 NaN')
            return v
          },
          2,
        ),
        ext: 'json',
        note: '超出安全整数范围的整数将转为字符串。',
      }
    }
    case 'cron': {
      const { CronExpressionParser } = await import('cron-parser')
      const tz = [Intl.DateTimeFormat().resolvedOptions().timeZone, 'Asia/Shanghai', 'UTC', 'America/New_York'][m]
      const start = o.other ? new Date(o.other) : new Date()
      requireValue(
        !isNaN(start) && (!o.other || /(Z|[+-]\d\d:\d\d)$/i.test(o.other)),
        '起点示例 2026-01-01T00:00:00+08:00',
      )
      requireValue([5, 6].includes(s.trim().split(/\s+/).length), '请输入 5 段或带秒的 6 段 Cron 表达式')
      const expr = CronExpressionParser.parse(s.trim(), { tz, currentDate: start })
      const fmt = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'long', timeZone: tz })
      const dates = Array.from({ length: 10 }, (_, i) => [String(i + 1), fmt.format(expr.next().toDate())])
      return { dates, summary: tz + ' · 后续 10 次', text: dates.map((x) => x.join('\t')).join('\n') }
    }
    case 'ua': {
      const { default: Bowser } = await import('bowser')
      const data = Bowser.parse(s.trim())
      requireValue(data.browser.name || data.os.name, '无法识别，请粘贴 User-Agent 原文')
      return { text: JSON.stringify(data, null, 2), ext: 'json' }
    }
    case 'paintcode': {
      requireValue(s.length <= 60000, '着色仅支持 6 万字符以内')
      const language = ['js', 'java', 'json', 'xml', 'css', 'sql', 'python'][m]
      const { highlight } = await import('./syntax.js')
      const html = highlight(language, s)
      const body =
        '<!doctype html><meta charset="utf-8"><title>Code</title><style>pre{white-space:pre-wrap;background:#172432;color:#dbeaff;padding:2em;font:15px/1.65 monospace}.hljs-keyword,.hljs-attr,.hljs-tag{color:#ff9c76}.hljs-number,.hljs-title{color:#8bd2ff}.hljs-string{color:#abebb1}.hljs-comment{color:#92a7b5}</style><pre>' +
        html +
        '</pre>'
      return {
        text: s,
        html,
        blob: new Blob([body], { type: 'text/html' }),
        ext: 'html',
        note: '复制保留原文，下载包含样式的 HTML。',
      }
    }
    case 'httpcode': {
      const rows = statuses.filter((r) => m || r.join(' ').toLowerCase().includes(s.trim().toLowerCase()))
      requireValue(rows.length, '未匹配常用状态码，请尝试 404 或「网关」')
      return table(['状态码', '名称', '含义'], rows)
    }
    case 'entities': {
      const named = {
        '&': 'amp',
        '<': 'lt',
        '>': 'gt',
        '"': 'quot',
        "'": 'apos',
        '©': 'copy',
        '®': 'reg',
        '€': 'euro',
        '™': 'trade',
        '→': 'rarr',
        '∞': 'infin',
        '×': 'times',
        '÷': 'divide',
        ' ': 'nbsp',
        '£': 'pound',
        '¥': 'yen',
      }
      const chars = [...new Set(m ? Object.keys(named) : s)]
      requireValue(chars.length <= 5000, '请控制在 5000 个不同字符以内')
      return table(
        ['字符', '名称引用', '十进制', '十六进制', '码点'],
        chars.map((c) => {
          const n = c.codePointAt(0),
            h = n.toString(16).toUpperCase()
          return [
            JSON.stringify(c).slice(1, -1),
            named[c] ? '&' + named[c] + ';' : '—',
            '&#' + n + ';',
            '&#x' + h + ';',
            'U+' + h.padStart(4, '0'),
          ]
        }),
      )
    }
    case 'placeholder':
    case 'barcode':
      return (await import('./localPixels.js')).generate(id, s.trim(), o)
    default:
      throw Error('未找到此离线工具')
  }
}
