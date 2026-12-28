import assert from 'node:assert/strict'
export async function trainingSmoke(p, url) {
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(12000)
  await p.goto(url + '#window')
  await p.locator('.winLaunch').waitFor()
  assert.equal(await p.locator('.winTop button').filter({ hasText: '云化' }).count(), 0)
  await p.keyboard.press('Control+k')
  await p.locator('.winFind input').fill('云化')
  await p.getByRole('button', { name: '云化开发手册', exact: true }).click()
  const f = p.frameLocator('.trainingFrame')
  const click = (s) => f.locator(s).first().click()
  await f.locator('#steps a').first().waitFor()
  assert.equal(await f.locator('.brand').textContent(), '云化开发手册')
  assert.equal(await f.locator('nav details a').count(), 1)
  for (const w of [320, 375, 768, 1024, 1440]) {
    await p.setViewportSize({ width: w, height: 850 })
    assert.ok(
      await f.locator('header').evaluate((el) => {
        const rects = [...el.children].map((t) => t.getBoundingClientRect()).filter((r) => r.width)
        return (
          rects.every((r, i) => r.right <= el.clientWidth && (!i || rects[i - 1].right <= r.left + 1)) &&
          el.ownerDocument.documentElement.scrollWidth <= el.clientWidth
        )
      }),
      'Header overlaps at ' + w,
    )
  }
  await click('.primary')
  await click('#favorite')
  await click('#theme')
  await p.keyboard.press('Control+k')
  await f.locator('#picker input').fill('Kafka')
  await click('#results a')
  assert.match(p.url(), /training\?doc=/)
  await p.goBack()
  await f.locator('#picker[open]').waitFor()
  await p.keyboard.press('Escape')
  await click('#stars')
  assert.equal(await f.locator('#results a').count(), 1)
  await click('#results a')
  await click('#exit')
  await p.locator('.winLaunch').waitFor()
  await p.goto(url + '#all')
  await p.locator('article a[href="#training"]').click()
  await click('.resume')
  assert.equal(await f.locator('#favorite').getAttribute('aria-pressed'), 'true')
  assert.ok(await f.locator('body').evaluate((t) => t.classList.contains('dark')))
  for (const link of await f.locator('nav details a').all()) {
    await link.evaluate((t) => t.click())
    await f.locator('article h1').waitFor()
    assert.ok(
      await f.locator('article img').evaluateAll(async (imgs) => {
        await Promise.all(imgs.map((i) => i.decode()))
        return imgs.every((i) => i.naturalWidth > 0)
      }),
    )
  }
  // Exercise the web fallback without changing the user's real clipboard.
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (s) => (window.copied = s) } })
  })
  await click('#search')
  await f.locator('#picker input').fill('消费消息并输出到文件')
  await click('#results a[href="#kafka/s14"]')
  assert.match(p.url(), /doc=kafka\/s14$/)
  for (const args of ['-e -j -c 100 >', '-n -j -c 20 >>']) {
    const expected = 'kemp_kafka consume YOUR_TOPIC ' + args + ' ./messages.log'
    await f.locator('.snippet').filter({ hasText: expected }).locator('button').click()
    assert.equal(await p.evaluate(() => window.copied), expected)
  }
  for (const [section, query, command] of [
    ['s16', '指定时间范围', '-p 2 -j --from 7/27-15:00 --to 7/27-15:22 >'],
    ['s17', '指定分区和 Offset', '-p 2 -o 12345 -j -c 50 >'],
    ['s18', '后台持续消费', 'nohup env PYTHONUNBUFFERED=1'],
    ['s19', '停止后台消费', './capture-01/consumer.pid &&'],
    ['s20', '按关键字过滤', "grep -F -- 'DEV.001' >"],
    ['s21', '按字段名或字段值', './status-error.log'],
    ['s22', '后台持续过滤', 'grep --line-buffered -E -- "$2"'],
    ['s23', '停止后台过滤任务', './filter-01/consumer.pid &&'],
  ]) {
    await click('#search')
    await f.locator('#picker input').fill(query)
    await click('#results a[href="#kafka/' + section + '"]')
    const example = f.locator('.snippet').filter({ hasText: command })
    await example.locator('button').click()
    assert.equal(await p.evaluate(() => window.copied), await example.locator('pre').textContent())
  }
  await click('#exit')
  await p.locator('article a[href="#training"]').waitFor()
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await p.context().setOffline(true)
  try {
    await p.goto(url + '#training?doc=kafka')
    await p.reload()
    await f.locator('article h1').waitFor()
    await p.setViewportSize({ width: 375, height: 812 })
    await click('#menu')
    await click('nav a[href="#home"]')
    await f.locator('#steps').waitFor()
  } finally {
    await p.context().setOffline(false)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Training: Kafka chapter, 5 widths, chapter links, search, history, favorites, theme, filters and offline OK',
  )
}
