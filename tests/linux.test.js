import test from 'node:test'
import assert from 'node:assert/strict'
import { handler, home, isHome } from '../desktop/linux-protocol.mjs'
import { resolve, join } from 'node:path'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'

test('Linux desktop serves bundled files only, with a private origin', async () => {
  const handle = handler(resolve('public'), {})
  assert(isHome(home + '#kafka'))
  assert(!isHome('https://desktop/index.html#kafka'))
  const icon = await handle(new Request(new URL('/icon-192.png', home)))
  assert.equal(icon.status, 200)
  assert.equal(icon.headers.get('content-type'), 'image/png')
  for (const path of [
    'taotao://remote/icon-192.png',
    'taotao://desktop/../server/kafka.mjs',
    'taotao://desktop/%2fetc%2fpasswd',
    'file:///etc/passwd',
    'taotao://desktop/.env.kafka.local',
  ]) {
    assert((await handle(new Request(path))).status >= 400)
  }
})
test('Linux protocol requires an in-app request marker and returns no credentials', async () => {
  const handle = handler(resolve('public'), {
    TAOTAO_KAFKA_BROKERS: 'broker.test:9092',
    TAOTAO_KAFKA_PASSWORD: 'not-public',
  })
  const send = (method, payload = {}, marker = method) =>
    handle(
      new Request(new URL('/api/kafka/' + method, home), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TaoTao': marker },
        body: JSON.stringify(payload),
      }),
    )
  assert.equal((await send('profiles', {}, 'wrong')).status, 403)
  const profiles = await send('profiles')
  assert.equal(profiles.status, 200)
  assert(!(await profiles.text()).includes('not-public'))
  assert.equal((await send('messages')).status, 400)
  assert.equal((await send('produce')).status, 400)
  const response = await handle(
    new Request(new URL('/api/studio', home), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-TaoTao': 'create' },
      body: '{}',
    }),
  )
  assert.equal(response.status, 400)
})

test('Electron serves media ranges and poster MIME types without requiring a personal video', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'taotao-range-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeFile(join(dir, 'sample.mp4'), Buffer.from('000000146674797069736f6d0000000069736f6d', 'hex'))
  await writeFile(join(dir, 'sample.jpg'), Buffer.from('ffd8ffd9', 'hex'))
  const handle = handler(dir, {})
  const read = (range) => handle(new Request(new URL('/sample.mp4', home), { headers: { range } }))
  const part = await read('bytes=4-7')
  assert.equal(part.status, 206)
  assert.equal(part.headers.get('content-type'), 'video/mp4')
  assert.match(part.headers.get('content-range'), /^bytes 4-7\/\d+$/)
  assert.equal(await part.text(), 'ftyp')
  assert.equal((await read('bytes=999999999-')).status, 416)
  assert.equal(
    (await handle(new Request(new URL('/sample.jpg', home)))).headers.get('content-type'),
    'image/jpeg',
  )
})
