import { directory, offlineTool } from '../src/catalog.js'
import assert from 'node:assert/strict'

// Check the workbench, including the actual Worker dispatch and the selected mode after loading.
export async function modeSmoke(p, url) {
  const errors = [],
    failed = []
  p.setDefaultTimeout(18000)
  p.on('pageerror', (e) => errors.push(e.message))
  let count = 0
  // The offline handbook is a reader, covered by training-browser.mjs.
  const workbenches = directory.filter((t) => offlineTool(t) && t.id !== 'training')
  for (const t of workbenches) {
    await p.goto(url + '#' + t.id)
    await p.locator('.detailTitle h2').filter({ hasText: t.name }).waitFor()
    const modes = p.locator('.modeStrip button.mode')
    const total = await modes.count()
    assert.equal(total, t.modes?.length || 0, t.id)
    for (let i = 0; i < Math.max(total, 1); i++) {
      const button = modes.nth(i)
      if (total) await button.click()
      await p.locator('.example').click()
      await p.waitForSelector('.outputPanel .foot strong,.problem')
      count++
      if (total && (await button.getAttribute('aria-pressed')) !== 'true') failed.push(t.id + ' mode reset ' + i)
      if (await p.locator('.problem,.outputPanel.badResult').count()) {
        failed.push(t.id + ' ' + i + ' ' + (await p.locator('.outputPanel').innerText()).slice(0, 180))
      }
    }
  }
  console.log(
    'Checked ' + count + ' modes of ' + workbenches.length + ' offline tools',
    failed,
    errors,
  )
  assert.equal(failed.length + errors.length, 0)
}
