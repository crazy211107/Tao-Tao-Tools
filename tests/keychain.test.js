import test from 'node:test'
import assert from 'node:assert/strict'
import { systemLock, systemUnlock, lock, unlock, envelope } from '../src/locker.js'
import { systemKey } from '../desktop/linux-protocol.mjs'

const pair = { user: 'sample-user', password: 'fake-password-only' }
const p = { id: 'user-qa', name: 'QA', brokers: 'broker.test:9092', mechanism: 'plain', tls: true }
const td = { name: 'Test', address: 'https://td.test' }
const mock = {
  isAsyncEncryptionAvailable: async () => true,
  getSelectedStorageBackend: () => 'gnome_libsecret',
  encryptStringAsync: async (text) => Buffer.from(text),
  decryptStringAsync: async (buf) => ({ result: buf.toString() }),
}
const vault = (q) => systemKey(mock, q, 'linux')
test('Desktop key store rejects fallback backend and foreign payloads', async () => {
  const weak = { ...mock, getSelectedStorageBackend: () => 'basic_text' }
  assert.equal((await systemKey(weak, { operation: 'available' }, 'linux')).available, false)
  await assert.rejects(systemKey(weak, { operation: 'create' }, 'linux'))
  await assert.rejects(vault({ operation: 'open', wrapped: Buffer.from('unrelated app').toString('base64') }))
  await assert.rejects(vault({ operation: 'encrypt', key: 'chosen' }))
})
test('System envelopes authenticate destination, mechanism, auto flag, and remember mode', async () => {
  for (const profile of [p, td]) {
    const sealed = await systemLock(profile, pair, true, vault)
    assert.deepEqual(envelope(sealed), sealed)
    assert.deepEqual(await systemUnlock({ ...profile, sealed }, vault), pair)
    for (const v of Object.values(pair)) assert(!JSON.stringify(sealed).includes(v))
    for (const change of [
      { name: 'changed' },
      ...(profile.address
        ? [{ address: 'https://different.test' }]
        : [{ id: 'user-2' }, { tls: false }, { mechanism: 'none' }, { brokers: 'b.test:123' }]),
    ])
      await assert.rejects(systemUnlock({ ...profile, ...change, sealed }, vault))
    for (const changes of [{ auto: false }, { full: false }, { wrapped: 'aaaa' }, { data: 'AAAA' }])
      await assert.rejects(systemUnlock({ ...profile, sealed: { ...sealed, ...changes } }, vault))
    const userOnly = await systemLock(profile, { user: pair.user, password: '' }, false, vault)
    assert.equal((await systemUnlock({ ...profile, sealed: userOnly }, vault)).password, '')
    await assert.rejects(unlock({ ...profile, sealed }, '0123456789'))
  }
  for (const profile of [
    { ...p, tls: false },
    { ...td, address: 'http://td.test' },
  ])
    await assert.rejects(systemLock(profile, pair, true, vault))
})
test('Browser supports encrypted account only and old passphrase credentials', async () => {
  for (const password of [pair.password, '']) {
    const sealed = await lock(p, { ...pair, password }, 'passphrase-test')
    assert.equal(sealed.version, 1)
    assert.equal((await unlock({ ...p, sealed }, 'passphrase-test')).password, password)
    await assert.rejects(systemUnlock({ ...p, sealed }, vault))
  }
})
