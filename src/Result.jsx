import React, { useState, useEffect } from 'react'
import { parse, stringify, isLosslessNumber } from 'lossless-json'
import DOMPurify from 'dompurify'
import { TriangleAlert, ScanText, Copy } from 'lucide-react'
import { copy } from './helpers'
import { exampleText } from './examples'

export function Preview({ file }) {
  const [url, assign] = useState('')
  useEffect(() => {
    const u = URL.createObjectURL(file)
    assign(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return <img className="picture" src={url || undefined} alt="本地预览" />
}
function Node({ name, value, path, edit }) {
  if (value !== null && typeof value === 'object' && !isLosslessNumber(value)) {
    const items = Object.entries(value)
    return (
      <details open={path.length < 3}>
        <summary>
          {name} · {Array.isArray(value) ? '数组' : '对象'} ({items.length})
        </summary>
        {items.slice(0, 100).map(([k, v]) => (
          <Node key={k} name={k} value={v} path={[...path, k]} edit={edit} />
        ))}
        {items.length > 100 && <small>本层预览前 100 项</small>}
      </details>
    )
  }
  return (
    <label className="leaf">
      {name}
      <input
        className="field"
        aria-label={name}
        defaultValue={stringify(value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          if (e.target.value !== stringify(value) && !edit(path, e.target.value)) e.target.value = stringify(value)
        }}
      />
    </label>
  )
}
function Tree({ s, set, notify }) {
  const root = parse(s)
  function edit(path, raw) {
    try {
      const next = parse(raw)
      if (!path.length) set(stringify(next, null, 2))
      else {
        const parent = path.slice(0, -1).reduce((x, k) => x[k], root)
        parent[path.at(-1)] = next
        set(stringify(root, null, 2))
      }
      return true
    } catch {
      notify('请输入合法的 JSON 值，字符串需加双引号')
      return false
    }
  }
  return (
    <div className="tree">
      <p>修改叶值后按 Enter 应用，字符串保留双引号。</p>
      <Node value={root} path={[]} name="$" edit={edit} />
    </div>
  )
}
export function Code({ text, html, wrap }) {
  const t = text.slice(0, 60000)
  return (
    <>
      {text.length > t.length && <small>仅预览前 60,000 个字符，下载可获取完整结果</small>}
      <div className={wrap ? 'code wrap' : 'code'}>
        <pre aria-hidden="true">
          {Array.from({ length: wrap ? 0 : t.split('\n').length }, (_, i) => i + 1).join('\n')}
        </pre>
        {html ? <pre className="syntax" dangerouslySetInnerHTML={{ __html: html }} /> : <pre>{t}</pre>}
      </div>
    </>
  )
}
export default function Result({ locate, data, tool, sample, id, m, s, set, notify, view, choose }) {
  if (!data)
    return (
      <div className="blank demo">
        <ScanText />
        <h3>{tool.name}</h3>
        <p>{tool.desc}</p>
        {tool.sample && <pre>{exampleText(tool, m).slice(0, 150)}</pre>}
        <button className="secondary" onClick={sample}>
          试用示例
        </button>
      </div>
    )
  if (data.error)
    return (
      <div className="problem" role="alert">
        <TriangleAlert />
        {data.error}
      </div>
    )
  if (data.issues)
    return (
      <div className="resBody schemaReport">
        <div className={'note ' + (data.invalid ? 'invalid' : '')}>{data.note}</div>
        {data.issues.map((x, i) => (
          <button key={i} disabled={!locate} onClick={() => locate(x)}>
            <b>{x.path}</b>
            <span>{x.message}</span>
            <small>{x.rule}</small>
          </button>
        ))}
        {!data.invalid && <Code text={data.text} html={data.html} />}
      </div>
    )
  const { text, table, dates, palette, list } = data
  const tree =
    id === 'json' &&
    [0, 1, 2, 5].includes(m) &&
    s === data.treeSource &&
    s.length < 16000 &&
    !data.input &&
    s.length > 0 &&
    s.split(/[\[{]/).length < 500
  const preview = list || table || dates || data.markdown || data.src || data.matches || data.changes
  const modes = tree
    ? ['代码', '树形编辑']
    : preview
      ? [list ? '逐项复制' : table ? '表格' : dates ? '时间线' : '预览', data.src ? 'SVG 源码' : '文本']
      : []
  return (
    <>
      {modes.length > 0 && (
        <div className="switcher">
          {modes.map((label, i) => (
            <button key={label} aria-pressed={view === i} onClick={() => choose(i)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="resBody">
        {data.note && <div className="note">{data.note}</div>}
        {data.image ? (
          <>
            <Preview file={data.blob} />
            <p className="note">{text}</p>
          </>
        ) : tree && view === 1 ? (
          <Tree s={s} set={set} notify={notify} />
        ) : preview && !view ? (
          list ? (
            <div className="generated">
              {list.map((x, i) => (
                <button key={i} title="复制此项" onClick={() => copy(x, notify)}>
                  <small>{i + 1}</small>
                  <code>{x}</code>
                  <Copy />
                </button>
              ))}
            </div>
          ) : table ? (
            <>
              <small>{table.total} 行 · 最多预览 200 行 / 40 列</small>
              <table>
                <thead>
                  <tr>
                    {table.columns.slice(0, 40).map((c, i) => (
                      <th key={i}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((r, i) => (
                    <tr key={i}>
                      {r.slice(0, 40).map((v, j) => (
                        <td key={j}>{String(v).slice(0, 500)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : dates ? (
            <>
              <pre className="timeReadout">{data.summary}</pre>
              <div className="zoneCards">
                {dates.map(([name, v]) => (
                  <div key={name} className="timeline">
                    <small>{name}</small>
                    {v}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <Rich data={data} m={m} />
          )
        ) : (
          <>
            {palette && (
              <div className="palette">
                {palette.map((v, i) => (
                  <button key={i} title={'复制 ' + v} onClick={() => copy(v, notify)}>
                    <span style={{ background: v }} />
                    <b>{v}</b>
                  </button>
                ))}
              </div>
            )}
            <Code text={text} html={data.html} wrap={!data.html && text.length < 4000} />
          </>
        )}
      </div>
    </>
  )
}
function Rich({ data, m }) {
  if (data.text.length > 120000 || data.changes?.length > 3000 || data.source?.length > 120000)
    return (
      <>
        <p>内容较长，改为文本预览</p>
        <Code text={data.text} />
      </>
    )
  if (data.src)
    return (
      <div className="qrcode">
        <img src={data.src} alt="生成的二维码" />
      </div>
    )
  if (data.matches) {
    const { matches, source } = data
    let i = 0
    return (
      <div className="matches">
        <p>共匹配 {matches.length} 项</p>
        <pre>
          {matches.map(({ index, value }, k) => {
            const part = source.slice(i, index)
            i = index + value.length
            return (
              <React.Fragment key={k}>
                {part}
                <mark>{value || '∅'}</mark>
              </React.Fragment>
            )
          })}
          {source.slice(i)}
        </pre>
        {matches.map(({ index, value, groups }, k) => (
          <div className="match" key={k}>
            <small>
              #{k + 1} · 位置 {index}
            </small>{' '}
            {value} {groups.length > 0 && <small>捕获组 {JSON.stringify(groups)}</small>}
          </div>
        ))}
      </div>
    )
  }
  if (data.changes)
    return (
      <>
        <div className="legend">
          <span className="removed">删除</span>
          <span className="added">新增</span>
          {data.changes.every((c) => !c.added && !c.removed) && '内容相同'}
        </div>
        <pre>
          {data.changes.map((c, i) => (
            <span key={i} className={(c.removed ? 'removed' : c.added ? 'added' : '') + (!m ? ' rowDiff' : '')}>
              {c.value}
            </span>
          ))}
        </pre>
      </>
    )
  if (data.markdown) {
    // 预览禁止远程资源、样式、可交互 HTML 和脚本。源码仅作纯文本展示。
    const html = DOMPurify.sanitize(data.text, {
      ALLOWED_TAGS: [
        'p',
        'strong',
        'em',
        'code',
        'blockquote',
        'pre',
        'ul',
        'ol',
        'li',
        'table',
        'thead',
        'tr',
        'tbody',
        'th',
        'td',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'hr',
        'br',
        'del',
        's',
        'a',
        'b',
        'i',
      ],
      ALLOWED_ATTR: [],
    })
    return html.trim() ? (
      <div className="md" dangerouslySetInnerHTML={{ __html: html }} />
    ) : (
      <p className="md">过滤外部内容后没有可显示的文本。</p>
    )
  }

  return null
}
