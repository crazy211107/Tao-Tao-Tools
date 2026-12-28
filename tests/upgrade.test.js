import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, findTool, groups } from '../src/catalog.js'
import { transform } from '../src/enhance.js'
import { sampleOptions, clean } from '../src/prefs.js'
const run = (id, s, m = 0, o = {}) => transform({ id, s, m, o: { ...sampleOptions(id), ...o, m } })
test('v1 所有 hash 标识与类别计数', () => {
  assert.deepEqual(
    groups.map(([g]) => catalog.filter((t) => t.group === g).length),
    [6, 6, 6, 3, 4, 5, 0],
  )
  assert.deepEqual(
    catalog.map((t) => t.id).sort(),
    'json regex sql js css xml base64 url unicode html radix jwt diff count lines case markdown csv timestamp date zone uuid hash password hmac qr color compress resize img64'
      .split(' ')
      .sort(),
  )
})
test('参数白名单，恶意 hash 与密钥不持久化', () => {
  for (const tool of catalog) {
    const data = clean(tool, {
      ...sampleOptions(tool.id),
      m: 78,
      other: 'secret',
      path: 'secret',
      bind: 'secret',
      pattern: 'secret',
      fg: 'secret',
      types: ['secret'],
      indent: -2,
    })
    assert.doesNotMatch(JSON.stringify(data), /secret|"m":|example-key|execute|pattern|path|other|bind|indent/)
  }
  assert.equal(clean(findTool('json'), { m: 6, indent: '4' }).indent, 4)
})
test('路径仅访问自有属性且保留长整数，生成类型', async () => {
  const s = '{"tools":[{"name":123456789012345678901}]}'
  assert.match((await run('json', s, 6)).text, /123456789012345678901/)
  assert.deepEqual(JSON.parse((await run('json', s, 6, { path: '$.constructor' })).text), [])
  await assert.rejects(run('json', s, 6, { path: '$[eval()]' }))
  assert.match((await run('json', s, 7)).text, /number/)
  assert.match((await run('json', s, 8)).text, /BigDecimal/)
})
test('方言参数替换、JS CSS 压缩与 XML 错误定位', async () => {
  assert.match((await run('sql', 'select ? as n', 1, { bind: '["A"]', execute: false })).text, /'A'/)
  assert.equal((await run('js', 'const a = 1; //hi', 2)).text, 'const a=1;')
  assert.equal((await run('css', 'p { color: red; }', 3)).text, 'p{color:red}')
  await assert.rejects(run('xml', '<foo>\n</bar>'), /行/)
})
test('原始二进制摘要与 Base64URL 还原', async () => {
  const bytes = Uint8Array.of(255, 0, 254)
  const b = await transform({ id: 'base64', bytes, o: { safe64: true } })
  assert.equal(b.text, '_wD-')
  const r = await run('base64', b.text, 1)
  assert.deepEqual(new Uint8Array(await r.blob.arrayBuffer()), bytes)
  const hash = await transform({ id: 'hash', bytes })
  assert.equal(hash.text, Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex'))
})
test('文本差异、清理、CSV 公式保护和长整数', async () => {
  assert.ok(
    (await run('diff', 'A b', 2, { other: 'ab', spaces: true, lower: true })).changes.every(
      (x) => !x.added && !x.removed,
    ),
  )
  assert.equal((await run('lines', 'Aa \naa', 0, { spaces: true, lower: true })).text, 'Aa ')
  const csv = (await run('csv', '[{"id":123456789012345678901,"v":"=1+2"}]', 1)).text
  assert.match(csv, /123456789012345678901/)
  assert.match(csv, /'=1\+2/)
  assert.equal((await run('csv', 'a;b\n1;2', 0, { sep: ';' })).table.rows[0][1], '2')
})
test('时间线、JWT 提示、二维码、调色板和生成器', async () => {
  assert.match((await run('timestamp', '0')).text, /Asia\/Shanghai    1970-01-01 08:00:00/)
  assert.match((await run('jwt', findTool('jwt').sample)).note, /未验签/)
  await assert.rejects(run('qr', 'abc', 0, { fg: '#ffffff' }))
  assert.equal((await run('color', '#0ac')).palette.length, 5)
  assert.equal((await run('password', '')).text.split('\n').length, 5)
  await assert.rejects(run('uuid', '', 0, { amount: 101 }))
})
