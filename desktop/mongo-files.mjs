// Resolve the pinned runtime dependency tree only, never copy the project's full node_modules.
import { readFileSync, readdirSync } from 'node:fs'
import { posix } from 'node:path'
const packages = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const seen = new Set()
export const driverFiles = []
function visit(folder) {
  if (seen.has(folder)) return
  seen.add(folder)
  function collect(dir) {
    for (const file of readdirSync(dir, { withFileTypes: true })) {
      const path = posix.join(dir, file.name)
      if (file.isDirectory() && !['test', 'tests', 'node_modules', '.github'].includes(file.name)) collect(path)
      if (file.isFile() && (/\.(?:c?js|mjs|json)$/.test(file.name) || /^(?:license|notice)/i.test(file.name)))
        driverFiles.push(path)
    }
  }
  collect(folder)
  for (const dep of Object.keys(packages[folder].dependencies || {})) {
    if (dep.startsWith('@types/')) continue
    const nested = folder + '/node_modules/' + dep
    visit(packages[nested] ? nested : 'node_modules/' + dep)
  }
}
visit('node_modules/mongodb')
visit('node_modules/mongodb-legacy')
