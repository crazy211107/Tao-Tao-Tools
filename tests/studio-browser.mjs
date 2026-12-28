import assert from 'node:assert/strict'
export async function studioSmoke(p, url, snap = async () => {}) {
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const ids = (await import('../src/catalog.js')).catalog.map((t) => t.id)
  assert.equal(ids.length, 30)
  let requests = 0
  p.on('request', (req) => {
    if (req.url().includes('/api/studio')) requests++
  })
  await snap('cover')
  await p.setViewportSize({ width: 375, height: 812 })
  await snap('home375')
  for (const id of ids.filter((x) => !['kafka', 'tdengine', 'mongo'].includes(x))) {
    await p.goto(url + '#' + id + '?idea=1')
    await p.locator('.studio[open]').waitFor()
    for (const n of [0, 1]) {
      if (n) await p.locator('.versions button').nth(n).click()
      await p.locator('.trials pre,.trials .invalid').first().waitFor()
      assert.equal(await p.locator('.trials .invalid').count(), 0, id)
      assert.equal(
        await p.locator('.studio').evaluate((e) => e.scrollWidth > e.clientWidth + 1),
        false,
        'overflow ' + id,
      )
      if (id === 'resize' && !n) await snap('poster375')
    }
    {
      await p.locator('.useTrial').click()
      await p.locator('.outputPanel .foot strong,.outputPanel .problem').first().waitFor()
      assert.equal(await p.locator('.outputPanel .problem').count(), 0, id)
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, id)
      await p.locator('.undoIdea').click()
    }
  }
  console.log('60 recipe runs, 30 applications and undo, mobile dialog widths passed')
  await p.setViewportSize({ width: 1440, height: 920 })
  await p.goto(url + '#color?idea=1')
  await p.locator('.compare').click()
  await p.locator('.inks').nth(1).waitFor()
  await snap('compare')
  await p.locator('.ideas textarea').fill('bad')
  await p.locator('.trialMsg.invalid').waitFor()
  await p.locator('.ideas textarea').fill('#bb5566')
  await p.locator('.useTrial').click()
  await p.locator('input[type=color]').evaluate((el) => el.value)
  await p.locator('.studioButton').click()
  await p.getByRole('button', { name: '载入当前输入' }).click()
  assert(!(await p.locator('.studio details pre').textContent()).includes('#bb5566'))
  await p.locator('.attach input').check()
  assert((await p.locator('.studio details pre').textContent()).includes('#bb5566'))
  await p.keyboard.press('Escape')
  await p.goto(url + '#all')
  await p.getByTitle('切换深色模式').click()
  await snap('night')
  await p.goto(url + '#resize?idea=1')
  await p.locator('.trialImg').waitFor()
  await snap('posterDark')
  assert.equal(requests, 0)
  assert.deepEqual(errors, [])
  console.log('Version comparison, validation, opt-in context and dark mode passed without model requests')
}
