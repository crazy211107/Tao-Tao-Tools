import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { PDFDocument } from 'pdf-lib'
import { extras } from '../src/localTools.js'

// Use a fresh context and load the worker chunks for the first time after going offline.
export async function localSmoke(p, url, snap = async () => {}) {
  const ctx = p.context(),
    at = (s) => p.locator(s),
    errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(14000)
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 60000 })
  await ctx.setOffline(true)
  try {
    await p.reload({ waitUntil: 'domcontentloaded' })
    await at('.onlyLocal').click()
    assert.equal(await at('.catalog article').count(), 63)
    assert.equal(await at('.shortcutLinks a[href="#kafka"]').count(), 0)
    await p.keyboard.press('Control+k')
    await at('.command input').fill('kafka')
    assert.equal(await at('.choices .toyIcon').count(), 0)
    await p.keyboard.press('Escape')
    await at('.wallNow [aria-label]').click()
    await p.reload({ waitUntil: 'domcontentloaded' })
    await at('.onlyLocal[aria-pressed=true]').waitFor()
    assert.equal(await at('.wallNow').count(), 0)
    await at('.catalog article').first().waitFor()
    await snap('48-clean')
    await at('.homeGuide').click()
    const guide = at('.dataGuide[open]')
    await guide.locator('nav button').nth(1).click()
    await guide.locator('input[type=search]').fill('JSON Lines')
    assert.equal(await guide.locator('h4').count(), 1)
    await guide.locator('select').selectOption('2')
    await p.waitForFunction(() => document.querySelector('.dataGuide[open] .keyBody').scrollTop > 0)
    await snap('48-guide')
    await guide.locator('nav button').last().click()
    await guide.locator('input[type=search]').fill('PDF')
    assert.equal(await guide.locator('h4').count(), 3)
    assert.match(await guide.innerText(), /Base64 还原 Excel/)
    await guide.locator('.guideNav .icon').click()
    await at('.onlyLocal').click()
    await p.goto(url + '#document')
    await at('a[href="#pdfmerge"]').waitFor()
    assert.equal(await at('article').count(), 6)
    await snap('48-docs')
    const download = async () => {
      const [d] = await Promise.all([
        p.waitForEvent('download'),
        at('.outputPanel .panelTop button[title]').last().click(),
      ])
      assert.equal(await d.failure(), null)
      return readFile(await d.path())
    }
    for (const t of extras) {
      await p.goto(url + '#' + t.id)
      await at('.example').click()
      await p.waitForSelector('.outputPanel .foot strong,.problem')
      if (await at('.problem').count()) throw Error(t.id + ' ' + (await at('.problem').innerText()))
      if (t.id === 'favicon') {
        const buf = await download()
        assert.equal(buf.readUInt16LE(4), 5)
        assert.deepEqual(
          [0, 1, 2, 3, 4].map((i) => buf[6 + i * 16] || 256),
          [16, 32, 48, 128, 256],
        )
      }
      if (t.id === 'photos2pdf') assert.equal((await PDFDocument.load(await download())).getPageCount(), 2)
      if (t.id === 'appicons') {
        const files = unzipSync(await download())
        assert.equal(Object.keys(files).length, 9)
        assert.equal(Buffer.from(files['1024.png']).readUInt32BE(16), 1024)
      }
      if (t.id === 'giflab') {
        assert.equal(Object.keys(unzipSync(await download())).length, 8)
        await at('.mode').nth(1).click()
        await at('.outputPanel img').waitFor()
        const gif = await download()
        assert.equal(gif.slice(0, 3).toString(), 'GIF')
        await at('.inputPanel input[type=file]').setInputFiles({
          name: 'anim.gif',
          mimeType: 'image/gif',
          buffer: gif,
        })
        await at('.batch').waitFor()
        await at('.mode').first().click()
        await at('.outputPanel .foot strong').waitFor()
        assert.equal(Object.keys(unzipSync(await download())).length, 8)
      }
      if (t.id === 'pdfmerge') {
        const raw = await download()
        assert.equal((await PDFDocument.load(raw)).getPageCount(), 6)
        await at('.inputPanel input[type=file]').setInputFiles(
          ['a', 'b'].map((name) => ({ name: name + '.pdf', mimeType: 'application/pdf', buffer: raw })),
        )
        await at('.orderFile').last().locator('button').first().click()
        assert.match(await at('.orderFile').first().innerText(), /b\.pdf/)
        await at('.outputPanel .foot strong').waitFor()
        assert.equal((await PDFDocument.load(await download())).getPageCount(), 12)
        await snap('48-merged')
      }
    }
    assert.deepEqual(errors, [])
    console.log('32 offline tools, PDF merge, icons, GIF re-import, guide search, toolbar persistence passed')
  } finally {
    await ctx.setOffline(false)
  }
}
