import assert from 'node:assert/strict'
// This test always intercepts every bridge request. No database or broker is contacted.
export async function dataSmoke(p, url, snap = async () => {}) {
  const faults = [],
    calls = []
  p.on('pageerror', (e) => faults.push(e.name))
  await p.route('**/api/**', async (r) => {
    const body = r.request().postDataJSON()
    const op = body.operation || r.request().url().split('/').pop()
    calls.push(op)
    const send = (json) => r.fulfill({ status: 200, json })
    if (op === 'defaults') return send({ address: 'http://td.test:6041' })
    const rows = {
      connect: [['qa_db']],
      stables: [['sensors']],
      tables: [['meter']],
      describe: [['ts', 'TIMESTAMP']],
      query: [
        [12, 34],
        [13, 38],
        [14, 25],
      ],
    }
    if (op === 'manage') {
      assert.equal(body.confirm, 'qa_db.readings')
      assert(!Object.hasOwn(body.plan, 'rows'))
      assert(body.preview.startsWith('CREATE STABLE'))
      return send({ target: body.confirm, ms: 5 })
    }
    if (rows[op]) return send({ columns: ['a', 'b'], rows: rows[op], ms: 2 })
    if (op === 'profiles') return send({ profiles: [] })
    if (op === 'snapshot')
      return send({
        cluster: { clusterId: 'qa', brokers: [{ nodeId: 1, host: 'test', port: 9092 }] },
        topic: 'topic-a',
        group: '',
        topics: ['topic-a'],
        groups: [],
        rows: [{ partition: 0, low: '0', high: '1', leader: 1, offset: '-1', isr: [1], replicas: [1] }],
      })
    if (op === 'write') {
      assert.equal(body.plan.confirm, body.plan.topic)
      return send(
        body.plan.action === 'expand'
          ? { partitions: 2 }
          : body.plan.action === 'create'
            ? { created: true, topic: body.plan.topic }
            : { count: 1, receipt: [{ partition: 0, baseOffset: '21' }] },
      )
    }
    await r.abort()
  })
  const width = async (w) => {
    await p.setViewportSize({ width: w, height: 870 })
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'overflow ' + w)
  }
  await p.goto(url + '#tdengine')
  await p.locator('.tdconnect:enabled').waitFor()
  await width(375)
  await snap('td-mobile')
  await width(1440)
  await snap('td-start')
  const designer = p.locator('dialog.tdesigner')
  await p.locator('.designOpen').click()
  await designer.locator('input').first().fill('qa_db')
  assert.equal(await designer.locator('button.primary').count(), 0)
  await designer.locator('nav button').last().click()
  await designer.locator('.tdfields input').nth(1).fill('meter')
  await designer.locator('input[type=file]').setInputFiles({
    name: 'rows.json',
    mimeType: 'application/json',
    buffer: Buffer.from('[{"ts":"1234","v":2}]'),
  })
  await designer.locator('pre').filter({ hasText: 'INSERT INTO' }).waitFor()
  assert.deepEqual(calls, ['defaults'])
  await designer.locator('button[title="关闭"]').click()
  const td = p.locator('.tdgrid')
  await td.locator('.tdwarning input[type=checkbox]').check()
  await td.locator('input[autocomplete=off]').last().fill('reader')
  await td.locator('input[type=password]').fill('not-a-real-password')
  await td.locator('.tdconnect').click()
  await td.locator('select').first().selectOption('qa_db')
  await td.locator('.tdtables button').first().click()
  await td.locator('.monaco-editor').first().waitFor()
  await td.locator('.tdresult td').first().waitFor()
  await td.locator('.tdactions .primary:enabled').click()
  await td.locator('.tdresult').getByText('34').waitFor()
  await td.locator('.tdtrend summary').click()
  await width(375)
  await width(1440)
  await snap('td-query')
  await p.locator('button[title="切换深色模式"]').first().click()
  await p.locator('.designOpen').click()
  await designer.locator('nav button').nth(2).click()
  await designer.locator('.tdfields input').nth(1).fill('readings')
  await width(375)
  await snap('td-design-mobile')
  await width(1440)
  await snap('td-design-dark')
  await designer.locator('.primary').click()
  assert(await designer.locator('.primary').isDisabled())
  assert(!calls.includes('manage'))
  await designer.locator('input').fill('qa_db.readings')
  await designer.locator('.primary').click()
  await designer.locator('.primary').filter({ hasText: '返回并刷新' }).click()
  assert.equal(calls.filter((x) => x === 'manage').length, 1)
  await p.locator('.tdstrip button:not(.designOpen)').click()
  assert.equal(await td.locator('input[type=password]').inputValue(), '')
  assert(!(await p.evaluate(() => JSON.stringify(localStorage).includes('not-a-real-password'))))
  await p.goto(url + '#kafka')
  const form = p.locator('.ksetup form')
  await form.locator('button[value=once]:enabled').waitFor()
  await snap('k-start-dark')
  await p.locator('button[title="切换浅色模式"]').first().click()
  await form.locator('input').nth(0).fill('Test')
  await form.locator('input').nth(1).fill('broker.test:9092')
  await form.locator('button[value=once]').click()
  const modal = p.locator('dialog.kwrite')
  await p.locator('.kactions').waitFor()
  await snap('k-overview')
  for (const n of [0, 1, 2]) {
    await p.locator('.kactions button:enabled').nth(n).click()
    if (n === 0) await modal.locator('input').first().fill('test-topic')
    else if (n === 1) {
      await modal
        .locator('input[type=file]')
        .setInputFiles({ name: 'test.jsonl', mimeType: 'text/plain', buffer: Buffer.from('{"id":1}\n{"id":2}') })
      assert(
        await modal
          .locator('.composeInfo .secondary')
          .evaluate((el) => getComputedStyle(el).backgroundColor !== getComputedStyle(el).color),
      )
      await modal.locator('.composeInfo span').filter({ hasText: '2 条' }).waitFor()
    }
    await width(375)
    assert(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
    if (n === 1) await snap('k-send-mobile')
    await width(1440)
    await snap(['k-create', 'k-send', 'k-expand'][n])
    await modal.locator('button.primary').click()
    assert.equal(await modal.locator('button.primary').isDisabled(), true)
    assert.equal(calls.filter((x) => x === 'write').length, n)
    await modal.locator('input').fill(n ? 'topic-a' : 'test-topic')
    await modal.locator('button.primary').click()
    await modal.locator('h3').waitFor()
    await modal.locator('button.primary').click()
  }
  assert.equal(calls.filter((x) => x === 'write').length, 3)
  assert.deepEqual(faults, [])
  console.log('TDengine and Kafka UI offline mocks passed', calls.join(','))
}
