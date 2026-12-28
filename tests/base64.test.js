import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { catalog } from '../src/catalog.js'
import { extras } from '../src/localTools.js'
import { exampleText } from '../src/examples.js'
import { transform } from '../src/enhance.js'
import { textJob } from '../src/localText.js'
import { decodeFile, restoredName, rawLimit } from '../src/base64.js'
import { fileType } from '../src/fileTypes.js'

test('Base64 输入支持 UTF-8、换行、Data URL、URL-safe 和零字节', async () => {
  for (const original of ['研发部 🌿\n', Buffer.from([0, 1, 2, 3]), Buffer.from([255, 254, 240])]) {
    const buf = Buffer.from(original)
    for (const value of [
      buf.toString('base64url'),
      'data:application/octet-stream;base64,' + buf.toString('base64').replace(/.{3}/g, '$&\r\n'),
    ]) {
      const r = decodeFile(value)
      assert.equal(r.ext, typeof original === 'string' ? 'txt' : 'bin')
      assert.deepEqual(Buffer.from(await r.blob.arrayBuffer()), buf)
    }
  }
  for (const bad of [' ', 'abc!', 'data:text/plain,hello', 'a', '====', 'ab=abc'])
    assert.throws(() => decodeFile(bad), /Base64|Data URL/)
  assert.throws(() => decodeFile('A'.repeat(4 * Math.ceil(rawLimit / 3) + 4)), /20 MB/)
})
test('Office 识别只检查目录，不按文件名、伪造的 MIME 或 ZIP 正文推断', async () => {
  for (const [ext, key] of [
    ['xlsx', 'xl/workbook.xml'],
    ['xlsb', 'xl/workbook.bin'],
    ['docx', 'word/document.xml'],
    ['pptx', 'ppt/presentation.xml'],
    ['zip', 'other.txt'],
  ]) {
    const bytes = zipSync({ '[Content_Types].xml': strToU8('<Types/>'), [key]: strToU8('xl/workbook.xml') })
    const r = decodeFile('data:image/jpeg;base64,' + Buffer.from(bytes).toString('base64'))
    assert.equal(r.ext, ext)
    assert.deepEqual(new Uint8Array(await r.blob.arrayBuffer()), bytes)
    assert.equal(fileType(bytes.slice(0, 20)), 'zip')
  }
  const legacy = Buffer.alloc(1024)
  legacy.write('d0cf11e0a1b11ae1', 0, 'hex')
  assert.equal(fileType(legacy), 'ole')
  legacy.write('Workbook', 512, 'utf16le')
  legacy[576] = 18
  legacy[578] = 2
  assert.equal(fileType(legacy), 'xls')
  assert.equal(restoredName('报表.xlsx.txt', 'xlsx'), '报表.xlsx')
  assert.equal(restoredName(undefined, 'xlsx'), 'decoded.xlsx')
})
test('摩尔斯字母表与 TransactSQL 参数', async () => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const code =
    '.- -... -.-. -.. . ..-. --. .... .. .--- -.- .-.. -- -. --- .--. --.- .-. ... - ..- ...- .-- -..- -.-- --..'
  assert.equal((await textJob('morse', alphabet, { m: 0 })).text, code)
  assert.equal((await textJob('morse', code, { m: 1 })).text, alphabet)
  const sql = await transform({
    id: 'sql',
    s: "SELECT ? AS name, '?' AS literal",
    m: 4,
    o: { bind: '["TaoTao"]' },
  })
  assert.match(sql.text, /'TaoTao' AS name/)
  assert.match(sql.text, /'\?' AS literal/)
})
test('多模式示例解码后回到原文', async () => {
  for (const tool of [...catalog, ...extras]) {
    const id = tool.id
    for (const m of id === 'url'
      ? [1, 3]
      : ['base64', 'html', 'unicode', 'hextext', 'morse'].includes(id)
        ? [1]
        : id === 'json'
          ? [4]
          : []) {
      const s = exampleText(tool, m)
      const result = tool.extra ? await textJob(id, s, { m }) : await transform({ id, s, m })
      assert.equal(result.text, tool.sample, id)
    }
  }
})
