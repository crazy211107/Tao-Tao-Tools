import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'

// Isolated WebView protocol double. No connection request can leave this page.
export async function savedLoginSmoke(p, url, snap = async () => {}, native = true) {
  const base = native ? 'https://taotao.invalid/index.html' : url
  const seen = [],
    errors = [],
    keys = new Map(),
    user = 'QA-reader',
    password = 'only-a-test-42',
    phrase = 'local-test-passphrase'
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(8000)
  const respond = (path, body) => {
    const op = body.operation || path.split('/').pop()
    if (path === '/api/locker') {
      assert(!JSON.stringify(body).includes(password))
      if (op === 'available') return { available: true }
      if (op === 'create') {
        const wrapped = randomBytes(36).toString('base64'),
          key = randomBytes(32).toString('base64')
        keys.set(wrapped, key)
        return { key, wrapped }
      }
      if (op === 'open') return { key: keys.get(body.wrapped) }
      throw Error('Unknown operation')
    }
    if (op === 'profiles') return { profiles: [] }
    if (op === 'defaults') return { address: '' }
    if (!['snapshot', 'connect'].includes(op)) throw Error('Unexpected operation')
    const pair = body.connection || body
    assert.equal(pair.user, user)
    assert.equal(pair.password, password)
    assert(!JSON.stringify(body).includes(phrase))
    if (pair.address?.startsWith('http:')) assert.equal(pair.confirmed, pair.address)
    if (pair.tls === false) assert.equal(pair.plainTarget, pair.brokers)
    seen.push(op)
    return op === 'connect'
      ? { rows: [] }
      : { cluster: { clusterId: 'QA', brokers: [] }, topics: [], groups: [], rows: [] }
  }
  if (native) {
    await p.exposeFunction('testBridge', ({ id, path, body }) =>
      JSON.stringify({ id, status: 200, body: JSON.stringify(respond(path, JSON.parse(body))) }),
    )
    await p.addInitScript(() => {
      const target = new EventTarget()
      target.postMessage = async (s) => {
        const data = await window.testBridge(JSON.parse(s))
        target.dispatchEvent(new MessageEvent('message', { data }))
      }
      window.chrome.webview = target
    })
  }
  await p.route('**/*', async (route) => {
    const req = route.request(),
      u = new URL(req.url())
    if (u.origin !== new URL(base).origin) return route.abort()
    if (u.pathname.startsWith('/api/'))
      return native ? route.abort() : route.fulfill({ json: respond(u.pathname, req.postDataJSON()) })
    if (!native) return route.continue()
    if (!/^\/(assets\/)?[\w.-]+$/.test(u.pathname)) return route.abort()
    return route.fulfill({ path: resolve('dist', u.pathname.slice(1)) })
  })
  for (const id of ['tdengine', 'kafka']) {
    const k = id === 'kafka',
      key = k ? 'tao:kafka:connections' : 'tao:td:connections'
    const at = (s) => p.locator(s)
    await p.goto(base + '#' + id)
    const form = at(k ? '.ksetup form' : '.tdgrid form'),
      inputs = form.locator(k ? '.kinputs input:not([type=checkbox])' : '.tdfields input')
    const loaded = at(k ? '.signal.online' : '.tdwork')
    const pick = at(k ? '.pickProfile' : '.tdprofile button:first-child').first()
    await form.locator('[value=test]:enabled').waitFor()
    if (k) await form.locator('select').selectOption('plain')
    await inputs.nth(0).fill('Test ' + id)
    await inputs.nth(1).fill(k ? 'mock.test:9092' : 'https://db.test:6041')
    await inputs.nth(2).fill(user)
    await inputs.nth(3).fill(password)
    const before = seen.length
    await form.locator('[value=test]').click()
    await form.locator('.tested').waitFor()
    assert.equal(seen.length, before + 1)
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), null)
    await form.locator('[data-remember=secret]').check()
    if (!native) {
      for (const input of await form.locator('[data-lock]').all()) await input.fill(phrase)
    } else {
      await form.locator('[data-remember=auto]:enabled').check()
    }
    await snap('49-' + (native ? 'app-' : 'web-') + id)
    await p.setViewportSize({ width: 375, height: 860 })
    await snap('49-mobile-' + (native ? 'app-' : 'web-') + id)
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await p.setViewportSize({ width: 1440, height: 920 })
    await form.locator('[value=save]').click()
    await pick.waitFor()
    const storage = await p.evaluate(() => JSON.stringify(localStorage))
    for (const v of [user, password, phrase]) assert(!storage.includes(v))
    assert.equal(seen.length, before + 1)
    await p.reload({ waitUntil: 'domcontentloaded' })
    await pick.click()
    if (!native) {
      await at('.toFill .sealButton').click()
      await at('.keyDialog[open] input').fill(phrase)
      await at('.keyDialog[open] .primary').click()
    }
    await p.waitForFunction(() => document.querySelector('input[type=password]')?.value.length > 0)
    assert.equal(await inputs.nth(3).inputValue(), password)
    await inputs.nth(1).fill(k ? 'other.test:9092' : 'https://other.test')
    assert.equal(await inputs.nth(3).inputValue(), '')
    if (native) {
      await pick.dblclick()
      await loaded.waitFor()
      assert.equal(seen.length, before + 2)
      await p.goto(base + '#all')
      await at('.onlyLocal').waitFor()
      await p.reload({ waitUntil: 'domcontentloaded' })
      await loaded.waitFor()
      assert.equal(seen.length, before + 3)
      await p.reload({ waitUntil: 'domcontentloaded' })
      await pick.click()
      await form.locator('[data-remember=auto]:enabled').uncheck()
      await form.locator('[value=save]').click()
      await p.waitForFunction(() => !localStorage.getItem('tao:desktop-startup'))
      await pick.click()
      if (k) await form.locator('.tls input').first().uncheck()
      else await inputs.nth(1).fill('http://db.test:6041')
      assert(await form.locator('[data-remember=auto]').isDisabled())
      assert.equal(await inputs.nth(3).inputValue(), '')
      await inputs.nth(2).fill(user)
      await inputs.nth(3).fill(password)
      await form.locator('[data-remember=secret]').check()
      p.once('dialog', (d) => d.accept())
      await form.locator('[value=save]').click()
      await p.waitForFunction(
        (k) =>
          JSON.parse(localStorage.getItem(k))[0].sealed?.auto === false &&
          (k.includes('kafka')
            ? !JSON.parse(localStorage.getItem(k))[0].tls
            : JSON.parse(localStorage.getItem(k))[0].address.startsWith('http:')),
        key,
      )
      const count = seen.length
      const dialog = p.waitForEvent('dialog').then((d) => d.dismiss())
      await pick.dblclick()
      await dialog
      assert.equal(seen.length, count)
      const confirm = p.waitForEvent('dialog').then((d) => d.accept())
      await pick.dblclick()
      await confirm
      await loaded.waitFor()
      assert.equal(seen.length, count + 1)
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    native
      ? 'System login, auto-connect, encrypted storage, target changes and double-click passed'
      : 'Passphrase save at connection time, reload and unlock passed',
  )
}
