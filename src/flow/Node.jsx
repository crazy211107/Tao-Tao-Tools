import { local, localRequest } from '../localBridge'
import React, { useState, useEffect, useRef } from 'react'
import { Handle, Position } from '@xyflow/react'
import {
  Check,
  FileImage,
  Type,
  LoaderCircle,
  AlertCircle,
  Braces,
  Palette,
  Layers,
  Image,
  FileCode,
  ArrowDownToLine,
  Copy,
  Trash2,
  Play,
  X,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react'
import { ports, kinds, label, output, supports } from './graph'
import { findTool } from '../catalog'
import { copy } from '../helpers'
import { editions } from './print'
import { uriOf, saveFile } from './runtime'
const icons = {
  idea: Type,
  colors: Palette,
  poster: Image,
  brief: Braces,
  join: Layers,
  page: FileCode,
  tokens: FileCode,
  photo: FileImage,
}
export function Mark({ kind }) {
  const Icon = icons[kind] || findTool(kind)?.icon
  return <i className={'nodeMark type-' + output(kind)}>{typeof Icon === 'string' ? Icon : <Icon />}</i>
}
export function Preview({ r, full = false }) {
  if (!r) return <div className="nodeEmpty">等待运行</div>
  if (r.busy) return <div className="nodeEmpty">正在处理…</div>
  if (r.error)
    return (
      <div className="nodeError" role="alert">
        {r.error}
      </div>
    )
  return (
    <>
      {r.ext === 'html' && full ? (
        <iframe className="webPreview" sandbox="" title="成品网页" srcDoc={r.text} />
      ) : r.cover ? (
        <div className="miniWeb">
          <img src={r.cover} alt="" />
          <b>{r.headline}</b>
        </div>
      ) : r.uri ? (
        <img className="nodeImage" alt="作品预览" src={r.uri} />
      ) : r.palette ? (
        <div className="nodeColors">
          {r.palette.map((v, i) => (
            <div key={i} style={{ backgroundColor: v }} title={v} />
          ))}
        </div>
      ) : null}
      {!r.cover && ((!r.palette && !r.uri) || full) && (
        <pre className="nowheel">{r.text?.slice(0, full ? 12000 : 440)}</pre>
      )}
    </>
  )
}
export function Tile({ data, selected }) {
  const { n, r } = data
  const inputs = ports(n.kind)
  return (
    <div className={'tile ' + (selected ? 'chosen ' : '') + (r?.error ? 'broken' : '')}>
      <div className="nodeTitle">
        <Mark kind={n.kind} />
        {label(n.kind)}
        <div className="space" />
        {r?.busy ? (
          <LoaderCircle className="spinning" />
        ) : r?.error ? (
          <AlertCircle />
        ) : r?.done ? (
          <Check className="complete" />
        ) : null}
      </div>
      <div className="nodeBody">
        {n.kind === 'idea' && !r ? <pre>{n.text || '点击编辑想法'}</pre> : <Preview r={r} />}
      </div>
      <div className="nodeFoot">
        <span>{inputs.map((p) => p[1]).join(' + ') || '起点'}</span>
        <div className="space" />
        <b>{r?.ext?.toUpperCase() || { text: '文本', image: '图像', palette: '色板' }[output(n.kind)]}</b>
      </div>
      {inputs.map(([id, title, type], i) => (
        <Handle
          type="target"
          key={id}
          id={id}
          title={'输入 · ' + title}
          className={'port-' + type}
          position={Position.Left}
          style={{ top: inputs.length === 1 ? '50%' : i ? '79%' : '27%' }}
        />
      ))}
      <Handle type="source" id="out" position={Position.Right} className={'port-' + output(n.kind)} title="输出" />
    </div>
  )
}
export function ToolBox({ add, close }) {
  const [q, set] = useState('')
  return (
    <div className="floater nodeMenu">
      <div className="row">
        <b>添加节点</b>
        <div className="space" />
        <button className="icon" title="关闭节点列表" onClick={close}>
          <X />
        </button>
      </div>
      <input placeholder="搜索节点" value={q} onChange={(e) => set(e.target.value)} />
      <div className="nodeOptions">
        {kinds
          .filter((k) => (k + ' ' + label(k)).toLowerCase().includes(q.trim().toLowerCase()))
          .map((k) => (
            <button key={k} data-node={k} onClick={() => add(k)}>
              <Mark kind={k} />
              {label(k)}
            </button>
          ))}
      </div>
    </div>
  )
}
function Assist({ update }) {
  const [brief, set] = useState(''),
    [pending, wait] = useState(false),
    [answer, show] = useState(),
    [error, report] = useState('')
  const ctrl = useRef()
  useEffect(() => () => ctrl.current?.abort(), [])
  const prompt =
    '将下面的灵感写成一个不超过 14 字的中文作品名。返回 title、material、note 三个字符串，material 只包含作品名，note 描述配色建议。不要调用工具。\n' +
    brief
  async function ask() {
    const signal = (ctrl.current = new AbortController()).signal
    wait(true)
    report('')
    try {
      if (location.origin !== local || !navigator.onLine)
        throw Error('请用 npm run studio 打开本机 5195 服务，或直接编辑想法。')
      const res = await localRequest('/api/studio', {
        method: 'POST',
        headers: { 'X-TaoTao': 'create', 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
        signal,
      })
      if (!res.headers.get('content-type')?.includes('application/json'))
        throw Error('请使用 npm run studio 启动模型服务。')
      const r = await res.json()
      if (!res.ok || typeof r.material !== 'string' || !r.material.trim()) throw Error(r.error || '请重试')
      show(r)
    } catch (e) {
      if (!signal.aborted) report(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <details className="ideaAssist">
      <summary>模型构思标题</summary>
      <textarea
        placeholder="只填写允许发送的创作要求"
        maxLength={2000}
        value={brief}
        disabled={pending}
        onChange={(e) => set(e.target.value)}
      />
      <small>点击生成会通过 Codex 发送下方内容，可能消耗额度。画布数据不会附加。</small>
      <pre>{prompt}</pre>
      {pending ? (
        <button onClick={() => ctrl.current.abort()}>停止生成</button>
      ) : (
        <button className="secondary" disabled={!brief.trim()} onClick={ask}>
          <Sparkles />
          生成标题
        </button>
      )}
      {error && <p className="nodeError">{error}</p>}
      {answer && (
        <div>
          <b>{answer.material}</b>
          <p>{answer.note}</p>
          <button className="link" onClick={() => update({ text: answer.material.slice(0, 80) })}>
            用这个标题
          </button>
        </div>
      )}
    </details>
  )
}
export function Inspector({ n, doc, r, update, connect, close, run, remove, clone, notify, pin, pinned }) {
  const k = n.kind,
    o = n.opts,
    t = findTool(k)
  const patch = (v) => update({ opts: { ...o, ...v } })
  const input = doc.edges.find((e) => e.target === n.id && e.port === 'in')
  const modes = t?.modes || (['poster', 'colors', 'brief'].includes(k) ? editions.map((d) => d[2]) : null)
  const options = {
    compress: ['quality', '质量', 80, 100],
    resize: ['width', '宽度', 800, 4096],
    uuid: ['amount', '数量', 5, 100],
    password: ['length', '长度', 20, 128],
  }[k]
  const colors = o.palette || r?.palette || editions[o.m || 0][3]
  return (
    <div className="floater inspector" data-kind={k}>
      <div className="row">
        <Mark kind={k} />
        <b>{label(k)}</b>
        <div className="space" />
        <button className="icon" title="关闭属性" onClick={close}>
          <X />
        </button>
      </div>
      <div className="inspectBody">
        {ports(k).map(([port, name, type]) => (
          <label key={port}>
            {name}来源
            <select
              aria-label={name + '来源'}
              value={doc.edges.find((e) => e.target === n.id && e.port === port)?.source || ''}
              onChange={(e) => connect(e.target.value, n.id, port)}
            >
              <option value="">未连接</option>
              {doc.nodes.map((u, i) =>
                u.id !== n.id && supports(output(u.kind), type) ? (
                  <option key={u.id} value={u.id}>
                    {i + 1} · {label(u.kind)}
                  </option>
                ) : null,
              )}
            </select>
          </label>
        ))}
        {k === 'photo' && (
          <label>
            选择图片 · 最大 3 MB
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const f = e.target.files[0]
                if (!f) return
                if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 3000000)
                  return notify('请选择 3 MB 内的 PNG、JPEG 或 WebP')
                try {
                  update({ text: await uriOf(f) })
                } catch (e) {
                  notify(e.message)
                }
              }}
            />
          </label>
        )}
        {((!input && !['photo', 'tokens', 'compress', 'resize', 'img64', 'password', 'uuid'].includes(k)) ||
          k === 'join' ||
          k === 'poster') && (
          <label>
            {k === 'join'
              ? '分隔符'
              : k === 'poster' && input
                ? '海报底部文字'
                : k === 'idea'
                  ? '想法或原始内容'
                  : '本地输入'}
            <textarea
              className="draftNode"
              maxLength={200000}
              value={n.text}
              onChange={(e) => update({ text: e.target.value })}
            />
          </label>
        )}
        {k === 'idea' && <Assist update={update} />}
        {modes && (
          <label>
            处理方式
            <select
              className="nodeMode"
              value={o.m || 0}
              onChange={(e) => patch({ m: +e.target.value, ...(k === 'colors' ? { palette: undefined } : {}) })}
            >
              {modes.map((v, i) => (
                <option key={i} value={i}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
        {k === 'colors' && (
          <div className="pigments">
            {colors.map((v, i) => (
              <input
                type="color"
                key={i}
                value={v}
                aria-label={'色块 ' + (i + 1)}
                onChange={(e) => patch({ palette: colors.map((a, j) => (i === j ? e.target.value : a)) })}
              />
            ))}
          </div>
        )}
        {k === 'poster' && (
          <label>
            版式
            <select value={o.wide ? '1' : '0'} onChange={(e) => patch({ wide: e.target.value === '1' })}>
              <option value="0">竖版 · 1200 × 1500</option>
              <option value="1">横版 · 1920 × 1200</option>
            </select>
          </label>
        )}
        {options && (
          <label>
            {options[1]}
            <input
              type="number"
              min="1"
              max={options[3]}
              value={o[options[0]] ?? options[2]}
              onChange={(e) => patch({ [options[0]]: Math.min(options[3], Math.max(1, +e.target.value)) })}
            />
          </label>
        )}
        {k === 'regex' && (
          <label>
            正则
            <input value={o.pattern ?? 'TT-(\\d+)'} onChange={(e) => patch({ pattern: e.target.value })} />
          </label>
        )}
        {k === 'date' && (
          <label>
            {o.m ? '天数' : '终点日期'}
            <input value={o.other ?? '2026-01-31'} onChange={(e) => patch({ other: e.target.value })} />
          </label>
        )}
        {k === 'hmac' && <small>仅用固定演示密钥 demo-only。</small>}
        {['jwt', 'password', 'hmac'].includes(k) && <small>仅用虚构内容。保存与导出工作流会包含输入。</small>}
        <div className="row">
          <button className="inkBtn runNode" onClick={run}>
            <Play />
            运行到此
          </button>
          <div className="space" />
          <button className="icon" title="复制节点" onClick={clone}>
            <Copy />
          </button>
          <button className="icon" title="删除节点" onClick={remove}>
            <Trash2 />
          </button>
        </div>
        <div className="previewPane">
          <Preview r={r} full />
        </div>
        {r?.done && (
          <>
            <div className="row">
              <button className="link" onClick={() => saveFile(r, label(k))}>
                <ArrowDownToLine />
                导出 {r.ext}
              </button>
              {!r.uri && (
                <button className="link" onClick={() => copy(r.text, notify)}>
                  <Copy />
                  复制
                </button>
              )}
            </div>
            <button className="secondary" disabled={pinned} onClick={pin}>
              {pinned ? '已选为作品' : '设为作品成品'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
