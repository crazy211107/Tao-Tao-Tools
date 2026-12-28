import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { unzipSync } from 'fflate'
import { directory, offlineTool, search } from '../src/catalog.js'
import { extras } from '../src/localTools.js'
import { amount, textJob } from '../src/localText.js'
import { names, pages, filesJob } from '../src/localFiles.js'
import { clean } from '../src/prefs.js'

test('66 unique tools and 63 local entries, new routes searchable', () => {
  assert.equal(directory.length, 66)
  assert.equal(new Set(directory.map((t) => t.id)).size, 66)
  assert.equal(directory.filter(offlineTool).length, 63)
  assert.equal(extras.length, 32)
  assert.equal(
    search(directory, 'PDF 合并').some((t) => t.id === 'pdfmerge'),
    true,
  )
  assert.equal(search(directory, '离线可用').length, 63)
  for (const t of extras) assert.equal(clean(t, { other: 'private' }).other, undefined)
})
test('Chinese amount groups, invalid data and reversible encodings', async () => {
  assert.equal(amount('100010001.05'), '壹亿零壹万零壹元零伍分')
  assert.equal(amount('-1000000000000000.00'), '负壹仟兆元整')
  assert.equal(amount('110', true), '一百一十')
  assert.throws(() => amount('0.999'))
  for (const [id, s] of [
    ['hextext', '春风 🚲'],
    ['morse', 'A B/2?'],
  ]) {
    const encoded = await textJob(id, s, { m: 0 })
    assert.equal((await textJob(id, encoded.text, { m: 1 })).text, s)
  }
  await assert.rejects(textJob('hextext', '0fa', { m: 1 }))
  await assert.rejects(textJob('morse', '中文', { m: 0 }))
})
test('Local YAML, CRON, Chinese dictionaries, highlighter and parsers', async () => {
  for (const t of extras.filter((t) => !t.accept && t.group !== 'image')) {
    const result = await textJob(t.id, t.sample, { m: 0 })
    assert(result.text.length > 0, t.id)
  }
  const y = await textJob('yaml', 'a: 9007199254740993', { m: 0 })
  assert.match((await textJob('yaml', '{"n":9007199254740993}', { m: 1 })).text, /9007199254740993/)
  assert.equal(JSON.parse(y.text).a, '9007199254740993')
  await assert.rejects(textJob('yaml', 'a: 2\na: 3', { m: 0 }))
  const r = await textJob('cron', '0 9 * * 1-5', { m: 2, other: '2026-01-02T10:00:00Z' })
  assert.equal(r.dates.length, 10)
  assert.match(r.dates[0][1], /5日.*09:00/)
  const code = await textJob('paintcode', '<script>alert(1)</script>', { m: 3 })
  assert(!/</.test(code.html.replace(/<\/?span[^>]*>/g, '')))
})
test('Copies are renamed safely, preserving bytes and detecting collisions', async () => {
  const a = new File(['abc'], 'a.txt'),
    b = new File(['xyz'], 'A.txt')
  const o = { m: 0, other: '旅行-', amount: 9 }
  assert.throws(() => names([a, b], { ...o, m: 1 }))
  assert.throws(() => names([a], { ...o, other: '../' }))
  const archive = await filesJob('rename', o, [a, b])
  const z = unzipSync(new Uint8Array(await archive.blob.arrayBuffer()))
  assert.equal(new TextDecoder().decode(z['旅行-010.txt']), 'xyz')
  assert.equal(a.name, 'a.txt')
})
test('PDF order, page selection, rotation, numbering and ZIP page counts', async () => {
  assert.deepEqual(pages('3,1-2', 3), [2, 0, 1])
  for (const spec of ['0', '2-1', '4', '1,', '1-9999999999']) assert.throws(() => pages(spec, 3))
  const pdf = await PDFDocument.create()
  for (const w of [200, 300, 400]) pdf.addPage([w, 500])
  const f = new File([await pdf.save()], 'input.pdf')
  const process = async (id, m = 0, other = '', files = [f]) =>
    PDFDocument.load(await (await filesJob(id, { m, other, amount: 5 }, files)).blob.arrayBuffer())
  assert.deepEqual(
    (await process('pdfedit', 0, '3,1-2')).getPages().map((p) => p.getWidth()),
    [400, 200, 300],
  )
  assert.equal((await process('pdfedit', 2, '2')).getPage(1).getRotation().angle, 90)
  assert.equal((await process('pdfmerge', 0, '', [f, f])).getPageCount(), 6)
  assert.equal((await process('pdfnumber')).getPageCount(), 3)
  assert.equal((await process('pdfedit', 1, '2')).getPageCount(), 2)
  await assert.rejects(process('pdfedit', 1, '1-3'))
  await assert.rejects(process('pdfmerge', 0, '', [new File(['bad'], 'bad.pdf')]))
  const split = await filesJob('pdfsplit', { m: 1, other: '1-2,3' }, [f])
  const docs = Object.values(unzipSync(new Uint8Array(await split.blob.arrayBuffer())))
  assert.deepEqual(
    await Promise.all(docs.map(async (bytes) => (await PDFDocument.load(bytes)).getPageCount())),
    [2, 1],
  )
})
