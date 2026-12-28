import test from 'node:test'
import assert from 'node:assert/strict'
import { lock, unlock } from '../src/locker.js'
test('Encrypted record requires correct passphrase, identity, transport and untouched ciphertext', async () => {
  const pair = { user: 'sample-user', password: 'dummy-secret' },
    pass = 'test only pass'
  const p = { id: 'user-x', brokers: 'broker.test:9032', name: 'test', tls: true, mechanism: 'plain' }
  const sealed = await lock(p, pair, pass)
  assert.equal(JSON.stringify(sealed).includes(pair.user), false)
  assert.deepEqual(await unlock({ ...p, sealed }, pass), pair)
  await assert.rejects(unlock({ ...p, sealed }, 'test only wrong'))
  for (const mutation of [
    { tls: false },
    { id: 'user-y' },
    { brokers: 'broker.test:9033' },
    { address: 'https://td.test:6041' },
    { mechanism: 'none' },
    { sealed: { ...sealed, data: (sealed.data[0] === 'b' ? 'a' : 'b') + sealed.data.slice(1) } },
  ])
    await assert.rejects(unlock({ ...p, sealed, ...mutation }, pass))
})
