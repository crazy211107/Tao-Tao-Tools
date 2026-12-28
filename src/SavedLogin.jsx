import React, { useEffect, useState, useRef } from 'react'
import { desktop, linuxDesktop, localRequest } from './localBridge'
import { identity, lock, secureTarget, systemLock, systemUnlock } from './locker'
import { ShieldCheck } from 'lucide-react'

async function vault(payload) {
  if (!desktop) throw Error('当前环境没有系统密钥库')
  const r = await localRequest('/api/locker', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-TaoTao': 'locker' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) throw Error('系统密钥库不可用，请检查当前系统账户和密钥环')
  return r.json()
}
const marker = 'tao:desktop-startup'
function selected() {
  if (!desktop) return ''
  try {
    return localStorage.getItem(marker) || ''
  } catch {
    return ''
  }
}
export function starts(p) {
  return !!(p?.sealed?.version === 2 && p.sealed.auto && secureTarget(p) && selected() === identity(p))
}
// Called only after the underlying profile write succeeds. One startup destination per installation.
export function trackStartup(previous, next) {
  if (!desktop) return
  try {
    if (
      next?.sealed?.version === 2 &&
      next.sealed.auto &&
      secureTarget(next) &&
      next.sealed.data !== previous?.sealed?.data
    )
      localStorage.setItem(marker, identity(next))
    else if (previous && selected() === identity(previous) && !next?.sealed?.auto) localStorage.removeItem(marker)
  } catch {
    throw Error('连接已保存，但未能更新启动选项')
  }
}
let boot = ''
export function startupTool() {
  if (!desktop || !['', '#all'].includes(location.hash)) return
  try {
    const id = selected()
    if (!id) return
    const kafka = JSON.parse(id)[0] === 'kafka'
    const list = JSON.parse(localStorage.getItem(kafka ? 'tao:kafka:connections' : 'tao:td:connections') || '[]')
    if (!list.some(starts)) return
    boot = id
    window.history.replaceState(null, '', kafka ? '#kafka' : '#tdengine')
  } catch {}
}
export function claimStartup(items) {
  if (!boot) return
  const match = items.find((p) => starts(p) && identity(p) === boot)
  boot = ''
  return match
}
function choices(draft, linked) {
  return (
    draft?.remember || {
      account: linked?.sealed?.version === 2,
      secret: linked?.sealed?.version === 2 && linked.sealed.full,
      auto: starts(linked),
    }
  )
}
export function useSavedLogin() {
  const [system, ready] = useState(desktop ? null : false)
  const [pending, set] = useState(false)
  const counter = useRef(0)
  useEffect(() => {
    let alive = true
    if (desktop)
      vault({ operation: 'available' })
        .then((r) => {
          if (alive) ready(r.available === true)
        })
        .catch(() => {
          if (alive) ready(false)
        })
    return () => {
      alive = false
      counter.current++
    }
  }, [])
  function cancel() {
    counter.current++
    set(false)
  }
  // Invalidate outstanding decryptions when a different profile is chosen or the editor changes.
  async function perform(task, done, warn) {
    const ticket = ++counter.current
    set(true)
    try {
      const result = await task()
      if (ticket === counter.current) done(result)
    } catch (e) {
      if (ticket === counter.current) warn(e.message || '保存失败，请检查凭据')
    } finally {
      if (ticket === counter.current) set(false)
    }
  }
  function fill(profile, done, warn) {
    if (profile?.sealed?.version !== 2) {
      cancel()
      done({})
      return
    }
    perform(
      () => systemUnlock(profile, vault),
      done,
      () => warn('系统无法解锁此记录，请核对系统账户或重新输入凭据。'),
    )
  }
  async function seal(profile, draft, linked, form) {
    const prefs = choices(draft, linked)
    if (!draft.remember && (linked?.sealed?.version === 1 || (!draft.user && !draft.password)))
      return linked?.sealed
    if (!prefs.account) return
    const pair = { user: draft.user?.trim(), password: prefs.secret ? draft.password || '' : '' }
    if (!pair.user || (prefs.secret && !pair.password)) throw Error('请填写要记住的用户名和密码')
    if (system === null) throw Error('正在检查系统密钥库，请稍后再试')
    if (system) return systemLock(profile, pair, prefs.auto && prefs.secret && secureTarget(profile), vault)
    const [pass, again] = Array.from(form.querySelectorAll('[data-lock]'), (el) => el.value)
    if (!pass || pass.trim().length < 10 || pass === draft.password)
      throw Error('请设置至少 10 位且与连接密码不同的解锁口令')
    if (pass !== again) throw Error('两次解锁口令不一致')
    return lock(profile, pair, pass)
  }
  return { system, pending, perform, fill, seal, cancel }
}
export function Remember({ draft, linked, change, system, secure, manual = false }) {
  const prefs = choices(draft, linked)
  const update = (diff) => change({ remember: { ...prefs, ...diff } })
  const checks = [
    [
      'account',
      '记住用户名',
      false,
      (v) => update(v ? { account: true } : { account: false, secret: false, auto: false }),
    ],
    [
      'secret',
      '记住密码',
      false,
      (v) => update(v ? { secret: true, account: true } : { secret: false, auto: false }),
    ],
    ['auto', '启动时自动连接', !system || !secure, (v) => update({ account: true, secret: true, auto: v })],
  ]
  return (
    <div className="rememberBox">
      <div className="rememberRow">
        {checks
          .filter(([key]) => !manual || key !== 'auto')
          .map(([k, label, disabled, fn]) => (
            <label key={k}>
              <input
                type="checkbox"
                data-remember={k}
                checked={!!prefs[k] && !disabled}
                disabled={disabled}
                onChange={(e) => fn(e.target.checked)}
              />
              {label}
            </label>
          ))}
      </div>
      <div className="rememberTip">
        <ShieldCheck />
        <span>
          {system === null
            ? '正在检查系统密钥库…'
            : system
              ? (linuxDesktop ? '系统密钥环' : 'Windows 当前账户加密') +
                ' · ' +
                (manual
                  ? '选择连接可填入凭据，手动连接。'
                  : secure
                    ? '启动时只连接最后指定的一条记录。'
                    : '未启用传输加密，不能自动连接。')
              : desktop
                ? '系统密钥环不可用，改用本机口令。'
                : '浏览器用本机口令加密，重连时需解锁。'}
          {linked?.sealed?.version === 1 ? ' 已有口令凭据。勾选后保存可替换。' : ''}
        </span>
      </div>
      {system === false && prefs.account && (
        <div className="passPair" key={linked ? identity(linked) : 'new'}>
          {['解锁口令（至少 10 位）', '再次输入解锁口令'].map((t, i) => (
            <input
              key={i}
              type="password"
              data-lock={i}
              autoComplete="new-password"
              maxLength={256}
              aria-label={t}
              placeholder={t}
            />
          ))}
        </div>
      )}
    </div>
  )
}
export function nativeLabel(p) {
  return p.sealed?.version === 2
    ? starts(p)
      ? '启动自动连接 · '
      : p.sealed.full
        ? '已记住密码 · '
        : '已记住用户名 · '
    : p.sealed
      ? '已加密 · '
      : ''
}
export function QuickSave({ profile, credentials, login, onStore, notify }) {
  return (
    <div className="locker canSave">
      <button
        type="button"
        disabled={login.pending}
        className="sealButton"
        onClick={() => {
          login.perform(
            () => systemLock(profile, credentials, starts(profile), vault),
            (sealed) => {
              if (onStore(sealed)) notify('已用当前系统账户加密保存')
              else notify('保存失败，请检查连接名称或本机存储')
            },
            notify,
          )
        }}
      >
        <ShieldCheck />
        保存凭据
      </button>
    </div>
  )
}
