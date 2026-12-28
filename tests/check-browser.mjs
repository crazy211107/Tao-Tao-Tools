import { trainingSmoke } from './training-browser.mjs'
import { sessionSmoke } from './session-browser.mjs'
import { savedLoginSmoke } from './saved-login-browser.mjs'
import { mongoSmoke } from './mongo-browser.mjs'
import { base64Smoke } from './base64-browser.mjs'
import { modeSmoke } from './example-modes.mjs'
import { localSmoke } from './local-browser.mjs'
import { wallpaperSmoke } from './wallpaper-browser.mjs'
import { lockerSmoke } from './locker-browser.mjs'
import { toolboxSmoke } from './toolbox-browser.mjs'
import { dataSmoke } from './data-browser.mjs'
import { flowSmoke } from './flow-browser.mjs'
import { chromium } from 'playwright'
import { smoke } from './browser.mjs'
import { offline } from './offline.mjs'
import { kafkaSmoke } from './kafka-browser.mjs'
import { studioSmoke } from './studio-browser.mjs'
const url = 'http://127.0.0.1:5195/'
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-proxy-server'] })
try {
  for (const run of [
    trainingSmoke,
    wallpaperSmoke,
    lockerSmoke,
    savedLoginSmoke,
    mongoSmoke,
    sessionSmoke,
    base64Smoke,
    modeSmoke,
    toolboxSmoke,
    smoke,
    kafkaSmoke,
    dataSmoke,
    studioSmoke,
    flowSmoke,
    offline,
    localSmoke,
  ]) {
    const p = await browser.newPage({
      serviceWorkers: [wallpaperSmoke, savedLoginSmoke, mongoSmoke, lockerSmoke, dataSmoke, sessionSmoke].includes(
        run,
      )
        ? 'block'
        : 'allow',
      viewport: { width: 1440, height: 920 },
    })
    await p.goto(url, { waitUntil: 'networkidle' })
    await run(p, url)
    await p.close()
  }
} finally {
  await browser.close()
}
