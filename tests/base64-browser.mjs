import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync, zipSync, strToU8 } from 'fflate'

export async function base64Smoke(p, url, fixture, dir) {
  const bytes =
    fixture ||
    Buffer.from(zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'xl/workbook.xml': strToU8('<workbook/>') }))
  const at = (s) => p.locator(s),
    errors = []
  p.setDefaultTimeout(16000)
  p.on('pageerror', (e) => errors.push(e.message))
  const file = at('.inputPanel input[type=file]'),
    mode = at('.modeStrip .mode'),
    editor = at('.editor textarea')
  const download = async (selector = '.outputPanel .panelTop button[title="下载"]', saveAs) => {
    const [d] = await Promise.all([p.waitForEvent('download'), at(selector).click()])
    assert.equal(await d.failure(), null)
    if (saveAs) await d.saveAs(saveAs)
    return { name: d.suggestedFilename(), bytes: await readFile(await d.path()) }
  }
  await p.goto(url + '#base64')
  await mode.nth(1).click()
  await at('.example').click()
  await at('.restoreFile').waitFor()
  assert.equal(await mode.nth(1).getAttribute('aria-pressed'), 'true')
  assert.equal((await download()).bytes.toString(), '你好，TaoTao Tools！')
  await at('[title="清空"]').first().click()
  await mode.first().click()
  await file.setInputFiles({ name: '月报.xlsx', mimeType: 'application/octet-stream', buffer: bytes })
  const reverse = p.getByRole('button', { name: '解码此结果' })
  await reverse.waitFor()
  const encoded = await download()
  assert.equal(encoded.name, '月报.xlsx.txt')
  assert.equal(encoded.bytes.toString(), bytes.toString('base64'))
  await reverse.click()
  await at('.restoreFile').waitFor()
  const first = await download('.restoreFile button')
  assert.equal(first.name, '月报.xlsx')
  assert.deepEqual(first.bytes, bytes)
  await at('[title="清空"]').first().click()
  await editor.fill(encoded.bytes.toString())
  await at('.restoreFile').waitFor()
  assert.equal(await at('.restoreFile select').inputValue(), 'xlsx')
  await at('.restoreFile input').fill('还原文件')
  const result = await download(undefined, dir && dir + '/decoded.xlsx')
  assert.equal(result.name, '还原文件.xlsx')
  assert.deepEqual(result.bytes, bytes)
  if (dir) await p.screenshot({ path: dir + '/decoded.png' })
  await p.setViewportSize({ width: 375, height: 812 })
  await at('.dock button').last().click()
  assert(
    await p.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector('.restoreFile').scrollWidth <=
          document.querySelector('.restoreFile').clientWidth + 1,
    ),
  )
  if (dir) await p.screenshot({ path: dir + '/mobile.png' })
  await p.setViewportSize({ width: 1440, height: 920 })
  await file.setInputFiles([
    { name: encoded.name, mimeType: 'text/plain', buffer: encoded.bytes },
    { name: 'test.b64', mimeType: 'text/plain', buffer: Buffer.from('SGVsbG8=') },
  ])
  const zip = await download('.outputPanel .foot button:enabled')
  const files = unzipSync(zip.bytes)
  assert.deepEqual(Buffer.from(files['1-月报.xlsx']), bytes)
  assert.equal(Buffer.from(files['2-test.txt']).toString(), 'Hello')
  await at('[title="清空"]').first().click()
  await editor.fill('bad!encoding')
  await at('.problem').waitFor()
  assert(await at('.outputPanel .panelTop button[title="下载"]').isDisabled())
  await p.goto(url + '#magic')
  await at('.drop').waitFor()
  await file.setInputFiles({ name: 'unknown.bin', mimeType: 'application/octet-stream', buffer: bytes })
  await at('.outputPanel .foot strong').waitFor()
  assert.match(await at('.outputPanel').innerText(), /XLSX/)
  assert.deepEqual(errors, [])
  console.log(
    'Base64 Excel encode, direct restore, pasted string, downloads, mobile, ZIP, invalid input, file signature passed',
  )
}
