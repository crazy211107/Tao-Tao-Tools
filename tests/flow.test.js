import test from 'node:test'
import assert from 'node:assert/strict'
import {
  affected,
  sanitize,
  createProject,
  plan,
  wire,
  link,
  localStep,
  execute,
  workerTask,
  templates,
  kinds,
} from '../src/flow/graph.js'
import { transform } from '../src/enhance.js'
test('Thirty tools, eight studio nodes, templates and viewport survive reimport', () => {
  assert.equal(kinds.length, 38)
  for (const [key] of [...templates, ['kit'], ['blank']]) {
    const doc = createProject(key)
    doc.viewport = { x: 20, y: -50, zoom: 0.8 }
    const copy = sanitize(JSON.parse(JSON.stringify(doc)))
    assert.notEqual(copy.id, doc.id)
    assert.deepEqual(copy.viewport, doc.viewport)
    assert.deepEqual(copy.edges, doc.edges)
    assert.equal(copy.final, doc.final)
    assert.equal(plan(copy).length, doc.nodes.length)
  }
})
test('Typed ports, cycles, downstream invalidation and connection replacement', () => {
  const d = createProject('kit'),
    [a, b, c, f, t] = d.nodes
  assert.throws(() => wire(d, link(c.id, b.id)), /类型/)
  assert.throws(() => wire(d, link(t.id, b.id)), /循环/)
  assert.deepEqual(
    plan(d, t.id).map((n) => n.kind),
    ['idea', 'colors', 'brief', 'json'],
  )
  assert.equal(affected(d, b.id).size, 6)
  const next = wire(d, link(a.id, t.id))
  assert.equal(next.edges.length, d.edges.length)
  assert.deepEqual(
    plan(next, t.id).map((n) => n.kind),
    ['idea', 'json'],
  )
  assert.throws(() => sanitize({ ...d, edges: d.edges.concat(d.edges[0]) }))
  assert.throws(() => sanitize({ ...d, nodes: [{ ...a, id: '__proto__' }] }))
  assert.throws(() => sanitize({ ...d, nodes: [{ ...a, kind: 'kafka' }] }))
})
test('Failure is isolated, cached predecessors are reused and HTML input is escaped', async () => {
  const doc = createProject('kit', '<script>alert(1)</script>')
  const run = async (n, i) => {
    const r = localStep(n, i)
    if (r) return r
    if (n.kind === 'poster') return { uri: 'data:image/png;base64,AAAA', title: i.in.text }
    const t = workerTask(n, i)
    return transform({ ...t, m: t.o.m })
  }
  const result = await execute(doc, null, run)
  assert.ok(Object.values(result).every((r) => r.done))
  assert.match(result[doc.final].text, /&lt;script&gt;/)
  assert.match(result[doc.nodes[4].id].text, /interface|type /)
  assert.throws(() => localStep(doc.nodes.at(-1), { image: { uri: 'javascript:alert(1)' } }))
  let count = 0
  await execute(
    doc,
    doc.final,
    (...args) => {
      count++
      return run(...args)
    },
    result,
  )
  assert.equal(count, 1)
  const failed = await execute(doc, null, (n, i) => (n.kind === 'poster' ? { error: 'failed' } : run(n, i)))
  assert.ok(failed[doc.final].error)
  assert.ok(failed[doc.nodes[4].id].done)
})
test('Imported settings cannot enable SQL execution or persist credentials', () => {
  for (const kind of ['hmac', 'sql']) {
    const d = createProject('print')
    const n = { ...d.nodes[0], kind, opts: { execute: true, other: 'SECRET' } }
    const safe = sanitize({ ...d, nodes: [n], edges: [] })
    const task = workerTask(safe.nodes[0], {})
    assert.equal(task.o.execute, false)
    assert.ok(!JSON.stringify(task).includes('SECRET'))
  }
})
