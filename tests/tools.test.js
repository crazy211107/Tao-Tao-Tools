import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, search } from '../src/catalog.js'
import { calculate } from '../src/core.js'
const run = (id, s, m = 0, o = {}) => calculate({ id, s, m, o })
test('目录 ID 唯一，别名与多关键词搜索', () => {
  assert.equal(catalog.length, 30)
  assert.equal(new Set(catalog.map((t) => t.id)).size, 30)
  assert.equal(search(catalog, 'JSON 校验')[0].id, 'json')
  assert.equal(search(catalog, 'sha256')[0].id, 'hash')
})
test('JSON 格式化保留长整数和精度，非法数据抛错', async () => {
  const data = '{"b":123456789012345678901,"a":0.1200}'
  assert.equal(await run('json', data, 1), data)
  assert.match(await run('json', data, 2), /^\{\s*"a"/)
  await assert.rejects(run('json', '{"x":}'))
})
test('中文和表情编码往返', async () => {
  const s = '👋🇨🇳 你好\n%&\u0000"<>'
  for (const id of ['base64', 'unicode', 'url', 'html']) assert.equal(await run(id, await run(id, s), 1), s)
  await assert.rejects(run('url', '%qq', 1))
})
test('正则捕获、零长度与差异', async () => {
  assert.equal((await run('regex', 'a1b2', 0, { pattern: '(\\d)', flags: 'g' })).matches.length, 2)
  assert.equal((await run('regex', 'abc', 0, { pattern: '^|$', flags: 'g' })).matches.length, 2)
  const { changes } = await run('diff', 'abc', 1, { other: 'abd' })
  assert.ok(changes.some((x) => x.added && x.value === 'd'))
})
test('闰年、时区与毫秒', async () => {
  assert.equal(await run('date', '2024-02-28', 0, { other: '2024-03-01' }), '2 天')
  assert.equal(await run('date', '2024-03-01', 1, { other: '-1' }), '2024-02-29')
  await assert.rejects(run('date', '2025-02-29', 1, { other: '1' }))
  assert.match(await run('timestamp', '0'), /1970-01-01T00:00:00.000Z/)
  assert.match(await run('timestamp', '1970-01-01T08:00:00.123+08:00', 1), /毫秒）\s+123/)
  assert.match(await run('zone', '2024-01-01T00:00:00Z'), /Asia\/Shanghai\s+2024-01-01 08:00:00/)
})
test('摘要与认证码测试向量', async () => {
  assert.equal(await run('hash', 'abc', 3), '900150983cd24fb0d6963f7d28e17f72')
  assert.equal(await run('hash', 'abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  assert.equal(
    await run('hmac', 'The quick brown fox jumps over the lazy dog', 0, { other: 'key' }),
    'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
  )
})
test('UUID 格式、密码字符约束、进制', async () => {
  assert.match(await run('uuid', ''), /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  assert.match(await run('password', '', 0, { types: [false, false, true, false], length: 13 }), /^\d{13}$/)
  assert.match(await run('radix', 'ffffffffffffffff', 1), /18446744073709551615/)
})
test('CSV 引号、XML 与代码格式', async () => {
  assert.equal(JSON.parse(await run('csv', 'id,title\n1,"a,b"'))[0].title, 'a,b')
  assert.match(await run('xml', '<foo><a>123</a></foo>'), /\n  <a>/)
  assert.match(await run('js', 'const x:number=1', 1), /x: number = 1/)
  assert.match(await run('css', 'p{color:red}'), /color: red/)
  assert.match(await run('sql', 'select * from t'), /SELECT/)
})
test('二维码、颜色与文本操作', async () => {
  assert.match((await run('qr', 'abc')).text, /<svg/)
  assert.equal((await run('color', 'rgb(255, 0, 0)')).swatch, '#ff0000')
  assert.equal(await run('case', 'Hello world', 2), 'helloWorld')
  assert.equal(await run('lines', 'a\na\nb'), 'a\nb')
  assert.match(await run('count', '你好'), /字节数\s+6/)
  assert.match((await run('markdown', '# test')).text, /<h1>test/)
  assert.equal(JSON.parse(await run('jwt', catalog.find((t) => t.id === 'jwt').sample)).payload.name, 'TaoTao')
})
