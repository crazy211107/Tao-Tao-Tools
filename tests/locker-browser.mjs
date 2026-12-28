import assert from 'node:assert/strict'
export async function lockerSmoke(p, url, snap = async () => {}) {
  p.setDefaultTimeout(5500)
  const pass = 'sample test 1234',
    secret = 'fake-user-secret',
    user = 'fake-account-name'
  const errors = [],
    requests = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route('**/api/**', async (r) => {
    const info = r.request().postDataJSON()
    const op = info.operation || r.request().url().split('/').pop()
    requests.push(op)
    assert(!JSON.stringify(info).includes(pass))
    const reply = {
      profiles: { profiles: [] },
      defaults: { address: '' },
      connect: { rows: [] },
      snapshot: { cluster: { clusterId: 'test', brokers: [] }, topics: [], groups: [], rows: [] },
    }[op]
    if (!reply) return r.abort()
    return r.fulfill({ json: reply })
  })
  const at = (s) => p.locator(s)
  assert.equal(await at('.jump-create,.jump-canvas,.jump-library').count(), 0)
  const width = async (width) => {
    await p.setViewportSize({ width, height: 880 })
    await p.waitForTimeout(120)
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'overflow at ' + width)
  }
  await width(375)
  await snap('46-mobile')
  await width(1440)
  for (const id of ['tdengine', 'kafka']) {
    const k = id === 'kafka'
    await p.goto(url + '#' + id)
    const form = at(k ? '.ksetup form' : '.tdgrid form')
    const inputs = form.locator(k ? '.kinputs input:not([type=checkbox])' : '.tdfields input')
    const submit = form.locator(k ? 'button[value=once]:enabled' : 'button[value=connect]:enabled')
    await submit.waitFor()
    await at('.readGuide').click()
    await at('.dataGuide[open]').waitFor()
    await p.keyboard.press('Escape')
    if (k) await form.locator('select').selectOption('plain')
    await inputs.nth(0).fill('QA')
    await inputs.nth(1).fill(k ? 'mock.test:9092' : 'https://td.test:6041')
    await inputs.nth(2).fill(user)
    await inputs.nth(3).fill(secret)
    await submit.click()
    await at('.canSave .sealButton').click()
    const box = at('.keyDialog[open]')
    await box.locator('input').first().fill(pass)
    await box.locator('input').last().fill(pass)
    await box.locator('button.primary').click()
    await p.waitForFunction(() => Object.values(localStorage).some((x) => x.includes('"sealed"')))
    await box.waitFor({ state: 'hidden' })
    const storage = await p.evaluate(() => JSON.stringify(localStorage))
    for (const t of [pass, user, secret]) assert(!storage.includes(t))
    await p.reload({ waitUntil: 'networkidle' })
    await at(k ? '.pickProfile' : '.tdprofile button:first-child')
      .first()
      .click()
    await at('.toFill .sealButton').waitFor()
    await snap('45-' + id)
    await width(375)
    await at('.toFill .sealButton').click()
    await box.locator('input').fill('incorrect')
    await box.locator('.primary').click()
    await box.locator('[role=alert]').waitFor()
    await box.locator('input').fill(pass)
    await box.locator('.primary').click()
    await box.waitFor({ state: 'hidden' })
    assert.equal(await inputs.nth(2).inputValue(), user)
    assert.equal(await inputs.nth(3).inputValue(), secret)
    await inputs.nth(1).fill(k ? 'other.test:9092' : 'https://other.test')
    assert.equal(await inputs.nth(3).inputValue(), '')
    assert.equal(await at('.toFill .sealButton').count(), 0)
    await width(1440)
    await at(k ? '.pickProfile' : '.tdprofile button:first-child')
      .first()
      .click()
    await at('.forgetKey').click()
    await box.locator('.primary').click()
    await at('.forgetKey').waitFor({ state: 'hidden' })
    assert(!(await p.evaluate(() => Object.values(localStorage).some((x) => x.includes('"sealed"')))))
  }
  assert.equal(requests.filter((x) => x === 'connect' || x === 'snapshot').length, 2)
  assert.deepEqual(errors, [])
  console.log('Encrypted TDengine & Kafka store/reload/wrong passphrase/recovery/target change/forget passed')
}
