import { sessions, useKeepSession } from './useToolSessions'
import React, { useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  Leaf,
  Database,
  Plus,
  Trash2,
  Search,
  ChevronRight,
  ShieldCheck,
  Unplug,
  Layers,
  Download,
  Copy,
  Play,
  RefreshCw,
  Table,
  Braces,
  Pencil,
  Lock,
  Unlock,
  ListTree,
  X,
  History,
  Clock3,
} from 'lucide-react'
import { Remember, useSavedLogin, nativeLabel } from './SavedLogin'
import { identity, envelope } from './locker'
import { Locker, Guide } from './Locker.jsx'
import { localRequest, local } from './localBridge'
import { copy, download } from './helpers'
import './work.css'
import './mongo.css'
import './mongoExtra.css'
import { parseUri } from './mongoTools'
import { MongoFilter } from './MongoFilter'
import { Change, actions } from './MongoChange'
import { processFile } from './mongoWorker'

const store = 'tao:mongo:connections'
const empty = {
  kind: 'mongo',
  name: '',
  host: '',
  user: '',
  password: '',
  authSource: 'admin',
  defaultDb: '',
  replica: '',
  direct: false,
  tls: true,
  confirmed: '',
}
const initial = {
  operation: 'find',
  filter: '{}',
  projection: '{}',
  sort: '{"_id": -1}',
  pipeline: '[\n  { "$match": {} },\n  { "$limit": 25 }\n]',
  limit: 25,
}
const pretty = (x) => JSON.stringify(x, null, 2)
const operators = { find: '文档', aggregate: '聚合', indexes: '索引' }
function profile({ name, host, authSource, defaultDb = '', replica, direct, tls, sealed }) {
  return {
    kind: 'mongo',
    name: name.trim(),
    host: host.trim().replace(/\s*,\s*/g, ','),
    authSource: authSource.trim(),
    defaultDb: defaultDb.trim(),
    replica: replica.trim(),
    direct: !!direct,
    tls: !!tls,
    sealed: envelope(sealed),
  }
}
function profiles() {
  try {
    return JSON.parse(localStorage.getItem(store) || '[]').map(profile)
  } catch {
    return []
  }
}
async function api(request, signal) {
  if (location.origin !== local) throw Error('请使用桌面版，或运行 npm run studio 打开本机 5195 服务')
  const res = await localRequest('/api/mongo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-TaoTao': 'mongo' },
    body: JSON.stringify(request),
    signal,
    redirect: 'error',
    cache: 'no-store',
  })
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('MongoDB 本机服务未启用，请打开新版桌面应用')
  const result = await res.json()
  if (!res.ok) throw Error(result.error || '请求失败')
  return result
}
function useJob() {
  const [busy, set] = useState(false),
    [error, warn] = useState(''),
    ref = useRef()
  function cancel() {
    ref.current?.abort()
    ref.current = null
    set(false)
  }
  useEffect(() => () => ref.current?.abort(), [])
  async function run(body, done) {
    ref.current?.abort()
    const ctrl = (ref.current = new AbortController())
    set(true)
    warn('')
    try {
      const result = await api(body, ctrl.signal)
      if (!ctrl.signal.aborted) done(result)
    } catch (e) {
      if (!ctrl.signal.aborted) warn(e.message)
    } finally {
      if (ref.current === ctrl) set(false)
    }
  }
  return { busy, error, run, warn, cancel }
}
function Connect({ online, connected, notify }) {
  const uri = useRef()
  const [items, list] = useState(profiles),
    [form, edit] = useState(empty),
    [status, tested] = useState('')
  const job = useJob(),
    login = useSavedLogin()
  const target = profile(form),
    old = items.find((x) => x.name === target.name),
    linked = old && identity(old) === identity(target) ? old : null
  function persist(records) {
    try {
      localStorage.setItem(store, JSON.stringify(records))
      list(records)
      return true
    } catch {
      job.warn('无法保存，请核对本机存储权限')
      return false
    }
  }
  function choose(p = empty) {
    job.cancel()
    job.warn('')
    tested('')
    if (uri.current) uri.current.value = ''
    edit({ ...empty, ...p })
    login.fill(p, (pair) => edit({ ...empty, ...p, ...pair }), job.warn)
  }
  function change(diff) {
    const next = { ...form, ...diff }
    if (identity(target) !== identity(profile(next)) && !Object.hasOwn(diff, 'name')) {
      Object.assign(next, { user: '', password: '', confirmed: '', remember: undefined })
    }
    edit(next)
    tested(
      (form.user || form.password) && !next.user && !next.password && identity(target) !== identity(profile(next))
        ? '目标已变化，请重新填写用户名和密码。'
        : '',
    )
    job.warn('')
  }
  function submit(e) {
    e.preventDefault()
    if (uri.current.value) return job.warn('请先点击「解析到表单」并核对连接信息')
    const mode = e.nativeEvent.submitter?.value || 'connect',
      el = e.currentTarget
    const c = { ...target, user: form.user.trim(), password: form.password, confirmed: form.confirmed }
    delete c.sealed
    if (!c.host || /[/@?#\s]/.test(c.host)) return job.warn('仅填写主机与端口，请在下方单独填写用户名和密码')
    if (!!c.user !== !!c.password) return job.warn('请同时填写用户名与密码，或都留空')
    if (mode !== 'save' && !c.tls && c.confirmed !== c.host) return job.warn('请确认此次连接的明文传输风险')
    const connect = () =>
      job.run({ operation: 'connect', connection: c }, (r) => {
        const status = r.restricted
          ? '已认证，账号无列库权限。连接后请指定已知库名。'
          : r.names.length + ' 个可见库'
        if (mode === 'test')
          tested('连接成功 · ' + (r.legacy ? '兼容模式 · ' : '') + status + ' · ' + r.ms + ' ms')
        else
          connected({
            connection: { ...c, legacy: !!r.legacy },
            names: r.names,
            restricted: r.restricted,
            suggested: r.suggested,
          })
      })
    if (!['save', 'both'].includes(mode)) return connect()
    if (!c.name) return job.warn('请填写连接名称')
    if (old && !linked && !window.confirm('将替换同名连接及原有凭据，继续吗？')) return
    login.perform(
      () => login.seal(target, form, linked, el),
      (sealed) => {
        const p = { ...target, sealed }
        if (!persist([p, ...items.filter((x) => x.name !== c.name)])) return
        el.querySelectorAll('[data-lock]').forEach((x) => (x.value = ''))
        notify('已保存连接')
        if (mode === 'both') connect()
        else choose(p)
      },
      job.warn,
    )
  }
  function fillUri(raw) {
    uri.current.value = ''
    tested('')
    try {
      const parsed = parseUri(raw)
      edit({ ...empty, name: form.name, ...parsed })
      job.warn('')
      tested(
        '已在本机解析 · 认证库 ' + parsed.authSource + ' · ' + (parsed.tls ? 'TLS' : '未启用 TLS') + ' · 尚未连接',
      )
    } catch (e) {
      edit({ ...empty, name: form.name })
      job.warn(e.message)
    }
  }
  function field(k, label, hint) {
    return (
      <label>
        {label}
        <input
          className="field"
          autoComplete={k === 'password' ? 'new-password' : 'off'}
          name={k}
          type={k === 'password' ? 'password' : 'text'}
          maxLength={k === 'name' ? 60 : k === 'password' ? 2048 : 600}
          placeholder={hint}
          value={form[k]}
          onPaste={
            k === 'host'
              ? (e) => {
                  const raw = e.clipboardData.getData('text')
                  if (/mongodb(?:\+srv)?:\/\//i.test(raw)) {
                    e.preventDefault()
                    fillUri(raw)
                  }
                }
              : undefined
          }
          onChange={(e) => change({ [k]: e.target.value })}
        />
      </label>
    )
  }
  return (
    <div className="mgLayout mgSetup">
      <div className="mgSide">
        <div className="mgArt">
          <svg viewBox="0 0 300 135" aria-hidden="true">
            <defs>
              <pattern id="mgDots" width="13" height="13" patternUnits="userSpaceOnUse">
                <circle cx="3" cy="3" r=".85" fill="#76d3af" opacity=".5" />
              </pattern>
            </defs>
            <rect width="300" height="135" fill="url(#mgDots)" />
            {[48, 26, 4].map((y, i) => (
              <g
                key={i}
                transform={'translate(0 ' + y + ')'}
                fill={['#168f72', '#4fcea4', '#b4f5ce'][i]}
                stroke="#093f39"
                strokeWidth="2"
              >
                <path d="M84 42v12l66 29 66-29V42z" />
                <path d="M84 42l66-29 66 29-66 29z" />
                <path d="M150 72v10" />
              </g>
            ))}
            <path fill="#10674f" d="M124 45Q139 25 178 40Q159 57 124 45" />
            <path d="M119 47l42-6" stroke="#49bd81" strokeWidth="2" />
          </svg>
          <div>
            <b>MongoDB</b>
            <span>文档数据库</span>
          </div>
        </div>
        <div className="mgHead">
          <strong>我的连接 · {items.length}</strong>
          <button onClick={() => choose()}>
            <Plus />
            新建
          </button>
        </div>
        {!items.length && <p>保存常用服务器后，单击名称即可填入配置。</p>}
        {items.map((p) => (
          <div key={p.name} className="mgProfile">
            <button onClick={() => choose(p)} aria-pressed={p === linked}>
              <Database />
              <span>
                {p.name}
                <small>
                  {nativeLabel(p)}
                  {p.host}
                </small>
              </span>
            </button>
            <button
              title="删除保存的连接"
              onClick={() => {
                if (
                  window.confirm('删除本机连接「' + p.name + '」及其凭据？') &&
                  persist(items.filter((x) => x !== p))
                )
                  choose()
              }}
            >
              <Trash2 />
            </button>
          </div>
        ))}
      </div>
      <form className="mgForm" onSubmit={submit}>
        <h3>连接 MongoDB</h3>
        <p>可直接在服务器地址粘贴 mongodb:// 连接串。自动识别旧版协议。测试只验证连接和可见库权限。</p>
        <fieldset disabled={job.busy || login.pending}>
          <details className="mgFilter">
            <summary>从 MongoDB URI 填入</summary>
            <input
              ref={uri}
              autoComplete="new-password"
              aria-label="MongoDB URI"
              type="password"
              className="field"
              placeholder="mongodb://…"
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault()
              }}
            />
            <div className="mgLine">
              <button type="button" onClick={() => fillUri(uri.current.value)}>
                解析到表单
              </button>
              <small>仅在本机解析，请核对认证库和 TLS。</small>
            </div>
          </details>
          <div className="mgFields">
            {field('name', '连接名称', '例如 开发环境')}
            {field('host', '服务器地址', 'localhost:27017，多个节点用英文逗号分隔')}
            {field('replica', '副本集名称（可选）', '例如 rs0')}
            {field('authSource', '认证库 · authSource', 'admin')}
            {field('defaultDb', '目标数据库（可选）', '无列库权限时指定业务库')}
            <p>认证库用于验证账号，目标库用于浏览。连接后再选库读取集合。</p>
          </div>
          <div className="mgLine">
            <label>
              <input type="checkbox" checked={form.tls} onChange={(e) => change({ tls: e.target.checked })} /> TLS
              加密
            </label>
            <label>
              <input
                type="checkbox"
                checked={form.direct}
                onChange={(e) => change({ direct: e.target.checked })}
              />{' '}
              直连单节点
            </label>
          </div>
          {!form.tls && (
            <label className="mgAlert">
              <input
                type="checkbox"
                checked={!!target.host && form.confirmed === target.host}
                onChange={(e) => change({ confirmed: e.target.checked ? target.host : '' })}
              />{' '}
              数据传输未加密，仅在可信网络内允许此次连接 {target.host}
            </label>
          )}
          <div className="mgFields">
            {field('user', '用户名', '无认证时留空')}
            {field('password', '密码', '无认证时留空')}
          </div>
          <Remember manual draft={form} linked={linked} secure={form.tls} change={change} system={login.system} />
          {linked?.sealed && (
            <Locker
              profile={linked}
              notify={notify}
              onFill={(pair) => change({ ...pair, confirmed: '' })}
              onForget={() => {
                if (!persist(items.map((x) => (x === linked ? { ...x, sealed: undefined } : x)))) return false
                choose({ ...linked, sealed: undefined })
                return true
              }}
            />
          )}
          {status && (
            <div className="mgOK" role="status">
              {status}
            </div>
          )}
          {job.error && (
            <div className="mgAlert" role="alert">
              {job.error}
            </div>
          )}
          <div className="mgLine mgActions">
            <button value="test" disabled={!online}>
              测试连接
            </button>
            <button value="connect" disabled={!online}>
              仅本次连接
            </button>
            <button value="save">保存</button>
            <button value="both" disabled={!online} className="mgPrimary">
              <Database />
              {job.busy ? '连接中…' : '保存并连接'}
            </button>
          </div>
        </fieldset>
      </form>
    </div>
  )
}
const scalar = (v) => {
  if (v === undefined) return ''
  if (v === null) return 'null'
  if (typeof v !== 'object') return String(v)
  for (const tag of ['$oid', '$numberInt', '$numberDecimal', '$numberLong', '$numberDouble'])
    if (typeof v[tag] === 'string') return v[tag]
  if (v.$date?.$numberLong) {
    const d = new Date(Number(v.$date.$numberLong))
    if (Number.isFinite(+d)) return d.toISOString()
  }
  return JSON.stringify(v)
}
function Explorer({ session, notify, disconnect }) {
  const { connection } = session
  const resume = sessions.get('mongo') || {}
  const builder = useRef(resume.builder?.current ?? null)
  const [manualDb, enterDb] = useState(''),
    [restricted, restrict] = useState(resume.restricted ?? false)
  const [names, setNames] = useState(
      resume.names ?? (session.suggested ? [session.suggested, ...session.names] : session.names),
    ),
    [selected, check] = useState([]),
    [fmt, format] = useState(resume.fmt ?? 'json'),
    [saving, savingFile] = useState(false)
  const [database, db] = useState(resume.database ?? ''),
    [collections, list] = useState(resume.collections ?? []),
    [collection, select] = useState(resume.collection ?? ''),
    [term, search] = useState(resume.term ?? '')
  const [revision, resetDraft] = useState(resume.revision ?? 0)
  const [query, edit] = useState(resume.query ?? initial),
    [result, show] = useState(resume.result ?? null),
    [index, pick] = useState(resume.index ?? 0),
    [view, switchView] = useState(resume.view ?? 'table')
  const [write, allow] = useState(false),
    [modal, open] = useState(''),
    [history, log] = useState(resume.history ?? []),
    [advanced, expand] = useState(resume.advanced ?? false)
  const job = useJob()
  useKeepSession('mongo', {
    session,
    restricted,
    names,
    database,
    collections,
    collection,
    term,
    query,
    result,
    index,
    view,
    history,
    advanced,
    fmt,
    revision,
    builder,
  })
  const rows = result?.documents || [],
    row = rows[index],
    cols = [...new Set(rows.flatMap(Object.keys))].slice(0, 40)
  const patch = (v) => edit((q) => ({ ...q, ...v }))
  const isFind = result?.query.operation === 'find'
  const eligible = isFind ? rows.filter((r) => Object.hasOwn(r, '_id') && r._id !== null) : []
  const system = ['admin', 'config', 'local'].includes(database.toLowerCase())
  const locked = !write || job.busy || system || /^system\./i.test(collection)
  async function exportRows(data, format, suffix = 'page') {
    savingFile(true)
    try {
      if (!data.length) throw Error('没有匹配文档')
      const blob = await processFile({ rows: data, format })
      const url = URL.createObjectURL(blob)
      download(url, collection + '-' + suffix + '.' + format)
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      notify('已生成 ' + data.length + ' 条导出记录')
    } catch (e) {
      job.warn(e.message)
    } finally {
      savingFile(false)
    }
  }
  function exportAll() {
    job.run({ ...result.query, connection, database, collection, skip: 0, exportAll: true }, (r) =>
      exportRows(r.documents, fmt, 'matched'),
    )
  }
  const canEdit = result?.query.operation === 'find' && row && Object.hasOwn(row, '_id')
  function run(name = collection, q = query, skip = 0, selectedDb = database) {
    if (!name) return
    check([])
    job.run({ ...q, connection, database: selectedDb, collection: name, skip }, (r) => {
      show({ ...r, query: q, skip })
      pick(0)
      if (q.operation !== 'indexes')
        log((h) => [q, ...h.filter((x) => JSON.stringify(x) !== JSON.stringify(q))].slice(0, 12))
    })
  }
  function browse(name, selectedDb = database) {
    resetDraft((n) => n + 1)
    select(name)
    allow(false)
    switchView('table')
    edit(initial)
    show(null)
    expand(false)
    run(name, initial, 0, selectedDb)
  }
  function load(name, after) {
    job.cancel()
    check([])
    restrict(false)
    db(name)
    select('')
    show(null)
    search('')
    list([])
    log([])
    allow(false)
    job.warn('')
    if (name)
      job.run({ connection, operation: 'collections', database: name }, (r) => {
        restrict(!!r.restricted)
        list(r.names)
        if (after && r.names.includes(after)) browse(after, name)
      })
  }
  function manage(op) {
    job.warn('')
    open(op)
  }
  function save(body, report) {
    open('')
    check([])
    notify(actions[body.operation] + '完成' + report)
    allow(false)
    switch (body.operation) {
      case 'createDatabase':
        setNames([...new Set([...names, body.database])].sort())
        load(body.database, body.collection)
        break
      case 'dropDatabase':
        setNames(names.filter((n) => n !== body.database))
        load('')
        break
      case 'create':
        load(database, body.collection)
        break
      case 'dropCollection':
        load(database)
        break
      default:
        run(collection, result?.query || query)
    }
  }
  const field = (key, title, n = 2) => (
    <label>
      {title}
      <textarea
        spellCheck={false}
        rows={n}
        aria-label={title}
        className="field"
        value={query[key]}
        onChange={(e) => patch({ [key]: e.target.value })}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !job.busy) run()
        }}
      />
    </label>
  )
  const visible = collections.filter((x) => x.toLowerCase().includes(term.trim().toLowerCase()))
  return (
    <>
      <div className="mgStrip">
        <span>
          <i />
          {connection.name || connection.host}
        </span>
        <span>
          {connection.host} · {connection.tls ? 'TLS' : '未加密'}
          {connection.legacy ? ' · 兼容模式' : ''}
        </span>
        <div className="space" />
        <button
          aria-pressed={write}
          title={write ? '恢复只读' : '允许一次写入'}
          disabled={job.busy}
          onClick={() => allow(!write)}
        >
          {write ? <Unlock /> : <Lock />}
          {write ? '允许写入' : '只读模式'}
        </button>
        <button disabled={!!modal} onClick={disconnect}>
          <Unplug />
          断开
        </button>
      </div>
      <div className="mgLayout">
        <div className="mgSide">
          <div className="mgHead">
            <strong>
              <Database />
              数据库 · {names.length}
            </strong>
            <button title="刷新集合" disabled={!database || job.busy} onClick={() => load(database)}>
              <RefreshCw />
            </button>
          </div>
          {(session.restricted || session.suggested) && (
            <div className="mgNote">
              {session.restricted ? '认证成功，当前账号无列库权限。' : '目标库未在可见列表中。'}
              请指定已知库名，实际权限以服务器为准。
            </div>
          )}
          <select aria-label="数据库" className="field" value={database} onChange={(e) => load(e.target.value)}>
            <option value="">选择数据库</option>
            {names.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <details className="mgFilter" open={!!session.restricted && !names.length}>
            <summary>手动指定数据库</summary>
            <input
              className="field"
              aria-label="已知库名"
              placeholder="输入已有库名"
              value={manualDb}
              onChange={(e) => enterDb(e.target.value)}
            />
            <button
              disabled={job.busy || !manualDb.trim()}
              onClick={() => {
                const n = manualDb.trim()
                setNames((old) => (old.includes(n) ? old : [...old, n]))
                enterDb('')
                load(n)
              }}
            >
              查看集合
            </button>
          </details>
          <div className="mgLine mgDbOps">
            <button disabled={!write || job.busy} onClick={() => manage('createDatabase')}>
              新建数据库
            </button>
            <button
              className="mgRisk"
              disabled={!write || job.busy || system || !database}
              onClick={() => manage('dropDatabase')}
            >
              删除数据库
            </button>
          </div>
          <div className="mgHead">
            <strong>集合 · {collections.length}</strong>
            <button disabled={!write || !database || system || job.busy} onClick={() => manage('create')}>
              <Plus />
              新建集合
            </button>
          </div>
          {collection && (
            <button disabled={locked} className="mgRisk mgDrop" onClick={() => manage('dropCollection')}>
              <Trash2 />
              删除集合
            </button>
          )}
          {restricted && <div className="mgNote">无列出集合的权限。可输入完整集合名，按现有权限尝试读取。</div>}
          <label className="mgSearch">
            <Search />
            <input
              placeholder={restricted ? '输入完整集合名' : '筛选集合'}
              value={term}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {database && term.trim() && !collections.includes(term.trim()) && (
            <button disabled={job.busy} onClick={() => browse(term.trim())}>
              按名称读取集合
            </button>
          )}
          <div className="mgList">
            {visible.map((name) => (
              <button key={name} aria-pressed={collection === name} onClick={() => browse(name)}>
                <Layers />
                {name}
                <ChevronRight />
              </button>
            ))}
          </div>
          {!visible.length && (
            <p>
              {!database
                ? '选库后显示集合。'
                : job.busy
                  ? '正在读取…'
                  : term
                    ? '没有匹配的集合。'
                    : '暂无可见集合。'}
            </p>
          )}
        </div>
        <section className="mgWork">
          {job.error && !modal && (
            <div role="alert" className="mgAlert">
              {job.error}
            </div>
          )}
          {!collection ? (
            <div className="mgEmpty">
              <Leaf />
              <h3>
                {!names.length ? '请在左侧指定数据库' : database ? '选择集合查看文档' : '选择数据库开始浏览'}
              </h3>
              <p>
                {!names.length
                  ? '输入已知库名后点击「查看集合」。'
                  : database
                    ? restricted
                      ? '请输入完整集合名后点击「按名称读取集合」。'
                      : '切换到允许写入后可新建集合。'
                    : '默认只读，查询记录仅保留在本次会话中。'}
              </p>
              {!database && (
                <div className="mgLine">
                  {names.slice(0, 12).map((n) => (
                    <button key={n} onClick={() => load(n)}>
                      <Database />
                      {n}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="mgHead">
                <strong>
                  {database} / {collection}
                </strong>
                <div className="mgLine">
                  {Object.keys(operators).map((k) => (
                    <button
                      key={k}
                      aria-pressed={query.operation === k}
                      onClick={() => {
                        job.cancel()
                        check([])
                        allow(false)
                        patch({ operation: k })
                        show(null)
                        run(collection, { ...query, operation: k })
                      }}
                    >
                      {operators[k]}
                    </button>
                  ))}
                </div>
              </div>
              {query.operation === 'find' && (
                <>
                  <MongoFilter
                    memory={builder}
                    scope={collection + ':' + revision}
                    key={collection + ':' + revision}
                    docs={rows}
                    busy={job.busy}
                    current={query.filter}
                    apply={(filter) => {
                      const q = { ...query, filter }
                      edit(q)
                      run(collection, q)
                    }}
                  />
                  {field('filter', '筛选条件 · Filter')}
                  {advanced && (
                    <div className="mgFields">
                      {field('projection', '字段投影 · Project')}
                      {field('sort', '排序 · Sort')}
                    </div>
                  )}
                </>
              )}
              {query.operation === 'aggregate' && field('pipeline', '聚合管道 · Pipeline', 6)}
              <div className="mgLine mgBar">
                {query.operation === 'find' && (
                  <button onClick={() => expand(!advanced)}>
                    <ListTree />
                    {advanced ? '收起' : '投影与排序'}
                  </button>
                )}
                {query.operation !== 'indexes' && (
                  <>
                    <select
                      aria-label="每页数量"
                      value={query.limit}
                      onChange={(e) => patch({ limit: +e.target.value })}
                    >
                      {[10, 25, 50, 100].map((n) => (
                        <option key={n} value={n}>
                          {n} 条 / 页
                        </option>
                      ))}
                    </select>
                    <button
                      title="清空查询条件"
                      onClick={() => {
                        resetDraft((n) => n + 1)
                        edit({ ...initial, operation: query.operation })
                      }}
                    >
                      重置
                    </button>
                    {!!history.length && (
                      <label>
                        <History />
                        <select
                          aria-label="本次查询记录"
                          value=""
                          onChange={(e) => {
                            if (e.target.value !== '') {
                              const q = history[+e.target.value]
                              resetDraft((n) => n + 1)
                              edit(q)
                              expand(true)
                            }
                          }}
                        >
                          <option value="">查询记录</option>
                          {history.map((q, i) => (
                            <option key={i} value={i}>
                              {operators[q.operation]} ·{' '}
                              {(q.operation === 'find' ? q.filter : q.pipeline).slice(0, 42)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </>
                )}
                <div className="space" />
                {query.operation === 'find' && (
                  <>
                    <button disabled={locked} onClick={() => manage('insert')}>
                      <Plus />
                      新增文档
                    </button>
                    <button disabled={locked} onClick={() => manage('import')}>
                      批量导入
                    </button>
                  </>
                )}
                {query.operation === 'indexes' && (
                  <>
                    <button disabled={locked} onClick={() => manage('createIndex')}>
                      创建索引
                    </button>
                    <button
                      className="mgRisk"
                      disabled={locked || !row?.name || row.name === '_id_' || view !== 'table'}
                      onClick={() => manage('dropIndex')}
                    >
                      删除索引
                    </button>
                  </>
                )}
                {job.busy ? (
                  <button onClick={job.cancel}>取消查询</button>
                ) : (
                  <button className="mgPrimary" onClick={() => run()}>
                    <Play />
                    {query.operation === 'indexes' ? '刷新索引' : '执行查询'}
                  </button>
                )}
              </div>
              {job.busy && !modal && <p role="status">正在处理…</p>}
              {result && (
                <>
                  <div className="mgLine mgResultBar">
                    <span>
                      <Clock3 />
                      {result.ms} ms · {rows.length} 条
                    </span>
                    {JSON.stringify(result.query) !== JSON.stringify(query) && (
                      <small>条件已改，仍显示上次结果</small>
                    )}
                    <div className="space" />
                    <button aria-pressed={view === 'table'} onClick={() => switchView('table')}>
                      <Table />
                      表格
                    </button>
                    <button aria-pressed={view === 'json'} onClick={() => switchView('json')}>
                      <Braces />
                      JSON
                    </button>
                    {['json', 'jsonl', 'csv'].map((fmt) => (
                      <button
                        key={fmt}
                        disabled={!rows.length || saving}
                        title="导出当前页"
                        onClick={() => exportRows(rows, fmt)}
                      >
                        <Download />
                        {fmt.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  {isFind && (
                    <div className="mgLine mgBatch">
                      <strong>已选 {selected.length}</strong>
                      <button disabled={locked || !selected.length} onClick={() => manage('patchMany')}>
                        批量修改
                      </button>
                      <button
                        className="mgRisk"
                        disabled={locked || !selected.length}
                        onClick={() => manage('deleteMany')}
                      >
                        批量删除
                      </button>
                      <div className="space" />
                      <select aria-label="批量导出格式" value={fmt} onChange={(e) => format(e.target.value)}>
                        {['json', 'jsonl', 'csv'].map((f) => (
                          <option key={f} value={f}>
                            {f.toUpperCase()}
                          </option>
                        ))}
                      </select>
                      <button
                        disabled={!selected.length || saving}
                        onClick={() => exportRows(selected, fmt, 'selected')}
                      >
                        导出勾选
                      </button>
                      <button
                        title="沿用已执行的条件、排序及投影，最多 10000 条 / 12 MB"
                        disabled={
                          job.busy ||
                          saving ||
                          !rows.length ||
                          JSON.stringify(query) !== JSON.stringify(result.query)
                        }
                        onClick={exportAll}
                      >
                        导出全部匹配
                      </button>
                    </div>
                  )}
                  {!rows.length ? (
                    <p>没有匹配的记录。请检查筛选条件或切换集合。</p>
                  ) : (
                    <>
                      {view === 'table' ? (
                        <div className="mgGrid">
                          <table>
                            <thead>
                              <tr>
                                <th>
                                  {isFind && (
                                    <input
                                      type="checkbox"
                                      aria-label="全选本页"
                                      disabled={!eligible.length}
                                      checked={!!eligible.length && selected.length === eligible.length}
                                      onChange={(e) => check(e.target.checked ? eligible : [])}
                                    />
                                  )}{' '}
                                  #
                                </th>
                                {cols.map((k) => (
                                  <th key={k}>{k}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((d, i) => (
                                <tr
                                  key={i}
                                  tabIndex={0}
                                  aria-selected={i === index}
                                  onClick={() => pick(i)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') pick(i)
                                  }}
                                >
                                  <td>
                                    {isFind && (
                                      <input
                                        type="checkbox"
                                        aria-label={'勾选第' + (i + 1) + '条'}
                                        disabled={!eligible.includes(d)}
                                        checked={selected.includes(d)}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) =>
                                          check(
                                            e.target.checked ? [...selected, d] : selected.filter((x) => x !== d),
                                          )
                                        }
                                      />
                                    )}{' '}
                                    {result.skip + i + 1}
                                  </td>
                                  {cols.map((k) => (
                                    <td key={k}>{Object.hasOwn(d, k) ? scalar(d[k]).slice(0, 220) : '—'}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <pre className="mgJson">{pretty(rows)}</pre>
                      )}
                      {result.query.operation !== 'indexes' && (
                        <div className="mgLine mgPager">
                          <span>
                            {result.skip + 1} – {result.skip + rows.length}
                          </span>
                          <div className="space" />
                          <button
                            disabled={!result.skip || job.busy}
                            onClick={() =>
                              run(collection, result.query, Math.max(0, result.skip - result.query.limit))
                            }
                          >
                            上一页
                          </button>
                          <button
                            disabled={!result.more || job.busy}
                            onClick={() => run(collection, result.query, result.skip + rows.length)}
                          >
                            下一页
                          </button>
                        </div>
                      )}
                      {row && view === 'table' && (
                        <details className="mgDetail" open>
                          <summary>第 {result.skip + index + 1} 条 · Extended JSON</summary>
                          <div className="mgLine">
                            <button onClick={() => copy(pretty(row), notify)}>
                              <Copy />
                              复制完整记录
                            </button>
                            {canEdit && (
                              <>
                                <button
                                  disabled={locked}
                                  title={write ? '更新字段' : '点击顶部「只读模式」允许写入'}
                                  onClick={() => manage('patch')}
                                >
                                  <Pencil />
                                  更新字段
                                </button>
                                <button
                                  disabled={locked}
                                  title={write ? '删除文档' : '点击顶部「只读模式」允许写入'}
                                  onClick={() => manage('delete')}
                                >
                                  <Trash2 />
                                  删除文档
                                </button>
                              </>
                            )}
                          </div>
                          <pre className="mgJson">{pretty(row)}</pre>
                        </details>
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </section>
      </div>
      {modal && (
        <Change
          operation={modal}
          connection={connection}
          api={api}
          database={database}
          collection={collection}
          row={row}
          selected={selected}
          close={() => {
            allow(false)
            manage('')
          }}
          done={save}
        />
      )}
    </>
  )
}
export default function Mongo({ back, star, icon, notify }) {
  const [session, connected] = useState(() => sessions.get('mongo')?.session ?? null),
    [online, set] = useState(false),
    [error, warn] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    api({ operation: 'status' }, ctrl.signal)
      .then((r) => set(r.available))
      .catch((e) => {
        if (!ctrl.signal.aborted) warn(e.message)
      })
    return () => ctrl.abort()
  }, [])
  return (
    <div className="mgApp">
      <div className="detailTitle">
        <button className="icon" title="返回" onClick={back}>
          <ArrowLeft />
        </button>
        {icon}
        <div>
          <div className="line">
            <h2>MongoDB 管理</h2>
            {star}
          </div>
          <p>集合、文档与聚合查询</p>
        </div>
        <div className="space" />
        <Guide mongo />
      </div>
      {session ? (
        <Explorer session={session} notify={notify} disconnect={() => sessions.clear(['mongo'])} />
      ) : (
        <>
          <div className="mgStrip">
            <span>
              <Leaf />
              MongoDB
            </span>
            <span>{error || (online ? '本机服务就绪' : '检查本机服务…')}</span>
            <div className="space" />
            <span>
              <ShieldCheck />
              默认只读
            </span>
          </div>
          <Connect online={online} connected={connected} notify={notify} />
        </>
      )}
    </div>
  )
}
