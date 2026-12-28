import React, { useState, useEffect, useRef } from 'react'
import {
  Wallpaper,
  EyeOff,
  ChevronRight,
  ChevronLeft,
  Pause,
  Play,
  X,
  RefreshCw,
  Check,
  Search,
  Heart,
  Maximize2,
  Fish,
  Layers,
  Film,
  Globe,
  Sun,
} from 'lucide-react'
import { desktop, local, localRequest } from './localBridge'
import { pond } from './wallpaper/koi/script.js'
import neon from '../design/home-v1/neon.png'
import coast from '../design/home-v1/coast.png'
import './wallpaper.css'
const builtin = [
  { id: 'koi', kind: 'builtin', title: '锦鲤池', source: '内置 · RzX' },
  { id: 'classic', kind: 'builtin', title: '玩具箱', source: '内置' },
  { id: 'flat', kind: 'builtin', title: '纯色', source: '内置' },
  { id: 'neon', kind: 'image', title: '霓虹夜城', source: '内置', preview: neon },
  { id: 'coast', kind: 'image', title: '夏日海岸', source: '内置', preview: coast },
]
const names = { image: '插画', scene: '场景', video: '视频', web: '网页', builtin: '内置' }
const pref = 'tao:wallpaper:1'
const defaultId = () => 'neon'
function initial() {
  const defaults = {
    id: defaultId(),
    defaultsVersion: 3,
    veil: 12,
    blur: 0,
    opacity: 86,
    favs: [],
    paused: matchMedia('(prefers-reduced-motion: reduce)').matches,
  }
  try {
    const x = JSON.parse(localStorage.getItem(pref))
    // Migrate the formerly independent home choice once. A selected Workshop project always wins.
    const valid =
      typeof x?.id === 'string' && Array.isArray(x.favs) && [x.veil, x.blur, x.opacity].every(Number.isFinite)
    if (valid && x.defaultsVersion === 3) return { ...defaults, ...x }
    let legacy
    try {
      legacy = JSON.parse(localStorage.getItem('tt.window.1'))
    } catch {}
    const homeId =
      ['neon', 'coast'].includes(legacy?.theme) ? legacy.theme : null
    if (!valid) return { ...defaults, id: homeId || defaults.id }
    let id = x.id
    if (!x.defaultsVersion && id === 'koi') id = defaults.id
    else if (builtin.some((b) => b.id === id)) id = homeId || id
    return { ...defaults, ...x, id, defaultsVersion: 3 }
  } catch {}
  return defaults
}
export function useWallpaper(open) {
  const [state, set] = useState(initial),
    [items, update] = useState([]),
    [status, show] = useState(''),
    [stage, report] = useState(''),
    [trusted, permit] = useState(''),
    [pure, view] = useState(false)
  const loading = useRef(false)
  const list = [...builtin, ...items],
    active = list.find((t) => t.id === state.id) || builtin.find((t) => t.id === 'neon')
  function edit(diff) {
    set((old) => ({ ...old, ...diff }))
  }
  function select(t) {
    permit('')
    edit({ id: t.id })
  }
  async function scan() {
    if (loading.current) return
    loading.current = true
    show('loading')
    try {
      if (location.origin !== local && location.origin !== 'http://127.0.0.1:5208') throw Error()
      const res = await localRequest('/api/wallpapers', {
        method: 'POST',
        body: '{}',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-TaoTao': 'wallpapers' },
      })
      const arr = await res.json()
      if (!res.ok || !Array.isArray(arr)) throw Error()
      update(arr)
      show(arr.length ? 'ok' : 'empty')
    } catch {
      show('offline')
    } finally {
      loading.current = false
    }
  }
  useEffect(() => {
    if (!status && (open || !builtin.some((t) => t.id === state.id))) scan()
  }, [open, state.id, status])
  useEffect(() => {
    try {
      localStorage.setItem(pref, JSON.stringify(state))
    } catch {}
  }, [state])
  useEffect(() => {
    if (!pure) return
    function exit(e) {
      if (e.key === 'Escape') view(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [pure])
  const backdrop = !['classic', 'flat'].includes(active.id)
  return {
    state,
    edit,
    select,
    active,
    list,
    projects: items,
    status,
    scan,
    stage,
    report,
    trusted,
    permit,
    pure,
    view,
    backdrop,
  }
}
export function Backdrop({ wall }) {
  const { active: t, state, report, trusted } = wall
  const canvas = useRef(),
    fish = useRef(),
    video = useRef(),
    frame = useRef()
  const [hidden, hide] = useState(document.hidden),
    [loaded, ready] = useState(false),
    [failed, fail] = useState(false)
  const paused = hidden || state.paused
  const live = t.kind === 'scene' || (t.kind === 'web' && trusted === t.id)
  useEffect(() => {
    function change() {
      hide(document.hidden)
    }
    document.addEventListener('visibilitychange', change)
    if (canvas.current) fish.current = pond(canvas.current)
    return () => {
      document.removeEventListener('visibilitychange', change)
      fish.current?.close()
    }
  }, [])
  useEffect(() => {
    if (!live || failed || loaded) return
    function message(e) {
      if (e.source === frame.current?.contentWindow && e.data === 'tao-ready') ready(true)
    }
    window.addEventListener('message', message)
    const timer = hidden ? undefined : setTimeout(() => fail(true), 26000)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('message', message)
    }
  }, [live, loaded, failed, hidden])
  useEffect(() => {
    fish.current?.play(!paused)
    if (video.current) {
      if (paused) video.current.pause()
      else
        video.current.play().catch((e) => {
          if (e.name !== 'AbortError') fail(true)
        })
    }
    if (loaded) frame.current?.contentWindow?.postMessage(paused ? 'freeze' : 'play', '*')
  }, [paused, loaded])
  useEffect(() => {
    report(
      t.kind === 'image'
        ? '静态'
        : failed
          ? '加载失败 · 已回退'
          : t.kind === 'web' && !live
            ? '预览图'
            : paused
              ? '已暂停'
              : loaded || t.id === 'koi'
                ? '播放中'
                : '载入中',
    )
  }, [loaded, failed, paused, live])
  return (
    <div data-wall-id={t.id} className={'wallArt ' + (t.id === 'koi' ? 'pond' : '')} aria-hidden="true">
      {t.id === 'koi' ? (
        <canvas ref={canvas} />
      ) : (
        <>
          {t.preview && (!loaded || failed) && <img src={t.preview} alt="" />}
          {!failed && t.kind === 'video' && (
            <video
              ref={video}
              src={t.url}
              poster={t.preview || undefined}
              loop
              muted
              playsInline
              preload="auto"
              onLoadedData={() => ready(true)}
              onError={() => {
                ready(false)
                fail(true)
              }}
            />
          )}
          {!failed && live && !(t.kind === 'web' && paused) && (
            <iframe
              ref={frame}
              tabIndex={-1}
              title="动态壁纸"
              sandbox="allow-scripts"
              allow="autoplay 'none'; microphone 'none'; camera 'none'"
              referrerPolicy="no-referrer"
              src={t.url}
              onLoad={() => {
                if (t.kind === 'web') ready(true)
              }}
              style={{ opacity: loaded ? 1 : 0 }}
            />
          )}
          {t.kind === 'web' && live && paused && t.preview && <img src={t.preview} alt="" />}
        </>
      )}
    </div>
  )
}
export function WallControls({ wall, open }) {
  const { state, edit, active, list, stage } = wall
  const pool = list.filter(
    (t) => ['image', 'scene', 'video'].includes(t.kind) || t.id === 'koi' || t.id === active.id,
  )
  function step(delta) {
    wall.select(pool[(pool.indexOf(active) + pool.length + delta) % pool.length])
  }
  return (
    <div className="wallNow">
      <button onClick={open} title="选择壁纸">
        <Wallpaper />
        <span>{active.title}</span>
        <small>{stage}</small>
      </button>
      {pool.length > 1 && (
        <button title="上一张壁纸" onClick={() => step(-1)}>
          <ChevronLeft />
        </button>
      )}
      {active.kind !== 'image' && (
        <button title={state.paused ? '播放壁纸' : '暂停壁纸'} onClick={() => edit({ paused: !state.paused })}>
          {state.paused ? <Play /> : <Pause />}
        </button>
      )}
      {pool.length > 1 && (
        <button title="下一张壁纸" onClick={() => step(1)}>
          <ChevronRight />
        </button>
      )}
      <button title="隐藏壁纸控制条" aria-label="隐藏壁纸控制条" onClick={() => edit({ hideBar: true })}>
        <EyeOff />
      </button>
      <button title="观赏壁纸" onClick={() => wall.view(true)}>
        <Maximize2 />
      </button>
    </div>
  )
}
export function Gallery({ wall, close }) {
  const { state, edit, active, list, status, scan, select, permit } = wall
  const [q, search] = useState(''),
    [kind, filter] = useState('')
  const shown = list.filter(
    (t) =>
      (!kind ||
        (kind === 'fav'
          ? state.favs.includes(t.id)
          : kind === 'builtin'
            ? builtin.includes(t)
            : t.kind === kind)) &&
      (t.title + t.source).toLowerCase().includes(q.trim().toLowerCase()),
  )
  return (
    <div className="wallGallery">
      <div className="wallHeading">
        <Wallpaper />
        <h2>壁纸主题</h2>
        <span>Wallpaper Engine</span>
        <button onClick={close} title="关闭壁纸主题">
          <X />
        </button>
      </div>
      <div className="wallFilters">
        <label>
          <Search />
          <input type="search" placeholder="搜索本机壁纸" value={q} onChange={(e) => search(e.target.value)} />
        </label>
        <button disabled={status === 'loading'} onClick={scan}>
          <RefreshCw />
          重新扫描
        </button>
      </div>
      <div className="wallTabs">
        {[
          ['', '全部'],
          ['scene', '场景'],
          ['video', '视频'],
          ['web', '网页'],
          ['builtin', '内置'],
          ['fav', '收藏'],
        ].map(([k, v]) => (
          <button aria-pressed={k === kind} key={k} onClick={() => filter(k)}>
            {v}
          </button>
        ))}
      </div>
      <div className="wallGrid">
        {shown.map((t) => (
          <div className="wallCard" key={t.id} data-current={t.id === active.id}>
            <button
              className="wallPick"
              onClick={() => select(t)}
              aria-pressed={t.id === active.id}
              title={t.title}
            >
              <span className={'wallThumb ' + (builtin.includes(t) ? t.id : t.kind)}>
                {t.preview ? (
                  <img loading="lazy" src={t.preview} alt="" onError={(e) => (e.target.hidden = true)} />
                ) : t.id === 'koi' ? (
                  <Fish />
                ) : t.kind === 'video' ? (
                  <Film />
                ) : t.kind === 'web' ? (
                  <Globe />
                ) : t.id === 'flat' ? (
                  <Sun />
                ) : (
                  <Layers />
                )}
                <small>{names[t.kind]}</small>
                {t.id === active.id && (
                  <i>
                    <Check />
                  </i>
                )}
              </span>
              <b>{t.title}</b>
            </button>
            <button
              className="wallFav"
              aria-label={'收藏壁纸 ' + t.title}
              aria-pressed={state.favs.includes(t.id)}
              onClick={() =>
                edit({
                  favs: state.favs.includes(t.id) ? state.favs.filter((id) => id !== t.id) : [...state.favs, t.id],
                })
              }
            >
              <Heart />
            </button>
          </div>
        ))}
        {!shown.length && <p>暂无匹配的壁纸</p>}
      </div>
      <div className="wallSettings">
        <div className="wallStatus">
          <b>{active.title}</b>
          <span>{wall.backdrop ? wall.stage : '静态'}</span>
          <button
            onClick={() => {
              edit({
                veil: 12,
                blur: 0,
                opacity: 86,
                paused: matchMedia('(prefers-reduced-motion: reduce)').matches,
              })
              select(builtin.find((t) => t.id === defaultId()))
            }}
          >
            恢复默认
          </button>
        </div>
        {active.kind === 'web' && wall.trusted !== active.id && (
          <div className="wallConsent">
            默认预览。仅对信任的本地网页启用脚本，本次选择有效。
            <button
              onClick={() => {
                permit(active.id)
                edit({ paused: false })
              }}
            >
              隔离播放
            </button>
          </div>
        )}
        {wall.backdrop && (
          <div className="wallSliders">
            {[
              ['veil', '遮罩', 0, 75, '%'],
              ['blur', '模糊', 0, 24, 'px'],
              ['opacity', '面板', 48, 100, '%'],
            ].map(([k, v, min, max, u]) => (
              <label key={k}>
                {v}
                <span>
                  {state[k]}
                  {u}
                </span>
                <input
                  aria-label={v}
                  type="range"
                  min={min}
                  max={max}
                  value={state[k]}
                  onChange={(e) => edit({ [k]: +e.target.value })}
                />
              </label>
            ))}
          </div>
        )}
        <label className="barOption">
          <input type="checkbox" checked={!state.hideBar} onChange={(e) => edit({ hideBar: !e.target.checked })} />
          在经典视图显示壁纸控制条
        </label>
        <div className="wallFoot">
          <small>
            {status === 'loading'
              ? '正在扫描 Steam 库…'
              : status === 'offline'
                ? '内置主题可用。查看本机库请打开桌面版或启动 npm run studio。'
                : status === 'empty'
                  ? '未发现订阅。可设置 TAOTAO_STEAM_ROOT 指向 Steam 安装目录后重启。'
                  : '本机 ' + (list.length - builtin.length) + ' 张 · 仅更改应用背景'}
          </small>
          <button className="primary" onClick={close}>
            完成
          </button>
        </div>
      </div>
    </div>
  )
}
