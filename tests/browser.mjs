export async function smoke(page) {
  const p = page,
    consoleErrors = []
  p.on('pageerror', (e) => consoleErrors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  p.setDefaultTimeout(8000)
  const ids = await p.locator('article a').evaluateAll((as) => as.map((a) => a.hash.slice(1)))
  if (ids.length !== 66 || !ids.includes('kafka')) throw Error('Missing tools')
  const root = p.url().split('#')[0]
  for (const id of ids.filter((id) => !['kafka', 'tdengine', 'mongo', 'training'].includes(id))) {
    await p.goto(root + '#' + id)
    await p.locator('.example').click()
    await p.waitForSelector('.outputPanel .foot strong,.problem')
    if (await p.locator('.problem').count()) throw Error(id + ' ' + (await p.locator('.problem').innerText()))
    await p.setViewportSize({ width: 375, height: 812 })
    for (const i of [0, 1, 2]) {
      await p.locator('.dock button').nth(i).click()
      const overflow = await p.evaluate(
        () =>
          document.documentElement.scrollWidth > innerWidth ||
          [...document.querySelectorAll('.panelTop')].some((e) => e.scrollWidth > e.clientWidth + 1),
      )
      if (overflow) throw Error('Mobile overflow ' + id + ' pane ' + i)
    }
    await p.setViewportSize({ width: 1440, height: 920 })
  }
  await p.goto(root + '#all')
  await p.keyboard.press('Control+k')
  await p.locator('.command input').fill('json')
  await p.keyboard.press('Enter')
  await p.waitForURL('**/#json')
  await p.locator('.example').click()
  await p.locator('.switcher button').last().click()
  const field = p.locator('.leaf input').first()
  await field.fill('"Edited"')
  await field.press('Enter')
  await p.locator('.sourceBar button').last().click()
  if (!(await p.locator('.editor textarea').inputValue()).includes('Edited')) throw Error('Tree edit')
  await p.locator('.editor textarea').fill('{bad')
  await p.locator('.problem').waitFor()
  await p.locator('input[type=file]').setInputFiles([
    { name: 'good.json', mimeType: 'application/json', buffer: Buffer.from('{"value":42}') },
    { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{bad') },
  ])
  await p.locator('.outputPanel .foot button:enabled').waitFor()
  await p.locator('.batch').selectOption('1')
  await p.locator('.problem').waitFor()
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.outputPanel .foot button').click()])
  if (await d.failure()) throw Error('ZIP download failed')
  await p.goto(root + '#sql')
  await p.locator('.example').click()
  await p.locator('table').waitFor()
  if (!(await p.locator('table').innerText()).includes('TaoTao Tools')) throw Error('SQL result')
  await p.goto(root + '#hmac')
  await p.locator('.example').click()
  await p.locator('input[type=password]').fill('SECRET234')
  await p.locator('.outputPanel .foot strong').waitFor()
  if (await p.evaluate(() => JSON.stringify(localStorage).includes('SECRET234'))) throw Error('Stored secret')
  if (consoleErrors.length) throw Error(consoleErrors.join('\n').slice(0, 800))
  console.log(
    '62 tools, 186 mobile panes, command search, JSON tree, batch error isolation, ZIP, SQL and HMAC passed',
  )
}
if (process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 920 } })
    await page.goto(process.argv[2] || 'http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
    await smoke(page)
  } finally {
    await browser.close()
  }
}
