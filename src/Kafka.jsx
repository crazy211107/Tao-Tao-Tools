import { sessions, useKeepSession } from './useToolSessions'
import { Pin } from 'lucide-react'
import Connections, { api, authData } from './Connections'
import Messages from './Messages'
import KafkaWrite from './KafkaWrite.jsx'
import {
  MessagesSquare,
  Filter,
  ArrowUpRight,
  ChevronsUpDown,
  ArrowDown,
  ArrowUp,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import React, { useState, useRef, useEffect } from 'react'
import {
  ArrowLeft,
  Server,
  Layers3,
  UsersRound,
  Search,
  ShieldCheck,
  Download,
  RefreshCw,
  Activity,
  RadioTower,
} from 'lucide-react'
import { partitionMetrics } from './kafka.js'
import { download } from './helpers'
import './kafka.css'
import './work.css'

const number = (n) => (n == null ? '—' : BigInt(n).toLocaleString('en-US'))
function GroupPicker({ groups, group, pending, select, info }) {
  const [term, search] = useState('')
  const options = groups.filter((g) => g.toLowerCase().includes(term.toLowerCase()))
  return (
    <div className="kgroup">
      <UsersRound />
      <strong>消费者组</strong>
      <div className="groupPick">
        <label>
          <Search />
          <input
            aria-label="搜索消费组"
            type="search"
            value={term}
            onChange={(e) => search(e.target.value)}
            placeholder={'搜索 ' + groups.length + ' 个组'}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && term && options.length && !pending) {
                select(options[0])
                search('')
              }
            }}
          />
        </label>
        <select
          aria-label="消费者组"
          disabled={pending}
          value={group}
          onChange={(e) => {
            select(e.target.value)
            search('')
          }}
        >
          <option value="">仅查看分区</option>
          {group && !options.includes(group) && <option value={group}>{group}（当前）</option>}
          {options.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </div>
      {term && <span>{options.length} 个匹配</span>}
      {info && (
        <span className="members">
          {info.state} · {info.members} 个成员 {info.protocol && ' · ' + info.protocol}
        </span>
      )}
    </div>
  )
}
function Metrics({ stats, group, jump }) {
  const { partitions, lag, unknown, span, healthy, peak } = stats
  const ordered = [...partitions].sort((a, b) => a.partition - b.partition)
  return (
    <div className="meters">
      <div className="readouts">
        <div>
          <span>同步分区</span>
          <b>
            {healthy} <small>/ {partitions.length}</small>
          </b>
        </div>
        <div>
          <span>保留位点跨度</span>
          <b>{number(span)}</b>
        </div>
        <div>
          <span>已知积压 · Lag</span>
          <b>{!group || unknown === partitions.length ? '—' : number(lag)}</b>
        </div>
      </div>
      <div className="spectrum">
        <div>
          <span>{group ? '各分区 Lag' : '各分区位点跨度'}</span>
          <small>峰值 {group && unknown === partitions.length ? '—' : number(peak)}</small>
        </div>
        <div className="bars">
          {ordered.map((p) => {
            const n = group ? p.lag : p.span
            const percent = Number((BigInt(n || 0) * 100n) / (BigInt(peak) || 1n))
            return (
              <button
                key={p.partition}
                title={'分区 ' + p.partition + ' · ' + number(n) + ' · 浏览消息'}
                onClick={() => jump(p.partition)}
              >
                <i
                  style={{ height: Math.max(4, percent) + '%' }}
                  data-level={n === null ? 'unknown' : percent === 100 ? 'peak' : 'ok'}
                />
                <span>{p.partition}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
export default function Kafka({ back, icon, star, notify }) {
  const resume = sessions.get('kafka') || {}
  const messages = useRef(resume.messages?.current ?? null)
  const [data, set] = useState(resume.data ?? null),
    [active, connected] = useState(resume.active ?? null),
    [launch, launchAt] = useState(resume.launch ?? {}),
    [hide, collapse] = useState(resume.hide ?? false),
    [issues, filterIssues] = useState(resume.issues ?? false),
    [showInternal, internal] = useState(resume.showInternal ?? false),
    [partitionTerm, seek] = useState(resume.partitionTerm ?? ''),
    [order, orderBy] = useState(resume.order ?? ['partition', 1]),
    [query, filter] = useState(resume.query ?? ''),
    [pending, busy] = useState(false),
    [error, warn] = useState(''),
    [tab, view] = useState(resume.tab ?? 0)
  function disconnect() {
    request.current?.abort()
    request.current = null
    messages.current = null
    set(null)
    connected(null)
    pin([])
    busy(false)
    warn('')
    filter('')
    seek('')
    launchAt({})
    collapse(false)
    view(0)
  }
  const request = useRef()
  useEffect(
    () => () => {
      request.current?.abort()
      request.current = null
    },
    [],
  )
  const { topics, groups, cluster, topic, group, rows, warning } = data ?? { topics: [], rows: [] }
  const stats = partitionMetrics(rows, !!group)
  const { partitions, lag, unknown } = stats
  const [pins, pin] = useState(resume.pins ?? [])
  useKeepSession(
    'kafka',
    active && data
      ? { data, active, launch, hide, issues, showInternal, partitionTerm, order, query, tab, pins, messages }
      : null,
  )
  const list = topics
    .filter((t) => (showInternal || !t.startsWith('__')) && t.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(pins.includes(b)) - Number(pins.includes(a)))
  const [field, direction] = order
  const filtered = partitions
    .filter((p) => (!issues || p.issue) && String(p.partition).includes(partitionTerm))
    .sort((a, b) => {
      const l = a[field],
        r = b[field]
      if (l == null || r == null) return l == null ? (r == null ? 0 : 1) : -1
      return BigInt(l) === BigInt(r) ? 0 : (BigInt(l) > BigInt(r) ? 1 : -1) * direction
    })
  function header(key, label) {
    const selected = field === key
    return (
      <th aria-sort={selected ? (direction > 0 ? 'ascending' : 'descending') : 'none'}>
        <button onClick={() => orderBy([key, selected ? -direction : key === 'partition' ? 1 : -1])}>
          {label}
          {!selected ? <ChevronsUpDown /> : direction === 1 ? <ArrowUp /> : <ArrowDown />}
        </button>
      </th>
    )
  }
  function jump(partition, start) {
    messages.current = null
    launchAt({ partition, start })
    view(2)
  }
  async function select(t, g, profile = active) {
    request.current?.abort()
    warn('')
    busy(true)
    const ctl = (request.current = new AbortController())
    const timer = setTimeout(() => ctl.abort(), 25000)
    try {
      const info = await api('snapshot', { ...authData(profile), topic: t || '', group: g || '' }, ctl.signal)
      if (request.current !== ctl) return
      if (active !== profile || info.topic !== topic) messages.current = null
      set({ ...info, time: new Date().toLocaleTimeString() })
      connected(profile)
      if (t !== topic || g !== group || active !== profile) {
        launchAt({})
        seek('')
        filterIssues(false)
      }
      if (active !== profile) {
        filter('')
        internal(false)
        view(0)
        collapse(false)
      }
    } catch (e) {
      if (request.current === ctl)
        warn((e.name === 'AbortError' ? '读取超时' : e.message) + (active ? ' · 保留上次快照' : ''))
    } finally {
      clearTimeout(timer)
      if (request.current === ctl) busy(false)
    }
  }
  function save() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ source: 'local', topic, group, lag, unknown, partitions }, null, 2)], {
        type: 'application/json',
      }),
    )
    download(url, 'kafka-' + topic + '.json')
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
  return (
    <div className={'kafka radio' + (hide ? ' compact' : '')}>
      <Connections
        active={active}
        notify={notify}
        pending={pending}
        failure={error}
        clearFailure={() => warn('')}
        disconnect={disconnect}
        connect={(p) => select(undefined, undefined, p)}
      >
        <button className="icon" title="返回" onClick={back}>
          <ArrowLeft />
        </button>
        {icon}
        <div>
          <div className="line">
            <h2>Kafka 浏览器</h2>
            {star}
          </div>
          <p>消息收发、主题管理与消费组监测</p>
        </div>
        <div className="space" />
      </Connections>
      {active && data && (
        <>
          <div className="cluster">
            <span className={error ? 'signal' : 'signal online'}>
              <RadioTower />
              {error ? '刷新失败' : '已连接'}
            </span>
            <strong title={cluster.clusterId}>{cluster.clusterId || active.name}</strong>
            <div className="facts">
              <span>{topics.length} 主题</span>
              <span>{groups.length} 消费组</span>
              <span>{cluster.brokers.length} Broker</span>
            </div>
            <div className="space" />
            <small>
              {active.mechanism === 'plain' && !active.tls ? '明文传输 · ' : ''}
              {data.time}
            </small>
            <span>
              <ShieldCheck />
              写入需确认
            </span>
            <button disabled={pending} title="刷新快照" onClick={() => select(topic, group)}>
              <RefreshCw className={pending ? 'spinning' : ''} />
              刷新
            </button>
            <button onClick={disconnect}>断开</button>
          </div>
          <KafkaWrite
            key={active.id}
            active={active}
            data={data}
            pending={pending}
            refresh={(t) => {
              filter('')
              view(0)
              select(t, group)
            }}
          />
          {pending && (
            <div className="reading" role="status">
              正在读取集群快照…
            </div>
          )}
          {(error || warning) && (
            <div className="kerror" role="alert">
              {error || warning}
            </div>
          )}
          <div className="kgrid">
            <section className="topics">
              <div className="kt">
                <Layers3 />
                主题 <small>{list.length}</small>
                <div className="space" />
                <button title="收起主题" onClick={() => collapse(true)}>
                  <PanelLeftClose />
                </button>
              </div>
              <label>
                <Search />
                <input
                  type="search"
                  placeholder="搜索 Topic"
                  aria-label="搜索主题"
                  value={query}
                  onChange={(e) => filter(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && list.length && !pending)
                      select(list[0], group)
                  }}
                />
              </label>
              {topics.some((t) => t.startsWith('__')) && (
                <button className="internals" aria-pressed={showInternal} onClick={() => internal(!showInternal)}>
                  {showInternal ? '隐藏' : '显示'}内部主题
                </button>
              )}
              <div className="topicList">
                {list.map((t) => (
                  <button
                    title={t}
                    key={t}
                    disabled={pending}
                    aria-pressed={topic === t}
                    onClick={() => select(t, group)}
                  >
                    {pins.includes(t) ? <Pin /> : <Layers3 />}
                    <span>{t}</span>
                  </button>
                ))}
                {!list.length && <p>没有匹配的主题</p>}
              </div>
            </section>
            <section className="kbody">
              <div className="kt">
                {hide && (
                  <button title="展开主题" onClick={() => collapse(false)}>
                    <PanelLeftOpen />
                  </button>
                )}
                <b title={topic}>{topic || '无可用主题'}</b>
                {topic && (
                  <button
                    title={pins.includes(topic) ? '取消置顶' : '本次会话置顶'}
                    aria-pressed={pins.includes(topic)}
                    onClick={() => pin(pins.includes(topic) ? pins.filter((t) => t !== topic) : [topic, ...pins])}
                  >
                    <Pin />
                  </button>
                )}
                <div className="space" />
                <button className="secondary" title="导出位点 JSON" disabled={!rows.length} onClick={save}>
                  <Download />
                  <span>导出位点</span>
                </button>
              </div>
              <div className="ktabs">
                <button aria-pressed={!tab} onClick={() => view(0)}>
                  <Activity />
                  分区位点
                </button>
                <button aria-pressed={tab === 2} onClick={() => view(2)} disabled={!rows.length}>
                  <MessagesSquare />
                  消息浏览
                </button>
                <button aria-pressed={tab === 1} onClick={() => view(1)}>
                  <Server />
                  Broker · {cluster.brokers.length}
                </button>
              </div>
              {tab === 2 ? (
                <Messages
                  memory={messages}
                  key={active.id + ':' + topic}
                  active={active}
                  data={data}
                  initialPartition={launch.partition}
                  initialOffset={launch.start}
                  notify={notify}
                />
              ) : tab === 1 ? (
                <div className="ktable brokerTable">
                  <table>
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>主机</th>
                        <th>端口</th>
                        <th>角色</th>
                        <th>当前主题 Leader 数</th>
                        <th>当前主题副本数</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cluster.brokers.map((b) => (
                        <tr key={b.nodeId}>
                          <td>{b.nodeId}</td>
                          <td>{b.host}</td>
                          <td>{b.port}</td>
                          <td>{cluster.controller === b.nodeId ? 'Controller' : 'Broker'}</td>
                          <td>{rows.filter((p) => p.leader === b.nodeId).length}</td>
                          <td>{rows.filter((p) => p.replicas.includes(b.nodeId)).length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <>
                  <GroupPicker
                    groups={groups}
                    group={group}
                    pending={pending}
                    select={(g) => select(topic, g)}
                    info={data.groupInfo}
                  />
                  <Metrics stats={stats} group={group} jump={jump} />
                  <div className="kfilters">
                    <label>
                      <Search />
                      <input
                        aria-label="查找分区"
                        type="search"
                        inputMode="numeric"
                        placeholder="分区号"
                        value={partitionTerm}
                        onChange={(e) => seek(e.target.value)}
                      />
                    </label>
                    <button aria-pressed={issues} onClick={() => filterIssues(!issues)}>
                      <Filter />
                      仅异常 {partitions.filter((p) => p.issue).length}
                    </button>
                    <div className="space" />
                    <small>{group ? '未知积压 ' + unknown + ' 个分区' : '选择消费组可查看积压'}</small>
                  </div>
                  <div className="ktable">
                    <table>
                      <thead>
                        <tr>
                          {header('partition', '分区')}
                          {header('leader', 'Leader')}
                          <th>ISR / 副本</th>
                          {header('low', '起始')}
                          {header('high', '末端')}
                          {header('offset', '已提交')}
                          {header('lag', 'Lag')}
                          <th>状态</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((r) => (
                          <tr key={r.partition}>
                            <td>
                              <button className="link" title="浏览此分区消息" onClick={() => jump(r.partition)}>
                                {r.partition}
                                <ArrowUpRight />
                              </button>
                            </td>
                            <td>{r.leader ?? '—'}</td>
                            <td title={'ISR ' + r.isr.join(', ') + ' / 副本 ' + r.replicas.join(', ')}>
                              {r.isr.length} / {r.replicas.length}
                            </td>
                            <td>{r.low}</td>
                            <td>{r.high}</td>
                            <td>
                              {r.offset === '-1' ? (
                                '—'
                              ) : BigInt(r.offset) < BigInt(r.low) || BigInt(r.offset) > BigInt(r.high) ? (
                                r.offset
                              ) : (
                                <button
                                  className="link"
                                  title="从已提交位点浏览"
                                  onClick={() => jump(r.partition, r.offset)}
                                >
                                  {r.offset}
                                </button>
                              )}
                            </td>
                            <td>{number(r.lag)}</td>
                            <td>
                              <span className={r.issue ? 'state issue' : 'state'}>
                                {data.offsetsUnavailable ? '位点不可用' : r.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!filtered.length && <p>没有符合条件的分区</p>}
                  </div>
                  <p>
                    末端不含消息。Lag
                    为末端减已提交位点，未提交或超过末端时不计入总量。点击分区或提交位点可浏览消息。
                  </p>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
