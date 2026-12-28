import React, { useMemo, useState } from 'react'
import { ListFilter, Plus, X } from 'lucide-react'
import { ops, types, buildFilter, fieldHints } from './mongoTools'

const blank = () => ({ field: '', op: 'eq', type: 'text', value: '', end: '', ignore: false })
const options = (map) =>
  Object.entries(map).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ))
export function MongoFilter({ memory, scope, docs, apply, busy, current }) {
  const hints = useMemo(() => fieldHints(docs), [docs])
  const draft = memory.current?.scope === scope ? memory.current : null
  const [rows, set] = useState(draft?.rows ?? [blank()]),
    [logic, join] = useState(draft?.logic ?? 'and')
  React.useLayoutEffect(() => {
    memory.current = { scope, rows, logic }
  })
  let preview, error
  try {
    preview = JSON.stringify(buildFilter(rows, logic))
  } catch (e) {
    error = e.message
  }
  function update(i, diff) {
    set(rows.map((r, j) => (i === j ? { ...r, ...diff } : r)))
  }
  return (
    <details className="mgFilter">
      <summary>
        <ListFilter /> 可视化筛选 <small>组合条件 · {rows.length} 条</small>
      </summary>
      <div className="mgLine">
        <select aria-label="条件关系" value={logic} onChange={(e) => join(e.target.value)}>
          <option value="and">全部满足 AND</option>
          <option value="or">任一满足 OR</option>
        </select>
        <button disabled={rows.length >= 20} onClick={() => set([...rows, blank()])}>
          <Plus />
          添加条件
        </button>
        <button
          disabled={busy}
          onClick={() => {
            set([blank()])
            join('and')
            apply('{}')
          }}
        >
          清空筛选
        </button>
      </div>
      <datalist id="mgFields">
        {[...hints].map(([key, t]) => (
          <option key={key} value={key}>
            {types[t]}
          </option>
        ))}
      </datalist>
      {rows.map((r, i) => {
        const regex = ['contains', 'prefix', 'suffix'].includes(r.op),
          noValue = ['exists', 'missing', 'null'].includes(r.op)
        const props = (k) => ({
          className: 'field',
          value: r[k],
          onChange: (e) => update(i, { [k]: e.target.value }),
        })
        return (
          <div key={i} className="mgRule">
            <input
              className="field"
              list="mgFields"
              aria-label="字段路径"
              placeholder="字段或嵌套路径"
              value={r.field}
              onChange={(e) => update(i, { field: e.target.value, type: hints.get(e.target.value) || r.type })}
            />
            <select aria-label="比较方式" {...props('op')}>
              {options(ops)}
            </select>
            {!noValue && !regex && (
              <select aria-label="值类型" {...props('type')}>
                {options(types)}
              </select>
            )}
            {!noValue && (
              <div className="mgValues">
                {r.type === 'bool' && !regex && !['in', 'nin'].includes(r.op) ? (
                  <select aria-label="筛选值" {...props('value')}>
                    <option value="">请选择</option>
                    <option>true</option>
                    <option>false</option>
                  </select>
                ) : (
                  <input
                    aria-label="筛选值"
                    placeholder={
                      ['in', 'nin'].includes(r.op) ? '逗号分隔' : r.type === 'date' ? 'ISO 日期或时间' : '输入值'
                    }
                    {...props('value')}
                  />
                )}
                {r.op === 'between' && <input aria-label="上限" placeholder="上限" {...props('end')} />}
              </div>
            )}
            {regex && (
              <label>
                <input
                  type="checkbox"
                  checked={r.ignore}
                  onChange={(e) => update(i, { ignore: e.target.checked })}
                />
                忽略大小写
              </label>
            )}
            <button
              aria-label="删除条件"
              onClick={() => set(rows.length === 1 ? [blank()] : rows.filter((_, j) => i !== j))}
            >
              <X />
            </button>
          </div>
        )
      })}
      <div className="mgLine">
        <code>{error || preview}</code>
        <button className="mgPrimary" disabled={busy || !!error} onClick={() => apply(preview)}>
          应用筛选
        </button>
      </div>
      <small>{current === preview ? '与下方条件一致' : '应用时替换下方 Filter，并从第一页重新查询。'}</small>
    </details>
  )
}
