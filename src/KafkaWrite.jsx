import React, { useRef, useState, useEffect } from 'react'
import { Plus, Send, X, CheckCircle2, Layers3, Upload } from 'lucide-react'
import { api, authData } from './Connections'
import { writePlan } from './kafkaWrite'
import './database.css'
export default function KafkaWrite({ active, data, pending, refresh }) {
  const dlg = useRef(),
    lock = useRef(false)
  const [q, set] = useState(null),
    [preview, review] = useState(null),
    [error, warn] = useState(''),
    [confirm, type] = useState(''),
    [receipt, done] = useState(null),
    [sending, wait] = useState(false)
  const create = q?.action === 'create'
  const expand = q?.action === 'expand'
  const [loading, reading] = useState(false)
  const file = useRef(),
    generation = useRef(0)
  const bytes = q ? new TextEncoder().encode(q.value).length : 0
  const total = q?.format === 'lines' ? q.value.split(/\r?\n/).filter((x) => x.trim()).length : q?.value ? 1 : 0
  async function loadFile(e) {
    const selected = e.target.files[0]
    e.target.value = ''
    if (!selected) return
    if (selected.size > 262144) return warn('请导入 256 KiB 以内的 UTF-8 文件')
    const seq = ++generation.current
    reading(true)
    try {
      const value = new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer())
      if (seq === generation.current)
        edit({
          value,
          format: /\.(jsonl|ndjson)$/i.test(selected.name)
            ? 'lines'
            : /\.json$/i.test(selected.name)
              ? 'json'
              : 'text',
        })
    } catch {
      if (seq === generation.current) warn('无法读取，请检查文件和 UTF-8 编码')
    } finally {
      if (seq === generation.current) reading(false)
    }
  }
  const brokers = data.cluster.brokers.length
  const topics = data.topics.filter((t) => !t.startsWith('__'))
  function open(action) {
    set({
      action,
      clusterId: data.cluster.clusterId,
      topic: action === 'create' ? '' : topics.includes(data.topic) ? data.topic : topics[0],
      previous: data.rows.length,
      partitions: action === 'expand' ? data.rows.length + 1 : 1,
      cleanup: '',
      hours: null,
      replicas: Math.max(1, Math.min(3, brokers)),
      partition: null,
      key: '',
      value: '',
      format: 'text',
      headers: '',
    })
    review(null)
    done(null)
    warn('')
    type('')
    dlg.current.showModal()
  }
  function edit(diff) {
    set((prev) => ({ ...prev, ...diff }))
    warn('')
    review(null)
    type('')
  }
  function inspect() {
    try {
      const plan = writePlan(q)
      if (
        q.action === 'send' &&
        q.topic === data.topic &&
        q.partition !== null &&
        !data.rows.some((p) => p.partition === q.partition)
      )
        throw Error('所选分区不存在')
      if (create && data.topics.includes(q.topic)) throw Error('主题已经存在')
      if (create && q.replicas > brokers) throw Error('副本数超过 Broker 数')
      if (!q.clusterId) throw Error('无法确认集群 ID，已阻止写入')
      if (JSON.stringify(q).length > 350000) throw Error('请求过大，请缩小批次')
      review(plan)
      dlg.current.querySelector('section').scrollTop = 0
      warn('')
    } catch (e) {
      warn(e.message)
    }
  }
  async function commit() {
    if (lock.current || confirm !== q.topic || !preview) return
    lock.current = true
    wait(true)
    warn('')
    try {
      const r = await api('write', { ...authData(active), plan: { ...q, confirm } })
      done(r)
      dlg.current.querySelector('section').scrollTop = 0
      review(null)
    } catch (e) {
      warn(e.message + ' 请核对执行结果后再操作。')
      review(null)
      type('')
    } finally {
      lock.current = false
      wait(false)
    }
  }
  function close() {
    if (sending || lock.current) return
    generation.current++
    reading(false)
    dlg.current.close()
    set(null)
    review(null)
    done(null)
    if (receipt) refresh(q.topic)
  }
  useEffect(
    () => () => {
      dlg.current?.close()
    },
    [],
  )
  return (
    <>
      <div className="kactions">
        <div className="kcurrent">
          <small>当前主题</small>
          <b title={data.topic}>{data.topic || '尚未选择'}</b>
          <span>{data.rows.length} 分区</span>
        </div>
        <div className="space" />
        <button disabled={pending} onClick={() => open('create')} className="secondary">
          <Plus />
          新建主题
        </button>
        <button disabled={pending || !topics.length} onClick={() => open('send')} className="primary">
          <Send />
          发送消息
        </button>
        <button
          className="secondary"
          disabled={pending || !topics.includes(data.topic) || !data.rows.length || data.rows.length >= 1000}
          onClick={() => open('expand')}
        >
          <Layers3 />
          增加分区
        </button>
      </div>
      <dialog
        className={'popup kwrite' + (q?.action === 'send' && !preview && !receipt ? ' kcomposer' : '')}
        aria-label="Kafka 写入操作"
        ref={dlg}
        onCancel={(e) => {
          e.preventDefault()
          close()
        }}
      >
        {q && (
          <section>
            <div className="line">
              <h2>{expand ? '增加分区' : create ? '新建主题' : '发送消息'}</h2>
              <div className="space" />
              <button disabled={sending} title="关闭" onClick={close}>
                <X />
              </button>
            </div>
            <p>
              {active.name} · {q.clusterId}
            </p>
            {receipt ? (
              <>
                <h3>
                  <CheckCircle2 />{' '}
                  {expand
                    ? '已扩至 ' + receipt.partitions + ' 个分区'
                    : create
                      ? '已创建 ' + receipt.topic
                      : '已收到 ' + receipt.count + ' 条消息的写入回执'}
                </h3>
                {receipt.receipt?.map((r, i) => (
                  <p key={i}>
                    分区 {r.partition} · 起始 Offset {r.baseOffset}
                  </p>
                ))}
                <button className="primary" onClick={close}>
                  返回并刷新
                </button>
              </>
            ) : preview ? (
              <>
                <strong>核对写入目标 · {q.topic}</strong>
                <p>
                  {expand
                    ? q.previous + ' → ' + q.partitions + ' 分区 · 无法缩减，按 Key 的路由可能改变'
                    : create
                      ? q.partitions + ' 个分区 · ' + q.replicas + ' 个副本'
                      : preview.messages.length +
                        ' 条消息 · ' +
                        (q.partition === null ? '自动分区' : '分区 ' + q.partition)}
                </p>
                <pre>{JSON.stringify(preview, null, 2)}</pre>
                <label>
                  将实际写入集群。输入完整主题名以确认
                  <input
                    autoComplete="off"
                    value={confirm}
                    disabled={sending}
                    onChange={(e) => type(e.target.value)}
                  />
                </label>
                <div className="tdactions">
                  <button className="secondary" disabled={sending} onClick={() => edit({})}>
                    返回编辑
                  </button>
                  <button className="primary" disabled={sending || confirm !== q.topic} onClick={commit}>
                    {sending ? '正在提交…' : expand ? '确认扩分区' : create ? '确认创建' : '确认发送'}
                  </button>
                </div>
              </>
            ) : (
              <>
                {expand ? (
                  <>
                    <strong>{q.topic}</strong>
                    <div className="tdfields">
                      <label>
                        当前分区
                        <input readOnly value={q.previous} />
                      </label>
                      <label>
                        调整后总数
                        <input
                          type="number"
                          min={q.previous + 1}
                          max="1000"
                          value={q.partitions}
                          onChange={(e) => edit({ partitions: +e.target.value })}
                        />
                      </label>
                    </div>
                    <div className="kpartition" aria-hidden="true">
                      {Array.from({ length: Math.min(32, Math.max(q.previous, q.partitions)) }, (_, i) => (
                        <i key={i} className={i < q.previous ? '' : 'adding'} />
                      ))}
                    </div>
                    <p className="dberror">
                      新增 {Math.max(0, q.partitions - q.previous)} 个分区。扩容不可逆，历史数据不会自动迁移，同一
                      Key 的新消息可能进入其他分区。
                    </p>
                  </>
                ) : create ? (
                  <>
                    <label>
                      主题名称
                      <input
                        value={q.topic}
                        placeholder="输入新的 Topic 名称"
                        maxLength={249}
                        onChange={(e) => edit({ topic: e.target.value.trim() })}
                      />
                    </label>
                    <div className="tdfields">
                      <label>
                        分区数量
                        <input
                          type="number"
                          min="1"
                          max="1000"
                          value={q.partitions}
                          onChange={(e) => edit({ partitions: +e.target.value })}
                        />
                      </label>
                      <label>
                        副本数量 · {brokers} Broker
                        <input
                          type="number"
                          min="1"
                          max={brokers}
                          value={q.replicas}
                          onChange={(e) => edit({ replicas: +e.target.value })}
                        />
                      </label>
                    </div>
                    <div className="tdfields">
                      <label>
                        清理策略
                        <select
                          value={q.cleanup}
                          onChange={(e) =>
                            edit({ cleanup: e.target.value, hours: e.target.value === 'compact' ? null : q.hours })
                          }
                        >
                          <option value="">集群默认</option>
                          <option value="delete">到期删除</option>
                          <option value="compact">按 Key 压缩</option>
                          <option value="compact,delete">压缩与到期删除</option>
                        </select>
                      </label>
                      <label>
                        保留小时数
                        <input
                          type="number"
                          min="1"
                          max="87600"
                          disabled={q.cleanup === 'compact'}
                          placeholder="集群默认"
                          value={q.hours ?? ''}
                          onChange={(e) => edit({ hours: e.target.value === '' ? null : +e.target.value })}
                        />
                      </label>
                    </div>
                    <p>
                      共 {q.partitions * q.replicas} 个分区副本。
                      {q.cleanup.includes('compact')
                        ? '压缩主题发送时需要 Key。'
                        : '保留时长仅对启用了到期删除的主题生效。'}
                    </p>
                  </>
                ) : (
                  <div className="sendGrid">
                    <div>
                      <label>
                        目标主题
                        <select value={q.topic} onChange={(e) => edit({ topic: e.target.value, partition: null })}>
                          {topics.map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                      </label>
                      <div className="tdfields">
                        <label>
                          分区
                          <input
                            type="number"
                            min="0"
                            placeholder="自动分配"
                            value={q.partition ?? ''}
                            onChange={(e) => edit({ partition: e.target.value === '' ? null : +e.target.value })}
                          />
                        </label>
                        <label>
                          Key · 可选
                          <input value={q.key} onChange={(e) => edit({ key: e.target.value })} />
                        </label>
                      </div>
                      <label>
                        Headers · 可选，JSON 字符串键值对
                        <input
                          value={q.headers}
                          placeholder="{}"
                          onChange={(e) => edit({ headers: e.target.value })}
                        />
                      </label>
                      <label>
                        消息格式
                        <select value={q.format} onChange={(e) => edit({ format: e.target.value })}>
                          <option value="text">文本</option>
                          <option value="json">JSON</option>
                          <option value="lines">JSON Lines · 每行一条，最多 100 条</option>
                        </select>
                      </label>
                    </div>
                    <div className="payload">
                      <input
                        hidden
                        type="file"
                        accept=".txt,.json,.jsonl,.ndjson"
                        ref={file}
                        onChange={loadFile}
                      />
                      <div className="tdactions composeInfo">
                        <button className="secondary" disabled={loading} onClick={() => file.current.click()}>
                          <Upload />
                          导入文件
                        </button>
                        <span>
                          {total} 条 · {bytes.toLocaleString()} B
                        </span>
                        <div className="space" />
                        <button disabled={!q.value || loading} onClick={() => edit({ value: '' })}>
                          清空
                        </button>
                      </div>
                      <label>
                        消息内容
                        <textarea
                          rows="10"
                          maxLength={262144}
                          disabled={loading}
                          spellCheck="false"
                          value={q.value}
                          onChange={(e) => edit({ value: e.target.value })}
                        />
                      </label>
                      <p>导入 UTF-8 文件将替换正文。批量共用 Key、Headers 与分区策略，可能部分成功。</p>
                    </div>
                  </div>
                )}
                {error && (
                  <p role="alert" className="dberror">
                    {error}
                  </p>
                )}
                <button className="primary" disabled={loading} onClick={inspect}>
                  预览并核对
                </button>
              </>
            )}
          </section>
        )}
      </dialog>
    </>
  )
}
