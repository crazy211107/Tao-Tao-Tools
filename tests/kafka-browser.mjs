import assert from 'node:assert/strict'

export async function kafkaSmoke(p, url) {
  let requests = 0
  // Deliberately reject all reads in this test. Never contact a configured broker.
  await p.route('**/api/kafka/{snapshot,messages}', async (route) => {
    requests++
    await route.fulfill({ status: 403, json: { error: '认证失败' } })
  })
  await p.goto(url + '#kafka?idea=1')
  await p.locator('.ksetup button[value=once]:enabled').waitFor()
  const data = p.locator('.ktable,.topicList,.mList,.studioButton,.signal.online')
  assert.equal(await data.count(), 0)
  assert.equal(requests, 0)
  await p.locator('.newConn').click()
  const form = p.locator('.connections form')
  await form.locator('input').nth(0).fill('Team')
  await form.locator('input').nth(1).fill('broker.test:9092')
  await form.locator('select').selectOption('plain')
  await form.locator('.tls input').first().uncheck()
  await form.locator('.plainRisk input').check()
  await form.locator('input').nth(1).fill('other.test:9092')
  assert(!(await form.locator('.plainRisk input').isChecked()))
  await form.locator('select').selectOption('scram-sha-256')
  await form.locator('input[type=text]').last().fill('operator')
  await form.locator('input[type=password]').fill('TestOnly299')
  await form.locator('button[value=save]').click()
  assert(!(await p.evaluate(() => JSON.stringify(localStorage))).includes('TestOnly299'))
  assert.equal(requests, 0)
  await p.locator('.profile .pickProfile').last().click()
  await form.locator('input[type=text]').last().fill('operator')
  await form.locator('input[type=password]').fill('TestOnly299')
  await form.locator('button[value=once]').click()
  await p.locator('.ksetup [role=alert]').waitFor()
  assert.equal(requests, 1)
  assert.equal(await data.count(), 0)
  assert.equal(await form.locator('input[type=password]').inputValue(), '')
  await p.locator('.profile .icon').last().click()
  await p.locator('.profile .link').last().click()
  for (const width of [320, 375, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 850 })
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow ' + width)
  }
  console.log('Kafka: explicit connection, save/delete, failure, mobile passed')
}
