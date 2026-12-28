import assert from 'node:assert/strict'
// 仅在生产预览上执行。先访问首页，断网后再首次加载编辑器、Schema 与 SQLite。
export async function offline(page) {
  const root = page.url().split('#')[0],
    ctx = page.context()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(18000)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 60000 })
  const cached = await page.evaluate(async () => {
    const key = (await caches.keys()).find((k) => k.startsWith('taotao-'))
    return (await (await caches.open(key)).keys()).map((r) => r.url)
  })
  assert(!cached.some((u) => u.includes('/api/')))
  await ctx.setOffline(true)
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelector('.wallArt video')?.currentTime > 0)
    await page.locator('article a[href="#json"]').click()
    await page.locator('.monaco-editor').first().waitFor()
    await page.locator('.mode').filter({ hasText: 'JSON Schema' }).click()
    await page.locator('.schemaReport').waitFor()
    await page.locator('.monaco-editor textarea.inputarea').first().focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('null')
    await page.locator('.schemaReport button').first().click()
    await page.locator('.codeBar button').first().click()
    await page.locator('.find-widget.visible').waitFor()
    await page.keyboard.press('Escape')
    await page.goto(root + '#sql')
    await page.locator('.example').click()
    await page.locator('table').waitFor()
    await page.goto(root + '#compress')
    await page.locator('.example').click()
    await page.locator('.outputPanel img').waitFor()
    await page.goto(root + '#kafka')
    await page.locator('.ksetup').waitFor()
    assert.equal(await page.locator('.ktable,.topicList,.mList,.studioButton').count(), 0)
    assert(await page.locator('.ksetup button[value=once]').isDisabled())
    await page.goto(root + '#canvas?template=print')
    await page.locator('.tile .complete').nth(2).waitFor()
    await page.locator('.saveWork').click()
    await page.waitForURL(/#canvas\?id=/)
    await page.goto(root + '#library')
    await page.locator('.piece img').first().waitFor()
    assert.deepEqual(errors, [])
    console.log(cached.length, 'assets, offline Monaco, Schema, SQL, image worker and disconnected Kafka passed')
  } finally {
    await ctx.setOffline(false)
  }
}
if (process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 920 } })
    await page.goto(process.argv[2] || 'http://127.0.0.1:4173/', { waitUntil: 'networkidle' })
    await offline(page)
  } finally {
    await browser.close()
  }
}
