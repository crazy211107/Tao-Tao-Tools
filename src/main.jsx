import { sessions, useToolSessions, configureRetention } from './useToolSessions'
import { durations } from './toolSessions'
import { startupTool } from './SavedLogin'
import { Guide } from './Locker.jsx'
import Cover from './Cover'
import { Workflow, Images, Boxes, Palette, Wallpaper, XCircle } from 'lucide-react'
import * as Popover from '@radix-ui/react-popover'
import { useOffline } from './Offline'
import React, { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Grid2X2,
  LayoutGrid,
  List,
  History,
  Star,
  Search,
  Settings,
  Keyboard,
  Sun,
  Moon,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  ShieldCheck,
  Check,
  ArrowLeft,
  SearchX,
  Clock,
  SquareMenu,
} from 'lucide-react'
import { groups, offlineTool, directory as catalog, findTool, search } from './catalog'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/caveat/latin-600.css'
import '@fontsource-variable/noto-sans-sc'
import './style.css'
import './cover.css'
import './sky/studio.css'
import './desk.css'
import { Instrument, ToolShelf, Customize, sanitize, defaults, tilt } from './ToolShelf'
import './toys/atelier.css'
import './localTools.css'
import './dbLinks.css'
import { useWallpaper, Backdrop, WallControls, Gallery } from './Wallpaper'
const WindowHome = lazy(() => import('./window/WindowHome.jsx'))
const Training = lazy(() => import('./training/Training.jsx'))
const Canvas = lazy(() => import('./flow/Canvas'))
const Library = lazy(() => import('./flow/Library'))
const TDengine = lazy(() => import('./TDengine.jsx'))
const Kafka = lazy(() => import('./Kafka.jsx'))
const Mongo = lazy(() => import('./Mongo.jsx'))
const Workbench = lazy(() => import('./Workbench'))
const sections = [
  ['all', '工具箱', Boxes],
  ['canvas', '无限画布', Workflow],
  ['library', '作品库', Images],
  ['tools', '全部工具', LayoutGrid],
  ['star', '我的收藏', Star],
  ['recent', '最近使用', History],
  ['create', '创作空间', Palette],
]
const isDirectory = (id) => !['canvas', 'create', 'library'].includes(id)

const getPage = () => location.hash.slice(1).split('?')[0] || 'all'
function saved(key, initial) {
  const [value, change] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('tao:' + key)) ?? initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('tao:' + key, JSON.stringify(value))
    } catch {}
  }, [value, key])
  return [value, change]
}

function IconButton({ title, children, cls = '', ...rest }) {
  return (
    <button type="button" className={'icon ' + cls} title={title} aria-label={title} {...rest}>
      {children}
    </button>
  )
}
function Commands({ enter, stars, history, localOnly }) {
  const [q, set] = useState(''),
    [index, select] = useState(0),
    list = useRef()
  const available = q
    ? search(catalog, q)
    : [...new Set([...stars, ...history, ...catalog.map((t) => t.id)])].map(findTool).filter(Boolean)
  const rows = localOnly ? available.filter(offlineTool) : available
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index])
  return (
    <>
      <div className="command">
        <Search />
        <input
          autoFocus
          placeholder="搜索名称、功能、分类…"
          aria-label="命令搜索"
          value={q}
          onChange={(e) => {
            set(e.target.value)
            select(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !rows.length) return
            if (e.key === 'Enter') enter(rows[index].id)
            if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
              e.preventDefault()
              select((index + (e.key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length)
            }
          }}
        />
        <kbd>Esc</kbd>
      </div>
      {localOnly && /mongo/i.test(q) && (
        <button className="dbJump" onClick={() => enter('mongo')}>
          离线筛选中 · 打开 MongoDB 管理
        </button>
      )}
      <div ref={list} className="choices">
        {rows.map((t, i) => (
          <button key={t.id} className={index === i ? 'active' : ''} onClick={() => enter(t.id)}>
            <Instrument t={t} />
            {t.name}
            <div className="space" />
            <small>{groups.find((g) => g[0] === t.group)[1]}</small>
          </button>
        ))}
        {!rows.length && <p className="empty">没有匹配的工具</p>}
      </div>
      <div className="cmdhelp">↑ ↓ 选择　 Enter 打开　 Esc 关闭</div>
    </>
  )
}
function Modal({ close, children }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    el.showModal()
    el.querySelector('input[type=text],.command input')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="popup"
      aria-label="工具菜单"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>{children}</section>
    </dialog>
  )
}
function App() {
  const offline = useOffline()
  const [localOnly, setLocalOnly] = saved('offline-filter', false)
  const [shortcuts, setShortcuts] = saved('shortcuts', defaults)
  const chosen = sanitize(shortcuts)
  const [page, route] = useState(getPage),
    [q, query] = useState(''),
    [mobile, drawer] = useState(false)
  const [stars, favorite] = saved('stars', []),
    [history, remember] = saved('history', []),
    [record, tracking] = saved('record', true)
  const [view, layout] = saved('view', 'grid'),
    [sort, order] = saved('sort', 'default'),
    [dark, theme] = saved('dark', false)
  const [modal, dialog] = useState(''),
    [message, toast] = useState(''),
    timer = useRef(),
    box = useRef(),
    [hash, changeHash] = useState(location.hash),
    scroll = useRef(0)
  const retention = useToolSessions(page)
  const wall = useWallpaper(modal === 'walls')
  const canvas = page === 'canvas',
    library = page === 'library'
  const tool = findTool(page),
    all = [...sections, ...groups],
    current = all.find((g) => g[0] === page) || sections[0]
  function notify(text) {
    toast(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => toast(''), 2100)
  }
  function go(id) {
    drawer(false)
    query('')
    scroll.current = 0
    if (getPage() === id) {
      window.scrollTo(0, 0)
      route(id)
    } else location.hash = id
  }
  function enter(id) {
    scroll.current = window.scrollY
    location.hash = id
  }
  function back() {
    if (window.history.state?.fromTool) window.history.back()
    else go('all')
  }
  useEffect(() => {
    function change(e) {
      const id = getPage()
      if (findTool(id) && !findTool(e.oldURL.split('#')[1]?.split('?')[0]))
        window.history.replaceState({ fromTool: true }, '')
      route(id)
      changeHash(location.hash)
      dialog('')
      drawer(false)
      if (!findTool(id) && !findTool(e.oldURL.split('#')[1]?.split('?')[0])) query('')
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    if (sessions.get(page)) notify('已恢复会话 · 显示上次结果，刷新可查看最新数据')
    document.title = (page === 'window' ? '窗景' : tool?.name || current[1]) + ' · TaoTao Tools'
    if (tool && record) remember((h) => [page, ...h.filter((i) => i !== page)].slice(0, catalog.length))
    window.scrollTo(0, tool ? 0 : scroll.current)
  }, [page])
  useEffect(() => {
    const keys = (e) => {
      if (page === 'window' || page === 'training') return
      if (document.querySelector('dialog[open], .flightMenu[data-state=open]') || canvas) return
      if (e.key === 'Escape' && e.target.closest('.codeHost')) return
      if (e.key === 'Escape') {
        if (modal) dialog('')
        else if (mobile) drawer(false)
        else if (tool) back()
        else {
          query('')
          box.current?.blur()
        }
      }
      if (modal) return
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        box.current &&
        !e.target.closest('input,textarea,select,[contenteditable]')
      ) {
        e.preventDefault()
        box.current.focus()
        box.current.select()
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        drawer(false)
        dialog('commands')
      }
      if (e.key === '?' && !['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target.tagName)) dialog('keys')
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const star = (t) => {
    const active = stars.includes(t.id)
    return (
      <IconButton
        title={active ? '取消收藏' : '加入收藏'}
        cls={'star' + (active ? ' marked' : '')}
        aria-pressed={active}
        onClick={() => {
          favorite(active ? stars.filter((id) => id !== t.id) : [t.id, ...stars])
          notify(active ? '已取消收藏' : '已加入我的收藏')
        }}
      >
        <Star />
      </IconButton>
    )
  }
  function nav([id, title, Icon]) {
    const active = id === (tool ? tool.group : current[0])
    return (
      <button key={id} className={'nav ' + (active && !q ? 'on' : '')} onClick={() => go(id)} title={title}>
        <Icon />
        <span>{title}</span>
        {groups.some((g) => g[0] === id) && (
          <small>{catalog.filter((t) => t.group === id && (!localOnly || offlineTool(t))).length}</small>
        )}
      </button>
    )
  }
  const group = current[0]
  const source =
    group === 'all' || group === 'tools'
      ? catalog
      : group === 'star'
        ? stars.map(findTool).filter(Boolean)
        : group === 'recent'
          ? history.map(findTool).filter(Boolean)
          : catalog.filter((t) => t.group === group)
  const results = (q.trim() ? search(catalog, q) : source.slice()).filter((t) => !localOnly || offlineTool(t))
  if (sort === 'name') results.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  if (sort === 'star') results.sort((a, b) => Number(stars.includes(b.id)) - Number(stars.includes(a.id)))
  if (page === 'training')
    return (
      <Suspense fallback={<div className="skeleton">正在打开云化开发手册…</div>}>
        <Training back={back} />
      </Suspense>
    )
  if (page === 'window')
    return (
      <Suspense fallback={<div className="skeleton">正在打开窗景…</div>}>
        <WindowHome enter={enter} library={wall} />
      </Suspense>
    )
  if (canvas)
    return (
      <div className={'app canvasApp ' + (dark ? 'dark' : '')}>
        <Suspense fallback={<div className="skeleton">正在打开画布…</div>}>
          <Canvas key={hash} dark={dark} theme={() => theme(!dark)} notify={notify} />
        </Suspense>
        {message && (
          <div role="status" className="toast">
            {message}
          </div>
        )}
      </div>
    )
  return (
    <div
      data-art={wall.backdrop ? 'yes' : 'no'}
      data-wall={wall.active.id}
      data-pure={wall.pure ? 'yes' : undefined}
      style={{
        '--veil': wall.state.veil / 100,
        '--frost': wall.state.blur + 'px',
        '--panelAlpha': wall.state.opacity + '%',
      }}
      className={
        'app ' +
        (dark ? 'dark ' : '') +
        (page === 'create' ? 'skyHome ' : 'toolDesk ') +
        (!tool && isDirectory(page) ? 'directory ' : '') +
        (tool ? 'inside ' : '') +
        (library && !q ? 'hasShelf' : '')
      }
    >
      {wall.backdrop && <Backdrop key={wall.active.id + (wall.active.url || '')} wall={wall} />}
      {wall.pure && (
        <button className="exitView" onClick={() => wall.view(false)}>
          <XCircle />
          退出观赏 · Esc
        </button>
      )}
      <div className="body" data-field={tool?.group} data-page={page}>
        <header className="masthead">
          <a
            href="#window"
            className="wordmark"
            onClick={() => go('window')}
            title="返回霓虹首页"
            aria-label="TaoTao Tools 首页"
          >
            <img src="./mark.svg" alt="" />
            <strong>
              TaoTao <span>Tools</span>
            </strong>
          </a>
          <div className="atlasNav" role="navigation" aria-label="主导航">
            {[0, 4, 5].map((n) => {
              const [id, text, I] = sections[n]
              const active =
                id === page || (id === 'all' && isDirectory(page) && !['star', 'recent'].includes(page))
              return (
                <button
                  className={'jump jump-' + id}
                  key={id}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => go(id)}
                >
                  <I />
                  {text}
                </button>
              )
            })}
            <button className="jump jump-wall" onClick={() => dialog('walls')}>
              <Wallpaper />
              壁纸主题
            </button>
            <Popover.Root open={mobile} onOpenChange={drawer}>
              <Popover.Trigger asChild>
                <button
                  className="toolTrigger"
                  aria-label="工具箱菜单"
                  aria-current={tool || !['all', 'library', 'canvas'].includes(group) ? 'page' : undefined}
                >
                  <span>更多</span>
                  <ChevronDown className="chev" />
                  <Menu className="openMenu" />
                </button>
              </Popover.Trigger>
              <Popover.Content
                align="center"
                sideOffset={14}
                collisionPadding={12}
                className="flightMenu"
                aria-label="工具导航"
              >
                <div className="mobileNav">{[sections[0], sections[4], sections[5]].map(nav)}</div>
                <button
                  className="nav"
                  onClick={() => {
                    drawer(false)
                    dialog('walls')
                  }}
                >
                  <Wallpaper />
                  壁纸主题
                </button>
                <div className="groupRows">{groups.map(nav)}</div>
                <div className="menuBase">
                  <button
                    onClick={() => {
                      dialog('local')
                      drawer(false)
                    }}
                  >
                    <span className="localLight" />
                    本地运行
                  </button>
                  <div className="space" />
                  <IconButton
                    title="快捷键"
                    onClick={() => {
                      dialog('keys')
                      drawer(false)
                    }}
                  >
                    <Keyboard />
                  </IconButton>
                  <IconButton
                    title="设置"
                    onClick={() => {
                      dialog('settings')
                      drawer(false)
                    }}
                  >
                    <Settings />
                  </IconButton>
                </div>
              </Popover.Content>
            </Popover.Root>
          </div>
          <div className="headActions">
            <IconButton cls="headerSearch" title="搜索工具" onClick={() => dialog('commands')}>
              <Search />
            </IconButton>
            <IconButton title={dark ? '切换浅色模式' : '切换深色模式'} onClick={() => theme(!dark)}>
              {dark ? <Sun /> : <Moon />}
            </IconButton>
            {!tool && isDirectory(page) && <Guide home />}
            <IconButton cls="settingsBtn" title="偏好设置" onClick={() => dialog('settings')}>
              <Settings />
            </IconButton>
          </div>
        </header>
        <main>
          {page === 'create' ? (
            <Cover />
          ) : library ? (
            <Suspense fallback={<div className="skeleton" />}>
              <Library notify={notify} />
            </Suspense>
          ) : tool ? (
            <>
              <Suspense fallback={<div className="skeleton" role="status" aria-label="正在加载工作台" />}>
                {tool.id === 'mongo' ? (
                  <Mongo
                    key={retention.generation.mongo}
                    notify={notify}
                    back={back}
                    icon={<Instrument t={tool} />}
                    star={star(tool)}
                  />
                ) : tool.id === 'tdengine' ? (
                  <TDengine
                    key={retention.generation.tdengine}
                    notify={notify}
                    dark={dark}
                    back={back}
                    icon={<Instrument t={tool} />}
                    star={star(tool)}
                  />
                ) : tool.id === 'kafka' ? (
                  <Kafka
                    key={retention.generation.kafka}
                    notify={notify}
                    back={back}
                    icon={<Instrument t={tool} />}
                    star={star(tool)}
                  />
                ) : (
                  <Workbench
                    dark={dark}
                    key={hash}
                    tool={tool}
                    notify={notify}
                    back={back}
                    icon={<Instrument t={tool} />}
                    star={star(tool)}
                  />
                )}
              </Suspense>
            </>
          ) : (
            <>
              <div className={'finder' + (!['star', 'recent'].includes(group) ? ' showScene' : '')}>
                {wall.active.id === 'classic' && <div className="toyScene" aria-hidden="true" />}
                {wall.backdrop && !wall.state.hideBar && <WallControls wall={wall} open={() => dialog('walls')} />}
                <div className="deskTitle">
                  <h1>{['star', 'recent'].includes(group) ? current[1] : '工具箱'}</h1>
                  <span className="handTitle" aria-hidden="true">
                    Toolbox
                    <svg viewBox="0 0 160 25">
                      <path d="M3 22Q69 -1 157 7Q80 7 8 25Z" />
                    </svg>
                  </span>
                  <span className="toolNumber">{String(results.length).padStart(2, '0')}</span>
                </div>
                <div className="searchWell">
                  <Search />
                  <input
                    type="search"
                    ref={box}
                    value={q}
                    onChange={(e) => query(e.target.value)}
                    placeholder="搜索工具、关键词或功能…"
                    aria-label="搜索工具"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing && results[0]) enter(results[0].id)
                    }}
                  />
                  <button onClick={() => dialog('commands')} aria-label="打开命令面板">
                    <kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'}</kbd>
                    <kbd>K</kbd>
                  </button>
                </div>
              </div>
              {!q.trim() && !['star', 'recent'].includes(group) && (
                <ToolShelf
                  ids={localOnly ? chosen.filter((id) => offlineTool(findTool(id))) : chosen}
                  configure={() => dialog('shortcuts')}
                  open={() => {
                    scroll.current = window.scrollY
                  }}
                />
              )}
              <div className="indexRow">
                {!q.trim() && !['star', 'recent'].includes(group) ? (
                  <div className="categoryLine" aria-label="工具分类">
                    {[sections[3], ...groups].map(([id, text, I]) => (
                      <button
                        key={id}
                        aria-pressed={group === id || (group === 'all' && id === 'tools')}
                        onClick={() => go(id)}
                      >
                        <I />
                        {id === 'tools' ? '全部' : text}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="contextLabel" role="status">
                    {q.trim() ? '匹配 ' + results.length + ' 个工具' : current[1]}
                  </div>
                )}
                <div className="space" />
                <button
                  className="onlyLocal"
                  aria-pressed={localOnly}
                  title="仅显示无需外部服务的工具"
                  onClick={() => setLocalOnly(!localOnly)}
                >
                  <ShieldCheck />
                  离线可用
                </button>
                <label className="sort">
                  <select value={sort} onChange={(e) => order(e.target.value)} aria-label="工具排序">
                    <option value="default">默认排序</option>
                    <option value="name">名称排序</option>
                    <option value="star">收藏优先</option>
                  </select>
                  <ChevronDown />
                </label>
                <div className="toggle">
                  {[
                    ['grid', '网格视图', LayoutGrid],
                    ['list', '列表视图', List],
                  ].map(([id, name, I]) => (
                    <IconButton key={id} title={name} aria-pressed={view === id} onClick={() => layout(id)}>
                      <I />
                    </IconButton>
                  ))}
                </div>
              </div>
              <div className={'catalog ' + view}>
                {results.map((t) => (
                  <article key={t.id} data-field={t.group} onPointerMove={tilt}>
                    <a
                      href={'#' + t.id}
                      onClick={() => {
                        scroll.current = window.scrollY
                      }}
                    >
                      <Instrument t={t} />
                      <div>
                        <h3>{t.name}</h3>
                        <p>{t.desc}</p>
                        {!offlineTool(t) && <small className="serviceNote">连接需服务</small>}
                      </div>
                    </a>
                    <button className="tag" onClick={() => go(t.group)}>
                      {groups.find((g) => g[0] === t.group)[1]}
                    </button>
                    {star(t)}
                  </article>
                ))}
              </div>
              {!results.length && (
                <div className="empty">
                  <SearchX />
                  <h3>
                    {localOnly
                      ? '当前筛选下没有匹配的离线工具'
                      : q
                        ? '没有找到相关工具'
                        : group === 'star'
                          ? '还没有收藏，点击工具上的星标即可收藏'
                          : record
                            ? '还没有使用记录'
                            : '最近使用记录已关闭'}
                  </h3>
                  <button
                    className="primary"
                    onClick={() => {
                      setLocalOnly(false)
                      go('all')
                    }}
                  >
                    查看全部工具
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>
      {!tool && (
        <div className="dock">
          {[0, 4, 5]
            .map((n) => sections[n])
            .map(([k, name, I], i) => (
              <button
                key={k}
                aria-pressed={
                  group === k || (k === 'all' && !['star', 'recent', 'create', 'library'].includes(group))
                }
                onClick={() => go(k)}
              >
                <I />
                {['工具箱', '收藏', '最近'][i]}
              </button>
            ))}
          <button onClick={() => dialog('walls')}>
            <Wallpaper />
            壁纸
          </button>
          <button onClick={() => dialog('commands')}>
            <Search />
            搜索
          </button>
        </div>
      )}
      {modal && (
        <Modal close={() => dialog('')}>
          {modal === 'walls' ? (
            <Gallery wall={wall} close={() => dialog('')} />
          ) : modal === 'shortcuts' ? (
            <Customize
              ids={chosen}
              close={() => dialog('')}
              save={(ids) => {
                setShortcuts(ids)
                dialog('')
                notify('常用工具已更新')
              }}
            />
          ) : modal === 'commands' ? (
            <Commands
              localOnly={localOnly}
              history={history}
              stars={stars}
              enter={(id) => {
                dialog('')
                if (id !== page) enter(id)
              }}
            />
          ) : (
            <>
              <div className="line">
                <h2>{{ keys: '快捷键', settings: '设置', local: '本地运行' }[modal]}</h2>
                <div className="space" />
                <IconButton autoFocus title="关闭" onClick={() => dialog('')}>
                  <X />
                </IconButton>
              </div>
              {modal === 'keys' &&
                [
                  ['搜索全部工具', 'Ctrl / ⌘ + K'],
                  ['聚焦目录搜索', '/'],
                  ['打开首个搜索结果', 'Enter'],
                  ['关闭弹窗、清空搜索或返回', 'Esc'],
                  ['显示快捷键', '?'],
                ].map(([v, k]) => (
                  <div className="pref" key={v}>
                    {v}
                    <kbd>{k}</kbd>
                  </div>
                ))}
              {modal === 'settings' && (
                <>
                  <div className="pref">
                    <button className="link" onClick={() => dialog('local')}>
                      本地运行说明
                    </button>
                    <button className="link" onClick={() => dialog('keys')}>
                      快捷键
                    </button>
                  </div>
                  <div className="pref">
                    {offline.state}
                    {offline.button}
                  </div>
                  {[
                    ['深色模式', dark, theme],
                    ['记录最近使用的工具', record, tracking],
                  ].map(([label, value, fn]) => (
                    <label className="pref" key={label}>
                      {label}
                      <input type="checkbox" checked={value} onChange={() => fn(!value)} />
                    </label>
                  ))}
                  <div className="pref">
                    <label htmlFor="sessionHours">连接会话保留</label>
                    <select
                      className="sessionDuration"
                      id="sessionHours"
                      value={retention.hours}
                      onChange={(e) => configureRetention(Number(e.target.value), page)}
                    >
                      {durations.map((h) => (
                        <option key={h} value={h}>
                          {h ? '闲置 ' + h + ' 小时' : '切换工具时断开'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="explain">
                    Kafka、涛思和 MongoDB
                    各自计时。会话仅保留在当前窗口内存中，刷新或退出即清除。保存的连接不受影响。
                  </p>
                  <div className="pref">
                    已登录 · {retention.active.length} 项
                    <button
                      className="link"
                      disabled={!retention.active.length}
                      onClick={() => {
                        sessions.clear()
                        notify('已断开全部会话')
                      }}
                    >
                      全部断开
                    </button>
                  </div>
                  <div className="pref">
                    最近使用 · {history.length} 项
                    <button
                      className="link"
                      disabled={!history.length}
                      onClick={() => {
                        remember([])
                        notify('记录已清空')
                      }}
                    >
                      清空记录
                    </button>
                  </div>
                </>
              )}
              {modal === 'local' && (
                <>
                  <div className="pref" data-offline>
                    {offline.state}
                    {offline.button}
                  </div>
                  <p className="explain">
                    本地计算在浏览器内完成。文件不会自动上传。收藏、最近使用的工具名称、公开参数和界面偏好仅保存在本机。你可以在设置中关闭使用记录。Kafka
                    、MongoDB 和 TDengine
                    仅在发起连接或启用桌面自动连接时读取目标服务。灵感工坊仅在点击模型生成时将提示内容交给 Codex。
                  </p>
                </>
              )}
            </>
          )}
        </Modal>
      )}
      {message && (
        <div className="toast" role="status">
          <Check />
          {message}
        </div>
      )}
    </div>
  )
}
startupTool()
createRoot(document.getElementById('root')).render(<App />)
