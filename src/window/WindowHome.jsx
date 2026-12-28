import React, { useEffect, useRef, useState, useMemo } from 'react'
import {
  Bookmark,
  ArrowUpRight,
  Maximize,
  Minimize,
  Images,
  LayoutGrid,
  X,
  Search,
  ArrowLeft,
  Library,
  Check,
} from 'lucide-react'
import Papa from 'papaparse'
import { directory, search, groups } from '../catalog'
import { Instrument } from '../ToolShelf'
import { desktop, localRequest } from '../localBridge'
import KnowledgeRadio, { DisplaySettings } from './KnowledgeRadio'
import DayOrb from './DayOrb'
import HomeWalls from './HomeWalls'
import { Backdrop } from '../Wallpaper'
import base from './knowledge.json'
import apache from './Apache-LICENSE.txt?raw'
import { validate, MAX_BYTES } from './cards'
import './window.css'

const read = () => {
  try {
    return JSON.parse(localStorage.getItem('tt.window.1')) || {}
  } catch {
    return {}
  }
}
const lunar = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' })
function dateLabel(now) {
  const parts = lunar.formatToParts(now)
  const n = Number(parts.find((p) => p.type === 'day')?.value)
  const day =
    n % 10 === 0
      ? ['', '初十', '二十', '三十'][n / 10]
      : ['初', '十', '廿'][Math.floor(n / 10)] + '一二三四五六七八九'[(n % 10) - 1]
  return n
    ? '农历' +
        parts
          .find((p) => p.type === 'month')
          ?.value.replace('十一月', '冬月')
          .replace('十二月', '腊月') +
        day
    : ''
}
const pad = (n) => String(n).padStart(2, '0')
const tabs = ['知识库', '我的收藏', '批量导入', '展示设置']
const license = {
  JavaGuide: ['Snailclimb / JavaGuide 贡献者 · 节选并整理 · Apache 2.0', apache],
  CS: ['SSHeRun / CS-Xmind-Note · 节选并整理 · Apache 2.0', apache],
  D2L: [
    '《动手学深度学习》张阿斯顿、李沐、扎卡里·利普顿、亚历山大·斯莫拉及贡献者 · 节选并整理 · Apache 2.0',
    apache,
  ],
  HappyLLM: ['Datawhale / Happy-LLM 贡献者 · 节选并整理，仅限非商业用途', null, 'by-nc-sa/4.0'],
  docker: ['杨保华等《Docker — 从入门到实践》贡献者 · 节选并整理，仅限非商业用途', null, 'by-nc-sa/4.0'],
  arch: ['《计算机体系结构基础》及在线版贡献者 · 节选并整理，仅限非商业用途', null, 'by-nc/4.0'],
  cpp: ['cppreference 中文贡献者 · 节选并调整排版，标准库条目按所属章节索引', null, 'by-sa/3.0'],
  tldr: ['tldr-pages 贡献者 · 摘录并调整排版。双花括号为待替换参数，执行前请查看原文。'],
  TaoTao: ['TaoTao Tools · 根据原文整理'],
}
async function request(rows) {
  const res = desktop
    ? await localRequest('/api/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TaoTao': 'knowledge' },
        body: JSON.stringify(rows || {}),
      })
    : await fetch('/api/knowledge', {
        method: rows ? 'POST' : 'GET',
        headers: { 'X-TaoTao-Home': '1', ...(rows ? { 'Content-Type': 'application/json' } : {}) },
        body: rows ? JSON.stringify(rows) : undefined,
        cache: 'no-store',
      })
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('本机服务未启用')
  const data = await res.json()
  if (!res.ok || !Array.isArray(data.cards)) throw Error(data.error || '无法读取本机知识库')
  return data
}
function Icon({ label, children, ...props }) {
  return (
    <button title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}
function Sheet({ children, close, title }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    el.querySelector('input[type=search]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="winDialog"
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="winPaper">{children}</div>
    </dialog>
  )
}
function Launcher({ enter, close }) {
  const [q, set] = useState(''),
    [group, pick] = useState('')
  const tools = search(group ? directory.filter((t) => t.group === group) : directory, q)
  return (
    <Sheet title="工具箱" close={close}>
      <div className="winFind">
        <Search />
        <input
          type="search"
          placeholder={'搜索 ' + directory.length + ' 个工具'}
          aria-label="搜索工具"
          value={q}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && tools.length) enter(tools[0].id)
          }}
        />
        <button className="winClassic" onClick={() => enter('all')}>
          经典视图
        </button>
        <button onClick={close}>Esc</button>
      </div>
      <div className="winTags">
        {[['', '全部'], ...groups].map(([id, name]) => (
          <button aria-pressed={group === id} key={id} onClick={() => pick(id)}>
            {name}
          </button>
        ))}
      </div>
      <div className="winTools" key={q + group}>
        {tools.map((t) => (
          <button key={t.id} onClick={() => enter(t.id)} title={t.desc}>
            <Instrument t={t} />
            {t.name}
          </button>
        ))}
        {!tools.length && <p>没有匹配的工具，试试其他关键词或分类。</p>}
      </div>
    </Sheet>
  )
}
function Import({ cards, online, update }) {
  const [batch, set] = useState(),
    [msg, say] = useState(''),
    [busy, wait] = useState(false)
  async function load(e) {
    const f = e.target.files[0]
    if (!f) return
    e.target.value = ''
    wait(true)
    set()
    say('')
    try {
      if (f.size > MAX_BYTES) throw Error('文件不能超过 1 MB')
      const s = (await f.text()).replace(/^\uFEFF/, '')
      let rows
      if (/\.csv$/i.test(f.name)) {
        const result = Papa.parse(s, { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() })
        if (result.errors.length) throw Error('CSV 解析失败，请检查表头、分隔符与列数')
        rows = result.data
      } else rows = JSON.parse(s)
      set(validate(rows, cards))
    } catch (e) {
      say(e instanceof SyntaxError ? '请输入合法 JSON 数组或 CSV 文件' : e.message)
    } finally {
      wait(false)
    }
  }
  async function save() {
    wait(true)
    try {
      const result = await request(batch.cards)
      update(result.cards)
      set()
      say('已导入 ' + result.added + ' 条，可在知识库检索。')
    } catch (e) {
      say(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="winImport">
      <h3>从本机导入知识</h3>
      <p>支持 UTF-8 CSV 或 JSON 数组。每批最多 500 条，文件小于 1 MB。按正文去重，已有内容不变。</p>
      <p>标题、正文必填，分类和来源可留空。来源仅支持 HTTPS 链接。导入内容保存在本机服务目录。</p>
      <a
        download="知识模板.csv"
        href={
          'data:text/csv;charset=utf-8,' +
          encodeURIComponent(
            '\uFEFF标题,正文,分类,来源\r\n什么是事务？,事务将多个操作组合为一个整体，要么全部生效，要么都不生效。,数据库,https://www.postgresql.org/docs/current/tutorial-transactions.html',
          )
        }
      >
        下载 CSV 模板
      </a>
      {online ? (
        <label>
          选择文件
          <input type="file" accept=".csv,.json" disabled={busy} onChange={load} />
        </label>
      ) : (
        <p>
          {desktop
            ? '暂时无法读取本机知识库，请检查用户目录权限或重启应用。'
            : '请用 npm run design:home 启动本机导入服务。'}
        </p>
      )}
      {batch && (
        <>
          <p>
            可新增 {batch.cards.length} 条，跳过 {batch.duplicates} 条重复内容。
          </p>
          {batch.cards.slice(0, 3).map((c) => (
            <p key={c.text}>
              {c.title} · {c.text}
            </p>
          ))}
          <button disabled={busy || !batch.cards.length} onClick={save}>
            确认导入
          </button>
        </>
      )}
      <p role="status">{busy ? '处理中…' : msg}</p>
    </section>
  )
}
function LibraryPanel({
  prefs,
  configure,
  cards,
  online,
  update,
  topic,
  filter,
  chosen,
  pin,
  change,
  initial,
  close,
}) {
  const [tab, select] = useState(0),
    [q, set] = useState(''),
    [item, show] = useState(initial),
    [limit, more] = useState(30)
  const topics = useMemo(
    () => [
      ...new Set([
        'Java',
        'C++',
        'Linux',
        'Docker',
        '计算机硬件',
        '系统软件',
        '操作系统',
        '大模型',
        '深度学习',
        ...cards.map((c) => c.topic),
      ]),
    ],
    [cards],
  )
  const list = useMemo(
    () =>
      cards.filter(
        (c) =>
          (tab !== 1 || chosen.has(c.text)) &&
          (!topic || topic === c.topic) &&
          (c.title + ' ' + c.text + ' ' + c.topic).toLowerCase().includes(q.trim().toLowerCase()),
      ),
    [cards, chosen, q, topic, tab],
  )
  const rights = license[item?.origin]
  const [copied, copy] = useState('')
  async function copySource(link) {
    try {
      await navigator.clipboard.writeText(link)
      copy(link)
    } catch {
      copy('fail')
    }
  }
  return (
    <Sheet title="知识电台" close={close}>
      <div className="winTabs">
        {item ? (
          <button onClick={() => show(null)}>
            <ArrowLeft />
            知识库
          </button>
        ) : (
          tabs.map((t, i) => (
            <button
              key={i}
              aria-pressed={i === tab}
              onClick={() => {
                select(i)
                more(30)
              }}
            >
              {t}
            </button>
          ))
        )}
        <Icon label="关闭" onClick={close}>
          <X />
        </Icon>
      </div>
      {item ? (
        <section className="winDetail">
          <small>
            {item.topic} · {item.kind || '本机导入'}
          </small>
          <h2>{item.title}</h2>
          <p>{item.text}</p>
          <div className="winAct">
            <button
              onClick={() => {
                change(item)
                close()
              }}
            >
              <Check />
              展示在首页
            </button>
            <button aria-pressed={chosen.has(item.text)} onClick={() => pin(item)}>
              <Bookmark />
              {chosen.has(item.text) ? '已收藏' : '收藏'}
            </button>
            {item.url && desktop && (
              <button onClick={() => copySource(item.url)}>
                {copied === item.url ? '已复制链接' : '复制来源链接'}
              </button>
            )}
            {item.url && !desktop && (
              <a target="_blank" rel="noopener noreferrer" href={item.url}>
                查看来源
                <ArrowUpRight />
              </a>
            )}
          </div>
          {desktop && item.url && <p className="radioUrl">{item.url}</p>}
          <small>
            {rights?.[0] || '来自本机导入'} {desktop && rights?.[2] && ' CC ' + rights[2].toUpperCase()}
            {!desktop && rights?.[2] && (
              <a href={'https://creativecommons.org/licenses/' + rights[2] + '/'} target="_blank" rel="noreferrer">
                CC {rights[2].toUpperCase().replace('/', ' ')}
              </a>
            )}
            {desktop && item.origin === 'tldr' && ' CC BY 4.0'}
            {!desktop && item.origin === 'tldr' && (
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
                CC BY 4.0
              </a>
            )}
          </small>
          {rights?.[1] && (
            <details>
              <summary>许可声明</summary>
              <pre>{rights[1]}</pre>
            </details>
          )}
        </section>
      ) : tab === 3 ? (
        <DisplaySettings prefs={prefs} configure={configure} />
      ) : tab === 2 ? (
        <Import cards={cards} online={online} update={update} />
      ) : (
        <>
          <div className="winQuery">
            <input
              type="search"
              aria-label="搜索知识"
              placeholder="搜索标题或正文"
              value={q}
              onChange={(e) => {
                set(e.target.value)
                more(30)
              }}
            />
            <select
              aria-label="首页知识分类"
              value={topic}
              onChange={(e) => {
                filter(e.target.value)
                more(30)
              }}
            >
              <option value="">全部方向</option>
              {topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="winCount">共 {list.length.toLocaleString('en-US')} 条 · 分类同步到首页</div>
          <div className="winList" key={q + tab + topic}>
            {list.slice(0, limit).map((c) => (
              <div key={c.text}>
                <button onClick={() => show(c)}>
                  <small>{c.topic}</small>
                  <b>{c.title}</b>
                  <span>{c.text}</span>
                </button>
                <Icon
                  label={chosen.has(c.text) ? '取消收藏' : '收藏'}
                  aria-pressed={chosen.has(c.text)}
                  onClick={() => pin(c)}
                >
                  <Bookmark />
                </Icon>
              </div>
            ))}
            {!list.length && (
              <p>
                {tab === 1 && !chosen.size
                  ? '点击书签，把想复习的知识放在这里。'
                  : '没有匹配的知识，试试其他关键词或分类。'}
              </p>
            )}
            {list.length > limit && <button onClick={() => more(limit + 30)}>加载更多</button>}
          </div>
        </>
      )}
    </Sheet>
  )
}
export default function WindowHome({ enter, library }) {
  const [now, tick] = useState(() => new Date()),
    [prefs, save] = useState(read),
    [modal, open] = useState(''),
    [extra, update] = useState(null)
  const [full, fs] = useState(!!document.fullscreenElement),
    [still, reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const wall = useRef(null)
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
  const set = (fields) => save((prev) => ({ ...prev, ...fields }))
  useEffect(() => {
    const timer = setInterval(
      () =>
        tick((prev) => {
          const n = new Date()
          return Math.floor(n.getTime() / 60000) === Math.floor(prev.getTime() / 60000) ? prev : n
        }),
      1000,
    )
    const screen = () => fs(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', screen)
    const mq = matchMedia('(prefers-reduced-motion: reduce)'),
      motion = () => reduce(mq.matches)
    mq.addEventListener('change', motion)
    let live = true
    if (desktop || (/^https?:$/.test(location.protocol) && ['localhost', '127.0.0.1'].includes(location.hostname)))
      request()
        .then((r) => {
          if (live) update(r.cards)
        })
        .catch(() => {})
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('fullscreenchange', screen)
      mq.removeEventListener('change', motion)
    }
  }, [])
  useEffect(() => {
    if (!prefs.start) set({ start: day })
    else
      try {
        localStorage.setItem('tt.window.1', JSON.stringify(prefs))
      } catch {}
  }, [prefs, day])
  useEffect(() => {
    const key = (e) => {
      if (
        !modal &&
        !e.isComposing &&
        (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || e.key === '/')
      ) {
        e.preventDefault()
        open('tools')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [modal])
  const cards = useMemo(() => (extra?.length ? base.concat(extra) : base), [extra])
  const topic = useMemo(
    () => (cards.some((c) => c.topic === prefs.topic) ? prefs.topic : ''),
    [cards, prefs.topic],
  )
  const pool = useMemo(() => {
    const subset = topic ? cards.filter((c) => c.topic === topic) : cards
    return subset.length ? subset : cards
  }, [topic, cards])
  const chosen = useMemo(() => new Set(prefs.pins), [prefs.pins])
  function pin(c) {
    const next = new Set(chosen)
    if (next.has(c.text)) next.delete(c.text)
    else next.add(c.text)
    set({ pins: [...next] })
  }
  const current = useMemo(
    () =>
      (prefs.day === day && pool.find((c) => c.text === prefs.pick)) ||
      pool[Math.abs(day - (prefs.start || day)) % pool.length],
    [day, pool, prefs.day, prefs.start, prefs.pick],
  )
  const change = (c) => set({ day, pick: c.text })
  const close = () => open('')
  const hour = now.getHours()
  const theme = library.active.id
  const neon = !['coast', 'rooftop'].includes(theme)
  const rooftop = theme === 'rooftop'
  return (
    <main
      className={'winHome' + (rooftop ? ' winRoof' : neon ? ' winNeon' : '')}
      onPointerMove={(e) => {
        if (!still && !modal && e.pointerType === 'mouse')
          wall.current.style.transform =
            'translate3d(' +
            (0.5 - e.clientX / innerWidth) * 13 +
            'px,' +
            (0.5 - e.clientY / innerHeight) * 10 +
            'px,0)'
      }}
    >
      <div
        className="winScene"
        ref={wall}
        data-theme={theme}
        style={{ '--frost': library.state.blur + 'px', '--veil': library.state.veil / 100 }}
      >
        {library.backdrop && <Backdrop key={theme + (library.active.url || '')} wall={library} />}
      </div>
      <header className="winTop">
        <div>
          <img src="./box.webp" alt="" />
          TaoTao Tools
        </div>
        <nav>
          <Icon label="知识库" onClick={() => open('library')}>
            <Library />
          </Icon>
          <Icon label="壁纸库" onClick={() => open('walls')}>
            <Images />
          </Icon>
          {document.fullscreenEnabled && (
            <Icon
              label={full ? '退出全屏' : '全屏'}
              onClick={() => {
                ;(full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})
              }}
            >
              {full ? <Minimize /> : <Maximize />}
            </Icon>
          )}
        </nav>
      </header>
      <div className="winClock">
        <div>
          <time>
            {pad(hour)}
            <span>:</span>
            {pad(now.getMinutes())}
          </time>
          <DayOrb neon={neon} night={hour >= 19 || hour < 6} />
        </div>
        <div className="winDate">
          {now.getMonth() + 1}月{now.getDate()}日　{'星期' + '日一二三四五六'[now.getDay()]}
          <i />
          {dateLabel(now)}
        </div>
      </div>
      <footer className="winBottom">
        <KnowledgeRadio key={topic} {...{ current, pool, open, change, prefs }} blocked={!!modal} />
        <button className="winLaunch" onClick={() => open('tools')}>
          <LayoutGrid />
          打开工具箱 <kbd>Ctrl K</kbd>
        </button>
      </footer>
      {modal === 'walls' ? (
        <Sheet title="壁纸库" close={close}>
          <HomeWalls library={library} close={close} />
        </Sheet>
      ) : modal === 'tools' ? (
        <Launcher enter={enter} close={close} />
      ) : (
        modal && (
          <LibraryPanel
            prefs={prefs}
            configure={set}
            {...{ cards, online: !!extra, update, topic, chosen, pin, change, close }}
            initial={modal === 'detail' ? current : null}
            filter={(topic) => set({ topic, pick: null })}
          />
        )
      )}
    </main>
  )
}
