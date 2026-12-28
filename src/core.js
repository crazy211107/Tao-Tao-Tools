// 输入只在本地 Worker 内处理，不写入存储。
const encode = (s) => new TextEncoder().encode(s)
const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
export function to64(s) {
  const bytes = typeof s === 'string' ? encode(s) : s
  let b = ''
  for (let i = 0; i < bytes.length; i += 16384) b += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(b)
}
function from64(s) {
  const bytes = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}
export function dateValue(s) {
  const value = s.trim()
  const parts = value.match(
    /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d{1,3})?)?(Z|[+-]\d\d:?\d\d)?)?$/i,
  )
  if (!parts) throw Error('请使用 YYYY-MM-DD 或 YYYY-MM-DD HH:mm:ss 格式')
  const day = new Date(parts[1] + '-' + parts[2] + '-' + parts[3] + 'T00:00:00Z')
  const d = new Date(parts[4] ? value.replace(' ', 'T') : value + 'T00:00:00')
  if (!Number.isFinite(+d) || +parts[4] > 23 || day.toISOString().slice(0, 10) !== value.slice(0, 10))
    throw Error('日期或时间无效')
  return d
}
export function dateInfo(d) {
  if (!Number.isFinite(+d)) throw Error('时间超出可表示范围')
  return [
    '本地时间    ' +
      d.toLocaleString('sv-SE', { hour12: false }) +
      '  (' +
      Intl.DateTimeFormat().resolvedOptions().timeZone +
      ')',
    'UTC         ' + d.toISOString(),
    '时间戳（秒）     ' + Math.floor(+d / 1000),
    '时间戳（毫秒）   ' + +d,
  ].join('\n\n')
}
function randomInt(n) {
  const a = new Uint32Array(1),
    limit = 2 ** 32 - (2 ** 32 % n)
  do {
    crypto.getRandomValues(a)
  } while (a[0] >= limit)
  return a[0] % n
}
function password(len, types) {
  const choices = [
    'abcdefghijklmnopqrstuvwxyz',
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    '0123456789',
    '!@#$%^&*()-_=+[]{}:,.?',
  ].filter((_, i) => types[i])
  if (!choices.length) throw Error('请至少选一种字符')
  const all = choices.join(''),
    out = choices.map((c) => c[randomInt(c.length)])
  while (out.length < len) out.push(all[randomInt(all.length)])
  for (let i = out.length - 1; i > 0; i--) {
    const k = randomInt(i + 1)
    ;[out[i], out[k]] = [out[k], out[i]]
  }
  return out.join('')
}
const pretty = (x, n = 2) => JSON.stringify(x, null, n)
function sortKeys(x) {
  if (x && typeof x === 'object' && !x.isLosslessNumber) {
    if (Array.isArray(x)) return x.map(sortKeys)
    return Object.fromEntries(
      Object.keys(x)
        .sort()
        .map((k) => [k, sortKeys(x[k])]),
    )
  }
  return x
}
export async function calculate({ id, s = '', m = 0, o = {}, bytes }) {
  const n = Number(o.indent || 2),
    v = s.trim(),
    b = o.other || ''
  switch (id) {
    case 'json': {
      const { parse, stringify } = await import('lossless-json')
      if (m === 3) return JSON.stringify(s)
      if (m === 4) {
        const raw = JSON.parse(s)
        if (typeof raw !== 'string') throw Error('请输入带外层引号的 JSON 字符串')
        return raw
      }
      const data = parse(s)
      return stringify(m === 2 ? sortKeys(data) : data, null, m === 1 ? 0 : n)
    }
    case 'timestamp': {
      if (m) return dateInfo(dateValue(v))
      if (!/^-?\d+(?:\.\d+)?$/.test(v)) throw Error('请输入有效时间戳')
      const unit = o.unit || 'auto'
      const ms = unit === 'ms' || (unit === 'auto' && v.replace('-', '').split('.')[0].length > 10)
      return dateInfo(new Date(Number(v) * (ms ? 1 : 1000)))
    }
    case 'base64':
      return m ? from64(v) : to64(s)
    case 'url':
      return [encodeURIComponent, decodeURIComponent, encodeURI, decodeURI][m](s)
    case 'regex': {
      const flags = o.flags || ''
      if (!o.pattern) throw Error('请输入正则表达式')
      const re = new RegExp(o.pattern, flags),
        matches = []
      // matchAll 会为零长度匹配推进索引。
      const items = re.global ? s.matchAll(re) : [re.exec(s)].filter(Boolean)
      for (const item of items) {
        if (matches.length === 800) throw Error('匹配超过 800 项，请缩小输入范围')
        matches.push({ index: item.index, value: item[0], groups: item.slice(1) })
      }
      return { matches, text: matches.map((a) => a.value).join('\n') }
    }
    case 'diff': {
      const { diffLines, diffChars, diffWordsWithSpace } = await import('diff')
      const norm = (x) => (o.spaces ? x.replace(/[^\S\r\n]+/g, '') : x)
      const changes = [diffLines, diffChars, diffWordsWithSpace][m](norm(s), norm(b), {
        ignoreCase: o.lower,
        timeout: 1100,
        maxEditLength: 12000,
        ignoreNewlineAtEof: true,
      })
      if (!changes) throw Error('差异过大，请减少输入长度')
      return { changes, text: changes.map((c) => (c.added ? '+ ' : c.removed ? '- ' : '  ') + c.value).join('\n') }
    }
    case 'sql': {
      const { format } = await import('sql-formatter')
      return format(s, {
        language: ['sql', 'mysql', 'postgresql', 'sqlite', 'transactsql'][m],
        tabWidth: n,
        keywordCase: 'upper',
        // The workbench binds positional placeholders even in the T-SQL formatter.
        ...(m === 4 && o.params?.length ? { paramTypes: { positional: true } } : {}),
        params: o.params,
      })
    }
    case 'qr': {
      const { default: qr } = await import('qrcode')
      const img = await qr.toString(s, {
        type: 'svg',
        margin: 4,
        width: [256, 512, 1024][m],
        errorCorrectionLevel: o.ecc || 'M',
        color: { dark: o.fg || '#102331', light: o.bg || '#ffffff' },
      })
      return { text: img, src: 'data:image/svg+xml;base64,' + to64(img) }
    }
    case 'color': {
      const { colord } = await import('colord')
      const color = colord(v)
      if (!color.isValid()) throw Error('请输入有效的 HEX、RGB 或 HSL 颜色')
      return {
        swatch: color.toHex(),
        text: [color.toHex().toUpperCase(), color.toRgbString(), color.toHslString()].join('\n\n'),
      }
    }
    case 'uuid':
    case 'password': {
      const amount = Number(o.amount ?? 1),
        length = Number(o.length ?? 20)
      if (!Number.isInteger(amount) || amount < 1 || amount > 100) throw Error('数量需为 1 至 100 的整数')
      if (!Number.isInteger(length) || length < 4 || length > 128) throw Error('长度需为 4 至 128 的整数')
      return Array.from({ length: amount }, () => {
        if (id === 'password') return password(length, o.types ?? [true, true, true, true])
        const u = crypto.randomUUID()
        return m === 1 ? u.toUpperCase() : m === 2 ? u.replaceAll('-', '') : u
      }).join('\n')
    }
    case 'hash': {
      if (m === 3) {
        const { md5 } = await import('js-md5')
        return md5(bytes || s)
      }
      return hex(await crypto.subtle.digest(['SHA-256', 'SHA-512', 'SHA-1'][m], bytes || encode(s)))
    }
    case 'hmac': {
      if (!b) throw Error('请填写密钥')
      const key = await crypto.subtle.importKey(
        'raw',
        encode(b),
        { name: 'HMAC', hash: m ? 'SHA-512' : 'SHA-256' },
        false,
        ['sign'],
      )
      return hex(await crypto.subtle.sign('HMAC', key, bytes || encode(s)))
    }
    case 'js':
    case 'css': {
      const { format } = await import('prettier/standalone')
      const plugins =
        id === 'js'
          ? [
              m ? await import('prettier/plugins/typescript') : await import('prettier/plugins/babel'),
              await import('prettier/plugins/estree'),
            ]
          : [await import('prettier/plugins/postcss')]
      return format(s, {
        parser: (id === 'js' ? ['babel', 'typescript'] : ['css', 'scss', 'less'])[m],
        plugins,
        tabWidth: n,
      })
    }
    case 'xml': {
      const { default: format } = await import('xml-formatter')
      return format(s, {
        indentation: m ? '' : ' '.repeat(n),
        lineSeparator: m ? '' : '\n',
        collapseContent: true,
        strictMode: true,
      })
    }
    case 'jwt': {
      const parts = v.split('.')
      if (parts.length !== 3) throw Error('JWT 应由以点号分隔的三段组成')
      const { parse, stringify } = await import('lossless-json')
      return stringify({ header: parse(from64(parts[0])), payload: parse(from64(parts[1])) }, null, n)
    }
    case 'unicode':
      return m
        ? s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
        : s
            .split('')
            .map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
            .join('')
    case 'html': {
      const map = { '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": 'apos' }
      return m
        ? s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g, (_, k) =>
            k.startsWith('#')
              ? String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1)))
              : Object.keys(map).find((a) => map[a] === k),
          )
        : s.replace(/[&<>"']/g, (c) => '&' + map[c] + ';')
    }
    case 'radix': {
      const unsigned = v.replace(/^[+-]/, '')
      if (![/^\d+$/, /^[a-f0-9]+$/i, /^[0-7]+$/, /^[01]+$/][m].test(unsigned))
        throw Error('请检查数字是否符合输入进制')
      const num = BigInt(['', '0x', '0o', '0b'][m] + unsigned) * (v.startsWith('-') ? -1n : 1n)
      return [2, 8, 10, 16].map((i) => i + ' 进制    ' + num.toString(i).toUpperCase()).join('\n\n')
    }
    case 'count':
      return [
        '字符数    ' + Array.from(s).length,
        '非空白字符    ' + Array.from(s.replace(/\s/g, '')).length,
        '汉字    ' + (s.match(/\p{Script=Han}/gu) || []).length,
        '英文单词    ' + (s.match(/[a-zA-Z]+/g) || []).length,
        '行数    ' + (s ? s.split(/\r?\n/).length : 0),
        'UTF-8 字节数    ' + encode(s).length,
      ].join('\n\n')
    case 'lines': {
      const a = s.split(/\r?\n/),
        seen = new Set()
      return [
        () =>
          a.filter((line) => {
            let key = o.spaces ? line.trim() : line
            if (o.lower) key = key.toLowerCase()
            if (seen.has(key)) return false
            seen.add(key)
            return true
          }),
        () => a.filter((x) => x.trim()),
        () => a.map((x) => x.trim()),
        () => a.sort((x, y) => x.localeCompare(y, 'zh-CN')),
        () => a.sort((x, y) => y.localeCompare(x, 'zh-CN')),
        () => a.reverse(),
      ]
        [m]()
        .join('\n')
    }
    case 'case': {
      const a = s
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean)
      return !m
        ? s.toUpperCase()
        : m === 1
          ? s.toLowerCase()
          : m >= 4
            ? a.join(m === 4 ? '_' : '-')
            : a.map((w, i) => (!i && m === 2 ? w : w[0].toUpperCase() + w.slice(1))).join('')
    }
    case 'markdown': {
      const { marked } = await import('marked')
      return { text: marked.parse(s), markdown: !m }
    }
    case 'csv': {
      const { default: csv } = await import('papaparse')
      if (m) {
        const { parse } = await import('lossless-json')
        const data = parse(s)
        if (
          !Array.isArray(data) ||
          !data.length ||
          data.some((r) => !r || r.isLosslessNumber === true || typeof r !== 'object' || Array.isArray(r))
        )
          throw Error('请使用非空 JSON 对象数组')
        return csv.unparse(data, {
          escapeFormulae: true,
          delimiter: o.sep || ',',
          columns: [...new Set(data.flatMap(Object.keys))],
        })
      }
      const data = csv.parse(s, { header: true, skipEmptyLines: true, delimiter: o.sep || ',' })
      if (data.errors.length) throw Error(data.errors[0].message)
      if (!data.data.length) throw Error('未找到数据行')
      return pretty(data.data, n)
    }
    case 'date': {
      const day = (x) => {
        if (!/^\d{4}-\d\d-\d\d$/.test(x)) throw Error('请填写日期')
        return +dateValue(x + 'T00:00:00Z')
      }
      if (!m) return (day(b) - day(v)) / 86400000 + ' 天'
      if (!/^-?\d+$/.test(b)) throw Error('请输入整数天数')
      const target = new Date(day(v) + Number(b) * 86400000)
      if (!(target.getUTCFullYear() >= 0 && target.getUTCFullYear() <= 9999)) throw Error('超出有效日期范围')
      return target.toISOString().slice(0, 10)
    }
    case 'zone': {
      const d = dateValue(v)
      return [
        'UTC',
        'Asia/Shanghai',
        'Asia/Tokyo',
        'Australia/Sydney',
        'Europe/London',
        'Europe/Paris',
        'America/New_York',
        'America/Los_Angeles',
      ]
        .map((zone) => zone.padEnd(22) + d.toLocaleString('sv-SE', { timeZone: zone }))
        .join('\n\n')
    }
    default:
      throw Error('不支持此操作')
  }
}
