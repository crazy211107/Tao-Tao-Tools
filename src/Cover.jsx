import React, { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  Plus,
  Feather,
  GalleryHorizontalEnd,
  Shuffle,
  ChevronRight,
  ChevronLeft,
  Wind,
} from 'lucide-react'
import { LazyMotion, domAnimation, m as animated, useReducedMotion } from 'motion/react'
import { editions, drawPrint } from './flow/print'
import { createProject, templates, themeFor } from './flow/graph'
function Print({ mode, wide = false }) {
  const ref = useRef()
  useLayoutEffect(() => {
    drawPrint(ref.current, { wide, mode, artOnly: wide })
  }, [mode, wide])
  return <canvas ref={ref} width={wide ? 640 : 432} height={wide ? 400 : 540} aria-label={editions[mode][2]} />
}
export default function Cover() {
  const reduced = useReducedMotion()
  const [idea, write] = useState(''),
    [style, select] = useState(0),
    [offset, turn] = useState(0)
  async function open(m = style) {
    const { startFlow } = await import('./flow/runtime')
    startFlow(createProject('kit', idea, m), true)
  }
  return (
    <>
      <div className="launch">
        <div className="skyScene" aria-hidden="true">
          <div className="daySky" />
          <div className="nightSky" />
        </div>
        <div className="intro">
          <h1 aria-label="让灵感自由起飞">
            让灵感
            <span>
              自由起飞
              <svg aria-hidden="true" viewBox="0 0 252 26" className="swoosh">
                <path d="M4 22Q72 -1 243 9Q119 10 37 24Q106 6 210 12" />
              </svg>
            </span>
          </h1>
          <p>从一个主题出发，创作配色、海报、代码和网页。</p>
          <form
            className="ideaField"
            onSubmit={(e) => {
              e.preventDefault()
              open()
            }}
          >
            <Feather className="quill" />
            <input
              maxLength="60"
              aria-label="输入创意主题"
              value={idea}
              onChange={(e) => {
                write(e.target.value)
                select(themeFor(e.target.value))
              }}
              placeholder="写下一个想法，比如「夏日海岸」"
            />
            <button className="inkBtn">
              生成画布 <ArrowUpRight />
            </button>
          </form>
          <div className="quickIdeas">
            <span>试试</span>
            {['潮汐之间', '午夜频率', '春日来信', '群山回响'].map((t, i) => (
              <button
                key={t}
                onClick={() => {
                  write(t)
                  select(i)
                }}
                aria-pressed={idea === t}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="printRack" key={style}>
          {[2, 1, 0].map((n, i) => {
            const m = (style + n) % editions.length
            return (
              <button
                key={m}
                className={'sheet p' + i}
                title={i === 2 ? '打开' + editions[m][2] : '切换到' + editions[m][2]}
                onClick={() => (i === 2 ? open(m) : select(m))}
              >
                <Print mode={m} />
              </button>
            )
          })}
          <div className="editionName">{editions[style][1]}</div>
          <button className="flipPrint" title="切换版画" onClick={() => select((style + 1) % 5)}>
            <Shuffle />
          </button>
        </div>
      </div>
      <div className="heading flowHeading">
        <GalleryHorizontalEnd className="headingIcon" />
        <h2>精选工作流</h2>
        <span className="scriptNote">Workflows</span>
        <div className="space" />
        <a className="newFlow" href="#canvas?template=blank">
          <Plus />
          空白画布
        </a>
        <button
          className="icon"
          title="上一组"
          onClick={() => turn((offset + templates.length - 1) % templates.length)}
        >
          <ChevronLeft />
        </button>
        <button className="icon" title="下一组" onClick={() => turn((offset + 1) % templates.length)}>
          <ChevronRight />
        </button>
      </div>
      <LazyMotion features={domAnimation}>
        <div className="workflowDeck">
          {Array.from({ length: 4 }, (_, i) => templates[(i + offset) % templates.length]).map(
            ([key, label, sub, m], i) => (
              <animated.a
                key={key + '-' + offset}
                initial={reduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: i * 0.052, ease: [0.2, 0.75, 0.22, 1] }}
                href={'#canvas?template=' + key}
                className={'sampleFlow sample-' + key}
              >
                <div className="samplePrint" aria-hidden="true">
                  {['data', 'table'].includes(key) ? (
                    <>
                      <Print mode={m} wide />
                      <b>{key === 'table' ? 'CSV → JSON' : '{ type }'}</b>
                    </>
                  ) : (
                    <div className="postArt" />
                  )}
                </div>
                <div className="sampleLabel">
                  <div>
                    <strong>{label}</strong>
                    <small>{sub}</small>
                  </div>
                  <ArrowUpRight />
                </div>
              </animated.a>
            ),
          )}
        </div>
      </LazyMotion>
    </>
  )
}
