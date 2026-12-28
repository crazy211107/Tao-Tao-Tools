import React, { useState, useRef, useEffect } from 'react'
import { KeyRound, BookOpen, LockKeyhole, X } from 'lucide-react'
import { lock, unlock, identity } from './locker'
import manual from '../design/DataGuide.md?raw'
import './locker.css'

// The inputs are unnamed. No passphrase enters authData or a request body.
export function Locker({ profile, credentials, onStore, onFill, onForget, notify }) {
  const saving = !!credentials
  const dialog = useRef(null),
    [mode, set] = useState(''),
    [busy, wait] = useState(false),
    [error, warn] = useState('')
  const current = identity(profile)
  useEffect(() => {
    dialog.current?.close()
    set('')
  }, [current, profile.sealed?.data])
  function open(action) {
    warn('')
    set(action)
    dialog.current.showModal()
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const el = dialog.current
    if (mode === 'forget') {
      if (onForget()) {
        el.close()
        notify('已移除本机凭据')
      }
      return
    }
    const pass = el.querySelector('input').value
    if (!crypto.subtle) return warn('此环境不支持本机加密，请使用桌面版或本机地址')
    if (saving && pass !== el.querySelectorAll('input')[1].value) return warn('两次口令不一致')
    if (saving && pass === credentials.password) return warn('请使用与连接密码不同的口令')
    if (saving && pass.trim().length < 10) return warn('请使用至少 10 位解锁口令')
    wait(true)
    warn('')
    try {
      const result = saving ? await lock(profile, credentials, pass) : await unlock(profile, pass)
      if (!el.open || !el.isConnected) return
      if (saving) {
        if (!onStore(result)) return warn('保存失败，请检查本机存储和连接名称')
      } else onFill(result)
      notify(saving ? '连接与加密凭据已保存在本机' : '已填入凭据，请核对地址后连接')
      el.close()
    } catch {
      warn(saving ? '无法加密，请检查凭据长度及本机环境' : '口令不正确或连接信息已改变')
    } finally {
      wait(false)
    }
  }
  if (!saving && !profile.sealed) return null
  return (
    <div className={'locker ' + (saving ? 'canSave' : 'toFill')}>
      {(saving || profile.sealed.version === 1) && (
        <button className="sealButton" type="button" onClick={() => open('key')}>
          <KeyRound />
          {saving ? '保存凭据' : '解锁并填入'}
        </button>
      )}
      {!saving && (
        <button type="button" className="forgetKey" onClick={() => open('forget')}>
          忘记凭据
        </button>
      )}
      <dialog
        className="keyDialog"
        aria-label="本机凭据"
        ref={dialog}
        onCancel={(e) => busy && e.preventDefault()}
        onClose={() => set('')}
      >
        {mode && (
          <div
            className="keyBody"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.nativeEvent.isComposing) submit(e)
            }}
          >
            <LockKeyhole />
            <h3>{mode === 'forget' ? '移除已保存的账号和密码？' : saving ? '加密保存连接' : '解锁本机凭据'}</h3>
            <strong>{profile.name}</strong>
            <code>{profile.address || profile.brokers}</code>
            <p>
              {mode === 'forget'
                ? '保留连接地址和选项，之后需要重新输入账号和密码。'
                : saving
                  ? '设置独立解锁口令，至少 10 位。下次使用它填入账号和密码。忘记口令只能重新保存。若已有同名连接，将替换原记录。'
                  : '口令只在本机使用。解锁不会连接服务器。'}
            </p>
            {mode !== 'forget' && (
              <>
                <input
                  aria-label="解锁口令"
                  type="password"
                  autoFocus
                  placeholder="解锁口令"
                  autoComplete="new-password"
                  maxLength={256}
                  disabled={busy}
                />
                {saving && (
                  <input
                    type="password"
                    aria-label="确认解锁口令"
                    placeholder="再次输入解锁口令"
                    autoComplete="new-password"
                    maxLength={256}
                    disabled={busy}
                  />
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <footer>
              <button type="button" disabled={busy} onClick={() => dialog.current.close()}>
                取消
              </button>
              <button type="button" className="primary" disabled={busy} onClick={submit}>
                {busy ? '处理中…' : mode === 'forget' ? '确认移除' : saving ? '加密保存' : '解锁'}
              </button>
            </footer>
          </div>
        )}
      </dialog>
    </div>
  )
}
export function Guide({ kafka = false, home = false, mongo = false }) {
  const dialog = useRef()
  const [chapter, pick] = useState(mongo ? 4 : kafka ? 2 : 1)
  const [filter, search] = useState('')
  const body = useRef()
  const parts = manual.split(/^## /m)
  const [title, ...lines] = parts[chapter].trim().split('\n')
  return (
    <>
      <button
        type="button"
        className={home ? 'readGuide homeGuide' : 'readGuide'}
        title="操作手册"
        aria-label="操作手册"
        onClick={() => {
          search('')
          if (body.current) body.current.scrollTop = 0
          pick(mongo ? 4 : kafka ? 2 : 1)
          dialog.current.showModal()
        }}
      >
        <BookOpen />
        <span>操作手册</span>
      </button>
      <dialog className="keyDialog dataGuide" ref={dialog} aria-label="操作手册">
        <div className="guideNav">
          <div>
            <BookOpen />
            <strong>操作手册</strong>
            <button type="button" className="icon" title="关闭手册" onClick={() => dialog.current.close()}>
              <X />
            </button>
          </div>
          <nav aria-label="手册章节">
            {[
              [1, 'TDengine 涛思'],
              [2, 'Kafka'],
              [4, 'MongoDB'],
              [0, '保存与安全'],
              [3, '离线与壁纸'],
            ].map(([i, v]) => (
              <button
                type="button"
                key={i}
                aria-pressed={i === chapter}
                onClick={() => {
                  search('')
                  pick(i)
                }}
              >
                {v}
              </button>
            ))}
          </nav>
          <div className="guideFind">
            <input
              type="search"
              value={filter}
              aria-label="搜索当前章节"
              placeholder="搜索当前章节…"
              onChange={(e) => {
                search(e.target.value)
                body.current.scrollTop = 0
              }}
            />
            {!!chapter && (
              <select
                aria-label="跳到操作步骤"
                value=""
                onChange={(e) => {
                  const i = +e.target.value
                  search('')
                  requestAnimationFrame(() =>
                    body.current?.querySelectorAll('h4')[i]?.scrollIntoView({ block: 'start' }),
                  )
                }}
              >
                <option value="" disabled>
                  跳到操作步骤
                </option>
                {lines
                  .filter((l) => l.startsWith('### '))
                  .map((l, i) => (
                    <option key={l} value={i}>
                      {l.slice(4)}
                    </option>
                  ))}
              </select>
            )}
          </div>
        </div>
        <div key={chapter} ref={body} className="keyBody" tabIndex="0">
          <h3>{chapter ? title : '保存连接与账号'}</h3>
          {lines
            .join('\n')
            .split(/^### /m)
            .filter((block) => block.trim() && block.toLowerCase().includes(filter.trim().toLowerCase()))
            .map((block, i) => {
              const [head, ...steps] = block.trim().split('\n')
              return (
                <React.Fragment key={i}>
                  {!!chapter && <h4>{head}</h4>}
                  {steps
                    .filter(Boolean)
                    .map((l, j) => (/^(?:SELECT |\{|\[\{)/.test(l) ? <pre key={j}>{l}</pre> : <p key={j}>{l}</p>))}
                </React.Fragment>
              )
            })}
          {!lines.join('\n').toLowerCase().includes(filter.trim().toLowerCase()) && (
            <p>当前章节没有匹配的步骤，请换一个关键词或切换章节。</p>
          )}
        </div>
        {home && [1, 2, 4].includes(chapter) && (
          <div className="guideGo">
            <a
              className="primary"
              href={chapter === 4 ? '#mongo' : chapter === 1 ? '#tdengine' : '#kafka'}
              onClick={() => dialog.current.close()}
            >
              打开{chapter === 4 ? ' MongoDB 管理' : chapter === 1 ? ' TDengine 涛思' : ' Kafka 浏览器'} →
            </a>
          </div>
        )}
      </dialog>
    </>
  )
}
