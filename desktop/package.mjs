import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  cpSync,
  existsSync,
  copyFileSync,
  readdirSync,
  mkdtempSync,
} from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import { driverFiles } from './mongo-files.mjs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
if (process.platform !== 'win32' || process.arch !== 'x64' || !process.loadEnvFile)
  throw Error('Windows x64 / Node 22+ required')
const output = resolve('output')
const cache = resolve('node_modules/.cache')
const sdk = join(cache, 'wv2')
mkdirSync(sdk, { recursive: true })
mkdirSync(output, { recursive: true })
const work = mkdtempSync(join(cache, 'TaoTao-'))
const appName = 'TaoTao Tools'
const dir = join(work, appName)
const app = join(dir, 'app')
const exe = join(dir, appName + '.exe')
const run = (file, args, options = {}) =>
  execFileSync(file, args, { stdio: 'inherit', windowsHide: true, ...options })
const copy = (from, to) => {
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
}
function download(url, file) {
  if (!existsSync(file)) run('curl.exe', ['--fail', '--location', '--proto', '=https', '--output', file, url])
}
const pkg = join(sdk, 'sdk.zip')
const version = '1.0.3650.58'
download(
  'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/' +
    version +
    '/microsoft.web.webview2.' +
    version +
    '.nupkg',
  pkg,
)
const zip = readFileSync(pkg)
if (
  createHash('sha256').update(zip).digest('hex') !==
  '911a472128c82ac8baa0c486c23342cc9dd6e7dc50d754e676726642ca065c60'
)
  throw Error('WebView2 checksum mismatch')
const files = unzipSync(zip, {
  filter: (f) =>
    f.name.startsWith('lib/net462/') ||
    f.name === 'runtimes/win-x64/native/WebView2Loader.dll' ||
    ['LICENSE.txt', 'NOTICE.txt'].includes(f.name),
})
mkdirSync(join(app, 'licenses'), { recursive: true })
const libs = ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll']
for (const name of libs) writeFileSync(join(dir, name), files['lib/net462/' + name])
writeFileSync(join(dir, 'WebView2Loader.dll'), files['runtimes/win-x64/native/WebView2Loader.dll'])
for (const f of ['LICENSE.txt', 'NOTICE.txt']) writeFileSync(join(app, 'licenses', 'WebView2-' + f), files[f])
const nodeLicense = join(cache, 'node-' + process.version + '-LICENSE.txt')
download('https://raw.githubusercontent.com/nodejs/node/' + process.version + '/LICENSE', nodeLicense)
copy(nodeLicense, join(app, 'licenses', 'Node.txt'))
copy(process.execPath, join(app, 'node.exe'))
for (const f of [
  'desktop/backend.mjs',
  'server/knowledge.mjs',
  'src/window/cards.js',
  'src/window/knowledge.json',
  'server/kafka.mjs',
  'server/wallpaper.mjs',
  'src/wallpaper/WebWallGL.js.txt',
  'src/wallpaper/DSH-LICENSE.txt',
  'src/wallpaper/WebWallGL-LICENSE.txt',
  'src/wallpaper/koi/LICENSE',
  'server/kafkaWrite.mjs',
  'src/kafkaWrite.js',
  'src/tdPlan.js',
  'server/tdengine.mjs',
  'server/mongo.mjs',
  'server/mongoChanges.mjs',
  ...driverFiles,
  'server/reader.mjs',
  'server/studio.mjs',
  'server/model.mjs',
  'src/kafkaQuery.js',
])
  copy(f, join(app, f))
writeFileSync(join(app, 'package.json'), JSON.stringify({ type: 'module', private: true }))
const kafka = join(app, 'node_modules/kafkajs')
for (const name of ['package.json', 'index.js', 'LICENSE']) copy('node_modules/kafkajs/' + name, join(kafka, name))
cpSync('node_modules/kafkajs/src', join(kafka, 'src'), { recursive: true })
cpSync('dist', join(app, 'web'), { recursive: true })
// Collect dependency notices alongside the app. User files, browser profiles and environment files are never copied.
for (const [p, meta] of Object.entries(JSON.parse(readFileSync('package-lock.json')).packages)) {
  if (!p || meta.dev || !existsSync(p)) continue
  for (const f of readdirSync(p))
    if (/^(licen[sc]e|notice|ofl)(\.(txt|md))?$/i.test(f))
      copy(join(p, f), join(app, 'licenses', p.replaceAll('/', '-') + '-' + f))
}
const png = readFileSync('public/icon-192.png')
const header = Buffer.from([0, 0, 1, 0, 1, 0, 192, 192, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0])
header.writeUInt32LE(png.length, 14)
const ico = join(work, 'toolbox.ico')
writeFileSync(ico, Buffer.concat([header, png]))
const csc = join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe')
run(csc, [
  '/nologo',
  '/target:winexe',
  '/platform:x64',
  '/optimize+',
  '/codepage:65001',
  '/out:' + exe,
  '/win32icon:' + ico,
  '/win32manifest:' + resolve('desktop/app.manifest'),
  '/r:System.Windows.Forms.dll',
  '/r:System.Drawing.dll',
  '/r:System.dll',
  '/r:System.Core.dll',
  '/r:System.Security.dll',
  '/r:System.Web.Extensions.dll',
  ...libs.map((f) => '/r:' + join(dir, f)),
  resolve('desktop/Program.cs'),
])
copy('desktop/README.md', join(dir, 'README.md'))
copy('design/home-v1/README.md', join(app, 'licenses', 'knowledge.md'))
copy('src/window/Apache-LICENSE.txt', join(app, 'licenses', 'knowledge-Apache.txt'))
const target = join(output, appName + ' 4.15.4')
if (existsSync(target) && !existsSync(join(target, 'app/desktop/backend.mjs')))
  throw Error('Target directory already exists, check ' + target)
cpSync(dir, target, { recursive: true })
const archive = join(output, 'TaoTao-Tools-Windows-x64-v4.15.4.zip')
run(join(process.env.WINDIR, 'System32/tar.exe'), ['-a', '-c', '-f', archive, '-C', work, appName])
console.log('Desktop:', join(target, appName + '.exe'))
console.log('Archive:', archive)
