import assert from 'node:assert/strict'

export async function toolboxSmoke(page) {
  page.setDefaultTimeout(6000)
  const tray = page.locator('.shortcutLinks a')
  await tray.first().waitFor()
  const icons = await page.locator('.catalog .toyIcon').evaluateAll((nodes) =>
    nodes.map((node) => {
      const { backgroundImage, backgroundPosition } = getComputedStyle(node)
      return backgroundImage + ' ' + backgroundPosition
    }),
  )
  assert.equal(icons.length, 66)
  assert.equal(new Set(icons).size, 66)
  assert.ok(icons.every((x) => !x.startsWith('none')))
  await page.locator('.shortcutTray button').click()
  await page.locator('.chosenTools button[title="从常用移除"]').first().click()
  await page.locator('.toolPicker button').filter({ hasText: 'TDengine' }).click()
  await page.locator('.chosenTools button[title="前移"]').last().click()
  await page.locator('.customTray footer .primary').click()
  await page.reload({ waitUntil: 'networkidle' })
  assert.equal(await tray.nth(4).getAttribute('href'), '#tdengine')
  for (const w of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width: w, height: 860 })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Directory width ' + w,
    )
  }
  await page.keyboard.press('/')
  assert.ok(await page.locator('.searchWell input').evaluate((el) => el === document.activeElement))
  await page.keyboard.type('JSON')
  await page.keyboard.press('Enter')
  const bar = page.locator('.panelSplit')
  await bar.waitFor()
  const value = async () => Number(await bar.getAttribute('aria-valuenow'))
  await bar.press('Home')
  assert.equal(await value(), 36)
  await bar.press('ArrowRight')
  assert.equal(await value(), 38)
  await bar.press('Enter')
  assert.equal(await value(), 50)
  const { x, y, width, height } = await bar.boundingBox()
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + 165, y + height / 2, { steps: 5 })
  await page.mouse.up()
  assert.ok((await value()) > 57)
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('.panelTop')].every((n) => n.scrollWidth <= n.clientWidth + 1),
    ),
  )
  console.log('66 icons, shortcut order, mobile widths, / search and accessible splitter OK')
}
