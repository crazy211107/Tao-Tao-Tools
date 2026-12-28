import { Remember, useSavedLogin, nativeLabel, claimStartup, trackStartup, QuickSave } from './SavedLogin'
import { Locker, Guide } from './Locker.jsx'
import { identity, envelope } from './locker'
import SignalArt from './SignalArt'
import React, { useState, useEffect, useRef } from 'react'
import { Plug, Plus, Pencil, Trash2, X, Server, ShieldCheck, ChevronRight } from 'lucide-react'
import { local, localRequest } from './localBridge'
export { local }
const storageKey = 'tao:kafka:connections'
const blank = { name: '', brokers: '', mechanism: 'none', tls: true }
const safe = ({ id, name, brokers, mechanism, tls, sealed }) => ({
  id,
  name,
  brokers,
  mechanism,
  tls,
  sealed: envelope(sealed),
})
export async function api(method, payload, signal) {
  if (location.origin !== local) throw Error('请在本机 Kafka 服务中操作')
  const res = await localRequest('/api/kafka/' + method, {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-TaoTao': method },
    body: JSON.stringify(payload),
    signal,
  }).catch((e) => {
    if (e.name === 'AbortError') throw e
    throw Error('无法访问本机服务，请检查 5195 端口并重试')
  })
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('请使用 npm run kafka 启动本机服务')
  const result = await res.json()
  if (!res.ok) throw Error(result.error || '读取失败')
  return result
}
export function authData(active) {
  if (active.remote) return { profile: active.remote }
  const { brokers, tls, mechanism, user, password, plainTarget } = active
  return { connection: { brokers, tls, mechanism, user, password, plainTarget } }
}
function saved() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || '[]')
      .filter(
        (x) =>
          typeof x?.id === 'string' &&
          x.id.startsWith('user-') &&
          typeof x.name === 'string' &&
          typeof x.brokers === 'string',
      )
      .map(safe)
  } catch {
    return []
  }
}
export default function Connections({
  active,
  connect,
  pending,
  notify,
  children,
  disconnect,
  failure,
  clearFailure,
}) {
  const login = useSavedLogin()
  const [tested, testResult] = useState('')
  const dlg = useRef(),
    [items, setItems] = useState(saved),
    [remote, load] = useState([]),
    [input, edit] = useState(null),
    [status, service] = useState(location.origin === local ? 'loading' : 'external'),
    [quick, preset] = useState(blank),
    [attempt, retry] = useState(0),
    [error, warn] = useState(''),
    [remove, confirm] = useState(null)
  const matching = items.filter((p) => p.brokers === quick.brokers && p.mechanism === quick.mechanism)
  const initial = matching.find((p) => p.tls === quick.tls) ?? (matching.length === 1 ? matching[0] : null)
  const draft = input ?? (active ? null : initial || quick)
  function clearNotice() {
    testResult('')
    if (error) warn('')
    if (!active && failure) clearFailure()
  }
  function reset(item) {
    login.cancel()
    clearNotice()
    edit(item)
    warn('')
    confirm(null)
  }
  useEffect(() => {
    if (location.origin !== local) return
    const ctl = new AbortController()
    service('loading')
    const timer = setTimeout(() => ctl.abort(), 5000)
    let disposed = false
    api('profiles', {}, ctl.signal)
      .then((data) => {
        if (disposed) return
        load(data.profiles.map((p) => ({ remote: p.id, id: 'env-' + p.id, name: p.name })))
        if (data.quick) preset({ ...data.quick, name: data.quick.brokers })
        service('ready')
      })
      .catch(() => {
        if (!disposed) service('offline')
      })
      .finally(() => clearTimeout(timer))
    return () => {
      disposed = true
      ctl.abort()
      clearTimeout(timer)
    }
  }, [attempt, !!active])
  const profiles = [...remote, ...items]
  if (active?.temporary) profiles.push({ ...safe(active), temporary: true, name: active.name + ' · 临时' })
  const plain = draft?.mechanism === 'plain' && !draft.tls
  const target = draft?.brokers.trim() || ''
  // A preset never authorizes a TLS downgrade or transmission of credentials.
  const mismatch =
    target &&
    target === quick.brokers &&
    quick.mechanism === 'plain' &&
    quick.tls === false &&
    draft.mechanism === 'plain' &&
    draft.tls
  const open = (item = null) => {
    login.cancel()
    clearNotice()
    edit(item)
    confirm(null)
    warn('')
    dlg.current?.showModal()
  }
  function save(next) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next.map(safe)))
      setItems(next.map(safe))
      return true
    } catch {
      warn('无法保存，请检查浏览器的本地存储设置')
      return false
    }
  }
  const linked = items.find((x) => x.id === draft?.id && identity(x) === identity(draft))
  function storeKey(sealed) {
    const previous = items.find((x) => x.name === active.name)
    const id = keyProfile.id
    if (remote.some((x) => x.name === active.name) || (!active.temporary && previous && previous.id !== id))
      return false
    const entry = { ...safe(active), id, sealed }
    if (
      previous &&
      identity(previous) !== identity(entry) &&
      !window.confirm('此名称已关联其他集群或认证方式，是否替换原记录和凭据？')
    )
      return false
    if (!save([...items.filter((x) => x.id !== id), entry])) return false
    trackStartup(previous, entry)
    return true
  }
  const keyProfile = active?.temporary
    ? { ...safe(active), id: items.find((x) => x.name === active.name)?.id || 'user-' + active.id }
    : active
  function activate(p) {
    if (status !== 'ready') {
      open(p.remote ? null : p)
      warn('本机服务未在当前地址启用')
      return
    }
    dlg.current?.close()
    if (!active) reset(p.remote ? null : { ...safe(p), id: p.temporary ? undefined : p.id })
    connect(p)
  }
  function choose(p, quickConnect = false, editing = false) {
    if (!p || p.temporary || pending) return
    if (!editing && (p.remote || p.mechanism === 'none')) return activate(p)
    open({ ...p })
    login.fill(
      p,
      (pair) => {
        edit({ ...p, ...pair })
        if (!quickConnect || !pair.password) return
        if (!p.tls) {
          const message = p.mechanism === 'plain' ? '用户名和密码将以明文发送。' : '连接未启用 TLS。'
          if (!window.confirm(message + '仅本次允许连接 ' + p.brokers + '？')) return
          return activate({ ...p, ...pair, plainTarget: p.brokers })
        }
        activate({ ...p, ...pair })
      },
      warn,
    )
  }
  useEffect(() => {
    if (status === 'ready') {
      const p = claimStartup(items)
      if (p && !input && p.mechanism !== 'none') choose(p, true)
    }
  }, [status])
  useEffect(() => {
    if (active) reset(null)
  }, [active])
  function apply(e) {
    e.preventDefault()
    if (pending || login.pending) return
    const form = e.currentTarget
    const test = e.nativeEvent.submitter?.value === 'test'
    warn('')
    testResult('')
    const name = draft.name.trim(),
      brokers = draft.brokers.trim()
    if (
      !name ||
      !brokers.split(',').every((s) => /^[\w.-]+:[1-9]\d{0,4}$/.test(s.trim()) && +s.split(':')[1] <= 65535)
    )
      return warn('请填写名称和有效的 host:port 地址')
    const temporary = !e.nativeEvent.submitter || e.nativeEvent.submitter.value === 'once'
    if (plain && e.nativeEvent.submitter?.value !== 'save' && draft.plainTarget !== brokers)
      return warn('请确认明文传输风险，或改用 TLS')
    if (!temporary && !test && profiles.some((p) => p.id !== draft.id && p.name === name))
      return warn('请使用不同的连接名称')
    const now = test || temporary || e.nativeEvent.submitter?.value === 'connect'
    if (now && status !== 'ready') return warn('本机服务未连接')
    if (now && draft.mechanism !== 'none' && (!draft.user?.trim() || !draft.password))
      return warn('连接前请填写用户名和密码')
    const entry = {
      ...safe(draft),
      name,
      brokers,
      id: draft.id || 'user-' + crypto.randomUUID(),
      user: draft.user,
      password: draft.password,
      plainTarget: draft.plainTarget,
    }
    if (test) {
      if (plain) edit({ ...draft, plainTarget: undefined })
      return login.perform(
        async () => {
          const response = await api(
            'snapshot',
            { ...authData(entry), topic: '', group: '' },
            AbortSignal.timeout(25000),
          )
          return response.topics.length
        },
        (n) => testResult('连接成功 · 可见 ' + n + ' 个主题，未保存'),
        warn,
      )
    }
    if (temporary) return activate({ ...entry, temporary: true, id: 'session-' + crypto.randomUUID() })
    const previous = items.find((p) => p.id === entry.id)
    if (previous?.sealed && !linked && !window.confirm('目标或认证信息已变更，保存将替换原凭据。确认继续？'))
      return
    login.perform(
      () => (draft.mechanism === 'none' ? undefined : login.seal(entry, draft, linked, form)),
      (sealed) => {
        entry.sealed = sealed
        if (!save([...items.filter((x) => x.id !== entry.id), safe(entry)])) return
        trackStartup(previous, entry)
        form.querySelectorAll('[data-lock]').forEach((el) => (el.value = ''))
        if (now) activate(entry)
        else {
          if (active?.id === entry.id) disconnect()
          reset(active ? null : safe(entry))
          notify(sealed ? '连接与加密凭据已保存' : '已保存连接选项')
        }
      },
      warn,
    )
  }
  function field(key, title, type = 'text', placeholder = '') {
    return (
      <label>
        {title}
        <input
          type={type}
          autoComplete={type === 'password' ? 'new-password' : 'off'}
          maxLength={key === 'name' ? 48 : 2048}
          placeholder={placeholder}
          value={draft[key] || ''}
          onChange={(e) =>
            edit({
              ...draft,
              [key]: e.target.value,
              ...(key === 'brokers'
                ? { plainTarget: undefined, user: '', password: '', remember: undefined }
                : {}),
            })
          }
        />
      </label>
    )
  }
  const form = draft && (
    <form onSubmit={apply} onChange={clearNotice}>
      <fieldset disabled={pending || login.pending} className="kfields">
        <div className="kinputs">
          {field('name', '连接名称', 'text', '例如 开发集群')}
          {field('brokers', 'Bootstrap Servers', 'text', 'host1:9092,host2:9092')}
          <label>
            认证方式
            <select
              value={draft.mechanism}
              onChange={(e) =>
                edit({
                  ...draft,
                  mechanism: e.target.value,
                  user: '',
                  password: '',
                  plainTarget: undefined,
                  remember: undefined,
                })
              }
            >
              <option value="none">无 SASL</option>
              {['plain', 'scram-sha-256', 'scram-sha-512'].map((x) => (
                <option key={x} value={x}>
                  {x.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <label className="tls">
            <input
              type="checkbox"
              checked={draft.tls}
              onChange={(e) =>
                edit({
                  ...draft,
                  tls: e.target.checked,
                  plainTarget: undefined,
                  user: '',
                  password: '',
                  remember: undefined,
                })
              }
            />
            启用 TLS
          </label>
        </div>
        <div className="wireMode">
          {draft.mechanism === 'none'
            ? draft.tls
              ? 'SSL'
              : 'PLAINTEXT'
            : draft.tls
              ? 'SASL_SSL'
              : 'SASL_PLAINTEXT'}
          {draft.mechanism !== 'none' && ' · ' + draft.mechanism.toUpperCase()}
        </div>
        {mismatch && (
          <div role="alert" className="plainRisk tlsMismatch">
            <strong>监听协议不一致</strong> 此地址的本机预设为 SASL_PLAINTEXT · PLAIN。当前启用了
            TLS，可能导致握手超时。
            <div>
              <button
                type="button"
                className="link"
                onClick={() =>
                  reset({
                    ...draft,
                    tls: false,
                    plainTarget: undefined,
                    user: '',
                    password: '',
                    remember: undefined,
                  })
                }
              >
                关闭 TLS，改用 SASL_PLAINTEXT
              </button>
            </div>
          </div>
        )}
        {plain && (
          <div className="plainRisk">
            <strong>未加密传输</strong> 用户名与密码会以明文发送，仅限单个获准的内网 IPv4 地址。建议优先使用 TLS。
            <label className="tls">
              <input
                type="checkbox"
                disabled={!target}
                checked={!!target && draft.plainTarget === target}
                onChange={(e) => edit({ ...draft, plainTarget: e.target.checked ? target : undefined })}
              />
              仅本次允许向 {target || '指定地址'} 发送凭据
            </label>
          </div>
        )}
        {draft.mechanism !== 'none' && (
          <div className="kinputs">
            {field('user', '用户名')}
            {field('password', '密码', 'password')}
          </div>
        )}
        {draft.mechanism !== 'none' && (
          <Remember
            draft={draft}
            linked={linked}
            system={login.system}
            secure={draft.tls}
            change={(diff) => edit({ ...draft, ...diff })}
          />
        )}
        {linked?.sealed && (
          <Locker
            profile={linked}
            notify={notify}
            onFill={(pair) => edit({ ...draft, ...pair, plainTarget: undefined })}
            onForget={() => {
              if (!save(items.map((x) => (x.id === linked.id ? { ...x, sealed: undefined } : x)))) return false
              trackStartup(linked, null)
              reset({ ...safe(linked), sealed: undefined })
              return true
            }}
          />
        )}
        {tested && (
          <p className="tested" role="status">
            {tested}
          </p>
        )}
        {!active && (failure || error) && (
          <div className="kerror" role="alert">
            {error || failure}
          </div>
        )}
        <div className="line">
          {active && (
            <button type="button" className="link" onClick={() => reset(null)}>
              返回
            </button>
          )}
          <div className="space" />
          <button className="secondary" value="test" disabled={status !== 'ready'}>
            测试连接
          </button>
          <button className="secondary" value="once" disabled={status !== 'ready'}>
            仅本次连接
          </button>
          <button className="secondary" value="save">
            保存
          </button>
          <button className="primary" value="connect" disabled={status !== 'ready'}>
            保存并连接
          </button>
        </div>
      </fieldset>
    </form>
  )
  const menu = (
    <>
      <div className="profiles">
        <p>
          {profiles.length ? '单击填入，双击连接已记住密码的集群。' : '勾选「记住密码」再保存，下次即可快速连接。'}
        </p>
        {profiles.map((p) => (
          <div key={p.id} className="profile">
            <button
              className="pickProfile"
              title="单击填入，双击连接已记住密码的集群"
              onClick={(e) => choose(p, e.detail === 2)}
            >
              <Server />
              <span>
                {p.name}
                <small>{p.remote ? '本机环境配置' : nativeLabel(p) + p.brokers}</small>
              </span>
              {active?.id === p.id ? <em>当前</em> : <ChevronRight />}
            </button>
            {!p.remote && !p.id.startsWith('session-') && (
              <>
                <button
                  className="icon"
                  title="编辑"
                  onClick={() => {
                    choose(p, false, true)
                  }}
                >
                  <Pencil />
                </button>
                {remove === p.id ? (
                  <button
                    className="link"
                    onClick={() => {
                      if (save(items.filter((x) => x.id !== p.id))) {
                        trackStartup(p, null)
                        if (p.id === active?.id) disconnect()
                      }
                      if (draft?.id === p.id) reset(blank)
                      confirm(null)
                    }}
                  >
                    确认删除
                  </button>
                ) : (
                  <button className="icon" title="删除" onClick={() => confirm(p.id)}>
                    <Trash2 />
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <button
        className="primary newConn"
        onClick={() => {
          reset(blank)
        }}
      >
        <Plus />
        新建连接
      </button>
    </>
  )
  const bridgeNotice = (status === 'external' || status === 'offline') && (
    <div className="kerror" role="alert">
      本机 Kafka 服务未连接。请运行 <code>npm run studio</code> 后
      {status === 'external' ? (
        <a className="link" href={local + '/#kafka'}>
          打开本机服务
        </a>
      ) : (
        <button className="link" onClick={() => retry((x) => x + 1)}>
          重新检测
        </button>
      )}
    </div>
  )
  return (
    <>
      <div className="detailTitle">
        {children}
        <Guide kafka />
        {active?.password &&
          !active.remote &&
          (login.system ? (
            <QuickSave
              login={login}
              profile={keyProfile}
              credentials={active}
              onStore={storeKey}
              notify={notify}
            />
          ) : (
            <Locker profile={keyProfile} credentials={active} onStore={storeKey} notify={notify} />
          ))}
        {active && (
          <div className="connection">
            <select
              aria-label="切换集群"
              value={active.id}
              disabled={pending}
              onChange={(e) =>
                choose(
                  profiles.find((x) => x.id === e.target.value),
                  true,
                )
              }
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button className="secondary" disabled={pending} onClick={() => open()} title="管理连接">
              <Plug />
              <span>管理连接</span>
            </button>
            <dialog
              ref={dlg}
              className="popup connections"
              aria-label="管理连接"
              onClose={() => {
                login.cancel()
                testResult('')
                edit(null)
                warn('')
                confirm(null)
              }}
            >
              <section>
                <div className="line">
                  <h2>{draft ? (draft.id ? '编辑连接' : '新建连接') : '管理连接'}</h2>
                  <div className="space" />
                  <button className="icon" title="关闭" onClick={() => dlg.current.close()}>
                    <X />
                  </button>
                </div>

                {bridgeNotice}
                {error && (
                  <div role="alert" className="kerror">
                    {error}
                  </div>
                )}
                {form || menu}
              </section>
            </dialog>
          </div>
        )}
      </div>
      {!active && (
        <div className="ksetup">
          <div className="cluster">
            <span className="signal">
              <Plug />
              {pending ? '连接中' : '未连接'}
            </span>
            <strong>
              {status === 'ready' ? '本机服务就绪' : status === 'loading' ? '检测本机服务…' : '本机服务不可用'}
            </strong>
            <div className="space" />
            <span>
              <ShieldCheck />
              写入需确认
            </span>
            {pending && <button onClick={disconnect}>取消连接</button>}
          </div>
          {bridgeNotice}
          <div className="kstart">
            <div className="kprofiles signalShelf">
              <SignalArt kafka />
              <h3>
                <Server />
                我的集群
              </h3>
              <fieldset disabled={pending} className="kfields">
                {menu}
              </fieldset>
            </div>
            <section className="connections">
              <h2>{draft?.id ? '连接已保存的集群' : '连接 Kafka 集群'}</h2>
              {form}
              {pending && <p role="status">正在读取集群快照…</p>}
            </section>
          </div>
        </div>
      )}
    </>
  )
}
