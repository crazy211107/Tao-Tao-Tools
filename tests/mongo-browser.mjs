import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
export async function mongoSmoke(p, url, snap = async () => {}) {
  let limited = false
  const seen = [],
    errors = [],
    at = (s) => p.locator(s),
    button = (name) => p.getByRole('button', { name, exact: true })
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(14000)
  await p.route('**/api/**', async (r) => {
    const q = r.request().postDataJSON()
    const op = q.operation
    seen.push(q)
    if (limited && op === 'connect')
      return r.fulfill({ json: { names: [], restricted: true, legacy: true, suggested: 'demo', ms: 10 } })
    if (limited && op === 'collections') return r.fulfill({ json: { names: [], restricted: true, ms: 10 } })
    if (q.phase === 'preview') {
      const target =
        q.database + (op === 'dropDatabase' ? '' : '.' + q.collection) + (q.index ? '#' + q.index : '')
      return r.fulfill({ json: { target, ticket: 'synthetic', operation: op, preview: true, count: 1 } })
    }
    const doc = {
      _id: { $oid: '507f1f77bcf86cd799439011' },
      name: '小叶',
      count: { $numberLong: '9007199254740993' },
    }
    const replies = {
      status: { available: true },
      connect: { names: ['example'] },
      collections: { names: ['products', 'orders'] },
      find: { documents: [doc], more: q.skip === 0 },
      aggregate: { documents: [{ total: 3 }] },
      indexes: { documents: [{ name: '_id_' }] },
      patch: { target: 'example.products' },
      create: { target: 'example.notes' },
      insert: { target: 'example.products' },
      delete: { target: 'example.products' },
    }
    assert(Object.hasOwn(replies, op), op)
    await r.fulfill({ json: { ...replies[op], ms: 7 } })
  })
  await p.goto(url + '#all')
  await at('.onlyLocal').click()
  await p.keyboard.press('Control+k')
  await at('.command input').fill('mongo')
  await at('button.dbJump').click()
  await p.waitForURL('**/#mongo')
  await at('.mgForm button[value=test]:enabled').waitFor()
  await snap('form')
  await at('input[name=host]').evaluate((el) => {
    const data = new DataTransfer()
    data.setData('text/plain', 'mongodb://qa:synthetic!@db.test:27017/testdb')
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  })
  assert.equal(await at('input[name=host]').inputValue(), 'db.test:27017')
  assert.equal(await at('input[name=authSource]').inputValue(), 'testdb')
  assert.equal(await at('input[name=password]').inputValue(), 'synthetic!')
  assert.equal(await at('.mgForm input[type=checkbox]').first().isChecked(), false)
  assert(seen.every((x) => x.operation === 'status'))
  await button('测试连接').click()
  await at('.mgForm [role=alert]').waitFor()
  assert(seen.every((x) => x.operation === 'status'))
  await at('.mgForm .mgFilter summary').click()
  await p.getByLabel('MongoDB URI').fill('mongodb://qa:p%40ss@db.test:27017/example?tls=true')
  await button('解析到表单').click()
  assert.equal(await p.getByLabel('MongoDB URI').inputValue(), '')
  assert.equal(await at('input[name=authSource]').inputValue(), 'example')
  await at('.mgForm .mgFilter summary').click()
  await at('.mgApp .readGuide').click()
  assert.match(await at('.keyDialog[open]').innerText(), /聚合示例/)
  await p.keyboard.press('Escape')
  for (const [key, val] of Object.entries({
    name: 'QA',
    host: 'db.test:27017',
    user: 'synthetic-user',
    password: 'test-only-secret',
  }))
    await at('.mgForm input[name=' + key + ']').fill(val)
  await button('测试连接').click()
  await at('.mgOK').waitFor()
  await button('保存并连接').click()
  await at('.mgWork').waitFor()
  assert(!/synthetic-user|test-only-secret/.test(await p.evaluate(() => JSON.stringify(localStorage))))
  await at('.mgSide select').selectOption('example')
  await button('products').click()
  await at('.mgGrid').waitFor()
  assert.match(await at('.mgGrid').innerText(), /9007199254740993/)
  assert(await button('新建集合').isDisabled())
  await button('下一页').click()
  await button('上一页').waitFor()
  await p.waitForFunction(() => !document.querySelector('.mgPager button').disabled)
  assert.equal(seen.at(-1).skip, 1)
  await at('.mgWork .mgFilter summary').click()
  await p.getByLabel('字段路径').fill('name')
  await p.getByLabel('比较方式').selectOption('contains')
  await p.getByLabel('筛选值').fill('叶')
  await button('添加条件').click()
  await p.getByLabel('字段路径').last().fill('count')
  await p.getByLabel('比较方式').last().selectOption('gte')
  await p.getByLabel('筛选值').last().fill('10')
  await p.getByLabel('条件关系').selectOption('or')
  await button('应用筛选').click()
  await at('.mgFilter .mgPrimary:enabled').waitFor()
  assert.equal(JSON.parse(seen.at(-1).filter).$or[1].count.$gte.$numberLong, '10')
  await snap('filter')
  await at('.mgWork .mgFilter summary').click()
  const [out] = await Promise.all([p.waitForEvent('download'), button('导出全部匹配').click()])
  assert.equal(seen.at(-1).exportAll, true)
  assert.equal(JSON.parse(await readFile(await out.path(), 'utf8'))[0].name, '小叶')
  await button('投影与排序').click()
  await at('.mgWork textarea').first().fill('{"enabled":true}')
  await button('执行查询').click()
  await p.waitForFunction(() => document.querySelector('.mgPager button')?.disabled)
  assert.equal(seen.at(-1).filter, '{"enabled":true}')
  await snap('documents')
  const [d] = await Promise.all([
    p.waitForEvent('download'),
    at('.mgResultBar button')
      .filter({ hasText: /^JSON$/ })
      .last()
      .click(),
  ])
  assert.equal(JSON.parse(await readFile(await d.path(), 'utf8'))[0].name, '小叶')
  await button('聚合').click()
  await at('.mgGrid').getByText('total').waitFor()
  await button('索引').click()
  await at('.mgGrid').getByText('_id_').waitFor()
  await button('只读模式').click()
  assert(await button('删除索引').isDisabled())
  await button('创建索引').click()
  await at('.mgModal input.field').fill('by_name')
  await button('预览变更').click()
  await at('.mgModal').getByText('example.products#by_name').waitFor()
  await p.keyboard.press('Escape')
  await button('文档').click()
  await at('.mgDetail').waitFor()
  await button('只读模式').click()
  await at('.mgGrid thead input').check()
  await button('批量删除').click()
  await button('预览变更').click()
  assert(await button('确认批量删除').isDisabled())
  await snap('confirm')
  await p.keyboard.press('Escape')
  await button('只读模式').click()
  await button('批量导入').click()
  await at('.mgModal input[type=file]').setInputFiles({
    name: 'test.jsonl',
    mimeType: 'text/plain',
    buffer: Buffer.from('{"x":1}\n{"x":2}'),
  })
  await button('预览变更').click()
  await button('确认批量导入').waitFor()
  assert.equal(JSON.parse(seen.at(-1).document).length, 2)
  await p.keyboard.press('Escape')
  await button('只读模式').click()
  await button('删除文档').click()
  await button('预览变更').click()
  assert(await button('确认删除文档').isDisabled())
  await p.keyboard.press('Escape')
  assert(!seen.some((x) => x.phase === 'commit'))
  await button('只读模式').click()
  async function verify(label, target = 'example.products') {
    await button('预览变更').click()
    await p.getByLabel('确认目标', { exact: true }).fill(target)
    assert(await button('确认' + label).isDisabled())
    await at('.mgModal input[type=checkbox]').check()
    await p.getByLabel('确认目标', { exact: true }).fill('wrong')
    assert(await button('确认' + label).isDisabled())
    await p.getByLabel('确认目标', { exact: true }).fill(target)
    await button('确认' + label).click()
    await button('只读模式').waitFor()
  }
  await button('更新字段').click()
  await at('.mgModal textarea').fill('{"active":true}')
  await verify('更新字段')
  assert(seen.some((x) => x.operation === 'patch' && x.write && x.confirm === 'example.products'))
  await at('.mgGrid').waitFor()
  for (const [op, label] of [
    ['insert', '新增文档'],
    ['delete', '删除文档'],
  ]) {
    await button('只读模式').click()
    await button(label).click()
    if (op === 'insert') await at('.mgModal textarea').fill('{"name":"合成测试"}')
    await verify(label)
    assert(seen.some((x) => x.operation === op && x.write && x.confirm === 'example.products'))
  }
  await p.setViewportSize({ width: 375, height: 812 })
  await at('.mgWork .mgFilter summary').click()
  await snap('mobile')
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button('只读模式').click()
  await button('新建集合').click()
  await at('.mgModal input').first().fill('notes')
  await verify('新建集合', 'example.notes')
  assert(seen.some((x) => x.operation === 'create' && x.confirm === 'example.notes'))
  await button('断开').click()
  await at('.mgProfile').waitFor()
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  limited = true
  await p.setViewportSize({ width: 1366, height: 840 })
  await at('input[name=host]').fill('db.test:27017')
  await at('input[name=defaultDb]').fill('demo')
  await button('仅本次连接').click()
  await at('.mgStrip')
    .getByText(/兼容模式/)
    .waitFor()
  await at('.mgSide')
    .getByText(/无列库权限/)
    .waitFor()
  assert.equal(seen.at(-1).operation, 'connect')
  await at('.mgSide select').selectOption('demo')
  await at('.mgSide')
    .getByText(/无列出集合/)
    .waitFor()
  await snap('limited')
  await at('.mgSearch input').fill('example')
  await button('按名称读取集合').click()
  await at('.mgGrid').waitFor()
  assert.equal(seen.at(-1).connection.legacy, true)
  assert.equal(seen.at(-1).collection, 'example')
  await button('断开').click()
  assert.deepEqual(errors, [])
  console.log('MongoDB mocked browser checks passed', seen.map((x) => x.operation).join(','))
}
