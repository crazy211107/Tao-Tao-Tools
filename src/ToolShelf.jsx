import React, { useState } from 'react'
import { ArrowLeft, ArrowRight, X, SlidersHorizontal, Zap, Check, Search } from 'lucide-react'
import { directory, findTool, search } from './catalog'

// Fixed locations in two 4×4 atlases. Sorting or filtering the directory never changes a tool's identity.
const sprites =
  'json timestamp base64 url regex diff sql kafka tdengine qr color uuid hash compress js css xml jwt unicode html radix count lines case markdown csv date zone password hmac img64 resize'.split(
    ' ',
  )
export function Instrument({ t }) {
  const i = sprites.indexOf(t.id)
  if (i < 0) {
    const Icon = t.icon
    return (
      <span
        className="toyIcon localIcon"
        aria-hidden="true"
        style={{
          backgroundImage: `linear-gradient(150deg,hsl(${t.hue} 94% 75%),hsl(${t.hue} 78% 44%) 74%,hsl(${t.hue} 68% 36%))`,
        }}
      >
        <Icon />
      </span>
    )
  }
  return (
    <span
      className={'toyIcon ' + (i >= 16 ? 'atlasB' : 'atlasA')}
      aria-hidden="true"
      style={{ backgroundPosition: ((i % 4) * 100) / 3 + '% ' + (Math.floor((i % 16) / 4) * 100) / 3 + '%' }}
    />
  )
}
export const defaults = ['json', 'timestamp', 'base64', 'sql', 'color', 'kafka']
export function sanitize(ids) {
  const valid = Array.isArray(ids) ? [...new Set(ids.filter((id) => findTool(id)))].slice(0, 6) : []
  return valid.length ? valid : defaults
}
export function ToolShelf({ ids, open, configure }) {
  return (
    <nav className="shortcutTray" aria-label="常用工具">
      <span className="trayLabel">
        <Zap />
        常用
      </span>
      <div className="shortcutLinks">
        {ids.map(findTool).map((t) => (
          <a href={'#' + t.id} onClick={open} key={t.id} title={t.name}>
            <Instrument t={t} />
            <span>{t.name}</span>
          </a>
        ))}
      </div>
      <button onClick={configure} title="自定义常用工具" aria-label="自定义常用工具">
        <SlidersHorizontal />
        <span>设置</span>
      </button>
    </nav>
  )
}
export function Customize({ ids, close, save }) {
  const [list, set] = useState(ids),
    [q, query] = useState('')
  const tools = q.trim() ? search(directory, q) : directory
  const remove = (id) => set(list.filter((x) => x !== id))
  function move(i, n) {
    const next = [...list]
    next.splice(i + n, 0, ...next.splice(i, 1))
    set(next)
  }
  return (
    <div className="customTray">
      <div className="line">
        <h2>常用工具</h2>
        <span>{list.length} / 6</span>
        <div className="space" />
        <button title="关闭" onClick={close}>
          <X />
        </button>
      </div>
      <p>选择 1 至 6 个工具，用箭头调整排列顺序。</p>
      <div className="chosenTools">
        {list.map((id, i) => (
          <div key={id}>
            <Instrument t={findTool(id)} />
            <b>{findTool(id).name}</b>
            <button title="前移" disabled={!i} onClick={() => move(i, -1)}>
              <ArrowLeft />
            </button>
            <button title="后移" disabled={i === list.length - 1} onClick={() => move(i, 1)}>
              <ArrowRight />
            </button>
            <button title="从常用移除" onClick={() => remove(id)}>
              <X />
            </button>
          </div>
        ))}
      </div>
      <label>
        <Search />
        <input
          type="search"
          placeholder="搜索要添加的工具"
          aria-label="搜索常用工具"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
      </label>
      <div className="toolPicker">
        {tools.map((t) => {
          const selected = list.includes(t.id)
          return (
            <button
              key={t.id}
              aria-pressed={selected}
              disabled={!selected && list.length >= 6}
              onClick={() => (selected ? remove(t.id) : set([...list, t.id]))}
            >
              <Instrument t={t} />
              {t.name}
              {selected && <Check />}
            </button>
          )
        })}
        {!tools.length && <p>没有匹配的工具</p>}
      </div>
      <footer>
        <button onClick={() => set(defaults)}>恢复默认</button>
        <div className="space" />
        <button onClick={close}>取消</button>
        <button className="primary" disabled={!list.length} onClick={() => save(list)}>
          保存常用
        </button>
      </footer>
    </div>
  )
}
// Pointer events keep the grid idle until a fine pointer actually moves over a card.
export function tilt(e) {
  if (e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const el = e.currentTarget
  const b = el.getBoundingClientRect()
  el.style.setProperty('--lean', ((e.clientX - b.left) / b.width - 0.5) * 26 + 'deg')
  el.style.setProperty('--lift', (0.5 - (e.clientY - b.top) / b.height) * 26 + 'deg')
}
