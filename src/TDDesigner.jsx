import React, { useEffect, useRef, useState } from 'react'
import { X, Plus, Trash2, Copy, Download, CheckCircle2, PanelsTopLeft } from 'lucide-react'
import { tdPlan, types } from './tdPlan'
import { copy, download } from './helpers'

const operations = {
  database: '新建数据库',
  table: '普通表',
  stable: '超级表',
  child: '子表',
  column: '追加列',
  tag: '追加标签',
  insert: '写入数据',
}
const field = (name = '', type = 'DOUBLE') => ({ name, type, size: 64 })
function Fields({ label, items, change, fixed = false, single = false }) {
  return (
    <div className="tdcolumns">
      <div className="line">
        <b>{label}</b>
        <div className="space" />
        {!single && (
          <button onClick={() => change([...items, field()])}>
            <Plus />
            添加
          </button>
        )}
      </div>
      {items.map((item, i) => {
        const update = (patch) => change(items.map((x, j) => (j === i ? { ...x, ...patch } : x)))
        const first = fixed && !i
        return (
          <div key={i} className="fieldrow">
            <input
              aria-label={label + (i + 1) + '名称'}
              value={item.name}
              onChange={(e) => update({ name: e.target.value })}
              placeholder="名称"
            />
            <select
              aria-label={label + (i + 1) + '类型'}
              disabled={first}
              value={item.type}
              onChange={(e) => update({ type: e.target.value })}
            >
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            {['VARCHAR', 'NCHAR'].includes(item.type) && (
              <input
                aria-label="长度"
                type="number"
                value={item.size}
                onChange={(e) => update({ size: +e.target.value })}
              />
            )}
            {!single && (
              <button
                disabled={first || items.length <= (fixed ? 2 : 1)}
                title="移除字段"
                onClick={() => change(items.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
export default function TDDesigner({ active, db, selection, stable, schema, request, close, notify }) {
  const dlg = useRef(),
    lock = useRef(false)
  const drafts = useRef(new Map()),
    file = useRef(),
    [reading, read] = useState(false)
  const tagNames = schema.filter((r) => String(r[3]).toUpperCase() === 'TAG').map((r) => r[0])
  const [q, set] = useState({
    action: db ? 'table' : 'database',
    db: db || '',
    table: '',
    parent: stable ? selection : '',
    kind: stable ? 'STABLE' : 'TABLE',
    precision: 'ms',
    duration: 10,
    keep: 365,
    field: field(),
    columns: [field('ts', 'TIMESTAMP'), field('value')],
    tags: [field('location', 'NCHAR')],
    tagValues: '',
    time: schema[0]?.[0] || 'ts',
    rows: '',
  })
  const [review, step] = useState(false),
    [target, type] = useState(''),
    [busy, wait] = useState(false),
    [error, warn] = useState(''),
    [receipt, done] = useState(null)
  useEffect(() => {
    const d = dlg.current
    d.showModal()
    return () => d.close()
  }, [])
  const action = q.action
  function edit(patch) {
    set((prev) => ({ ...prev, ...patch }))
    step(false)
    type('')
    warn('')
  }
  function pick(a) {
    if (a === action) return
    drafts.current.set(action, { db: q.db, table: q.table, kind: q.kind })
    const existing = ['column', 'tag', 'insert'].includes(a)
    edit({
      action: a,
      db: a === 'database' ? '' : db || q.db,
      table: existing && !(stable && a === 'insert') ? selection : '',
      kind: a === 'tag' || stable ? 'STABLE' : 'TABLE',
      ...drafts.current.get(a),
    })
  }
  async function importData(e) {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    if (f.size > 22000) return warn('文件过大，请拆分成 22 KB 以内的 JSON 数组')
    read(true)
    try {
      const rows = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer())
      edit({ rows })
    } catch {
      warn('无法读取，请检查 UTF-8 编码')
    } finally {
      read(false)
    }
  }
  function input(key, label, placeholder = '', num = false) {
    return (
      <label>
        {label}
        <input
          autoComplete="off"
          type={num ? 'number' : 'text'}
          value={q[key]}
          placeholder={placeholder}
          onChange={(e) => edit({ [key]: num ? +e.target.value : e.target.value.trim() })}
        />
      </label>
    )
  }
  let plan, problem
  try {
    plan = tdPlan(q)
  } catch (e) {
    problem = e.message
  }
  function save() {
    const url = URL.createObjectURL(new Blob([plan.sql + ';\n'], { type: 'text/plain;charset=utf-8' }))
    download(url, plan.target + '.sql')
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  async function submit() {
    if (lock.current || !active || !plan || !review || target !== plan.target || receipt) return
    lock.current = true
    wait(true)
    try {
      const r = await request({
        ...active.connection,
        operation: 'manage',
        plan: plan.params,
        preview: plan.sql,
        confirm: target,
        origin: active.connection.address,
      })
      if (r.target !== target) throw Error('未收到有效回执')
      done(r)
    } catch (e) {
      warn(e.message + '。请核实实际结果后再操作。')
      step(false)
      type('')
    } finally {
      lock.current = false
      wait(false)
    }
  }
  function exit() {
    if (!lock.current) close(receipt ? q : null)
  }
  return (
    <dialog
      className="popup kwrite tdesigner"
      ref={dlg}
      aria-label="TDengine 结构设计"
      onCancel={(e) => {
        e.preventDefault()
        exit()
      }}
    >
      <section>
        <header className="line">
          <PanelsTopLeft />
          <h2>{receipt ? '操作回执' : review ? '核对操作' : '结构与数据'}</h2>
          <div className="space" />
          <button title="关闭" disabled={busy} onClick={exit}>
            <X />
          </button>
        </header>
        <p>
          {active
            ? active.profile.name + ' · ' + active.connection.address
            : '离线设计 · 仅在本机生成 SQL，连接后才可提交'}
        </p>
        {!review && !receipt && (
          <nav className="tdops">
            {Object.entries(operations).map(([a, title]) => (
              <button disabled={reading} key={a} aria-pressed={a === action} onClick={() => pick(a)}>
                {title}
              </button>
            ))}
          </nav>
        )}
        <div className={review && !receipt ? 'tdsplit reviewing' : 'tdsplit'}>
          <div>
            {receipt ? (
              <>
                <h3>
                  <CheckCircle2 />
                  已完成 · {operations[action]}
                </h3>
                <p>
                  {receipt.target} · {receipt.ms} ms{' '}
                  {action === 'insert' && receipt.affected != null ? ' · 影响 ' + receipt.affected + ' 行' : ''}
                </p>
                <button className="primary" onClick={exit}>
                  返回并刷新
                </button>
              </>
            ) : review ? (
              <>
                <h3>
                  {operations[action]} · {plan.target}
                </h3>
                <p className="dberror">
                  将向上述服务提交单条 SQL。
                  {action === 'insert'
                    ? '共 ' + plan.count + ' 行。同一时间戳可能覆盖旧值，批量写入可能部分成功。'
                    : '结构变更可能影响已有应用。'}
                  请核对 SQL 预览。
                </p>
                <label>
                  输入完整名称 {plan.target} 确认
                  <input
                    autoComplete="off"
                    disabled={busy}
                    value={target}
                    onChange={(e) => type(e.target.value)}
                  />
                </label>
                <div className="tdactions">
                  <button className="secondary" disabled={busy} onClick={() => edit({})}>
                    返回编辑
                  </button>
                  <button className="primary" disabled={busy || target !== plan.target} onClick={submit}>
                    {busy ? '提交中…' : '确认提交'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="tdfields">
                  {input('db', action === 'database' ? '新库名称' : '数据库', '数据库名')}
                  {action !== 'database' && input('table', action === 'child' ? '子表名称' : '表名', '表名')}
                </div>
                {action === 'database' && (
                  <>
                    <div className="tdfields">
                      {input('duration', '文件周期 · 天', '', true)}
                      {input('keep', '保留时长 · 天', '', true)}
                    </div>
                    <label>
                      时间精度
                      <select value={q.precision} onChange={(e) => edit({ precision: e.target.value })}>
                        <option value="ms">毫秒 · ms</option>
                        <option value="us">微秒 · μs</option>
                        <option value="ns">纳秒 · ns</option>
                      </select>
                    </label>
                    <p>保留时长不能短于文件周期。其余参数继承服务默认值。</p>
                  </>
                )}
                {['table', 'stable'].includes(action) && (
                  <Fields label="数据列" fixed items={q.columns} change={(columns) => edit({ columns })} />
                )}
                {action === 'stable' && <Fields label="标签" items={q.tags} change={(tags) => edit({ tags })} />}
                {action === 'child' && (
                  <>
                    {input('parent', '所属超级表')}
                    <label>
                      标签值 · JSON 对象
                      <textarea
                        rows="5"
                        value={q.tagValues}
                        placeholder='{"location":"…"}'
                        onChange={(e) => edit({ tagValues: e.target.value })}
                      />
                    </label>
                    {tagNames.length > 0 && q.parent === selection && q.db === db && (
                      <button
                        className="secondary"
                        onClick={() =>
                          edit({
                            tagValues: JSON.stringify(Object.fromEntries(tagNames.map((n) => [n, null])), null, 2),
                          })
                        }
                      >
                        载入标签名
                      </button>
                    )}
                  </>
                )}
                {action === 'column' && (
                  <label>
                    对象类型
                    <select value={q.kind} onChange={(e) => edit({ kind: e.target.value })}>
                      <option value="STABLE">超级表</option>
                      <option value="TABLE">普通表</option>
                    </select>
                  </label>
                )}
                {['column', 'tag'].includes(action) && (
                  <Fields
                    label={action === 'tag' ? '超级表标签' : '新列'}
                    single
                    items={[q.field]}
                    change={(items) => edit({ field: items[0] })}
                  />
                )}
                {action === 'insert' && (
                  <>
                    {input('time', '主时间列')}
                    <label>
                      普通表或子表 · JSON 对象数组
                      <textarea
                        spellCheck="false"
                        rows="7"
                        placeholder='[{"ts":"时间戳","value":null}]'
                        disabled={reading}
                        value={q.rows}
                        onChange={(e) => edit({ rows: e.target.value })}
                      />
                    </label>
                    <input ref={file} type="file" hidden accept=".json" onChange={importData} />
                    <div className="tdactions">
                      <button className="secondary" disabled={reading} onClick={() => file.current.click()}>
                        导入 JSON
                      </button>
                      {schema.length > 1 && selection === q.table && db === q.db && !stable && (
                        <button
                          className="secondary"
                          disabled={reading || !!q.rows}
                          onClick={() =>
                            edit({
                              rows: JSON.stringify(
                                [
                                  Object.fromEntries(
                                    schema.filter((r) => !tagNames.includes(r[0])).map((r) => [r[0], null]),
                                  ),
                                ],
                                null,
                                2,
                              ),
                            })
                          }
                        >
                          载入表字段
                        </button>
                      )}
                      <button disabled={reading || !q.rows} onClick={() => edit({ rows: '' })}>
                        清空
                      </button>
                    </div>
                    <p>
                      导入会替换当前内容。每批最多 100 行，列名须一致。时间戳须匹配目标库精度，长整数用数字字符串。
                    </p>
                  </>
                )}
                {error && (
                  <p className="dberror" role="alert">
                    {error}
                  </p>
                )}
                {active && (
                  <button className="primary" disabled={!plan || reading} onClick={() => step(true)}>
                    核对操作
                  </button>
                )}
              </>
            )}
          </div>
          <div className="tdcode">
            <div className="line">
              <b>SQL 预览</b>
              <div className="space" />
              <button title="复制 SQL" disabled={!plan} onClick={() => copy(plan.sql, notify)}>
                <Copy />
              </button>
              <button title="下载 SQL" disabled={!plan} onClick={save}>
                <Download />
              </button>
            </div>
            <pre>{plan?.sql || '-- ' + problem}</pre>
            <small role="status">
              {receipt
                ? '已收到服务端回执'
                : plan
                  ? '已通过本地格式检查 · 未校验服务端权限与结构'
                  : '等待补全参数'}
            </small>
          </div>
        </div>
      </section>
    </dialog>
  )
}
