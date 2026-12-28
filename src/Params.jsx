import React from 'react'
import {
  Check,
  ListTree,
  Minimize2,
  ArrowDownAZ,
  Quote,
  Text,
  CheckCheck,
  Search,
  FileCode,
  Coffee,
  FileCheck2,
  ChevronRight,
  SlidersHorizontal,
  FlaskConical,
} from 'lucide-react'
const templates = {
  订单号: 'TT-(\\d+)',
  电子邮箱: '([\\w.+-]+)@([\\w.-]+\\.[a-zA-Z]{2,})',
  手机号码: '1[3-9]\\d{9}',
  日期: '(\\d{4})-(\\d{2})-(\\d{2})',
  网址: 'https?://[^\\s]+',
}
export default function Params({ tool: { id, modes, fields, extra, accept }, o, change, sample }) {
  const { m } = o
  const bind = (k) => ({ value: o[k], onChange: (e) => change({ [k]: e.target.value }) })
  const input = (k, title, type = 'text', props = {}) => (
    <label>
      {title}
      <input className="field" type={type} {...bind(k)} {...props} />
    </label>
  )
  const select = (k, title, items) => (
    <label>
      {title}
      <select {...bind(k)}>
        {Object.entries(items).map(([k, t]) => (
          <option key={k} value={k}>
            {t}
          </option>
        ))}
      </select>
    </label>
  )
  const flag = (k, title) => (
    <label className="flag">
      <input type="checkbox" checked={o[k]} onChange={() => change({ [k]: !o[k] })} />
      {title}
    </label>
  )
  const presets = (k, values) => (
    <div className="presets">
      {values.map((x) => (
        <button key={x} aria-pressed={o[k] == x} onClick={() => change({ [k]: x })}>
          {x}
        </button>
      ))}
    </div>
  )
  const order = id === 'json' ? [0, 1, 5, 9, 6, 7, 8, 2, 3, 4] : modes?.map((_, i) => i)
  return (
    <section className="panel config" aria-label="处理设置">
      <div className="panelTop">
        <SlidersHorizontal />
        处理设置
      </div>
      <div className="params">
        {modes && (
          <>
            <div className="modeStrip">
              <small>
                {{
                  sql: 'SQL 方言',
                  hash: '摘要算法',
                  hmac: '签名算法',
                  resize: '输出格式',
                  compress: '输出格式',
                  qr: '二维码尺寸',
                  radix: '输入进制',
                  color: '配色方案',
                }[id] || '处理方式'}
              </small>
              {order.map((i) => {
                const I =
                  id === 'json'
                    ? [
                        ListTree,
                        Minimize2,
                        ArrowDownAZ,
                        Quote,
                        Text,
                        CheckCheck,
                        Search,
                        FileCode,
                        Coffee,
                        FileCheck2,
                      ][i]
                    : ChevronRight
                return (
                  <button
                    className="mode"
                    aria-pressed={m === i}
                    key={i}
                    onClick={() => change({ m: i, ...(id === 'date' ? { other: i ? '7' : '2026-01-31' } : {}) })}
                  >
                    <I />
                    {modes[i]}
                    <div className="space" />
                    {m === i && <Check />}
                  </button>
                )
              })}
            </div>
          </>
        )}
        {fields
          ?.filter(
            ([key]) =>
              !(
                (id === 'pdfsplit' && !m) ||
                (id === 'giflab' && (!m || (key === 'height' && m !== 2))) ||
                (id === 'rename' && ((m === 2 && key === 'other') || (m === 1 && key === 'amount'))) ||
                (id === 'picformat' && (!m || (m !== 1 && key === 'bg')))
              ),
          )
          .map(([key, title, v]) => (
            <React.Fragment key={key}>
              {input(
                key,
                title,
                typeof v === 'number' ? 'number' : ['fg', 'bg'].includes(key) ? 'color' : 'text',
                typeof v === 'number' ? { min: 1 } : { maxLength: 160 },
              )}
            </React.Fragment>
          ))}
        {extra && (
          <p className="localHint">
            离线可用 · {accept ? '文件只在本机处理，原件保持不变。' : '直接粘贴内容，或导入 UTF-8 文本。'}
          </p>
        )}
        {id === 'json' && m === 9 && (
          <p>在输入栏切换数据与规则。支持 Draft-07、2019-09 和 2020-12，规则仅在本地解析。</p>
        )}
        {id === 'json' && m === 6 && (
          <>
            {input('path', 'JSONPath')}
            <p>支持 $.tools[*].name、下标及属性名</p>
          </>
        )}
        {['json', 'js', 'css', 'xml', 'jwt', 'sql', 'csv'].includes(id) &&
          select('indent', '缩进', { 2: '2 个空格', 4: '4 个空格', 8: '8 个空格' })}
        {id === 'sql' && (
          <>
            {input('bind', '位置参数 ? · JSON 数组', 'text', { placeholder: '["Tao", 12]' })}
            {flag('execute', '预览 SELECT 结果')}
            <p>临时 SQLite 库无业务表。绑定使用 ? 占位符，展示首条查询。</p>
          </>
        )}
        {id === 'regex' && (
          <>
            <label>
              常用模板
              <select value={o.pattern} onChange={(e) => change({ pattern: e.target.value, flags: 'g' })}>
                <option value="">自定义</option>
                {Object.entries(templates).map(([k, v]) => (
                  <option key={k} value={v}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            {input('pattern', '正则表达式')}
            {input('flags', '匹配标志')}
            <p>
              g 全局　i 忽略大小写　m 多行
              <br />
              括号内为捕获组，编号从 1 开始。
            </p>
          </>
        )}
        {id === 'base64' && !m && flag('safe64', 'URL 安全编码')}
        {id === 'base64' && (
          <p>
            {m
              ? '支持纯 Base64、Base64URL 和 Data URL。粘贴编码或导入文本文件，可还原 Excel、文档、图片等。'
              : '导入原文件后，复制完整编码或下载 TXT。纯 Base64 不包含原文件名。'}
          </p>
        )}
        {['lines', 'diff'].includes(id) && (
          <>
            {flag('lower', '忽略大小写')}
            {flag('spaces', id === 'lines' ? '去重忽略首尾空格' : '忽略横向空白')}
          </>
        )}
        {id === 'radix' && flag('lower', '十六进制小写')}
        {id === 'case' && flag('byLine', '逐行转换')}
        {id === 'csv' && select('sep', '分隔符', { ',': '逗号', ';': '分号', '\t': '制表符' })}
        {id === 'count' && input('speed', '阅读速度 · 字符 / 分钟', 'number', { min: 1 })}
        {id === 'timestamp' && !m && select('unit', '输入单位', { auto: '自动识别', s: '秒', ms: '毫秒' })}
        {['timestamp', 'zone'].includes(id) && (
          <>
            {select('region', '时区组合', { all: '全球 8 城 / 时区', asia: '亚太与 UTC', west: '欧美与 UTC' })}
            {flag('clock', '12 小时制')}
          </>
        )}
        {['date', 'timestamp', 'zone'].includes(id) && flag('slash', '斜杠日期格式')}
        {id === 'date' && input('other', m ? '增减天数' : '结束日期', m ? 'number' : 'date')}
        {id === 'hmac' && input('other', '密钥 · 不保存', 'password', { autoComplete: 'off' })}
        {['hash', 'hmac'].includes(id) && flag('upper', '大写十六进制')}
        {id === 'password' && (
          <>
            {input('length', '密码长度', 'number', { min: 4, max: 128 })}
            {presets('length', [12, 20, 32, 64])}
            {['小写字母', '大写字母', '数字', '特殊字符'].map((name, i) => (
              <label key={i} className="flag">
                <input
                  type="checkbox"
                  checked={o.types[i]}
                  onChange={() => change({ types: o.types.map((x, j) => (j === i ? !x : x)) })}
                />
                {name}
              </label>
            ))}
          </>
        )}
        {['uuid', 'password'].includes(id) && (
          <>
            {input('amount', '生成数量', 'number', { min: 1, max: 100 })}
            {presets('amount', [1, 5, 20, 100])}
          </>
        )}
        {id === 'qr' && (
          <>
            {input('fg', '前景色', 'color')}
            {input('bg', '背景色', 'color')}
            {select('ecc', '纠错等级', { L: 'L · 7%', M: 'M · 15%', Q: 'Q · 25%', H: 'H · 30%' })}
          </>
        )}
        {id === 'resize' && (
          <>
            {input('width', '宽度 · 按原比例缩放', 'number', { min: 1, max: 16000 })}
            {presets('width', [320, 800, 1280, 1920])}
          </>
        )}
        {(id === 'compress' || (id === 'resize' && m !== 0)) &&
          input('quality', '图片质量 · ' + o.quality + '%', 'range', { min: 1, max: 100 })}
        {id === 'jwt' && <p>仅解析声明，未校验签名。请在受信环境核对签名、有效期与受众。</p>}
      </div>
      <button className="secondary example" onClick={sample}>
        <FlaskConical />
        载入示例
      </button>
    </section>
  )
}
