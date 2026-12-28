import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { dispatcher } from '../desktop/backend.mjs'
test('Desktop bridge shares Kafka validation without disclosing credentials or performing automatic reads', async () => {
  const replies = []
  const run = dispatcher(
    {
      TAOTAO_KAFKA_BROKERS: 'broker.test:9092',
      TAOTAO_KAFKA_PASSWORD: 'hidden',
      TAOTAO_KAFKA_QUICK_ADDRESS: 'broker.test:9092',
    },
    (r) => replies.push(r),
  )
  const send = async (path, body = '{}') => {
    const id = randomUUID()
    await run({ id, path, body })
    const r = replies.pop()
    assert.equal(r.id, id)
    return r
  }
  const res = await send('/api/kafka/profiles')
  assert.equal(res.status, 200)
  assert.equal(JSON.parse(res.body).profiles.length, 1)
  assert(!res.body.includes('hidden'))
  assert.equal((await send('/api/kafka/snapshot', JSON.stringify({ connection: {} }))).status, 400)
  assert.equal((await send('/api/kafka/messages')).status, 400)
  assert.equal((await send('/api/studio')).status, 400)
  assert.equal((await send('/api/kafka/produce')).status, 400)
  assert.equal((await send('/api/kafka/profiles', 'a'.repeat(26001))).status, 400)
  await run({ id: 'unsafe', path: '/api/kafka/profiles', body: '{}' })
  assert.equal(replies.length, 0)
})
