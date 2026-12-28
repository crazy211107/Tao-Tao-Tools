import React, { useState } from 'react'
import { ChartNoAxesCombined } from 'lucide-react'
export default function TDTrend({ data }) {
  const [index, pick] = useState(-1),
    [position, seek] = useState(0)
  if (data.rows.length < 2) return null
  const cols = data.columns.map((_, i) => i).filter((i) => data.rows.some((r) => Number.isFinite(r[i])))
  if (!cols.length) return null
  const i = cols.includes(index) ? index : cols.at(-1)
  const values = data.rows.map((r) => r[i]),
    numbers = values.filter(Number.isFinite)
  const low = Math.min(...numbers),
    high = Math.max(...numbers)
  const x = (k) => (k * 800) / (values.length - 1),
    y = (n) => (high === low ? 60 : 110 - (100 * (n - low)) / (high - low))
  const line = values
    .map((n, k) => (Number.isFinite(n) ? (Number.isFinite(values[k - 1]) ? 'L' : 'M') + x(k) + ' ' + y(n) : ''))
    .join(' ')
  return (
    <details className="tdtrend">
      <summary>
        <ChartNoAxesCombined />
        趋势分析 · 按结果行顺序
      </summary>
      <div className="tdactions">
        <select aria-label="分析列" value={i} onChange={(e) => pick(+e.target.value)}>
          {cols.map((j) => (
            <option key={j} value={j}>
              {data.columns[j]}
            </option>
          ))}
        </select>
        最低 {low}　最高 {high}
        <div className="space" />第 {position + 1} 行 · {String(values[position] ?? 'NULL')}
      </div>
      <svg
        viewBox="-6 0 812 120"
        preserveAspectRatio="none"
        aria-hidden="true"
        onPointerMove={(e) => {
          let b = e.currentTarget.getBoundingClientRect()
          seek(
            Math.max(
              0,
              Math.min(values.length - 1, Math.round(((e.clientX - b.left) / b.width) * (values.length - 1))),
            ),
          )
        }}
      >
        {[10, 60, 110].map((a) => (
          <path key={a} d={'M0 ' + a + ' h800'} stroke="#b0d3cb" opacity=".25" />
        ))}
        <path d={line} stroke="#75e4c6" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />
        <path d={'M' + x(position) + ' 0v120'} stroke="#ffaf70" strokeDasharray="4 3" />
        {Number.isFinite(values[position]) && (
          <circle cx={x(position)} cy={y(values[position])} r="5" fill="#ffaf70" />
        )}
      </svg>
      <input
        type="range"
        aria-label="查看结果行"
        min="0"
        max={values.length - 1}
        value={position}
        onChange={(e) => seek(+e.target.value)}
      />
    </details>
  )
}
