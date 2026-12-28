import test from 'node:test'
import assert from 'node:assert/strict'
import { createToolSessions } from '../src/toolSessions.js'

function fake(hours) {
  let t = 0
  const pending = new Map()
  const service = createToolSessions({
    hours,
    now: () => t,
    schedule(fn, delay) {
      pending.set(fn, t + delay)
      return fn
    },
    cancel: (fn) => pending.delete(fn),
  })
  function advance(h, sleep = false) {
    t += h * 3600000
    if (!sleep)
      for (const [cb, end] of [...pending])
        if (end <= t) {
          pending.delete(cb)
          cb()
        }
  }
  const save = (id) => service.save(id, { secret: 'mock-' + id }, service.snapshot().generation[id])
  return { service, advance, save }
}
test('Each tool expires independently. Background snapshots never renew a lease', () => {
  const { service: s, advance, save } = fake()
  assert.equal(s.snapshot().hours, 8)
  for (const id of ['kafka', 'mongo', 'tdengine']) save(id)
  assert(!JSON.stringify(s.snapshot()).includes('mock-'))
  s.leave('kafka')
  advance(7)
  s.touch('mongo')
  save('tdengine')
  advance(1)
  assert.deepEqual(s.snapshot().active, ['mongo'])
  advance(7)
  assert.deepEqual(s.snapshot().active, [])
})
test('Sleep, logout and shortened lifetime discard credentials and invalidate old renders', () => {
  const { service: s, advance, save } = fake(24)
  save('mongo')
  advance(9)
  s.configure(8, 'mongo')
  assert.equal(s.get('mongo'), undefined)
  s.save('mongo', { secret: 'stale' }, 0)
  assert.equal(s.get('mongo'), undefined)
  save('tdengine')
  advance(9, true)
  assert.equal(s.get('tdengine'), undefined)
  s.touch('tdengine')
  assert.deepEqual(s.snapshot().active, [])
  save('kafka')
  s.clear()
  assert.equal(s.get('kafka'), undefined)
})
test('Opt-out clears inactive tools immediately and current tool on leave', () => {
  const { service: s, save } = fake(72)
  save('kafka')
  save('mongo')
  s.configure(0, 'mongo')
  assert.deepEqual(s.snapshot().active, ['mongo'])
  s.leave('mongo')
  assert.deepEqual(s.snapshot().active, [])
  s.configure(999, 'mongo')
  assert.equal(s.snapshot().hours, 0)
})
