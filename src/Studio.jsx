import { local, localRequest } from './localBridge'
import React, { useState, useEffect, useRef } from 'react'
import { Sparkles, X, Undo2, ArrowUpRight, Copy, Plus, Columns2, Check } from 'lucide-react'
import { promptFor, seed, prepare, recipes } from './recipes'
import './studio.css'

function Trial({ id, material, apply }) {
  const [state, result] = useState(null)
  useEffect(() => {
    let w, timeout
    const finish = (x) => {
      w?.terminate()
      clearTimeout(timeout)
      result(x)
    }
    const timer = setTimeout(() => {
      try {
        const task = prepare(id, material)
        w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
        w.onmessage = ({ data }) => finish({ ...data, task })
        w.onerror = (e) => {
          e.preventDefault()
          finish({ error: '处理模块未加载，请重试' })
        }
        timeout = setTimeout(() => finish({ error: '试算超时，请简化素材' }), id === 'regex' ? 2500 : 18000)
        w.postMessage(task)
      } catch (e) {
        finish({ error: e.message })
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      clearTimeout(timeout)
      w?.terminate()
    }
  }, [material, id])
  const [preview, url] = useState('')
  useEffect(() => {
    const blob = state?.image || id === 'qr' ? state?.blob : state?.art
    if (!blob) return
    const src = URL.createObjectURL(blob)
    url(src)
    return () => URL.revokeObjectURL(src)
  }, [state, id])
  if (!state)
    return (
      <p className="trialMsg" role="status">
        正在本地试算…
      </p>
    )
  if (state.error)
    return (
      <p className="trialMsg invalid" role="alert">
        {state.error}
      </p>
    )
  return (
    <>
      {preview && <img className={'trialImg ' + id} src={preview} alt="本地绘制预览" />}
      {state.palette && (
        <div className="inks">
          {state.palette.map((c, i) => (
            <i key={i} style={{ background: c }} title={c} />
          ))}
        </div>
      )}
      <pre>
        {id === 'password' || id === 'uuid'
          ? '应用后在本机重新生成 ' + state.task.o.amount + ' 项，模型只提供参数。'
          : id === 'qr'
            ? state.task.s
            : state.text.slice(0, 1800) + (state.text.length > 1800 ? '…' : '')}
      </pre>
      {apply && (
        <button
          className="useTrial primary"
          onClick={() => apply({ ...state.task, files: state.art ? [state.art] : [] })}
        >
          应用到工作台 <ArrowUpRight />
        </button>
      )}
    </>
  )
}
export default function Studio({ id, name, apply, source }) {
  const ref = useRef(),
    pending = useRef(),
    [open, toggle] = useState(false),
    [undo, recover] = useState(null)
  const [versions, save] = useState(() =>
    [0, 1].map((n) => ({ title: n ? '变奏' : '原作', material: seed(id, n) })),
  )
  const [index, pick] = useState(0),
    [draft, edit] = useState(versions[0].material),
    [compare, split] = useState(false)
  const [brief, write] = useState(recipes[id][0]),
    [include, attach] = useState(false),
    [error, report] = useState(''),
    [busy, wait] = useState(false),
    [copied, mark] = useState('')
  const prompt = promptFor(id, brief, include ? draft : '')
  const active = versions[index],
    other = draft !== active.material ? active : versions[index === 0 ? 1 : index - 1]
  const show = () => {
    toggle(true)
    ref.current.showModal()
  }
  const close = () => {
    pending.current?.abort()
    attach(false)
    ref.current.close()
    toggle(false)
  }
  useEffect(() => {
    if (new URLSearchParams(location.hash.split('?')[1]).has('idea')) show()
    return () => pending.current?.abort()
  }, [])
  function add(item) {
    const list = [...versions, item]
    if (list.length > 10) list.splice(2, 1)
    attach(false)
    save(list)
    pick(list.length - 1)
    edit(item.material)
    report('')
    mark('')
  }
  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value)
      mark(label)
    } catch {
      report('无法复制，请手动选取内容')
    }
  }
  async function create() {
    const ctrl = (pending.current = new AbortController())
    report('')
    mark('')
    wait(true)
    try {
      if (location.origin !== local || !navigator.onLine)
        throw Error('在线生成需启动 npm run studio，打开 http://127.0.0.1:5195 。也可复制提示，在下方粘贴素材。')
      const res = await localRequest('/api/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TaoTao': 'create' },
        body: JSON.stringify({ prompt }),
        signal: ctrl.signal,
        cache: 'no-store',
      })
      if (!res.headers.get('content-type')?.includes('application/json'))
        throw Error('模型服务未启动，请使用 npm run studio。')
      const data = await res.json()
      if (!res.ok || typeof data.material !== 'string' || !data.material.trim() || data.material.length > 60000)
        throw Error(data.error || '生成内容为空或过长，请重试')
      if (!ctrl.signal.aborted) add(data)
    } catch (e) {
      if (!ctrl.signal.aborted) report(e.message)
    } finally {
      if (pending.current === ctrl) wait(false)
    }
  }
  function useTrial(task) {
    if (draft !== active.material) add({ title: '手稿', material: draft })
    const restore = apply(task)
    recover(() => restore)
    close()
  }
  return (
    <>
      {undo && (
        <button
          className="icon undoIdea"
          title="撤回上次应用"
          onClick={() => {
            undo()
            recover(null)
          }}
        >
          <Undo2 />
        </button>
      )}
      <button className="secondary studioButton" title="灵感工坊" onClick={show}>
        <Sparkles />
        <span>灵感工坊</span>
      </button>
      <dialog
        className="popup studio"
        ref={ref}
        aria-label="灵感工坊"
        onCancel={(e) => {
          e.preventDefault()
          close()
        }}
      >
        {open && (
          <section>
            <div className="line">
              <Sparkles />
              <h2>灵感工坊</h2>
              <small>{name}</small>
              <div className="space" />
              <button className="icon" title="关闭工坊" onClick={close}>
                <X />
              </button>
            </div>
            <div className="studioGrid">
              <div className="brief">
                <label>
                  创作要求
                  <textarea
                    maxLength={2400}
                    value={brief}
                    disabled={busy}
                    onChange={(e) => write(e.target.value)}
                  />
                </label>
                <label className="attach">
                  <input
                    type="checkbox"
                    checked={include}
                    disabled={busy}
                    onChange={(e) => attach(e.target.checked)}
                  />
                  附上本版素材继续迭代
                </label>
                <details>
                  <summary>查看将发送的内容 · {prompt.length} 字符</summary>
                  <pre>{prompt}</pre>
                </details>
                <p>仅点击生成时通过本机 Codex 发送以上内容，可能消耗模型额度。请勿填写敏感信息。</p>
                <div className="actions">
                  {busy ? (
                    <button className="secondary" onClick={() => pending.current.abort()}>
                      取消生成
                    </button>
                  ) : (
                    <button
                      className="primary generate"
                      disabled={!brief.trim() || prompt.length > 12000}
                      onClick={create}
                    >
                      <Sparkles />
                      模型生成
                    </button>
                  )}
                  <button className="icon" title="复制提示" onClick={() => copy(prompt, 'prompt')}>
                    {copied === 'prompt' ? <Check /> : <Copy />}
                  </button>
                </div>
                {busy && <p role="status">正在构思，通常需要几十秒…</p>}
                {prompt.length > 12000 && <p>请将请求精简到 12000 字符以内。</p>}
                {error && (
                  <p role="alert" className="invalid">
                    {error}
                  </p>
                )}
              </div>
              <div className="ideas">
                <div className="versions">
                  {versions.map((v, i) => (
                    <button
                      key={i}
                      disabled={busy}
                      aria-pressed={index === i}
                      onClick={() => {
                        attach(false)
                        pick(i)
                        edit(v.material)
                        mark('')
                      }}
                    >
                      {String.fromCharCode(65 + i)} · {v.title}
                    </button>
                  ))}
                  {source?.trim() && (
                    <button disabled={busy} onClick={() => add({ title: '工作台', material: source })}>
                      载入当前输入
                    </button>
                  )}
                </div>
                {active.note && (
                  <p>
                    {active.model} · {active.note}
                  </p>
                )}
                <label>
                  素材 · {recipes[id][3] || '纯文本'}
                  <textarea
                    aria-label="工坊素材"
                    spellCheck={false}
                    disabled={busy}
                    value={draft}
                    maxLength={60000}
                    onChange={(e) => {
                      edit(e.target.value)
                      attach(false)
                      mark('')
                    }}
                  />
                </label>
                <div className="actions">
                  <button
                    className="link"
                    disabled={busy || !draft.trim() || draft === active.material}
                    onClick={() => add({ title: '手稿', material: draft })}
                  >
                    <Plus />
                    存为新版
                  </button>
                  <button className="link compare" aria-pressed={compare} onClick={() => split(!compare)}>
                    <Columns2 />
                    {compare ? '收起对比' : '版本对比'}
                  </button>
                  <button className="icon" title="复制素材" onClick={() => copy(draft, 'draft')}>
                    {copied === 'draft' ? <Check /> : <Copy />}
                  </button>
                </div>
                <div className={'trials ' + (compare ? 'paired' : '')}>
                  {compare && (
                    <div>
                      <b>{other.title}</b>
                      <Trial key={'prev' + other.material} id={id} material={other.material} />
                    </div>
                  )}
                  <div>
                    <b>本地试算</b>
                    <Trial key={draft} id={id} material={draft} apply={apply && !busy ? useTrial : null} />
                  </div>
                </div>
                {id === 'hmac' && <p>试算和应用均使用演示密钥 demo-only。</p>}
              </div>
            </div>
          </section>
        )}
      </dialog>
    </>
  )
}
