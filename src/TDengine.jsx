import { sessions, useKeepSession } from './useToolSessions'
import { Remember, useSavedLogin, nativeLabel, claimStartup, trackStartup, QuickSave } from './SavedLogin'
import { Locker, Guide } from './Locker.jsx'
import { envelope, identity } from './locker'
import TDDesigner from './TDDesigner'
import TDTrend from './TDTrend'
import SignalArt from './SignalArt'
import React, { lazy, Suspense, useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  Database,
  Layers3,
  Plus,
  Trash2,
  ShieldCheck,
  Table2,
  Play,
  Copy,
  Download,
  RefreshCw,
  Unplug,
  Activity,
} from 'lucide-react'
import { local, localRequest } from './localBridge'
import { copy, download } from './helpers'
import './work.css'
import './database.css'
const Editor = lazy(() => import('./CodeEditor'))
const store = 'tao:td:connections'
const blank = { name: '', address: '', user: '', password: '', confirmed: '' }
function saved() {
  try {
    return JSON.parse(localStorage.getItem(store) || '[]')
      .filter((x) => typeof x?.address === 'string' && typeof x?.name === 'string')
      .map(({ name, address, sealed }) => ({ name, address, sealed: envelope(sealed) }))
  } catch {
    return []
  }
}
async function request(b, signal) {
  if (location.origin !== local) throw Error('请打开桌面版或本机 5195 服务')
  const res = await localRequest('/api/tdengine', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-TaoTao': 'tdengine' },
    body: JSON.stringify(b),
    signal,
  })
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('请重启本机服务')
  const r = await res.json()
  if (!res.ok) throw Error(r.error || '操作失败')
  return r
}
function endpoint(value) {
  try {
    const u = new URL(value)
    if (
      !u.search &&
      !u.hash &&
      !u.username &&
      !u.password &&
      u.pathname === '/' &&
      ['http:', 'https:'].includes(u.protocol)
    )
      return u.origin
  } catch {}
  return ''
}
function cell(v) {
  return v == null ? 'NULL' : typeof v === 'object' ? JSON.stringify(v) : String(v)
}
function exportRows(data, fmt) {
  const csv = (v) => {
    const str = cell(v)
    return (
      '"' + (/^[=+@-]|^[\t\r]/.test(str) && typeof v === 'string' ? "'" : '') + str.replaceAll('"', '""') + '"'
    )
  }
  const body =
    fmt === 'json'
      ? JSON.stringify(data, null, 2)
      : '\uFEFF' + [data.columns, ...data.rows].map((r) => r.map(csv).join(',')).join('\r\n')
  const url = URL.createObjectURL(
    new Blob([body], { type: fmt === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }),
  )
  download(url, 'tdengine-' + Date.now() + '.' + fmt)
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
export default function TDengine({ icon, star, back, notify, dark }) {
  const resume = sessions.get('tdengine') || {}
  const login = useSavedLogin()
  const [tested, testResult] = useState('')
  const [items, list] = useState(saved),
    [draft, edit] = useState(null),
    [defaults, preset] = useState(blank),
    [active, set] = useState(resume.active ?? null)
  const [error, warn] = useState(''),
    [busy, wait] = useState(false),
    [ready, service] = useState(false)
  const [db, choose] = useState(resume.db ?? ''),
    [tables, fill] = useState(resume.tables ?? []),
    [kind, switchKind] = useState(resume.kind ?? 'stables'),
    [term, filter] = useState(resume.term ?? '')
  const [sql, write] = useState(resume.sql ?? ''),
    [limit, cap] = useState(resume.limit ?? 200),
    [data, show] = useState(resume.data ?? null),
    [page, go] = useState(resume.page ?? 0)
  const task = useRef(),
    drafts = useRef(resume.drafts ?? new Map()),
    lastTemplate = useRef(resume.lastTemplate ?? '')
  const [design, designing] = useState(false),
    [selection, select] = useState(resume.selection ?? ''),
    [schema, describe] = useState(resume.schema ?? []),
    [history, remember] = useState(resume.history ?? [])
  useKeepSession(
    'tdengine',
    active
      ? {
          active,
          db,
          tables,
          kind,
          term,
          sql,
          limit,
          data,
          page,
          selection,
          schema,
          history,
          drafts: drafts.current,
          lastTemplate: lastTemplate.current,
        }
      : null,
  )
  function clearSelection() {
    select('')
    describe([])
  }
  function finish(plan) {
    designing(false)
    if (!plan) return
    if (plan.action === 'database' || plan.db !== db) {
      run({ operation: 'connect' }, (r) =>
        set({ ...active, dbs: r.rows.map((x) => x[0]), truncated: r.truncated }),
      )
    } else if (['column', 'tag'].includes(plan.action) && selection === plan.table) inspect(selection)
    else if (plan.action !== 'insert') browse(db, plan.action === 'stable' ? 'stables' : 'tables')
  }

  const form = draft || defaults,
    address = endpoint(form.address),
    plain = address.startsWith('http:')
  useEffect(() => {
    const ctl = new AbortController()
    request({ operation: 'defaults' }, ctl.signal)
      .then(({ address }) => {
        if (!ctl.signal.aborted) {
          preset({ ...blank, name: address ? '涛思数据库' : '', address })
          service(true)
        }
      })
      .catch(() => {
        if (!ctl.signal.aborted) warn('桌面服务不可用，请使用桌面版或运行 npm run studio')
      })
    return () => {
      ctl.abort()
      task.current?.abort()
    }
  }, [])
  function change(diff) {
    login.cancel()
    testResult('')
    edit({ ...form, ...diff })
    warn('')
  }
  function save(next) {
    try {
      localStorage.setItem(store, JSON.stringify(next))
      list(next)
      return true
    } catch {
      warn('浏览器无法保存连接')
      return false
    }
  }
  function disconnect() {
    login.cancel()
    testResult('')
    task.current?.abort()
    task.current = null
    wait(false)
    set(null)
    clearSelection()
    drafts.current.clear()
    lastTemplate.current = ''
    remember([])
    designing(false)
    choose('')
    fill([])
    write('')
    show(null)
    warn('')
    filter('')
    edit({ ...blank, name: form.name, address: form.address })
  }
  async function run(input, done, connection = active?.connection) {
    task.current?.abort()
    const ctl = (task.current = new AbortController())
    wait(true)
    warn('')
    try {
      const r = await request({ ...connection, ...input }, ctl.signal)
      if (!ctl.signal.aborted) done(r)
    } catch (e) {
      if (!ctl.signal.aborted) warn(e.message)
    } finally {
      if (task.current === ctl) {
        task.current = null
        wait(false)
      }
    }
  }
  const linked = items.find((x) => identity(x) === identity({ name: form.name.trim() || address, address }))
  function saveProfile(profile, sealed) {
    const entry = { name: profile.name, address: profile.address, sealed }
    const old = items.find((x) => x.name === profile.name)
    if (!save([...items.filter((x) => x.name !== profile.name), entry])) return false
    trackStartup(old, entry)
    return true
  }
  function start(profile, pair, test = false) {
    const connection = {
      address: profile.address,
      user: pair.user,
      password: pair.password,
      confirmed: pair.confirmed || '',
    }
    if (!test) edit({ ...blank, ...profile })
    else if (profile.address.startsWith('http:')) edit({ ...form, confirmed: '' })
    run(
      { operation: 'connect' },
      (r) => {
        if (test) {
          testResult('连接成功 · 可见 ' + r.rows.length + ' 个数据库，未保存')
          return
        }
        set({ connection, profile, dbs: r.rows.map((x) => x[0]), truncated: r.truncated })
        switchKind('stables')
      },
      connection,
    )
  }
  function chooseSaved(p, quick = false) {
    warn('')
    testResult('')
    edit({ ...blank, ...p })
    login.fill(
      p,
      (pair) => {
        edit({ ...blank, ...p, ...pair })
        if (!quick || !pair.password) return
        if (endpoint(p.address) !== p.address || !ready) return warn('请检查服务地址和本机连接服务。')
        if (p.address.startsWith('http:')) {
          if (!window.confirm('HTTP 未加密，用户名和密码将以明文发送。仅本次允许连接 ' + p.address + '？')) return
          return start(p, { ...pair, confirmed: p.address })
        }
        start(p, pair)
      },
      warn,
    )
  }
  useEffect(() => {
    if (ready && !active) {
      const p = claimStartup(items)
      if (p && !draft) chooseSaved(p, true)
    }
  }, [ready])
  function connect(e) {
    e.preventDefault()
    const target = e.currentTarget,
      action = e.nativeEvent.submitter?.value || 'connect'
    if (busy || login.pending) return
    warn('')
    testResult('')
    if (!address) return warn('请填写完整的 HTTP 或 HTTPS 地址与端口')
    const profile = { name: form.name.trim() || address, address }
    if (action !== 'save') {
      if (plain && form.confirmed !== address) return warn('请先确认明文传输风险')
      if (!form.user.trim() || !form.password) return warn('连接前请填写用户名和密码')
    }
    if (action === 'test' || action === 'connect') return start(profile, form, action === 'test')
    const old = items.find((p) => p.name === profile.name)
    if (old && old.address !== address && !window.confirm('同名连接已存在，覆盖地址会移除原凭据。继续保存？'))
      return
    login.perform(
      () => login.seal(profile, form, linked, target),
      (sealed) => {
        if (!saveProfile(profile, sealed)) return
        target.querySelectorAll('[data-lock]').forEach((el) => (el.value = ''))
        if (action === 'both') start({ ...profile, sealed }, form)
        else {
          edit({ ...blank, ...profile })
          notify(sealed ? '连接与加密凭据已保存' : '已保存连接地址')
        }
      },
      warn,
    )
  }
  function browse(database, operation) {
    choose(database)
    switchKind(operation)
    fill([])
    filter('')
    show(null)
    clearSelection()
    if (db !== database) {
      drafts.current.set(db, sql)
      write(drafts.current.get(database) || '')
      lastTemplate.current = ''
    }
    if (database)
      run({ operation, database }, (r) => {
        fill(r.rows.map((x) => x[0]))
        if (r.truncated) warn('只显示前 10000 项')
      })
  }
  function result(r) {
    show(r)
    go(0)
  }
  function inspect(table) {
    const tick = String.fromCharCode(96)
    const template = 'SELECT * FROM ' + tick + table.replaceAll(tick, tick + tick) + tick
    if (!sql.trim() || sql === lastTemplate.current) {
      write(template)
      lastTemplate.current = template
    }
    select(table)
    describe([])
    show(null)
    run({ operation: 'describe', database: db, table }, (r) => {
      describe(r.rows)
      result({ ...r, structure: table })
    })
  }
  function execute() {
    if (db && sql.trim() && !busy) {
      show(null)
      run({ operation: 'query', database: db, sql, limit }, (r) => {
        result(r)
        remember((h) => [{ db, sql }, ...h.filter((x) => x.db !== db || x.sql !== sql)].slice(0, 20))
      })
    }
  }
  const available = tables.filter((t) => String(t).toLowerCase().includes(term.toLowerCase()))
  return (
    <div className="tdapp">
      <div className="detailTitle">
        <button className="icon" title="返回" onClick={back}>
          <ArrowLeft />
        </button>
        {icon}
        <div>
          <div className="line">
            <h2>TDengine 涛思</h2>
            {star}
          </div>
          <p>时序查询、结构设计与数据管理</p>
        </div>
        <div className="space" />
        <Guide />
        {active &&
          (login.system ? (
            <QuickSave
              login={login}
              profile={items.find((p) => identity(p) === identity(active.profile)) || active.profile}
              credentials={active.connection}
              onStore={(sealed) => {
                if (
                  items.some((p) => p.name === active.profile.name && p.address !== active.profile.address) &&
                  !window.confirm('此名称已关联其他地址，是否替换原记录和凭据？')
                )
                  return false
                return saveProfile(active.profile, sealed)
              }}
              notify={notify}
            />
          ) : (
            <Locker
              profile={active.profile}
              credentials={active.connection}
              onStore={(sealed) => saveProfile(active.profile, sealed)}
              notify={notify}
            />
          ))}
      </div>
      <div className="tdstrip">
        <Activity />
        <strong>{active ? active.profile.name : busy ? '正在连接' : '未连接'}</strong>
        <span>{active ? active.connection.address : 'taosAdapter REST'}</span>
        <div className="space" />
        <ShieldCheck /> 变更需确认
        <button className="designOpen" disabled={busy} onClick={() => designing(true)}>
          <Plus />
          {active ? '新建与管理' : '离线设计'}
        </button>
        {(active || busy) && (
          <button onClick={disconnect}>
            <Unplug />
            {active ? '断开' : '取消'}
          </button>
        )}
      </div>
      {design && (
        <TDDesigner
          active={active}
          db={db}
          selection={selection}
          stable={kind === 'stables'}
          schema={schema}
          request={request}
          close={finish}
          notify={notify}
        />
      )}
      {!active ? (
        <div className="tdgrid">
          <section className="signalShelf">
            <SignalArt />
            <h3>
              <Database />
              我的连接
            </h3>
            <p>{items.length ? '单击填入，双击连接已记住密码的服务。' : '保存后可在这里切换连接。'}</p>
            {items.map((p) => (
              <div key={p.name} className="tdprofile">
                <button disabled={busy} onClick={(e) => chooseSaved(p, e.detail === 2)}>
                  <strong>{p.name}</strong>
                  <small>
                    {nativeLabel(p)}
                    {p.address}
                  </small>
                </button>
                <button
                  title="移除本地连接"
                  disabled={busy || login.pending}
                  onClick={() => {
                    if (window.confirm('移除此连接及本机加密凭据？') && save(items.filter((x) => x !== p))) {
                      trackStartup(p, null)
                      if (linked === p) edit(blank)
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                login.cancel()
                testResult('')
                edit(blank)
                warn('')
              }}
            >
              <Plus />
              新建连接
            </button>
          </section>
          <section>
            <h2>连接 TDengine</h2>
            <p>填写 taosAdapter 的 HTTP 或 HTTPS 地址。连接时只读取数据库列表。</p>
            <form onSubmit={connect}>
              <fieldset disabled={busy || login.pending}>
                <div className="tdfields">
                  <label>
                    连接名称
                    <input
                      value={form.name}
                      placeholder="默认使用服务地址"
                      onChange={(e) => change({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    服务地址
                    <input
                      value={form.address}
                      type="url"
                      required
                      autoComplete="off"
                      placeholder="https://host:6041"
                      onChange={(e) =>
                        change({
                          address: e.target.value,
                          password: '',
                          user: '',
                          confirmed: '',
                          remember: undefined,
                        })
                      }
                    />
                  </label>
                </div>
                {plain && (
                  <label className="tdwarning">
                    <input
                      type="checkbox"
                      checked={form.confirmed === address}
                      onChange={(e) => change({ confirmed: e.target.checked ? address : '' })}
                    />
                    HTTP 未加密，仅本次允许向 {address} 发送凭据
                  </label>
                )}
                <div className="tdfields">
                  <label>
                    用户名
                    <input
                      autoComplete="off"
                      value={form.user}
                      onChange={(e) => change({ user: e.target.value })}
                    />
                  </label>
                  <label>
                    密码
                    <input
                      autoComplete="new-password"
                      type="password"
                      value={form.password}
                      onChange={(e) => change({ password: e.target.value })}
                    />
                  </label>
                </div>
                <Remember
                  system={login.system}
                  draft={form}
                  linked={linked}
                  secure={address.startsWith('https:')}
                  change={change}
                />
                {linked?.sealed && (
                  <Locker
                    profile={linked}
                    notify={notify}
                    onFill={(pair) => change({ ...pair, confirmed: '' })}
                    onForget={() => {
                      if (!saveProfile(linked)) return false
                      edit({ ...blank, name: linked.name, address: linked.address })
                      return true
                    }}
                  />
                )}
                {tested && (
                  <p role="status" className="tested">
                    {tested}
                  </p>
                )}
                {error && (
                  <p role="alert" className="dberror">
                    {error}
                  </p>
                )}
                <div className="tdactions">
                  <button className="secondary" value="test" disabled={!ready}>
                    测试连接
                  </button>
                  <button className="secondary" value="connect" disabled={!ready}>
                    仅本次连接
                  </button>
                  <button className="secondary" value="save">
                    保存
                  </button>
                  <button className="primary tdconnect" value="both" disabled={!ready}>
                    <Database />
                    {busy ? '连接中…' : '保存并连接'}
                  </button>
                </div>
              </fieldset>
            </form>
          </section>
        </div>
      ) : (
        <div className="tdgrid tdwork">
          <section>
            <h3>
              <Database />
              数据库{' '}
              <small>
                {active.dbs.length}
                {active.truncated ? '+' : ''}
              </small>
            </h3>
            <select aria-label="选择数据库" value={db} onChange={(e) => browse(e.target.value, kind)}>
              <option value="">选择数据库</option>
              {active.dbs.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <div className="tdactions">
              {[
                ['stables', '超级表'],
                ['tables', '数据表'],
              ].map(([k, title]) => (
                <button key={k} aria-pressed={kind === k} disabled={!db} onClick={() => browse(db, k)}>
                  {title}
                </button>
              ))}
              <button disabled={!db} title="刷新列表" onClick={() => browse(db, kind)}>
                <RefreshCw />
              </button>
            </div>
            <input
              type="search"
              placeholder="查找表名"
              aria-label="查找表名"
              value={term}
              onChange={(e) => filter(e.target.value)}
            />
            <div className="tdtables">
              {available.slice(0, 300).map((t) => (
                <button key={t} aria-pressed={t === selection} title={t} onClick={() => inspect(t)}>
                  {kind === 'stables' ? <Layers3 /> : <Table2 />}
                  {t}
                </button>
              ))}
            </div>
            {available.length > 300 && <p>显示前 300 项，请输入表名筛选。</p>}
            {db && !busy && !available.length && <p>没有匹配的表</p>}
          </section>
          <section
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault()
                execute()
              }
            }}
          >
            <div className="tdactions">
              <h3>SQL 查询</h3>
              {history.some((h) => h.db === db) && (
                <select
                  aria-label="本次查询记录"
                  value=""
                  onChange={(e) => {
                    if (e.target.value !== '') write(history[+e.target.value].sql)
                  }}
                >
                  <option value="">本次记录</option>
                  {history.map(
                    (h, i) =>
                      h.db === db && (
                        <option key={i} value={i}>
                          {h.sql.slice(0, 80)}
                        </option>
                      ),
                  )}
                </select>
              )}
              <div className="space" />
              <select aria-label="最大行数" value={limit} onChange={(e) => cap(+e.target.value)}>
                {[100, 200, 500, 1000].map((x) => (
                  <option key={x} value={x}>
                    {x} 行
                  </option>
                ))}
              </select>
              {busy ? (
                <button
                  className="secondary"
                  onClick={() => {
                    task.current?.abort()
                    wait(false)
                  }}
                >
                  取消
                </button>
              ) : (
                <button className="primary" disabled={!db || !sql.trim()} onClick={execute} title="Ctrl+Enter">
                  <Play />
                  运行查询
                </button>
              )}
            </div>
            {selection && (
              <div className="tdactions tdquick">
                <b>{selection}</b>
                <span>填入</span>
                {['*', 'COUNT(*)', 'LAST_ROW(*)'].map((token, i) => (
                  <button
                    key={token}
                    onClick={() => {
                      const tick = String.fromCharCode(96)
                      write('SELECT ' + token + ' FROM ' + tick + selection.replaceAll(tick, tick + tick) + tick)
                    }}
                  >
                    {['明细', '计数', '最新一行'][i]}
                  </button>
                ))}
              </div>
            )}
            <div className="tdeditor">
              <Suspense fallback={<p>正在加载编辑器…</p>}>
                <Editor value={sql} update={write} language="sql" dark={dark} indent={2} label="TDengine SQL" />
              </Suspense>
            </div>
            {error && (
              <p role="alert" className="dberror">
                {error}
              </p>
            )}
            {!data ? (
              <p>{busy ? '正在读取…' : '选择库表查看结构，或输入单条 SELECT 后按 Ctrl+Enter。'}</p>
            ) : (
              <>
                <div className="tdactions">
                  <b>
                    {data.structure ? '表结构 · ' + data.structure + ' · ' : '查询结果 · '}
                    {data.rows.length} 行 · {data.ms} ms
                  </b>
                  <div className="space" />
                  <button title="复制为 JSON" onClick={() => copy(JSON.stringify(data), notify)}>
                    <Copy />
                  </button>
                  {['csv', 'json'].map((f) => (
                    <button key={f} onClick={() => exportRows(data, f)}>
                      <Download />
                      {f.toUpperCase()}
                    </button>
                  ))}
                </div>
                {data.truncated && <p>仅显示和导出截取后的结果。</p>}
                {!data.structure && <TDTrend data={data} />}
                <div className="tdresult">
                  <table>
                    <thead>
                      <tr>
                        {data.columns.map((c, i) => (
                          <th key={i}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.slice(page * 50, page * 50 + 50).map((row, i) => (
                        <tr key={i}>
                          {row.map((v, j) => (
                            <td key={j}>{cell(v)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data.rows.length > 50 && (
                  <div className="tdactions">
                    <button disabled={!page} onClick={() => go(page - 1)}>
                      上一页
                    </button>
                    {page + 1} / {Math.ceil(data.rows.length / 50)}
                    <button disabled={(page + 1) * 50 >= data.rows.length} onClick={() => go(page + 1)}>
                      下一页
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
