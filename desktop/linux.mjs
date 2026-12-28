import { app, BrowserWindow, protocol, session, safeStorage, Menu, dialog } from 'electron'
import { join } from 'node:path'
import { readFileSync, mkdtempSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { home, handler, isHome } from './linux-protocol.mjs'

const check = process.argv.includes('--check')
const root = join(app.getAppPath(), 'web')
app.setName('TaoTao Tools')
app.setPath(
  'userData',
  check ? mkdtempSync(join(app.getPath('temp'), 'taotao-check-')) : join(app.getPath('appData'), 'taotao-tools'),
)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'taotao',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
])

function configuration() {
  if (check) return {}
  const env = { ...process.env }
  try {
    const file = readFileSync(join(app.getPath('userData'), 'kafka.env'), 'utf8')
    for (const [key, value] of Object.entries(parseEnv(file)))
      if (key.startsWith('TAOTAO_KAFKA_') || key === 'TAOTAO_TD_ADDRESS') env[key] = value
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  return env
}

let win
async function start() {
  if (!check && !app.requestSingleInstanceLock()) {
    app.quit()
    return
  }
  app.on('second-instance', (_event, args) => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (args.includes('--tdengine')) void win.webContents.executeJavaScript("location.hash='tdengine'")
    if (args.includes('--mongo')) void win.webContents.executeJavaScript("location.hash='mongo'")
    if (args.includes('--kafka')) void win.webContents.executeJavaScript("location.hash='kafka'")
  })
  app.on('window-all-closed', () => app.quit())
  await app.whenReady()
  Menu.setApplicationMenu(null)
  const current = session.defaultSession
  current.setPermissionRequestHandler((_wc, _name, callback) => callback(false))
  current.setPermissionCheckHandler(() => false)
  current.protocol.handle(
    'taotao',
    handler(root, { ...configuration(), TAOTAO_DESKTOP_DATA: app.getPath('userData') }, safeStorage),
  )
  win = new BrowserWindow({
    title: 'TaoTao Tools',
    width: 1350,
    height: 890,
    minWidth: 430,
    minHeight: 510,
    show: false,
    backgroundColor: '#f5f5f2',
    icon: join(root, 'icon-512.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      devTools: false,
      backgroundThrottling: !check,
    },
  })
  const wc = win.webContents
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', (event, url) => {
    if (!isHome(url)) event.preventDefault()
  })
  wc.on('will-attach-webview', (event) => event.preventDefault())
  if (!check) win.once('ready-to-show', () => win.show())
  await win.loadURL(
    home +
      (process.argv.includes('--kafka') && !check
        ? '#kafka'
        : process.argv.includes('--tdengine') && !check
          ? '#tdengine'
          : process.argv.includes('--mongo') && !check
            ? '#mongo'
            : process.argv.includes('--all') && !check
              ? '#all'
              : '#window'),
  )
  if (check) await verify(wc)
}
async function verify(wc) {
  const js = (s) => wc.executeJavaScript(s)
  async function until(label, expression) {
    for (let i = 0; i < 140; i++) {
      if (await js('Boolean(' + expression + ')')) {
        console.log('OK', label)
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    throw Error('Failed: ' + label)
  }
  await until('neon home', "document.querySelector('.winNeon .radioRead') && !document.querySelector('.winTools')")
  await js("document.querySelector('.winLaunch').click()")
  await until('training entry', "document.querySelector('.winTools button')")
  await js("Array.from(document.querySelectorAll('.winTools button')).find(b=>b.textContent.trim()==='云化开发手册').click()")
  const guide = "document.querySelector('.trainingFrame')?.contentDocument"
  await until('training guide', guide + "?.querySelectorAll('nav details a').length===1")
  await js(guide + ".querySelector('.primary').click()")
  await until('training reader', guide + "?.querySelector('article h1')")
  await js(guide + ".querySelector('#exit').click()")
  await until('training return', "document.querySelector('.winLaunch')")
  await js("document.querySelector('.winLaunch').click()")
  await until('launcher', "document.querySelectorAll('.winTools button').length===66")
  await js("document.querySelector('.winClassic').click()")
  await until(
    'toolbox',
    "document.querySelectorAll('article a').length===66 && !window.require && window.isSecureContext",
  )
  await until('offline wallpaper', "document.querySelector('.app[data-wall=neon] .wallArt img')?.naturalWidth>0")
  await js("location.hash='json'")
  await until('editor', "document.querySelector('.monaco-editor') && document.querySelector('.example')")
  await js("document.querySelector('.example').click()")
  await until(
    'JSON worker',
    "document.querySelector('.outputPanel .foot strong') && !document.querySelector('.problem')",
  )
  await js("location.hash='kafka'")
  await until(
    'Kafka bridge',
    "document.querySelector('.ksetup button[value=once]:enabled') && !document.querySelector('.topicList')",
  )
  await js("location.hash='tdengine'")
  await until('TDengine bridge', "document.querySelector('.tdapp button.tdconnect:enabled')")
  await js("location.hash='mongo'")
  await until('MongoDB bridge', "document.querySelector('.mgForm button[value=test]:enabled')")
  await js("location.hash='all'")
  await until('return', "document.querySelectorAll('article a').length===66")
  app.exit(0)
}
start().catch((e) => {
  if (check) console.error(e.message)
  else dialog.showErrorBox('TaoTao Tools', '桌面应用启动失败，请检查应用是否完整，以及 kafka.env 是否可读。')
  app.exit(1)
})
