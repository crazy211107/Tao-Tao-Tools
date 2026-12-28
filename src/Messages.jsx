import React, { useState, useEffect, useRef } from 'react'
import {
  Copy,
  Download,
  ChevronLeft,
  ChevronRight,
  Search,
  Play,
  Inbox,
  Maximize2,
  Minimize2,
  Pause,
  RefreshCw,
  ArrowDownWideNarrow,
} from 'lucide-react'
import { copy, download } from './helpers'
import { matchMessage } from './kafka.js'
import { api, authData } from './Connections'
import { validate } from './kafkaQuery.js'
import { Code } from './Result'
function stamp(ms) {
  if (ms == null || !Number.isFinite(new Date(+ms).getTime())) return '无时间戳'
  return new Date(+ms).toLocaleString('sv-SE', { hour12: false }) + '.' + String(ms).slice(-3).padStart(3, '0')
}
function localInput(t) {
  const d = new Date(t)
  return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
}
const label = (v) =>
  v == null ? 'NULL' : (v.encoding === 'base64' ? '[Base64] ' : '') + v.text + (v.truncated ? ' … 已截断' : '')
function Detail({ item, notify, wide, expand }) {
  const [tab, pick] = useState('JSON'),
    [pretty, done] = useState(null)
  const { value } = item
  useEffect(() => {
    done(null)
    if (!value || value.encoding !== 'utf8' || value.truncated) return
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    const timeout = setTimeout(() => {
      w.terminate()
      done({ error: true })
    }, 7000)
    w.onmessage = (e) => {
      clearTimeout(timeout)
      done(e.data)
      w.terminate()
    }
    w.postMessage({ id: 'json', s: value.text, o: { m: 0, other: '', indent: 2 } })
    return () => {
      clearTimeout(timeout)
      w.terminate()
    }
  }, [value])
  const json = tab === 'JSON',
    headers = tab === 'Headers'
  const raw = headers
    ? item.headers.map((h) => h.name + '   ' + label(h.value)).join('\n') +
      (item.omitted ? '\n另有 ' + item.omitted + ' 个请求头未展示' : '')
    : (value?.text ?? 'NULL')
  const text = json && pretty?.text ? pretty.text : raw
  return (
    <section className="mDetail">
      <div className="mMeta">
        <b>Offset {item.offset}</b>
        <small>{stamp(item.timestamp)}</small>
        <span>Key　{label(item.key)}</span>
        <small>
          {value?.bytes ?? 0} B · {value?.encoding || 'NULL'} · {item.headers.length + item.omitted} Headers
        </small>
      </div>
      <div className="mFormat">
        {['JSON', '原文', 'Headers'].map((x) => (
          <button key={x} aria-pressed={x === tab} onClick={() => pick(x)}>
            {x}
          </button>
        ))}
        <div className="space" />
        <button title="复制 Offset" onClick={() => copy(item.offset, notify)}>
          #
        </button>
        <button title={wide ? '还原详情' : '展开详情'} onClick={() => expand(!wide)}>
          {wide ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button title="复制当前内容" onClick={() => copy(text, notify)}>
          <Copy />
        </button>
      </div>
      {!headers && (!value || value.truncated || value.encoding === 'base64' || (json && pretty?.error)) && (
        <small className="mHint">
          {!value
            ? '空值 · Tombstone'
            : value.truncated
              ? '正文超过 256 KiB，仅显示前缀' + (value.encoding === 'base64' ? ' · Base64' : '')
              : value.encoding === 'base64'
                ? '二进制内容 · Base64'
                : '非 JSON 内容，已显示原文'}
        </small>
      )}
      <div className="mCode">
        {headers && !text ? (
          '无 Headers'
        ) : (
          <Code text={text} html={json ? pretty?.html : null} wrap={!pretty?.html || !json} />
        )}
      </div>
    </section>
  )
}
export default function Messages({ memory, active, data, notify, initialPartition, initialOffset }) {
  const resume = memory.current || {}
  const [form, formSet] = useState(
    resume.form ?? {
      partition: initialPartition ?? data.rows[0]?.partition,
      mode: initialOffset != null ? 'offset' : 'latest',
      limit: 10,
      start: initialOffset ?? '',
      end: '',
    },
  )
  const [page, show] = useState(resume.page ?? null),
    [selected, choose] = useState(resume.selected ?? null),
    [busy, working] = useState(false),
    [error, warn] = useState(''),
    [filter, search] = useState(resume.filter ?? ''),
    [scope, scopeBy] = useState(resume.scope ?? 'any'),
    [wide, expand] = useState(resume.wide ?? false),
    [follow, watch] = useState(false),
    [updated, mark] = useState(resume.updated ?? ''),
    [reversed, reverse] = useState(resume.reversed ?? false)
  const request = useRef()
  React.useLayoutEffect(() => {
    memory.current = { form, page, selected, filter, scope, wide, updated, reversed }
  })
  const row = data.rows.find((p) => p.partition === form.partition)
  const byTime = form.mode === 'time'
  function change(diff) {
    watch(false)
    expand(false)
    formSet({ ...form, ...diff })
    show(null)
    warn('')
    search('')
  }
  async function run(stack = [], tick = false, backToHead = false) {
    if (request.current) return
    if (stack.length) watch(false)
    const cursor = stack.at(-1)
    const q = { ...form, topic: data.topic, cursor: backToHead ? page.anchor : cursor }
    if (byTime) {
      q.start = Date.parse(form.start)
      q.end = form.end ? Date.parse(form.end) : null
    }
    const controller = (request.current = new AbortController())
    const timer = setTimeout(() => controller.abort(), 25000)
    working(true)
    warn('')
    try {
      validate(q)
      const r = await api('messages', { ...authData(active), ...q }, controller.signal)
      if (controller !== request.current) return
      show({ ...r, stack, anchor: stack.length || backToHead ? page.anchor : r.high })
      mark(new Date().toLocaleTimeString())
      if (!tick) {
        search('')
        expand(false)
      }
      choose((prev) =>
        tick && r.messages.some((x) => x.offset === prev)
          ? prev
          : ((form.mode === 'latest') !== reversed ? r.messages.at(-1) : r.messages[0])?.offset,
      )
    } catch (e) {
      if (controller === request.current) {
        warn(e.name === 'AbortError' ? '读取超时，请重试' : e.message)
        watch(false)
        if (!tick) show(null)
      }
    } finally {
      clearTimeout(timer)
      if (controller === request.current) {
        request.current = null
        working(false)
      }
    }
  }
  useEffect(() => {
    return () => {
      request.current?.abort()
      request.current = null
    }
  }, [])
  // Poll only by explicit opt-in. Never overlap requests or poll a hidden tab.
  useEffect(() => {
    if (!follow || busy || !row || form.mode !== 'latest' || page?.stack.length) return
    const timer = setInterval(() => {
      if (!document.hidden) run([], true)
    }, 5000)
    return () => clearInterval(timer)
  }, [follow, busy, form, row, page, reversed])
  if (!row) return <p>没有可读取的分区</p>
  const visible = page?.messages.filter((m) => matchMessage(m, scope, filter)) || []
  const descending = (form.mode === 'latest') !== reversed
  if (descending) visible.reverse()
  const item = visible.find((m) => m.offset === selected) || visible[0]
  function save() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { cluster: data.cluster.clusterId, topic: data.topic, partition: row.partition, messages: visible },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
    )
    download(url, data.topic + '-p' + row.partition + '-messages.json')
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
  return (
    <div className="messages">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
      >
        <fieldset disabled={busy}>
          <select
            aria-label="分区"
            value={form.partition}
            onChange={(e) =>
              change({
                partition: +e.target.value,
                ...(form.mode === 'offset'
                  ? { start: data.rows.find((x) => x.partition === +e.target.value).low, end: '' }
                  : {}),
              })
            }
          >
            {data.rows.map((p) => (
              <option value={p.partition} key={p.partition}>
                分区 {p.partition}
              </option>
            ))}
          </select>
          <select
            aria-label="检索方式"
            value={form.mode}
            onChange={(e) =>
              change({
                mode: e.target.value,
                start:
                  e.target.value === 'time'
                    ? localInput(Date.now() - 60000)
                    : e.target.value === 'offset'
                      ? row.low
                      : '',
                end: '',
              })
            }
          >
            <option value="latest">最新消息</option>
            <option value="earliest">从最早开始</option>
            <option value="offset">按 Offset</option>
            <option value="time">按时间</option>
          </select>
          <select aria-label="每页条数" value={form.limit} onChange={(e) => change({ limit: +e.target.value })}>
            {[10, 25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n} 条 / 页
              </option>
            ))}
          </select>
          {form.mode === 'latest' && (
            <button
              type="button"
              className="follow"
              disabled={!page || !!page.stack.length}
              title="首次读取后可开启，页面不可见时暂停"
              aria-pressed={follow}
              onClick={() => watch(!follow)}
            >
              {follow ? <Pause /> : <RefreshCw />}
              {follow ? '暂停追踪' : '追踪 5s'}
            </button>
          )}
          <button className="primary" type="submit">
            <Play />
            读取消息
          </button>
          {(byTime || form.mode === 'offset') && (
            <div className="mRange">
              {['start', 'end'].map((k, i) => (
                <label key={k}>
                  {i ? '结束（可选）' : '起始'}
                  <input
                    type={byTime ? 'datetime-local' : 'text'}
                    step={byTime ? '0.001' : undefined}
                    placeholder={i ? '至末端' : row.low}
                    value={form[k]}
                    onChange={(e) => change({ [k]: e.target.value })}
                  />
                </label>
              ))}
              <div className="kshortcuts">
                {byTime ? (
                  [1, 15, 60].map((min) => (
                    <button
                      type="button"
                      key={min}
                      onClick={() => change({ start: localInput(Date.now() - min * 60000), end: '' })}
                    >
                      近 {min} 分钟
                    </button>
                  ))
                ) : (
                  <>
                    <button type="button" onClick={() => change({ start: row.low, end: '' })}>
                      起点
                    </button>
                    {row.offset !== '-1' &&
                      BigInt(row.offset) >= BigInt(row.low) &&
                      BigInt(row.offset) <= BigInt(row.high) && (
                        <button type="button" onClick={() => change({ start: row.offset, end: '' })}>
                          已提交
                        </button>
                      )}
                    <button type="button" onClick={() => change({ end: form.start })}>
                      精确一条
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </fieldset>
      </form>
      <div className="mInfo">
        <span>
          Offset　{page?.low ?? row.low} – {page?.high ?? row.high}（末端不含）
        </span>
        {page && (
          <small>
            {follow ? '追踪中 · ' : ''}
            {updated}
          </small>
        )}
        <small>{byTime ? Intl.DateTimeFormat().resolvedOptions().timeZone : '只读 · 不提交位点'}</small>
      </div>
      {error && (
        <p role="alert" className="kerror">
          {error}
        </p>
      )}
      {busy && !page ? (
        <div className="skeleton">正在读取…</div>
      ) : page ? (
        <>
          <div className="mTools">
            <select aria-label="筛选字段" value={scope} onChange={(e) => scopeBy(e.target.value)}>
              {Object.entries({
                any: '全部字段',
                key: 'Key',
                value: 'Value',
                offset: 'Offset',
                headers: 'Headers',
              }).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
            <label>
              <Search />
              <input
                type="search"
                aria-label="筛选本页"
                placeholder="筛选本页…"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <div className="space" />
            <small>
              {visible.length} / {page.messages.length}
            </small>
            <button title="切换本页顺序" onClick={() => reverse(!reversed)}>
              <ArrowDownWideNarrow />
              {descending ? '倒序' : '正序'}
            </button>
            <button disabled={!visible.length} title="导出当前筛选结果" onClick={save}>
              <Download />
              导出
            </button>
          </div>
          {item ? (
            <div className={'mSplit' + (wide ? ' wide' : '')}>
              <div className="mList">
                {visible.map((m) => (
                  <button
                    title={'Offset ' + m.offset}
                    key={m.offset}
                    aria-pressed={m === item}
                    onClick={() => choose(m.offset)}
                  >
                    <b>#{m.offset}</b>
                    <small>{stamp(m.timestamp).slice(11)}</small>
                    <span>
                      {label(m.key).slice(0, 80)} · {m.value?.bytes ?? 0} B
                    </span>
                  </button>
                ))}
              </div>
              <Detail
                key={item.offset + ':' + item.timestamp}
                item={item}
                notify={notify}
                wide={wide}
                expand={expand}
              />
            </div>
          ) : (
            <p>
              {filter
                ? '本页没有匹配项。'
                : page.next
                  ? '这段位点未匹配到消息，可继续翻页。'
                  : '当前范围没有可见消息。'}
            </p>
          )}
          <div className="mPager">
            <button
              disabled={busy || !page.stack.length}
              onClick={() =>
                run(page.stack.slice(0, -1), false, page.stack.length === 1 && form.mode === 'latest')
              }
            >
              <ChevronLeft />
              {form.mode === 'latest' ? '较新' : '上一页'}
            </button>
            <span>第 {page.stack.length + 1} 页</span>
            <button disabled={busy || !page.next} onClick={() => run([...page.stack, page.next])}>
              {form.mode === 'latest' ? '更早' : '下一页'}
              <ChevronRight />
            </button>
          </div>
        </>
      ) : (
        !error && (
          <div className="blank">
            <Inbox />
            <strong>
              分区 {row.partition} ·{' '}
              {form.mode === 'offset' ? '从 Offset ' + (form.start || '…') + ' 开始' : '等待读取'}
            </strong>
            选择检索方式后点击“读取消息”。不会加入消费组或提交位点。
          </div>
        )
      )}
    </div>
  )
}
