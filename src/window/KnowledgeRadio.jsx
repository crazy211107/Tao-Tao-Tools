import React, { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

const times = [10, 15, 30, 60, 120, 300]
const label = (n) => (n >= 60 ? n / 60 + ' 分钟' : n + ' 秒')

// Sample without repeats in the recent window, including small filtered decks.
function nextCard(pool, current, recent) {
  const skip = new Set([current.text, ...recent.slice(0, Math.min(24, pool.length - 2))])
  const options = pool.filter((c) => !skip.has(c.text))
  return options[Math.floor(Math.random() * options.length)]
}
function Highlight({ text }) {
  return text
    .split(
      /(\b(?:[A-Z]{2,}[\d]*|Java|Docker|Linux|Python|Redis|HashMap|vector|Transformer|Thread|String|equals|hashCode)\b)/g,
    )
    .map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part))
}
export default function KnowledgeRadio({ current, pool, open, change, prefs, blocked }) {
  const [hover, over] = useState(false),
    [focus, reading] = useState(false),
    [hidden, hide] = useState(document.hidden)
  const [past, remember] = useState([])
  const seconds = times.includes(prefs.seconds) ? prefs.seconds : 30
  const frozen = !!(prefs.paused || hover || focus || hidden || blocked || pool.length < 2)
  const remaining = useRef(seconds * 1000)
  const handle = useRef()
  const previous = past.find((c) => c !== current && pool.includes(c))
  const next = () => {
    if (pool.length < 2) return
    const card = nextCard(
      pool,
      current,
      past.map((c) => c.text),
    )
    remember([current, ...past].slice(0, 30))
    change(card)
  }
  handle.current = next
  useEffect(() => {
    const visibility = () => hide(document.hidden)
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [])
  // Keep the time left when the reader hovers, opens the library or leaves the tab.
  useEffect(() => {
    remaining.current = seconds * 1000
  }, [seconds, current])
  useEffect(() => {
    if (frozen) return
    const start = performance.now()
    const timer = setTimeout(() => handle.current(), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current = Math.max(0, remaining.current - (performance.now() - start))
    }
  }, [frozen, seconds, current])
  return (
    <article className="radioCard" aria-label="知识电台" data-paused={frozen}>
      <div className="radioHead">
        <button onClick={() => open('library')} title="打开知识库">
          <span className="radioWave" aria-hidden="true">
            {[8, 15, 22, 12, 17, 8].map((n, i) => (
              <b key={i} style={{ height: n, animationDelay: -i * 0.29 + 's' }} />
            ))}
          </span>
          知识电台
        </button>
        <span className="radioSlash">/</span>
        <button className="radioTopic" onClick={() => open('library')} title="选择知识方向">
          {current.topic}
          <ChevronDown />
        </button>
        {pool.length > 1 && (
          <div className="radioTransport">
            <button
              aria-label="上一条"
              title="上一条"
              disabled={!previous}
              onClick={() => {
                remember(past.slice(past.indexOf(previous) + 1))
                change(previous)
              }}
            >
              <ChevronLeft />
            </button>
            <button aria-label="下一条" title="随机换一条" onClick={next}>
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      <button
        className="radioRead"
        onClick={() => open('detail')}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') over(true)
        }}
        onPointerLeave={() => over(false)}
        onFocus={(e) => reading(e.currentTarget.matches(':focus-visible'))}
        onBlur={() => reading(false)}
      >
        <span className="radioSheet" key={current.text}>
          <strong>
            {current.title}
            <ArrowUpRight />
          </strong>
          {current.kind === '命令示例' ? (
            <code>{current.text}</code>
          ) : (
            <span>
              <Highlight text={current.text.replace(/^C\+\+ [^：]+：/, '')} />
            </span>
          )}
        </span>
      </button>
    </article>
  )
}

export function DisplaySettings({ prefs, configure }) {
  const seconds = times.includes(prefs.seconds) ? prefs.seconds : 30
  return (
    <section className="radioSettings">
      <h3>首页知识</h3>
      <label className="radioAuto">
        <span>自动随机切换</span>
        <input
          type="checkbox"
          role="switch"
          checked={!prefs.paused}
          onChange={(e) => configure({ paused: !e.target.checked })}
        />
      </label>
      <fieldset disabled={prefs.paused}>
        <legend>切换间隔</legend>
        <div>
          {times.map((n) => (
            <button key={n} aria-pressed={n === seconds} onClick={() => configure({ seconds: n })}>
              {label(n)}
            </button>
          ))}
        </div>
      </fieldset>
      <p>
        {prefs.paused
          ? '已关闭自动切换，仍可通过首页的左右箭头浏览。'
          : '鼠标停在正文、查看详情或页面隐藏时，自动暂停计时。'}
      </p>
      <small>更改会自动保存到本机。</small>
    </section>
  )
}
