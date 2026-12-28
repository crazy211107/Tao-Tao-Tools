import React, { useEffect, useState } from 'react'
import { RefreshCw, Search, X, Check, Heart, Layers, Film, Globe, Image as Picture } from 'lucide-react'
import './homeWalls.css'

const labels = { scene: '场景', video: '视频', web: '网页', image: '插画', builtin: '内置' }
const icons = { scene: Layers, video: Film, web: Globe }
const order = ['neon', 'rooftop', 'coast', 'koi', 'classic', 'flat']
const tabs = [
  ['all', '全部'],
  ['local', 'Wallpaper Engine'],
  ['video', '视频'],
  ['scene', '场景'],
  ['web', '网页'],
  ['fav', '收藏'],
]
export default function HomeWalls({ library, close }) {
  const { active, list, projects, state, select, edit, permit, status, scan } = library
  const [q, search] = useState(''),
    [type, filter] = useState('all'),
    [web, confirmWeb] = useState(null)
  // The classic page and home reference the same IDs. Never persist media URLs or iframe consent.
  useEffect(() => {
    if (!status || status === 'offline') scan()
  }, [])
  const localIds = new Set(projects.map((p) => p.id))
  const rows = [...order.map((id) => list.find((p) => p.id === id)).filter(Boolean), ...projects].filter((p) => {
    if (type === 'local' && !localIds.has(p.id)) return false
    if (type === 'fav' && !state.favs.includes(p.id)) return false
    if (!['all', 'local', 'fav'].includes(type) && (!localIds.has(p.id) || p.kind !== type)) return false
    return (p.title + ' ' + p.source + ' ' + labels[p.kind]).toLowerCase().includes(q.trim().toLowerCase())
  })
  function apply(t, trust = false) {
    select(t)
    if (trust) {
      permit(t.id)
      edit({ paused: false })
    }
    close()
  }
  const missing = state.id !== active.id && status !== 'loading'
  const note =
    status === 'loading'
      ? '正在读取本机 Steam 壁纸库…'
      : status === 'offline'
        ? '本机库暂不可用，请使用桌面应用打开。'
        : status === 'empty'
          ? '没有找到可用项目。请先在 Wallpaper Engine 下载壁纸，再点击刷新。'
          : missing
            ? '上次的壁纸已不可用，暂时显示霓虹夜城。'
            : '本机 ' + projects.length + ' 张 · 首页与经典视图同步'
  return (
    <section className="homeWalls">
      <header>
        <div>
          <h2>壁纸库</h2>
          <p role="status">{note}</p>
        </div>
        <button
          aria-label="刷新本机壁纸"
          title="重新扫描 Steam 壁纸库"
          disabled={status === 'loading'}
          onClick={() => {
            confirmWeb(null)
            scan()
          }}
        >
          <RefreshCw />
        </button>
        <button aria-label="关闭壁纸库" onClick={close}>
          <X />
        </button>
      </header>
      <div className="weFilter">
        <div>
          {tabs.map(([key, name]) => (
            <button key={key} onClick={() => filter(key)} aria-pressed={key === type}>
              {name}
            </button>
          ))}
        </div>
        <label>
          <Search />
          <input
            type="search"
            aria-label="搜索壁纸"
            value={q}
            placeholder="搜索壁纸"
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      {web ? (
        <div className="weWeb">
          <h3>{web.title}</h3>
          <p>网页壁纸包含脚本。可只显示预览图，或对信任的项目启用隔离播放。授权仅对本次选择有效。</p>
          <button onClick={() => confirmWeb(null)}>返回</button>
          <button onClick={() => apply(web)}>仅用预览图</button>
          <button onClick={() => apply(web, true)}>信任并隔离播放</button>
        </div>
      ) : (
        <div className="weGrid" key={type + q}>
          {rows.map((t) => {
            const selected = t.id === active.id,
              fav = state.favs.includes(t.id),
              Glyph = icons[t.kind] || Picture
            return (
              <div
                key={t.id}
                className="weTile"
                data-selected={selected}
                data-kind={localIds.has(t.id) ? t.kind : 'builtin'}
              >
                <button
                  className="weChoose"
                  title={t.title}
                  aria-label={'切换到' + t.title}
                  aria-current={selected}
                  onClick={() => (t.kind === 'web' ? confirmWeb(t) : apply(t))}
                >
                  <span className={'weFrame we-' + t.id}>
                    <Glyph />
                    {t.preview && (
                      <img
                        alt=""
                        loading="lazy"
                        src={t.preview}
                        onError={(e) => {
                          e.target.hidden = true
                        }}
                      />
                    )}
                    <small>{localIds.has(t.id) ? labels[t.kind] : '内置'}</small>
                  </span>
                  <span className="weTitle">
                    {selected && <Check />}
                    <b>{t.title}</b>
                  </span>
                </button>
                <button
                  className="weFav"
                  aria-label={(fav ? '取消收藏壁纸 ' : '收藏壁纸 ') + t.title}
                  aria-pressed={fav}
                  onClick={() =>
                    edit({ favs: fav ? state.favs.filter((x) => x !== t.id) : [...state.favs, t.id] })
                  }
                >
                  <Heart fill={fav ? 'currentColor' : 'none'} />
                </button>
              </div>
            )
          })}
          {!rows.length && status !== 'loading' && (
            <p>
              {type === 'fav' && !state.favs.length ? '点缩略图右上角的爱心，收藏常用壁纸。' : '没有匹配的壁纸'}
            </p>
          )}
        </div>
      )}
      <footer>
        <span>当前 · {active.title}</span>
        <small>{library.backdrop ? library.stage : '静态'}</small>
        <label>
          <input type="checkbox" checked={!state.paused} onChange={(e) => edit({ paused: !e.target.checked })} />
          启用动态效果
        </label>
      </footer>
    </section>
  )
}
