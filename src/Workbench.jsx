import { fieldDefaults } from './prefs'
import { exampleText } from './examples'
import { encodedLimit, rawLimit, restoreTypes } from './base64'
import Studio from './Studio'
import React, { useEffect, useState, useRef } from 'react'
import {
  FileText,
  CircleAlert,
  MoveHorizontal,
  ArrowRight,
  Workflow,
  History,
  Share2,
  ArrowLeft,
  SquarePen,
  Upload,
  Clipboard,
  Trash2,
  Copy,
  Download,
  SlidersHorizontal,
  CheckCircle2,
  FileInput,
  RefreshCw,
  Clock3,
  ShieldCheck,
  X,
  FlaskConical,
  ArrowLeftRight,
} from 'lucide-react'
import Params from './Params'
import Result, { Preview, Code } from './Result'
import { getOptions, defaults, clean, share, loadHistory, sampleOptions } from './prefs'
import { generator, isImage } from './kind'
import { copy, download } from './helpers'
import './work.css'

// Read the existing UTC result only. The clock represents the selected instant, not the device time.
function TimeFace({ dates }) {
  const label = dates?.find(([name]) => name === 'UTC')?.[1]
  const parts = label?.match(/(\d{1,2}):(\d{2}):(\d{2})(?:\s*([AP]M))?/i)
  if (!parts) return null
  const [, h, m, s] = parts
  return (
    <div className="timeFace" aria-hidden="true">
      <div className="dial">
        <small>UTC</small>
        {[((Number(h) % 12) + m / 60) * 30, (Number(m) + s / 60) * 6, s * 6].map((angle, i) => (
          <i key={i} style={{ transform: 'rotate(' + angle + 'deg)' }} />
        ))}
      </div>
      <b>{label}</b>
    </div>
  )
}

function save(r, name) {
  const url = URL.createObjectURL(r.blob || new Blob([r.text], { type: 'text/plain;charset=utf-8' }))
  download(url, r.filename || (name || 'result') + '.' + r.ext)
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
function makeWorker() {
  return new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
}

function useJobs(tool, o, s, files, revision, disabled, remember) {
  const [results, show] = useState([]),
    [busy, status] = useState(false)
  useEffect(() => {
    show([])
    status(false)
    const { id } = tool
    if (disabled || (!files.length && !generator(id) && !s && !(id === 'diff' && o.other))) return
    let worker,
      timeout,
      stopped = false,
      index = 0,
      size = 0,
      stored = false
    const total = tool.combine ? 1 : files.length || 1
    function finish(result) {
      if (stopped) return
      clearTimeout(timeout)
      const name = tool.combine ? id : files[index]?.name || id
      if (!result.error && !stored) {
        remember(o)
        stored = true
      }
      size += (result.text?.length || 0) + (result.blob?.size || 0)
      show((prev) => [...prev, { ...result, name }])
      index++
      if (index >= total || size > 60000000) {
        if (index < total)
          show((prev) => [...prev, { name: '批量上限', error: '结果总量已达上限，请分批导入剩余文件' }])
        status(false)
        worker?.terminate()
      } else submit()
    }
    function reset(message) {
      worker?.terminate()
      worker = null
      finish({ error: message })
    }
    function submit() {
      if (!worker) worker = makeWorker()
      worker.onmessage = (e) => finish(e.data)
      worker.onerror = (e) => {
        e.preventDefault()
        reset(e.message || '处理模块加载失败，请刷新后重试')
      }
      timeout = setTimeout(
        () => reset('处理超时，已停止计算。请检查表达式或缩小输入。'),
        id === 'regex' ? 2500 : 20000,
      )
      worker.postMessage({
        id,
        o,
        s,
        extra: tool.extra,
        inputKind: tool.accept,
        files: tool.combine ? files : undefined,
        file: files[index],
      })
    }
    const timer = setTimeout(() => {
      status(true)
      submit()
    }, 150)
    return () => {
      stopped = true
      clearTimeout(timer)
      clearTimeout(timeout)
      worker?.terminate()
    }
  }, [tool, o, s, files, revision, disabled])
  return { results, busy }
}

const CodeEditor = React.lazy(() => import('./CodeEditor'))
export default function Workbench({ tool, notify, icon, star, back, dark }) {
  const { id, name, desc } = tool,
    img = isImage(id),
    gen = generator(id)
  const [o, options] = useState(() => getOptions(tool)),
    [files, attach] = useState([]),
    [index, pick] = useState(0)
  const [s, set] = useState(() =>
    id === 'json' && [0, 9].includes(o.m)
      ? tool.sample
      : id === 'zone'
        ? new Date().toISOString()
        : id === 'timestamp'
          ? o.m
            ? new Date().toISOString()
            : String(Date.now())
          : id === 'color'
            ? tool.sample
            : '',
  )
  const [view, choose] = useState(0),
    [pane, open] = useState(1),
    [history, log] = useState(() => loadHistory(tool)),
    [revision, run] = useState(0),
    [disabled, stop] = useState(false),
    [packing, pack] = useState(false)
  const exampleActive = useRef(false),
    downloadName = useRef(),
    downloadType = useRef()
  const picker = useRef(),
    dialog = useRef(),
    archive = useRef(),
    gutter = useRef()
  const balanced = !['color', 'timestamp', 'zone', 'date', 'qr', 'password', 'uuid'].includes(id)
  const [ratio, resize] = useState(balanced ? 50 : 39)
  const drag = useRef(null)
  function split(n) {
    resize(Math.min(64, Math.max(36, Math.round(n))))
  }
  const { m } = o
  const schemaMode = id === 'json' && m === 9
  const [rules, editRules] = useState(false),
    [target, jump] = useState(null)
  const language = {
    json: 'json',
    sql: 'sql',
    js: m === 1 ? 'typescript' : 'javascript',
    css: ['css', 'scss', 'less', 'css'][m],
    xml: 'xml',
    markdown: 'markdown',
    csv: m ? 'json' : null,
  }[id]
  const [simple, plain] = useState(false)
  function locate(issue) {
    open(1)
    editRules(false)
    jump({ ...issue })
  }
  function importSchema(file) {
    if (!file) return
    if (file.size > 512000) return notify('规则文件请控制在 512 KB 以内')
    const w = makeWorker()
    w.onmessage = (e) => {
      w.terminate()
      if (e.data.error) return notify(e.data.error)
      change({ schema: e.data.raw })
      editRules(true)
    }
    w.postMessage({ schemaFile: file })
  }
  const storage = 'tao:params:' + id
  function record(rows) {
    log(rows)
    try {
      localStorage.setItem(storage, JSON.stringify(rows))
    } catch {}
  }
  function remember(o) {
    const params = clean(tool, o),
      key = JSON.stringify(params)
    if (key === JSON.stringify(history[0]?.params)) return
    record([{ at: Date.now(), params }, ...history.filter((r) => JSON.stringify(r.params) !== key)].slice(0, 12))
  }
  const { results, busy } = useJobs(tool, o, s, files, revision, disabled, remember)
  const current = results[index],
    ready = current && !current.error,
    source = files[index],
    text = files.length ? (current?.input ?? '') : s
  useEffect(() => () => archive.current?.terminate(), [])
  function change(values) {
    if (values.m != null) {
      editRules(false)
      if (exampleActive.current && !files.length && !tool.accept && !img && s === exampleText(tool, m))
        set(exampleText(tool, values.m))
      if (id === 'pdfedit' && exampleActive.current && !files.length && o.other === (m === 0 ? '3,1' : '2'))
        values = { ...values, other: values.m === 0 ? '3,1' : '2' }
    }
    options((v) => ({ ...v, ...values }))
    stop(false)
    choose(0)
  }
  function load(batch = []) {
    exampleActive.current = false
    attach(batch)
    pick(0)
    stop(false)
    choose(0)
  }
  function applyIdea(next) {
    const before = { s, o, files, index, disabled, view, rules, pane }
    function restore(v) {
      load(v.files)
      set(v.s)
      options(v.o)
      editRules(!!v.rules)
      open(v.pane ?? 2)
      pick(v.index || 0)
      choose(v.view || 0)
      stop(!!v.disabled)
      run((x) => x + 1)
    }
    restore(next)
    return () => restore(before)
  }
  function importFiles(list) {
    const f = Array.from(list)
    if (!f.length) return
    editRules(false)
    const limit = id === 'base64' && m ? encodedLimit : rawLimit
    if (f.length > 30 || f.some((x) => x.size > limit) || f.reduce((a, x) => a + x.size, 0) > 40 * 1024 * 1024)
      return notify('每批最多 30 个文件，单个 ' + limit / 1048576 + ' MB，合计 40 MB')
    set('')
    load(f)
  }
  async function sample() {
    if (tool.accept) {
      load()
      set('sample')
    } else if (img) {
      try {
        const res = await fetch(import.meta.env.BASE_URL + 'box.webp')
        if (!res.ok) throw Error()
        load([new File([await res.blob()], 'TaoTao.webp', { type: 'image/webp' })])
      } catch {
        return notify('本地示例加载失败')
      }
    } else {
      load()
      set(exampleText(tool, m))
    }
    exampleActive.current = true
    const next = { ...sampleOptions(id), ...fieldDefaults(tool), m }
    if (id === 'date' && m) next.other = '7'
    if (id === 'pdfedit') next.other = m === 0 ? '3,1' : '2'
    options(next)
    editRules(false)
    open(1)
    run((x) => x + 1)
  }
  function clear() {
    if (schemaMode && rules) {
      change({ schema: '' })
      return
    }
    set('')
    load()
    options({ ...o, other: '', bind: '', ...fieldDefaults(tool) })
    stop(true)
  }
  function zip() {
    pack(true)
    const w = (archive.current = makeWorker())
    const done = () => {
      pack(false)
      w.terminate()
    }
    w.onmessage = (e) => {
      done()
      if (e.data.error) return notify(e.data.error)
      save({ blob: e.data.zip, ext: 'zip' }, id)
    }
    w.onerror = () => {
      done()
      notify('打包失败，请分批下载')
    }
    w.postMessage({
      archive: results.map(({ blob, text, ext, name, filename, error }) => ({
        blob,
        text,
        ext,
        name,
        filename,
        error,
      })),
    })
  }
  // Sizeable pastes use the file path so multi-megabyte lines never enter the editor.
  function pasteEncoded(t) {
    if (id !== 'base64' || !m || t.length <= 60000) return false
    importFiles([new File([t], 'decoded.b64', { type: 'text/plain' })])
    return true
  }
  function saveResult() {
    if (!current.decoded)
      return save(
        current,
        current.name.endsWith('.' + current.ext) ? current.name.slice(0, -current.ext.length - 1) : current.name,
      )
    const base = downloadName.current.value.trim()
    const ext = downloadType.current.value
    if (!base || /[\\/:*?"<>|\x00-\x1f\u202a-\u202e]|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base))
      return notify('请填写有效的文件名，不含路径或特殊字符')
    const filename = base.toLowerCase().endsWith('.' + ext) ? base : base + '.' + ext
    save({ ...current, filename })
  }
  const update = (value) => {
    exampleActive.current = false
    set(value)
    stop(false)
  }
  const now = () => {
    load()
    set(
      id === 'timestamp' && !m
        ? String(o.unit === 's' ? Math.floor(Date.now() / 1000) : Date.now())
        : new Date().toISOString().slice(0, id === 'date' ? 10 : 24),
    )
  }
  const again = () => {
    stop(false)
    run((x) => x + 1)
  }
  async function copyResult() {
    if (!current.image) return copy(current.text, notify)
    try {
      const png = await new Promise((resolve, reject) => {
        const worker = makeWorker()
        worker.onmessage = ({ data }) => {
          worker.terminate()
          data.png ? resolve(data.png) : reject()
        }
        worker.onerror = () => {
          worker.terminate()
          reject()
        }
        worker.postMessage({ clipboard: current.blob })
      })
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      notify('图片已复制')
    } catch {
      notify('无法复制图片，请下载')
    }
  }
  return (
    <>
      <div className="detailTitle">
        <button className="icon" title="返回" onClick={back}>
          <ArrowLeft />
        </button>
        {icon}
        <div>
          <div className="line">
            <h2>{name}</h2>
            {star}
          </div>
          <p>{desc}</p>
        </div>
        <div className="space" />
        {!tool.extra && (
          <Studio
            id={id}
            name={name}
            apply={applyIdea}
            source={
              !files.length &&
              !rules &&
              [
                'json',
                'markdown',
                'css',
                'sql',
                'csv',
                'xml',
                'js',
                'count',
                'lines',
                'case',
                'unicode',
                'color',
                'html',
              ].includes(id) &&
              s.length <= 60000
                ? s
                : ''
            }
          />
        )}
        <button className="secondary" title="历史记录" onClick={() => dialog.current.showModal()}>
          <History />
          <span>历史记录</span>
        </button>
        <button className="secondary" title="分享参数" onClick={() => copy(share(tool, o), notify)}>
          <Share2 />
          <span>分享参数</span>
        </button>
      </div>
      <dialog className="popup" aria-label="参数历史" ref={dialog}>
        <section>
          <div className="line">
            <h2>参数历史</h2>
            <div className="space" />
            <button className="icon" title="关闭" onClick={() => dialog.current.close()}>
              <X />
            </button>
          </div>
          <p className="explain">仅恢复公开选项，不记录输入内容、文件或密钥。分享链接遵循相同规则。</p>
          {history.map(({ at, params }) => (
            <button
              className="historyRow"
              key={at}
              onClick={() => {
                change({ ...clean(tool, defaults(id)), ...params })
                dialog.current.close()
              }}
            >
              <b>{tool.modes?.[params.m] || name}</b>
              <small>{new Date(at).toLocaleString()}</small>
              <small>
                {Object.entries(params)
                  .filter(([k]) => k !== 'm')
                  .map(([k, v]) => k + ' = ' + v)
                  .join(' · ')}
              </small>
            </button>
          ))}
          {!history.length ? (
            <div className="blank">暂无成功记录</div>
          ) : (
            <button className="secondary" onClick={() => record([])}>
              清空历史
            </button>
          )}
        </section>
      </dialog>
      <div
        className={'workspace pane' + pane}
        data-tool={id}
        data-compact={ratio < 43 || ratio > 57 ? '' : undefined}
        style={{ '--ratio': ratio + '%' }}
      >
        <Params tool={tool} o={o} change={change} sample={sample} />
        <section
          className="panel inputPanel"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (!gen) importFiles(e.dataTransfer.files)
          }}
        >
          <div className="panelTop">
            <span className="panelMark" aria-hidden="true">
              <FileText />
            </span>
            {gen ? '生成器' : '输入'}
            <div className="space" />
            <input
              type="file"
              hidden
              multiple
              accept={
                tool.accept && tool.accept !== '*'
                  ? tool.accept
                  : img
                    ? 'image/webp,image/jpeg,image/png'
                    : undefined
              }
              ref={picker}
              onChange={(e) => {
                importFiles(e.target.files)
                e.target.value = ''
              }}
            />
            {!gen && (
              <button onClick={() => picker.current.click()}>
                <Upload />
                导入文件
              </button>
            )}
            {!img && !gen && !tool.accept && (
              <button
                title="粘贴"
                onClick={async () => {
                  try {
                    const t = await navigator.clipboard.readText()
                    if (pasteEncoded(t)) return
                    load()
                    if (schemaMode && rules) change({ schema: t })
                    else set(t)
                  } catch {
                    notify('请使用 Ctrl + V 粘贴')
                  }
                }}
              >
                <Clipboard />
                <span className="actionWord">粘贴</span>
              </button>
            )}
            <button title="载入示例" className="miniSample" onClick={sample}>
              <FlaskConical />
            </button>
            <button title="清空" onClick={clear}>
              <Trash2 />
              <span className="actionWord">清空</span>
            </button>
          </div>
          {files.length > 0 && !tool.combine && (
            <select
              className="batch"
              aria-label="批量文件"
              value={index}
              onChange={(e) => {
                pick(+e.target.value)
                choose(0)
              }}
            >
              {files.map((f, i) => (
                <option key={i} value={i}>
                  {results[i] ? (results[i].error ? '失败' : '完成') : '等待'} · {i + 1}. {f.name}
                </option>
              ))}
            </select>
          )}
          {gen ? (
            <div className="blank generatorFace">
              <span className="generatorDial" aria-hidden="true">
                {o.amount || 0}
              </span>
              <h3>
                {o.amount || 0} 个 {id === 'uuid' ? 'UUID v4' : o.length + ' 位密码'}
              </h3>
              <button className="primary" onClick={again}>
                <RefreshCw /> 重新生成
              </button>
            </div>
          ) : tool.accept ? (
            <div className="localDrop">
              <button className="drop" onClick={() => picker.current.click()}>
                {source && tool.accept.startsWith('image') && <Preview file={source} />}
                <Upload />
                <b>{source ? '重新选择文件' : s ? '正在使用内置示例 · 点击换成文件' : '拖放到此处或点击导入'}</b>
                <span>
                  {tool.accept === '*'
                    ? '任意文件'
                    : tool.accept === 'application/pdf'
                      ? 'PDF 文档'
                      : tool.accept === 'image/gif'
                        ? 'GIF 动画'
                        : 'PNG · JPEG · WebP'}{' '}
                  · {tool.combine ? '多选合并处理' : '可批量处理'}
                </span>
              </button>
              {tool.combine &&
                files.map((f, i) => (
                  <div className="orderFile" key={i}>
                    <span title={f.name}>
                      {i + 1}. {f.name}
                    </span>
                    {[-1, 1].map((n) => (
                      <button
                        key={n}
                        title={n === 1 ? '下移' : '上移'}
                        disabled={!files[i + n]}
                        onClick={() => {
                          const a = [...files]
                          a.splice(i + n, 0, ...a.splice(i, 1))
                          load(a)
                        }}
                      >
                        {n === 1 ? '↓' : '↑'}
                      </button>
                    ))}
                    <button title="移除" onClick={() => load(files.filter((_, j) => i !== j))}>
                      ×
                    </button>
                  </div>
                ))}
            </div>
          ) : img ? (
            <button className="drop" onClick={() => picker.current.click()}>
              {source ? (
                <>
                  <Preview file={source} />
                  {source.name}
                </>
              ) : (
                <>
                  <span className="cameraSlot" aria-hidden="true">
                    <span className="instrument other part5" />
                    <Upload />
                  </span>
                  拖放图片或点击选择<p>PNG、JPEG、WebP · 支持多选</p>
                </>
              )}
            </button>
          ) : source ? (
            <div className="resBody">
              {text ? (
                <>
                  <small>只读预览 · 最多 32,000 字符</small>
                  <Code text={text} />
                  <button
                    className="secondary"
                    disabled={text.length >= 32000}
                    onClick={() => {
                      load()
                      set(text)
                    }}
                  >
                    转入编辑
                  </button>
                </>
              ) : (
                <div className="blank">
                  <FileInput />
                  {source.name} · {source.size} B
                </div>
              )}
            </div>
          ) : (
            <>
              {language && (
                <div className={schemaMode ? 'sourceBar' : 'sourceBar inlineSource'}>
                  {schemaMode ? (
                    <>
                      <button aria-pressed={!rules} onClick={() => editRules(false)}>
                        JSON 数据
                      </button>
                      <button aria-pressed={rules} onClick={() => editRules(true)}>
                        Schema 规则
                      </button>
                      <label className="uploadRule">
                        导入规则
                        <input
                          type="file"
                          hidden
                          accept=".json"
                          onChange={(e) => {
                            importSchema(e.target.files[0])
                            e.target.value = ''
                          }}
                        />
                      </label>
                    </>
                  ) : null}
                  <div className="space" />
                  <button title="切换编辑器" onClick={() => plain((x) => !x)}>
                    {simple ? '基础文本' : 'Monaco'}
                  </button>
                </div>
              )}
              {language && !simple ? (
                <React.Suspense
                  fallback={
                    <div className="skeleton" role="status">
                      正在加载本地编辑器…
                    </div>
                  }
                >
                  <CodeEditor
                    key={schemaMode && rules ? 'rules' : 'source'}
                    dark={dark}
                    language={language}
                    indent={o.indent}
                    label={schemaMode && rules ? 'JSON Schema' : language.toUpperCase()}
                    value={schemaMode && rules ? o.schema : s}
                    update={schemaMode && rules ? (v) => change({ schema: v }) : update}
                    issues={schemaMode && !rules ? current?.issues : null}
                    target={!rules ? target : null}
                  />
                </React.Suspense>
              ) : schemaMode && rules ? (
                <textarea
                  className="rawSchema"
                  aria-label="JSON Schema"
                  value={o.schema}
                  onChange={(e) => change({ schema: e.target.value })}
                />
              ) : (
                <div className="editor">
                  <pre aria-hidden ref={gutter}>
                    {Array.from({ length: Math.min(s.split('\n', 5000).length, 5000) }, (_, i) => i + 1).join(
                      '\n',
                    )}
                  </pre>
                  <textarea
                    spellCheck={false}
                    aria-label="输入内容"
                    onPaste={(e) => {
                      const el = e.currentTarget
                      if (
                        id === 'base64' &&
                        m &&
                        el.selectionEnd - el.selectionStart === s.length &&
                        pasteEncoded(e.clipboardData.getData('text/plain'))
                      )
                        e.preventDefault()
                    }}
                    wrap="off"
                    value={s}
                    onScroll={(e) => (gutter.current.scrollTop = e.target.scrollTop)}
                    onChange={(e) => update(e.target.value)}
                    placeholder={
                      {
                        date: 'YYYY-MM-DD',
                        zone: '2026-01-01T12:00:00Z',
                        base64: m ? '粘贴 Base64 或导入编码文件' : '输入文本，或导入任意二进制文件',
                      }[id] || '输入、粘贴或拖入文件…'
                    }
                  />
                </div>
              )}
              {['timestamp', 'zone'].includes(id) && <TimeFace dates={current?.dates} />}
              {id === 'color' && (
                <input
                  type="color"
                  aria-label="选择颜色"
                  value={current?.swatch?.slice(0, 7) || '#06b981'}
                  onChange={(e) => update(e.target.value)}
                />
              )}
            </>
          )}
          {id === 'diff' && (
            <>
              <div className="panelTop">
                修改后文本
                <div className="space" />
                <button
                  disabled={!!source}
                  onClick={() => {
                    change({ other: s })
                    set(o.other)
                  }}
                >
                  <ArrowLeftRight />
                  交换
                </button>
              </div>
              <textarea
                aria-label="修改后文本"
                value={o.other}
                onChange={(e) => change({ other: e.target.value })}
              />
            </>
          )}
          <div className="foot">
            {['date', 'timestamp', 'zone'].includes(id) ? (
              <button onClick={now}>
                <Clock3 />
                当前时间
              </button>
            ) : (
              <>
                <ShieldCheck />
                本地处理
              </>
            )}
            <div className="space" />
            {files.length
              ? files.length + ' 个文件'
              : tool.accept
                ? s
                  ? '示例文件'
                  : '尚未选择文件'
                : !gen && text.length + ' 字符'}
          </div>
        </section>
        <button
          className="panelSplit"
          role="separator"
          aria-label="调整输入区宽度"
          aria-orientation="vertical"
          aria-valuenow={ratio}
          aria-valuemin={36}
          aria-valuemax={64}
          aria-valuetext={ratio + '%'}
          title="拖动调节宽度，轻点切换布局，方向键微调"
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, ratio, width: e.currentTarget.parentElement.clientWidth, moved: false }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d) return
            const dx = e.clientX - d.x
            if (Math.abs(dx) > 3) d.moved = true
            if (d.moved) split(d.ratio + (dx / d.width) * 100)
          }}
          onPointerCancel={() => (drag.current = null)}
          onPointerUp={() => {
            if (drag.current && !drag.current.moved) split(ratio === 50 ? 62 : ratio > 50 ? 38 : 50)
            drag.current = null
          }}
          onKeyDown={(e) => {
            const val = { ArrowLeft: ratio - 2, ArrowRight: ratio + 2, Home: 36, End: 64, Enter: 50, ' ': 50 }[
              e.key
            ]
            if (typeof val === 'number') {
              e.preventDefault()
              split(val)
            }
          }}
        >
          <ArrowRight />
          <MoveHorizontal />
        </button>
        <section className={'panel outputPanel' + (current?.error || current?.invalid ? ' badResult' : '')}>
          <div className="panelTop">
            <span className="panelMark" aria-hidden="true">
              {current?.error || current?.invalid ? <CircleAlert /> : ready ? <CheckCircle2 /> : <FileText />}
            </span>
            处理结果
            <div className="space" />
            {!['password', 'jwt', 'hmac'].includes(id) && (!current?.blob || current.image || id === 'qr') && (
              <button
                className="toFlow"
                title="将处理结果送到画布"
                disabled={!ready}
                onClick={async () => {
                  try {
                    await (await import('./flow/runtime')).sendToCanvas(current, name)
                  } catch (e) {
                    notify(e.message)
                  }
                }}
              >
                <Workflow />
              </button>
            )}
            <button className="primary" disabled={!ready} onClick={copyResult}>
              <Copy />
              {id === 'qr'
                ? '复制 SVG'
                : current?.blob && !current.image && id !== 'paintcode' && !(current.decoded && !current.binary)
                  ? '复制摘要'
                  : '复制'}
            </button>
            <button title={id === 'qr' ? '下载 PNG' : '下载'} disabled={!ready} onClick={saveResult}>
              <Download />
              <span className="actionWord">下载</span>
            </button>
          </div>{' '}
          {id === 'base64' && ready && !m && (
            <div className="foot">
              {current.text.length.toLocaleString('zh-CN')} 字符
              <div className="space" />
              <button
                onClick={() => {
                  const payload = current.text
                  change({ m: 1 })
                  if (source || payload.length > 60000) {
                    set('')
                    load([new File([payload], (source?.name || 'decoded') + '.b64', { type: 'text/plain' })])
                  } else {
                    load()
                    set(payload)
                  }
                  open(2)
                }}
              >
                解码此结果 <ArrowRight />
              </button>
            </div>
          )}
          {current?.csv && (
            <div className="foot">
              查询结果
              <div className="space" />
              <button onClick={() => save({ text: current.csv, ext: 'csv' }, 'query')}>下载表格 CSV</button>
            </div>
          )}
          {files.length > 1 && !tool.combine && (
            <div className="foot">
              {results.length}/{files.length} · {results.filter((x) => x.error).length} 项失败
              <div className="space" />
              <button disabled={busy || !results.length || packing} onClick={zip}>
                {packing ? '正在打包…' : '打包下载 ZIP'}
              </button>
            </div>
          )}
          {busy && !current ? (
            <div className="skeleton" role="status">
              处理中…
            </div>
          ) : current?.decoded ? (
            <div className="resBody" key={index}>
              <div className="restoreFile">
                <div className="line">
                  <FileInput />
                  <b>{current.note}</b>
                </div>
                <div className="restoreFields">
                  <input
                    aria-label="还原文件名"
                    className="field"
                    ref={downloadName}
                    maxLength={160}
                    defaultValue={current.filename.slice(0, -current.ext.length - 1)}
                  />
                  <select aria-label="还原扩展名" className="field" ref={downloadType} defaultValue={current.ext}>
                    {[...new Set([current.ext, ...restoreTypes])].map((ext) => (
                      <option key={ext} value={ext}>
                        .{ext}
                      </option>
                    ))}
                  </select>
                  <button className="primary" onClick={saveResult}>
                    <Download />
                    下载还原文件
                  </button>
                </div>
                <small>
                  {current.ext === 'bin'
                    ? '无法确定原格式，请按来源选择扩展名，或保留 .bin。'
                    : '按原始字节还原。文件名可修改，切换扩展名不会转换内容。'}
                </small>
              </div>
              {!current.binary && <Code text={current.text} />}
              {['png', 'jpg', 'webp', 'gif'].includes(current.ext) && <Preview file={current.blob} />}
            </div>
          ) : (
            <Result
              locate={source ? null : locate}
              data={current}
              tool={tool}
              sample={sample}
              s={s}
              id={id}
              m={m}
              set={set}
              notify={notify}
              view={view}
              choose={choose}
            />
          )}
          <div className="foot" role="status">
            {ready ? (
              <strong className={current?.invalid ? 'invalid' : ''}>
                {!current?.invalid && <CheckCircle2 />}
                {current.invalid ? '规则不匹配' : id === 'json' && m !== 3 ? '校验通过' : '处理完成'}
              </strong>
            ) : current?.error ? (
              '处理失败'
            ) : busy ? (
              '处理中…'
            ) : (
              '等待输入'
            )}
            <div className="space" />
            {ready &&
              (current.blob
                ? current.ext.toUpperCase() + ' · ' + (current.blob.size / 1024).toFixed(1) + ' KB'
                : current.text.length + ' 字符')}
          </div>
        </section>
      </div>
      <div className="dock">
        {[SlidersHorizontal, SquarePen, CheckCircle2].map((I, i) => (
          <button key={i} aria-pressed={i === pane} onClick={() => open(i)}>
            <I />
            {['设置', '输入', '结果'][i]}
            {i === 2 && current?.error ? ' !' : ''}
          </button>
        ))}
      </div>
    </>
  )
}
