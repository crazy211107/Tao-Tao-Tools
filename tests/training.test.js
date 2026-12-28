import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { offlineTool, search, directory } from '../src/catalog.js'

const examples = readFileSync(new URL('../scripts/kafka-consume.html', import.meta.url), 'utf8')
test('离线手册包含消息导出、筛选与后台进程管理', () => {
  assert.ok(search(directory, '云化开发手册').some((t) => t.id === 'training' && offlineTool(t)))
  const ids = [...examples.matchAll(/<h3 id="s(\d+)"/g)].map((m) => Number(m[1]))
  assert.deepEqual(ids, [14, 15, 16, 17, 18, 19, 20, 21, 22, 23])
  for (const part of [
    '-p 2 -o 12345',
    '--from 7/27-15:00',
    '--line-buffered',
    './filter-01/consumer.pid',
    '/proc/$pid/fd/2 -ef',
    'kill -TERM "$pid"',
  ])
    assert.ok(examples.includes(part), part)
  assert.doesNotMatch(examples, /<script|onerror=|javascript:/i)
})
