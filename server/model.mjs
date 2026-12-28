import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

export const model = process.env.TAOTAO_MODEL || 'gpt-6.3-astra'
const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'material', 'note'],
  properties: { title: { type: 'string' }, material: { type: 'string' }, note: { type: 'string' } },
}
const disabled = [
  'shell_tool',
  'unified_exec',
  'apps',
  'plugins',
  'browser_use',
  'computer_use',
  'image_generation',
  'memories',
  'hooks',
  'view_image',
  'multi_agent',
  'workspace_dependencies',
]
export function invocation(dir, file) {
  return [
    'exec',
    '--ephemeral',
    '--ignore-user-config',
    '--skip-git-repo-check',
    '--sandbox',
    'read-only',
    '--cd',
    dir,
    '--model',
    model,
    ...disabled.flatMap((flag) => ['--disable', flag]),
    '-c',
    'web_search="disabled"',
    '-c',
    'project_doc_max_bytes=0',
    '--output-schema',
    file,
    '--json',
    '-',
  ]
}
// 只把用户确认的创作请求送入标准输入。生成内容必须通过结构校验，永远不用作命令。
export async function generate(prompt, signal) {
  const dir = await mkdtemp(join(tmpdir(), 'taotao-model-')),
    file = join(dir, 'result.json')
  try {
    await writeFile(file, JSON.stringify(schema))
    const exe = process.env.TAOTAO_CODEX_BIN || (process.platform === 'win32' ? 'codex.exe' : 'codex')
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([k]) =>
        /^(PATH|PATHEXT|APPDATA|LOCALAPPDATA|SYSTEMROOT|SYSTEMDRIVE|USERPROFILE|CODEX_HOME|HOME|TEMP|TMP|TMPDIR|HTTPS?_PROXY|NO_PROXY|ALL_PROXY|LANG|HOMEDRIVE|HOMEPATH|WINDIR|COMSPEC)$/i.test(
          k,
        ),
      ),
    )
    return await new Promise((resolve, reject) => {
      const child = spawn(exe, invocation(dir, file), {
        cwd: dir,
        shell: false,
        windowsHide: true,
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        signal,
        timeout: 95000,
      })
      let body = '',
        diagnostic = ''
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk) => {
        body += chunk
        if (body.length > 512000) child.kill()
      })
      child.stderr.on('data', (chunk) => {
        if (diagnostic.length < 5000) diagnostic += chunk
      })
      child.once('error', reject)
      child.stdin.on('error', () => {})
      child.once('close', (code) => {
        try {
          const events = body
            .split('\n')
            .filter(Boolean)
            .map((l) => JSON.parse(l))
          if (
            code !== 0 ||
            events.some(
              (e) => e.item && ['command_execution', 'file_change', 'mcp_tool_call'].includes(e.item.type),
            )
          )
            throw Error('No structured answer')
          const data = JSON.parse(
            events.filter((e) => e.type === 'item.completed' && e.item.type === 'agent_message').at(-1).item.text,
          )
          if (
            !schema.required.every((k) => typeof data[k] === 'string') ||
            !data.material.trim() ||
            data.material.length > 60000
          )
            throw Error('Invalid result')
          resolve({
            title: data.title.slice(0, 80),
            material: data.material,
            note: data.note.slice(0, 600),
            model,
          })
        } catch {
          const reason = /unauthorized|login required|not logged|401/i.test(body + diagnostic)
            ? '请先登录本机 Codex'
            : /quota|usage limit|429/i.test(body + diagnostic)
              ? '当前模型的使用额度不足'
              : '未获得有效方案，请检查 Codex 登录、网络与模型权限'
          reject(Error(reason))
        }
      })
      child.stdin.end(prompt)
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
