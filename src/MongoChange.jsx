import React, { useState, useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { processFile } from './mongoWorker'
export const actions = {
  createDatabase: '新建数据库',
  dropDatabase: '删除数据库',
  create: '新建集合',
  dropCollection: '删除集合',
  insert: '新增文档',
  patch: '更新字段',
  delete: '删除文档',
  patchMany: '批量修改',
  deleteMany: '批量删除',
  import: '批量导入',
  createIndex: '创建索引',
  dropIndex: '删除索引',
}
const notes = {
  dropDatabase: '整个数据库及全部集合、文档和索引将永久删除。筛选和勾选无法缩小范围。',
  dropCollection: '整个集合及全部文档和索引将永久删除。筛选和勾选无法缩小范围。',
  createDatabase: '通过创建首个集合建立数据库。请确保拥有查看同名库及建库权限。',
  import: '按文件顺序插入，遇错即停。已写入的记录不会自动回滚。CSV 按文本读入。',
  patch: '仅填要更新的顶层字段。$set 会覆盖同名嵌套对象，不能更改 _id。',
  patchMany: '仅更新勾选的 _id。$set 会整体覆盖同名嵌套对象，无法自动回滚。',
  delete: '永久删除所选 _id 对应的文档。',
  deleteMany: '永久删除所有勾选的 _id 对应的文档，无法自动回滚。',
  createIndex: '索引构建会占用资源。唯一索引会限制后续写入。',
  dropIndex: '移除索引可能降低查询性能，删除唯一索引也会解除唯一约束。',
}
const pretty = (x) => JSON.stringify(x, null, 2)
export function Change({ operation: op, database, collection, connection, row, selected, api, close, done }) {
  const dialog = useRef(),
    running = useRef(false)
  const [db, setDb] = useState(op === 'createDatabase' ? '' : database),
    [name, setName] = useState(['create', 'createDatabase'].includes(op) ? '' : collection)
  const [doc, setDoc] = useState('{}'),
    [file, pick] = useState(null),
    [idx, index] = useState(op === 'dropIndex' ? row.name : ''),
    [keys, setKeys] = useState('{"createdAt":-1}'),
    [unique, setUnique] = useState(false),
    [sparse, setSparse] = useState(false)
  const [review, setReview] = useState(null),
    [confirm, type] = useState(''),
    [ack, agree] = useState(false),
    [busy, setBusy] = useState(''),
    [error, warn] = useState('')
  const single = ['patch', 'delete'].includes(op),
    many = ['patchMany', 'deleteMany'].includes(op),
    document = ['insert', 'patch', 'patchMany'].includes(op)
  const danger = /^(drop|delete)/.test(op)
  useEffect(() => {
    dialog.current.showModal()
  }, [])
  function reset() {
    setReview(null)
    type('')
    agree(false)
    warn('')
  }
  async function act() {
    if (running.current) return
    running.current = true
    warn('')
    let total = 0
    try {
      if (!review) {
        setBusy('正在校验')
        const base = { operation: op, connection, database: db.trim(), collection: name.trim(), write: true }
        if (single) base.id = JSON.stringify({ _id: row._id })
        if (many) base.ids = JSON.stringify(selected.map((x) => x._id))
        if (document) base.document = doc
        if (op === 'createIndex') Object.assign(base, { index: idx.trim(), keys, unique, sparse })
        if (op === 'dropIndex') base.index = idx
        if (op === 'import' && !file) throw Error('请先选择文件')
        const batch = op === 'import' ? await processFile({ file }) : null
        const requests = batch ? batch.chunks.map((document) => ({ ...base, document })) : [base]
        const steps = []
        for (const body of requests) {
          const p = await api({ ...body, phase: 'preview' })
          if (!p.preview || !p.ticket || p.operation !== op || !p.target) throw Error('预览失败，请更新本机服务')
          steps.push({ body, ...p })
        }
        setReview({ steps, target: steps[0].target, count: batch?.count ?? steps[0].count, sample: batch?.sample })
        dialog.current.scrollTop = 0
      } else {
        if (!ack || confirm !== review.target) return
        let result
        for (const [i, s] of review.steps.entries()) {
          setBusy('正在提交 ' + (i + 1) + ' / ' + review.steps.length)
          result = await api({ ...s.body, phase: 'commit', ticket: s.ticket, confirm, ack })
          total += result.affected ?? 0
        }
        done(
          review.steps[0].body,
          result.affected != null
            ? ' · ' +
                (result.matched != null ? '匹配 ' + result.matched + ' 条，' : '') +
                '实际变更 ' +
                total +
                ' 条'
            : '',
        )
      }
    } catch (e) {
      if (review) reset()
      warn(
        (review ? (total ? '已确认写入 ' + total + ' 条。' : '') + '提交未全部确认，请刷新核对后再操作。' : '') +
          e.message,
      )
    } finally {
      running.current = false
      setBusy('')
    }
  }
  return (
    <dialog
      className="mgModal"
      ref={dialog}
      aria-label={actions[op]}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="mgHead">
        <h3>{actions[op]}</h3>
        <button aria-label="取消" disabled={!!busy} onClick={close}>
          <X />
        </button>
      </div>
      <strong>
        {review ? '02　最终确认' : '01　准备与核对'} · {connection.host}
      </strong>
      <p>
        {connection.name} {database && op !== 'createDatabase' ? ' / ' + database : ''}{' '}
        {name && op !== 'dropDatabase' ? ' / ' + name : ''}
      </p>
      {notes[op] && <div className={danger ? 'mgAlert' : 'mgNote'}>{notes[op]}</div>}
      <fieldset disabled={!!busy}>
        {!review ? (
          <>
            {op === 'createDatabase' && (
              <label>
                数据库名称
                <input className="field" value={db} onChange={(e) => setDb(e.target.value)} />
              </label>
            )}
            {['createDatabase', 'create'].includes(op) && (
              <label>
                {op === 'createDatabase' ? '首个集合' : '集合名称'}
                <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            {op === 'import' && (
              <label>
                UTF-8 · JSON 数组、JSONL 或 CSV，最多 4 MB / 5000 条
                <input
                  className="field"
                  type="file"
                  accept=".json,.jsonl,.ndjson,.csv"
                  onChange={(e) => pick(e.target.files[0])}
                />
              </label>
            )}
            {op === 'createIndex' && (
              <>
                <label>
                  索引名称
                  <input className="field" value={idx} onChange={(e) => index(e.target.value)} />
                </label>
                <label>
                  索引键 · 1 升序，-1 降序
                  <textarea className="field" rows={3} value={keys} onChange={(e) => setKeys(e.target.value)} />
                </label>
                <div className="mgLine">
                  <label>
                    <input type="checkbox" checked={unique} onChange={(e) => setUnique(e.target.checked)} />
                    唯一
                  </label>
                  <label>
                    <input type="checkbox" checked={sparse} onChange={(e) => setSparse(e.target.checked)} />
                    稀疏
                  </label>
                </div>
              </>
            )}
            {document && (
              <label>
                文档内容 · Extended JSON
                <textarea
                  className="field"
                  rows={6}
                  spellCheck={false}
                  value={doc}
                  onChange={(e) => setDoc(e.target.value)}
                />
              </label>
            )}
          </>
        ) : (
          <>
            <b>
              {actions[op]} · {review.count === null ? '整个目标' : review.count + ' 项'}
            </b>
            {review.sample && (
              <>
                <p>{file.name} · 前 3 条预览</p>
                <pre>{pretty(review.sample)}</pre>
              </>
            )}
            {document && <pre>{doc}</pre>}
            {op === 'createIndex' && (
              <pre>
                {keys} · {unique ? '唯一' : '非唯一'} · {sparse ? '稀疏' : '非稀疏'}
              </pre>
            )}
          </>
        )}
        {(single || op === 'dropIndex') && <pre>{pretty(row)}</pre>}
        {many && (
          <details open>
            <summary>核对 {selected.length} 个 _id</summary>
            <pre>{pretty(selected.map((x) => x._id))}</pre>
          </details>
        )}
        {review && (
          <>
            <label>
              输入 <b>{review.target}</b> 确认目标（两分钟内有效）
              <input
                aria-label="确认目标"
                className="field"
                autoComplete="off"
                value={confirm}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <label>
              <input type="checkbox" checked={ack} onChange={(e) => agree(e.target.checked)} />{' '}
              我已核对服务器和操作范围，了解变更风险
            </label>
          </>
        )}
        {error && (
          <div role="alert" className="mgAlert">
            {error}
          </div>
        )}
        <div className="mgLine mgActions">
          <button onClick={review ? reset : close}>{review ? '返回修改' : '取消操作'}</button>
          {review ? (
            <button
              key="commit"
              className={danger ? 'mgDanger' : 'mgPrimary'}
              disabled={!ack || confirm !== review.target}
              onClick={act}
            >
              {busy || '确认' + actions[op]}
            </button>
          ) : (
            <button key="preview" className="mgPrimary" onClick={act}>
              {busy || '预览变更'}
            </button>
          )}
        </div>
      </fieldset>
    </dialog>
  )
}
