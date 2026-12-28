import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
// 只收录 Vite 产物和明确的公开图标，禁止把 API、配置或用户输入装入离线包。
const paths = [
  'index.html',
  'mark.svg',
  'box.webp',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  ...readdirSync('dist/assets').map((x) => 'assets/' + x),
]
const digest = createHash('sha256')
for (const file of paths) digest.update(file).update(readFileSync('dist/' + file))
const version = digest.digest('hex').slice(0, 16)
writeFileSync(
  'dist/sw.js',
  'const VERSION=' +
    JSON.stringify(version) +
    ', FILES=' +
    JSON.stringify(paths) +
    ';\n' +
    readFileSync('scripts/sw.js', 'utf8'),
)
console.log('Offline assets', paths.length, version)
